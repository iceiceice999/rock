// 売り場の口の、遅い返事・返らない返事と、待っている下書き（見直し 13 番の c・d・e）。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, deliveryArgs, handLine, reply, SAMPLE_VENUE, OWNER, AGENT, MIN } from './fixtures/noah/hands-after.mjs';
import { NOAH_AFTER_LIMITS, deskAnswer } from '../lib/noah-hands-after.ts';
import { noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { createReplySendExecutor } from '../lib/noah-hands-executors.ts';

const HANDS = ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit'];
const REPLY = (order = 'coconala_100', message = 'm1') => handLine('earn.reply.send', replyArgs(order, message));
const ORDERS = ['coconala_100', 'coconala_101', 'coconala_102'];
const sample = (t, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: Object.fromEntries(ORDERS.map((o) => [`${o}:m1`, '承知しました。'])) }), ...over });
const sweepOf = (f, over = {}) => () => noahAfterSweep({ now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice, store: f.store, desk: f.common.desk, ...over });
const never = () => new Promise(() => {});

void test('「無い」の後に遅れて届いた物: 本人の一覧に回さず、sent にする（相手に 2 回届かない）', async (t) => {
  const f = await sample(t);
  let late = null;
  f.desk.sendResult = (input) => { late = input; return 'throw'; };
  await f.round(reply(REPLY()));
  f.advance(MIN);
  await sweepOf(f)();
  assert.deepEqual([f.items()[0].state, f.notices.length], ['unknown', 0]);
  f.desk.delivered.push(late);
  f.advance(5 * MIN);
  await sweepOf(f)();
  assert.deepEqual(f.items().map((i) => [i.state, i.why]), [['sent', null]]);
  assert.equal(await f.store.ownerReport(OWNER, AGENT, f.items()[0].call_id, 'sent', f.time()), null);
  assert.equal(f.desk.delivered.length, 1);
});

void test('「無い」が続かない時（無い → 分からない → 無い）は、信じない。本人の一覧に回さず、結果不明で終わる', async (t) => {
  const f = await sample(t);
  f.desk.sendResult = 'throw';
  await f.round(reply(REPLY()));
  const at = f.time(), answers = ['absent', 'unknown', 'absent'];
  f.desk.receiptResult = () => answers.shift();
  for (const m of [1, 6, 36]) { f.set(at + m * MIN); await sweepOf(f)(); }
  assert.deepEqual(f.items().map((i) => [i.state, i.checks, i.why]), [['unknown', 3, null]]);
  assert.equal(f.notices.length, 0);
});

void test('確かめの 1 件が返らなくても、見回りの残りは進む。返らなかった物は、分からない物として数える', async (t) => {
  assert.deepEqual([NOAH_AFTER_LIMITS.deskTimeoutMs, NOAH_AFTER_LIMITS.deskParallel], [10_000, 10]);
  const f = await sample(t, { orders: ORDERS });
  f.desk.sendResult = 'lost';
  await f.round(reply(...ORDERS.map((order) => REPLY(order))));
  f.advance(MIN);
  f.desk.receiptResult = (input) => (input.order === 'coconala_100' ? never() : 'sent');
  assert.equal(await sweepOf(f, { deskTimeoutMs: 30 })(), 3);
  assert.deepEqual(f.items('1 = 1 ORDER BY order_key').map((i) => [i.state, i.checks]), [['unknown', 1], ['sent', 0], ['sent', 0]]);
  // 間に合った返事は、そのまま。時間切れと例外は、例外になる。
  assert.equal(await deskAnswer(async () => 'ok', 1000), 'ok');
  await assert.rejects(deskAnswer(never, 10), /desk-timeout/u);
  await assert.rejects(deskAnswer(() => { throw new Error('net'); }, 1000), /net/u);
});

void test('相手の文が返らない時は、本人に回す（送らない）。送る返事が返らない時は、分からない物として、送り直さない', async (t) => {
  const f = await sample(t);
  f.desk.message = never;
  f.box.reply = createReplySendExecutor({ ...f.common, deskTimeoutMs: 30 });
  await f.round(reply(REPLY()));
  assert.deepEqual([f.items()[0].state, f.items()[0].why, f.desk.sends], ['waiting_owner', 'message_unread', 0]);
  const g = await sample(t);
  g.desk.sendResult = never;
  g.box.reply = createReplySendExecutor({ ...g.common, deskTimeoutMs: 30 });
  await g.round(reply(REPLY()));
  assert.deepEqual([g.items()[0].state, g.desk.sends, g.callsOf('earn.reply.send')[0].state], ['unknown', 1, 'claimed']);
  await g.round(reply(REPLY()));
  assert.equal(g.desk.sends, 1);
});

void test('相手の文の番号を確かめられない売り場: 同じ受注に、待っている返信の下書きは 1 つだけ。本人が答えた後は、同じ番号でまた作れる', async (t) => {
  // 今の本番と同じ形: 口が 0。Agent が番号を作っても、下書きは増えない。
  const f = await afterFixture(t, { hands: HANDS, deskFor: () => null, orders: ['coconala_100', 'coconala_101'] });
  await f.round(reply(REPLY('coconala_100', 'm1'), REPLY('coconala_100', 'made-up'), REPLY('coconala_101', 'm1')));
  assert.deepEqual(f.callsOf('earn.reply.send').map((c) => [c.target_key, c.decision, c.reason]), [['coconala_100:m:m1', 'run', null], ['coconala_100:m:made-up', 'skip', 'reply_waiting'], ['coconala_101:m:m1', 'run', null]]);
  assert.equal(f.items().length, 2);
  // 納品は止めない（版の番号で分かれる）。
  await f.round(reply(handLine('earn.delivery.submit', deliveryArgs('coconala_100', 1))));
  assert.equal(f.items("kind = 'delivery'").length, 1);
  await f.store.ownerReport(OWNER, AGENT, f.items("order_key = 'coconala_100' AND kind = 'reply'")[0].call_id, 'sent', f.time());
  await f.round(reply(REPLY('coconala_100', 'made-up')));
  assert.deepEqual(f.callsOf('earn.reply.send').filter((c) => c.target_key === 'coconala_100:m:made-up').map((c) => c.state).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), ['claimed', 'skipped']);
  // 相手の文を読める売り場では、別の文への返信を止めない。
  const g = await afterFixture(t, { hands: HANDS });
  await g.round(reply(REPLY('coconala_100', 'm1'), REPLY('coconala_100', 'm2')));
  assert.equal(g.items().length, 2);
  // 委任状を出し直して、一覧から消えた下書きは、次の下書きを止めない。
  await f.agree({ hands: HANDS, destinations: ['coconala-requests'] });
  assert.equal(await f.store.replyWaiting(OWNER, 'coconala-requests', 'coconala_100', f.time()), false);
});
