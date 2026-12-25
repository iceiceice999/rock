// 決済の会社を差し替えられる形（W-noah-payments-2・R-noah-payments-02・06・09）。同じ流れを、Stripe の実装と、にせの会社の両方で通し、帳簿の行が同じ事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { fakeProvider, stripeWire } from './fixtures/noah/akira-provider.mjs';
import { createNoahAkiraCollect, createNoahAkiraWebhook } from '../lib/noah-akira-collect.ts';
import { createNoahAkiraPayout } from '../lib/noah-akira-payout.ts';
import { akiraStripe, readAkiraStripeConfig, readAkiraStripeNotice } from '../lib/noah-akira-stripe.ts';
import { akiraSameMoney } from '../lib/noah-akira-provider.ts';

const RULES = JSON.stringify({ takeBps: 0, pspBearer: 'creator', portDayOnly: false, payoutOpen: true });
const DAY = 86_400_000;
const viaStripe = () => { const wire = stripeWire(); return { ...wire, provider: akiraStripe({ secretKey: ['sk', 'test', 'ProviderFixtureOnly'].join('_'), realm: 'test', origin: 'https://noah.test' }, wire.fetcher), account: 'acct_creator' }; };
const viaFake = (options) => { const fake = fakeProvider(options); return { ...fake, account: 'mock-account-1' }; };

function world(t, side) {
  const f = akiraFixture(t, { rules: RULES, stripe: side.provider });
  f.sql.exec('CREATE TABLE sky_commerce_sellers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, account_id TEXT, created_at INTEGER NOT NULL)');
  f.sql.prepare("INSERT INTO sky_commerce_sellers VALUES ('s-1', 'creator', 'test', ?, 1)").run(side.account);
  // 本物の D1 の batch は、ほかの書き込みと混ざらない。同時の知らせの試験のため、途中で待たずに流す。
  f.db.batch = async (statements) => {
    f.sql.exec('BEGIN');
    try {
      const results = statements.map(({ query, args }) => ({ meta: { changes: Number(f.sql.prepare(query).run(...args).changes) } }));
      f.sql.exec('COMMIT');
      return results;
    } catch (error) {
      f.sql.exec('ROLLBACK');
      throw error;
    }
  };
  const collect = createNoahAkiraCollect(f.store, side.provider, f.deps.now);
  const payout = createNoahAkiraPayout(f.store, { db: f.db, now: f.deps.now, uuid: f.deps.uuid, stripe: side.provider });
  return { f, collect, payout };
}
/** 1 人の作者に、その場の買い物を 1 つ。明細を返す。 */
async function sale({ f }, amountMinor = 8_000, reference = 'buy-1') {
  f.method('payer');
  const { line } = await f.store.addLine({ ownerId: 'payer', kind: 'purchase', amountMinor, reference, label: '見本', month: '2026-12', creatorOwnerId: 'creator', agentRef: 'agent-one', instant: true });
  const { statement } = await f.store.formStatement({ ownerId: 'payer', cause: 'instant', lineIds: [line.id] });
  return statement;
}
/** 帳簿の全部の行。会社の番号（provider_ref）だけは、会社ごとに違うので読まない。 */
const ledger = (f) => ({
  entries: f.sql.prepare('SELECT kind, reference, actor, total_minor, state FROM noah_akira_entries ORDER BY rowid').all().map((row) => ({ ...row })),
  moves: f.sql.prepare('SELECT seq, kind, from_account, to_account, amount_minor FROM noah_akira_moves ORDER BY rowid').all().map((row) => ({ ...row })),
  collections: f.sql.prepare('SELECT attempt, rail, presence, amount_minor, state, fee_minor, failure FROM noah_akira_collections ORDER BY rowid').all().map((row) => ({ ...row })),
  payouts: f.sql.prepare('SELECT rail, net_minor, state FROM noah_akira_payouts ORDER BY rowid').all().map((row) => ({ ...row })),
});

