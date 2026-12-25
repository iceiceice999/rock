// 最初の入金の前の試しの人と、続けて任せる Agent（W-noah-standing-1）。
// 判定は本物の lib/noah-standing-server.ts と lib/noah-first-earning.ts。D1 は手元の記憶の中、クラウドと通知は偽物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { standingFixture, OWNER, OTHER, AGENT, AGENT2, MIN, DAY, CONN, DIGEST, SKEY } from './fixtures/noah/standing.mjs';
import { createNoahStandingEngine } from '../lib/noah-standing-engine.ts';
import { noahFirstEarningStore } from '../lib/noah-first-earning.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_STANDING_MESSAGES } from '../lib/noah-i18n-standing.ts';

const lib = (name) => import(new URL(`../lib/${name}.ts`, import.meta.url).href);
const REAL = ['noah-agent-upload', 'noah-cloud-api', 'noah-cloud-contract', 'noah-first-earning', 'noah-personal-agents', 'noah-registration-after', 'noah-reviewer', 'noah-sns-accounts',
  'noah-standing-api', 'noah-standing-contract', 'noah-standing-engine', 'noah-standing-store', 'owner-intent'];
async function server({ esim = new Set(), env = {}, cloud = null, user = OWNER } = {}) {
  const deps = new Map();
  for (const name of REAL) deps.set(`./${name}`, await lib(name));
  deps.set('cloudflare:workers', { env });
  deps.set('./fund-store', { requestUser: async () => user });
  deps.set('./noah-cloud-server', { noahCloudDependencies: () => cloud });
  deps.set('./noah-push-server', { noahPushService: () => ({ notifyOwner: async () => true }) });
  deps.set('./noah-hands-server', { noahHandsRunner: () => undefined, noahRegistrationAfterParts: () => null });
  deps.set('./noah-daily-digest-server', { noahDigestedSince: () => async () => false });
  deps.set('./noah-plan-server', { noahPlanSource: () => async (owner) => { if (esim.broken) throw new Error('plan'); return esim.has(owner); } });
  return loadRouteFixture(new URL('../lib/noah-standing-server.ts', import.meta.url), deps);
}

/** 続けて任せる仕組みを、本物の「閉じても続く人か」につなぐ。 */
async function world(t, { firstEarning = true } = {}) {
  const f = standingFixture(t, { closed: [] }), esim = new Set();
  f.sql.exec(readFileSync(new URL('../drizzle/0060_noah_first_earning.sql', import.meta.url), 'utf8'));
  const { standingClosedRuns, standingTrial } = await server({ esim });
  const trial = standingTrial({ db: f.db, firstEarning });
  const closedRuns = standingClosedRuns({}, trial);
  const starts = [], jobs = new Map(), pushes = [];
  const engine = createNoahStandingEngine({
    store: f.store, cipher: f.cipher, now: f.time, uuid: f.uuid, spreadMs: 0, log: () => {},
    agents: { async get(owner, id) { return f.agents.get(`${owner}:${id}`) ?? null; } },
    runtime: {
      async inspect() { return { connectionId: CONN, connected: true, digest: DIGEST }; },
      async start(owner, input) { starts.push(owner); jobs.set(input.runId, { state: 'returned', text: '済み' }); return { kind: 'admitted', state: 'queued' }; },
      async poll(_owner, input) { return jobs.get(input.runId) ?? null; },
    },
    closedRuns, trialEndedAt: trial && (async (owner) => { const now = await trial(owner); return now.state === 'ended' ? now.at : null; }),
    notify: async (owner, source) => { pushes.push([owner, source]); },
  });
  const earning = noahFirstEarningStore(f.db);
  /** 試しに入れる（stage は、入金の確認の前後だけを、表の決まりに合う形で書く）。 */
  const enroll = async (owner) => earning.enroll(await ownerScopeFor(owner), 'reviewer', f.time());
  const digest = (n) => String(n).padStart(64, '0');
  const stage = async (owner, value, n = 1) => {
    const paid = ['bank_reported', 'bank_confirmed'].includes(value);
    f.sql.prepare('UPDATE noah_first_earnings SET stage = ?, order_digest = ?, payout_digest = ?, amount_yen = ?, bank_date = ?, updated_at = ?, revision = revision + 1 WHERE owner_scope = ?')
      .run(value, digest(n), value === 'bank_confirmed' ? digest(n) : null, paid ? 1000 : null, paid ? '2026-12-13' : null, f.time(), await ownerScopeFor(owner));
  };
  async function waiting(owner, agentId = AGENT) {
    f.agents.set(`${owner}:${agentId}`, f.agents.get(`${OWNER}:${AGENT}`));
    await f.entrust({ owner, agentId, firstAt: f.time() + 30 * DAY });
    await engine.checkClosed(owner);
    await f.message(owner, agentId);
  }
  const ended = () => f.rows('noah_standing_messages', "code = 'trial-ended'");
  return { f, engine, starts, pushes, esim, closedRuns, trial, enroll, stage, waiting, ended };
}

