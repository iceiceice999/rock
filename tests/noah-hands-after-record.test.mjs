// 返信と納品の、手の記録（見直し 2 番）。送っていない物を「送った」と書かない。結果が決まった時に、手の記録と 1 件が、同じまとまりで進む。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, deliveryArgs, handLine, reply, SAMPLE_VENUE, SOURCE, OWNER, OTHER, AGENT, MIN } from './fixtures/noah/hands-after.mjs';
import { NOAH_AFTER_LIMITS } from '../lib/noah-hands-after.ts';
import { noahAfterOwnerSettled, noahAfterSweep } from '../lib/noah-hands-after-api.ts';

const HANDS = ['earn.sources.read', 'earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit'];
const REPLY = (order, message = 'm1') => handLine('earn.reply.send', replyArgs(order, message));
const DELIVER = (order, version = 1) => handLine('earn.delivery.submit', deliveryArgs(order, version));
const tellOf = (f) => ({ now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice });
const sweepOf = (f) => () => noahAfterSweep({ ...tellOf(f), store: f.store, desk: f.common.desk });
const recordOf = async (f, hand) => (await f.handsStore.recent(OWNER, 30, AGENT)).filter((c) => c.hand === hand).map((c) => [c.targetKey, c.state, c.reason, c.after ?? null]).sort();
const events = async (f) => { await f.round(reply('say: no')); return f.context().wokenBy.filter((w) => w.source === 'hand_result').map((w) => JSON.parse(w.text)); };

void test('本人が送る物は、本人が答えるまで claimed。次の回が来ても unknown に変わらない。送った → sent、送らない → failed（owner_declined）、期限 → failed（expired_unsent）', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, orders: ['coconala_100', 'coconala_101', 'coconala_102'] });
  await f.round(reply(REPLY('coconala_100'), REPLY('coconala_101'), DELIVER('coconala_102')));
  // 次の回・その次の回（claimed のまま残った行を unknown にする所を通る）。
  await f.round(reply('say: no'));
  await f.round(reply('say: no'));
  assert.deepEqual(await recordOf(f, 'earn.reply.send'), [['coconala_100:m:m1', 'claimed', null, 'waiting_owner'], ['coconala_101:m:m1', 'claimed', null, 'waiting_owner']]);
  const [a, b] = f.items("kind = 'reply' ORDER BY order_key");
  // 別の本人の答えでは、手の記録も 1 件も進まない。
  assert.equal(await f.store.ownerReport(OTHER, AGENT, a.call_id, 'sent', f.time()), null);
  assert.equal(f.count('noah_hand_calls', "state = 'claimed'"), 3);
  await noahAfterOwnerSettled(tellOf(f), await f.store.ownerReport(OWNER, AGENT, a.call_id, 'sent', f.time()), 'sent');
  await noahAfterOwnerSettled(tellOf(f), await f.store.ownerReport(OWNER, AGENT, b.call_id, 'declined', f.time()), 'declined');
  assert.deepEqual(await recordOf(f, 'earn.reply.send'), [['coconala_100:m:m1', 'sent', null, 'sent'], ['coconala_101:m:m1', 'failed', 'owner_declined', 'declined']]);
  // 2 回目の答えでは、何も変わらない。
  assert.equal(await f.store.ownerReport(OWNER, AGENT, b.call_id, 'sent', f.time()), null);
  // Agent にも、同じ理由が届く。
  const reasons = async () => (await events(f)).filter((e) => e.reason).map((e) => [e.target, e.state, e.reason, e.summary]);
  const told = await reasons();
  f.advance(NOAH_AFTER_LIMITS.ownerWaitMs);
  assert.equal(await sweepOf(f)(), 1);
  assert.deepEqual(await recordOf(f, 'earn.delivery.submit'), [['coconala_102:v:1', 'failed', 'expired_unsent', 'expired']]);
  // 期限が来た物を「届いていない」と言い切らない。
  told.push(...await reasons());
  assert.deepEqual(told.map((e) => e.slice(0, 3)), [['coconala_101:m:m1', 'failed', 'owner_declined'], ['coconala_102:v:1', 'failed', 'expired_unsent']]);
  assert.ok(told.every((e) => !/届いていません/u.test(e[3])));
});

