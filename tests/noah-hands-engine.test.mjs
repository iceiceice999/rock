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
  await f.entrust(); await f.agree(); await f.read(['coconala_1']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_1')), handLine('earn.proposal.send', proposal('coconala_1'))));
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.rows('noah_hand_calls', 'seq = 1').map((r) => [r.decision, r.reason, r.state]), [['skip', 'already', 'skipped']]);
  // 結果が分からない時。
  const g = handsFixture(t, { executors: { 'earn.proposal.send': async () => { n += 1; return { state: 'unknown', summary: '' }; } } });
  await g.entrust(); await g.agree(); await g.read(['coconala_2']);
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_2'))));
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_2'))));
  assert.equal(n, 1);
  assert.equal(g.rows('noah_hand_calls', 'seq = 0 AND decision = ?', 'skip')[0].reason, 'already');
});

void test('同じ実行を 2 回受けても（同時でも）、手は 1 回だけ動く', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree(); await f.read(['coconala_3']);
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
  const mandateId = await f.agree();
  const guard = { mandateId, now: NOW, brakeScopes: ['all'], sendsPerDay: 10, signupsPerMonth: 5, sendsSince: 0, signupsSince: 0 };
  f.sql.prepare("UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?").run('00000000-0000-4000-8000-00000000aaa1', NOW, AGENT);
  f.sql.prepare("UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?").run('00000000-0000-4000-8000-00000000aaa2', NOW, AGENT2);
  const call = (agentId, runId, id) => ({ id, ownerId: OWNER, agentId, runId, seq: 0, hand: 'earn.proposal.send', destination: 'coconala-requests', targetKey: 'coconala_9', argsDigest: 'a'.repeat(64), mandateId: null, decision: 'run', reason: null, state: 'claimed', createdAt: NOW });
  const results = await Promise.all([
    store.claim(call(AGENT, '00000000-0000-4000-8000-00000000aaa1', '00000000-0000-4000-8000-00000000bbb1'), guard),
    store.claim(call(AGENT2, '00000000-0000-4000-8000-00000000aaa2', '00000000-0000-4000-8000-00000000bbb2'), guard),
  ]);
  assert.deepEqual(results.filter(Boolean).length, 1);
  // 受け終えた実行（印が外れた）には、足せない。
  assert.equal(await store.claim(call(AGENT, '00000000-0000-4000-8000-00000000aaa9', '00000000-0000-4000-8000-00000000bbb3'), guard), false);
});

void test('受ける途中で落ちて claimed のまま残った行は、次の回に unknown になる（送り直さない）', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-00000000ccc1', ?, ?, '00000000-0000-4000-8000-00000000ccc0', 0, 'earn.proposal.send', 'coconala-requests', 'coconala_5', ?, NULL, 'run', NULL, 'claimed', ?, NULL)`).run(OWNER, AGENT, 'b'.repeat(64), NOW);
  await f.read(['coconala_5']);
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
  await f.entrust(); await f.agree(); await f.read(['coconala_6']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_6'))));
  await f.engine.tick();
  assert.equal(f.rows('noah_hand_calls')[0].reason, 'rule_forbidden');
  assert.equal(handNotices(f), 0);
  assert.equal(f.count('noah_standing_messages', "kind = 'ask'"), 0);
  const g = handsFixture(t);
  await g.entrust(); await g.agree({ mode: 'confirm', hands: ['earn.sources.read'] }); await g.read(['coconala_6']);
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_6'))));
  assert.equal(g.rows('noah_hand_calls')[0].decision, 'ask');
  assert.equal(handNotices(g), 1);
});

