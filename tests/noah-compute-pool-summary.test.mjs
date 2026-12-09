import assert from 'node:assert/strict';
import test from 'node:test';
import { jstMonthStart } from '../lib/noah-compute-pool-config.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { POOL_PATH, poolApp } from './fixtures/noah/compute-pool.mjs';

async function readSummary(app, who, search = '') {
  const response = await app.api(new Request(`${POOL_PATH}?view=summary${search}`, {
    headers: who ? { 'oai-authenticated-user-id': who } : {},
  }));
  return { data: await response.json(), status: response.status, headers: response.headers };
}

async function passCanary(device) {
  const { leases } = await device.claim(1);
  assert.equal(leases.length, 1);
  assert.equal((await device.finish(leases[0])).data.state, 'accepted');
}

void test('summary shows verified canary work and ledger balance, without any writes', async (t) => {
  let monthlyCalls = 0;
  const app = poolApp(t, { canaryReward: 10 }, { monthlyBase: async () => {
    monthlyCalls++;
    return null;
  } });
  const device = await app.join('bob');
  await passCanary(device);
  const owner = await ownerScopeFor('bob');
  const now = app.f.time();
  await app.store.ledger.grant({
    owner, amount: 3, source: 'base', ref: 'ending-now', giftable: true,
    expiresAt: jstMonthStart(now, 1), now,
  });
  await app.join('bob', 'browser');
  const balance = await app.store.ledger.balance(owner, now);
  const earned = app.f.sql.prepare("SELECT sum(amount) AS n FROM noah_compute_point_ops WHERE owner_scope=? AND kind IN ('earn','mint')").get(owner).n;
  const passed = app.f.sql.prepare("SELECT count(*) AS n FROM noah_compute_pool_runs WHERE owner_scope=? AND status='accepted'").get(owner).n;
  const batchesBefore = app.f.batches.length;
  const queriesBefore = app.f.queries.length;
  const callsBefore = monthlyCalls;
  const { status, data, headers } = await readSummary(app, 'bob', '&requestId=%3Cignored%3E');
  assert.equal(status, 200);
  assert.equal(headers.get('cache-control'), 'private, no-store');
  assert.equal(headers.get('vary'), 'Cookie, Authorization');
  assert.equal(earned, 10);
  assert.equal(passed, 1);
  assert.equal(balance.expiringThisMonth, 3);
  assert.deepEqual(data, {
    open: true, balance: balance.total, expiringThisMonth: balance.expiringThisMonth,
    earnedThisMonth: earned, earnedLastMonth: 0, passedThisMonth: passed,
    devices: { registered: 2, active: 1 },
  });
  assert.equal(monthlyCalls, callsBefore);
  assert.equal(app.f.batches.length, batchesBefore);
  assert.ok(app.f.queries.slice(queriesBefore).every((query) => /^SELECT\b/.test(query)));
});

void test('JST midnight splits both earned operations and verified lots', async (t) => {
  const app = poolApp(t, { canaryReward: 7 });
  const boundary = jstMonthStart(app.f.time(), 1);
  app.f.advance(boundary - app.f.time() - 60_000);
  const device = await app.join('bob');
  await passCanary(device);
  const before = (await readSummary(app, 'bob')).data;
  assert.deepEqual([before.earnedThisMonth, before.earnedLastMonth, before.passedThisMonth], [7, 0, 1]);
  app.f.advance(60_000);
  const midnight = (await readSummary(app, 'bob')).data;
  assert.deepEqual([midnight.earnedThisMonth, midnight.earnedLastMonth, midnight.passedThisMonth], [0, 7, 0]);
  await passCanary(device);
  const after = (await readSummary(app, 'bob')).data;
  assert.deepEqual([after.earnedThisMonth, after.earnedLastMonth, after.passedThisMonth], [7, 7, 1]);
});

void test('only the signed-in owner sees their work and registered devices', async (t) => {
  const app = poolApp(t, { canaryReward: 5 });
  const device = await app.join('bob');
  await passCanary(device);
  const other = await app.join('cy', 'android');
  await passCanary(other);
  await app.ok('cy', { action: 'revoke', deviceId: other.deviceId });
  const { data: bob } = await readSummary(app, 'bob');
  const { data: cy } = await readSummary(app, 'cy');
  const { data: newcomer } = await readSummary(app, 'eve');
  assert.deepEqual([bob.earnedThisMonth, bob.passedThisMonth, bob.devices], [5, 1, { registered: 1, active: 1 }]);
  assert.deepEqual([cy.earnedThisMonth, cy.passedThisMonth, cy.devices], [5, 1, { registered: 0, active: 0 }]);
  assert.deepEqual(newcomer, {
    open: true, balance: 0, expiringThisMonth: 0, earnedThisMonth: 0,
    earnedLastMonth: 0, passedThisMonth: 0, devices: { registered: 0, active: 0 },
  });
  assert.equal((await readSummary(app, null)).status, 401);
  app.f.advance(5 * 60_000);
  assert.deepEqual((await readSummary(app, 'bob')).data.devices, { registered: 1, active: 0 });
});

void test('the passed count is unavailable after in-month canary history is pruned', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const device = await app.join('bob');
  await passCanary(device);
  assert.equal((await readSummary(app, 'bob')).data.passedThisMonth, 1);
  app.f.advance(7 * 86_400_000);
  await app.store.sweep(app.f.time());
  const { data } = await readSummary(app, 'bob');
  assert.equal(data.passedThisMonth, null);
  assert.equal(data.earnedThisMonth, 0);
  assert.equal((await readSummary(app, 'cy')).data.passedThisMonth, 0);
});

void test('summary hides while off, draining, or outside the trial; plain GET keeps its contract', async (t) => {
  const closed = poolApp(t, {}, { closed: true });
  assert.deepEqual((await readSummary(closed, 'bob')).data, { open: false });
  assert.equal((await closed.view('bob')).data.error, 'みんなの計算は準備中です。');
  const draining = poolApp(t, { accepting: false });
  assert.deepEqual((await readSummary(draining, 'bob')).data, { open: false });
  assert.equal((await draining.board('bob')).accepting, false);
  const owner = await ownerScopeFor('bob');
  const trial = poolApp(t, { owners: [owner] });
  assert.deepEqual((await readSummary(trial, 'cy')).data, { open: false });
  assert.equal((await readSummary(trial, 'bob')).data.open, true);
  const normal = await trial.board('bob');
  assert.equal(normal.ownerScope, owner);
  assert.equal(normal.accepting, true);
  assert.equal(normal.points.total, 0);
  assert.deepEqual(normal.devices, []);
  assert.equal('passedThisMonth' in normal, false);
});
