// 返信・納品の知らせ（見直し 9・10 番。R-noah-job-fetch-15）。自動で送った事を知らせる。夜は避け、続けて出た物はまとめて 1 回。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, handLine, reply, proposal, SAMPLE_VENUE, OWNER, AGENT, NOW, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { NOAH_HANDS_LIMITS } from '../lib/noah-hands.ts';

const HANDS = ['earn.proposal.send', 'earn.reply.send'];
const REPLY = (message) => handLine('earn.reply.send', replyArgs('coconala_100', message));
const messagesOf = (f, code) => f.rows('noah_standing_messages', 'code = ? ORDER BY push_after', code);
const jst = (ms) => new Date(ms + 9 * HOUR).toISOString().slice(11, 16);
const sample = (t) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: Object.fromEntries(['m1', 'm2', 'm3', 'm4'].map((m) => [`coconala_100:${m}`, '承知しました。'])) }) });
/** 日本の夜（3:00）に始める土台。 */
async function night(t, over) {
  const f = await afterFixture(t, { hands: HANDS, entrust: false, ...over });
  f.set(Date.UTC(2026, 11, 13, 18, 0));
  await f.entrust(); await f.agree({ hands: HANDS, destinations: ['coconala-requests'] });
  await f.read(['coconala_100']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_100'))));
  return f;
}

void test('夜に下書きが 3 件できても、鳴るのは朝に 1 回だけ。夜の別の時間にできた物も、同じ 1 回に入る', async (t) => {
  const f = await night(t);
  await f.round(reply(REPLY('m1'), REPLY('m2'), REPLY('m3')));
  f.advance(2 * HOUR);
  await f.round(reply(REPLY('m4')));
  assert.deepEqual([f.items().length, f.notices.length], [4, 4]);
  const messages = messagesOf(f, 'hands:after');
  assert.equal(messages.length, 1);
  assert.ok(messages[0].push_after > f.time());
  assert.equal(jst(messages[0].push_after), '07:00'); // 夜の終わり（続けて任せるの今ある決まり）
});

void test('昼: 同じ区切り（10 分）の物は 1 回。鳴るのは区切りの終わりなので、知らせの後に黙って増える物は無い。次の区切りの物は、もう 1 回', async (t) => {
  assert.equal(NOAH_HANDS_LIMITS.noticeGatherMs, 10 * MIN);
  const f = await afterFixture(t, { hands: HANDS });
  await f.round(reply(REPLY('m1'), REPLY('m2')));
  const first = messagesOf(f, 'hands:after');
  assert.equal(first.length, 1);
  assert.ok(first[0].push_after > f.time() && first[0].push_after - f.time() <= 10 * MIN);
  f.set(first[0].push_after - 1);
  await f.round(reply(REPLY('m3')));
  assert.equal(messagesOf(f, 'hands:after').length, 1);
  f.advance(1);
  await f.round(reply(REPLY('m4')));
  assert.equal(messagesOf(f, 'hands:after').length, 2);
  assert.ok(NOW < f.time());
});

void test('自動で送った時は、本人に知らせる（まとめて 1 回）。後で「届いていた」と分かった時も知らせる。本人が送る物が無い時、そちらの知らせは 0', async (t) => {
  const f = await sample(t);
  await f.round(reply(REPLY('m1'), REPLY('m2')));
  assert.deepEqual([f.desk.delivered.length, messagesOf(f, 'hands:sent').length, messagesOf(f, 'hands:after').length], [2, 1, 0]);
  // 結果が分からない間は、送ったと知らせない。
  const g = await sample(t);
  g.desk.sendResult = 'lost';
  await g.round(reply(REPLY('m1')));
  assert.equal(messagesOf(g, 'hands:sent').length, 0);
  g.advance(MIN);
  await noahAfterSweep({ now: g.time, enqueue: g.engine.enqueue, notice: g.common.notice, sent: g.common.sentNotice, store: g.store, desk: g.common.desk });
  assert.deepEqual([g.items()[0].state, messagesOf(g, 'hands:sent').length], ['sent', 1]);
});

void test('知らせを受け取る Agent が無い時は、何も足さない', async (t) => {
  const f = await afterFixture(t, { hands: HANDS });
  await f.engine.gatherNotice(OWNER, '22222222-2222-4222-8222-222222222222', 'hands:after');
  assert.equal(messagesOf(f, 'hands:after').length, 0);
  assert.ok(AGENT);
});
