// 続けて任せる: 実行の印を取ってから、受付へ渡すまでの間に、DB が 1 回失敗した時の試験（docs/services/noah-standing.md の「開ける前に要る事」）。
// 確かめる事: まだ始まっていない実行を「結果が分からない」にしない。出来事を失わない。同じ出来事で 2 回動かさない。受付に渡した後は、今までどおり送り直さない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, AGENT, AGENT2, MIN, DAY } from './fixtures/noah/standing.mjs';
import { NOAH_STANDING_LIMITS as L } from '../lib/noah-standing-contract.ts';

/**
 * DB への k 番目の問い合わせだけを失敗させる。run の中で問い合わせた数を返す。
 * how が 'lost' の時は、書いた後に返事だけが失われた形（書けたかが、呼んだ側に分からない）。
 */
async function cutOnce(f, k, how, run) {
  const { prepare, batch } = f.db; let n = 0;
  const lose = (statement) => new Proxy(statement, { get(target, key) {
    if (key === 'lost') return true;
    if (key === 'bind') return (...args) => lose(target.bind(...args));
    if (key === 'run' || key === 'all' || key === 'first') return async (...args) => { await target[key](...args); throw Error('D1 reset'); };
    return Reflect.get(target, key);
  } });
  f.db.prepare = (sql) => { n += 1; if (n === k && how === 'refused') throw Error('D1 timeout'); return n === k ? lose(prepare.call(f.db, sql)) : prepare.call(f.db, sql); };
  f.db.batch = async (statements) => { const done = await batch.call(f.db, statements); if (statements.some((statement) => statement.lost)) throw Error('D1 reset'); return done; };
  try { await run().catch(() => undefined); } finally { Object.assign(f.db, { prepare, batch }); }
  return n;
}
const codes = (f) => f.rows('noah_standing_messages', "kind = 'notice'").map((row) => String(row.code));
const mine = (f) => f.rows('noah_standing_events', "source = 'owner_message'");
const tooLong = (f) => { f.agents.get(`${OWNER}:${AGENT}`).plan = { ...f.agents.get(`${OWNER}:${AGENT}`).plan, goal: 'あ'.repeat(60_000) }; };

/** 名前 → [始める前の用意, 受付が何回呼ばれるか, 終わりの出来事の様子, 出る知らせ]。 */
const CASES = {
  受け付けられる: [() => undefined, 1, 'claimed', []],
  本人の枠が無い: [(f) => { f.rt.outcomes = [{ kind: 'not-started', why: 'quota' }, { kind: 'not-started', why: 'quota' }]; }, 1, 'pending', ['quota']],
  みんなの枠が無い: [(f) => { f.rt.outcomes = [{ kind: 'not-started', why: 'quota-all' }, { kind: 'not-started', why: 'quota-all' }]; }, 1, 'pending', ['quota-all']],
  長すぎる: [tooLong, 0, 'skipped', ['too-large']],
  受け付け係がいっぱい: [(f) => { f.rt.outcomes = [{ kind: 'not-started', why: 'full' }]; }, 2, 'claimed', []],
  つなぎ直しが要る: [(f) => { f.rt.outcomes = [{ kind: 'attention', why: 'connection' }, { kind: 'attention', why: 'connection' }]; }, 1, 'pending', ['attention:connection']],
};