void test('the same sale, payout and refund write the same ledger with Stripe and with another company', async (t) => {
  const books = [];
  for (const side of [viaStripe(), viaFake()]) {
    const w = world(t, side), statement = await sale(w);
    assert.equal((await w.collect.collectStatement(statement.id)).statement.state, 'paid');
    await w.f.store.agreePayout('creator', 'akira-payout-1');
    w.f.advance(31 * DAY);
    await w.payout.payoutRun('2026-12', { actor: 'operator-1' });
    const pending = w.f.sql.prepare('SELECT id FROM noah_akira_payouts').get();
    assert.ok(pending, '払い出しが 1 件できる');
    assert.equal((await w.payout.payoutSend(pending.id, { actor: 'operator-1' })).state, 'paid');
    const line = w.f.sql.prepare('SELECT id FROM noah_akira_lines').get().id;
    await w.collect.refund(line, 'operator-1');
    assert.equal(Object.values(w.f.balances()).reduce((sum, value) => sum + value, 0), 0);
    assert.equal(side.state.refunds.length, 1);
    assert.equal(side.state.transfers.length, 1);
    books.push(ledger(w.f));
  }
  assert.ok(books[0].moves.length > 5);
  assert.deepEqual(books[1], books[0]);
});

void test('a declined card fails the same way for both companies', async (t) => {
  const books = [];
  for (const [side, status] of [[viaStripe(), 'requires_payment_method'], [viaFake(), 'declined']]) {
    side.state.confirm = status;
    const w = world(t, side), statement = await sale(w);
    await w.collect.collectStatement(statement.id);
    const book = ledger(w.f);
    assert.equal(book.collections[0].state, 'failed');
    books.push({ ...book, collections: book.collections.map(({ failure: _failure, ...row }) => row) });
  }
  assert.deepEqual(books[1], books[0]);
});

void test('every request to the company carries the currency, and an answer in another currency is never booked', async (t) => {
  const good = viaFake(), w = world(t, good), statement = await sale(w);
  await w.collect.collectStatement(statement.id);
  assert.deepEqual(good.state.asked, [['charge', 'jpy', 8_000]]);
  const dollars = viaFake({ currency: 'usd' }), d = world(t, dollars), other = await sale(d);
  await d.collect.collectStatement(other.id);
  assert.equal(ledger(d.f).collections[0].state, 'unknown', '数が同じでも、通貨が違えば入金にしない');
  assert.equal(d.f.balances()['person:creator'] ?? 0, 0);
  assert.equal(akiraSameMoney({ currency: 'usd', amountMinor: 100 }, 100), false);
  await assert.rejects(viaStripe().provider.createPayment({ statementId: 's', attempt: 1, currency: 'usd', amountMinor: 100, customer: 'cus_1', methodRef: 'pm_1' }), { status: 409 });
});

void test('a declined transfer goes back to the creator the same way for both companies', async (t) => {
  const books = [];
  for (const side of [viaStripe(), viaFake()]) {
    side.state.transfer = 'decline';
    const w = world(t, side), statement = await sale(w);
    await w.collect.collectStatement(statement.id);
    await w.f.store.agreePayout('creator', 'akira-payout-1');
    w.f.advance(31 * DAY);
    const before = w.f.balances()['person:creator'];
    await w.payout.payoutRun('2026-12', { actor: 'operator-1' });
    const { id } = w.f.sql.prepare('SELECT id FROM noah_akira_payouts').get();
    assert.equal((await w.payout.payoutSend(id, { actor: 'operator-1' })).state, 'failed');
    assert.equal(w.f.balances()['person:creator'], before);
    books.push(ledger(w.f));
  }
  assert.deepEqual(books[1], books[0]);
});

/** 決めた知らせだけを流す。帳簿が断った物は、入口と同じように捨てる。 */
const deliver = async (collect, events) => { for (const event of events) await collect.handleEvent(event).catch(() => null); };

