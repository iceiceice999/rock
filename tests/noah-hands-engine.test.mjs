// 手と、続けて任せる本体（作業票 293 の 3.5・4 章の合格条件）。手元の記憶の中の D1 と、偽の実行する役だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { handsFixture, reply, handLine, proposal, PLAN, PLAN_H, SECRETS, OWNER, OTHER, AGENT, AGENT2, NOW, DAY, MIN } from './fixtures/noah/hands.mjs';
import { personalStandingPrompt } from '../lib/noah-personal-agents.ts';
import { createNoahHandsStore } from '../lib/noah-hands-store.ts';

const READ = handLine('earn.sources.read', { source: 'coconala-requests' });
const handEvents = (f) => f.rows('noah_standing_events', "event_key LIKE 'hand:%'");
const handNotices = (f) => f.count('noah_standing_messages', "kind = 'notice' AND code LIKE 'hands:%'");

void test('設定が閉じている時: v1 の文との差は 0 文字。手の記録・実行は 0。手の印の付いた出来事も 0', async (t) => {
  const closed = handsFixture(t, { open: false });
  const none = handsFixture(t, { hands: false });
  for (const f of [closed, none]) { await f.entrust(); await f.agree(); }
  const a = await closed.round(reply(READ));
  const b = await none.round(reply(READ));
  assert.equal(a.prompt, b.prompt);
  // 手を持たない設計の文とも同じ（v1 は手を文に入れない）。
  assert.equal(a.prompt.split('\n').slice(0, 11).join('\n'), personalStandingPrompt(PLAN, '{}').split('\n').slice(0, 11).join('\n'));
  assert.ok(!a.prompt.includes('use:'));
  assert.equal(a.promptVersion, undefined);
  for (const f of [closed, none]) {
    assert.equal(f.calls.length, 0);
    assert.equal(f.count('noah_hand_calls'), 0);
    assert.equal(f.count('noah_hand_runs'), 0);
    assert.equal(handEvents(f).length, 0);
  }
  // 受けた時の記録（ログ）も、今と同じ形（uses の鍵が無い）。
  assert.ok(closed.logs.filter((l) => l.stage === 'settle').every((l) => !('uses' in l)));
});

void test('開いていても、設計に手が無い時・委任状が無い時・止めた委任状の時は、v1 の文のまま', async (t) => {
  const noHands = handsFixture(t, { plan: PLAN });
  await noHands.entrust(); await noHands.agree({ hands: [] });
  const noMandate = handsFixture(t);
  await noMandate.entrust();
  const revoked = handsFixture(t);
  await revoked.entrust(); await revoked.agree({ revoked: true });
  const base = handsFixture(t, { hands: false });
  await base.entrust();
  const expected = (await base.round(reply(READ))).prompt;
  for (const f of [noHands, noMandate, revoked]) {
    const start = await f.round(reply(READ));
    assert.equal(start.prompt, expected);
    assert.equal(f.calls.length, 0);
  }
});

void test('手を持つ回: v2 の文で始め、use: の手が 1 回動き、結果が次の回に hand_result として届く。結果だけでは起こさない', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  const start = await f.round(reply(READ));
  assert.equal(start.promptVersion, 'noah-standing-v2');
  assert.ok(start.prompt.includes('- earn.sources.read: '));
  assert.equal(f.calls.length, 1);
  const [row] = f.rows('noah_hand_calls');
  assert.equal(row.state, 'sent');
  assert.equal(row.decision, 'run');
  assert.equal(row.target_key, null);
  assert.equal(handEvents(f).length, 1);
  // 結果の出来事だけでは、次の実行を始めない。
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 1);
  await f.round(reply('say: no'));
  const woken = f.context().wokenBy;
  assert.ok(woken.some((w) => w.source === 'hand_result' && JSON.parse(w.text).state === 'sent'));
});

void test('台帳に無い手・予定の手・形の合わない引数は、実行 0 回（記録もしない。出来事にだけ書く）', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(reply(handLine('web.open', { url: 'https://x' }), handLine('earn.reply.send', { source: 'coconala-requests' }), handLine('earn.sources.read', { source: 'coconala-requests', max: 9 })));
  assert.equal(f.calls.length, 0);
  assert.equal(f.count('noah_hand_calls'), 0);
  assert.deepEqual(handEvents(f).length, 3);
});