for (const how of ['refused', 'lost']) for (const [name, [prepare, calls, status, told]] of Object.entries(CASES)) {
  void test(`DB がどこで 1 回失敗しても、始まっていない実行を「結果が分からない」にしない（${name}・${how === 'refused' ? '書けない' : '返事が届かない'}）`, async (t) => {
    for (let k = 1; k < 120; k += 1) {
      const f = standingFixture(t), at = `${name} ${how} ${String(k)}`;
      await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
      prepare(f);
      const asked = await cutOnce(f, k, how, () => f.engine.startRuns({}));
      const cutStarts = f.rt.starts.length;
      // 印が残っていてよいのは、受付に渡した後だけ。
      if (f.agentRow().running_run_id) assert.equal(f.agentRow().running_run_id, f.rt.starts.at(-1)?.runId, `${at}: 始まっていないのに、実行の印が残った`);
      for (let i = 0; i < 12; i += 1) { f.advance(MIN); await f.engine.tick(); }
      const [event] = mine(f);
      assert.equal(codes(f).includes('unknown-run'), false, `${at}: 始まっていないのに「結果が分からない」`);
      assert.equal(f.agentRow().fail_streak, 0, `${at}: 失敗に数えた`);
      assert.equal(event.status, status, at);
      assert.equal(mine(f).length, 1, at);
      assert.deepEqual(codes(f), told, `${at}: 知らせは、いつもちょうど 1 つ（抜けない・2 つ出ない）`);
      if (name === '受け付けられる') assert.equal(f.rt.starts.length, 1, `${at}: 実行は 1 回だけ`);
      else assert.ok(f.rt.starts.length - cutStarts <= Math.max(1, calls) && f.rt.starts.length <= calls + 1, `${at}: 受付を呼ぶのは、多くて 1 回だけ増える`);
      if (k > asked) { assert.deepEqual([f.rt.starts.length, codes(f)], [calls, told], name); break; }
    }
  });
}

void test('入力を組む所で失敗した時は、出来事を待ちに戻す。次の合図で、同じ出来事が 1 回だけ動く。回数も、試した数も増えない', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(OWNER, AGENT, '卵がある'); await f.engine.checkClosed(OWNER);
  const working = { ...f.store };
  f.store.openAnswers = async () => { throw Error('D1 timeout'); };
  await f.engine.startRuns({});
  let [event] = mine(f);
  assert.deepEqual([f.rt.starts.length, f.agentRow().running_run_id, f.agentRow().run_count, event.status, event.attempts, event.run_id], [0, null, 0, 'pending', 0, null]);
  assert.ok(event.payload_cipher, '本文は残っている');
  Object.assign(f.store, working);
  f.advance(MIN); await f.engine.tick(); await f.engine.tick();
  [event] = mine(f);
  assert.deepEqual([f.rt.starts.length, f.agentRow().run_count, event.status, f.context().wokenBy.map((w) => w.text)], [1, 1, 'claimed', ['卵がある']]);
});

void test('失敗が続いても、ほかの人の番を止めない。24 時間たったら、知らせて終える', async (t) => {
  const f = standingFixture(t, { closed: [OWNER, 'user-owner-2'] });
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.entrust({ owner: 'user-owner-2', firstAt: f.time() + 20 * DAY }); await f.message('user-owner-2');
  for (const owner of [OWNER, 'user-owner-2']) await f.engine.checkClosed(owner);
  const working = { ...f.store };
  f.store.openAnswers = async (owner, id) => { if (owner === OWNER) throw Error('D1 timeout'); return working.openAnswers(owner, id); };
  await f.engine.startRuns({});
  assert.deepEqual(f.rt.starts.map((start) => start.owner), ['user-owner-2']);
  f.advance(DAY + MIN); await f.engine.sweep({});
  assert.deepEqual([mine(f).find((row) => row.owner_id === OWNER).reason, codes(f)], ['expired', ['expired']]);
});

void test('受付の返事が分からない時は、今までどおり、印を残して、送り直さない', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.entrust({ agentId: AGENT2, firstAt: f.time() + 20 * DAY }); await f.engine.checkClosed(OWNER);
  f.rt.outcomes = [{ kind: 'uncertain', throws: true }];
  await f.engine.startRuns({});
  assert.deepEqual([f.rt.starts.length, f.agentRow().running_run_id, mine(f)[0].status], [1, f.rt.starts[0].runId, 'claimed']);
  f.advance(L.missingGraceMs + MIN); await f.engine.tick();
  assert.deepEqual([f.rt.starts.length, mine(f)[0].status, codes(f)], [1, 'unknown', ['unknown-run']]);
});

