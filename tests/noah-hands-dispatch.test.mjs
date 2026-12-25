// Dove の応募を本人のパソコンへ 1 回だけ渡す（作業票 350）。手元の記憶の中の D1 だけ。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, PROPOSAL_TEXT, OWNER, OTHER, AGENT, HOUR, MIN } from './fixtures/noah/hands.mjs';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDeviceApi, createNoahHandDispatchStore, createProposalDispatchExecutor, handDispatchPayload, newHandDeviceKey, noahHandDispatchSettled } from '../lib/noah-hands-dispatch.ts';
import { noahHandHarm, handBrakeNoticeKey } from '../lib/noah-hands-runner.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { NOAH_MANDATE_ACK_VERSION, sha256 } from '../lib/noah-hands.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createEveChatApi } from '../lib/eve-chat-api.ts';
import { evePersonalPlan } from '../lib/eve-personal-build.ts';
import { parseEveChatReply, eveWorkHands } from '../lib/eve-chat.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { actionInput, sha } from '../toolkits/noah-coconala/jobs.mjs';

const KEY = 'cd'.repeat(32), TODAY = '2026-12-14';
const ACK = [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }];
const SEND = (posting = 'coconala_100', extra) => handLine('earn.proposal.send', proposal(posting, extra));
const DDL = readFileSync(new URL('../drizzle/0095_noah_hand_dispatches.sql', import.meta.url), 'utf8');