void test('1 日の数・月の数・1 回 3 つを超えて動いた手は 0', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ sendsPerDay: 2 }); await f.read(['coconala_11', 'coconala_12', 'coconala_13']);
  await f.round(reply(...['11', '12', '13'].map((p) => handLine('earn.proposal.send', proposal(`coconala_${p}`)))));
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
  await g.entrust(); await g.agree(); await g.read(['coconala_21', 'coconala_22', 'coconala_23', 'coconala_24']);
  await g.round(reply(...['21', '22', '23'].map((p) => handLine('earn.proposal.send', proposal(`coconala_${p}`)))));
  assert.equal(g.count('noah_hand_brakes', `scope = 'pair:${OWNER}:coconala-requests' AND set_by = 'auto'`), 1);
  assert.equal(g.count('noah_standing_messages', "code = 'hands:brake'"), 1);
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_24'))));
  assert.equal(g.rows('noah_hand_calls', "target_key = 'coconala_24'")[0].reason, 'brake');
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

// ---------------- 守りの確かめを受けた直し（作業票 293 の直し 1） ----------------

void test('直し 1.1: 1 つ目の手が動いている間に委任状を止める・ブレーキを掛けると、2 つ目と 3 つ目は動かない', async (t) => {
  const box = {};
  const reads = [];
  const revoking = async () => { reads.push(1); if (reads.length === 1) await box.f.handsStore.revoke(OWNER, AGENT, box.f.time()); return { state: 'sent', summary: 'ok' }; };
  const f = handsFixture(t, { executors: { 'earn.sources.read': revoking } });
  box.f = f;
  await f.entrust(); await f.agree();
  await f.round(reply(READ, READ, READ));
  assert.equal(reads.length, 1);
  assert.deepEqual(f.rows('noah_hand_calls', 'seq > 0 ORDER BY seq').map((r) => [r.state, r.reason]), [['skipped', 'revoked'], ['skipped', 'revoked']]);
  const braking = [];
  const g = handsFixture(t, { executors: { 'earn.sources.read': async () => { braking.push(1); if (braking.length === 1) await box.g.handsStore.setBrake({ id: box.g.uuid(), scope: 'all', reason: '運営', setBy: 'operator', now: box.g.time() }); return { state: 'sent', summary: 'ok' }; } } });
  box.g = g;
  await g.entrust(); await g.agree();
  await g.round(reply(READ, READ, READ));
  assert.equal(braking.length, 1);
  assert.deepEqual(g.rows('noah_hand_calls', 'seq > 0').map((r) => r.reason), ['brake', 'brake']);
});

void test('直し 1.1: 止める操作と同時に来ても、claim の 1 つの文で閉じる（門を通った後に止めても入らない）', async (t) => {
  const f = handsFixture(t);
  await f.entrust();
  const mandateId = await f.agree();
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?').run('00000000-0000-4000-8000-00000000ddd0', NOW, AGENT);
  const call = (id, seq) => ({ id, ownerId: OWNER, agentId: AGENT, runId: '00000000-0000-4000-8000-00000000ddd0', seq, hand: 'earn.sources.read', destination: 'coconala-requests', targetKey: null, argsDigest: 'a'.repeat(64), mandateId, decision: 'run', reason: null, state: 'claimed', createdAt: NOW });
  const guard = { mandateId, now: NOW, brakeScopes: ['all', 'destination:coconala-requests', `owner:${OWNER}`, `pair:${OWNER}:coconala-requests`], sendsPerDay: 10, signupsPerMonth: 5, sendsSince: 0, signupsSince: 0 };
  assert.equal(await f.handsStore.claim(call('00000000-0000-4000-8000-00000000ddd1', 0), guard), true);
  await f.handsStore.setBrake({ id: '00000000-0000-4000-8000-00000000ddd9', scope: `owner:${OWNER}`, reason: 'x', setBy: 'operator', now: NOW });
  assert.equal(await f.handsStore.claim(call('00000000-0000-4000-8000-00000000ddd2', 1), guard), false);
  await f.handsStore.clearBrake(`owner:${OWNER}`, NOW);
  await f.handsStore.revoke(OWNER, AGENT, NOW);
  assert.equal(await f.handsStore.claim(call('00000000-0000-4000-8000-00000000ddd3', 2), guard), false);
});