void test('ふつうの Agent の期限切れも、DB がどこで 1 回失敗しても、知らせなしで消えない。開いている間だけ進む人の分は、今までどおり、知らせずに消える', async (t) => {
  for (const how of ['refused', 'lost']) for (let k = 1; k < 60; k += 1) {
    const f = standingFixture(t);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
    f.advance(DAY + MIN);
    const asked = await cutOnce(f, k, how, () => f.engine.sweep({}));
    if (mine(f)[0].status !== 'pending') assert.deepEqual(codes(f), ['expired'], `${how} ${String(k)}: 知らせなしで消えた`);
    await f.engine.sweep({}); await f.engine.sweep({});
    assert.deepEqual([mine(f)[0].reason, codes(f)], ['expired', ['expired']], `${how} ${String(k)}`);
    if (k > asked) break;
  }
  const f = standingFixture(t, { closed: [] });
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
  f.advance(DAY + MIN); await f.engine.sweep({});
  assert.deepEqual([mine(f)[0].reason, codes(f)], ['expired', []]);
});

void test('知らせの行を書けない間は、長すぎる出来事も、期限切れの出来事も、消さずに待つ。書けるようになったら、1 つ知らせて終える', async (t) => {
  for (const [prepare, status, code, run] of [[tooLong, 'skipped', 'too-large', (f) => f.engine.startRuns({})], [(f) => f.advance(DAY + MIN), 'skipped', 'expired', (f) => f.engine.sweep({})]]) {
    const f = standingFixture(t);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER); prepare(f);
    f.sql.exec("CREATE TRIGGER no_note BEFORE INSERT ON noah_standing_messages BEGIN SELECT RAISE(ABORT, 'D1'); END");
    for (let i = 0; i < 3; i += 1) { await run(f); assert.deepEqual([mine(f)[0].status, f.agentRow().running_run_id, f.agentRow().fail_streak], ['pending', null, 0], code); f.advance(MIN); }
    f.sql.exec('DROP TRIGGER no_note'); await run(f); await run(f);
    assert.deepEqual([mine(f)[0].status, mine(f)[0].reason, codes(f)], [status, code, [code]]);
  }
});

void test('「稼ぐ」の失敗の片付けが 2 つ重なっても、知らせも失敗の数も 1 回分。もう終わった実行の片付けは、「止まりました」も「うまくいかなかった」も書かない', async (t) => {
  const purpose = readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8');
  for (const how of ['実行の失敗', '始められない']) for (const status of ['failed', 'unknown']) {
    const f = standingFixture(t); f.sql.exec(purpose);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn', fail_streak = 1");
    await f.message(); const runId = f.uuid();
    assert.equal(await f.store.claimRunning(OWNER, AGENT, runId, f.time()), true);
    await f.store.claimEvents(OWNER, AGENT, runId, f.time(), 20);
    const row = (code) => ({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, runId: null, dedupeKey: `${code}:${String(f.uuid())}`, kind: 'notice', code, contentCipher: null, bodySha256: null, askExpiresAt: null, state: 'new', push: 'pending', pushAfter: f.time(), createdAt: f.time() });
    // 重なった 2 つの片付け。知らせの鍵は、わざと違う物にする（日付をまたいだ時と同じ）。
    const settle = () => { const lost = { notice: row('earn:failed'), ...(status === 'unknown' ? { always: true } : {}), paused: row('paused:failures'), limit: L.failuresToPause };
      return how === '実行の失敗' ? f.store.failRun(OWNER, AGENT, runId, status, f.time(), lost) : f.store.returnFailedStart(OWNER, AGENT, runId, f.time(), f.time(), 2, lost); };
    if (how === '始められない') {
      // まだやり直せる間は、消えていないので、何も知らせず、失敗にも数えない。
      await settle();
      assert.deepEqual([codes(f), f.agentRow().fail_streak, f.agentRow().state, mine(f)[0].status, mine(f)[0].reason, Boolean(mine(f)[0].payload_cipher)], [[], 1, 'on', 'pending', null, true]);
      await f.store.claimRunning(OWNER, AGENT, runId, f.time()); await f.store.claimEvents(OWNER, AGENT, runId, f.time(), 20);
      await f.store.markRunGoal(runId, '~goal'); await settle();
      assert.equal(mine(f)[0].reason, null, '始まらなかった実行の、目的の番号は残さない');
      await f.store.claimRunning(OWNER, AGENT, runId, f.time()); await f.store.claimEvents(OWNER, AGENT, runId, f.time(), 20);
      f.sql.exec('UPDATE noah_standing_events SET attempts = 2');
    }
    await settle(); await settle();
    assert.deepEqual([codes(f), f.agentRow().fail_streak, f.agentRow().state, mine(f).length, mine(f)[0].payload_cipher], [['earn:failed'], 2, 'on', 1, null], `${how} ${status}`);
  }
});

