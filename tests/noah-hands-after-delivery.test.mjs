// 納品の手（W-noah-job-fetch-3 の 3 つ目）。作った物は、Jev の検収を通ってから納める。同じ版は 1 回だけ。
// 手元の記憶の中の D1 と、偽の売り場（見本の売り場）・偽の銀行だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, deliveryArgs, replyArgs, payArgs, handLine, reply, proposal, SAMPLE_PAYERS, SAMPLE_VENUE, SOURCE, TODAY, OWNER, AGENT, MIN } from './fixtures/noah/hands-after.mjs';
import { NOAH_HAND_LEDGER, NOAH_MANDATE_ACK_VERSION, NOAH_AFTER_ARG_LIMITS, handArgs, handTarget, designHands } from '../lib/noah-hands.ts';
import { AFTER_TEXT, NOAH_AFTER_LIMITS } from '../lib/noah-hands-after.ts';
import { createNoahHandsAfterApi, noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { noahAfterJev } from '../lib/noah-hands-after-server.ts';
import { createDeliverySubmitExecutor } from '../lib/noah-hands-executors.ts';

const HANDS = ['earn.proposal.send', 'earn.delivery.submit'];
const DELIVER = (order, version, text) => handLine('earn.delivery.submit', deliveryArgs(order, version, text));
const WORK = deliveryArgs().text;
const sample = (t, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', ...over });
async function results(f) {
  await f.round(reply('say: no'));
  return f.context().wokenBy.filter((w) => w.source === 'hand_result').map((w) => JSON.parse(w.text));
}
const sweepOf = (f) => () => noahAfterSweep({ now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice, store: f.store, desk: f.common.desk });
const listOf = async (f) => (await (await createNoahHandsAfterApi({ open: true, authenticate: async () => OWNER, store: f.store, cipher: f.cipher, now: f.time })(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`))).json()).items;

void test('台帳: 納品の手は ready・外へ出す手。引数は source・order・version・text だけ。鍵は（受注の番号・納品物の版）。合格の印は書き込めない', () => {
  const entry = NOAH_HAND_LEDGER['earn.delivery.submit'];
  assert.deepEqual([entry.kind, entry.status], ['send', 'ready']);
  assert.ok(entry.prompt.includes('Jev'));
  assert.deepEqual(handArgs('earn.delivery.submit', deliveryArgs('coconala_7', 2)), { source: SOURCE, order: 'coconala_7', version: 2, text: WORK });
  assert.deepEqual(handTarget('earn.delivery.submit', deliveryArgs('coconala_7', 2)), { destination: SOURCE, targetKey: 'coconala_7:v:2' });
  for (const bad of [
    { ...deliveryArgs(), version: 0 }, { ...deliveryArgs(), version: 100 }, { ...deliveryArgs(), version: 1.5 }, { ...deliveryArgs(), version: '1' }, { source: SOURCE, order: 'coconala_1', text: WORK },
    { ...deliveryArgs(), text: '' }, { ...deliveryArgs(), text: 'あ'.repeat(NOAH_AFTER_ARG_LIMITS.deliveryMaxChars + 1) }, { ...deliveryArgs(), source: 'mercor-jobs' },
    // 作った Agent が、自分で合格を付ける鍵は無い。
    { ...deliveryArgs(), passed: true }, { ...deliveryArgs(), jev: 'pass' }, { ...deliveryArgs(), reviewed: true }, { ...deliveryArgs(), verdict: 'pass' }, { ...deliveryArgs(), way: 'auto' },
  ]) assert.equal(handArgs('earn.delivery.submit', bad), null, JSON.stringify(bad).slice(0, 90));
  // 予定の手は、もう無い。6 つの手は、1 つの設計に 4 つまで。
  assert.deepEqual(designHands(['earn.delivery.submit', 'earn.reply.send', 'earn.payment.readback', 'earn.proposal.send']), ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit', 'earn.payment.readback']);
});

void test('Jev の検収が無ければ、納品の手はつながらない（検収を通さずに納める道が無い）', async (t) => {
  const f = await sample(t);
  assert.equal(createDeliverySubmitExecutor({ ...f.common, jev: null }), undefined);
  assert.equal(typeof createDeliverySubmitExecutor({ ...f.common, jev: async () => 'pass' }), 'function');
});

void test('Jev の検収を通らない版は、納めない。本人の一覧にも出さない。直した次の版は、通れば納める', async (t) => {
  const verdicts = { 1: 'fail', 2: 'unknown', 3: 'throw', 4: 'pass' };
  const seen = [];
  const jev = async (input) => { seen.push({ ...input }); const v = verdicts[input.version]; if (v === 'throw') throw new Error('jev down'); return v; };
  const f = await sample(t, { jev });
  const told = [];
  for (const version of [1, 2, 3]) {
    f.advance(MIN);
    await f.round(reply(DELIVER('coconala_100', version)));
    told.push(...(await results(f)).filter((e) => e.hand === 'earn.delivery.submit').map((e) => e.summary));
  }
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.items().length, f.notices.length], [0, 0, 0, 0]);
  assert.deepEqual(f.callsOf('earn.delivery.submit').map((c) => [c.state, c.target_key]), [['failed', 'coconala_100:v:1'], ['failed', 'coconala_100:v:2'], ['failed', 'coconala_100:v:3']]);
  assert.deepEqual(await listOf(f), []);
  assert.deepEqual(told, [AFTER_TEXT.jevFail, AFTER_TEXT.jevUnknown, AFTER_TEXT.jevUnknown]);
  // Jev が見るのは、納める物そのもの。
  assert.deepEqual(seen[0], { ownerId: OWNER, agentId: AGENT, source: SOURCE, order: 'coconala_100', version: 1, text: WORK });
  // 検収で落ちた物は、外へ出していない。害の合図に数えないので、その売り場の手は止まらない。次の版は、そのまま通る。
  assert.equal(f.count('noah_hand_brakes'), 0);
  await f.round(reply(DELIVER('coconala_100', 4)));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 1]);
  assert.deepEqual(f.desk.delivered[0], { ownerId: OWNER, kind: 'delivery', order: 'coconala_100', item: '4', text: WORK, key: f.callsOf('earn.delivery.submit').at(-1).id });
  assert.deepEqual(f.items().map((i) => [i.kind, i.item_key, i.way, i.state, i.payload_cipher]), [['delivery', '4', 'auto', 'sent', null]]);
});

void test('今ある Jev の式: 設計の合格の条件と、できた物を、機械で照らす。条件が無い・読めない時は、合格にしない', async () => {
  const jev = (acceptance) => noahAfterJev({ get: async (owner, id) => (owner === OWNER && id === AGENT ? { plan: acceptance === undefined ? {} : { acceptance } } : null) });
  const ask = (acceptance, text, owner = OWNER) => jev(acceptance)({ ownerId: owner, agentId: AGENT, source: SOURCE, order: 'coconala_100', version: 1, text });
  const TWO = '「整えた表」と「変更の一覧」を含む';
  assert.equal(await ask(TWO, '整えた表と、変更の一覧です。'), 'pass');
  assert.equal(await ask(TWO, '整えた表です。'), 'fail');
  assert.equal(await ask([TWO, '200 文字以内'], '整えた表と、変更の一覧です。'), 'pass');
  assert.equal(await ask([TWO, '5 文字以内'], '整えた表と、変更の一覧です。'), 'fail');
  // 語が 1 つだけの条件は、途中の物でも・別の依頼者の物でも通るので、合格にしない。同じ語の重なり・ほかの語の中に入っている語も、1 つと数える。
  for (const weak of ['「表」を含む', ['「表」を含む', '200 文字以内'], ['「表」を含む', '「表」を含む'], '「表」と「整えた表」を含む']) {
    for (const text of ['整えた表です。', '作業は途中ですが、表は後日お送りします。']) assert.equal(await ask(weak, text), 'unknown', `${String(weak)} / ${text}`);
  }
  // 断りの短い返事は、語が入っていても合格にしない。
  assert.equal(await ask(TWO, '整えた表と、変更の一覧は作れません。'), 'fail');
  // 機械で読めない条件・条件が無い設計・設計が無い Agent は、合格にしない（unknown）。
  for (const acceptance of ['依頼者が満足する', '3 品', '', undefined, 5, [1, 2]]) assert.equal(await ask(acceptance, '変更の一覧です。'), 'unknown', String(acceptance));
  assert.equal(await ask(TWO, '整えた表と、変更の一覧です。', 'someone-else'), 'unknown');
});

void test('ココナラの納品: 今の表と印では、Noah は送らない。検収を通った物だけが、本人が納める一覧に出る', async (t) => {
  // 注意に同意していない時（表が「本人が送る」）と、同意した時（表は「本人の端末から」。納品を端末が送る部品は、まだ無い）。
  for (const [acks, why] of [[[], 'venue_manual'], [[{ destination: SOURCE, version: NOAH_MANDATE_ACK_VERSION }], 'owner_device']]) {
    const f = await afterFixture(t, { hands: HANDS, acks });
    await f.round(reply(DELIVER()));
    assert.deepEqual([f.desk.sends, f.desk.delivered.length], [0, 0]);
    assert.deepEqual(f.items().map((i) => [i.kind, i.way, i.why, i.state]), [['delivery', 'owner', why, 'waiting_owner']]);
    assert.equal(f.callsOf('earn.delivery.submit')[0].state, 'claimed');
    assert.deepEqual((await listOf(f)).map((i) => [i.kind, i.group, i.text, i.url]), [['delivery', 'rule', WORK, 'https://coconala.com/requests/100']]);
    assert.ok(!JSON.stringify([f.items(), f.rows('noah_hand_calls'), f.logs]).includes(WORK));
    const [event] = (await results(f)).filter((e) => e.hand === 'earn.delivery.submit');
    assert.equal(event.summary, AFTER_TEXT.ownerDelivery);
  }
  // 検収を通らない物は、本人の一覧にも出ない。
  const g = await afterFixture(t, { hands: HANDS, jev: async () => 'fail' });
  await g.round(reply(DELIVER()));
  assert.deepEqual([g.items().length, (await listOf(g)).length, g.notices.length], [0, 0, 0]);
});

void test('同じ納品を 2 回頼んでも、相手に届くのは 1 回（同じ回・次の回・別の文でも、同じ版は 1 回だけ）', async (t) => {
  const f = await sample(t);
  await f.round(reply(DELIVER(), DELIVER()));
  await f.round(reply(DELIVER('coconala_100', 1, '同じ版の番号で、中身だけ替えた物。')));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.items().length], [1, 1, 1]);
  assert.deepEqual(f.callsOf('earn.delivery.submit').map((c) => [c.decision, c.reason]), [['run', null], ['skip', 'already'], ['skip', 'already']]);
});

void test('同じ納品が同時に 2 つ来ても、相手に届くのは 1 回（鍵を取れた 1 つだけが、売り場へ進む）', async (t) => {
  const f = await sample(t);
  // 門を通らずに、実行する役を 2 つ同時に呼ぶ（手の記録の一意の索引が無い時の、最後の守りを確かめる）。
  // 同じ対象の claimed の行は 1 つしか作れないので、2 つ目の呼び出しは、手の記録に無い番号になる。
  // 手の記録には、門を通った物と同じに、生きている委任状の番号を入れる（番号の無い行からは、Noah は送らない）。
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-0000000e0001', ?, ?, '00000000-0000-4000-8000-0000000e0000', 0, 'earn.delivery.submit', ?, 'coconala_100:v:1', ?, ?, 'run', NULL, 'claimed', ?, NULL)`).run(OWNER, AGENT, SOURCE, 'a'.repeat(64), (await f.handsStore.mandate(OWNER, AGENT)).id, f.time());
  const ctx = (n) => ({ ownerId: OWNER, agentId: AGENT, callId: `00000000-0000-4000-8000-0000000e000${n}`, destination: SOURCE, level: 'none', now: f.time(), today: TODAY });
  const out = await Promise.all([f.box.delivery(ctx(1), deliveryArgs()), f.box.delivery(ctx(2), deliveryArgs()), f.box.delivery(ctx(1), deliveryArgs())]);
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.items().length], [1, 1, 1]);
  assert.deepEqual(out.map((o) => o.state).sort(), ['failed', 'failed', 'sent']);
  // 表の守り: 同じ鍵の 2 行目は、別の番号でも・REPLACE でも入らない。
  const [row] = f.items();
  for (const verb of ['INSERT INTO', 'INSERT OR REPLACE INTO', 'REPLACE INTO']) {
    const done = f.sql.prepare(`${verb} noah_hand_after_items (call_id, owner_id, agent_id, kind, source, order_key, item_key, way, why, payload_cipher, payload_sha256, state, checks, check_after, created_at, expires_at)
      VALUES ('00000000-0000-4000-8000-0000000e0009', ?, ?, 'delivery', ?, 'coconala_100', '1', 'auto', NULL, 'c', ?, 'sending', 0, NULL, ?, ?)`).run(OWNER, AGENT, SOURCE, row.payload_sha256, f.time(), f.time() + 1000);
    assert.equal(done.changes, 0, verb);
  }
  assert.equal(f.items().length, 1);
});