void test('本人が送らなかった物は、害の合図に数えない。3 件続けて「送らない」でも・期限が来ても、売り場は止まらない', async (t) => {
  const f = await afterFixture(t, { hands: HANDS });
  await f.round(reply(REPLY('coconala_100', 'a'), REPLY('coconala_100', 'b'), REPLY('coconala_100', 'c')));
  for (const item of f.items()) await f.store.ownerReport(OWNER, AGENT, item.call_id, 'declined', f.time());
  await f.round(reply(REPLY('coconala_100', 'd')));
  f.advance(NOAH_AFTER_LIMITS.ownerWaitMs);
  await sweepOf(f)();
  assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 5), ['sent']); // 土台の応募 1 件だけ
  await f.round(reply(handLine('earn.sources.read', { source: SOURCE })));
  assert.deepEqual([f.count('noah_hand_brakes'), f.callsOf('earn.sources.read').at(-1).state], [0, 'sent']);
});

void test('自動で送って結果が分からない物: 確かめている間は claimed（次の回でも unknown に変わらない）。届いていれば sent、3 回だめなら unknown。1 件と手の記録は、いつも同じ結果', async (t) => {
  const start = async () => {
    const f = await afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。' } }) });
    f.desk.sendResult = 'lost';
    await f.round(reply(REPLY('coconala_100')));
    await f.round(reply('say: no'));
    assert.deepEqual(await recordOf(f, 'earn.reply.send'), [['coconala_100:m:m1', 'claimed', null, 'unknown']]);
    return f;
  };
  const a = await start();
  a.advance(MIN);
  await sweepOf(a)();
  assert.deepEqual(await recordOf(a, 'earn.reply.send'), [['coconala_100:m:m1', 'sent', null, 'sent']]);
  const b = await start();
  b.desk.receiptResult = 'unknown';
  const at = b.time();
  for (const m of [1, 6, 36]) { b.set(at + m * MIN); await sweepOf(b)(); }
  assert.deepEqual(await recordOf(b, 'earn.reply.send'), [['coconala_100:m:m1', 'unknown', null, 'unknown']]);
  assert.deepEqual([b.desk.sends, b.desk.delivered.length], [1, 1]);
});

void test('送っている途中のまま残った行（本当に落ちた時）: 次の回でも unknown に変わらず、見回りが確かめて sent に進める', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。' } }) });
  // 売り場へ渡した後、記録を書く前に落ちた形。
  const finish = f.store.finish.bind(f.store);
  f.store.finish = async () => { throw new Error('crash'); };
  await f.round(reply(REPLY('coconala_100')));
  f.store.finish = finish;
  await f.round(reply('say: no'));
  assert.deepEqual(await recordOf(f, 'earn.reply.send'), [['coconala_100:m:m1', 'claimed', null, 'sending']]);
  f.advance(NOAH_AFTER_LIMITS.sendingStaleMs);
  await sweepOf(f)();
  await sweepOf(f)();
  assert.deepEqual(await recordOf(f, 'earn.reply.send'), [['coconala_100:m:m1', 'sent', null, 'sent']]);
  assert.deepEqual([f.desk.sends, f.desk.delivered.length], [1, 1]);
});

void test('表 0104 がまだ無い時: 手の記録の一覧・続きの数え方・残った行の片付けは、前と同じに動く', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, ddl: false });
  await f.round(reply(handLine('earn.sources.read', { source: SOURCE })));
  assert.deepEqual((await f.handsStore.recent(OWNER, 30, AGENT)).map((c) => [c.hand, c.state, 'after' in c]), [['earn.sources.read', 'sent', false], ['earn.proposal.send', 'sent', false]]);
  assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 3), ['sent', 'sent']);
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES ('00000000-0000-4000-8000-0000000c0001', ?, ?, '00000000-0000-4000-8000-0000000d0001', 0, 'earn.reply.send', ?, 'coconala_100:m:z', ?, NULL, 'run', NULL, 'claimed', ?, NULL)`).run(OWNER, AGENT, SOURCE, 'a'.repeat(64), f.time());
  assert.equal(await f.handsStore.staleToUnknown(OWNER, 'x', f.time()), 1);
});