void test('実行の間に本人が止めた「稼ぐ」の Agent: 失敗しても「失敗が続いて止まりました」とは言わない。結果が分からない事だけは、止めていても言う', async (t) => {
  const purpose = readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8');
  for (const [status, told] of [['failed', []], ['unknown', ['unknown-run']]]) for (const streak of [0, L.failuresToPause - 1]) {
    const f = standingFixture(t); f.sql.exec(purpose);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); const runId = f.uuid();
    await f.store.claimRunning(OWNER, AGENT, runId, f.time()); await f.store.claimEvents(OWNER, AGENT, runId, f.time(), 20);
    f.sql.prepare("UPDATE noah_standing_agents SET purpose = 'earn', fail_streak = ?, state = 'paused', reason = 'owner', running_since = 1").run(streak);
    if (status === 'failed') f.rt.jobs.set(runId, { state: 'failed' });
    // 本体の、後から書く知らせ（まとまりの外）を書けない時も、まとまりの中の知らせは残る。
    f.store.insertMessage = async () => { throw Error('D1 timeout'); };
    await f.engine.settleRuns({});
    assert.deepEqual([codes(f), f.agentRow().reason, f.agentRow().running_run_id], [told, 'owner', null], `${String(status)} ${String(streak)}`);
  }
});

