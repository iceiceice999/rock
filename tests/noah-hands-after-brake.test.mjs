// 受注の後の手のブレーキ（見直し 1・3 番）。1 人の失敗で、ほかの本人の手を止めない。外へ出していない失敗で、本人の売り場を止めない。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterFixture, sampleDesk, payArgs, replyArgs, deliveryArgs, handLine, reply, proposal, SAMPLE_VENUE, SOURCE, OWNER, OTHER, AGENT, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { NOAH_AFTER_LIMITS } from '../lib/noah-hands-after.ts';
import { createNoahHandsAfterApi, noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { noahAfterExecutors, noahAfterAcceptanceReadable } from '../lib/noah-hands-after-server.ts';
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
  // 別の本人は、同じ受注に、本人待ちの返信（q1）を持っている。次の返信（m1）は、自動で送らずに、本人の一覧に入る（R-noah-job-fetch-14。値段の話などが本人待ちの間に、相手へ自動で答えない）。
  assert.deepEqual(f.rows('noah_hand_calls', 'owner_id = ? ORDER BY created_at DESC, seq LIMIT 3', OTHER).map((c) => [c.hand, c.decision, c.state]), [['earn.sources.read', 'run', 'sent'], ['earn.proposal.send', 'run', 'sent'], ['earn.reply.send', 'run', 'claimed']]);
  assert.deepEqual((await listOf(f, OTHER)).map((i) => i.item), ['q1', 'm1']);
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

// ---------------- 外へ出していない失敗（見直し 3 番） ----------------
const DELIVER = (order, version) => handLine('earn.delivery.submit', deliveryArgs(order, version));

void test('外へ出していない失敗（検収で落ちた・条件を読めない・応募の記録が無い番号・表が無い）が続いても、本人の売り場は止まらない', async (t) => {
  for (const verdict of ['fail', 'unknown']) {
    const f = await afterFixture(t, { hands: HANDS, jev: async () => verdict });
    await f.round(reply(DELIVER('coconala_100', 1), DELIVER('coconala_100', 2), DELIVER('coconala_100', 3)));
    await f.round(reply(DELIVER('coconala_100', 4), READ));
    assert.deepEqual([f.count('noah_hand_brakes'), f.callsOf('earn.delivery.submit').length, f.callsOf('earn.sources.read').at(-1).state], [0, 4, 'sent'], verdict);
    assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 5), ['sent', 'sent'], verdict);
  }
  for (const over of [{ ddl: false }, { orders: [] }]) {
    const f = await afterFixture(t, { hands: HANDS, ...over });
    await f.round(reply(REPLY('coconala_100', 'a'), REPLY('coconala_100', 'b'), REPLY('coconala_100', 'c')));
    assert.deepEqual(f.callsOf('earn.reply.send').map((c) => c.state), ['failed', 'failed', 'failed']);
    assert.equal(f.count('noah_hand_brakes'), 0);
  }
});