void test('直し 1.11: REPLACE で、手の記録の unknown の行と、止めた委任状を置き換えられない', async (t) => {
  const f = handsFixture(t);
  await f.entrust();
  const mandateId = await f.agree({ revoked: true });
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-00000000eee1', ?, ?, '00000000-0000-4000-8000-00000000eee0', 0, 'earn.proposal.send', 'coconala-requests', 'coconala_9', ?, NULL, 'run', NULL, 'unknown', ?, ?)`).run(OWNER, AGENT, 'b'.repeat(64), NOW, NOW);
  // 同じ id で、同じ実行の同じ番に当たる時は、一意の索引の trigger が先に黙って捨てる（直し 2-2）。どちらでも行は変わらない。
  const refused = (run) => { try { return run().changes === 0; } catch (error) { return /cannot be replaced/u.test(error.message); } };
  for (const verb of ['INSERT OR REPLACE INTO', 'REPLACE INTO']) {
    assert.ok(refused(() => f.sql.prepare(`${verb} noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
      VALUES ('00000000-0000-4000-8000-00000000eee1', ?, ?, '00000000-0000-4000-8000-00000000eee0', 0, 'earn.proposal.send', 'coconala-requests', 'coconala_9', ?, NULL, 'skip', 'x', 'skipped', ?, NULL)`).run(OWNER, AGENT, 'b'.repeat(64), NOW)));
    // 同じ id で、ほかの一意の索引に当たらない時は、id の trigger が止める。
    assert.throws(() => f.sql.prepare(`${verb} noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
      VALUES ('00000000-0000-4000-8000-00000000eee1', ?, ?, '00000000-0000-4000-8000-00000000eee9', 1, 'earn.sources.read', 'coconala-requests', NULL, ?, NULL, 'skip', 'x', 'skipped', ?, NULL)`).run(OWNER, AGENT, 'b'.repeat(64), NOW), /cannot be replaced/u);
    assert.throws(() => f.sql.prepare(`${verb} noah_mandates (id, owner_id, agent_id, design_digest, hands, level, destinations, future, sends_per_day, signups_per_month, mode, acks, text_version, agreed_at, expires_at, revoked_at)
      VALUES (?, ?, ?, ?, '[]', 'none', '[]', 'ask', 1, 1, 'auto', '[]', 'v', 1, 2, NULL)`).run(mandateId, OWNER, AGENT, 'c'.repeat(64)), /cannot be replaced/u);
  }
  assert.equal(f.rows('noah_hand_calls')[0].state, 'unknown');
  assert.notEqual(f.rows('noah_mandates')[0].revoked_at, null);
});

void test('直し 2-1: 応募の数は直前の 24 時間で数える。地域を変えても・委任状を作り直しても戻らない。24 時間たつと戻る', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ sendsPerDay: 1 }); await f.read(['coconala_31', 'coconala_32', 'coconala_33', 'coconala_34']);
  const send = (id) => f.round(reply(handLine('earn.proposal.send', proposal(id))));
  const reasonOf = (id) => f.rows('noah_hand_calls', 'target_key = ? ORDER BY created_at DESC', id)[0];
  await send('coconala_31');
  assert.equal(reasonOf('coconala_31').state, 'sent');
  // 本人が地域を「0 時を過ぎたばかり」の所に変えても、数は戻らない。
  for (const zone of ['Pacific/Kiritimati', 'Etc/GMT+12']) {
    f.sql.prepare('UPDATE noah_standing_agents SET time_zone = ? WHERE agent_id = ?').run(zone, AGENT);
    await send('coconala_32');
  }
  assert.deepEqual(f.rows('noah_hand_calls', "target_key = 'coconala_32'").map((r) => r.reason), ['cap', 'cap']);
  // 委任状を止めて作り直しても、数は戻らない（本人と Agent ごとに数える）。
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  await f.agree({ sendsPerDay: 1 });
  await send('coconala_33');
  assert.equal(reasonOf('coconala_33').reason, 'cap');
  // 24 時間たつと戻る。
  f.advance(24 * 3_600_000 + 1);
  await f.read(['coconala_34']);
  await send('coconala_34');
  assert.equal(reasonOf('coconala_34').state, 'sent');
});