async function fixture(t, { device = true, acks = ACK, entrust = true, readState = 'sent' } = {}) {
  const box = {};
  const cipher = noahSnsCipher(KEY, NOAH_HAND_DISPATCH_CIPHER_INFO);
  const f = handsFixture(t, {
    rule: (hand, destination, acked) => noahHandRule(hand, destination, TODAY, undefined, { acked }),
    destination: (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : id === 'test-site' ? { level: 'contact' } : null),
    executors: { 'earn.sources.read': async () => ({ state: readState, summary: 'ok' }), 'registration.start': async () => ({ state: 'sent', summary: '' }), 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) },
  });
  f.sql.exec(DDL); f.sql.exec(DDL);
  const store = createNoahHandDispatchStore({ db: f.db });
  box.execute = createProposalDispatchExecutor({ store, cipher });
  const after = {
    now: f.time, enqueue: f.engine.enqueue,
    harm: async (ref) => { if (await noahHandHarm(f.handsStore, { ownerId: ref.ownerId, destination: ref.destination, id: f.uuid(), now: f.time() })) await f.engine.handNotice(ref.ownerId, ref.agentId, 'hands:brake', handBrakeNoticeKey(ref.destination, f.time())); },
  };
  // 登録エージェントが付いているか（端末へ渡す直前に読み直す）。初めは付いている。
  const seat = { read: async () => true };
  const api = createNoahHandDeviceApi({ open: true, store, cipher, registered: (owner, destination) => seat.read(owner, destination), ...after });
  const addDevice = async (owner = OWNER) => { const key = newHandDeviceKey(); await store.addDevice({ id: f.uuid(), ownerId: owner, name: 'Mac', keySha256: await sha256(key), now: f.time() }); return key; };
  const key = device ? await addDevice() : null;
  const call = async (body, bearer = key) => { const r = await api(new Request('https://noah.test/api/noah/hands/device', { method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
  const sweep = async () => { const out = await store.sweep(f.time()); for (const { ref, state } of out) await noahHandDispatchSettled(after, ref, state, { first: true, harm: state === 'unknown' }); return out; };
  if (entrust) { await f.entrust(); await f.agree({ acks }); await f.read(['coconala_100', 'coconala_101', 'coconala_102', 'coconala_103']); }
  const calls = () => f.rows('noah_hand_calls', "hand = 'earn.proposal.send'");
  const boxes = () => f.rows('noah_hand_dispatches');
  return { ...f, store, cipher, key, addDevice, call, sweep, calls, boxes, seat };
}

void test('決まり: 読む手は通る・応募は silent・知らない相手への応募は unknown・確かめていない登録は本人に渡す', () => {
  assert.equal(noahHandRule('earn.sources.read', 'coconala-requests', TODAY), 'allowed');
  assert.equal(noahHandRule('earn.proposal.send', 'coconala-requests', TODAY), 'silent');
  assert.equal(noahHandRule('earn.proposal.send', 'crowdworks-jobs', TODAY), 'allowed'); // Noah は送らない。本人が開いて送る
  assert.equal(noahHandRule('earn.proposal.send', 'elsewhere', TODAY), 'unknown');
  assert.equal(noahHandRule('registration.start', 'test-site', TODAY), 'person'); // W-noah-job-fetch-9。前は、いつも unknown
});

void test('注意に同意していない委任状: 文を作って、本人が送る一覧に 1 行（端末には渡らない）。同意: 1 行で claimed。次の回が来ても claimed のまま', async (t) => {
  // 端末をつないであっても、同意が無い間は、端末へは 1 件も渡らない（R-noah-job-fetch-03。受入の条件 2）。
  const no = await fixture(t, { acks: [] });
  await no.round(reply(SEND()));
  assert.deepEqual([no.calls()[0].decision, no.calls()[0].reason, no.calls()[0].state], ['run', null, 'claimed']);
  assert.deepEqual(no.boxes().map((b) => [b.state, b.device_id]), [['waiting', null]]);
  assert.equal((await no.call({ action: 'take' })).body.job, null);
  assert.equal((await no.store.ownerWaiting(OWNER, AGENT, no.time())).length, 1);
  const f = await fixture(t);
  await f.round(reply(SEND()));
  assert.equal(f.boxes().length, 1);
  assert.equal(f.calls()[0].state, 'claimed');
  await f.round('何も無い回');
  assert.equal(f.calls()[0].state, 'claimed');
  assert.match(f.rt.starts.at(-1).prompt, /結果は後で届きます/);
  // 読む手は通り、名乗る手は動かずに、本人に渡る。
  await f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' }), handLine('registration.start', { destination: 'test-site', level: 'contact' })));
  assert.equal(f.rows('noah_hand_calls', "hand = 'earn.sources.read'")[0].state, 'sent');
  assert.equal(f.rows('noah_hand_calls', "hand = 'registration.start'")[0].reason, 'person_only');
});

void test('渡す中身は、Mac の actionInput と同じ形・同じ SHA-256。表とログに提案文と鍵が平文で無い', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  const { body } = await f.call({ action: 'take' });
  const { action, sha256: digest, callId } = body.job;
  const { kind: _kind, ...args } = action;
  const mac = actionInput('apply', { requestId: callId, ...args });
  assert.equal(JSON.stringify(mac), JSON.stringify(action));
  assert.equal(sha(JSON.stringify(mac)), digest);
  assert.equal(action.target, '100');
  const everything = JSON.stringify([f.boxes(), f.calls(), f.rows('noah_hand_devices'), f.rows('noah_standing_events'), f.logs]);
  assert.ok(!everything.includes(PROPOSAL_TEXT.slice(0, 20)) && !everything.includes(f.key));
  assert.equal(handDispatchPayload(proposal('coconala_100', { posting: 'lancers_1' })), null);
});

void test('同時に 2 回取りに来ても同じ 1 件。次の応募は、前の報告が済むまで渡さない。別の人・知らない鍵には渡さない', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101')));
  const [a, b] = await Promise.all([f.call({ action: 'take' }), f.call({ action: 'take' })]);
  const ids = [a, b].map((r) => r.body.job?.callId).filter(Boolean);
  assert.equal(new Set(ids).size, 1);
  assert.equal((await f.call({ action: 'take' })).body.job.callId, ids[0]);
  const other = await f.addDevice(OTHER);
  assert.equal((await f.call({ action: 'take' }, other)).body.job, null);
  assert.equal((await f.call({ action: 'report', callId: ids[0], result: 'sent' }, other)).status, 404);
  assert.equal((await f.call({ action: 'take' }, 'ab'.repeat(32))).status, 401);
  assert.equal((await f.call({ action: 'report', callId: ids[0], result: 'sent' })).status, 200);
  assert.notEqual((await f.call({ action: 'take' })).body.job.callId, ids[0]);
});

void test('渡す前に委任状を止める: 渡さず failed。ブレーキを掛ける: 渡さず、待たせたまま（外れたら渡る）。渡した後に止めたら、もう一度は渡さない', async (t) => {
  const stopped = await fixture(t);
  await stopped.round(reply(SEND()));
  await stopped.handsStore.revoke(OWNER, AGENT, stopped.time());
  assert.equal((await stopped.call({ action: 'take' })).body.job, null);
  assert.equal(stopped.calls()[0].state, 'failed');
  assert.equal(stopped.boxes()[0].state, 'expired');
  assert.equal(stopped.boxes()[0].payload_cipher, null);
  for (const scope of ['all', 'destination:coconala-requests', `owner:${OWNER}`, `pair:${OWNER}:coconala-requests`]) {
    const f = await fixture(t);
    await f.round(reply(SEND('coconala_100'), SEND('coconala_101')));
    await f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'x', setBy: 'operator', now: f.time() });
    for (let i = 0; i < 3; i += 1) assert.equal((await f.call({ action: 'take' })).body.job, null, scope);
    assert.deepEqual(f.calls().map((r) => r.state), ['claimed', 'claimed'], scope);
    assert.deepEqual(f.boxes().map((b) => [b.state, b.payload_cipher !== null, b.finished_at]), [['waiting', true, null], ['waiting', true, null]], scope);
    assert.equal(f.count('noah_standing_events', "event_key LIKE 'hand:%:done'"), 0, scope);
    // 外れたら、待っていた応募が、古い順に渡る。
    await f.handsStore.clearBrake(scope, f.time());
    assert.equal((await f.call({ action: 'take' })).body.job.action.target, '100', scope);
  }
  const f = await fixture(t);
  await f.round(reply(SEND()));
  assert.ok((await f.call({ action: 'take' })).body.job);
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.equal(f.calls()[0].state, 'claimed'); // 送ったかもしれないので、failed にしない
});