void test('notices: repeated or at the same time, a payment is booked once; a lost notice is found by asking the company', async (t) => {
  const books = [];
  for (const side of [viaStripe(), viaFake()]) {
    const w = world(t, side), statement = await sale(w);
    const open = await w.collect.payNow('payer', statement.id);
    const notice = side.notices.payment(statement.id);
    await w.collect.handleEvent(notice);
    assert.equal((await w.f.store.statementById(statement.id)).state, 'collecting', '払う前の知らせでは、入金にしない');
    side.complete(open.url.split('/').pop());
    // 本物のお金の知らせは、試験の帳簿を動かさない。
    await w.collect.handleEvent(side.notices.real(notice));
    assert.equal(ledger(w.f).entries.length, 0);
    const both = await Promise.allSettled([w.collect.handleEvent(notice), w.collect.handleEvent(notice)]);
    assert.ok(both.some((result) => result.status === 'fulfilled'));
    // 負けた側は、決めた 409 か、帳簿の表の守り（もう書き終わった取引に、動きを足させない AKIRA_MOVE_ENTRY）で断られる。ほかの誤りは通さない。
    for (const result of both) assert.ok(result.status === 'fulfilled' || result.reason?.status === 409 || result.reason?.message === 'AKIRA_MOVE_ENTRY', String(result.reason?.stack));
    const once = ledger(w.f);
    assert.equal(once.entries.filter((row) => row.kind === 'statement_paid').length, 1);
    assert.equal((await w.f.store.statementById(statement.id)).state, 'paid');
    await deliver(w.collect, [notice, notice]);
    assert.deepEqual(ledger(w.f), once);
    // 知らせが来なくても、運営の読み直し（collect.due）で決まる。
    const second = await sale(w, 900, 'buy-2'), later = await w.collect.payNow('payer', second.id);
    side.complete(later.url.split('/').pop());
    await w.collect.collectDue();
    assert.equal((await w.f.store.statementById(second.id)).state, 'paid');
    books.push(ledger(w.f));
  }
  assert.deepEqual(books[1], books[0]);
});

void test('notices: a dispute that arrives before the payment, or closes before it opens, ends in the same ledger as the right order', async (t) => {
  for (const outcome of ['won', 'lost']) {
    const books = [];
    for (const make of [viaStripe, viaFake]) for (const order of ['right', 'reversed', 'repeated']) {
      const side = make(), w = world(t, side), statement = await sale(w);
      const open = await w.collect.payNow('payer', statement.id);
      side.complete(open.url.split('/').pop());
      const ref = side.dispute(statement.id, outcome), paid = side.notices.payment(statement.id);
      const [opened, closed] = [side.notices.dispute(ref, false), side.notices.dispute(ref, true)];
      // 入金を読み直せる時は、逆の順番で 1 回ずつ来ただけでも、失わない（送り直しを待たない）。
      await deliver(w.collect, { right: [paid, opened, closed], reversed: [closed, opened, paid], repeated: [opened, closed, paid, closed, opened, paid] }[order]);
      const book = ledger(w.f);
      const kinds = book.entries.map((row) => row.kind);
      // 負けた時は、残高で払った分が無ければ、終わりの行は無い（明細の行が refunded になる）。
      assert.deepEqual(kinds, outcome === 'won' ? ['statement_paid', 'dispute_open', 'dispute_won'] : ['statement_paid', 'dispute_open']);
      assert.equal((await w.f.store.person('payer')).restricted, outcome === 'lost');
      assert.equal((await w.f.store.statementById(statement.id)).state, 'paid');
      assert.equal(w.f.balances()[`hold:dispute:${statement.id}`] ?? 0, 0);
      assert.equal(w.f.sql.prepare('SELECT state FROM noah_akira_lines').get().state, outcome === 'lost' ? 'refunded' : 'paid');
      // 不審請求の行の actor は会社の印（provider.id）、reference は会社の不審請求の番号。ほかは全部同じ。
      assert.ok(book.entries.filter((row) => row.kind.startsWith('dispute_')).every((row) => row.actor === side.provider.id));
      books.push({ ...book, entries: book.entries.map(({ actor: _actor, ...row }) => ({ ...row, reference: row.reference.replace(ref, '<claim>') })) });
    }
    for (const book of books.slice(1)) assert.deepEqual(book, books[0]);
  }
});

