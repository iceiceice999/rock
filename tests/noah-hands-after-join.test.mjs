// 受注の後の手（返信・納品・入金）を、手の中心（委任状の範囲と期限・本人が送る道・任せ方）と合わせた所の試験。
// 入金を読み戻す手の 2 つの頼み方・組み立て・任せ方の「たずねる」・延ばした委任状・全員のブレーキの間の応募の箱・続いた失敗の数え方。
// 手元の記憶の中の D1 と、偽の売り場・銀行だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterFixture, sampleDesk, payArgs, replyArgs, deliveryArgs, handLine, reply, proposal, SAMPLE_VENUE, SOURCE, TODAY, KEY, OWNER, OTHER, AGENT, MIN, HOUR, DAY } from './fixtures/noah/hands-after.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import * as hands from '../lib/noah-hands.ts';
import * as after from '../lib/noah-hands-after.ts';
import * as executors from '../lib/noah-hands-executors.ts';
import * as afterServer from '../lib/noah-hands-after-server.ts';
import { noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, handOwnerSends } from '../lib/noah-hands-dispatch.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { createHandTrust, handApprovedEvent } from '../lib/noah-hands-trust.ts';
import { createNoahHandTerms } from '../lib/noah-hand-terms.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const PAY = 'earn.payment.readback', SENDS = ['earn.reply.send', 'earn.delivery.submit'], ORIGIN = 'https://noah.test';
const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const { createPaymentReadback } = executors;
const FIRST = handLine(PAY, { source: SOURCE }), ORDER = handLine(PAY, payArgs());
const REPLY = (message = 'm1', order) => handLine('earn.reply.send', replyArgs(order, message));
const DELIVER = (version = 1) => handLine('earn.delivery.submit', deliveryArgs(undefined, version));
const brakesOf = (f) => f.rows('noah_hand_brakes', 'cleared_at IS NULL ORDER BY scope').map((b) => b.scope);

const MAC = '99999999-9999-4999-8999-999999999999';

// ---------------- 入金を読み戻す手（1 つの手・2 つの頼み方） ----------------
void test('入金を読み戻す手: 受注を指す頼みは照合へ、指さない頼みは最初の入金の記録へ行く。つながっていない方は、もう片方で代わりに答えない', async () => {
  const seen = [], route = (name) => async (_ctx, args) => { seen.push([name, args]); return { state: 'sent', summary: name }; };
  const one = { source: SOURCE }, two = payArgs();
  assert.deepEqual([hands.readsOrderPayment(one), hands.readsOrderPayment(two), hands.handReadsInside(PAY, one), hands.handReadsInside(PAY, two), hands.handReadsInside('earn.sources.read', one)], [false, true, true, false, false]);
  const both = createPaymentReadback({ first: route('first'), order: route('order') });
  assert.deepEqual([(await both({}, one)).summary, (await both({}, two)).summary, seen], ['first', 'order', [['first', one], ['order', two]]]);
  assert.deepEqual([both.bound(one), both.bound(two)], [true, true]);
  for (const [routes, first, order] of [[{ first: route('first'), order: undefined }, true, false], [{ first: undefined, order: route('order') }, false, true]]) {
    const run = createPaymentReadback(routes), count = seen.length;
    assert.deepEqual([run.bound(one), run.bound(two)], [first, order]);
    const missed = await run({}, first ? two : one);
    assert.deepEqual([missed.state, missed.external, seen.length], ['failed', false, count]);
    assert.match(missed.summary, /まだ読めません。入金の有無は分かりません。/u);
  }
  assert.equal(createPaymentReadback({ first: undefined, order: undefined }), undefined);
});

void test('手を動かす役の中: つながっていない頼みは unbound で、手の記録は skipped。売り場も口座も読まず、害の合図にも数えない', async (t) => {
  const f = await afterFixture(t);
  let reads = 0;
  const first = async () => { reads += 1; return { state: 'sent', summary: '{"verified":0}' }; };
  // 土台の器は、入金の手を box.payment へつなぐ。bound を持つ役に替えるため、本物の手を動かす役を、同じ保存の上に組み立てる。
  const { createNoahHandsRunner } = await import('../lib/noah-hands-runner.ts');
  const act = async (executor, args) => {
    const runner = createNoahHandsRunner({ open: true, store: f.handsStore, now: f.time, uuid: f.uuid, executors: { [PAY]: executor }, rule: (hand, id) => after.noahAfterHandRule(hand, id), destination: () => ({ level: 'none' }), registration: async () => ({ attached: true, missing: [] }), log: () => {} });
    const runId = f.uuid();
    // 実行の印が付いている間だけ、手の記録を足せる。
    f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(runId, f.time(), OWNER, AGENT);
    const out = await runner.act({ ownerId: OWNER, agentId: AGENT, runId, plan: f.agents.get(`${OWNER}:${AGENT}`).plan, uses: [{ hand: PAY, args }] });
    return JSON.parse(out.events[0].text);
  };
  const onlyFirst = createPaymentReadback({ first, order: undefined }), onlyOrder = createPaymentReadback({ first: undefined, order: f.box.payment });
  assert.deepEqual([(await act(onlyFirst, payArgs())).reason, (await act(onlyOrder, { source: SOURCE })).reason], ['unbound', 'unbound']);
  assert.deepEqual([reads, f.desk.payoutReads, f.bank.reads, f.count('noah_hand_brakes')], [0, 0, 0, 0]);
  assert.equal((await act(onlyFirst, { source: SOURCE })).state, 'sent');
  assert.deepEqual(JSON.parse((await act(onlyOrder, payArgs())).summary), { order: 'coconala_100', reconciled: false, why: 'no_payout' });
  assert.deepEqual([reads, f.desk.payoutReads], [1, 1]);
});