void test('無料の人の古い待ちが 200 件あっても、試しの人の待ち 1 件が、次の合図で始まる', async (t) => {
  const w = await world(t);
  for (let i = 0; i < 200; i += 1) await w.waiting(`user-free-${String(i).padStart(3, '0')}`);
  w.f.advance(MIN);
  await w.enroll(OWNER);
  await w.waiting(OWNER);
  await w.engine.tick();
  assert.deepEqual(w.starts, [OWNER]);
  assert.equal(w.f.count('noah_standing_events', "status = 'pending'"), 200);
  assert.equal(w.ended().length, 0);
});

void test('試しの段ごとの判定: 入金の確認の前は真、確認の後と停止は偽。eSIM があれば、いつも真', async (t) => {
  const w = await world(t);
  assert.equal(await w.closedRuns(OWNER), false, '参加していない人');
  await w.enroll(OWNER);
  for (const [value, open] of [['preparing', true], ['contracted', true], ['delivered', true], ['payout_pending', true], ['bank_reported', true], ['bank_confirmed', false], ['cancelled', false]]) {
    await w.stage(OWNER, value);
    assert.equal(await w.closedRuns(OWNER), open, value);
    w.esim.add(OWNER);
    assert.equal(await w.closedRuns(OWNER), true, `${value}・eSIM`);
    w.esim.delete(OWNER);
  }
  assert.equal(await w.closedRuns(OTHER), false, 'ほかの人には効かない');
});

void test('受付（NOAH_FIRST_EARNING）が閉じている時は、試しの人はいない（表も読まない）', async (t) => {
  const w = await world(t, { firstEarning: false });
  await w.enroll(OWNER);
  w.f.sql.exec('ALTER TABLE noah_first_earnings RENAME TO gone');
  assert.equal(w.trial, undefined);
  assert.equal(await w.closedRuns(OWNER), false);
});

void test('入金を確かめた後は、eSIM が無ければ次の合図から始まらない。eSIM があれば始まる。画面からの「進めて」では進む', async (t) => {
  const w = await world(t);
  for (const [i, owner] of [OWNER, OTHER].entries()) { await w.enroll(owner); await w.waiting(owner); w.f.advance(1); await w.stage(owner, 'bank_confirmed', i + 1); }
  w.esim.add(OTHER);
  await w.engine.tick();
  assert.deepEqual(w.starts, [OTHER], '印（closed_ok）が 1 のまま残っていても、始める直前に止める');
  assert.equal(w.f.agentRow(OWNER).closed_ok, 0);
  assert.equal(w.f.count('noah_standing_events', "owner_id = ? AND status = 'pending'", OWNER), 1, '待ちは消さない');
  for (let i = 0; i < 3; i += 1) { w.f.advance(10 * MIN); await w.engine.tick(); }
  assert.deepEqual(w.starts, [OTHER]);
  assert.deepEqual(w.ended().map((m) => m.owner_id), [OWNER], 'eSIM の人には、戻った知らせを出さない');
  assert.equal((await w.engine.pump(OWNER)).started, 1);
  assert.deepEqual(w.starts, [OTHER, OWNER]);
});

void test('戻った知らせは、Agent が 2 つでも、合図が重なっても、読んだ後でも、確認をやり直しても、1 回だけ', async (t) => {
  const w = await world(t);
  await w.enroll(OWNER);
  await w.waiting(OWNER); w.f.advance(1); await w.waiting(OWNER, AGENT2);
  w.f.advance(1);
  await w.stage(OWNER, 'bank_confirmed');
  await Promise.all([w.engine.tick(), w.engine.tick(), w.engine.checkClosed(OWNER)]);
  const [row] = w.ended();
  assert.deepEqual([w.ended().length, row.agent_id, row.kind, row.content_cipher], [1, AGENT, 'notice', null]);
  await w.f.store.markRead(OWNER, AGENT, w.f.time());
  await w.stage(OWNER, 'payout_pending');
  assert.equal(await w.closedRuns(OWNER), true);
  await w.stage(OWNER, 'bank_confirmed');
  // 1 つ目の Agent を止めて、知らせる相手の Agent が替わっても、増えない。
  await w.f.store.systemState(OWNER, AGENT, 'paused', 'owner', w.f.time());
  for (let i = 0; i < 4; i += 1) { w.f.advance(10 * MIN); await w.engine.tick(); await w.engine.checkClosed(OWNER); }
  assert.equal(w.ended().length, 1);
  w.f.advance(DAY);
  await w.engine.dispatch({});
  assert.deepEqual(w.pushes.filter(([, source]) => source === `standing:${String(row.id)}`), [[OWNER, `standing:${String(row.id)}`]], '鳴らすのも 1 回');
});

