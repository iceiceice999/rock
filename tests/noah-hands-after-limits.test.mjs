// 24 時間の数（見直し 11 番）と、合格の条件の語の数（見直し 12 番）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, replyArgs, deliveryArgs, handLine, reply, proposal, SAMPLE_VENUE, SOURCE, OWNER, AGENT, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { NOAH_AFTER_LIMITS } from '../lib/noah-hands-after.ts';
import { NOAH_AFTER_DAY_LIMITS, handDayLimit, handWindows } from '../lib/noah-hands.ts';

const HANDS = ['earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit'];
const REPLY = (n) => handLine('earn.reply.send', replyArgs('coconala_100', `m${n}`));
const DELIVER = (n) => handLine('earn.delivery.submit', deliveryArgs('coconala_100', n));
async function many(f, count, line) { for (let i = 0; i < count; i += 3) await f.round(reply(...[0, 1, 2].filter((k) => i + k < count).map((k) => line(i + k + 1)))); }

void test('応募の数は、応募だけで数える。返信 9 件と納品 3 件の後でも、応募は委任状の数まで出せる', async (t) => {
  const f = await afterFixture(t, { hands: HANDS });
  await f.agree({ hands: HANDS, destinations: [SOURCE], sendsPerDay: 2 });
  await many(f, 9, REPLY);
  await many(f, 3, DELIVER);
  await f.read(['coconala_200', 'coconala_201']);
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_200')), handLine('earn.proposal.send', proposal('coconala_201'))));
  // 土台の応募 1 件と合わせて 2 件まで。3 件目は上限。
  assert.deepEqual(f.callsOf('earn.proposal.send').map((c) => c.state === 'skipped' ? c.reason : c.state), ['sent', 'sent', 'cap']);
  assert.deepEqual([f.callsOf('earn.reply.send').length, f.callsOf('earn.delivery.submit').length], [9, 3]);
  const counts = (hand) => f.handsStore.counts(OWNER, AGENT, handWindows(f.time()), hand).then((c) => c.sendsToday);
  assert.deepEqual([await counts(), await counts('earn.reply.send'), await counts('earn.delivery.submit')], [2, 9, 3]);
});

void test('返信は 24 時間に 30 件・納品は 10 件まで（委任状の応募の数とは別）。24 時間たてば、また出せる', async (t) => {
  assert.deepEqual([NOAH_AFTER_DAY_LIMITS['earn.reply.send'], NOAH_AFTER_DAY_LIMITS['earn.delivery.submit'], NOAH_AFTER_LIMITS.repliesPerDay, NOAH_AFTER_LIMITS.deliveriesPerDay], [30, 10, 30, 10]);
  assert.deepEqual(['earn.reply.send', 'earn.delivery.submit', 'earn.proposal.send'].map((hand) => handDayLimit(hand, 7)), [30, 10, 7]);
  const f = await afterFixture(t, { hands: HANDS });
  await f.agree({ hands: HANDS, destinations: [SOURCE], sendsPerDay: 0 });
  await many(f, 11, DELIVER);
  assert.deepEqual([f.items("kind = 'delivery'").length, f.callsOf('earn.delivery.submit').find((c) => c.target_key === 'coconala_100:v:11').reason], [10, 'cap']);
  await f.round(reply(REPLY(1)));
  assert.equal(f.items("kind = 'reply'").length, 1);
  f.advance(24 * HOUR + MIN);
  await f.round(reply(DELIVER(12)));
  assert.equal(f.items("kind = 'delivery'").length, 11);
});

void test('手の記録に足す 1 つの文でも、手ごとの上限を見る（同時に来ても、超えて入らない）', async (t) => {
  const f = await afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk() });
  const mandate = await f.handsStore.mandate(OWNER, AGENT), run = f.uuid(), now = f.time();
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(run, now, OWNER, AGENT);
  for (let i = 0; i < 9; i += 1) f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES (?, ?, ?, ?, 0, 'earn.delivery.submit', ?, ?, ?, ?, 'run', NULL, 'failed', ?, ?)`).run(f.uuid(), OWNER, AGENT, f.uuid(), SOURCE, `coconala_100:v:${i + 1}`, 'a'.repeat(64), mandate.id, now, now);
  const claim = (seq, hand, target) => f.handsStore.claim({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, runId: run, seq, hand, destination: SOURCE, targetKey: target, argsDigest: 'a'.repeat(64), mandateId: mandate.id, decision: 'run', reason: null, state: 'claimed', createdAt: now },
    { mandateId: mandate.id, now, brakeScopes: ['all'], sendsPerDay: 1, signupsPerMonth: 1, ...handWindows(now) });
  assert.deepEqual(await Promise.all([claim(0, 'earn.delivery.submit', 'coconala_100:v:10'), claim(1, 'earn.delivery.submit', 'coconala_100:v:11'), claim(2, 'earn.reply.send', 'coconala_100:m:a')]), [true, false, true]);
});