void test('続いた失敗: 受注を指さない頼み（Noah の中の記録）の失敗は、何回続いても数えない・続きも切らない。受注を指す頼みの、形の合わない記録は、それだけで 3 回続いたら止める', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: { broken: true } } }) });
  const order = f.box.payment;
  f.box.payment = createPaymentReadback({ first: async () => ({ state: 'failed', summary: '' }), order });
  f.advance(MIN);
  await f.round(reply(FIRST, FIRST, FIRST));
  assert.deepEqual([f.callsOf(PAY).map((c) => c.state), brakesOf(f)], [['failed', 'failed', 'failed'], []]);
  f.advance(MIN);
  await f.round(reply(ORDER, FIRST, ORDER));
  assert.deepEqual([await f.handsStore.streak(OWNER, SOURCE, 5, [PAY]), brakesOf(f)], [['failed', 'failed'], []]);
  // 受注を指さない頼みが成功しても、受注を指す頼みの続きは切れない。
  f.box.payment = createPaymentReadback({ first: async () => ({ state: 'sent', summary: '' }), order });
  f.advance(MIN);
  await f.round(reply(FIRST, ORDER));
  assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`]);
});

void test('続いた失敗: 送らずに閉じた応募・本人の「送らない」・期限切れ・本人が送らなかった返信は、どれも数えない（3 つの枝の条件が、一緒に効く）', async (t) => {
  const f = await afterFixture(t, { orders: [], hands: ['earn.proposal.send', ...SENDS] });
  f.sql.exec(ddl('0095_noah_hand_dispatches.sql'));
  const mandate = await f.handsStore.mandate(OWNER, AGENT);
  let n = 0;
  const call = (hand, state, { box, item, why = null } = {}) => {
    const id = f.uuid(); n += 1; f.advance(MIN);
    f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'run', NULL, 'claimed', ?, NULL)`)
      .run(id, OWNER, AGENT, f.uuid(), hand, SOURCE, `coconala_${n}`, 'a'.repeat(64), mandate.id, f.time());
    if (box) f.sql.prepare(`INSERT INTO noah_hand_dispatches (call_id, owner_id, agent_id, run_id, seq, hand, payload_cipher, payload_sha256, state, device_id, created_at, expires_at, finished_at) SELECT id, owner_id, agent_id, run_id, seq, hand, NULL, ?, ?, ?, created_at, created_at + 1, created_at + 1 FROM noah_hand_calls WHERE id = ?`).run('b'.repeat(64), box.state, box.device, id);
    if (item) f.sql.prepare(`INSERT INTO noah_hand_after_items (call_id, owner_id, agent_id, kind, source, order_key, item_key, way, why, payload_cipher, payload_sha256, state, checks, check_after, created_at, expires_at, finished_at) VALUES (?, ?, ?, 'reply', ?, 'coconala_1', ?, 'owner', ?, NULL, ?, ?, 0, NULL, ?, ?, ?)`)
      .run(id, OWNER, AGENT, SOURCE, `m${n}`, why, 'c'.repeat(64), item, f.time(), f.time() + DAY, f.time());
    f.sql.prepare('UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ?').run(state, f.time(), id);
  };
  call('earn.proposal.send', 'failed', { box: { state: 'expired', device: MAC } });
  call('earn.proposal.send', 'failed', { box: { state: 'done', device: null } });
  call('earn.reply.send', 'failed', { item: 'declined' });
  call('earn.reply.send', 'failed', { item: 'expired' });
  call('earn.delivery.submit', 'failed');
  assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 9), []);
  // 数える物: 端末が「送る前に止まった」と報告した応募・結果不明の応募・売り場が受け付けなかった返信。
  call('earn.proposal.send', 'failed', { box: { state: 'done', device: MAC } });
  call('earn.reply.send', 'failed', { item: 'expired', why: 'send_failed' });
  call('earn.proposal.send', 'unknown', { box: { state: 'expired', device: MAC } });
  assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 9), ['unknown', 'failed', 'failed']);
  assert.deepEqual([await f.handsStore.streak(OWNER, SOURCE, 9, ['earn.proposal.send']), await f.handsStore.streak(OWNER, SOURCE, 9, SENDS)], [['unknown', 'failed'], ['failed']]);
});

