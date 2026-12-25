// 決済の会社を差し替えられる形（W-noah-payments-2・R-noah-payments-02）。同じ流れを、Stripe の実装と、にせの会社の両方で通し、帳簿の行が同じ事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { fakeProvider, stripeWire } from './fixtures/noah/akira-provider.mjs';
import { createNoahAkiraCollect, createNoahAkiraWebhook } from '../lib/noah-akira-collect.ts';
import { createNoahAkiraPayout } from '../lib/noah-akira-payout.ts';
import { akiraStripe, readAkiraStripeNotice } from '../lib/noah-akira-stripe.ts';
import { akiraSameMoney } from '../lib/noah-akira-provider.ts';

const RULES = JSON.stringify({ takeBps: 0, pspBearer: 'creator', portDayOnly: false, payoutOpen: true });
const DAY = 86_400_000;
const viaStripe = () => { const wire = stripeWire(); return { provider: akiraStripe({ secretKey: 'sk_test_ProviderFixtureOnly', realm: 'test', origin: 'https://noah.test' }, wire.fetcher), state: wire.state, account: 'acct_creator' }; };
const viaFake = (options) => { const fake = fakeProvider(options); return { ...fake, account: 'mock-account-1' }; };

function world(t, side) {
  const f = akiraFixture(t, { rules: RULES, stripe: side.provider });
  f.sql.exec('CREATE TABLE sky_commerce_sellers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, account_id TEXT, created_at INTEGER NOT NULL)');
  f.sql.prepare("INSERT INTO sky_commerce_sellers VALUES ('s-1', 'creator', 'test', ?, 1)").run(side.account);
  const collect = createNoahAkiraCollect(f.store, side.provider, f.deps.now);
  const payout = createNoahAkiraPayout(f.store, { db: f.db, now: f.deps.now, uuid: f.deps.uuid, stripe: side.provider });
  return { f, collect, payout };
}
/** 1 人の作者に、その場の買い物を 1 つ。明細を返す。 */
async function sale({ f }, amountMinor = 8_000, reference = 'buy-1') {
  const [customer, methodRef] = f.stripe ?? ['cus_1', 'pm_1'];
  f.method('payer');
  f.sql.prepare("UPDATE noah_akira_people SET payer_ref=?, method_ref=? WHERE owner_id='payer'").run(customer, methodRef);
  const { line } = await f.store.addLine({ ownerId: 'payer', kind: 'purchase', amountMinor, reference, label: '見本', month: '2026-12', creatorOwnerId: 'creator', agentRef: 'agent-one', instant: true });
  const { statement } = await f.store.formStatement({ ownerId: 'payer', cause: 'instant', lineIds: [line.id] });
  return statement;
}
/** 帳簿の全部の行。会社ごとに違ってよいのは、会社の番号（provider_ref）だけなので、それは読まない。 */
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

void test('notices: repeated or out of order, they book once; a lost notice is found by asking the company', async (t) => {
  const side = viaFake(), w = world(t, side), statement = await sale(w);
  const paid = await w.collect.payNow('payer', statement.id);
  side.complete(paid.url.split('/').pop());
  const notice = { about: 'pay', ticket: statement.id };
  await w.collect.handleEvent(notice);
  await w.collect.handleEvent(notice);
  assert.equal(ledger(w.f).entries.filter((row) => row.kind === 'statement_paid').length, 1);
  // 終わりの知らせが先に、始まりの知らせが後に、2 回ずつ来る。
  side.state.disputes.set('claim-1', { id: 'claim-1', status: 'won', amountMinor: 8_000, paymentRef: null, statementId: statement.id, feeMinor: 0 });
  for (const closed of [true, false, true, false]) await w.collect.handleEvent({ about: 'claim', claim: 'claim-1', closed }).catch(() => null);
  const kinds = ledger(w.f).entries.map((row) => row.kind);
  assert.equal(kinds.filter((kind) => kind === 'dispute_open').length, 1);
  assert.equal(kinds.filter((kind) => kind === 'dispute_won').length, 1);
  assert.equal(w.f.balances()[`hold:dispute:${statement.id}`] ?? 0, 0);
  // 本物のお金の知らせは、試験の帳簿を動かさない。
  const before = ledger(w.f);
  await w.collect.handleEvent({ ...notice, real: true });
  assert.deepEqual(ledger(w.f), before);
  // 知らせが来なくても、運営の読み直し（collect.due）で決まる。
  const second = await sale(w, 900, 'buy-2'), open = await w.collect.payNow('payer', second.id);
  side.complete(open.url.split('/').pop());
  await w.collect.collectDue();
  assert.equal((await w.f.store.statementById(second.id)).state, 'paid');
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