void test('notices: a dispute that cannot be booked yet is answered with 503, and is booked when the company sends it again', async (t) => {
  const causes = {
    'no fee yet': [(state) => { state.fee = null; }, (state) => { state.fee = 54; }],
    'payment unreadable': [(state) => { state.down = true; }, (state) => { state.down = false; }],
  };
  t.mock.method(console, 'error', () => {});
  for (const [cause, [stop, recover]] of Object.entries(causes)) for (const make of [viaStripe, viaFake]) {
    const side = make(), w = world(t, side), statement = await sale(w);
    const hook = createNoahAkiraWebhook({ secret: 'fixture', verify: async () => {}, collect: () => w.collect });
    const send = async (event) => (await hook(new Request('https://noah.test/api/noah/akira/webhook', { method: 'POST', body: JSON.stringify(event) }))).status;
    const open = await w.collect.payNow('payer', statement.id);
    side.complete(open.url.split('/').pop());
    const ref = side.dispute(statement.id, 'lost'), name = `${side.provider.id}: ${cause}`;
    const [opened, closed] = [side.notices.dispute(ref, false), side.notices.dispute(ref, true)];
    stop(side.state);
    assert.deepEqual([await send(opened), await send(closed)], [503, 503], name);
    assert.equal(await send(side.notices.payment(statement.id)), 200, `${name}: 入金の知らせは送り直させない`);
    assert.equal(await send(side.notices.real(opened)), 200, `${name}: 扱わない知らせも送り直させない`);
    assert.equal(ledger(w.f).entries.length, 0);
    assert.equal((await w.f.store.person('payer')).restricted, false);
    recover(side.state);
    assert.deepEqual([await send(opened), await send(closed)], [200, 200], name);
    const book = ledger(w.f);
    assert.deepEqual(book.entries.map((row) => row.kind), ['statement_paid', 'dispute_open'], name);
    assert.equal((await w.f.store.person('payer')).restricted, true);
    assert.equal(w.f.sql.prepare('SELECT state FROM noah_akira_lines').get().state, 'refunded');
    // もう書いてある物は、手数料が後から変わっていても、成功と答える。帳簿は動かない。
    assert.deepEqual([await send(opened), await send(closed)], [200, 200], name);
    side.disputeFee(ref, 1_500);
    assert.deepEqual([await send(opened), await send(closed)], [200, 200], name);
    assert.deepEqual(ledger(w.f), book);
  }
});

void test('a Stripe dispute in dollars has no yen amount', async () => {
  const side = viaStripe();
  const read = (extra) => { side.state.disputes.set('dp_1', { id: 'dp_1', livemode: false, status: 'lost', amount: 8_000, payment_intent: null, ...extra }); return side.provider.readDispute('dp_1'); };
  assert.equal((await read({ currency: 'usd' })).amountMinor, null);
  assert.equal((await read({ currency: 'jpy' })).amountMinor, 8_000);
  assert.equal((await read({})).amountMinor, null, '通貨の印が無い額も、円と読まない');
});

/** 知らせを、入口（webhook）から流す。返すのは答えの番号。 */
const webhookTo = (collect) => {
  const hook = createNoahAkiraWebhook({ secret: 'fixture', verify: async () => {}, collect: () => collect });
  return async (event) => (await hook(new Request('https://noah.test/api/noah/akira/webhook', { method: 'POST', body: JSON.stringify(event) }))).status;
};

