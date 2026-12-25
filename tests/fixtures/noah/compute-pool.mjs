import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fixture } from './intake.mjs';
import { POOL_DEFAULTS } from '../../../lib/noah-compute-pool-config.ts';
import { ownerScopeFor } from '../../../lib/owner-intent.ts';

// The same migrations as production, in order. The root and main lineages must match.
export function poolFixture(t) {
  const f = fixture(t);
  for (const name of ['0062_noah_shared_compute', '0067_noah_compute_pool']) {
    const sql = readFileSync(
      new URL(`../../../drizzle/${name}.sql`, import.meta.url),
      'utf8',
    );
    assert.equal(
      sql,
      readFileSync(
        new URL(`../../../drizzle-main/${name}.sql`, import.meta.url),
        'utf8',
      ),
    );
    f.sql.exec(sql);
    f.sql.exec(sql); // every statement is IF NOT EXISTS: replaying is harmless
  }
  // 0091 adds two columns (ALTER TABLE has no IF NOT EXISTS). The migrator records it and
  // applies it once; the closed express switch never reads these columns.
  const express = readFileSync(new URL('../../../drizzle/0098_noah_compute_express.sql', import.meta.url), 'utf8');
  assert.equal(express, readFileSync(new URL('../../../drizzle-main/0098_noah_compute_express.sql', import.meta.url), 'utf8'));
  f.sql.exec(express);
  return f;
}

export const poolConfig = (overrides = {}) => ({
  ...POOL_DEFAULTS,
  cohort: 'test',
  owners: null,
  ...overrides,
});

export const owners = (names) => Promise.all(names.map(ownerScopeFor));

// ---- a pool with its HTTP API, real profile store and delegation stop ----
import { createComputePoolApi } from '../../../lib/noah-compute-pool-api.ts';
import { createComputePoolStore, POOL_HOST_CONSENT } from '../../../lib/noah-compute-pool-store.ts';
import { sharedDelegationStop } from '../../../lib/noah-shared-delegation.ts';
import { createNoahProfileStore } from '../../../lib/noah-profile-store.ts';
import { requestUser } from '../../../lib/request-auth.ts';
import { OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';
import { poolWorkload } from '../../../lib/noah-compute-pool-workloads.ts';

export const POOL_PATH = 'https://noah.test/api/noah/shared-compute/pool';
export const hostConsent = { consentVersion: POOL_HOST_CONSENT, acceptThirdParty: true };
export const jobConsent = { consentVersion: 'pool-requester-v1', acceptThirdParty: true };
export const ALL_WORKLOADS = ['eve-agent-chain-v1', 'public-text-signature-v1'];

export function poolApp(t, overrides = {}, options = {}) {
  const f = poolFixture(t);
  const config = options.closed ? null : poolConfig(overrides);
  const objects = new Map();
  const bucket = {
    async get(key) { return objects.get(key) ?? null; },
    async put(key, value) {
      const stored = { size: value.length, etag: crypto.randomUUID(), text: async () => value };
      objects.set(key, stored);
      return stored;
    },
  };
  const profiles = createNoahProfileStore(bucket, { active: 'test', keys: { test: 'ab'.repeat(32) } }, f.time, sharedDelegationStop(f.db));
  // random() answers come from this queue; when it is empty the answer is 0.99
  // (no extra known-answer lot, no spot check, trusted devices work alone).
  const dice = [];
  const random = options.random ?? (() => (dice.length ? dice.shift() : 0.99));
  const errors = [];
  const store = config ? createComputePoolStore(f.db, config, random) : null;
  const api = createComputePoolApi({
    db: f.db, config, store, now: f.time, random,
    monthlyBase: options.monthlyBase,
    expressEntitled: options.expressEntitled,
    report: (error) => errors.push(error),
    authenticate: options.authenticate ?? ((req) => requestUser(req, { allowEsimCloudIdentity: false, allowDeviceSession: false })),
    authorize: profiles.authorizeRevision,
  });
  async function send(who, body, headers = {}) {
    const response = await api(new Request(POOL_PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json', origin: 'https://noah.test',
        ...(who ? { 'oai-authenticated-user-id': who, [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) } : {}),
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }));
    return { status: response.status, data: await response.json() };
  }
  async function ok(who, body) {
    const { status, data } = await send(who, body);
    assert.equal(status, 200, JSON.stringify(data));
    return data;
  }
  async function view(who, requestId) {
    const response = await api(new Request(POOL_PATH + (requestId ? '?requestId=' + requestId : ''), {
      headers: who ? { 'oai-authenticated-user-id': who } : {},
    }));
    return { status: response.status, data: await response.json() };
  }
  const board = async (who, requestId) => {
    const { status, data } = await view(who, requestId);
    assert.equal(status, 200, JSON.stringify(data));
    return data;
  };
  // A device, as its program talks to the API (no browser origin, no account cookie).
  async function wire(body) {
    const response = await api(new Request(POOL_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: response.status, data: await response.json() };
  }
  async function join(who, kind = 'node') {
    const deviceId = crypto.randomUUID();
    const { deviceToken } = await ok(who, { action: 'enroll', deviceId, kind, ...hostConsent });
    const device = { who, deviceId, deviceToken };
    device.call = (action, body = {}) => wire({ action, deviceId, deviceToken, ...body });
    device.claim = async (max = 4, workloads = ALL_WORKLOADS) => {
      const { status, data } = await device.call('claim', { max, workloads });
      assert.equal(status, 200, JSON.stringify(data));
      return data;
    };
    // Compute a lease the way an honest device does: with the fixed program.
    device.solve = (lease) => poolWorkload(lease.workload).reference(lease.input);
    device.finish = (lease, result = device.solve(lease), elapsedMs = 5) =>
      device.call('complete', { runId: lease.runId, leaseId: lease.leaseId, result, elapsedMs });
    // Pass the known-answer lots that every new device gets first.
    device.prove = async () => {
      for (let i = 0; i < 10; i++) {
        const { leases } = await device.claim(1);
        if (!leases.length) return;
        const row = f.sql.prepare('SELECT j.canary FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.id=?').get(leases[0].runId);
        if (!row.canary) { await device.call('release', { runId: leases[0].runId, leaseId: leases[0].leaseId }); return; }
        const done = await device.finish(leases[0]);
        assert.equal(done.data.state, 'accepted', JSON.stringify(done.data));
      }
      assert.fail('device is still being tested');
    };
    // Work until nothing is offered. Returns the number of lots finished.
    device.work = async (max = 4) => {
      let done = 0;
      for (;;) {
        const { leases } = await device.claim(max);
        if (!leases.length) return done;
        for (const lease of leases) { await device.finish(lease); done++; }
      }
    };
    return device;
  }
  const grant = async (who, amount, days = 40) => store.ledger.grant({
    owner: await ownerScopeFor(who), amount, source: 'base', ref: crypto.randomUUID(), giftable: true,
    expiresAt: f.time() + days * 86_400_000, now: f.time(),
  });
  const points = async (who) => (await store.ledger.balance(await ownerScopeFor(who), f.time())).total;
  const eveLot = (i = 0) => ({ agents: ['market:tool:rockstar-csv-cleanup'], source: `name,qty\nitem${i} , ${i}\nitem${i} , ${i}\nother,1` });
  const request = async (who, lots, workload = 'eve-agent-chain-v1', requestId = crypto.randomUUID()) => ({
    requestId, ...(await ok(who, { action: 'submit', requestId, workload, lots, ...jobConsent })),
  });
  return { f, config, api, store, profiles, dice, errors, send, ok, view, board, wire, join, grant, points, eveLot, request };
}
