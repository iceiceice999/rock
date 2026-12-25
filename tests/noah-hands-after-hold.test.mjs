// 自動で送らない線（2 回目の見直し 1・4・5 番。R-noah-job-fetch-14・15）。本人待ちの話がある間・本人が止めた後に、相手に「受けた」と読める文を、自動で出さない。
// 手元の記憶の中の D1 と、偽の売り場（見本の売り場）だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, deliveryArgs, handLine, reply, SAMPLE_VENUE, SOURCE, OWNER, AGENT } from './fixtures/noah/hands-after.mjs';
import { AFTER_TEXT } from '../lib/noah-hands-after.ts';

const HANDS = ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit'];
const ORDER = 'coconala_100';
const REPLY = (message = 'm1', text = '承知しました。', order = ORDER) => handLine('earn.reply.send', replyArgs(order, message, text));
const DELIVER = () => handLine('earn.delivery.submit', deliveryArgs());
const sample = (t, messages, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: Object.fromEntries(Object.entries(messages).map(([m, text]) => [`${ORDER}:${m}`, text])) }), ...over });
async function results(f) {
  await f.round(reply('say: no'));
  return f.context().wokenBy.filter((w) => w.source === 'hand_result').map((w) => JSON.parse(w.text));
}

// ---------------- 門を通った後に、止まった時（4 番） ----------------
void test('相手の文を読んでいる間・検収の間に、本人が委任状を止める・出し直す・ブレーキが掛かると、1 件も送らない。売り場の失敗には数えない', async (t) => {
  const stops = {
    revoke: (f) => f.handsStore.revoke(OWNER, AGENT, f.time()),
    agree: (f) => f.agree({ hands: HANDS, destinations: [SOURCE] }),
    all: (f) => f.handsStore.setBrake({ id: f.uuid(), scope: 'all', reason: 'x', setBy: 'operator', now: f.time() }),
    destination: (f) => f.handsStore.setBrake({ id: f.uuid(), scope: `destination:${SOURCE}`, reason: 'x', setBy: 'auto', now: f.time() }),
    owner: (f) => f.handsStore.setBrake({ id: f.uuid(), scope: `owner:${OWNER}`, reason: 'x', setBy: 'operator', now: f.time() }),
    pair: (f) => f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${OWNER}:${SOURCE}`, reason: 'x', setBy: 'auto', now: f.time() }),
  };
  for (const [name, stop] of Object.entries(stops)) for (const during of ['read', 'jev']) {
    let f = null;
    const desk = sampleDesk({ messages: { [`${ORDER}:m1`]: '承知しました。' } });
    const message = desk.message;
    if (during === 'read') desk.message = async (...args) => { await stop(f); return message(...args); };
    f = await sample(t, {}, { desk, jev: async () => { if (during === 'jev') await stop(f); return 'pass'; } });
    await f.round(reply(during === 'read' ? REPLY() : DELIVER()));
    const hand = during === 'read' ? 'earn.reply.send' : 'earn.delivery.submit';
    assert.deepEqual([desk.sends, desk.delivered.length, f.items().length, f.callsOf(hand).map((c) => [c.decision, c.state])], [0, 0, 0, [['run', 'failed']]], `${name} ${during}`);
    // 外へ出していないので、続いた失敗に数えない。
    assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 5), ['sent'], `${name} ${during}`);
    if (name === 'agree') assert.equal((await results(f)).find((e) => e.hand === hand).summary, AFTER_TEXT.stopped);
  }
  // 別の売り場・別の本人のブレーキでは、止まらない。時間で外れた自動のブレーキでも、止まらない。
  const g = await sample(t, { m1: '承知しました。' });
  for (const scope of ['destination:crowdworks-jobs', `owner:${OWNER}x`, `pair:${OWNER}:crowdworks-jobs`]) await g.handsStore.setBrake({ id: g.uuid(), scope, reason: 'x', setBy: 'operator', now: g.time() });
  await g.handsStore.setBrake({ id: g.uuid(), scope: `destination:${SOURCE}`, reason: 'x', setBy: 'auto', now: g.time() - 3_600_000 });
  await g.round(reply(REPLY(), DELIVER()));
  assert.equal(g.desk.delivered.length, 2);
});

void test('委任状の期限が、相手の文を読んでいる間に来た時も、送らない（足す時の時刻で見る）', async (t) => {
  const f = await sample(t, { m1: '承知しました。' });
  const { expiresAt } = await f.handsStore.mandate(OWNER, AGENT);
  const message = f.desk.message;
  f.set(expiresAt - 1);
  f.desk.message = async (...args) => { f.advance(1); return message(...args); };
  await f.round(reply(REPLY()));
  assert.deepEqual([f.callsOf('earn.reply.send').map((c) => c.state), f.desk.sends], [['failed'], 0]);
});