void test('外へ出した失敗と結果不明は、今までどおり 3 回続いたら止める。間に外へ出していない失敗や、本人が送らなかった物が入っても、続きは切れない', async (t) => {
  // 売り場が受け付けない。間に、検収で落ちた納品と、記録の無い番号の返信。
  const orders = ['coconala_100', 'coconala_200', 'coconala_300'];
  const f = await sample(t, new Set(), { orders, jev: async () => 'fail' });
  f.desk.sendResult = 'failed';
  f.advance(MIN); // 応募の「送った」と、時刻を分ける
  await f.round(reply(REPLY('coconala_100'), DELIVER('coconala_100', 1), REPLY('coconala_200')));
  assert.equal(f.count('noah_hand_brakes'), 0);
  await f.round(reply(REPLY('coconala_777'), DELIVER('coconala_100', 2), REPLY('coconala_300')));
  assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`]);
  // 送って結果が分からない物も、確かめ終わる前から数える（1 回の実行の中で 3 件続いたら止める）。
  const g = await sample(t, new Set([OWNER]), { orders });
  g.advance(MIN);
  await g.round(reply(REPLY('coconala_100'), REPLY('coconala_200')));
  assert.equal(g.count('noah_hand_brakes'), 0);
  await g.round(reply(REPLY('coconala_300')));
  assert.deepEqual(brakesOf(g), [`pair:${OWNER}:${SOURCE}`]);
  assert.deepEqual(g.callsOf('earn.reply.send').map((c) => c.state), ['claimed', 'claimed', 'claimed']);
});

void test('合格の条件を機械で読めない時: 本人に 1 回だけ知らせる（同じ委任状につき 1 回。夜は避ける）。Jev が答えない時は、知らせない', async (t) => {
  const f = await afterFixture(t, { hands: HANDS });
  const told = [];
  const plan = { acceptance: '依頼の条件を満たした表を納める' };
  const executors = noahAfterExecutors({ db: f.db, cipher: f.cipher, key: 'cd'.repeat(32), hands: f.handsStore, agents: { get: async () => ({ plan }) }, notice: async (...args) => { told.push(args); } });
  f.box.delivery = executors['earn.delivery.submit'];
  await f.round(reply(DELIVER('coconala_100', 1), DELIVER('coconala_100', 2)));
  const mandate = await f.handsStore.mandate(OWNER, AGENT);
  assert.equal(new Set(told.map((args) => JSON.stringify(args))).size, 1);
  assert.deepEqual(told[0], [OWNER, AGENT, 'hands:acceptance', `hands:acceptance:${mandate.id}`, false]);
  assert.deepEqual([f.items().length, f.count('noah_hand_brakes')], [0, 0]);
  // 知らせの箱では、同じ鍵は 1 つ。
  const g = await afterFixture(t, { hands: HANDS, jev: async () => 'unknown' });
  await g.round(reply(DELIVER('coconala_100', 1), DELIVER('coconala_100', 2), DELIVER('coconala_100', 3)));
  assert.deepEqual([g.unreadables.length, g.count('noah_standing_messages', "code = 'hands:acceptance'")], [3, 1]);
  // 検収で落ちた時・Jev が例外を出した時は、条件のせいではない。
  for (const jev of [async () => 'fail', async () => { throw new Error('down'); }]) {
    const h = await afterFixture(t, { hands: HANDS, jev });
    await h.round(reply(DELIVER('coconala_100', 1)));
    assert.equal(h.unreadables.length, 0);
  }
  // 委任状に同意する前に、読めるかを見る。
  assert.equal(noahAfterAcceptanceReadable(plan), false);
  assert.equal(noahAfterAcceptanceReadable({ acceptance: '「変更の一覧」と「整えた表」を含む' }), true);
  for (const none of [undefined, {}, { acceptance: '' }, { acceptance: 5 }]) assert.equal(noahAfterAcceptanceReadable(none), false);
});

// ---------------- 続いた失敗は、応募だけで数える（合わせる時の決め 3 番） ----------------
const PAYBACK = handLine('earn.payment.readback', payArgs());
const ALL = [...HANDS.filter((hand) => hand !== 'earn.delivery.submit'), 'earn.payment.readback'];
async function propose(f, order, state) {
  f.advance(MIN);
  await f.read([order]);
  f.box.proposal = state;
  await f.round(reply(handLine('earn.proposal.send', proposal(order))));
  f.box.proposal = 'sent';
  assert.equal(f.callsOf('earn.proposal.send').at(-1).state, state);
}
async function turn(f, ...lines) { f.advance(MIN); await f.round(reply(...lines)); }

void test('応募の失敗の間に、入金の読み戻し・読む手・返信の結果が何回入っても、応募の続いた失敗は 3 回で止まる', async (t) => {
  for (const between of [[PAYBACK], [PAYBACK, PAYBACK, PAYBACK, PAYBACK], [READ], [REPLY('coconala_100')], [PAYBACK, READ]]) {
    const f = await sample(t, new Set(), { hands: ALL });
    // 払い出しの記録がまだ無いので、入金の読み戻しは sent（理由の印だけ）で返る。
    await propose(f, 'coconala_501', 'failed');
    await turn(f, ...between);
    await propose(f, 'coconala_502', 'unknown');
    assert.deepEqual(brakesOf(f), []);
    await turn(f, ...between.filter((line) => line !== REPLY('coconala_100')));
    assert.ok(f.rows('noah_hand_calls', "hand <> 'earn.proposal.send'").every((c) => c.decision === 'skip' || c.state === 'sent'));
    await propose(f, 'coconala_503', 'failed');
    assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`]);
    assert.deepEqual(f.rows('noah_hand_brakes').map((b) => b.reason), ['harm-streak']);
  }
});

