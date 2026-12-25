// 収益 Agent の「始める・止める」（W-noah-eye-9・R-noah-eye-09・19）。偽の置き場所と偽の相手だけで確かめる。本物の実行は始めない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { revenueSkills, revenueTick } from '../lib/eve-revenue-cloud.ts';
import { noahIsOperator } from '../lib/noah-operator.ts';
import { noahCloudRuntime } from '../lib/noah-cloud-api.ts';
import { noahNeuronMeter } from '../lib/noah-compute-neurons.ts';
import { NO_OWN_DEVICES } from '../lib/noah-own-device-first.ts';
import { noahCloudId } from '../lib/noah-cloud-contract.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const OPERATOR = 'operator-1', AGENT = '203eabfb-9025-45a1-9b99-4143f2b41d0d', API = 'https://avoado.si/api/noah/eve-revenue';
const profile = { paused: false, reuseEnabled: true, revision: 1, fields: { skills: 'Python 開発' }, consents: [{ version: PROFILE_CONSENT_VERSION, action: 'save' }] };

function world() {
  const w = { who: OPERATOR, authFails: false, object: null, puts: 0, started: [], pages: 0 };
  // R2 の「同じ版の時だけ書く」を写した物。
  const BUCKET = {
    async get() { const o = w.object; return o && { etag: o.etag, json: async () => JSON.parse(o.body) }; },
    async put(_path, body, { onlyIf }) {
      if (onlyIf.etagMatches ? w.object?.etag !== onlyIf.etagMatches : w.object) return null;
      w.object = { etag: 'v' + ++w.puts, body }; return { etag: w.object.etag };
    },
  };
  const runtime = {
    inspect: async () => ({ connected: true, connectionId: 'c'.repeat(36), digest: 'd' }),
    start: async (_owner, input) => { w.started.push(input.runId); return { kind: 'admitted', state: 'queued' }; },
    poll: async () => ({ state: 'running' }),
  };
  const server = loadRouteFixture(new URL('../lib/eve-revenue-server.ts', import.meta.url), new Map(Object.entries({
    'cloudflare:workers': { env: { BUCKET, NOAH_PROFILE_KEYS: 'x', NOAH_REVIEWER_USER_IDS: OPERATOR } },
    './eve-revenue-gateway': { tradeGateway: async () => null },
    './eve-revenue-trade': { cloudCopyPrice: 8000, orderSummary: () => ({ enabled: false }), tradeProfile: async () => null, tradeTick: async () => {} },
    './eve-revenue-pool': { revenuePool: () => ({}) },
    './noah-compute-pool-server': { noahComputePoolConfig: async () => ({}) },
    './eve-revenue-identity': { revenueAccount: async () => { if (w.authFails) throw Error('auth down'); return w.who; } },
    './noah-cloud-api': { noahCloudRuntime }, './noah-compute-neurons': { noahNeuronMeter }, './noah-own-device-first': { NO_OWN_DEVICES },
    './noah-cloud-server': { noahCloudDependencies: () => ({ freeRuntime: {}, db: {} }) },
    './noah-profile-server': { noahProfileStore: () => ({ load: async () => ({ profile }) }) },
    './noah-profile-store': { profileKeys: () => ({ active: 'k', keys: { k: 'x' } }) },
    './noah-operator': { noahIsOperator },
    './noah-sns-accounts': { noahSnsCipher: () => ({ seal: async (_o, _p, value) => JSON.stringify(value), open: async (_o, _p, body) => JSON.parse(body) }) },
    './noah-standing-server': { standingCloudRuntime: () => runtime },
    './owner-intent': { OWNER_SCOPE_HEADER, ownerScopeFor },
    './noah-agent-api': { boundedNoahBody: async (request) => new Uint8Array(await request.arrayBuffer()) },
    './noah-cloud-contract': { noahCloudId },
    './eve-revenue-cloud': { revenueSkills, revenueTick, discoverRevenue: async () => { w.pages++; return undefined; } },
  })));
  w.tick = () => server.tickRevenue();
  w.get = async () => { const r = await server.revenueRequest(new Request(API)); return { status: r.status, body: await r.json() }; };
  w.post = async (body) => {
    const r = await server.revenueRequest(new Request(API, { method: 'POST', body: JSON.stringify(body),
      headers: { origin: 'https://avoado.si', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(w.who ?? '') } }));
    return { status: r.status, body: await r.json() };
  };
  w.start = (version, more = {}) => w.post({ action: 'start', agentId: AGENT, confirm: true, version, ...more });
  w.stop = () => w.post({ action: 'stop' });
  return w;
}

