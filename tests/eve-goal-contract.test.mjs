// 目的を持つ仕事の共通の形（docs/precedents/rulings/eve-goal-agent.md の W-1・受入の条件 5）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { EVE_GOAL_TRIGGERS, eveGoal, goalAsk, goalRequest, goalSchedule, goalStanding } from '../lib/eve-goal-contract.ts';
import { createNoahSchedules } from '../lib/noah-schedules.ts';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_CONFIRM } from '../lib/noah-standing-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_WISH_CAST } from '../lib/noah-wish-cast.ts';
import { NOAH_INSTANT_IDS, noahInstant } from '../lib/noah-wish-instant.ts';
import { d1 } from './fixtures/noah/sns.mjs';
import { standingFixture, OWNER, AGENT, NOW, HOUR, DAY, CONN } from './fixtures/noah/standing.mjs';

const TZ = 'Asia/Tokyo';
const TARGET = { projectId: 'project-' + 'a'.repeat(64), connectionId: randomUUID(), digest: 'b'.repeat(64), name: '集計係' };
const triggers = { once: { kind: 'once' }, at: { kind: 'at', at: NOW + HOUR }, every: { kind: 'every', firstAt: NOW + HOUR, everyMs: DAY }, new: { kind: 'new', firstAt: NOW + HOUR, everyMs: HOUR } };
const goal = (patch = {}) => ({
  goal: '月の集計を仕上げる', trigger: triggers.once, inputs: ['経費の明細'], outputs: ['集計表'], acceptance: ['件数が合う', '合計が合う'],
  end: { achieved: true, ownerStop: true, until: null, runs: null }, dailyRuns: 4, ...patch,
});

void test('暮らしの例 12 件は、全部 once で表せる。数えたきっかけの種類と、形の種類が合う', () => {
  assert.equal(NOAH_INSTANT_IDS.length, 12);
  for (const id of NOAH_INSTANT_IDS) {
    const { does, example } = NOAH_WISH_CAST[id];
    const result = noahInstant(id, example, new Date(2026, 11, 25, 9));
    const value = goal({ goal: does, inputs: [example], outputs: [does], acceptance: ['答えが 1 回で返る'] });
    assert.ok(result?.blocks.length);
    assert.ok(goalAsk(value, NOW).prompt.includes(example));
  }
  const counted = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('../scripts/noah-agent-common-steps.mjs', import.meta.url))], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  assert.deepEqual(counted.instant.triggers, { once: 12 });
  assert.deepEqual(Object.keys(counted.business.triggers), [...EVE_GOAL_TRIGGERS]);
  assert.equal(Object.values(counted.business.triggers).reduce((a, b) => a + b), counted.business.steps);
});

void test('同じ目的を 4 つのきっかけで写しても、目的・成果・合格の条件が変わらない', () => {
  const texts = [
    goalAsk(goal(), NOW).prompt,
    goalSchedule(goal({ trigger: triggers.at }), TARGET, TZ, NOW).prompt,
    goalStanding(goal({ trigger: triggers.every }), TZ).request,
    goalStanding(goal({ trigger: triggers.new }), TZ).request,
  ];
  assert.equal(new Set(texts).size, 1);
  for (const word of ['月の集計を仕上げる', '経費の明細', '集計表', '件数が合う', '合計が合う']) assert.ok(texts[0].includes(word));
  // 違うきっかけの運び手には渡せない。
  assert.throws(() => goalAsk(goal({ trigger: triggers.every }), NOW));
  assert.throws(() => goalSchedule(goal(), TARGET, TZ, NOW));
  assert.throws(() => goalStanding(goal({ trigger: triggers.at }), TZ));
});

void test('知らない欄・足りない欄・範囲の外を断る。達成と本人の停止は外せない', () => {
  const { dailyRuns: _, ...missing } = goal();
  const end = goal().end;
  for (const bad of [
    null, [], missing, goal({ model: 'x' }), goal({ allow: ['send'] }), goal({ end: { ...end, extra: 1 } }), goal({ end: { ...end, ownerStop: false } }), goal({ end: { ...end, achieved: false } }),
    goal({ trigger: { kind: 'once', at: NOW } }), goal({ trigger: { kind: 'always' } }), goal({ trigger: null }), goal({ trigger: { ...triggers.every, everyMs: 0 } }), goal({ trigger: { ...triggers.new, everyMs: 900_000 } }), goal({ trigger: { ...triggers.new, model: 'x' } }),
    goal({ dailyRuns: 0 }), goal({ dailyRuns: 13 }), goal({ goal: '' }), goal({ goal: 'a\nb' }), goal({ goal: 'あ'.repeat(401) }), goal({ outputs: [] }), goal({ acceptance: ['a', 'a'] }),
    goal({ acceptance: ['あ'.repeat(200), 'い'.repeat(200)] }), goal({ inputs: Array.from({ length: 6 }, (_v, i) => i + 'あ'.repeat(390)) }),
    goal({ end: { ...end, runs: 2 } }), goal({ end: { ...end, runs: 0 } }), goal({ trigger: triggers.every, end: { ...end, until: NOW + HOUR } }),
  ]) assert.throws(() => eveGoal(bad), JSON.stringify(bad)?.slice(0, 120));
  assert.deepEqual(eveGoal(goal()), goal());
});