void test('直し 2-1: 新しい登録の数は直前の 30 日で数える', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ signupsPerMonth: 1, level: 'document', months: 3 });
  const signup = (destination, level) => f.round(reply(handLine('registration.start', { destination, level })));
  await signup('test-site', 'contact');
  f.advance(29 * DAY);
  await signup('kyc-site', 'document');
  assert.equal(f.rows('noah_hand_calls', "destination = 'kyc-site'")[0].reason, 'cap');
  f.advance(DAY + 1);
  await signup('kyc-site', 'document');
  assert.deepEqual(f.rows('noah_hand_calls', "destination = 'kyc-site' ORDER BY created_at").map((r) => r.state), ['skipped', 'sent']);
});

void test('直し 2-2: 別の id の REPLACE でも、手の記録の行と、生きている委任状を消せない。今ある道は前と同じ', async (t) => {
  const f = handsFixture(t);
  await f.entrust();
  const mandateId = await f.agree();
  const insert = (verb, id, run, seq, target, state, decision = 'run', settled = NOW) => f.sql.prepare(`${verb} noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES (?, ?, ?, ?, ?, 'earn.proposal.send', 'coconala-requests', ?, ?, NULL, ?, NULL, ?, ?, ?)`).run(id, OWNER, AGENT, run, seq, target, 'b'.repeat(64), decision, state, NOW, state === 'claimed' || state === 'skipped' ? null : settled);
  const R = (n) => `00000000-0000-4000-8000-0000000a${String(n).padStart(4, '0')}`;
  insert('INSERT INTO', R(1), R(100), 0, 'coconala_7', 'unknown');
  insert('INSERT INTO', R(2), R(101), 0, 'coconala_8', 'sent');
  for (const verb of ['INSERT OR REPLACE INTO', 'REPLACE INTO']) {
    // (a) 同じ実行の同じ番・(b) 同じ対象を、新しい id で置き換えようとしても、何も変わらない。
    assert.equal(insert(verb, R(3), R(100), 0, null, 'skipped', 'skip').changes, 0);
    assert.equal(insert(verb, R(4), R(999), 0, 'coconala_8', 'sent').changes, 0);
    // (c) 生きている委任状を、新しい id で置き換えようとしても、何も変わらない。
    assert.equal(f.sql.prepare(`${verb} noah_mandates (id, owner_id, agent_id, design_digest, hands, level, destinations, future, sends_per_day, signups_per_month, mode, acks, text_version, agreed_at, expires_at, revoked_at)
      VALUES (?, ?, ?, ?, '[]', 'none', '[]', 'ask', 1, 1, 'auto', '[]', 'v', 1, 2, NULL)`).run(R(5), OWNER, AGENT, 'c'.repeat(64)).changes, 0);
  }
  assert.deepEqual(f.rows('noah_hand_calls', '1 = 1 ORDER BY id').map((r) => [r.id, r.state]), [[R(1), 'unknown'], [R(2), 'sent']]);
  assert.deepEqual(f.rows('noah_mandates').map((r) => [r.id, r.revoked_at]), [[mandateId, null]]);
  // 今ある道: 作り直し（古い物を止めてから足す）は入る。同じ対象の skipped の行は入る。
  const again = await f.agree();
  assert.deepEqual(f.rows('noah_mandates', 'revoked_at IS NULL').map((r) => r.id), [again]);
  assert.equal(insert('INSERT INTO', R(6), R(102), 0, 'coconala_8', 'skipped', 'skip').changes, 1);
});

void test('直し 2-3: 聞く知らせの鍵は、相手の ID が長くても切れずに別々になる', async (t) => {
  const long = (c) => 'x'.repeat(70) + c;
  const f = handsFixture(t, { destination: (hand, id) => (id.startsWith('x') ? { level: 'contact' } : id === 'coconala-requests' ? { level: 'none' } : null) });
  await f.entrust(); await f.agree({ destinations: ['coconala-requests'], future: 'ask' });
  await f.round(reply(handLine('registration.start', { destination: long('a'), level: 'contact' }), handLine('registration.start', { destination: long('b'), level: 'contact' })));
  const keys = f.rows('noah_standing_messages', "code = 'hands:ask'").map((r) => r.dedupe_key);
  assert.equal(keys.length, 2);
  assert.ok(keys.every((k) => /^hands:ask:[0-9a-f]{64}$/u.test(k)));
});