void test('運営者でない人が「始める・止める」を送ると 403。確かめが読めない時も同じ。何も変わらない', async () => {
  const w = world();
  await w.start(null);
  const before = JSON.stringify(w.object);
  for (const who of ['member-1', null]) {
    w.who = who;
    for (const answer of [await w.start(null), await w.stop()]) assert.deepEqual(answer, { status: 403, body: { error: 'forbidden' } });
  }
  w.who = OPERATOR; w.authFails = true;
  for (const answer of [await w.start(null), await w.stop(), await w.get()]) assert.deepEqual(answer, { status: 403, body: { error: 'forbidden' } });
  assert.equal(JSON.stringify(w.object), before);
});

void test('同じ「始める」を 2 回送っても、続けてでも同時でも、1 回だけ始まる', async () => {
  const w = world();
  assert.equal((await w.get()).body.version, null);
  const first = await w.start(null), again = await w.start(null);
  assert.deepEqual([first.status, first.body.running, again.status, again.body.running, w.puts], [200, true, 200, true, 1]);
  assert.equal(first.body.version, 'v1');
  const both = world(), answers = await Promise.all([both.start(null), both.start(null)]);
  assert.equal(both.puts, 1);
  assert.ok(answers.some((a) => a.status === 200 && a.body.running));
  assert.equal((await both.get()).body.running, true);
});

void test('止めた後は、送り直された「始める」でも、時計の合図でも、新しい実行が始まらない', async () => {
  const w = world(), { version } = (await w.get()).body;
  await w.start(version);
  const stopped = await w.stop();
  assert.deepEqual([stopped.status, stopped.body.running], [200, false]);
  assert.deepEqual(await w.start(version), { status: 409, body: { error: 'changed' } });
  assert.equal((await w.start(undefined)).status, 409); // 版の無い頼みも、始めない。
  await w.tick(); await w.tick();
  assert.deepEqual([w.pages, w.started.length, (await w.get()).body.running], [0, 0, false]);
  // 今の状態を見て押し直した時は、始まる。前の 2 つの版の送り直しでは、始まらない。
  const restarted = await w.start(stopped.body.version);
  assert.deepEqual([restarted.status, restarted.body.running], [200, true]);
  await w.stop();
  for (const old of [version, stopped.body.version]) assert.equal((await w.start(old)).status, 409);
  assert.equal((await w.get()).body.running, false);
});

void test('調べている途中で止めても、その周の続きで、実行は始まらない', async () => {
  const w = world();
  await w.start(null);
  const listing = { id: '1', title: 'Python の集計', brief: '毎朝の集計', budget: '10,000円', role: 'code' };
  let state = JSON.parse(JSON.parse(w.object.body).body), etag = 1;
  const deps = {
    now: Date.now, profile: async () => profile, runtime: { inspect: async () => ({ connected: true, connectionId: state.connectionId, digest: 'd' }), start: async () => assert.fail('止めた後に始まった') },
    read: async () => ({ value: structuredClone(state), etag: 'e' + etag }),
    save: async (value, expected) => { if (expected !== 'e' + etag) return null; state = structuredClone(value); return 'e' + ++etag; },
    discover: async () => { state = { ...state, running: false, state: '停止中' }; etag++; return listing; },
  };
  state.due = 0;
  await revenueTick(deps);
  assert.deepEqual([state.running, state.pending], [false, undefined]);
});