void test('ブレーキの間も、期限が来た応募と、委任状を止めた応募は閉じる。期限切れは、害の合図に数えない', async (t) => {
  const brake = (f) => f.handsStore.setBrake({ id: f.uuid(), scope: 'all', reason: 'x', setBy: 'operator', now: f.time() });
  const f = await fixture(t);
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101'), SEND('coconala_102')));
  await brake(f);
  f.advance(6 * HOUR - 1);
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.deepEqual(f.boxes().map((b) => b.state), ['waiting', 'waiting', 'waiting']);
  // 取りに来た時に期限が来ていた物は、ブレーキの間でも閉じる（見回りより先に来ても、同じ結果）。
  f.advance(1);
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.deepEqual(f.calls().map((r) => r.state), ['failed', 'failed', 'failed']);
  assert.deepEqual((await f.sweep()).length, 0);
  await f.handsStore.clearBrake('all', f.time());
  // 期限切れが 3 件続いた後の、結果不明 1 件では、止めない（続いた失敗は 1 件）。
  await f.round(reply(SEND('coconala_103')));
  const { callId } = (await f.call({ action: 'take' })).body.job;
  await f.call({ action: 'report', callId, result: 'unknown' });
  assert.equal(f.count('noah_hand_brakes', 'cleared_at IS NULL'), 0);
  assert.deepEqual(await f.handsStore.streak(OWNER, 'coconala-requests', 3), ['unknown']);
  // ブレーキの間に、本人が委任状を止めた物は、閉じる。
  const g = await fixture(t);
  await g.round(reply(SEND()));
  await brake(g); await g.handsStore.revoke(OWNER, AGENT, g.time());
  assert.equal((await g.call({ action: 'take' })).body.job, null);
  assert.deepEqual([g.calls()[0].state, g.boxes()[0].state], ['failed', 'expired']);
});

void test('渡す文がブレーキで止まった直後に、ブレーキが外れた時: 閉じずに待たせ、次に来た時に渡る', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  await f.handsStore.setBrake({ id: f.uuid(), scope: 'all', reason: 'x', setBy: 'operator', now: f.time() });
  // 渡す文の後・閉じる文の前に通る読み取りの所で、ブレーキを外す。
  let cleared = 0;
  const db = { batch: (list) => f.db.batch(list), prepare: (sql) => {
    if (sql.startsWith('SELECT 1 FROM noah_hand_devices WHERE id') && !cleared) { cleared += 1; f.sql.prepare('UPDATE noah_hand_brakes SET cleared_at = ? WHERE cleared_at IS NULL').run(f.time()); }
    return f.db.prepare(sql);
  } };
  const store = createNoahHandDispatchStore({ db }), device = await store.deviceByKey(await sha256(f.key));
  assert.deepEqual(await store.take(device, f.time(), async () => true), { job: null, closed: [] });
  assert.equal(cleared, 1);
  assert.equal(f.calls()[0].state, 'claimed');
  assert.ok((await store.take(device, f.time(), async () => true)).job);
});