void test('入金の確認の時に eSIM だった人が、ずっと後に eSIM をやめても「試しが終わった」と言わない。7 日以内なら 1 回だけ言う', async (t) => {
  for (const [days, times] of [[7, 1], [8, 0], [120, 0]]) {
    const w = await world(t);
    await w.enroll(OWNER); await w.waiting(OWNER); w.f.advance(1);
    await w.stage(OWNER, 'bank_confirmed');
    w.esim.add(OWNER);
    await w.engine.checkClosed(OWNER);
    assert.equal(w.ended().length, 0, 'eSIM の間は言わない');
    w.f.advance(days * DAY);
    w.esim.delete(OWNER);
    for (let i = 0; i < 2; i += 1) assert.equal(await w.engine.checkClosed(OWNER), false);
    assert.equal(w.ended().length, times, `${days} 日後`);
  }
});

void test('戻っていない人には言わない: 入金の後に任せ始めた人・停止した人・参加していない人', async (t) => {
  const w = await world(t), late = 'user-late', stopped = 'user-stopped';
  await w.enroll(late); await w.stage(late, 'bank_confirmed');
  w.f.advance(1);
  await w.waiting(late);
  await w.enroll(stopped); await w.waiting(stopped); w.f.advance(1); await w.stage(stopped, 'cancelled', 2);
  await w.waiting(OTHER);
  for (let i = 0; i < 2; i += 1) { await w.engine.tick(); w.f.advance(10 * MIN); }
  assert.deepEqual([w.starts, w.ended()], [[], []]);
});

void test('契約か試しの様子を読めない時は、印を変えず、始めず、戻った知らせも出さない。試しは eSIM の後に読む', async (t) => {
  const w = await world(t);
  await w.enroll(OWNER); await w.waiting(OWNER);
  w.f.sql.exec('ALTER TABLE noah_first_earnings RENAME TO gone');
  await assert.rejects(w.closedRuns(OWNER));
  await w.engine.tick();
  assert.deepEqual([w.starts, w.f.agentRow().closed_ok, w.ended().length], [[], 1, 0]);
  w.f.sql.exec('ALTER TABLE gone RENAME TO noah_first_earnings');
  w.esim.broken = true;
  await assert.rejects(w.closedRuns(OWNER), /plan/);
  w.esim.broken = false;
  w.f.advance(10 * MIN);
  await w.engine.tick();
  assert.deepEqual(w.starts, [OWNER]);
});

void test('期限で消えた待ちの知らせは、試しの人にも出る。無料の人と、試しが終わった人には出ない', async (t) => {
  const w = await world(t), free = 'user-free', done = 'user-done';
  for (const [i, owner] of [OWNER, done].entries()) { await w.enroll(owner); await w.waiting(owner); if (i) { w.f.advance(1); await w.stage(owner, 'bank_confirmed'); await w.engine.checkClosed(owner); } }
  await w.waiting(free);
  w.f.advance(DAY);
  await w.engine.sweep({});
  assert.deepEqual(w.f.rows('noah_standing_messages', "code = 'expired'").map((m) => m.owner_id), [OWNER]);
  assert.equal(w.f.count('noah_standing_events', "reason = 'expired'"), 3);
});

void test('組み立て: 本番の入口も、試しの人を「閉じても続く」と返し、入金の確認の後は戻って、知らせを 1 つ見せる', async (t) => {
  const w = await world(t);
  w.f.set(Date.now()); // 本番の入口は本物の時計を使う。入金の確認を、今の事にする。
  const cloud = { db: w.f.db, freeRuntime: true, firstEarning: true, authorize: async () => {}, directory: async () => [], runtime: async () => Response.json({}) };
  const { noahStandingService } = await server({ cloud, env: { NOAH_STANDING: 'on', NOAH_STANDING_KEY: SKEY } });
  w.f.sql.exec('CREATE TABLE IF NOT EXISTS work_jobs (id TEXT, user_id TEXT, payload TEXT, updated_at TEXT)');
  const service = noahStandingService();
  const url = 'https://avoado.si/api/noah/standing', scope = await ownerScopeFor(OWNER);
  const { OWNER_SCOPE_HEADER } = await lib('owner-intent');
  const get = async () => (await service.handle(new Request(url))).json();
  const read = async () => (await service.handle(new Request(url, { method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ action: 'read', agentId: AGENT }) }))).json();
  assert.equal((await get()).closedRuns, false);
  await w.enroll(OWNER); await w.f.entrust();
  assert.equal((await get()).closedRuns, true);
  w.f.advance(1);
  await w.stage(OWNER, 'bank_confirmed');
  for (let i = 0; i < 2; i += 1) {
    const view = await read();
    assert.equal(view.closedRuns, false);
    assert.deepEqual(view.messages.map((m) => m.code), ['trial-ended']);
  }
});

void test('戻った知らせの文は、画面にあり、対応している言葉の全部に訳がある', () => {
  const text = readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8').match(/case 'trial-ended': return '([^']+)'/)?.[1];
  assert.ok(text);
  assert.equal(NOAH_STANDING_MESSAGES[text]?.length, 5);
  assert.ok(NOAH_STANDING_MESSAGES[text].every((line) => line.trim()));
});