void test('続きを切るのは、応募の成功だけ。ほかの手の失敗は、応募の失敗に足さない（読めない入金の記録 1 回で、応募を止めない）', async (t) => {
  const f = await sample(t, new Set(), { hands: ALL });
  await propose(f, 'coconala_501', 'failed');
  await propose(f, 'coconala_502', 'failed');
  await propose(f, 'coconala_503', 'sent');
  await propose(f, 'coconala_504', 'failed');
  await propose(f, 'coconala_505', 'failed');
  // 売り場が、形の合わない入金の記録を返した（failed）。
  f.desk.payouts.coconala_100 = { broken: true };
  await turn(f, PAYBACK);
  assert.equal(f.callsOf('earn.payment.readback').at(-1).state, 'failed');
  assert.deepEqual(brakesOf(f), []);
  assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 3, ['earn.proposal.send']), ['failed', 'failed', 'sent']);
  await propose(f, 'coconala_506', 'failed');
  assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`]);
  // 入金の失敗が続いても、間に応募が届いていれば、売り場は止めない（前と同じ）。
  const g = await sample(t, new Set(), { hands: ALL });
  g.desk.payouts.coconala_100 = { broken: true };
  await turn(g, PAYBACK);
  await turn(g, PAYBACK);
  await propose(g, 'coconala_501', 'sent');
  await turn(g, PAYBACK);
  assert.deepEqual(brakesOf(g), []);
  // 表 0104 がまだ無い時も、応募だけで数える。
  const h = await afterFixture(t, { hands: ALL, ddl: false });
  await propose(h, 'coconala_501', 'failed');
  await turn(h, READ, PAYBACK);
  await propose(h, 'coconala_502', 'failed');
  await turn(h, READ, PAYBACK);
  await propose(h, 'coconala_503', 'failed');
  assert.deepEqual(brakesOf(h), [`pair:${OWNER}:${SOURCE}`]);
});

// ---------------- 返信と納品の続いた失敗（2 回目の見直し 2 番） ----------------
void test('返信と納品の失敗・結果不明の間に、読む手・入金の読み戻し・応募の成功が何回入っても、3 回で止まる。切るのは、返信か納品が届いた時だけ', async (t) => {
  const orders = ['coconala_100', 'coconala_200', 'coconala_300', 'coconala_400'], SEND = [...HANDS];
  const start = (result, hands = SEND) => sample(t, new Set(), { hands, orders }).then((f) => { f.desk.sendResult = result; return f; });
  for (const result of ['failed', 'throw']) for (const [hands, between] of [[SEND, [READ]], [SEND, [READ, READ]], [ALL, [PAYBACK]], [ALL, [PAYBACK, READ]]]) {
    const f = await start(result, hands);
    for (const [index, order] of orders.entries()) await turn(f, ...between, hands === SEND && index === 1 ? DELIVER(order, 1) : REPLY(order));
    assert.deepEqual([f.desk.sends, brakesOf(f)], [3, [`pair:${OWNER}:${SOURCE}`]], `${result} ${String(between.length)}`);
    assert.equal(f.rows('noah_hand_calls', "hand = 'earn.reply.send' ORDER BY created_at DESC, seq DESC")[0].reason, 'brake');
  }
  // 間に応募が届いても、切れない。
  const g = await start('failed');
  await turn(g, REPLY(orders[0]));
  await propose(g, 'coconala_501', 'sent');
  await turn(g, REPLY(orders[1]));
  await propose(g, 'coconala_502', 'sent');
  assert.deepEqual(brakesOf(g), []);
  await turn(g, REPLY(orders[2]));
  assert.deepEqual(brakesOf(g), [`pair:${OWNER}:${SOURCE}`]);
  // 間に返信が 1 件届いたら、数え直す。
  const h = await start('failed');
  await turn(h, REPLY(orders[0]));
  await turn(h, REPLY(orders[1]));
  h.desk.sendResult = 'sent';
  await turn(h, REPLY(orders[2]));
  h.desk.sendResult = 'failed';
  await turn(h, REPLY(orders[3]));
  assert.deepEqual([h.desk.sends, brakesOf(h)], [4, []]);
});

// ---------------- 全員のブレーキの「届いた物」（2 回目の見直し 8 番） ----------------
void test('売り場の全員を休ませる条件の「届いた物」は、Noah が自分で送って届いた物だけ。本人が手で送った物は、数えない', async (t) => {
  // manual: 初めから本人が送る物。returned: Noah の送信を売り場が断り、本人が送った物。late: 確かめて、届いていたと分かった Noah の送信。
  for (const [kind, all] of [['none', true], ['manual', true], ['returned', true], ['late', false]]) {
    const broken = new Set([OWNER, OTHER, THIRD]);
    const f = await sample(t, broken);
    for (const [owner, order] of [[OTHER, 'coconala_200'], [THIRD, 'coconala_300'], [FOURTH, 'coconala_400']]) await join(f, owner, order);
    if (kind === 'returned') f.desk.sendResult = (input) => (broken.has(input.ownerId) ? 'throw' : 'failed');
    if (kind === 'late') f.desk.sendResult = (input) => (broken.has(input.ownerId) ? 'throw' : 'lost');
    for (const [owner, order] of [[OWNER, 'coconala_100'], [OTHER, 'coconala_200'], [THIRD, 'coconala_300']]) await f.round(reply(REPLY(order)), { owner });
    if (kind !== 'none') await f.round(reply(REPLY('coconala_400', kind === 'manual' ? 'unread' : 'm1')), { owner: FOURTH });
    const mine = f.items('owner_id = ?', FOURTH)[0];
    const at = f.time(), sweep = sweepOf(f);
    for (const m of [1, 6, 36]) {
      f.set(at + m * MIN);
      if (m === 6 && (kind === 'manual' || kind === 'returned')) assert.ok(await f.store.ownerReport(FOURTH, AGENT, mine.call_id, 'sent', f.time()));
      await sweep();
    }
    if (kind !== 'none') assert.deepEqual(f.items('owner_id = ?', FOURTH).map((i) => [i.way, i.state, i.why]), [{ manual: ['owner', 'sent', 'message_unread'], returned: ['auto', 'sent', 'send_failed'], late: ['auto', 'sent', null] }[kind]]);
    assert.equal(brakesOf(f).includes(`destination:${SOURCE}`), all, kind);
    assert.equal(brakesOf(f).filter((scope) => scope.startsWith('pair:')).length, 3, kind);
  }
});