void test('同じ対象への 2 回目は 0。結果が分からない後も、送り直しは 0', async (t) => {
  let n = 0;
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_1')), handLine('earn.proposal.send', proposal('coconala_1'))));
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.rows('noah_hand_calls', 'seq = 1').map((r) => [r.decision, r.reason, r.state]), [['skip', 'already', 'skipped']]);
  // 結果が分からない時。
  const g = handsFixture(t, { executors: { 'earn.proposal.send': async () => { n += 1; return { state: 'unknown', summary: '' }; } } });
  await g.entrust(); await g.agree();
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_2'))));
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_2'))));
  assert.equal(n, 1);
  assert.equal(g.rows('noah_hand_calls', 'seq = 0 AND decision = ?', 'skip')[0].reason, 'already');
});

void test('同じ実行を 2 回受けても（同時でも）、手は 1 回だけ動く', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'owner_message', eventKey: 'now:x', payload: { at: NOW, text: '進めて' } });
  await f.engine.tick();
  f.rt.jobs.set(f.rt.starts[0].runId, { state: 'returned', text: reply(READ, handLine('earn.proposal.send', proposal('coconala_3'))) });
  await Promise.all([f.engine.settleRuns({}), f.engine.settleRuns({})]);
  await f.engine.settleRuns({});
  assert.equal(f.calls.length, 2);
  assert.equal(f.count('noah_hand_calls'), 2);
  assert.equal(handEvents(f).length, 2);
});

void test('同時に 2 つ来た同じ対象: 一意の索引で 1 つだけ入る', async (t) => {
  const f = handsFixture(t);
  const store = createNoahHandsStore({ db: f.db });
  // 2 つの Agent に実行中の印を付ける（本体は 1 本人 1 つだが、表の守りだけを確かめる）。
  await f.entrust(); await f.entrust({ agentId: AGENT2 });
  f.sql.prepare("UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?").run('00000000-0000-4000-8000-00000000aaa1', NOW, AGENT);
  f.sql.prepare("UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?").run('00000000-0000-4000-8000-00000000aaa2', NOW, AGENT2);
  const call = (agentId, runId, id) => ({ id, ownerId: OWNER, agentId, runId, seq: 0, hand: 'earn.proposal.send', destination: 'coconala-requests', targetKey: 'coconala_9', argsDigest: 'a'.repeat(64), mandateId: null, decision: 'run', reason: null, state: 'claimed', createdAt: NOW });
  const results = await Promise.all([
    store.claim(call(AGENT, '00000000-0000-4000-8000-00000000aaa1', '00000000-0000-4000-8000-00000000bbb1'), { sendsPerDay: 10, signupsPerMonth: 5 }),
    store.claim(call(AGENT2, '00000000-0000-4000-8000-00000000aaa2', '00000000-0000-4000-8000-00000000bbb2'), { sendsPerDay: 10, signupsPerMonth: 5 }),
  ]);
  assert.deepEqual(results.filter(Boolean).length, 1);
  // 受け終えた実行（印が外れた）には、足せない。
  assert.equal(await store.claim(call(AGENT, '00000000-0000-4000-8000-00000000aaa9', '00000000-0000-4000-8000-00000000bbb3'), { sendsPerDay: 10, signupsPerMonth: 5 }), false);
});

void test('受ける途中で落ちて claimed のまま残った行は、次の回に unknown になる（送り直さない）', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-00000000ccc1', ?, ?, '00000000-0000-4000-8000-00000000ccc0', 0, 'earn.proposal.send', 'coconala-requests', 'coconala_5', ?, NULL, 'run', NULL, 'claimed', ?, NULL)`).run(OWNER, AGENT, 'b'.repeat(64), NOW);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_5'))));
  assert.equal(f.rows('noah_hand_calls', "id = '00000000-0000-4000-8000-00000000ccc1'")[0].state, 'unknown');
  assert.equal(f.calls.length, 0);
});

void test('委任状を止めた後・期限の後・設計が変わった後に動いた手は 0', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  // 設計が変わった（同意した時と digest が違う）。
  f.agents.set(`${OWNER}:${AGENT}`, { name: '鳩', revision: 1, plan: { ...PLAN_H, name: '別の鳩' } });
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.equal(f.rows('noah_hand_calls')[0].reason, 'design_changed');
  // 期限の後（v2 にならない）。
  const g = handsFixture(t);
  await g.entrust(); await g.agree({ months: 1 });
  g.advance(32 * DAY);
  await g.round(reply(READ));
  assert.equal(g.calls.length, 0);
  // 止めた後: v2 で始めた実行の途中で止めた。
  const h = handsFixture(t);
  await h.entrust(); await h.agree();
  await h.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'owner_message', eventKey: 'now:r', payload: { at: NOW, text: 'x' } });
  await h.engine.tick();
  await h.handsStore.revoke(OWNER, AGENT, h.time());
  h.rt.jobs.set(h.rt.starts[0].runId, { state: 'returned', text: reply(READ) });
  await h.engine.tick();
  assert.equal(h.calls.length, 0);
  assert.equal(h.rows('noah_hand_calls')[0].reason, 'revoked');
});