void test('報告: 結果が次の回に hand_result で届く。同じ 2 回目は 200、違えば 409。同じ募集には 2 回出さない', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  const { callId } = (await f.call({ action: 'take' })).body.job;
  assert.equal((await f.call({ action: 'report', callId, result: 'sent' })).status, 200);
  assert.equal((await f.call({ action: 'report', callId, result: 'sent' })).status, 200);
  assert.equal((await f.call({ action: 'report', callId, result: 'failed' })).status, 409);
  assert.equal(f.calls()[0].state, 'sent');
  assert.equal(f.count('noah_standing_events', "event_key LIKE 'hand:%:done'"), 1);
  await f.round(reply(SEND()));
  assert.ok(f.context().wokenBy.some((e) => e.source === 'hand_result' && e.text.includes('"state":"sent"')));
  assert.equal(f.calls().at(-1).reason, 'already');
  assert.equal(f.boxes().length, 1);
});

void test('6 時間待った応募は failed、取った後に連絡が無い応募は unknown。どちらも、もう渡さない', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101')));
  const { callId } = (await f.call({ action: 'take' })).body.job;
  f.advance(39 * MIN); assert.equal((await f.sweep()).length, 0);
  f.advance(MIN); assert.deepEqual((await f.sweep()).map((s) => [s.ref.callId, s.state]), [[callId, 'unknown']]);
  f.advance(6 * HOUR); assert.deepEqual((await f.sweep()).map((s) => s.state), ['failed']);
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.equal((await f.call({ action: 'report', callId, result: 'sent' })).status, 409);
  assert.ok(f.boxes().every((b) => b.payload_cipher === null));
});

void test('結果不明が 3 回続いたら、後から届いた報告でもブレーキが掛かり、知らせが 1 つ入る', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101'), SEND('coconala_102')));
  for (let i = 0; i < 3; i += 1) { const { callId } = (await f.call({ action: 'take' })).body.job; f.advance(1000); await f.call({ action: 'report', callId, result: 'unknown' }); }
  assert.equal(f.count('noah_hand_brakes', "scope = ? AND set_by = 'auto'", `pair:${OWNER}:coconala-requests`), 1);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:brake'"), 1);
});

void test('本人が送る応募: Mac が無いココナラと、クラウドワークス。端末には渡さず、本人の答えが Agent に 1 回だけ届く', async (t) => {
  const f = await fixture(t);
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  await f.agree({ acks: ACK, destinations: ['coconala-requests', 'crowdworks-jobs'] });
  await f.handsStore.putPostings({ ownerId: OWNER, agentId: AGENT, source: 'crowdworks-jobs', now: f.time(), postings: [{ posting: 'crowdworks_77', propose: true, floorYen: 3000 }] });
  await f.round(reply(handLine('earn.proposal.send', proposal('crowdworks_77', { source: 'crowdworks-jobs' }))));
  assert.equal(f.calls()[0].state, 'claimed');
  assert.equal(f.count('noah_standing_messages', "code = 'hands:proposal'"), 1);
  assert.equal((await f.call({ action: 'take' })).body.job, null); // Mac には渡さない
  const settled = [];
  const api = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => ({ plan: f.agents.get(`${OWNER}:${AGENT}`).plan }) }, destinations: () => [], isOperator: async () => false, now: f.time,
    dispatch: f.store, dispatchCipher: f.cipher, settled: async (ref, state) => { settled.push(state); await noahHandDispatchSettled({ now: f.time, enqueue: f.engine.enqueue, harm: async () => assert.fail() }, ref, state, { first: false, harm: false, by: 'owner' }); } });
  const scope = await ownerScopeFor(OWNER), url = `https://noah.test/api/noah/hands?agentId=${AGENT}`;
  const post = (body) => api(new Request('https://noah.test/api/noah/hands', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body) }));
  const [p] = (await (await api(new Request(url))).json()).proposals;
  assert.equal(p.url, 'https://crowdworks.jp/public/jobs/77'); assert.equal(p.message, PROPOSAL_TEXT.trim());
  assert.equal((await post({ action: 'proposal.report', agentId: AGENT, callId: p.callId, result: 'unknown' })).status, 400);
  assert.deepEqual((await (await post({ action: 'proposal.report', agentId: AGENT, callId: p.callId, result: 'sent' })).json()).proposals, []);
  assert.equal((await post({ action: 'proposal.report', agentId: AGENT, callId: p.callId, result: 'failed' })).status, 404);
  assert.equal(f.calls()[0].state, 'sent'); assert.deepEqual(settled, ['sent']);
  // Mac が無い時のココナラ。委任状を止めると、画面からも消える。3 日で閉じる。
  const none = await fixture(t, { device: false });
  await none.round(reply(SEND()));
  assert.equal((await none.store.ownerWaiting(OWNER, AGENT, none.time())).length, 1);
  await none.handsStore.revoke(OWNER, AGENT, none.time());
  assert.equal((await none.store.ownerWaiting(OWNER, AGENT, none.time())).length, 0);
  none.advance(72 * HOUR); assert.deepEqual((await none.sweep()).map((s) => s.state), ['failed']);
});