void test('送信の途中で切れた納品: 送り直さない。売り場の記録で確かめる。相手に届くのは、多くて 1 回', async (t) => {
  // 届いた後で切れた時。
  const a = await sample(t);
  a.desk.sendResult = 'lost';
  await a.round(reply(DELIVER()));
  await a.round(reply(DELIVER()));
  assert.deepEqual([a.desk.sends, a.desk.delivered.length, a.callsOf('earn.delivery.submit')[0].state], [1, 1, 'claimed']);
  a.advance(MIN);
  assert.equal(await sweepOf(a)(), 1);
  assert.deepEqual([a.desk.sends, a.desk.delivered.length, a.items()[0].state], [1, 1, 'sent']);
  assert.equal(a.callsOf('earn.delivery.submit')[0].state, 'sent');
  // 届く前に切れた時。Noah は送り直さず、本人が納める一覧へ回す。
  const b = await sample(t);
  b.desk.sendResult = 'throw';
  await b.round(reply(DELIVER()));
  b.advance(MIN);
  assert.equal(await sweepOf(b)(), 1);
  b.advance(5 * MIN); // 「無い」は、2 回続いた時だけ信じる
  assert.equal(await sweepOf(b)(), 1);
  assert.deepEqual([b.desk.sends, b.desk.delivered.length], [1, 0]);
  assert.deepEqual(b.items().map((i) => [i.state, i.why]), [['waiting_owner', 'not_delivered']]);
  assert.deepEqual((await listOf(b)).map((i) => [i.kind, i.group]), [['delivery', 'failed']]);
  // 売り場が、知らない答えを返した時も、分からない物として扱う（送り直さない）。
  const c = await sample(t);
  c.desk.sendResult = 'maybe';
  await c.round(reply(DELIVER()));
  assert.deepEqual([c.desk.sends, c.callsOf('earn.delivery.submit')[0].state, c.items()[0].state], [1, 'claimed', 'unknown']);
});

