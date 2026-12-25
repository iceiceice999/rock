// 受注の後の手のブレーキ（見直し 1・3 番）。1 人の失敗で、ほかの本人の手を止めない。外へ出していない失敗で、本人の売り場を止めない。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterFixture, sampleDesk, replyArgs, handLine, reply, proposal, SAMPLE_VENUE, SOURCE, OWNER, OTHER, AGENT, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { NOAH_AFTER_LIMITS } from '../lib/noah-hands-after.ts';
import { createNoahHandsAfterApi, noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { NOAH_HANDS_LIMITS } from '../lib/noah-hands.ts';
import { createNoahHandDispatchStore } from '../lib/noah-hands-dispatch.ts';

const HANDS = ['earn.sources.read', 'earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit'];
const THIRD = 'sites-user:third', FOURTH = 'sites-user:fourth';
const REPLY = (order, message = 'm1', text) => handLine('earn.reply.send', replyArgs(order, message, text));
const READ = handLine('earn.sources.read', { source: SOURCE });
const brakesOf = (f) => f.rows('noah_hand_brakes', 'cleared_at IS NULL ORDER BY scope').map((b) => b.scope);
function sweepOf(f, logs = []) {
  const brake = (scope, now) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'after-unknown', setBy: 'auto', now });
  return () => noahAfterSweep({
    now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice, store: f.store, desk: f.common.desk, log: (line) => logs.push(line),
    rest: (owner, source, now) => brake(`pair:${owner}:${source}`, now), restVenue: (source, now) => brake(`destination:${source}`, now),
    rested: (owner, agentId, key) => f.engine.handNotice(owner, agentId, 'hands:brake', key),
  });
}
const listOf = async (f, owner) => (await (await createNoahHandsAfterApi({ open: true, authenticate: async () => owner, store: f.store, cipher: f.cipher, now: f.time })(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`))).json()).items;
/** もう 1 人の本人が、同じ売り場で使い始める（続けて任せる・委任状・応募 1 件）。 */
async function join(f, owner, order) {
  f.agents.set(`${owner}:${AGENT}`, f.agents.get(`${OTHER}:${AGENT}`));
  await f.entrust({ owner });
  await f.agree({ owner, hands: HANDS, destinations: ['coconala-requests', 'crowdworks-jobs'] });
  await f.read([order], { owner });
  await f.round(reply(handLine('earn.proposal.send', proposal(order))), { owner });
}
/** 見本の売り場。broken に入れた本人の送信と確かめだけが、分からないと答える。 */
function deskWith(broken) {
  const desk = sampleDesk({ messages: Object.fromEntries([100, 200, 300, 400].flatMap((n) => [[`coconala_${n}:m1`, '承知しました。'], [`coconala_${n}:m2`, '了解です。']])) });
  const receipt = desk.receipt.bind(desk);
  desk.sendResult = (input) => (broken.has(input.ownerId) ? 'throw' : 'sent');
  desk.receipt = async (input) => (broken.has(input.ownerId) ? 'unknown' : receipt(input));
  return desk;
}
const sample = (t, broken, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', desk: deskWith(broken), ...over });
async function threeChecks(f, sweep, at = f.time()) { for (const m of [1, 6, 36]) { f.set(at + m * MIN); await sweep(); } }

void test('1 人の返信 1 件が 3 回分からなくても、止まるのはその本人だけ。ほかの本人の、読む・応募・返信・本人が送る一覧は、そのまま続く', async (t) => {
  const f = await sample(t, new Set([OWNER]));
  await join(f, OTHER, 'coconala_200');
  // 別の本人の「本人が送る一覧」に 1 件（相手の文が読めないので、本人に回った物）。
  await f.round(reply(REPLY('coconala_200', 'q1')), { owner: OTHER });
  await f.round(reply(REPLY('coconala_100')));
  const logs = [];
  await threeChecks(f, sweepOf(f, logs));
  assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`]);
  assert.ok(!JSON.stringify(logs).includes(OWNER));
  // 止まった本人には、知らせが 1 回。別の本人には 0。
  assert.deepEqual([OWNER, OTHER].map((owner) => f.count('noah_standing_messages', "code = 'hands:brake' AND owner_id = ?", owner)), [1, 0]);
  await f.read(['coconala_201'], { owner: OTHER });
  await f.round(reply(READ, handLine('earn.proposal.send', proposal('coconala_201')), REPLY('coconala_200')), { owner: OTHER });
  assert.deepEqual(f.rows('noah_hand_calls', 'owner_id = ? ORDER BY created_at DESC, seq LIMIT 3', OTHER).map((c) => [c.hand, c.decision, c.state]), [['earn.sources.read', 'run', 'sent'], ['earn.proposal.send', 'run', 'sent'], ['earn.reply.send', 'run', 'sent']]);
  assert.deepEqual((await listOf(f, OTHER)).map((i) => i.item), ['q1']);
  // 止まった本人の手は、門で止まる。
  await f.round(reply(REPLY('coconala_100', 'm2')));
  assert.equal(f.callsOf('earn.reply.send').findLast((c) => c.owner_id === OWNER).reason, 'brake');
});

