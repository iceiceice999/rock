// 残りの枠（右上の円と利用状況の画面。docs/noah/spec-129-usage-ring.md）のサーバー側。
// 数は、実際に止める所（無料クラウドの受付・接続の上限・専用クラウドの料金）と同じ式で出す事を確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';
import * as allowance from '../lib/noah-allowance.ts';
import * as flags from '../lib/noah-flags.ts';
import * as shelf from '../lib/noah-shelf.ts';
import * as listing from '../lib/noah-intake-listing.ts';
import * as intakeDb from '../lib/noah-intake-db.ts';
import * as reviewer from '../lib/noah-reviewer.ts';
import * as plan from '../lib/noah-plan.ts';
import { NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { linuxMonthUsage } from '../lib/sky-linux-service.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { noahEsimRequestScope } from '../lib/noah-esim-access.ts';
import { loadRouteFixture } from './route-fixture.mjs';

const now = Date.UTC(2026, 11, 4, 3, 20);
const nextDay = Date.UTC(2026, 11, 5);
const nextMonth = Date.UTC(2027, 0, 1);

void test('today\'s free cloud can start only while one reservation still fits, like the cloud admission', () => {
  const { jobNeurons, ownerDailyNeurons } = NOAH_FREE_CLOUD_LIMITS;
  const at = (used) => allowance.noahCloudDayAllowance({ used, limit: ownerDailyNeurons }, jobNeurons, now);
  assert.deepEqual(at(0), { kind: 'cloud-day', used: 0, limit: ownerDailyNeurons, canStart: true, resetsAt: nextDay, reserve: jobNeurons });
  // 受付は「使った量 ＋ 取り置き > 上限」で断る。ちょうど収まる時は始められる。
  assert.equal(at(ownerDailyNeurons - jobNeurons).canStart, true);
  assert.equal(at(ownerDailyNeurons - jobNeurons + 1).canStart, false);
  assert.equal(at(ownerDailyNeurons).canStart, false);
  for (const bad of [{ used: -1, limit: 2400 }, { used: 1.5, limit: 2400 }, { used: 0, limit: 0 }, { used: '10', limit: 2400 }, { used: 0 }]) {
    assert.equal(allowance.noahCloudDayAllowance(bad, jobNeurons, now), null, JSON.stringify(bad));
  }
  assert.equal(allowance.noahNextUtcDay(Date.UTC(2026, 11, 4, 23, 59, 59, 999)), nextDay);
  assert.equal(allowance.noahNextUtcDay(nextDay), Date.UTC(2026, 11, 6));
});

void test('agent slots are full exactly at the limit and keep only a known plan', () => {
  assert.deepEqual(allowance.noahAgentSlotsAllowance({ live: 5, limit: 6, plan: 'free' }), { kind: 'agents', used: 5, limit: 6, canStart: true, resetsAt: null, plan: 'free' });
  assert.equal(allowance.noahAgentSlotsAllowance({ live: 6, limit: 6 }).canStart, false);
  assert.equal(allowance.noahAgentSlotsAllowance({ live: 7, limit: 6 }).canStart, false);
  assert.equal('plan' in allowance.noahAgentSlotsAllowance({ live: 1, limit: 50, plan: 'gold' }), false);
  assert.equal(allowance.noahAgentSlotsAllowance({ live: 1, limit: 0 }), null);
  assert.equal(allowance.noahAgentSlotsAllowance({ live: null, limit: 6 }), null);
  assert.equal(allowance.noahAgentSlotsAllowance({ live: 1 }), null, 'a missing limit is not "unlimited"');
  // 無限（limit: null）: いつも始められる。数は、何個でも持てる。
  assert.deepEqual(allowance.noahAgentSlotsAllowance({ live: 120, limit: null, plan: 'paid' }), { kind: 'agents', used: 120, limit: null, canStart: true, resetsAt: null, plan: 'paid' });
  assert.equal(allowance.noahAgentSlotsAllowance({ live: 0, limit: null }).canStart, true);
  assert.equal(allowance.noahAgentSlotsAllowance({ live: -1, limit: null }), null);
});

const terms = { schema: 'sky.linux-terms/1', version: 'v1', currency: 'USD', baseMinor: 1600, cpuUnitMs: 60_000, cpuUnitMinor: 5, includedCpuMs: 3_600_000, monthlyCapMinor: 5000, graceDays: 7, leaseSeconds: 60, retentionDays: 30, termsUrl: 'https://example.test/terms' };
const job = (fields) => ({ id: fields.id, period: '2026-12', receiptId: null, state: 'running', cpuMs: 0, computeMinor: 0, authorMinor: 0, reservedMinor: 0, ...fields });
const workspace = (jobs, extra = {}) => ({ terms, serviceStartAt: Date.UTC(2026, 10, 1), jobs, ...extra });

void test('the dedicated cloud month counts the same jobs as the bill and the cap check', () => {
  const jobs = [
    job({ id: 'done', receiptId: 'r1', state: 'completed', cpuMs: 1_000_000, computeMinor: 0, authorMinor: 300, reservedMinor: 900 }),
    job({ id: 'running', reservedMinor: 700 }),
    job({ id: 'cancelled', state: 'cancelled', reservedMinor: 999 }),
    job({ id: 'last-month', period: '2026-11', receiptId: 'r0', state: 'completed', cpuMs: 9_000_000, computeMinor: 400, authorMinor: 100 }),
  ];
  const [compute, spend] = allowance.noahLinuxMonthAllowances(workspace(jobs), now);
  assert.deepEqual(compute, { kind: 'compute-month', used: 1_000_000, limit: 3_600_000, canStart: true, resetsAt: nextMonth });
  assert.deepEqual(spend, { kind: 'spend-month', used: 1000, limit: 3400, canStart: true, resetsAt: nextMonth });
  // 請求の式（lib/sky-linux-service.ts の linuxMonthUsage）の「基本料を除いた分」と同じ数。
  const bill = linuxMonthUsage(workspace(jobs), '2026-12');
  assert.equal(spend.used, bill.maximumMinor - bill.baseMinor);
  assert.equal(spend.limit, terms.monthlyCapMinor - bill.baseMinor);
});

void test('included compute may run out without blocking, while the cap blocks once nothing is left', () => {
  const over = allowance.noahLinuxMonthAllowances(workspace([job({ id: 'a', receiptId: 'r', state: 'completed', cpuMs: 4_000_000, computeMinor: 3400 })]), now);
  assert.equal(over[0].used > over[0].limit, true);
  assert.equal(over[0].canStart, true);
  assert.equal(over[1].used, 3400);
  assert.equal(over[1].canStart, false);
  assert.deepEqual(allowance.noahLinuxMonthAllowances(workspace([], { serviceStartAt: null }), now), []);
  assert.equal(allowance.noahNextUtcMonth(Date.UTC(2026, 11, 31, 23, 59)), nextMonth);
  assert.equal(allowance.noahNextUtcMonth(Date.UTC(2027, 0, 15)), Date.UTC(2027, 1, 1));
});

function api(overrides = {}) {
  const asked = [];
  const deps = {
    authenticate: async () => 'owner-a',
    now: () => now,
    cloudReserve: NOAH_FREE_CLOUD_LIMITS.jobNeurons,
    cloudDay: async (owner) => { asked.push(['cloud', owner]); return { used: 600, limit: 2400 }; },
    linuxWorkspace: async (owner) => { asked.push(['linux', owner]); return workspace([job({ id: 'done', receiptId: 'r', state: 'completed', cpuMs: 1_800_000 })]); },
    agentSlots: async (owner) => { asked.push(['agents', owner]); return { live: 2, limit: 6, plan: 'free' }; },
    ...overrides,
  };
  return { get: allowance.createNoahAllowancesApi(deps), asked };
}
const get = (handler, method = 'GET') => handler(new Request('https://avoado.si/api/noah/usage/allowances', { method }));

void test('the allowances API answers only the signed-in owner, in a fixed order, without caching', async () => {
  const { get: handler, asked } = api();
  const response = await get(handler);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const body = await response.json();
  assert.equal(body.checkedAt, now);
  assert.equal(body.partial, false);
  assert.deepEqual(body.allowances.map((item) => item.kind), ['cloud-day', 'compute-month', 'spend-month', 'agents']);
  assert.deepEqual(body.allowances[0], { kind: 'cloud-day', used: 600, limit: 2400, canStart: true, resetsAt: nextDay, reserve: 1200 });
  assert.deepEqual(asked.map(([, owner]) => owner), ['owner-a', 'owner-a', 'owner-a']);
});

void test('a failing or malformed source is reported as partial and never hides the others', async () => {
  const failing = await (await get(api({ linuxWorkspace: async () => { throw new Error('private database detail'); } }).get)).json();
  assert.equal(failing.partial, true);
  assert.deepEqual(failing.allowances.map((item) => item.kind), ['cloud-day', 'agents']);
  assert.doesNotMatch(JSON.stringify(failing), /private database detail/);
  const malformed = await (await get(api({ cloudDay: async () => ({ used: -5, limit: 2400 }) }).get)).json();
  assert.equal(malformed.partial, true);
  assert.equal(malformed.allowances.some((item) => item.kind === 'cloud-day'), false);
  const absent = await (await get(api({ cloudDay: undefined, linuxWorkspace: async () => null, agentSlots: async () => null }).get)).json();
  assert.deepEqual(absent, { allowances: [], checkedAt: now, partial: false });
});

void test('sign-in, outages and other methods are answered without owner data', async () => {
  const signin = await get(api({ authenticate: async () => { throw new Error('UNAUTHORIZED'); } }).get);
  assert.equal(signin.status, 401);
  assert.deepEqual(await signin.json(), { error: allowance.NOAH_ALLOWANCE_MESSAGES.signin });
  const outage = await get(api({ authenticate: async () => { throw new Error('auth storage secret'); } }).get);
  assert.equal(outage.status, 503);
  assert.doesNotMatch(await outage.text(), /secret/);
  const post = await get(api().get, 'POST');
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');
});

void test('the allowances path keeps the same browser and eSIM access as the usage path', () => {
  const request = (method) => new Request('https://avoado.si/api/noah/usage/allowances', { method });
  assert.equal(noahBrowserRequestAllowed(request('GET')), true);
  assert.equal(noahEsimRequestScope(request('GET')), 'noah');
  for (const method of ['POST', 'DELETE', 'PUT']) {
    assert.equal(noahBrowserRequestAllowed(request(method)), false, method);
    assert.equal(noahEsimRequestScope(request(method)), null, method);
  }
});

function server(env, { owner = 'owner-a', live = 4, cards = 3, paid = false, linux = null } = {}) {
  const runtimeCalls = [];
  const statements = [];
  const db = {
    prepare(sql) {
      return { bind(...args) { statements.push([sql, args]); return { first: async () => (sql.includes('live_cards') ? { live_cards: cards } : { live, last_minute: 0, last_day: 1 }) }; } };
    },
  };
  const deps = new Map([
    ['cloudflare:workers', { env }],
    ['./fund-store', { database: () => db, requestUser: async () => owner }],
    ['./noah-cloud-api', { noahCloudRuntime: (config) => async (input) => { runtimeCalls.push({ config, input }); return Response.json({ used: 300, limit: 2400 }); } }],
    ['./noah-cloud-contract', { noahCloudDigest: async (value) => 'digest:' + value, NOAH_FREE_CLOUD_LIMITS }],
    ['./noah-flags', flags],
    ['./noah-intake-db', intakeDb],
    ['./noah-intake-listing', listing],
    ['./noah-plan', plan],
    ['./noah-reviewer', reviewer],
    ['./noah-shelf', shelf],
    ['./noah-plan-server', { noahPlanSource: () => async () => paid }],
    ['./sky-linux-service-store', { linuxServiceStore: () => ({ ownerResponse: async () => linux ?? { workspace: null, access: null } }) }],
  ]);
  const loaded = loadRouteFixture(new URL('../lib/noah-allowance-server.ts', import.meta.url), deps);
  return { deps: loaded.noahAllowanceDependencies(), runtimeCalls, statements };
}
const request = new Request('https://avoado.si/api/noah/usage/allowances');
// 読み込んだ部品は別の vm の中で動くので、比べる前に、ふつうの値へ写す。
const plain = (value) => JSON.parse(JSON.stringify(value));

void test('production wiring reads the free cloud only for the free-cloud worker, with the owner digest', async () => {
  const off = server({});
  assert.equal(off.deps.cloudDay, undefined);
  const wrong = server({ NOAH_CLOUD_MODE: 'free', NOAH_CLOUD_URL: 'https://evil.example.test' });
  assert.equal(wrong.deps.cloudDay, undefined);
  const free = server({ NOAH_CLOUD_MODE: 'free', NOAH_CLOUD_URL: 'https://noah-free-cloud-agents.fixture.workers.dev', NOAH_CLOUD_KEY: 'k'.repeat(32) });
  const owner = await free.deps.authenticate(request);
  assert.deepEqual(plain(await free.deps.cloudDay(owner)), { used: 300, limit: 2400 });
  assert.deepEqual(plain(free.runtimeCalls.map(({ input }) => input)), [{ action: 'owner-usage', owner: 'digest:owner-a' }]);
  assert.equal(free.deps.cloudReserve, NOAH_FREE_CLOUD_LIMITS.jobNeurons);
});

void test('production wiring counts agent slots exactly like the connect gate', async () => {
  const closed = server({});
  assert.equal(await closed.deps.agentSlots(await closed.deps.authenticate(request)), null);
  const reviewerOnly = server({ NOAH_REVIEWER_USER_IDS: 'owner-a' });
  assert.deepEqual(plain(await reviewerOnly.deps.agentSlots(await reviewerOnly.deps.authenticate(request))), { live: 4, limit: 50 });
  const open = server({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true', NOAH_ASK_LIMITS: JSON.stringify({ connectLive: 20 }) });
  assert.deepEqual(plain(await open.deps.agentSlots('owner-a')), { live: 4, limit: 20 });
  assert.match(open.statements[0][0], /FROM noah_connections WHERE owner_id = \? AND disconnected_at IS NULL/);
  const free = server({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true', NOAH_PLAN_LIMITS: 'true' });
  assert.deepEqual(plain(await free.deps.agentSlots('owner-a')), { live: 3, limit: shelf.NOAH_PLAN_CARDS.free, plan: 'free' });
  const paid = server({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true', NOAH_PLAN_LIMITS: 'true' }, { paid: true });
  assert.deepEqual(plain(await paid.deps.agentSlots('owner-a')), { live: 3, limit: shelf.NOAH_PLAN_CARDS.paid, plan: 'paid' });
});

void test('production wiring shows the dedicated cloud only to an owner who can read it', async () => {
  const payload = workspace([]);
  assert.equal(await server({}).deps.linuxWorkspace('owner-a'), null);
  assert.equal(await server({}, { linux: { workspace: { payload }, access: { canRead: false } } }).deps.linuxWorkspace('owner-a'), null);
  assert.equal(await server({}, { linux: { workspace: { payload }, access: { canRead: true } } }).deps.linuxWorkspace('owner-a'), payload);
});

void test('the route is a thin entry to the allowances API', async () => {
  const route = loadRouteFixture(new URL('../app/api/noah/usage/allowances/route.ts', import.meta.url), new Map([
    ['@/lib/noah-allowance', allowance],
    ['@/lib/noah-allowance-server', { noahAllowanceDependencies: () => ({ authenticate: async () => 'owner-a', now: () => now, cloudReserve: 1200, agentSlots: async () => ({ live: 1, limit: 6 }) }) }],
  ]));
  const response = await route.GET(request);
  assert.deepEqual(await response.json(), { allowances: [{ kind: 'agents', used: 1, limit: 6, canStart: true, resetsAt: null }], checkedAt: now, partial: false });
});

void test('when the plan reader cannot read yet, agent slots use today\'s connect limit, exactly like the connect gate', async () => {
  // 定期便の台帳の表がまだ無い時など、有料の読み方は null（今は読めない）を返す。接続の受付（lib/noah-connect.ts）は、その時は料金ごとの数を使わない。
  // 残りの枠も同じく、今の上限（NOAH_ASK_LIMITS の connectLive）で数え、カードの数は読まず、料金の印も付けない。
  const unread = server({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true', NOAH_PLAN_LIMITS: 'true', NOAH_ASK_LIMITS: JSON.stringify({ connectLive: 20 }) }, { paid: null });
  assert.deepEqual(plain(await unread.deps.agentSlots('owner-a')), { live: 4, limit: 20 });
  assert.equal(unread.statements.some(([sql]) => sql.includes('live_cards')), false);
  // 読めるようになれば、料金ごとの数に戻る（無料 6）。
  const readable = server({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true', NOAH_PLAN_LIMITS: 'true', NOAH_ASK_LIMITS: JSON.stringify({ connectLive: 20 }) }, { paid: false });
  assert.deepEqual(plain(await readable.deps.agentSlots('owner-a')), { live: 3, limit: shelf.NOAH_PLAN_CARDS.free, plan: 'free' });
});
