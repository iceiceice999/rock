// 毎分の合図の、段ごとの失敗の受け止めと、予定の数（W-noah-standing-4）。本物の route と予定の処理を、偽の相手で動かす。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahSchedules } from '../lib/noah-schedules.ts';

const ts = createRequire(import.meta.url)('typescript');
const SECRET = '本人の秘密の文 owner-a';

/** 本物の route。記録（console.error）を集める。 */
function route(over = {}, authorized = true) {
  const errors = [], ran = [];
  const service = (name, value) => () => ({ tick: async () => { ran.push(name); return value; } });
  const deps = {
    'cloudflare:workers': { env: { EVE_TELEGRAM_KEY: 'synthetic' } },
    '@/lib/eve-telegram-server': { eveTelegramServer: () => ({ sweep: async () => { ran.push('eve-telegram'); } }) },
    '@/lib/noah-automation-auth': { automationWakeAuthorized: async () => authorized },
    '@/lib/noah-cloud-server': { noahScheduleService: service('schedules', { processed: 1, failed: 0 }) },
    '@/lib/noah-push-server': { noahPushService: service('notifications', { sent: 0 }) },
    '@/lib/noah-sns-server': { noahSnsService: service('sns', { sns: 1 }) },
    '@/lib/noah-x-likes-server': { noahXLikesService: service('xLikes', { likes: 1 }) },
    '@/lib/noah-standing-server': { noahStandingService: service('standing', { started: 2 }) },
    '@/lib/noah-hands-device-server': { sweepNoahHandDispatches: async () => { ran.push('hands'); } },
    '@/lib/noah-proposal-scoring-server': { stepNoahProposalScoring: async () => { ran.push('scoring'); } },
    '@/lib/noah-hand-terms-server': { sweepNoahMandateTerms: async () => { ran.push('mandateTerms'); } },
    '@/lib/noah-hands-after-service': { sweepNoahHandsAfter: async () => { ran.push('handsAfter'); } },
    '@/lib/noah-trust-server': { noahTrustService: service('trust') },
    '@/lib/noah-bunshin-server': { noahBunshinService: service('bunshin') },
    '@/lib/eve-revenue-server': { tickRevenue: async () => { ran.push('revenue'); } },
    '@/lib/noah-port-day-server': { noahPortDayNotices: service('portDay') },
    '@/lib/noah-daily-digest-server': { noahMandateDigestTick: async () => { ran.push('mandateDigest'); } },
    '@/lib/noah-link-use-server': { tickNoahLinkUses: async () => { ran.push('linkUses'); } },
    '@/lib/noah-referral-server': { noahReferralService: service('referral') },
    '@/lib/eve-learning-server': { eveLearningService: service('learning') },
    '@/lib/noah-identity-seal-server': { noahIdentitySealKeeper: service('sealKeeper') },
    '@/lib/eve-need-builder': { eveNeedBuilderTick: async () => { ran.push('needBuilder'); } },
    ...over,
  };
  const { outputText } = ts.transpileModule(readFileSync(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  runInNewContext(outputText, { exports, Response, console: { error: (...args) => errors.push(args) }, require: (name) => { assert.ok(Object.hasOwn(deps, name), name); return deps[name]; } });
  return { errors, ran, post: async () => { const r = await exports.POST(new Request('https://avoado.si/api/noah/automation/tick', { method: 'POST', body: '{}' })); return { status: r.status, body: await r.json() }; } };
}

void test('予定・通知の処理が落ちても、standing の答えが返り、後ろの段も動く。記録は段の名前だけ', async () => {
  const later = ['sns', 'xLikes', 'standing', 'hands', 'scoring', 'mandateTerms', 'handsAfter', 'trust', 'mandateDigest', 'bunshin', 'revenue', 'linkUses', 'portDay', 'referral', 'learning', 'needBuilder', 'sealKeeper', 'eve-telegram'];
  const broken = { schedules: ['@/lib/noah-cloud-server', 'noahScheduleService'], notifications: ['@/lib/noah-push-server', 'noahPushService'] };
  const ways = [() => ({ tick: async () => { throw new Error(SECRET); } }), () => { throw new Error(SECRET); }];
  for (const [stage, [module, name]] of Object.entries(broken)) for (const way of ways) {
    const r = route({ [module]: { [name]: way } }), { status, body } = await r.post();
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ['schedules', 'notifications', 'sns', 'xLikes', 'standing']);
    assert.equal(body[stage], null);
    assert.deepEqual(body.standing, { started: 2 });
    assert.deepEqual(r.ran.filter((x) => later.includes(x)), later);
    assert.deepEqual(r.errors.map((args) => args.map((x) => JSON.parse(x))), [[{ event: 'noah-tick', stage, outcome: 'error' }]]);
    assert.ok(!JSON.stringify([r.errors, body]).includes(SECRET));
  }
});

void test('全部が動く時は、記録を出さない。合図の鍵が違う時は、何も動かさない', async () => {
  const ok = route(), { body } = await ok.post();
  assert.deepEqual([body.schedules, body.notifications, ok.errors], [{ processed: 1, failed: 0 }, { sent: 0 }, []]);
  const refused = route({}, false);
  assert.equal((await refused.post()).status, 401);
  assert.deepEqual(refused.ran, []);
});

void test('Telegramの鍵が無ければ掃除を呼ばない。失敗時は段の名前だけを残す', async () => {
  const off = route({ 'cloudflare:workers': { env: {} } });
  await off.post();
  assert.ok(!off.ran.includes('eve-telegram'));
  assert.deepEqual(off.errors, []);
  const broken = route({ '@/lib/eve-telegram-server': { eveTelegramServer: () => ({ sweep: async () => { throw new Error(SECRET); } }) } });
  const { status, body } = await broken.post();
  assert.equal(status, 200);
  assert.deepEqual(body.standing, { started: 2 });
  assert.deepEqual(broken.errors.map(([line]) => JSON.parse(line)), [{ event: 'noah-tick', stage: 'eve-telegram', outcome: 'error' }]);
  assert.ok(!JSON.stringify([broken.errors, body]).includes(SECRET));
});

/** 時刻が来た予定を n 件持つ、本物の予定の処理。1 件ごとに costMs だけ時計が進む。 */
async function schedules(t, n, costMs) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  let clock = Date.UTC(2026, 11, 25);
  const starts = [], target = { projectId: 'project-' + 'a'.repeat(64), connectionId: randomUUID(), digest: 'b'.repeat(64), name: 'Synthetic' };
  const service = createNoahSchedules({
    db: d1(sql).db, now: () => clock, enabled: true, authenticate: async () => 'x', inspect: async () => target, authorize: async () => {},
    start: async (owner) => { starts.push(owner); clock += costMs; return { state: 'returned' }; }, poll: async () => null,
  });
  const dueAt = clock + 60_000;
  for (let i = 0; i < n; i++) {
    const spec = { ...target, prompt: 'x', firstAt: dueAt, intervalMs: null, maxRuns: 1, expiresAt: dueAt + 86_400_000, timeZone: 'Asia/Tokyo' };
    const row = service.store.record(randomUUID(), { spec, state: 'active', nextAt: dueAt, attempts: 0, current: null, history: [] }, 'x');
    await service.store.create(`owner-${i}`, row, 5);
  }
  clock = dueAt;
  return { service, starts };
}

void test('予定が 20 行より多い時: 時間が残っていれば、同じ合図で全部進む', async (t) => {
  const f = await schedules(t, 55, 10);
  assert.deepEqual(await f.service.tick(), { processed: 55, failed: 0 });
  assert.equal(new Set(f.starts).size, 55);
  assert.deepEqual(await f.service.tick(), { processed: 0, failed: 0 });
  assert.equal(f.starts.length, 55);
});

void test('時間が切れたら、残りは次の合図へ回る。同じ行を 2 回始めない', async (t) => {
  const f = await schedules(t, 55, 800); // 25 件で 20 秒
  assert.deepEqual(await f.service.tick(), { processed: 25, failed: 0 });
  assert.equal((await f.service.tick()).processed, 25);
  assert.equal((await f.service.tick()).processed, 5);
  assert.equal(f.starts.length, 55);
  assert.equal(new Set(f.starts).size, 55);
});

void test('1 件がとても遅い時も、今までの 20 行は進む', async (t) => {
  const f = await schedules(t, 30, 5_000);
  assert.equal((await f.service.tick()).processed, 20);
  assert.equal((await f.service.tick()).processed, 10);
  assert.equal(new Set(f.starts).size, 30);
});