void test('続いた失敗: 本人が応募 2 件に「送らない」を押し（か、期限が切れ）、間に読む手が入り、次の 1 件が本当に失敗しても、売り場は止まらない。本当の失敗が 3 件続けば、読む手が間に入っても止まる', async (t) => {
  const { createNoahHandsRunner } = await import('../lib/noah-hands-runner.ts');
  for (const answer of ['送らない', '期限切れ']) {
    const f = await afterFixture(t, { hands: ['earn.sources.read', 'earn.proposal.send'], orders: [] });
    f.sql.exec(ddl('0095_noah_hand_dispatches.sql'));
    const box = createNoahHandDispatchStore({ db: f.db }), listed = createProposalDispatchExecutor({ store: box, cipher: f.cipher });
    let real = false;
    const runner = createNoahHandsRunner({
      open: true, store: f.handsStore, now: f.time, uuid: f.uuid, rule: () => 'allowed', destination: () => ({ level: 'none' }), registration: async () => ({ attached: true, missing: [] }), log: () => {},
      executors: { 'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }), 'earn.proposal.send': (ctx, args) => (real ? { state: 'failed', summary: '' } : listed(ctx, args)) },
    });
    const go = async (hand, args) => {
      const runId = f.uuid();
      f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(runId, f.time(), OWNER, AGENT);
      f.advance(MIN);
      await runner.act({ ownerId: OWNER, agentId: AGENT, runId, plan: f.agents.get(`${OWNER}:${AGENT}`).plan, uses: [{ hand, args }] });
    };
    const apply = async (posting) => { await f.read([posting]); await go('earn.proposal.send', proposal(posting)); await go('earn.sources.read', { source: SOURCE }); };
    for (const posting of ['coconala_801', 'coconala_802']) {
      await f.read([posting]); await go('earn.proposal.send', proposal(posting));
      const [waiting] = await box.ownerWaiting(OWNER, AGENT, f.time());
      if (answer === '送らない') assert.ok(await box.ownerReport(OWNER, AGENT, waiting.callId, 'failed', f.time()));
      else { f.advance(72 * HOUR); assert.equal((await box.sweep(f.time())).length, 1); }
      await go('earn.sources.read', { source: SOURCE });
    }
    real = true;
    await apply('coconala_803');
    assert.deepEqual([f.callsOf('earn.proposal.send').map((c) => c.state), brakesOf(f)], [['failed', 'failed', 'failed'], []], answer);
    await apply('coconala_804');
    assert.deepEqual(brakesOf(f), [], answer);
    await f.read(['coconala_805']); await go('earn.proposal.send', proposal('coconala_805'));
    assert.deepEqual(brakesOf(f), [`pair:${OWNER}:${SOURCE}`], answer);
  }
});

void test('続いた失敗: 返信と納品は、間に読む手が入っても 3 回で止まる。その間の、本人の「送らない」・期限切れ・応募の失敗は、返信と納品の数に足さないし、続きを切りもしない', async (t) => {
  const orders = [1, 2, 3, 4, 5].map((k) => `coconala_10${String(k)}`), READ = handLine('earn.sources.read', { source: SOURCE });
  const f = await afterFixture(t, {
    hands: ['earn.sources.read', 'earn.proposal.send', ...SENDS], orders, venue: SAMPLE_VENUE, stamp: 'allowed',
    desk: sampleDesk({ messages: Object.fromEntries([...orders.map((o) => [`${o}:m1`, '承知しました。']), ...orders.map((o) => [`${o}:q1`, '値引きしてください。'])]) }),
  });
  f.desk.sendResult = 'failed';
  const step = async (...lines) => { f.advance(MIN); await f.round(reply(...lines)); };
  const answer = async (order, how) => {
    const item = f.items("order_key = ? AND item_key = 'q1'", order)[0];
    if (how === 'declined') assert.ok(await f.store.ownerReport(OWNER, AGENT, item.call_id, 'declined', f.time()));
    else assert.equal(await f.store.finish(item.call_id, ['waiting_owner'], 'expired', f.time()), true);
  };
  await step(READ, REPLY('m1', orders[0]));
  await step(REPLY('q1', orders[1]));
  await answer(orders[1], 'declined');
  await step(READ, REPLY('m1', orders[2]));
  await step(REPLY('q1', orders[3]));
  await answer(orders[3], 'expired');
  f.box.proposal = 'failed';
  await f.read(['coconala_900']);
  await step(handLine('earn.proposal.send', proposal('coconala_900')), READ);
  assert.deepEqual([f.desk.sends, brakesOf(f), await f.handsStore.streak(OWNER, SOURCE, 9, SENDS)], [2, [], ['failed', 'failed']]);
  await step(READ, REPLY('m1', orders[4]));
  assert.deepEqual([f.desk.sends, brakesOf(f)], [3, [`pair:${OWNER}:${SOURCE}`]]);
});

// ---------------- 組み立て（lib/noah-hands-server.ts） ----------------
/** 本物の lib/noah-hands-server.ts を、本物の手・受注の後の手・決まりで組み立てる。通信・D1・登録・任せ方は偽物。 */
function wired(env = {}, { trust = closedNoahTrust(), bank, named = false } = {}) {
  let given; const stub = new Proxy({}, { get: () => () => undefined });
  const server = { ...afterServer };
  if (bank) server.noahOrderPaymentExecutor = (input) => afterServer.noahOrderPaymentExecutor({ ...input, bank });
  if (named) server.noahAfterHandConnected = (hand) => hand !== PAY || afterServer.noahPaymentConnected(bank, () => ['ミホン']);
  const real = new Map(Object.entries({
    'cloudflare:workers': { env: { NOAH_HANDS: 'on', ...env }, waitUntil: () => {} },
    './noah-hands-runner': { createNoahHandsRunner: (d) => { given = d; return {}; } }, './noah-hands-executors': executors,
    './noah-registration': { parseRegistrationProviders: () => [] }, './noah-registration-runtime-server': { noahRegistrationRuntime: () => ({ providers: [] }) },
    './noah-identity-seal-server': { noahIdentitySealEnabled: () => false }, './noah-first-earning': { noahFirstEarningStore: () => ({ status: async () => null }) },
    './noah-hands': hands, './noah-hands-rule': { noahHandRule }, './noah-hands-after': after, './noah-hands-after-server': server, './noah-sns-accounts': { noahSnsCipher }, './noah-hands-trust': { createHandTrust },
    './noah-hands-dispatch': { NOAH_HAND_DISPATCH_CIPHER_INFO, handOwnerSends, createProposalDispatchExecutor, createNoahHandDispatchStore: () => ({ device: async () => null }) },
    './owner-intent': { OWNER_SCOPE_HEADER, ownerScopeFor }, './noah-trust-server': { noahTrustService: () => trust },
  }));
  const built = loadRouteFixture(new URL('../lib/noah-hands-server.ts', import.meta.url), { has: () => true, get: (name) => real.get(name) ?? stub });
  built.noahHandsRunner({});
  return { given, connected: built.noahHandConnected };
}
const DOVE = { NOAH_DOVE: 'on', NOAH_HANDS_KEY: KEY }, EARNING = { NOAH_FIRST_EARNING: 'true' };

void test('組み立て: 入金の手は、設定ごとに 2 つの頼み方が別々につながる。Dove が開いても、最初の入金の読み方は上書きされない。「予定」は、どちらもつながっていない時だけ', async () => {
  const bank = { deposits: async () => [] };
  for (const [name, env, options, first, order] of [
    ['全部閉じている', {}, {}, false, false],
    ['Dove だけ（今の本番の形で開けた時。口座を読む役は無い）', DOVE, {}, false, false],
    ['最初の入金だけ', EARNING, {}, true, false],
    ['Dove と最初の入金', { ...DOVE, ...EARNING }, {}, true, false],
    ['Dove と、口座を読む役と、名義', DOVE, { bank, named: true }, false, true],
    ['全部', { ...DOVE, ...EARNING }, { bank, named: true }, true, true],
    ['口座を読む役はあるが、Dove が閉じている', EARNING, { bank, named: true }, true, false],
  ]) {
    const { given, connected } = wired(env, options), run = given.executors[PAY];
    assert.deepEqual([run?.bound({ source: SOURCE }) ?? false, run?.bound(payArgs()) ?? false, connected(PAY)], [first, order, first || order], name);
    if (first) assert.deepEqual(JSON.parse((await run({ ownerId: OWNER, now: 1 }, { source: SOURCE })).summary), { source: SOURCE, verified: 0 }, name);
    assert.deepEqual(SENDS.map((hand) => [typeof given.executors[hand], connected(hand)]), SENDS.map(() => (env.NOAH_DOVE ? ['function', true] : ['undefined', false])), name);
  }
  // 名義の表が空の間（今の本物）は、口座を読む役をつないでも、受注ごとの照合だけでは「予定」のまま。
  assert.equal(wired(DOVE, { bank }).connected(PAY), false);
  // 返信と納品の組み立ては、入金の手を返さない。
  assert.deepEqual(Object.keys(afterServer.noahAfterExecutors({ db: null, cipher: {}, hands: {}, agents: { get: async () => null } })).sort(), ['earn.delivery.submit', 'earn.reply.send']);
});

void test('組み立て: 決まりは、受注の後の手だけが後の手の決まりを読む。応募の同意の有無は、名前のとおりに渡る', () => {
  const { given } = wired(DOVE);
  for (const acked of [true, false]) {
    for (const hand of [PAY, ...SENDS]) assert.deepEqual([given.rule(hand, SOURCE, acked), given.rule(hand, 'mercor-jobs', acked)], ['allowed', 'unknown'], hand);
    assert.equal(given.rule('earn.proposal.send', SOURCE, acked), acked ? 'silent' : 'allowed');
  }
});

void test('組み立て: 今の売り場の表と印では、返信と納品は、どの売り場でも本人が送る道。任せ方と Dove の両方が開いている時だけ、手を動かす役に渡る', async () => {
  const open = { open: true, pass: async () => ({ decision: 'run' }) };
  assert.ok(!('ownerSends' in wired(DOVE).given));
  const { given } = wired(DOVE, { trust: open });
  for (const id of Object.keys(hands.NOAH_VENUES)) for (const acked of [true, false]) for (const hand of SENDS) assert.equal(await given.ownerSends(OWNER, id, TODAY, acked, hand), true, `${id} ${hand}`);
  assert.equal(await given.ownerSends(OWNER, SOURCE, TODAY, true, 'earn.proposal.send'), true);
  for (const hand of [PAY, 'registration.start', 'earn.sources.read']) assert.equal(await given.ownerSends(OWNER, SOURCE, TODAY, true, hand), false, hand);
  assert.equal(await given.ownerSends(OWNER, 'elsewhere', TODAY, true, 'earn.reply.send'), false);
});

// ---------------- 任せ方 ----------------
/** 受注の後の手の土台 + 本物の任せ方（send の段は「たずねる」）。 */
async function asking(t, over = {}) {
  const f = await afterFixture(t, { hands: ['earn.proposal.send', ...SENDS], trust: true, desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。' } }), ...over });
  for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql']) f.sql.exec(ddl(name));
  const service = createNoahTrustService({
    open: true, store: createNoahTrustStore({ db: f.db }), now: f.time, uuid: f.uuid, authenticate: async () => OWNER, notify: async () => undefined,
    approved: async (owner, row) => { const event = handApprovedEvent(owner, row, f.time()); if (event) await f.engine.enqueue(event); },
  });
  const post = async (body) => assert.equal((await service.handle(new Request(`${ORIGIN}/api/noah/trust`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }))).status, 200);
  await post({ action: 'set', category: 'send', level: 'ask', revision: 0 });
  f.box.trust = createHandTrust(service);
  return { ...f, requests: () => f.rows('noah_trust_requests', "state = 'waiting' ORDER BY rowid"), approve: (row) => post({ action: 'decide', requestId: row.id, answer: 'approve', via: 'screen', revision: row.revision }) };
}

void test('任せ方が「たずねる」でも、本人が送る返信と納品は、許可を聞かずに本人の一覧へ入る（押すのは 1 回）。売り場へは送らない', async (t) => {
  const f = await asking(t);
  await f.round(reply(REPLY(), DELIVER()));
  assert.deepEqual([f.requests().length, f.items().map((i) => [i.kind, i.way, i.state]), f.desk.sends], [0, [['reply', 'owner', 'waiting_owner'], ['delivery', 'owner', 'waiting_owner']], 0]);
});

void test('任せ方が「たずねる」の時、自動で送る道（見本の売り場）は、許可の前に 0 件。許可の後に、1 回だけ送る', async (t) => {
  const f = await asking(t, { venue: SAMPLE_VENUE, stamp: 'allowed' });
  await f.round(reply(REPLY()));
  assert.deepEqual([f.requests().length, f.items().length, f.desk.sends, f.callsOf('earn.reply.send').map((c) => c.reason)], [1, 0, 0, ['trust_wait']]);
  await f.approve(f.requests()[0]);
  await f.round(reply(REPLY()));
  await f.round(reply(REPLY()));
  assert.deepEqual([f.items().map((i) => [i.way, i.state]), f.desk.sends], [[['auto', 'sent']], 1]);
});

void test('任せ方を聞かずに通した後で売り場の口がつながっても、Noah は送らない。どちらの道かを読めない時は、許可を聞く。見送る返信（reply_waiting）では、聞かない', async (t) => {
  const f = await asking(t, { venue: SAMPLE_VENUE, stamp: 'allowed' });
  f.box.ownerSends = async () => true;
  await f.round(reply(REPLY(), DELIVER()));
  assert.deepEqual([f.requests().length, f.items().map((i) => [i.way, i.why, i.state]), f.desk.sends], [0, [['owner', 'owner_confirm', 'waiting_owner'], ['owner', 'owner_confirm', 'waiting_owner']], 0]);
  const g = await asking(t);
  g.box.ownerSends = async () => { throw new Error('D1'); };
  await g.round(reply(REPLY()));
  assert.deepEqual([g.requests().length, g.items().length], [1, 0]);
  const h = await asking(t);
  h.box.held = async () => 'reply_waiting';
  h.box.ownerSends = async () => false;
  await h.round(reply(REPLY()));
  assert.deepEqual([h.requests().length, h.callsOf('earn.reply.send').map((c) => c.reason)], [0, ['reply_waiting']]);
});

// ---------------- 委任状の範囲と期限 ----------------
void test('本人が期限を延ばしても、本人が送る返信と納品は一覧に残る。止めた時・出し直した時・文の版が古い時は出ない', async (t) => {
  const make = async () => {
    const f = await afterFixture(t, { hands: ['earn.proposal.send', ...SENDS], scopes: true });
    await f.agree({ hands: ['earn.proposal.send', ...SENDS], destinations: [SOURCE], months: 1 });
    f.advance(5 * DAY);
    await f.round(reply(REPLY(), DELIVER()));
    return { f, listed: async () => (await f.store.ownerWaiting(OWNER, AGENT, f.time())).map((i) => i.kind), waiting: async () => f.store.replyWaiting(OWNER, SOURCE, 'coconala_100', f.time()) };
  };
  const { f, listed, waiting } = await make();
  assert.deepEqual([await listed(), await waiting()], [['reply', 'delivery'], true]);
  const [m] = f.rows('noah_mandates', 'revoked_at IS NULL');
  assert.equal(await createNoahHandTerms({ db: f.db }).extend({ ownerId: OWNER, agentId: AGENT, mandateId: String(m.id), newId: f.uuid(), textVersion: String(m.text_version), designDigest: String(m.design_digest), now: f.time() }), 'extended');
  assert.notEqual(f.rows('noah_mandates', 'revoked_at IS NULL')[0].id, m.id);
  assert.deepEqual([await listed(), await waiting()], [['reply', 'delivery'], true]);
  assert.equal(await f.handsStore.revoke(OWNER, AGENT, f.time()), true);
  assert.deepEqual([await listed(), await waiting()], [[], false]);
  const again = await make();
  await again.f.agree({ hands: ['earn.proposal.send', ...SENDS], destinations: [SOURCE] });
  assert.deepEqual(await again.listed(), []);
  const old = await make();
  old.f.sql.exec('DROP TRIGGER noah_mandates_frozen'); old.f.sql.exec("UPDATE noah_mandates SET text_version = 'noah-mandate/2026-12-14'");
  assert.deepEqual(await old.listed(), []);
});

/** 見本の売り場（自動で送れる形）で、範囲の表と、あと 5 日で延ばせる委任状を持つ土台。during は、相手の文を読んでいる間（納品は、検収の間）に 1 回だけ起きる事。 */
async function whileSending(t, during) {
  let f = null, once = true;
  const happen = async () => { if (once) { once = false; await during(f); } };
  const desk = sampleDesk({ messages: { 'coconala_100:m1': '承知しました。' } }), message = desk.message.bind(desk);
  desk.message = async (...args) => { await happen(); return message(...args); };
  f = await afterFixture(t, { hands: ['earn.proposal.send', ...SENDS], scopes: true, venue: SAMPLE_VENUE, stamp: 'allowed', desk, jev: async () => { await happen(); return 'pass'; } });
  await f.agree({ hands: ['earn.proposal.send', ...SENDS], destinations: [SOURCE], months: 1 });
  f.advance(5 * DAY);
  return f;
}
async function extendNow(f) {
  const [m] = f.rows('noah_mandates', 'revoked_at IS NULL');
  assert.equal(await createNoahHandTerms({ db: f.db }).extend({ ownerId: OWNER, agentId: AGENT, mandateId: String(m.id), newId: f.uuid(), textVersion: String(m.text_version), designDigest: String(m.design_digest), now: f.time() }), 'extended');
}

void test('自動で送る直前の確かめは、応募の箱と同じ 1 つの文: 相手の文を読む間・検収の間に、本人が延ばしただけなら続ける。延ばした後に止めた時・出し直した時・文の版が古くなった時・手の記録に委任状の番号が無い時は、送らない', async (t) => {
  const events = {
    延ばす: [extendNow, 1],
    延ばして止める: [async (f) => { await extendNow(f); assert.equal(await f.handsStore.revoke(OWNER, AGENT, f.time()), true); }, 0],
    出し直す: [(f) => f.agree({ hands: ['earn.proposal.send', ...SENDS], destinations: [SOURCE] }), 0],
    文の版が古い: [(f) => { f.sql.exec('DROP TRIGGER noah_mandates_frozen'); f.sql.exec("UPDATE noah_mandates SET text_version = 'noah-mandate/2026-12-14'"); }, 0],
    番号が無い: [(f) => { f.sql.exec('DROP TRIGGER noah_hand_calls_state_only'); f.sql.exec("UPDATE noah_hand_calls SET mandate_id = NULL WHERE state = 'claimed'"); }, 0],
  };
  for (const [name, [during, sent]] of Object.entries(events)) for (const line of [REPLY(), DELIVER()]) {
    const f = await whileSending(t, during);
    await f.round(reply(line));
    // 送らなかった時は、本人の一覧にも入れず、売り場の失敗にも数えない。
    assert.deepEqual([f.desk.sends, f.items().map((i) => [i.way, i.state]), brakesOf(f)], [sent, sent ? [['auto', 'sent']] : [], []], name);
    assert.deepEqual(await f.handsStore.streak(OWNER, SOURCE, 9, SENDS), sent ? ['sent'] : [], name);
  }
});

void test('相手の文を読む口が無い売り場: 本人が期限を延ばした後も、待っている下書きを数えるので、同じ受注の下書きは 1 つのまま。売り場を止めている間も、印つきで一覧に残り、数える', async (t) => {
  const f = await afterFixture(t, { hands: ['earn.proposal.send', ...SENDS], scopes: true, deskFor: () => null });
  await f.agree({ hands: ['earn.proposal.send', ...SENDS], destinations: [SOURCE], months: 1 });
  f.advance(5 * DAY);
  await f.round(reply(REPLY('m1')));
  await extendNow(f);
  await f.round(reply(REPLY('m2')));
  assert.deepEqual([f.items().map((i) => i.item_key), f.callsOf('earn.reply.send').at(-1).reason], [['m1'], 'reply_waiting']);
  // 門の後の見送りを通り抜けた形でも、足す文の中で止まる。
  const { held } = f.box;
  f.box.held = async () => null;
  await f.round(reply(REPLY('m3')));
  assert.deepEqual([f.items().map((i) => i.item_key), f.callsOf('earn.reply.send').at(-1).state], [['m1'], 'failed']);
  f.box.held = held;
  await f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${OWNER}:${SOURCE}`, reason: 'x', setBy: 'auto', now: f.time() });
  assert.deepEqual([(await f.store.ownerWaiting(OWNER, AGENT, f.time())).map((i) => [i.item, i.stopped]), await f.store.replyWaiting(OWNER, SOURCE, 'coconala_100', f.time())], [[['m1', true]], true]);
  await f.handsStore.clearBrake(`pair:${OWNER}:${SOURCE}`, f.time());
  assert.deepEqual((await f.store.ownerWaiting(OWNER, AGENT, f.time())).map((i) => [i.item, i.stopped]), [['m1', false]]);
});

void test('売り場が受け付けなかった返信と納品は、手の記録が failed になった後も、本人の一覧に残る。止まっている物とは読まない（ブレーキの間だけ、印が付く）', async (t) => {
  const f = await afterFixture(t, { hands: ['earn.proposal.send', ...SENDS], venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。' } }) });
  f.desk.sendResult = 'failed';
  await f.round(reply(REPLY(), DELIVER()));
  assert.deepEqual(SENDS.map((hand) => f.callsOf(hand).map((c) => c.state)), [['failed'], ['failed']]);
  const listed = async () => (await f.store.ownerWaiting(OWNER, AGENT, f.time())).map((i) => [i.kind, i.why, i.stopped]);
  assert.deepEqual([await listed(), await f.store.replyWaiting(OWNER, SOURCE, 'coconala_100', f.time())], [[['reply', 'send_failed', false], ['delivery', 'send_failed', false]], true]);
  await f.handsStore.setBrake({ id: f.uuid(), scope: `owner:${OWNER}`, reason: 'x', setBy: 'operator', now: f.time() });
  assert.deepEqual(await listed(), [['reply', 'send_failed', true], ['delivery', 'send_failed', true]]);
});

void test('任せ方の「たずねる」で許可した返信でも、同じ受注に本人待ちの返信があれば、Noah は送らずに本人の一覧へ回す', async (t) => {
  const f = await asking(t, { venue: SAMPLE_VENUE, stamp: 'allowed', desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。', 'coconala_100:q1': '半額の 1500 円でお願いします。' } }) });
  await f.round(reply(REPLY('q1')));
  await f.approve(f.requests()[0]);
  await f.round(reply(REPLY('q1')));
  assert.deepEqual(f.items().map((i) => [i.item_key, i.way, i.why, i.state]), [['q1', 'owner', 'ask_price', 'waiting_owner']]);
  await f.round(reply(REPLY('m1')));
  await f.approve(f.requests().at(-1));
  await f.round(reply(REPLY('m1')));
  assert.deepEqual([f.desk.sends, f.items('1 = 1 ORDER BY rowid').map((i) => [i.item_key, i.why, i.state])], [0, [['q1', 'ask_price', 'waiting_owner'], ['m1', 'reply_waiting', 'waiting_owner']]]);
});

// ---------------- 全員のブレーキと、応募の箱 ----------------
void test('売り場の全員のブレーキの間に、ほかの本人の Mac が取りに来ても、箱の応募は閉じずに待つ。60 分で外れたら、そのまま渡る', async (t) => {
  const THIRD = 'sites-user:third', FOURTH = 'sites-user:fourth', ALL = ['earn.proposal.send', ...SENDS];
  const desk = sampleDesk({ messages: Object.fromEntries([100, 200, 300].map((n) => [`coconala_${n}:m1`, '承知しました。'])) });
  desk.sendResult = 'throw'; desk.receiptResult = 'unknown';
  const f = await afterFixture(t, { hands: ALL, venue: SAMPLE_VENUE, stamp: 'allowed', desk });
  f.sql.exec(ddl('0095_noah_hand_dispatches.sql'));
  // 3 人の返信が、3 回確かめても分からない（受注の後の手の見回りが、売り場の全員を休ませる）。
  for (const [owner, n] of [[OTHER, 200], [THIRD, 300], [FOURTH, 400]]) {
    f.agents.set(`${owner}:${AGENT}`, f.agents.get(`${OTHER}:${AGENT}`));
    await f.entrust({ owner }); await f.agree({ owner, hands: ALL, destinations: [SOURCE] }); await f.read([`coconala_${n}`], { owner });
    if (owner !== FOURTH) await f.round(reply(handLine('earn.proposal.send', proposal(`coconala_${n}`))), { owner });
  }
  for (const [owner, n] of [[OWNER, 100], [OTHER, 200], [THIRD, 300]]) await f.round(reply(REPLY('m1', `coconala_${n}`)), { owner });
  // 4 人目の応募は、Mac の箱で待っている。
  const box = createNoahHandDispatchStore({ db: f.db });
  await box.addDevice({ id: MAC, ownerId: FOURTH, name: 'Mac', keySha256: 'd'.repeat(64), now: f.time() });
  const call = f.uuid(), mandate = await f.handsStore.mandate(FOURTH, AGENT);
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at) VALUES (?, ?, ?, ?, 0, 'earn.proposal.send', ?, 'coconala_400', ?, ?, 'run', NULL, 'claimed', ?, NULL)`)
    .run(call, FOURTH, AGENT, f.uuid(), SOURCE, 'a'.repeat(64), mandate.id, f.time());
  assert.equal(await box.add({ callId: call, deviceId: MAC, payloadCipher: 'c', payloadSha256: 'b'.repeat(64), now: f.time() }), true);
  const brake = (scope, now) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'after-unknown', setBy: 'auto', now });
  const sweep = () => noahAfterSweep({ now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice, store: f.store, desk: f.common.desk, rest: (owner, source, now) => brake(`pair:${owner}:${source}`, now), restVenue: (source, now) => brake(`destination:${source}`, now) });
  const at = f.time();
  for (const m of [1, 6, 36]) { f.set(at + m * MIN); await sweep(); }
  assert.ok(brakesOf(f).includes(`destination:${SOURCE}`));
  const device = await box.device(FOURTH), take = () => box.take(device, f.time(), async () => true);
  const state = () => [f.rows('noah_hand_calls', 'id = ?', call)[0].state, f.rows('noah_hand_dispatches')[0].state, f.rows('noah_hand_dispatches')[0].payload_cipher];
  for (let i = 0; i < 3; i += 1) assert.deepEqual(await take(), { job: null, closed: [] });
  assert.deepEqual(state(), ['claimed', 'waiting', 'c']);
  f.advance(HOUR - 1);
  assert.deepEqual([await take(), state()], [{ job: null, closed: [] }, ['claimed', 'waiting', 'c']]);
  f.advance(1);
  assert.equal((await take()).job.callId, call);
  // 本人だけのブレーキは、時間では外れない。
  assert.deepEqual((await f.handsStore.brakes(f.time())).map((b) => b.scope).sort(), [OWNER, OTHER, THIRD].map((owner) => `pair:${owner}:${SOURCE}`).sort());
});
