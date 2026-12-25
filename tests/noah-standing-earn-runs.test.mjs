// 「稼ぐ」の印の Agent の初めの回数と、モデルを使わない見張りを数えない事（W-noah-standing-3）。
// 手元の記憶の中の D1 と、偽のクラウドだけで確かめる。外へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { standingFixture, OWNER, OTHER, AGENT, AGENT2, PLAN, CONN, MIN, HOUR, DAY } from './fixtures/noah/standing.mjs';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_CONFIRM, NOAH_STANDING_LIMITS as L, standingDailyRunsDefault, standingNextUtcMidnight, standingTimerAad } from '../lib/noah-standing-contract.ts';
import { NOAH_HAND_NAMES } from '../lib/noah-hands.ts';
import { EVE_WORK_HANDS } from '../lib/eve-chat.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const URL_ = 'https://noah.test/api/noah/standing';
function api(t) {
  const f = standingFixture(t);
  const handle = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => OWNER,
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null }, inspect: async () => ({ ...f.rt.inspect }),
    authorize: async () => {}, closedRuns: async () => true,
  });
  const limits = async (query = '') => (await (await handle(new Request(URL_ + query))).json()).limits;
  const enable = async (dailyRuns) => handle(new Request(URL_, {
    method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) },
    body: JSON.stringify({ action: 'enable', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, connectionId: CONN, request: '仕事を探して', firstAt: f.time() + HOUR, everyMs: DAY, untilAt: null, dailyRuns, timeZone: 'Asia/Tokyo' }),
  }));
  return { f, limits, enable };
}
/** 「新しい事があった時だけ」の、1 時間ごとの予定にする（モデルを使わない見張り）。 */
async function watch(f, { owner = OWNER, agentId = AGENT, dailyRuns = 1 } = {}) {
  await f.entrust({ owner, agentId, dailyRuns });
  const id = f.uuid();
  await f.store.replaceOwnerSchedule({ id, ownerId: owner, agentId, dueAt: f.time() + MIN, everyMs: HOUR, untilAt: null, requestCipher: await f.cipher.seal(owner, standingTimerAad(agentId, id), { text: '新着を確かめて', trigger: 'new' }), now: f.time() });
}

void test('初めの回数: earn. の手がある設計は 12 回、ほかは 4 回。本人が選べる最大を超えない', () => {
  assert.equal(standingDailyRunsDefault(EVE_WORK_HANDS), 12);
  for (const hand of NOAH_HAND_NAMES) assert.equal(standingDailyRunsDefault([hand]), hand.startsWith('earn.') ? 12 : 4, hand);
  for (const none of [undefined, null, [], 'earn.sources.read', [1, null], ['learn.read']]) assert.equal(standingDailyRunsDefault(none), 4);
  assert.ok(standingDailyRunsDefault(EVE_WORK_HANDS) <= L.dailyRunsMax);
});

void test('入口: 開いている Agent の設計で、初めの回数が決まる。本人が選んだ回数は変えない', async (t) => {
  const { f, limits, enable } = api(t);
  f.agents.set(`${OWNER}:${AGENT}`, { name: '仕事係', revision: 1, plan: { ...PLAN, hands: [...EVE_WORK_HANDS] } });
  assert.equal((await limits(`?personalAgentId=${AGENT}`)).dailyRunsDefault, 12);
  assert.equal((await limits(`?personalAgentId=${AGENT2}`)).dailyRunsDefault, 4);
  assert.equal((await limits()).dailyRunsDefault, 4);
  assert.equal((await enable(3)).status, 201);
  assert.equal(f.agentRow().daily_runs, 3);
});