void test('登録エージェントが外れた後: 待っている応募は渡さずに閉じる。読めない時は渡さず、待たせる。渡した後の報告は受ける（W-noah-registration-agent-4）', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND(), SEND('coconala_101')));
  const asked = [];
  f.seat.read = async (...args) => { asked.push(args); throw new Error('unavailable'); };
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.deepEqual(asked, [[OWNER, 'coconala-requests']]);
  assert.deepEqual(f.boxes().map((b) => b.state), ['waiting', 'waiting']);
  f.seat.read = async () => true;
  const { job } = (await f.call({ action: 'take' })).body;
  // 渡した後に外れた: 同じ物をもう一度は渡さない。もう出た物の報告は、最後まで受ける。
  f.seat.read = async () => false;
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.equal((await f.call({ action: 'report', callId: job.callId, result: 'sent' })).status, 200);
  // まだ出ていない応募は、渡さずに閉じる。送っていないので failed。文の暗号も残さない。
  assert.equal((await f.call({ action: 'take' })).body.job, null);
  assert.deepEqual(f.calls().map((c) => c.state), ['sent', 'failed']);
  assert.deepEqual(f.boxes().map((b) => [b.state, b.payload_cipher]), [['done', null], ['expired', null]]);
});

void test('本人の「送らない」は、続いた失敗に数えない: 2 回・3 回の後に読む手が 1 回失敗しても、止まらない。読む手の失敗が 3 回続けば、間に「送らない」があっても止まる', async (t) => {
  for (const declines of [2, 3]) {
    const f = await fixture(t, { device: false, readState: 'failed' });
    const READ = handLine('earn.sources.read', { source: 'coconala-requests' });
    /** 応募の文を 1 つ作り、本人が「送らない」と答える。 */
    const decline = async (posting) => {
      await f.round(reply(SEND(posting)));
      const row = f.rows('noah_hand_dispatches', "state = 'waiting'")[0];
      assert.equal(row.device_id, null);
      assert.ok(await f.store.ownerReport(OWNER, AGENT, row.call_id, 'failed', f.time()));
      f.advance(1000);
    };
    for (let i = 0; i < declines; i += 1) await decline(`coconala_10${i}`);
    assert.deepEqual(await f.handsStore.streak(OWNER, 'coconala-requests', 3), []);
    await f.round(reply(READ)); f.advance(1000);
    assert.deepEqual([f.count('noah_hand_brakes'), f.count('noah_standing_messages', "code = 'hands:brake'")], [0, 0], `${declines} 回`);
    assert.deepEqual(await f.handsStore.streak(OWNER, 'coconala-requests', 3), ['failed']);
    // 本当の失敗は、今までどおり数える。間の「送らない」は、続きを切りもしない。
    await f.round(reply(READ)); f.advance(1000);
    await decline('coconala_103');
    assert.equal(f.count('noah_hand_brakes'), 0);
    await f.round(reply(READ));
    assert.deepEqual([f.count('noah_hand_brakes', "reason = 'harm-streak'"), f.count('noah_standing_messages', "code = 'hands:brake'")], [1, 1], `${declines} 回`);
  }
});

void test('パソコンを外すと、そのパソコンを待っていた応募も閉じる', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  assert.equal(await f.store.revokeDevice(OTHER, f.rows('noah_hand_devices')[0].id, f.time()), false);
  assert.equal(await f.store.revokeDevice(OWNER, f.rows('noah_hand_devices')[0].id, f.time()), true);
  assert.equal(f.calls()[0].state, 'failed');
  assert.equal((await f.call({ action: 'take' })).status, 401);
});