void test('skip で本人に聞いた・鳴らした回数は 0。ask は confirm の委任状の範囲の外だけ', async (t) => {
  const f = handsFixture(t, { rule: () => 'forbidden' });
  await f.entrust(); await f.agree();
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_6'))));
  await f.engine.tick();
  assert.equal(f.rows('noah_hand_calls')[0].reason, 'rule_forbidden');
  assert.equal(handNotices(f), 0);
  assert.equal(f.count('noah_standing_messages', "kind = 'ask'"), 0);
  const g = handsFixture(t);
  await g.entrust(); await g.agree({ mode: 'confirm', hands: ['earn.sources.read'] });
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_6'))));
  assert.equal(g.rows('noah_hand_calls')[0].decision, 'ask');
  assert.equal(handNotices(g), 1);
});

void test('1 日の数・月の数・1 回 3 つを超えて動いた手は 0', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ sendsPerDay: 2 });
  await f.round(reply(...['a1', 'a2', 'a3'].map((p) => handLine('earn.proposal.send', proposal(`coconala_${p}`)))));
  assert.equal(f.calls.length, 2);
  assert.equal(f.rows('noah_hand_calls', 'seq = 2')[0].reason, 'cap');
  const g = handsFixture(t);
  await g.entrust(); await g.agree({ signupsPerMonth: 1, level: 'document' });
  await g.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' }), handLine('registration.start', { destination: 'kyc-site', level: 'document' })));
  assert.equal(g.calls.length, 1);
  const h = handsFixture(t);
  await h.entrust(); await h.agree();
  await h.round(reply(READ, READ, READ, READ));
  assert.equal(h.calls.length, 3);
});

void test('本人確認の段の登録を出した時は、すぐ知らせる（夜でも）。害の合図で、その組を止めて知らせる', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ level: 'document' });
  f.advance(13 * 60 * MIN); // 東京の 23:00
  await f.round(reply(handLine('registration.start', { destination: 'kyc-site', level: 'document' })));
  const [n] = f.rows('noah_standing_messages', "code = 'hands:document'");
  assert.equal(n.push_after, f.time());
  const g = handsFixture(t, { executors: { 'earn.proposal.send': async () => ({ state: 'failed', summary: '' }) } });
  await g.entrust(); await g.agree();
  await g.round(reply(...['b1', 'b2', 'b3'].map((p) => handLine('earn.proposal.send', proposal(`coconala_${p}`)))));
  assert.equal(g.count('noah_hand_brakes', `scope = 'pair:${OWNER}:coconala-requests' AND set_by = 'auto'`), 1);
  assert.equal(g.count('noah_standing_messages', "code = 'hands:brake'"), 1);
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_b4'))));
  assert.equal(g.rows('noah_hand_calls', "target_key = 'coconala_b4'")[0].reason, 'brake');
});

void test('モデルの入力・手の記録・出来事に、本人情報の値は 0。手の記録の DELETE と state 以外の書き換えは拒む', async (t) => {
  const seen = [];
  const f = handsFixture(t, {
    executors: {
      // 登録先の役だけが値を見る（ここでは、受け取った引数に値が無い事を確かめる）。
      'registration.start': async (ctx, args) => { seen.push(JSON.stringify({ ctx, args })); return { state: 'sent', summary: 'テスト登録先: 登録を頼みました（running）。' }; },
    },
  });
  await f.entrust(); await f.agree({ level: 'document' });
  await f.round(reply(handLine('registration.start', { destination: 'kyc-site', level: 'document' }), handLine('registration.start', { destination: 'test-site', level: 'contact', name: SECRETS[0] })));
  await f.round(reply('say: no'));
  const everything = [...f.rt.starts.map((s) => s.prompt), ...seen, JSON.stringify(f.rows('noah_hand_calls')), ...f.context().wokenBy.map((w) => w.text ?? '')].join('\n');
  for (const secret of SECRETS) assert.ok(!everything.includes(secret), secret);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_hand_calls').run(), /append-only/u);
  assert.throws(() => f.sql.prepare("UPDATE noah_hand_calls SET destination = 'x'").run(), /only moves state once/u);
  assert.throws(() => f.sql.prepare("UPDATE noah_hand_calls SET state = 'failed', settled_at = 1").run(), /only moves state once/u);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_mandates').run(), /append-only/u);
  assert.throws(() => f.sql.prepare("UPDATE noah_mandates SET sends_per_day = 30").run(), /revoked_at once/u);
});

void test('別の本人の委任状は、門で使われない', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.entrust({ owner: OTHER });
  await f.agree({ owner: OTHER });
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.equal(f.rt.starts[0].promptVersion, undefined);
});
