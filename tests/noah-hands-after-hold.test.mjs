// 自動で送らない線（2 回目の見直し 1・4・5 番。R-noah-job-fetch-14・15）。本人待ちの話がある間・本人が止めた後に、相手に「受けた」と読める文を、自動で出さない。
// 手元の記憶の中の D1 と、偽の売り場（見本の売り場）だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, deliveryArgs, handLine, reply, SAMPLE_VENUE, SOURCE, OWNER, AGENT, AGENT2 } from './fixtures/noah/hands-after.mjs';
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
    const message = desk.message.bind(desk);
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
  const message = f.desk.message.bind(f.desk);
  f.set(expiresAt - 1);
  f.desk.message = async (...args) => { f.advance(1); return message(...args); };
  await f.round(reply(REPLY()));
  assert.deepEqual([f.callsOf('earn.reply.send').map((c) => c.state), f.desk.sends], [['failed'], 0]);
});

// ---------------- 本人待ちの返信がある受注（1 番） ----------------
/** 別の Agent が、同じ時に返信を頼む（続けて任せるの順番を通さず、手を動かす役を直接呼ぶ）。 */
async function actAs(f, agentId, message) {
  const runId = f.uuid();
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(runId, f.time(), OWNER, agentId);
  await f.runner.act({ ownerId: OWNER, agentId, runId, plan: f.agents.get(`${OWNER}:${agentId}`).plan, uses: [{ hand: 'earn.reply.send', args: replyArgs(ORDER, message, '承知しました。') }] });
}
const itemsOf = (f) => f.items('1 = 1 ORDER BY rowid').map((i) => [i.item_key, i.way, i.state, i.why]);

void test('値段の話が本人待ちの間は、同じ受注の次の文へ、自動で答えない（「承知しました」「採用します」「ok」）。本人が送る一覧に入り、知らせも出る', async (t) => {
  for (const [first, second, mine] of [
    ['半額の 1500 円でお願いします。明日までにください。', 'よろしくお願いします。', '承知しました。このまま進めます。'],
    ['値引きしてもらえませんか。', '採用します。', '承知しました。'],
    ['Can you give me a discount?', 'ok', "I'll follow the instructions."],
  ]) {
    const f = await sample(t, { m1: first, m2: second });
    await f.round(reply(REPLY('m1')));
    await f.round(reply(REPLY('m2', mine)));
    assert.deepEqual([f.desk.sends, f.desk.delivered.length], [0, 0], second);
    assert.deepEqual(itemsOf(f), [['m1', 'owner', 'waiting_owner', 'ask_price'], ['m2', 'owner', 'waiting_owner', 'reply_waiting']]);
    assert.deepEqual([f.callsOf('earn.reply.send').map((c) => c.state), f.notices.length], [['claimed', 'claimed'], 2]);
    // 本人が両方に答えた後は、また自動で答えられる。ほかの受注の本人待ちは、数えない。
    for (const item of f.items()) await f.store.ownerReport(OWNER, AGENT, item.call_id, 'sent', f.time());
    f.desk.messages[`${ORDER}:m3`] = 'ありがとうございます。';
    await f.round(reply(REPLY('m3')));
    assert.deepEqual(f.desk.delivered.map((d) => d.item), ['m3']);
  }
  const g = await sample(t, { m1: '承知しました。' }, { orders: [ORDER, 'coconala_101'] });
  await g.round(reply(REPLY('q', '承知しました。', 'coconala_101'), REPLY('m1')));
  assert.deepEqual(itemsOf(g), [['q', 'owner', 'waiting_owner', 'message_unread'], ['m1', 'auto', 'sent', null]]);
});

void test('届いたかを確かめている返信がある間・委任状を出し直して一覧から消えた下書きがある間も、次の文へ自動で答えない', async (t) => {
  const f = await sample(t, { m1: '承知しました。', m2: '了解です。' });
  f.desk.sendResult = 'throw';
  await f.round(reply(REPLY('m1')));
  f.desk.sendResult = 'sent';
  await f.round(reply(REPLY('m2')));
  assert.deepEqual(itemsOf(f), [['m1', 'auto', 'unknown', null], ['m2', 'owner', 'waiting_owner', 'reply_waiting']]);
  assert.equal(f.desk.sends, 1);
  const g = await sample(t, { m1: '3000 円に値引きしてください。', m2: 'よろしくお願いします。' });
  await g.round(reply(REPLY('m1')));
  await g.agree({ hands: HANDS, destinations: [SOURCE] });
  await g.round(reply(REPLY('m2')));
  assert.deepEqual([g.desk.sends, itemsOf(g).at(-1)], [0, ['m2', 'owner', 'waiting_owner', 'reply_waiting']]);
});