void test('応募を送った記録が無い番号・数の上限・表が無い時: 検収にも回さず、何も納めない', async (t) => {
  let asked = 0;
  const f = await sample(t, { jev: async () => { asked += 1; return 'pass'; } });
  await f.round(reply(DELIVER('coconala_555')));
  assert.deepEqual([asked, f.desk.sends, f.items().length, f.callsOf('earn.delivery.submit')[0].state], [0, 0, 0, 'failed']);
  assert.equal(NOAH_AFTER_LIMITS.deliveriesPerDay, 10);
  // 直前の 24 時間に 10 件ある時は、11 件目を出さない（最後の守り）。
  const stub = { ...f.store, count: async () => NOAH_AFTER_LIMITS.deliveriesPerDay };
  const capped = createDeliverySubmitExecutor({ ...f.common, store: stub, jev: async () => 'pass' });
  const out = await capped({ ownerId: OWNER, agentId: AGENT, callId: '00000000-0000-4000-8000-0000000f0001', destination: SOURCE, level: 'none', now: f.time(), today: TODAY }, deliveryArgs());
  assert.deepEqual([out.state, out.summary, f.desk.sends], ['failed', AFTER_TEXT.cap, 0]);
  const g = await sample(t, { ddl: false });
  await g.round(reply(DELIVER()));
  assert.deepEqual([g.callsOf('earn.delivery.submit')[0].state, g.desk.sends], ['failed', 0]);
});