void test('見張りは起きる回数に数えない。上限に達した日も、見張りは枠切れの知らせを出さず、上限の理由で消えない', async (t) => {
  const f = standingFixture(t);
  await watch(f);
  f.advance(MIN);
  for (let i = 0; i < 3; i += 1) { await f.engine.tick(); f.advance(HOUR); }
  assert.deepEqual([f.rt.starts.length, f.agentRow().run_count], [0, 0]);
  await f.message(); // 見張りの後でも、1 日 1 回の分は残っている
  await f.engine.tick();
  assert.deepEqual([f.rt.starts.length, f.agentRow().run_count], [1, 1]);
  f.finish('済み\n@@noah\nsay: no');
  await f.engine.tick();
  for (let i = 0; i < 3; i += 1) { f.advance(HOUR); await f.engine.tick(); }
  assert.deepEqual([f.rt.starts.length, f.agentRow().run_count, f.agentRow().running_run_id], [1, 1, null]);
  assert.equal(f.count('noah_standing_events', "reason = 'daily-cap'"), 0);
  assert.equal(f.count('noah_standing_messages', "code = 'quota'"), 0);
  // 新しい仕事が来た時は、今までどおり次の日へ回して、知らせる。
  await f.message();
  await f.engine.tick();
  assert.equal(f.count('noah_standing_messages', "code = 'quota'"), 1);
  const [waiting] = f.rows('noah_standing_events', "status = 'pending'");
  assert.deepEqual([waiting.not_before, waiting.attempts, waiting.run_id], [standingNextUtcMidnight(f.time()), 0, null]);
  f.set(standingNextUtcMidnight(f.time()));
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 2);
});

void test('みんなの分の枠が無い合図でも、見張りはそのまま終わる。仕事のある人の待ちは消えず、次の日に続く', async (t) => {
  const third = 'user-owner-3', f = standingFixture(t, { closed: [OWNER, OTHER, third] });
  f.agents.set(`${third}:${AGENT}`, f.agents.get(`${OWNER}:${AGENT}`));
  await f.entrust({ owner: OWNER });
  await watch(f, { owner: OTHER });
  await f.entrust({ owner: third, firstAt: f.time() + 2 * DAY });
  for (const owner of [OWNER, OTHER, third]) await f.engine.checkClosed(owner);
  // 並びは、来た順（枠を断られる人 → 見張り → 仕事のある人）。
  await f.message(OWNER, AGENT);
  f.advance(MIN);
  await f.engine.fireTimers({ ownerId: OTHER });
  f.advance(1);
  await f.message(third, AGENT);
  f.rt.outcomes.push({ kind: 'not-started', why: 'quota-all' });
  await f.engine.startRuns({});
  assert.deepEqual(f.rt.starts.map((s) => s.owner), [OWNER], '枠が無いと分かった後は、クラウドへ聞かない');
  assert.equal(f.rows('noah_standing_events', 'owner_id = ?', OTHER)[0].reason, 'no-new-work');
  assert.equal(f.count('noah_standing_messages', 'owner_id = ?', OTHER), 0);
  for (const owner of [OWNER, third]) {
    const [event] = f.rows('noah_standing_events', "owner_id = ? AND source = 'owner_message'", owner);
    assert.deepEqual([event.status, event.not_before, event.attempts], ['pending', standingNextUtcMidnight(f.time()), 0]);
    assert.equal(f.count('noah_standing_messages', "owner_id = ? AND code = 'quota-all'", owner), 1);
    assert.equal(f.agentRow(owner).run_count, 0);
  }
  f.set(standingNextUtcMidnight(f.time()));
  await f.engine.startRuns({});
  assert.deepEqual(new Set(f.rt.starts.slice(1).map((s) => s.owner)), new Set([OWNER, third]));
  assert.equal(f.rt.starts.length, 3);
});

/** 上限に達した日にする（今日はもう 1 回動いた）。 */
const capped = (f) => f.sql.prepare('UPDATE noah_standing_agents SET run_day = ?, run_count = daily_runs').run(new Date(f.time()).toISOString().slice(0, 10));
/** store の関数を 1 回だけ失敗させる。 */
function failOnce(f, name) {
  const real = f.store[name].bind(f.store);
  let failed = 0;
  f.store[name] = async (...args) => { if (!failed) { failed += 1; throw new Error('D1'); } return real(...args); };
  return () => failed;
}