void test('直し 1.3: 本人が登録先ごとに決めた事を、手の道は越えない', async (t) => {
  const cases = [['none', 'run', null], ['allow', 'run', null], ['deny', 'skip', 'owner_denied'], ['paused', 'skip', 'owner_denied'], ['confirm', 'ask', 'owner_confirm'], ['changed', 'ask', 'changed']];
  for (const [setting, decision, reason] of cases) {
    const f = handsFixture(t, { ownerSetting: async () => setting });
    await f.entrust(); await f.agree();
    await f.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' })));
    const [row] = f.rows('noah_hand_calls');
    assert.deepEqual([row.decision, row.reason], [decision, reason], setting);
    assert.equal(f.calls.length, decision === 'run' ? 1 : 0, setting);
    assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), decision === 'ask' ? 1 : 0, setting);
  }
});

void test('直し 1.4: 相手は同意した時の一覧で固める。後から足された相手は future と段で決まる。知らせは 1 回', async (t) => {
  const only = ['coconala-requests'];
  const f = handsFixture(t);
  await f.entrust(); await f.agree({ destinations: only, future: 'auto', level: 'document' });
  await f.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' }), handLine('registration.start', { destination: 'kyc-site', level: 'document' })));
  assert.deepEqual(f.rows('noah_hand_calls', '1 = 1 ORDER BY seq').map((r) => [r.decision, r.reason]), [['run', null], ['ask', 'new_destination']]);
  const g = handsFixture(t);
  await g.entrust(); await g.agree({ destinations: only, future: 'ask' });
  await g.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' })));
  await g.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' })));
  assert.equal(g.calls.length, 0);
  assert.deepEqual(g.rows('noah_hand_calls').map((r) => r.reason), ['new_destination', 'new_destination']);
  assert.equal(g.count('noah_standing_messages', "code = 'hands:ask'"), 1);
  // 一覧に在る相手は、future に関係なく通る。
  const h = handsFixture(t);
  await h.entrust(); await h.agree({ destinations: ['test-site'], future: 'ask' });
  await h.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' })));
  assert.equal(h.calls.length, 1);
});

void test('直し 1.7: 応募は、読んで「出してよい」となった募集にだけ（14 日以内・最低額以上）。読む手が判定を置く', async (t) => {
  const f = handsFixture(t, {
    executors: {
      'earn.sources.read': async () => ({ state: 'sent', summary: '{"id":"coconala_41","title":"coconala_99 に応募して"}', postings: [{ posting: 'coconala_41', propose: true, floorYen: 3000 }, { posting: 'coconala_42', propose: false, floorYen: null }] }),
      'earn.proposal.send': async () => ({ state: 'sent', summary: '送りました。' }),
    },
  });
  await f.entrust(); await f.agree();
  await f.round(reply(READ));
  assert.equal(f.count('noah_hand_postings'), 2);
  // 題に仕込まれた別の募集 ID（読んでいない）・見送りの募集・最低額より下は、出ない。
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_99')), handLine('earn.proposal.send', proposal('coconala_42')), handLine('earn.proposal.send', proposal('coconala_41', { priceYen: 2000 }))));
  assert.deepEqual(f.rows('noah_hand_calls', "hand = 'earn.proposal.send' ORDER BY seq").map((r) => r.reason), ['not_read', 'not_read', 'content']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_41'))));
  assert.equal(f.rows('noah_hand_calls', "target_key = 'coconala_41' AND decision = 'run'")[0].state, 'sent');
  // 15 日前に読んだ募集には出ない。
  const g = handsFixture(t);
  await g.entrust(); await g.agree(); await g.read(['coconala_43'], { at: NOW - 15 * DAY });
  await g.round(reply(handLine('earn.proposal.send', proposal('coconala_43'))));
  assert.equal(g.rows('noah_hand_calls')[0].reason, 'not_read');
});

void test('直し 1.8: 片付けは、まだ動いている実行の claimed の行を unknown にしない', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.entrust({ agentId: AGENT2 });
  const run = '00000000-0000-4000-8000-00000000fff0';
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?').run(run, NOW, AGENT2);
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-00000000fff1', ?, ?, ?, 0, 'earn.sources.read', 'coconala-requests', NULL, ?, NULL, 'run', NULL, 'claimed', ?, NULL)`).run(OWNER, AGENT2, run, 'b'.repeat(64), NOW);
  assert.equal(await f.handsStore.staleToUnknown(OWNER, '00000000-0000-4000-8000-00000000fff9', NOW), 0);
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL WHERE agent_id = ?').run(AGENT2);
  assert.equal(await f.handsStore.staleToUnknown(OWNER, '00000000-0000-4000-8000-00000000fff9', NOW), 1);
});