void test('a Stripe dispute is booked for both shapes of its number, and no other shape is asked for', async (t) => {
  const books = [];
  for (const id of ['dp_1', 'du_1']) {
    const side = viaStripe(), w = world(t, side), statement = await sale(w), send = webhookTo(w.collect);
    await w.collect.collectStatement(statement.id);
    side.dispute(statement.id, 'lost', id);
    assert.deepEqual([await send(side.notices.dispute(id, false)), await send(side.notices.dispute(id, true))], [200, 200], id);
    const book = ledger(w.f);
    assert.deepEqual(book.entries.map((row) => [row.kind, row.reference]).at(-1), ['dispute_open', `dispute:${id}`]);
    assert.equal((await w.f.store.person('payer')).restricted, true);
    books.push({ ...book, entries: book.entries.map((row) => ({ ...row, reference: row.reference.replace(id, '<claim>') })) });
  }
  assert.deepEqual(books[1], books[0]);
  const asked = [], provider = akiraStripe({ secretKey: ['sk', 'test', 'ProviderFixtureOnly'].join('_'), realm: 'test', origin: 'https://noah.test' }, async (url) => { asked.push(url); return Response.json({}); });
  for (const id of ['dx_1', 'ch_1', 'du1', 'DU_1', 'du_1/close', 'du_1?x=1', ' du_1', '']) await assert.rejects(provider.readDispute(id), { status: 502 }, id);
  assert.deepEqual(asked, [], '違う形の番号は、会社へ聞く前に断る');
});

void test('a dispute that is not about an Akira statement is answered with 200 and changes nothing', async (t) => {
  const side = viaStripe(), w = world(t, side), statement = await sale(w), send = webhookTo(w.collect);
  await w.collect.collectStatement(statement.id);
  const before = ledger(w.f), base = { livemode: false, status: 'lost', currency: 'jpy', amount: 8_000, balance_transactions: [] };
  const intents = { du_none: null, du_unmarked: { id: 'pi_other', metadata: {} }, dp_unknown: { id: 'pi_other', metadata: { akira_statement: 'not-ours' } } };
  for (const [id, intent] of Object.entries(intents)) {
    side.state.disputes.set(id, { ...base, id, payment_intent: intent });
    assert.deepEqual([await send(side.notices.dispute(id, false)), await send(side.notices.dispute(id, true))], [200, 200], id);
  }
  assert.deepEqual(ledger(w.f), before);
  assert.equal((await w.f.store.person('payer')).restricted, false);
});

void test('a dispute fee in another currency is never booked as yen', async (t) => {
  const side = viaFake(), w = world(t, side), statement = await sale(w);
  await w.collect.collectStatement(statement.id);
  const ref = side.dispute(statement.id, 'needs_response');
  Object.assign(side.state.disputes.get(ref), { currency: 'usd', feeMinor: 1_500 });
  await w.collect.handleEvent(side.notices.dispute(ref, false));
  const entry = w.f.sql.prepare("SELECT id, note FROM noah_akira_entries WHERE kind='dispute_open'").get();
  assert.equal(entry.note, 'fee_unconfirmed');
  assert.ok(w.f.sql.prepare('SELECT amount_minor FROM noah_akira_moves WHERE entry_id=?').all(entry.id).every((row) => row.amount_minor !== 1_500));
});