void test('「稼ぐ」の期限切れの知らせを書けず、「稼ぐ」の物かも読めない合図では、ほかの Agent の文で知らせず、消さない', async (t) => {
  const f = standingFixture(t); f.sql.exec(readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8'));
  await f.entrust({ firstAt: f.time() + 20 * DAY }); f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'"); await f.message(); await f.engine.checkClosed(OWNER);
  f.advance(DAY + MIN);
  f.sql.exec("CREATE TRIGGER no_note BEFORE INSERT ON noah_standing_messages WHEN NEW.code LIKE 'earn:%' BEGIN SELECT RAISE(ABORT, 'D1'); END");
  const working = { ...f.store }; f.store.earnAgent = async () => { throw Error('D1 timeout'); };
  await f.engine.sweep({});
  assert.deepEqual([mine(f)[0].status, codes(f)], ['pending', []]);
  Object.assign(f.store, working); f.sql.exec('DROP TRIGGER no_note'); await f.engine.sweep({});
  assert.deepEqual([mine(f)[0].reason, codes(f)], ['expired', ['earn:expired']]);
});

/** 受付に断られ続ける「稼ぐ」の Agent（印の列あり）。 */
async function refusedEarn(t, why) {
  const f = standingFixture(t); f.sql.exec(readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8'));
  await f.entrust({ firstAt: f.time() + 20 * DAY }); f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'"); await f.message(); await f.engine.checkClosed(OWNER);
  f.rt.outcomes = Array.from({ length: 500 }, () => ({ kind: 'not-started', why }));
  return f;
}
const NO_NOTE = "CREATE TRIGGER no_note BEFORE INSERT ON noah_standing_messages BEGIN SELECT RAISE(ABORT, 'D1'); END";

void test('期限切れを知らせたら、その出来事は動かさない。知らせか消す文が失敗した合図でも、期限の切れた物は始めない', async (t) => {
  for (const how of ['refused', 'lost']) for (let k = 1; k < 90; k += 1) {
    const f = standingFixture(t), at = `${how} ${String(k)}`;
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(OWNER, AGENT, '古い頼み'); await f.engine.checkClosed(OWNER);
    f.advance(DAY + MIN);
    const asked = await cutOnce(f, k, how, () => f.engine.tick());
    assert.equal(f.rt.starts.length, 0, `${at}: 期限の切れた物を始めた`);
    for (let i = 0; i < 3; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([f.rt.starts.length, mine(f)[0].reason, codes(f)], [0, 'expired', ['expired']], at);
    await f.message(OWNER, AGENT, '新しい頼み'); await f.engine.tick();
    assert.deepEqual([f.rt.starts.length, f.context().wokenBy.map((w) => w.text)], [1, ['新しい頼み']], `${at}: もう一度頼むと、1 回だけ動く`);
    if (k > asked) break;
  }
});

void test('日付をまたいでやり直しても、同じ出来事の知らせは 1 つ（期限切れ・長すぎる）', async (t) => {
  for (const [code, late] of [['expired', true], ['too-large', false]]) for (const how of ['refused', 'lost']) for (let k = 1; k < 90; k += 1) {
    const f = standingFixture(t, { now: Date.UTC(2026, 11, 13, 23, 59, 30) - (late ? DAY + MIN : 0) });
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
    if (late) f.advance(DAY + MIN); else tooLong(f);
    const asked = await cutOnce(f, k, how, () => f.engine.tick());
    for (let i = 0; i < 12; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([mine(f)[0].reason, codes(f)], [code, [code]], `${code} ${how} ${String(k)}`);
    if (k > asked) break;
  }
});

void test('知らせを書けない間も、受付を上限の回数より多く呼ばない。書けるようになったら、受付を呼ばずに、1 つ知らせて終える', async (t) => {
  const f = await refusedEarn(t, 'other'); f.sql.exec(NO_NOTE);
  for (let i = 0; i < 120; i += 1) { await f.engine.tick(); f.advance(MIN); }
  assert.deepEqual([f.rt.starts.length, mine(f)[0].status, f.agentRow().running_run_id, f.agentRow().fail_streak], [1 + L.startRetries, 'pending', null, 0]);
  f.sql.exec('DROP TRIGGER no_note'); f.advance(11 * MIN); await f.engine.tick(); await f.engine.tick();
  assert.deepEqual([f.rt.starts.length, mine(f)[0].reason, codes(f), f.agentRow().fail_streak], [1 + L.startRetries, 'not-started', ['earn:failed'], 1]);
  // 次の日へ回すだけの物（出来事は消えない）は、知らせを書けなくても回す。
  for (const why of ['quota', 'quota-all']) {
    const g = await refusedEarn(t, why); g.sql.exec(NO_NOTE);
    for (let i = 0; i < 120; i += 1) { await g.engine.tick(); g.advance(MIN); }
    assert.deepEqual([g.rt.starts.length, mine(g)[0].status, mine(g)[0].attempts], [1, 'pending', 0], why);
  }
});

void test('断られ切った時の片付けも、DB がどこで 1 回失敗しても、失敗は 1 回と数え、受付を呼ぶ数は増えない（ふつう・稼ぐ）', async (t) => {
  for (const earn of [true, false]) for (const how of ['refused', 'lost']) for (let k = 1; k < 90; k += 1) {
    const f = await refusedEarn(t, 'other'), at = `${String(earn)} ${how} ${String(k)}`;
    if (!earn) f.sql.exec('UPDATE noah_standing_agents SET purpose = NULL');
    f.sql.exec(`UPDATE noah_standing_events SET attempts = ${String(L.startRetries)}`);
    const asked = await cutOnce(f, k, how, () => f.engine.startRuns({}));
    for (let i = 0; i < 24; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([f.rt.starts.length, mine(f)[0].reason, codes(f), f.agentRow().fail_streak], [1, 'not-started', earn ? ['earn:failed'] : [], 1], at);
    if (k > asked) break;
  }
});

void test('入力を組む間に本人がやめたら、頼みは待ちに戻さない。始め直しても、やめる前の頼みは動かない。止めただけなら、残る', async (t) => {
  for (const [reason, status] of [['stopped', 'skipped'], ['owner', 'pending']]) for (const via of ['入力', '受付']) {
    const f = standingFixture(t), working = { ...f.store };
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
    const halt = async () => { const row = await working.agent(OWNER, AGENT); await working.updateAgent(OWNER, AGENT, row.revision, { state: 'paused', reason }, f.time()); if (reason === 'stopped') await working.skipPending(OWNER, AGENT, 'stopped', f.time()); };
    if (via === '入力') f.store.openAnswers = async () => { await halt(); throw Error('D1 timeout'); };
    else { f.rt.outcomes = [{ kind: 'not-started', why: 'other' }]; f.store.openAnswers = async (...args) => { await halt(); return working.openAnswers(...args); }; }
    await f.engine.startRuns({}); Object.assign(f.store, working);
    assert.deepEqual([mine(f)[0].status, Boolean(mine(f)[0].payload_cipher), f.agentRow().running_run_id], [status, status === 'pending', null], `${reason} ${via}`);
    const before = f.rt.starts.length; f.advance(11 * MIN);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.engine.checkClosed(OWNER); await f.engine.tick();
    assert.equal(f.rt.starts.length - before, status === 'pending' ? 1 : 0, `${reason} ${via}`);
  }
});

void test('入力を組めない Agent が 1 つあっても、同じ本人のほかの Agent は動く。組めない物は、24 時間で知らせて終える', async (t) => {
  const f = standingFixture(t), working = { ...f.store };
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.entrust({ agentId: AGENT2, firstAt: f.time() + 20 * DAY }); f.advance(1000); await f.message(OWNER, AGENT2); await f.engine.checkClosed(OWNER);
  f.store.openAnswers = async (owner, id) => { if (id === AGENT) throw Error('D1 timeout'); return working.openAnswers(owner, id); };
  await f.engine.tick(); f.advance(MIN); await f.engine.tick();
  assert.deepEqual(f.rt.starts.map((start) => start.agentId), [AGENT2]);
  f.finish('できました');
  for (let i = 0; i < 25 * 6; i += 1) { f.advance(10 * MIN); await f.engine.tick(); }
  assert.deepEqual([f.rows('noah_standing_events', 'agent_id = ?', AGENT)[0].reason, codes(f)], ['expired', ['expired']]);
});

void test('上限の日に、読んでから取るまでの間に仕事が来た時も、戻す文が 1 回失敗して印が残る事は無い', async (t) => {
  for (const how of ['refused', 'lost']) for (let k = 1; k < 60; k += 1) {
    const f = standingFixture(t), working = { ...f.store };
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.engine.checkClosed(OWNER);
    f.sql.prepare('UPDATE noah_standing_agents SET run_day = ?, run_count = 4').run(new Date(f.time()).toISOString().slice(0, 10));
    await f.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'schedule', eventKey: 'timer:x:1', payload: { at: f.time(), trigger: 'new' } });
    // 仕事が来る所は、失敗させない（本物では、別の操作）。
    let came = false; const quiet = { ...f.db };
    f.store.claimRunning = async (...args) => { if (!came) { came = true; const cut = { ...f.db }; Object.assign(f.db, quiet); await f.message(); Object.assign(f.db, cut); } return working.claimRunning(...args); };
    const asked = await cutOnce(f, k, how, () => f.engine.startRuns({}));
    assert.equal(f.agentRow().running_run_id, null, `${how} ${String(k)}`);
    for (let i = 0; i < 7; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([f.rt.starts.length, codes(f).includes('unknown-run'), mine(f)[0].status], [0, false, 'pending'], `${how} ${String(k)}`);
    if (k > asked) break;
  }
});

void test('1 人の知らせを書けない間も、ほかの人の片付けは止めない', async (t) => {
  const f = standingFixture(t, { closed: [OWNER] }), other = 'user-owner-2';
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.entrust({ owner: other, firstAt: f.time() + 20 * DAY }); await f.message(other);
  for (const owner of [OWNER, other]) await f.engine.checkClosed(owner);
  f.sql.exec(NO_NOTE); f.advance(DAY + MIN); await f.engine.sweep({});
  assert.deepEqual(mine(f).map((row) => [row.owner_id, row.status]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [[OWNER, 'pending'], [other, 'skipped']]);
  await f.engine.startRuns({}); assert.equal(f.rt.starts.length, 0);
  f.sql.exec('DROP TRIGGER no_note'); await f.engine.sweep({});
  assert.deepEqual([mine(f).every((row) => row.reason === 'expired'), codes(f)], [true, ['expired']]);
});

void test('2 つの片付けが、同じ期限切れを重ねて知らせない（知らせの鍵の日付が違っても）', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); f.advance(DAY + MIN);
  const row = (day) => ({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, runId: null, dedupeKey: `expired:${day}`, kind: 'notice', code: 'expired', contentCipher: null, bodySha256: null, askExpiresAt: null, state: 'new', push: 'pending', pushAfter: f.time(), createdAt: f.time() });
  const since = f.time() - L.pendingTtlMs;
  assert.deepEqual(await Promise.all([f.store.expireTold(since, f.time(), row('2026-12-14')), f.store.expireTold(since, f.time(), row('2026-12-15'))]), [1, 0]);
  assert.deepEqual(codes(f), ['expired']);
});

void test('期限の切れた出来事が、知らせられずに残っていても、同じ本人のほかの Agent は動く（全員の合図でも、本人の画面からの合図でも）', async (t) => {
  for (const pass of ['tick', 'pump']) {
    const f = standingFixture(t);
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); f.advance(DAY + MIN);
    await f.entrust({ agentId: AGENT2, firstAt: f.time() + 20 * DAY }); await f.message(OWNER, AGENT2, '新しい頼み'); await f.engine.checkClosed(OWNER);
    f.sql.exec(NO_NOTE);
    // 期限の切れた物だけの Agent は、候補にも入らない（1 回に始める数が 1 つでも、番を使わない）。
    assert.deepEqual((await f.store.candidates(f.time(), 1, pass === 'pump' ? OWNER : undefined, L.startRetries, 1e9, f.time() - L.pendingTtlMs)).map((agent) => agent.agentId), [AGENT2], pass);
    await f.engine[pass](OWNER);
    assert.deepEqual(f.rt.starts.map((start) => start.agentId), [AGENT2], pass);
    assert.equal(f.rows('noah_standing_events', 'agent_id = ?', AGENT)[0].status, 'pending', `${pass}: 知らせるまで消さない`);
  }
});

void test('断られ切った頼みと一緒に取った新しい頼みは、終えも数えもしない。次の回に、受付に 1 回だけ聞く', async (t) => {
  const f = await refusedEarn(t, 'other'); f.sql.exec(NO_NOTE);
  for (let i = 0; i < 40; i += 1) { await f.engine.tick(); f.advance(MIN); }
  await f.message(OWNER, AGENT, '新しい頼み');
  const asked = f.rt.starts.length, fresh = () => mine(f).find((row) => row.attempts < 1_000 && row.status !== 'failed');
  for (let i = 0; i < 30; i += 1) { await f.engine.tick(); f.advance(MIN); }
  assert.deepEqual([f.rt.starts.length, fresh().attempts, fresh().status], [asked, 0, 'pending'], '書けない間も、新しい頼みの回数は増えない');
  f.sql.exec('DROP TRIGGER no_note'); f.rt.outcomes = [];
  for (let i = 0; i < 3; i += 1) { await f.engine.tick(); f.advance(MIN); }
  assert.deepEqual([f.rt.starts.length, f.context().wokenBy.map((w) => w.text), codes(f), f.agentRow().fail_streak], [asked + 1, ['新しい頼み'], ['earn:failed'], 1]);
});

void test('送る前の印を書いた返事だけが失われた時も、送っていないと分かるので、待ちに戻す。準備の間に設定が変わった時は送らない', async (t) => {
  for (const broken of ['返事', '版']) {
    const f = standingFixture(t), working = { ...f.store };
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
    f.store.beginDispatch = async (...args) => {
      if (broken === '版') f.sql.exec('UPDATE noah_standing_agents SET revision = revision + 1');
      const done = await working.beginDispatch(...args);
      if (broken === '返事') throw Error('D1 reset');
      return done;
    };
    await f.engine.startRuns({});
    assert.deepEqual([f.rt.starts.length, f.agentRow().running_run_id, mine(f)[0].status, mine(f)[0].attempts], [0, null, 'pending', 0], broken);
    Object.assign(f.store, working); f.advance(MIN); await f.engine.tick();
    assert.equal(f.rt.starts.length, 1, broken);
  }
});

void test('待たせていた印（held:・closed:）のある頼みを、始められずに戻しても、24 時間の期限は延びない', async (t) => {
  for (const kind of ['held', 'closed']) for (const via of ['戻す文', '止まった準備']) {
    let stop = kind === 'held' ? 'later' : null;
    const f = standingFixture(t, { preflight: async () => stop }), working = { ...f.store };
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.message(); const sent = f.time(); await f.engine.checkClosed(OWNER);
    for (let i = 0; i < 6; i += 1) { if (kind === 'held') await f.engine.startRuns({}); else await f.store.delayAutomaticCheck(OWNER, f.time(), f.time() + 10 * MIN); f.advance(11 * MIN); }
    assert.match(mine(f)[0].reason, kind === 'held' ? /^held:/u : /^closed:/u);
    assert.ok(mine(f)[0].reason.length <= 40);
    stop = null;
    f.store.openAnswers = async () => { throw Error('D1 timeout'); };
    if (via === '止まった準備') f.store.returnRun = async () => { throw Error('D1 timeout'); };
    await f.engine.startRuns({});
    Object.assign(f.store, working);
    if (via === '止まった準備') { assert.ok(f.agentRow().running_run_id); f.advance(L.missingGraceMs + MIN); await f.engine.settleRuns({}); }
    assert.deepEqual([mine(f)[0].status, f.agentRow().running_run_id], ['pending', null], `${kind} ${via}`);
    f.set(sent + DAY - MIN); await f.engine.sweep({}); assert.equal(mine(f)[0].status, 'pending', `${kind} ${via}`);
    f.set(sent + DAY); await f.engine.sweep({}); assert.deepEqual([mine(f)[0].reason, codes(f)], ['expired', ['expired']], `${kind} ${via}`);
  }
});

void test('契約を読めずに待たせている頼みも、期限は送った時から数える。候補と、待っている人の数は、同じ物を数える', async (t) => {
  const f = standingFixture(t), sent = f.time(), since = () => f.time() - L.pendingTtlMs;
  const seen = async () => [(await f.store.candidates(f.time(), 9, undefined, L.startRetries, 3, since())).length, (await f.store.candidates(f.time(), 9, OWNER, L.startRetries, 3, since())).length, await f.store.waitingOwners(f.time(), since())];
  await f.entrust({ firstAt: sent + 20 * DAY }); await f.message(); await f.engine.checkClosed(OWNER);
  await f.store.delayAutomaticCheck(OWNER, f.time(), f.time() + 10 * MIN);
  assert.deepEqual(await seen(), [0, 1, 0], '待たせている間は、全員の合図だけが見ない');
  f.set(sent + DAY - MIN); assert.deepEqual(await seen(), [1, 1, 1]);
  await f.store.delayAutomaticCheck(OWNER, f.time(), f.time() + 10 * MIN);
  f.set(sent + DAY + 10 * MIN); assert.deepEqual(await seen(), [0, 0, 0], '待たせ直しても、期限は延びない');
  await f.engine.startRuns({}); await f.engine.startRuns({ ownerId: OWNER });
  assert.equal(f.rt.starts.length, 0);
});

void test('見るだけの確かめの後に仕事が来て戻した回も、印を残さず、次の合図で 1 回だけ動く（上限に届いていない日）', async (t) => {
  for (const how of ['refused', 'lost']) for (let k = 1; k < 90; k += 1) {
    const f = standingFixture(t), working = { ...f.store }, quiet = { ...f.db };
    await f.entrust({ firstAt: f.time() + 20 * DAY }); await f.engine.checkClosed(OWNER);
    await f.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'schedule', eventKey: 'timer:x:1', payload: { at: f.time(), trigger: 'new' } });
    let came = false;
    f.store.claimRunning = async (...args) => { if (!came) { came = true; const cut = { ...f.db }; Object.assign(f.db, quiet); await f.message(); Object.assign(f.db, cut); } return working.claimRunning(...args); };
    const asked = await cutOnce(f, k, how, () => f.engine.startRuns({}));
    if (f.agentRow().running_run_id) assert.equal(f.agentRow().running_run_id, f.rt.starts.at(-1)?.runId, `${how} ${String(k)}`);
    if (!mine(f).length) await f.message();
    for (let i = 0; i < 7; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([f.rt.starts.length, codes(f).includes('unknown-run')], [1, false], `${how} ${String(k)}`);
    if (k > asked) break;
  }
});