void test('箱の表がまだ無い時: 手の動きは今のまま（途中で落ちた手は unknown になる）', async (t) => {
  const f = handsFixture(t); await f.entrust();
  f.sql.prepare("INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, args_digest, decision, state, created_at) VALUES (?, ?, ?, ?, 0, 'earn.sources.read', 'x', ?, 'run', 'claimed', 1)").run(f.uuid(), OWNER, AGENT, f.uuid(), 'a'.repeat(64));
  assert.equal(await f.handsStore.staleToUnknown(OWNER, f.uuid(), f.time()), 1);
});

void test('入口: 閉じている時は端末の口が 404・画面の返事に端末の鍵が無い。開いている時は、鍵を 1 回だけ返す', async (t) => {
  const f = await fixture(t, { device: false });
  assert.equal((await createNoahHandDeviceApi({ open: false })(new Request('https://noah.test/', { method: 'POST' }))).status, 404);
  const make = (extra) => createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => ({ plan: f.agents.get(`${OWNER}:${AGENT}`).plan }) }, destinations: () => [], isOperator: async () => false, now: f.time, ...extra });
  const url = `https://noah.test/api/noah/hands?agentId=${AGENT}`, scope = await ownerScopeFor(OWNER);
  const post = (api, body) => api(new Request('https://noah.test/api/noah/hands', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body) }));
  const shut = make({}), open = make({ dispatch: f.store, rule: (hand, destination) => noahHandRule(hand, destination, TODAY) });
  const before = await (await shut(new Request(url))).json();
  assert.ok(!('device' in before) && !('dove' in before) && !('needsAck' in before.destinations[0]));
  assert.equal((await post(shut, { action: 'device.add', agentId: AGENT, name: 'Mac' })).status, 404);
  const added = await (await post(open, { action: 'device.add', agentId: AGENT, name: 'Mac' })).json();
  assert.match(added.deviceKey, /^[0-9a-f]{64}$/); assert.equal(added.device.name, 'Mac');
  assert.equal((await f.call({ action: 'take' }, added.deviceKey)).status, 200);
  const view = await (await open(new Request(url))).json();
  assert.ok(!('deviceKey' in view)); assert.equal(view.destinations[0].needsAck, true);
  assert.deepEqual(view.dove, { waiting: 0, unknown: 0, sentToday: 0 });
});

void test('Eve: 開いている時だけ、仕事を取る頼みに手を足す。知らない手は捨てて計画は残す', async () => {
  assert.deepEqual(eveWorkHands('ココナラで仕事を取ってきて'), ['earn.sources.read', 'earn.proposal.send']);
  assert.equal(eveWorkHands('会議メモを整理'), null);
  const plan = { name: '仕事探し', summary: '募集を読んで応募する', input: '募集', outcome: '応募', acceptance: '同じ募集に 2 回出さない', steps: [{ agentId: null, role: '読む', output: '一覧' }] };
  assert.equal(parseEveChatReply({ reply: 'x', plan: { ...plan, hands: ['bank.transfer'] } }, []).plan.hands, undefined);
  const scope = await ownerScopeFor(OWNER);
  const ask = async (hands, ...messages) => (await (await createEveChatApi({ authenticate: async () => OWNER, available: true, directory: async () => [], authorize: async () => {}, ...(hands === undefined ? {} : { hands: () => hands }),
    runtime: async () => Response.json({ reply: 'x', plan: { ...plan, hands: ['earn.sources.read'] } }) })(new Request('https://noah.test/api/noah/eve-chat', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ id: '44444444-4444-4444-8444-444444444444', messages }) }))).json()).plan;
  const user = (content) => ({ role: 'user', content });
  for (const closed of [undefined, false]) assert.ok(!('hands' in await ask(closed, user('仕事を取ってきて'))));
  const made = await ask(true, user('仕事を取ってきて'));
  assert.deepEqual(evePersonalPlan(made).hands, ['earn.sources.read', 'earn.proposal.send']);
  // 設計を直す相談でも、手が黙って消えない。
  const kept = createEveChatApi({ authenticate: async () => OWNER, available: true, directory: async () => [], authorize: async () => {}, hands: () => true, runtime: async () => Response.json({ reply: 'x', plan }) });
  const again = await (await kept(new Request('https://noah.test/api/noah/eve-chat', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
    body: JSON.stringify({ id: '44444444-4444-4444-8444-444444444444', messages: [user('仕事を取ってきて'), { role: 'assistant', content: JSON.stringify({ reply: 'x', plan: made }) }, user('もっと短くして')] }) }))).json();
  assert.deepEqual(again.plan.hands, made.hands);
});