void test('売り場の全員を休ませるのは、60 分の内に、違う本人 3 人以上で分からず、届いた物が 0 の時だけ。2 人まで・1 件でも届いた時は、休ませない', async (t) => {
  assert.deepEqual([NOAH_AFTER_LIMITS.venueDownWindowMs, NOAH_AFTER_LIMITS.venueDownOwners, NOAH_HANDS_LIMITS.venueRestMs], [HOUR, 3, HOUR]);
  const start = async (broken, owners) => {
    const f = await sample(t, broken), logs = [];
    for (const [owner, order] of owners) await join(f, owner, order);
    await f.round(reply(REPLY('coconala_100')));
    for (const [owner, order] of owners) await f.round(reply(REPLY(order)), { owner });
    return { f, logs };
  };
  // 2 人: 休ませるのは、その 2 人だけ。
  const two = await start(new Set([OWNER, OTHER]), [[OTHER, 'coconala_200']]);
  await threeChecks(two.f, sweepOf(two.f, two.logs));
  assert.deepEqual(brakesOf(two.f), [`pair:${OTHER}:${SOURCE}`, `pair:${OWNER}:${SOURCE}`].sort());
  // 3 人とも分からないが、4 人目の返信は、その間に届いている。
  const alive = await start(new Set([OWNER, OTHER, THIRD]), [[OTHER, 'coconala_200'], [THIRD, 'coconala_300'], [FOURTH, 'coconala_400']]);
  await threeChecks(alive.f, sweepOf(alive.f, alive.logs));
  assert.equal(brakesOf(alive.f).filter((s) => s.startsWith('destination:')).length, 0);
  assert.equal(brakesOf(alive.f).length, 3);
  // 3 人とも分からず、届いた物が 0: 全員を休ませる。運営の記録に、範囲・理由・外れる時刻の 1 行。
  const down = await start(new Set([OWNER, OTHER, THIRD]), [[OTHER, 'coconala_200'], [THIRD, 'coconala_300']]);
  await threeChecks(down.f, sweepOf(down.f, down.logs));
  assert.ok(brakesOf(down.f).includes(`destination:${SOURCE}`));
  assert.deepEqual(down.logs.filter((l) => l.stage === 'venue-rest'), [{ stage: 'venue-rest', source: SOURCE, scope: `destination:${SOURCE}`, reason: 'after-unknown', outcome: 'rested', until: down.f.time() + HOUR }]);
  assert.deepEqual(down.f.rows('noah_hand_brakes', "scope LIKE 'destination:%'").map((b) => [b.reason, b.set_by]), [['after-unknown', 'auto']]);
  // 60 分より前に分からなかった本人は、数えない。
  down.f.advance(HOUR);
  assert.equal(await down.f.store.venueDown(SOURCE, down.f.time()), false);
});

void test('自動で掛けた全員のブレーキは、60 分で外れる（門・手の記録・本人の一覧・応募の箱の、どこで見ても同じ）。運営が掛けた物は、外すまで続く', async (t) => {
  const f = await afterFixture(t, { hands: HANDS });
  f.sql.exec(readFileSync(new URL('../drizzle/0095_noah_hand_dispatches.sql', import.meta.url), 'utf8'));
  const box = createNoahHandDispatchStore({ db: f.db });
  await f.round(reply(REPLY('coconala_100')));
  const scope = `destination:${SOURCE}`, set = (setBy) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'after-unknown', setBy, now: f.time() });
  // 応募の箱に、本人が送る応募を 1 件。
  const call = f.uuid(), mandate = await f.handsStore.mandate(OWNER, AGENT);
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES (?, ?, ?, ?, 0, 'earn.proposal.send', ?, 'coconala_900', ?, ?, 'run', NULL, 'claimed', ?, NULL)`).run(call, OWNER, AGENT, f.uuid(), SOURCE, 'a'.repeat(64), mandate.id, f.time());
  assert.equal(await box.add({ callId: call, deviceId: null, payloadCipher: 'c', payloadSha256: 'b'.repeat(64), now: f.time() }), true);
  const seen = async () => [(await f.handsStore.brakes(f.time())).length, (await listOf(f, OWNER)).length, (await box.ownerWaiting(OWNER, AGENT, f.time())).length];
  assert.deepEqual(await seen(), [0, 1, 1]);
  assert.equal(await set('auto'), true);
  assert.equal(await set('auto'), false);
  f.advance(HOUR - 1);
  assert.deepEqual(await seen(), [1, 0, 0]);
  await f.round(reply(READ));
  assert.equal(f.callsOf('earn.sources.read').at(-1).reason, 'brake');
  f.advance(1);
  assert.deepEqual(await seen(), [0, 1, 1]);
  await f.round(reply(READ));
  assert.equal(f.callsOf('earn.sources.read').at(-1).state, 'sent');
  // 外れた後に、もう一度掛けられる。前の行には、外した時刻が入る。
  assert.equal(await set('auto'), true);
  assert.deepEqual([f.count('noah_hand_brakes'), f.count('noah_hand_brakes', 'cleared_at IS NULL')], [2, 1]);
  // 運営が掛けると、時間で外れる行を置き換える。60 分を過ぎても外れない。本人だけのブレーキ（pair）も、時間では外れない。
  assert.equal(await set('operator'), true);
  await f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${OWNER}:${SOURCE}`, reason: 'harm-streak', setBy: 'auto', now: f.time() });
  f.advance(3 * HOUR);
  assert.deepEqual((await f.handsStore.brakes(f.time())).map((b) => [b.scope, b.setBy]), [[scope, 'operator'], [`pair:${OWNER}:${SOURCE}`, 'auto']]);
  assert.equal(await set('auto'), false);
});