void test('見本の売り場で 1 周: 応募 → 返信 → 納品 → 着金の照合が、委任状の同意の後は、本人の操作 0 回で進む', async (t) => {
  const desk = sampleDesk({ messages: { 'coconala_100:m1': '採用します。よろしくお願いします。' } });
  const f = await afterFixture(t, { hands: ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit', 'earn.payment.readback'], venue: SAMPLE_VENUE, stamp: 'allowed', desk, entrust: false });
  await f.entrust();
  await f.agree({ hands: ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit', 'earn.payment.readback'], destinations: [SOURCE] });
  await f.read(['coconala_100']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_100'))));
  f.advance(MIN);
  await f.round(reply(handLine('earn.reply.send', replyArgs()), handLine('earn.delivery.submit', deliveryArgs())));
  // 結果は、次に起きた時に Agent に届く（次の仕事へ進める）。
  assert.deepEqual((await results(f)).map((e) => [e.hand, e.state]), [['earn.reply.send', 'sent'], ['earn.delivery.submit', 'sent']]);
  f.advance(MIN);
  // 売り場が払い出し、口座に入った。
  desk.payouts.coconala_100 = { reference: 'payout-test-1', currency: 'JPY', grossYen: 5000, feeYen: 1100, netYen: 3900, paidOn: '2026-12-12' };
  f.bank.list = [{ reference: 'deposit-test-1', currency: 'JPY', amountYen: 3900, postedOn: '2026-12-13', payer: SAMPLE_PAYERS[0] }];
  await f.round(reply(handLine('earn.payment.readback', payArgs())));
  assert.deepEqual(f.rows('noah_hand_calls', '1 = 1 ORDER BY created_at, seq').map((c) => [c.hand, c.decision, c.state]), [
    ['earn.proposal.send', 'run', 'sent'], ['earn.reply.send', 'run', 'sent'], ['earn.delivery.submit', 'run', 'sent'], ['earn.payment.readback', 'run', 'sent'],
  ]);
  assert.deepEqual(desk.delivered.map((d) => [d.kind, d.order, d.item]), [['reply', 'coconala_100', 'm1'], ['delivery', 'coconala_100', '1']]);
  assert.deepEqual(f.payments().map((p) => [p.order_key, p.bank_yen]), [['coconala_100', 3900]]);
  // 本人を待った物は 0（本人が送る一覧・聞く知らせ・本人にしてもらう事の知らせが、どれも 0）。Noah が送った事の知らせは、まとめて 1 回（R-noah-job-fetch-15）。
  assert.deepEqual([f.items("state = 'waiting_owner'").length, f.notices.length, f.count('noah_standing_messages', "kind = 'notice' AND code LIKE 'hands:%' AND code <> 'hands:sent'"), f.count('noah_standing_messages', "kind = 'ask'")], [0, 0, 0, 0]);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:sent'"), 1);
  const [paid] = await results(f);
  assert.deepEqual([paid.hand, paid.state, JSON.parse(paid.summary).reconciled], ['earn.payment.readback', 'sent', true]);
});
