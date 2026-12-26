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
      assert.ok(codes(f).filter((code) => told.includes(code)).length <= told.length, `${at}: 同じ知らせが 2 つ`);
      if (name === '長すぎる') assert.deepEqual(codes(f), told, `${at}: 知らせなしで終えた`);
      if (name === '受け付けられる') assert.equal(f.rt.starts.length, 1, `${at}: 実行は 1 回だけ`);
      else assert.ok(f.rt.starts.length - cutStarts <= 1 && f.rt.starts.length >= calls, at);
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
