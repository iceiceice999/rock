// 返信の手（W-noah-job-fetch-3 の 2 つ目）。委任状の範囲の中で、表と印の両方が許す時だけ自動で送る。それ以外は、文を作り、本人が送る。
// 手元の記憶の中の D1 と、偽の売り場（見本の売り場）だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, handLine, reply, SAMPLE_VENUE, SOURCE, TODAY, OWNER, OTHER, AGENT, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { NOAH_HAND_LEDGER, NOAH_MANDATE_ACK_VERSION, NOAH_VENUES, handArgs, handTarget, handDestination, NOAH_AFTER_ARG_LIMITS } from '../lib/noah-hands.ts';
import { AFTER_TEXT, NOAH_AFTER_LIMITS, afterSendWay, afterVenueStamp, noahAfterHandRule, replyOutOfScope } from '../lib/noah-hands-after.ts';
import { createNoahHandsAfterApi, noahAfterOwnerSettled, noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const HANDS = ['earn.proposal.send', 'earn.reply.send'];
const REPLY = (order, message, text) => handLine('earn.reply.send', replyArgs(order, message, text));
const TEXT = replyArgs().text;
const CLIENT = { 'coconala_100:m1': '確認しました。このまま進めてください。' };
/** 見本の売り場（表が api・allowed、印も allowed）で動かす土台。 */
const sample = (t, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: { ...CLIENT } }), ...over });
/** Agent に届いた、手の結果の文。 */
async function results(f) {
  await f.round(reply('say: no'));
  return f.context().wokenBy.filter((w) => w.source === 'hand_result').map((w) => JSON.parse(w.text));
}
function tools(f, over = {}) {
  const logs = [], rested = [], stopped = [];
  const brake = (scope, now) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'after-unknown', setBy: 'auto', now });
  const tell = { now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice };
  const sweep = () => noahAfterSweep({
    ...tell, store: f.store, desk: f.common.desk, log: (line) => logs.push(line),
    rest: async (owner, source, now) => { rested.push([owner, source]); return brake(`pair:${owner}:${source}`, now); },
    restVenue: async (source, now) => { stopped.push(source); return brake(`destination:${source}`, now); },
    rested: (owner, agentId, key) => f.engine.handNotice(owner, agentId, 'hands:brake', key), ...over,
  });
  const api = (owner = OWNER, open = true) => createNoahHandsAfterApi({ open, authenticate: async () => owner, store: f.store, cipher: f.cipher, now: f.time, settled: (item, result) => noahAfterOwnerSettled(tell, item, result) });
  const get = async (owner) => (await api(owner)(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`))).json();
  const post = async (body, { owner = OWNER, headers = {} } = {}) => {
    const r = await api(owner)(new Request('https://noah.test/api/noah/hands/after', {
      method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers }, body: JSON.stringify(body),
    }));
    return { status: r.status, body: await r.json() };
  };
  return { sweep, api, get, post, logs, rested, stopped };
}

void test('台帳: 返信の手は ready・外へ出す手。引数は source・order・message・text だけ。鍵は（受注の番号・相手の文の番号）', () => {
  const entry = NOAH_HAND_LEDGER['earn.reply.send'];
  assert.deepEqual([entry.kind, entry.status], ['send', 'ready']);
  assert.deepEqual(handArgs('earn.reply.send', replyArgs('coconala_7', 'm-2')), { source: SOURCE, order: 'coconala_7', message: 'm-2', text: TEXT });
  assert.equal(handDestination('earn.reply.send', replyArgs()), SOURCE);
  assert.deepEqual(handTarget('earn.reply.send', replyArgs('coconala_7', 'm-2')), { destination: SOURCE, targetKey: 'coconala_7:m:m-2' });
  // 同じ番号でも、返信と納品の鍵は別（納品の鍵は v）。
  assert.notEqual(handTarget('earn.reply.send', replyArgs('coconala_7', '1')).targetKey, 'coconala_7:v:1');
  const long = 'あ'.repeat(NOAH_AFTER_ARG_LIMITS.replyMaxChars + 1);
  for (const bad of [
    { source: SOURCE, order: 'coconala_1', text: TEXT }, { ...replyArgs(), message: '' }, { ...replyArgs(), message: 'a b' }, { ...replyArgs(), message: 'm:1' }, { ...replyArgs(), message: 'x'.repeat(41) },
    { ...replyArgs(), text: '' }, { ...replyArgs(), text: '   ' }, { ...replyArgs(), text: long }, { ...replyArgs(), text: 5 }, { ...replyArgs(), source: 'mercor-jobs' }, { ...replyArgs(), order: 'crowdworks_1' },
    { ...replyArgs(), priceYen: 3000 }, { ...replyArgs(), dueOn: '2026-12-31' }, { ...replyArgs(), send: true }, { ...replyArgs(), way: 'auto' },
  ]) assert.equal(handArgs('earn.reply.send', bad), null, JSON.stringify(bad).slice(0, 80));
  assert.ok(handArgs('earn.reply.send', { ...replyArgs(), text: 'あ'.repeat(NOAH_AFTER_ARG_LIMITS.replyMaxChars) }));
});

void test('送り方: 今の売り場の表と印では、返信も納品も、自動で送る売り場は 0。印が forbidden・unknown の操作は、同意と口があっても本人が送る', () => {
  const way = (id, kind, acked = true, desk = true) => afterSendWay({ venue: NOAH_VENUES[id], stamp: afterVenueStamp(NOAH_VENUES[id], kind === 'reply' ? 'reply' : 'deliver', TODAY), acked, desk });
  for (const id of Object.keys(NOAH_VENUES)) for (const kind of ['reply', 'delivery']) for (const acked of [true, false]) {
    assert.equal(way(id, kind, acked).way, 'owner', `${id} ${kind}`);
  }
  // ココナラの返信は、印が forbidden（利用規約の、自動の応答を禁じる条）。注意に同意していても、本人が送る。
  assert.deepEqual(way('coconala-requests', 'reply'), { way: 'owner', why: 'rule_forbidden' });
  assert.deepEqual(way('upwork-jobs', 'reply'), { way: 'owner', why: 'rule_forbidden' });
  assert.deepEqual(way('mercor-jobs', 'delivery'), { way: 'owner', why: 'rule_forbidden' });
  // 印が無い売り場は unknown。印が silent でも、表が unknown の売り場は、本人が送る。
  assert.deepEqual(way('crowdworks-jobs', 'reply'), { way: 'owner', why: 'rule_unknown' });
  assert.equal(afterVenueStamp(NOAH_VENUES['fiverr-jobs'], 'reply', TODAY), 'silent');
  assert.deepEqual(way('fiverr-jobs', 'reply'), { way: 'owner', why: 'venue_manual' });
  // 表が「本人が 1 件ずつ確かめて押す」売り場と、「本人の端末から」の売り場も、Noah は送らない。
  assert.deepEqual(way('upwork-jobs', 'delivery'), { way: 'owner', why: 'owner_confirm' });
  assert.deepEqual(way('coconala-requests', 'delivery', true), { way: 'owner', why: 'owner_device' });
  assert.deepEqual(way('coconala-requests', 'delivery', false), { way: 'owner', why: 'venue_manual' });
  // 見本の売り場: 表が api・allowed で、印も allowed で、口がある時だけ auto。どれか 1 つ欠けたら、本人が送る（厳しい方に従う）。
  const s = (stamp, desk = true, venue = SAMPLE_VENUE) => afterSendWay({ venue, stamp, acked: true, desk });
  assert.deepEqual(s('allowed'), { way: 'auto', why: null });
  assert.deepEqual(s('allowed', false), { way: 'owner', why: 'no_desk' });
  assert.deepEqual(s('silent'), { way: 'owner', why: 'rule_silent' });
  assert.deepEqual(s('accepted'), { way: 'owner', why: 'rule_silent' });
  assert.deepEqual(s('forbidden'), { way: 'owner', why: 'rule_forbidden' });
  assert.deepEqual(s('unknown'), { way: 'owner', why: 'rule_unknown' });
  assert.deepEqual(s('allowed', true, NOAH_VENUES['crowdworks-jobs']), { way: 'owner', why: 'venue_manual' });
  assert.deepEqual(s('allowed', true, { ...SAMPLE_VENUE, terms: { ...SAMPLE_VENUE.terms, state: 'unknown' } }), { way: 'owner', why: 'venue_manual' });
  assert.equal(noahAfterHandRule('earn.reply.send', 'coconala-requests'), 'allowed');
  assert.equal(noahAfterHandRule('earn.reply.send', 'mercor-jobs'), 'unknown');
});

void test('範囲の外: 値段の変更・納期の変更・個人の情報・本人が要る条件は、相手の文にあっても、返信の文にあっても、本人に聞く', () => {
  const ok = 'ありがとうございます。内容を確かめました。このまま進めます。';
  assert.equal(replyOutOfScope('確認しました。このまま進めてください。', ok), null);
  assert.equal(replyOutOfScope('Looks good, please continue.', 'Thank you. I will continue as agreed.'), null);
  for (const [client, mine, why] of [
    ['もう少しお安くなりませんか？', ok, 'ask_price'], ['予算を 3000 円にしてください', ok, 'ask_price'], ['Can you give me a discount?', ok, 'ask_price'], [ok, '追加料金として 2,000 円を頂きます。', 'ask_price'],
    ['納期を 2 日早めてもらえますか', ok, 'ask_due'], ['Could you extend the deadline?', ok, 'ask_due'], [ok, '少し遅れます。', 'ask_due'],
    ['電話番号を教えてください', ok, 'ask_personal'], ['LINE でやり取りしませんか', ok, 'ask_personal'], ['Please send your email address', ok, 'ask_personal'], [ok, '連絡は sample@example.com まで', 'ask_personal'],
    [ok, '詳しくは https://example.com を見てください', 'ask_personal'], ['直接取引にしませんか', ok, 'ask_personal'], ['ご本名とご住所をお願いします', ok, 'ask_personal'],
    ['一度、オンライン会議で打ち合わせに参加してください', ok, 'ask_person'],
  ]) assert.equal(replyOutOfScope(client, mine), why, `${client} / ${mine}`);
  // 「deadline」の中の line や、「online」は、連絡先の LINE に当てない。
  assert.equal(replyOutOfScope('The outline looks fine.', 'Thank you. I will follow the guideline.'), null);
});

void test('ココナラの返信を頼むと、文だけができて、送った数は 0。文は「本人が送る」一覧に出て、表には暗号だけが在る', async (t) => {
  // 口（送る部品）があっても、注意に同意していても、送らない。
  const desk = sampleDesk({ messages: { ...CLIENT } });
  const f = await afterFixture(t, { hands: HANDS, desk, acks: [{ destination: SOURCE, version: NOAH_MANDATE_ACK_VERSION }] });
  const { get } = tools(f);
  await f.round(reply(REPLY()));
  assert.deepEqual([desk.sends, desk.delivered.length, desk.messageReads], [0, 0, 0]);
  const [item] = f.items();
  assert.deepEqual([item.kind, item.source, item.order_key, item.item_key, item.way, item.why, item.state], ['reply', SOURCE, 'coconala_100', 'm1', 'owner', 'rule_forbidden', 'waiting_owner']);
  const call = f.callsOf('earn.reply.send')[0];
  // 送っていない物を「送った」と書かない: 本人が答えるまで、手の記録は claimed のまま。
  assert.deepEqual([call.decision, call.state, call.target_key], ['run', 'claimed', 'coconala_100:m:m1']);
  assert.equal(call.id, item.call_id);
  // 返信の文は、表・手の記録・ログに、そのままでは無い。
  assert.ok(!JSON.stringify([f.items(), f.rows('noah_hand_calls'), f.logs]).includes(TEXT));
  // 本人の画面の一覧。
  const view = await get();
  assert.deepEqual(view.items.map((i) => [i.kind, i.venue, i.url, i.order, i.item, i.why, i.group, i.text]), [['reply', 'ココナラの公開の募集', 'https://coconala.com/requests/100', 'coconala_100', 'm1', 'rule_forbidden', 'rule', TEXT]]);
  assert.deepEqual((await get(OTHER)).items, []);
  // 本人への知らせは 1 回。Agent には「まだ届いていない」と伝わる。
  assert.deepEqual(f.notices, [`hands:after:${String(call.id)}`]);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:after'"), 1);
  const [event] = (await results(f)).filter((e) => e.hand === 'earn.reply.send');
  assert.deepEqual([event.state, event.summary], ['claimed', AFTER_TEXT.ownerReply]);
  assert.match(event.summary, /まだ相手には届いていません/u);
});

void test('本人の「送った」「送らない」: 1 回だけ進む。文の暗号は消える。Agent に結果が届く。別の本人・同じ Noah でない操作は通らない', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, orders: ['coconala_100', 'coconala_101'] });
  const { get, post } = tools(f);
  await f.round(reply(REPLY('coconala_100', 'm1'), REPLY('coconala_101', 'm1')));
  const [a, b] = f.items('1 = 1 ORDER BY order_key');
  // 別の本人・利用者の印が違う・別の所からの操作・形の違う body。
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent' }, { owner: OTHER })).status, 404);
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent' }, { headers: { [OWNER_SCOPE_HEADER]: 'x' } })).status, 409);
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent' }, { headers: { Origin: 'https://evil.test' } })).status, 403);
  for (const bad of [{ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'unknown' }, { action: 'item.send', agentId: AGENT, callId: a.call_id, result: 'sent' }, { action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent', text: 'x' }, { action: 'item.report', agentId: 'x', callId: a.call_id, result: 'sent' }]) {
    assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(f.items().map((i) => i.state), ['waiting_owner', 'waiting_owner']);
  const sent = await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent' });
  assert.equal(sent.status, 200);
  assert.deepEqual(sent.body.items.map((i) => i.order), ['coconala_101']);
  // 2 回押しても、進むのは 1 回。
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'sent' })).status, 404);
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: a.call_id, result: 'declined' })).status, 404);
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: b.call_id, result: 'declined' })).status, 200);
  assert.deepEqual(f.items('1 = 1 ORDER BY order_key').map((i) => [i.state, i.payload_cipher, i.finished_at !== null]), [['sent', null, true], ['declined', null, true]]);
  assert.deepEqual((await get()).items, []);
  const done = (await results(f)).filter((e) => e.hand === 'earn.reply.send' && /本人が、/u.test(e.summary)).map((e) => [e.target, e.state]);
  assert.deepEqual(done.sort(), [['coconala_100:m:m1', 'sent'], ['coconala_101:m:m1', 'failed']]);
  // 終わった行は、もう変わらない。行は消せない。文の暗号は、差し替えられない。
  assert.throws(() => f.sql.prepare("UPDATE noah_hand_after_items SET state = 'waiting_owner', payload_cipher = 'x', finished_at = NULL").run(), /only moves forward/u);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_hand_after_items').run(), /append-only/u);
});

void test('同じ返信を 2 回頼んでも（同じ回でも、次の回でも）、1 件だけ。2 回目には、前の結果が返る', async (t) => {
  const f = await sample(t);
  await f.round(reply(REPLY(), REPLY()));
  await f.round(reply(REPLY('coconala_100', 'm1', '別の文でも、同じ相手の文への返信は 2 回出しません。')));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.items().length], [1, 1, 1]);
  assert.deepEqual(f.callsOf('earn.reply.send').map((c) => [c.decision, c.reason, c.state]), [['run', null, 'sent'], ['skip', 'already', 'skipped'], ['skip', 'already', 'skipped']]);
  const again = (await results(f)).filter((e) => e.hand === 'earn.reply.send' && e.reason === 'already');
  assert.ok(again.length >= 1 && again.every((e) => e.previous === 'sent'));
  // 別の相手の文には、出せる。
  f.desk.messages['coconala_100:m2'] = 'ありがとうございます。';
  await f.round(reply(REPLY('coconala_100', 'm2')));
  assert.equal(f.desk.delivered.length, 2);
});

void test('見本の売り場: 範囲の中の返信は、聞かずに 1 回送る。範囲の外は送らずに、本人が送る一覧へ。相手の文が読めない時も同じ', async (t) => {
  const f = await sample(t, { orders: ['coconala_100', 'coconala_101', 'coconala_102', 'coconala_103'] });
  await f.round(reply(REPLY()));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 1]);
  assert.deepEqual(f.desk.delivered[0], { ownerId: OWNER, kind: 'reply', order: 'coconala_100', item: 'm1', text: TEXT, key: f.callsOf('earn.reply.send')[0].id });
  assert.deepEqual(f.items().map((i) => [i.way, i.state, i.payload_cipher, i.why]), [['auto', 'sent', null, null]]);
  assert.equal(f.notices.length, 0);
  // 相手が値段の変更を求めた。Agent の返信が納期を変えようとした。相手の文が読めない。
  f.desk.messages['coconala_101:m1'] = '3000 円に値引きしてもらえませんか。';
  f.desk.messages['coconala_102:m1'] = '承知しました。';
  await f.round(reply(REPLY('coconala_101'), REPLY('coconala_102', 'm1', '納期を 1 週間延長させてください。'), REPLY('coconala_103')));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 1]);
  assert.deepEqual(f.items("order_key <> 'coconala_100' ORDER BY order_key").map((i) => [i.order_key, i.way, i.why, i.state]), [
    ['coconala_101', 'owner', 'ask_price', 'waiting_owner'], ['coconala_102', 'owner', 'ask_due', 'waiting_owner'], ['coconala_103', 'owner', 'message_unread', 'waiting_owner'],
  ]);
  assert.equal(f.notices.length, 3);
  assert.deepEqual((await tools(f).get()).items.map((i) => i.group), ['ask', 'ask', 'ask']);
});

void test('結果が分からない送信は、送り直さない。1 分の後に売り場の記録で確かめ、届いていれば sent にする', async (t) => {
  const f = await sample(t);
  const { sweep } = tools(f);
  f.desk.sendResult = 'lost'; // 相手には届いたが、返事が切れた。
  await f.round(reply(REPLY()));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 1]);
  // 手の記録は、確かめ終わるまで claimed のまま（手の記録が進むのは 1 回だけなので、届いていたと分かった時に sent へ進められるように）。
  assert.equal(f.callsOf('earn.reply.send')[0].state, 'claimed');
  assert.deepEqual(f.items().map((i) => [i.state, i.checks, i.check_after]), [['unknown', 0, f.time() + MIN]]);
  // 同じ返信をもう一度頼んでも、送らない（前の結果が返る）。
  await f.round(reply(REPLY()));
  assert.equal(f.desk.sends, 1);
  // 1 分たつ前は、確かめない。
  f.set(f.items()[0].check_after - 1);
  assert.equal(await sweep(), 0);
  assert.equal(f.desk.receipts, 0);
  f.advance(1);
  assert.equal(await sweep(), 1);
  assert.deepEqual([f.desk.receipts, f.desk.sends, f.desk.delivered.length], [1, 1, 1]);
  assert.deepEqual(f.items().map((i) => [i.state, i.payload_cipher]), [['sent', null]]);
  assert.equal(f.callsOf('earn.reply.send')[0].state, 'sent');
  assert.equal(await sweep(), 0);
  const seen = (await results(f)).find((e) => /届いていました/u.test(e.summary ?? ''));
  assert.deepEqual([seen.hand, seen.state, seen.target], ['earn.reply.send', 'sent', 'coconala_100:m:m1']);
});

void test('確かめて「届いていない」と分かった時: Noah は送り直さない。文は、本人が送る一覧へ回る', async (t) => {
  const f = await sample(t);
  const { sweep, get, post } = tools(f);
  f.desk.sendResult = 'throw'; // 届く前に切れた。
  await f.round(reply(REPLY()));
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.items()[0].state], [1, 0, 'unknown']);
  f.advance(MIN);
  assert.equal(await sweep(), 1);
  // 「無い」が 1 回だけでは、まだ信じない（遅れて届くと、本人も送った時に 2 回届く）。5 分の後の 2 回目も「無い」なら、本人へ回す。
  assert.deepEqual(f.items().map((i) => [i.state, i.checks]), [['unknown', 1]]);
  assert.deepEqual([(await get()).items.length, f.notices.length], [0, 0]);
  f.advance(5 * MIN);
  assert.equal(await sweep(), 1);
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 0]);
  assert.deepEqual(f.items().map((i) => [i.way, i.state, i.why]), [['auto', 'waiting_owner', 'not_delivered']]);
  assert.deepEqual((await get()).items.map((i) => [i.group, i.text]), [['failed', TEXT]]);
  assert.equal(f.notices.length, 1);
  // 本人が送った。段の違う出来事（届いていない → 本人が送った）は、両方 Agent に届く。
  assert.equal((await post({ action: 'item.report', agentId: AGENT, callId: f.items()[0].call_id, result: 'sent' })).status, 200);
  const texts = (await results(f)).filter((e) => e.hand === 'earn.reply.send').map((e) => e.summary).join('\n');
  assert.match(texts, /相手には届いていません。送り直していません/u);
  assert.match(texts, /本人が、自分で送ったと答えました/u);
});

void test('売り場が止まった時: 1 分・5 分・30 分の 3 回まで確かめる。3 回だめなら、その本人の、その売り場だけ休ませて、本人に知らせる。ほかの本人と、ほかの売り場は続く', async (t) => {
  const f = await sample(t);
  const { sweep, logs, rested, stopped } = tools(f);
  f.desk.sendResult = 'throw';
  f.desk.receiptResult = 'unknown';
  await f.round(reply(REPLY()));
  const at = f.time();
  const step = async (ms) => { f.set(at + ms); return sweep(); };
  assert.equal(await step(MIN - 1), 0);
  assert.equal(await step(MIN), 1);
  assert.deepEqual(f.items().map((i) => [i.state, i.checks, i.check_after]), [['unknown', 1, at + MIN + 5 * MIN]]);
  assert.equal(await step(6 * MIN - 1), 0);
  assert.equal(await step(6 * MIN), 1);
  assert.deepEqual(f.items().map((i) => [i.checks, i.check_after]), [[2, at + 6 * MIN + 30 * MIN]]);
  assert.equal(rested.length, 0);
  assert.equal(await step(36 * MIN), 1);
  assert.deepEqual(f.items().map((i) => [i.state, i.checks, i.check_after]), [['unknown', 3, null]]);
  assert.deepEqual([f.desk.receipts, f.desk.sends, f.desk.delivered.length], [3, 1, 0]);
  // その本人の、その売り場だけ休む（ブレーキは pair:<本人>:<売り場>）。1 人の 1 件では、売り場の全員は休ませない。記録には、段・売り場・結果だけ（本人の ID は出さない）。
  assert.deepEqual([rested, stopped], [[[OWNER, SOURCE]], []]);
  assert.deepEqual(f.rows('noah_hand_brakes', 'cleared_at IS NULL').map((b) => [b.scope, b.set_by]), [[`pair:${OWNER}:${SOURCE}`, 'auto']]);
  assert.deepEqual(logs, [{ stage: 'owner-rest', source: SOURCE, outcome: 'rested' }]);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:brake'"), 1);
  // その後は、もう確かめない。送り直しもしない。
  assert.equal(await step(5 * HOUR), 0);
  assert.deepEqual([f.desk.receipts, f.desk.sends], [3, 1]);
  // 休ませた売り場への次の手は、門で止まる。Agent は止まらない（失敗に数えるのは、その売り場だけ）。
  f.desk.messages['coconala_100:m2'] = '了解です。';
  await f.round(reply(REPLY('coconala_100', 'm2'), handLine('earn.sources.read', { source: 'crowdworks-jobs' })));
  assert.equal(f.callsOf('earn.reply.send').at(-1).reason, 'brake');
  assert.equal(f.rows('noah_standing_agents')[0].state, 'on');
  // 期限（72 時間）の後は、文の暗号を消す。結果が分からない、という記録は残る。
  f.set(at + NOAH_AFTER_LIMITS.ownerWaitMs);
  assert.equal(await sweep(), 1);
  assert.deepEqual(f.items().map((i) => [i.state, i.payload_cipher]), [['unknown', null]]);
});

void test('売り場が断った送信は failed。送り直さず、文は本人が送る一覧へ。送っている途中で落ちた行は、10 分の後に確かめる', async (t) => {
  const f = await sample(t, { orders: ['coconala_100', 'coconala_101'] });
  const { sweep } = tools(f);
  f.desk.sendResult = 'failed';
  await f.round(reply(REPLY()));
  assert.equal(f.callsOf('earn.reply.send')[0].state, 'failed');
  assert.deepEqual(f.items().map((i) => [i.state, i.why]), [['waiting_owner', 'send_failed']]);
  assert.deepEqual([f.desk.sends, f.desk.delivered.length, f.notices.length], [1, 0, 1]);
  // 送っている途中で落ちた（売り場には届いたが、行は sending のまま）。
  f.desk.messages['coconala_101:m1'] = '了解です。';
  f.desk.sendResult = 'sent';
  const finish = f.store.finish.bind(f.store);
  f.store.finish = async () => { throw new Error('crash'); };
  await f.round(reply(REPLY('coconala_101')));
  f.store.finish = finish;
  assert.deepEqual(f.items("order_key = 'coconala_101'").map((i) => i.state), ['sending']);
  assert.equal(f.callsOf('earn.reply.send').at(-1).state, 'claimed');
  f.advance(NOAH_AFTER_LIMITS.sendingStaleMs - 1);
  assert.equal(await sweep(), 0);
  f.advance(1);
  assert.equal(await sweep(), 1); // sending → unknown
  assert.equal(await sweep(), 1); // 売り場の記録で確かめる
  assert.deepEqual(f.items("order_key = 'coconala_101'").map((i) => i.state), ['sent']);
  assert.equal(f.callsOf('earn.reply.send').at(-1).state, 'sent');
  assert.equal(f.desk.sends, 2); // 1 件につき 1 回ずつ。送り直しは 0。
});

void test('本人が送らないまま 72 時間たった物は、送らずに閉じる。委任状を止めた後は、一覧に出ない', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, orders: ['coconala_100', 'coconala_101'] });
  const { sweep, get } = tools(f);
  await f.round(reply(REPLY('coconala_100'), REPLY('coconala_101')));
  assert.equal((await get()).items.length, 2);
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  assert.equal((await get()).items.length, 0);
  f.advance(NOAH_AFTER_LIMITS.ownerWaitMs - 1);
  assert.equal(await sweep(), 0);
  f.advance(1);
  assert.equal(await sweep(), 2);
  assert.deepEqual(f.items().map((i) => [i.state, i.payload_cipher]), [['expired', null], ['expired', null]]);
  assert.equal(await sweep(), 0);
});

void test('応募を送った記録が無い番号・表が無い時・数の上限: 何も送らず、例外も出さない', async (t) => {
  const f = await sample(t);
  await f.round(reply(REPLY('coconala_555')));
  assert.deepEqual([f.callsOf('earn.reply.send')[0].state, f.items().length, f.desk.sends, f.desk.messageReads], ['failed', 0, 0, 0]);
  // 数の上限（最後の守り）: 表の 1 つの文で見るので、同時に来ても上限を超えて入らない。
  const call = (n) => { f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES (?, ?, ?, ?, 0, 'earn.reply.send', ?, ?, ?, NULL, 'run', NULL, 'claimed', ?, NULL)`).run(`00000000-0000-4000-8000-0000000c000${n}`, OWNER, AGENT, `00000000-0000-4000-8000-0000000d000${n}`, SOURCE, `coconala_100:m:x${n}`, 'a'.repeat(64), f.time()); return `00000000-0000-4000-8000-0000000c000${n}`; };
  const add = (n) => f.store.add({ callId: call(n), kind: 'reply', source: SOURCE, order: 'coconala_100', item: `x${n}`, way: 'owner', why: 'rule_forbidden', payloadCipher: 'c', payloadSha256: 'b'.repeat(64), state: 'waiting_owner', now: f.time(), perDay: 2 });
  assert.deepEqual(await Promise.all([add(1), add(2), add(3)]), [true, true, false]);
  // 手の記録に無い番号・別の手の行では、足せない。
  assert.equal(await f.store.add({ callId: '00000000-0000-4000-8000-0000000c0099', kind: 'reply', source: SOURCE, order: 'coconala_100', item: 'y', way: 'owner', why: null, payloadCipher: 'c', payloadSha256: 'b'.repeat(64), state: 'waiting_owner', now: f.time(), perDay: 30 }), false);
  assert.equal(NOAH_AFTER_LIMITS.repliesPerDay, 30);
  // 表（0141）がまだ無い時。
  const g = await sample(t, { ddl: false });
  await g.round(reply(REPLY()));
  assert.deepEqual([g.callsOf('earn.reply.send')[0].state, g.desk.sends], ['failed', 0]);
  assert.equal(await tools(g).sweep(), 0);
  assert.deepEqual((await tools(g).get()).items, []);
});