void test('終わり方の写し: 期限と回数。写した物に、許可・接続・操作の番号は入らない', () => {
  const end = goal().end;
  const every = goalStanding(goal({ trigger: triggers.every, end: { ...end, runs: 3 } }), TZ);
  assert.equal(every.untilAt, NOW + HOUR + 3 * DAY - 1);
  assert.equal(goalStanding(goal({ trigger: triggers.every, end: { ...end, runs: 3, until: NOW + DAY } }), TZ).untilAt, NOW + DAY);
  assert.throws(() => goalStanding(goal({ trigger: triggers.new, end: { ...end, runs: 3 } }), TZ), /期限/);
  assert.deepEqual(Object.keys(every).sort(), ['dailyRuns', 'everyMs', 'firstAt', 'request', 'timeZone', 'trigger', 'untilAt']);
  assert.throws(() => goalAsk(goal({ end: { ...end, until: NOW } }), NOW), /期限/);
  assert.throws(() => goalStanding(goal({ trigger: triggers.every }), 'Mars/Base'));
  // 予定の運び手の範囲（30 日）は、今ある確かめがそのまま断る。
  assert.throws(() => goalSchedule(goal({ trigger: { kind: 'at', at: NOW + 31 * DAY } }), TARGET, TZ, NOW));
  assert.equal(goalSchedule(goal({ trigger: { kind: 'at', at: NOW + 30 * DAY } }), TARGET, TZ, NOW).expiresAt, NOW + 30 * DAY);
});

void test('at の写しが、今ある予定の入口と合図で、1 回だけ動く', async (t) => {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  let clock = NOW;
  const starts = [];
  const service = createNoahSchedules({
    db: d1(sql).db, enabled: true, now: () => clock, authenticate: async () => OWNER, inspect: async () => TARGET, authorize: async () => {},
    start: async (owner, spec) => { starts.push({ owner, prompt: spec.prompt }); return { state: 'returned' }; }, poll: async () => null,
  });
  const value = goal({ trigger: triggers.at });
  const response = await service.handle(new Request('https://noah.test/api', {
    method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) },
    body: JSON.stringify({ action: 'create', id: randomUUID(), revision: 0, confirm: 'noah-schedule/1', spec: goalSchedule(value, TARGET, TZ, clock) }),
  }));
  assert.equal(response.status, 201);
  await service.tick();
  assert.equal(starts.length, 0);
  for (let i = 0; i < 3; i += 1) { clock += HOUR; await service.tick(); }
  assert.deepEqual(starts, [{ owner: OWNER, prompt: goalRequest(eveGoal(value)) }]);
});

void test('every と new の写しが、今ある続けて任せる入口と本体で動く。new は update で選び方が残る', async (t) => {
  for (const kind of ['every', 'new']) {
    const f = standingFixture(t);
    const api = createNoahStandingApi({
      open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => OWNER,
      agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null }, inspect: async () => ({ ...f.rt.inspect }), authorize: async () => {}, closedRuns: async () => true,
    });
    const post = async (body) => {
      const r = await api(new Request('https://noah.test/api', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
      return { status: r.status, body: await r.json() };
    };
    const input = goalStanding(goal({ trigger: { ...triggers[kind], everyMs: HOUR } }), TZ);
    const made = await post({ action: 'enable', agentId: AGENT, connectionId: CONN, confirm: NOAH_STANDING_CONFIRM, ...input });
    assert.equal(made.status, 201);
    assert.equal(made.body.agents[0].schedule.trigger, kind === 'new' ? 'new' : undefined);
    f.advance(HOUR);
    await f.engine.tick();
    assert.equal(f.rt.starts.length, kind === 'every' ? 1 : 0);
    if (kind === 'every') { assert.equal(f.context().request, input.request); continue; }
    // 今の画面（trigger を送らない）が直しても、「新しい事があった時だけ」は消えない。はっきり every を選べば変わる。
    const { trigger: _, ...plain } = { ...input, firstAt: f.time() + HOUR };
    const kept = await post({ action: 'update', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, revision: f.agentRow().revision, ...plain });
    assert.equal(kept.body.agents[0].schedule.trigger, 'new');
    const changed = await post({ action: 'update', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, revision: f.agentRow().revision, ...plain, trigger: 'every' });
    assert.equal(changed.body.agents[0].schedule.trigger, undefined);
    for (const bad of [{ trigger: 'always' }, { trigger: 'new', everyMs: 0 }]) assert.equal((await post({ action: 'update', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, revision: f.agentRow().revision, ...plain, ...bad })).status, 400);
    // 新しい事（本人の伝言）があれば動き、依頼の文も届く。
    await f.message();
    await f.engine.tick();
    assert.equal(f.rt.starts.length, 1);
    assert.equal(f.context().request, input.request);
  }
});