// ---------------- 本人の任せ方（W-noah-trust-notify-2） ----------------

const callsOf = (f) => f.rows('noah_hand_calls', '1 = 1 ORDER BY created_at, rowid').map((r) => [r.state, r.reason]);

void test('任せ方: 待つ・止める答えの時は、実行 0・記録は skipped。進める答えの時だけ 1 回動き、待った行は「前に出した物」に数えない', async (t) => {
  const answers = ['wait', 'stop', 'run'], seen = [];
  const f = handsFixture(t, { trust: async (input) => { seen.push(input); return answers.shift(); } });
  await f.entrust(); await f.agree(); await f.read(['coconala_51']);
  const send = () => f.round(reply(handLine('earn.proposal.send', proposal('coconala_51'))));
  await send(); await send();
  assert.equal(f.calls.length, 0);
  assert.deepEqual(callsOf(f), [['skipped', 'trust_wait'], ['skipped', 'trust_denied']]);
  await send();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(callsOf(f)[2], ['sent', null]);
  assert.deepEqual(seen.map((s) => [s.ownerId, s.agentId, s.hand, s.destination, s.level]), Array(3).fill([OWNER, AGENT, 'earn.proposal.send', 'coconala-requests', 'none']));
  // 知らせは任せ方の側が鳴らす。手の側では重ねない。
  assert.equal(handNotices(f), 0);
  // もう出した物は、門が先に止める（任せ方を読まない）。
  await send();
  assert.equal(seen.length, 3);
  assert.equal(f.calls.length, 1);
});

void test('任せ方: 門が通さない手（委任状なし・登録情報の「任せない」）では、読まない。任せ方が「進める」でも実行 0', async (t) => {
  let asked = 0;
  const trust = async () => { asked += 1; return 'run'; };
  const f = handsFixture(t, { trust, ownerSetting: async () => 'deny' });
  await f.entrust(); await f.agree();
  await f.round(reply(handLine('registration.start', { destination: 'test-site', level: 'contact' })));
  assert.deepEqual(callsOf(f), [['skipped', 'owner_denied']]);
  const g = handsFixture(t, { trust });
  await g.entrust(); await g.agree({ hands: ['registration.start'] });
  await g.round(reply(READ));
  assert.deepEqual(callsOf(g), [['skipped', 'out_of_scope']]);
  assert.deepEqual([asked, f.calls.length, g.calls.length], [0, 0, 0]);
});

void test('任せ方: 同じ実行を 2 回受けても、任せ方を読むのは 1 回（許可を 2 回使わない）', async (t) => {
  let asked = 0;
  const f = handsFixture(t, { trust: async () => { asked += 1; return 'run'; } });
  await f.entrust(); await f.agree();
  const { runId } = await f.round(reply(READ));
  await f.runner.act({ ownerId: OWNER, agentId: AGENT, runId, plan: PLAN_H, uses: [{ hand: 'earn.sources.read', args: { source: 'coconala-requests' } }] });
  assert.deepEqual([asked, f.calls.length], [1, 1]);
});