void test('自動の返信を足す瞬間に、ほかの Agent の値段の話が本人待ちになった時も、送らない（表の 1 つの文で見る）', async (t) => {
  const f = await sample(t, { m1: '値引きしてください。', m2: '了解です。' });
  await f.entrust({ agentId: AGENT2 });
  await f.agree({ agentId: AGENT2, hands: HANDS, destinations: [SOURCE] });
  const add = f.store.add.bind(f.store);
  let once = true;
  f.store.add = async (input) => {
    if (once && input.state === 'sending') { once = false; await actAs(f, AGENT2, 'm1'); }
    return add(input);
  };
  await f.round(reply(REPLY('m2')));
  assert.deepEqual([f.desk.sends, itemsOf(f)], [0, [['m1', 'owner', 'waiting_owner', 'ask_price'], ['m2', 'owner', 'waiting_owner', 'reply_waiting']]]);
});

void test('売り場の口の印: ほかにも答えていない文がある時・添付がある時・印を返さない口では、自動で答えない。値段の話の理由は、そのまま先に出す', async (t) => {
  const text = '資料を確認しました。このまま進めてください。';
  for (const [message, why] of [
    [{ text, unanswered: true, attachments: false }, 'unanswered'], [{ text, unanswered: false, attachments: true }, 'attachment'], [{ text, unanswered: false, attachments: ['値下げのお願い.pdf'] }, 'attachment'], [{ text, attachments: ['a.pdf'] }, 'attachment'],
    [{ text }, 'message_unread'], [{ text, unanswered: false }, 'message_unread'], [{ text, attachments: false }, 'message_unread'], [{ text, unanswered: null, attachments: false }, 'message_unread'],
    [{ text: '値引きしてください。', unanswered: true, attachments: true }, 'ask_price'],
  ]) {
    const f = await sample(t, { m1: message });
    await f.round(reply(REPLY()));
    assert.deepEqual([f.desk.sends, itemsOf(f)], [0, [['m1', 'owner', 'waiting_owner', why]]], JSON.stringify(message));
  }
  const g = await sample(t, { m1: { text, unanswered: false, attachments: false } });
  await g.round(reply(REPLY()));
  assert.equal(g.desk.delivered.length, 1);
});

// ---------------- 同時に頼まれた下書き（5 番） ----------------
void test('相手の文を読む口が無い売り場: 2 つの Agent が、同じ受注の返信を同時に頼んでも、下書きは 1 つ。別の受注と、本人が答えた後は、また作れる', async (t) => {
  for (const second of ['x9', 'm1']) {
    const f = await afterFixture(t, { hands: HANDS, deskFor: () => null });
    await f.entrust({ agentId: AGENT2 });
    await f.agree({ agentId: AGENT2, hands: HANDS, destinations: [SOURCE] });
    await Promise.all([actAs(f, AGENT, 'm1'), actAs(f, AGENT2, second)]);
    assert.deepEqual(itemsOf(f).map((i) => i[2]), ['waiting_owner'], second);
    // 足す文の直前まで進んだ 2 つ目も、入らない（門の後の見送りを通り抜けた形）。
    const stop = f.box.held;
    f.box.held = async () => null;
    await actAs(f, AGENT2, 'late');
    assert.equal(f.items().length, 1);
    const failed = f.rows('noah_hand_calls', "target_key = ? AND state = 'failed'", `${ORDER}:m:late`);
    assert.deepEqual([failed.length, f.count('noah_hand_brakes')], [1, 0]);
    await f.store.ownerReport(OWNER, f.items()[0].agent_id, f.items()[0].call_id, 'sent', f.time());
    await actAs(f, AGENT2, 'next');
    assert.deepEqual(itemsOf(f).map((i) => i[0]).slice(1), ['next']);
    f.box.held = stop;
  }
  const g = await afterFixture(t, { hands: HANDS, deskFor: () => null, orders: [ORDER, 'coconala_101'] });
  g.box.held = async () => null;
  await g.round(reply(REPLY('m1'), REPLY('m2'), REPLY('m1', '承知しました。', 'coconala_101')));
  assert.equal(g.items().length, 2);
  assert.equal((await results(g)).filter((e) => e.summary === AFTER_TEXT.waiting).length, 1);
});