void test('the Stripe implementation is never built for real money, even with every live setting', () => {
  const env = (kind) => ({ SKY_STRIPE_SECRET_KEY: `sk_${kind}_ProviderFixtureOnly`, SKY_PAYMENT_ORIGIN: 'https://noah.test' });
  assert.throws(() => readAkiraStripeConfig(env('live'), 'live'), { status: 503 });
  assert.equal(readAkiraStripeConfig(env('test'), 'test').realm, 'test');
  // 動く側で Stripe の実装を作るのは、この設定を通る 1 か所だけ。
  const server = readFileSync(new URL('../lib/noah-akira-server.ts', import.meta.url), 'utf8');
  assert.deepEqual(server.match(/akiraStripe\(.*/gu), ['akiraStripe(readAkiraStripeConfig(config, realm));']);
});

void test('a Stripe fee charged in dollars is never booked as yen', async (t) => {
  const side = viaStripe(), w = world(t, side), statement = await sale(w);
  side.state.feeCurrency = 'usd';
  await w.collect.collectStatement(statement.id);
  assert.equal(ledger(w.f).collections[0].state, 'unknown');
  assert.equal(ledger(w.f).entries.length, 0);
  side.state.feeCurrency = 'jpy';
  await w.collect.collectDue();
  assert.equal(ledger(w.f).collections[0].fee_minor, 54);
});

void test('registration returns through the company\'s own reference, and other shapes are ignored', async (t) => {
  const side = viaFake(), { f } = world(t, side);
  const start = await f.post('payer', { action: 'method.start', agreed: true, terms: 'akira-payer-2', capMinor: 3_000 });
  assert.equal(start.status, 200);
  const ref = [...side.state.sessions.keys()][0];
  assert.match(side.state.sessions.get(ref).returnTo, /akira_setup=__REGISTRATION__$/);
  await f.call('payer', 'GET', '?akira_setup=cs_test_1');
  assert.equal((await f.store.person('payer')).methodRef, null);
  await f.call('payer', 'GET', `?akira_setup=${ref}`);
  assert.equal((await f.store.person('payer')).methodRef, 'mock-method-1');
});

void test('a signed notice is sent again while payments are open but no payment company is wired', async (t) => {
  t.mock.method(console, 'error', () => {});
  const send = async (open) => {
    const hook = createNoahAkiraWebhook({ secret: 'fixture', verify: async () => {}, collect: () => null, ...(open === undefined ? {} : { open: () => open }) });
    return (await hook(new Request('https://noah.test/api/noah/akira/webhook', { method: 'POST', body: '{"type":"charge.dispute.created"}' }))).status;
  };
  assert.equal(await send(true), 503, '開いているのに部品が無い時は、捨てない');
  assert.equal(await send(false), 200, '閉じている時は、受けるだけ');
  assert.equal(await send(undefined), 200);
});

void test('the webhook uses the company\'s own signature check', async () => {
  const seen = [];
  const hook = createNoahAkiraWebhook({
    secret: 'fixture', verify: async (raw, headers) => { if (headers.get('x-mock-sign') !== 'ok') throw Error('bad'); },
    collect: () => ({ handleEvent: async (event) => { seen.push(event); } }),
  });
  const send = (sign) => hook(new Request('https://noah.test/api/noah/akira/webhook', { method: 'POST', headers: { 'x-mock-sign': sign }, body: '{"about":"pay"}' }));
  assert.equal((await send('no')).status, 400);
  assert.deepEqual(seen, []);
  assert.equal((await send('ok')).status, 200);
  assert.deepEqual(seen, [{ about: 'pay' }]);
});

void test('Stripe notices become the shared shape; anything else is dropped', () => {
  const read = (type, object, livemode = false) => readAkiraStripeNotice({ type, livemode, data: { object } });
  assert.deepEqual(read('checkout.session.completed', { client_reference_id: 'st-1' }), { kind: 'payment', livemode: false, statementId: 'st-1' });
  assert.deepEqual(read('payment_intent.succeeded', { metadata: { akira_statement: 'st-1' } }, true), { kind: 'payment', livemode: true, statementId: 'st-1' });
  assert.deepEqual(read('charge.dispute.closed', { id: 'dp_1' }), { kind: 'dispute_closed', livemode: false, disputeRef: 'dp_1' });
  for (const event of [null, 'x', {}, { type: 'payment_intent.succeeded' }]) assert.equal(readAkiraStripeNotice(event), null);
  assert.equal(read('checkout.session.completed', { metadata: { akira_purpose: 'method' } }), null);
  assert.equal(read('charge.refunded', { id: 'ch_1' }), null);
});

void test('the collection, payout and API files name no company-specific reference or endpoint', () => {
  for (const file of ['collect', 'payout', 'api', 'store']) {
    const text = readFileSync(new URL(`../lib/noah-akira-${file}.ts`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /CHECKOUT_SESSION_ID|\/v1\/|stripe-signature|['"^](?:cs|pi|cus|pm|tr|acct)_|AkiraStripe\b/, file);
  }
});