void test('上限の日・全体の枠が無い時、待っている仕事は取らない。途中で失敗しても、待ちのまま残り、失敗に数えない', async (t) => {
  for (const [name, all] of [['capPending', false], ['deferPending', true]]) {
    const f = standingFixture(t);
    await f.entrust({ owner: OTHER, dailyRuns: 1 });
    if (all) {
      await f.entrust({ owner: OWNER });
      for (const owner of [OWNER, OTHER]) await f.engine.checkClosed(owner);
      await f.message(OWNER, AGENT);
      f.advance(1);
      f.rt.outcomes.push({ kind: 'not-started', why: 'quota-all' });
    } else capped(f);
    await f.message(OTHER, AGENT);
    const taken = [], claim = f.store.claimRunning.bind(f.store);
    f.store.claimRunning = async (...args) => { taken.push(args[0]); return claim(...args); };
    const failed = failOnce(f, name);
    await f.engine.startRuns(all ? {} : { ownerId: OTHER });
    assert.equal(failed(), 1, name);
    assert.equal(taken.includes(OTHER), false, `${name}: 実行の印を取らない`);
    const state = () => [f.agentRow(OTHER).running_run_id, f.agentRow(OTHER).fail_streak, f.rows('noah_standing_events', 'owner_id = ?', OTHER)[0].status];
    assert.deepEqual(state(), [null, 0, 'pending'], name);
    f.advance(2 * HOUR); // 印が残っていれば、ここで「分からない」になる。
    await f.engine.tick();
    assert.deepEqual(state().slice(1), [0, all ? 'claimed' : 'pending'], name);
    assert.equal(f.count('noah_standing_messages', "code = 'unknown-run'"), 0);
  }
});

void test('上限の日の見張りを、取った後で失敗しても、出来事は待ちに戻り、失敗に数えず、次の合図で終わる', async (t) => {
  for (const name of ['claimEvents', 'finishEvents', 'releaseRunning']) {
    const f = standingFixture(t);
    await watch(f);
    capped(f);
    f.advance(MIN);
    await f.engine.fireTimers({ ownerId: OWNER });
    const failed = failOnce(f, name);
    await f.engine.startRuns({ ownerId: OWNER });
    assert.equal(failed(), 1, name);
    assert.deepEqual([f.agentRow().running_run_id, f.agentRow().fail_streak], [null, 0], name);
    // 出来事を終えた後の失敗なら、もう終わっている。その前なら、待ちに戻る。
    assert.equal(f.rows('noah_standing_events')[0].status, name === 'releaseRunning' ? 'skipped' : 'pending', name);
    await f.engine.startRuns({ ownerId: OWNER });
    assert.deepEqual([f.rows('noah_standing_events')[0].reason, f.agentRow().fail_streak], ['no-new-work', 0], name);
    assert.equal(f.count('noah_standing_messages'), 0, name);
  }
});

void test('上限の日に、見張りだけと読んだ直後に仕事が来ても、取った物を戻して、次の日へ回す', async (t) => {
  const f = standingFixture(t);
  await watch(f);
  capped(f);
  f.advance(MIN);
  await f.engine.fireTimers({ ownerId: OWNER });
  const read = f.store.pendingEvents.bind(f.store);
  f.store.pendingEvents = async (...args) => { const rows = await read(...args); await f.message(); return rows; };
  await f.engine.startRuns({ ownerId: OWNER });
  assert.deepEqual([f.rt.starts.length, f.agentRow().running_run_id, f.agentRow().fail_streak], [0, null, 0]);
  const [waiting] = f.rows('noah_standing_events', "source = 'owner_message'");
  assert.deepEqual([waiting.status, waiting.attempts, waiting.not_before], ['pending', 0, standingNextUtcMidnight(f.time())]);
  assert.equal(f.count('noah_standing_messages', "code = 'quota'"), 1);
});
