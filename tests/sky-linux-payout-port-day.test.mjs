// 専用 Linux の作者への送金を、寄港日の決まりの対象にする（審議の記録 noah-port-day の R-noah-port-day-03、W-noah-port-day-8）。
// お金の条件: 寄港日の外では送らない。同じ送金を 2 回・同時に頼んでも、送るのは 1 回。
// 1 か月に送る額は、その月に作者へ渡すと決まった額を超えない。決済の会社から返事が無い時は、送り直さず、結果を聞きに行く。
// 決済の会社へは、つながない（にせの口で受ける）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import { sha256Hex } from '../lib/rockstar-entitlement-claim.ts';
import { LINUX_PAYOUT_PORT_DAY_TEXT, LINUX_TRANSFER_RETRY_AFTER_MS, linuxStripeBilling } from '../lib/sky-linux-billing.ts';
import { linuxPaymentHandler } from '../lib/sky-linux-payment-handler.ts';
import { createLinuxWorkspace } from '../lib/sky-linux-service.ts';

const SEED = '0123456789abcdef'.repeat(4);
const terms = { schema: 'sky.linux-terms/1', version: 'fixture-only', currency: 'USD', baseMinor: 1600, cpuUnitMs: 1000, cpuUnitMinor: 1,
  includedCpuMs: 1000, monthlyCapMinor: 2000, graceDays: 3, leaseSeconds: 30, retentionDays: 90, termsUrl: 'https://example.com/test-only-terms' };
const runtimeBase = { SKY_LINUX_BILLING_ENABLED: 'true', SKY_PAYMENTS_MODE: 'test', SKY_STRIPE_SECRET_KEY: 'rk_test_Fixture',
  SKY_STRIPE_WEBHOOK_SECRET: 'whsec_Fixture', SKY_PAYMENT_ORIGIN: 'http://127.0.0.1:5198', SKY_LINUX_CUSTOMERS_JSON: JSON.stringify({ buyer: 'cus_Fixture' }) };
const AMOUNT = 1701;

class Statement {
  constructor(sqlite, sql, values = []) { Object.assign(this, { sqlite, sql, values }); }
  bind(...values) { return new Statement(this.sqlite, this.sql, values); }
  first() { return this.sqlite.prepare(this.sql).get(...this.values) ?? null; }
  all() { return { results: this.sqlite.prepare(this.sql).all(...this.values) }; }
  run() {
    const statement = this.sqlite.prepare(this.sql);
    if (statement.columns().length) return { results: statement.all(...this.values), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(statement.run(...this.values).changes) } };
  }
}

/** 寄港日の表に、今月の行を置く。inside は今日（UTC）から 48 時間。outside は、今日から 10 日はなれた日。 */
function portDayRow(sqlite, where) {
  const today = new Date();
  const date = today.getUTCDate();
  const day = where === 'inside' ? date : date <= 14 ? date + 10 : date - 10;
  sqlite.prepare('INSERT OR REPLACE INTO noah_port_days (month, day, announced_at) VALUES (?, ?, ?)').run(today.toISOString().slice(0, 7), day, Date.now());
}

async function fixture(t, { portDay = 'inside', allocations, state = 'paid', runtime = {} } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  applySourceSandboxSchema(sqlite);
  const db = {
    sqlite,
    prepare: (sql) => new Statement(sqlite, sql),
    batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => statement.run());
        sqlite.exec('COMMIT');
        return Promise.resolve(results);
      } catch (error) {
        sqlite.exec('ROLLBACK');
        return Promise.reject(error);
      }
    },
  };
  if (portDay) portDayRow(sqlite, portDay);
  const w = await createLinuxWorkspace('buyer', 'device', 'esim-order', terms, 'sandbox', Date.now() - 40 * 86_400_000);
  const invoiceId = `${w.id}:2026-10`;
  w.invoices.push({ id: invoiceId, period: '2026-10', contractDigest: w.contractDigest, baseMinor: 1600, computeMinor: 1, authorMinor: 100,
    amountMinor: AMOUNT, dueAt: Date.now() + 86_400_000, state, paymentSequence: 1, paymentRef: 'ch_Fixture', providerInvoiceId: 'in_Fixture',
    collectionUrl: null, collectionRequestedAt: Date.now(),
    allocations: allocations ?? [{ creatorId: 'creator', grossMinor: 100, commissionMinor: 10, payableMinor: 90, transferRef: null, transferRequestedAt: null, recoveryRequired: false }] });
  const key = `workspace:${await sha256Hex('buyer')}`;
  sqlite.prepare("INSERT INTO sky_linux_service_documents (id,owner_user_id,kind,revision,payload,updated_at) VALUES (?,?,'workspace',0,?,?)")
    .run(key, 'buyer', JSON.stringify(w), Date.now());
  for (const creator of new Set(w.invoices[0].allocations.map((a) => a.creatorId)))
    sqlite.prepare('INSERT INTO sky_commerce_sellers (id,user_id,mode,account_id,created_at) VALUES (?,?,?,?,?)')
      .run(`seller-${creator}`, creator, 'test', `acct_${creator}`, Date.now());

  // にせの決済の会社。送金は、冪等キーごとに 1 つだけ作る。
  const calls = [];
  const transfers = [];
  const byKey = new Map();
  const behavior = { transfer: 'ok', list: 'ok' };
  const charge = { id: 'ch_Fixture', payment_intent: 'pi_Fixture', amount: AMOUNT, paid: true, currency: 'usd', livemode: false,
    amount_refunded: state === 'reversed' ? AMOUNT : 0, refunded: state === 'reversed', disputed: false };
  const fetcher = async (input, init) => {
    const url = new URL(input);
    const parameters = new URLSearchParams(init.body ?? '');
    const headers = new Headers(init.headers);
    assert.equal(url.origin, 'https://api.stripe.com');
    assert.equal(headers.get('authorization'), 'Bearer rk_test_Fixture');
    calls.push({ method: init.method, path: url.pathname, parameters, search: url.searchParams, key: headers.get('idempotency-key') });
    if (init.method === 'GET' && url.pathname === '/v1/invoices/in_Fixture')
      return Response.json({ id: 'in_Fixture', customer: 'cus_Fixture', currency: 'usd', livemode: false, status: 'paid',
        metadata: { sky_linux_workspace: w.id, sky_linux_invoice: invoiceId, contract_digest: w.contractDigest },
        total: AMOUNT, amount_due: AMOUNT, amount_paid: AMOUNT, amount_remaining: 0, hosted_invoice_url: null,
        payments: { data: [{ status: 'paid', amount_paid: AMOUNT, payment: { type: 'payment_intent', payment_intent: 'pi_Fixture' } }], has_more: false } });
    if (init.method === 'GET' && url.pathname === '/v1/payment_intents/pi_Fixture')
      return Response.json({ id: 'pi_Fixture', customer: 'cus_Fixture', status: 'succeeded', amount_received: AMOUNT, currency: 'usd', livemode: false, latest_charge: charge });
    if (init.method === 'GET' && url.pathname === '/v1/charges/ch_Fixture') return Response.json(charge);
    if (init.method === 'GET' && /^\/v2\/core\/accounts\/acct_[A-Za-z0-9]+$/u.test(url.pathname))
      return Response.json({ id: url.pathname.split('/').at(-1), configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'active' } } } } } });
    if (init.method === 'POST' && url.pathname === '/v1/transfers') {
      const key = headers.get('idempotency-key');
      assert.match(key ?? '', /^sky-linux-transfer:[a-f0-9]{64}$/u);
      if (behavior.transfer === 'lost-before') throw new Error('network down before the provider');
      if (!byKey.has(key)) {
        const transfer = { id: `tr_${transfers.length + 1}`, object: 'transfer', amount: Number(parameters.get('amount')), currency: 'usd',
          destination: parameters.get('destination'), source_transaction: parameters.get('source_transaction'), livemode: false,
          reversed: false, amount_reversed: 0, transfer_group: parameters.get('transfer_group'),
          metadata: { sky_linux_invoice: parameters.get('metadata[sky_linux_invoice]'), creator_id: parameters.get('metadata[creator_id]') } };
        transfers.push(transfer);
        byKey.set(key, transfer);
      }
      if (behavior.transfer === 'lost-after') throw new Error('the answer was lost after the provider made the transfer');
      return Response.json(byKey.get(key));
    }
    if (init.method === 'GET' && url.pathname === '/v1/transfers') {
      if (behavior.list === 'down') throw new Error('provider unavailable');
      return Response.json({ object: 'list', has_more: false, data: transfers.filter((item) => item.transfer_group === url.searchParams.get('transfer_group')) });
    }
    if (init.method === 'POST' && /^\/v1\/transfers\/tr_[A-Za-z0-9]+\/reversals$/u.test(url.pathname))
      return Response.json({ amount: Number(parameters.get('amount')), currency: 'usd', transfer: url.pathname.split('/')[3] });
    throw new Error(`Unexpected provider request: ${init.method} ${url.pathname}`);
  };
  const handler = linuxPaymentHandler(db, { ...runtimeBase, NOAH_PORT_DAY_SEED: SEED, ...runtime }, fetcher);
  const doc = () => JSON.parse(sqlite.prepare('SELECT payload FROM sky_linux_service_documents WHERE id=?').get(key).payload);
  const edit = (mutate) => { const payload = doc(); mutate(payload); sqlite.prepare('UPDATE sky_linux_service_documents SET payload=? WHERE id=?').run(JSON.stringify(payload), key); };
  const allocation = (creator = 'creator') => doc().invoices[0].allocations.find((a) => a.creatorId === creator);
  const posts = () => calls.filter((call) => call.method === 'POST' && call.path === '/v1/transfers');
  const lookups = () => calls.filter((call) => call.method === 'GET' && call.path === '/v1/transfers');
  const webhook = (type) => {
    const raw = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, livemode: false, data: { object: { id: 'in_Fixture' } } });
    const timestamp = Math.floor(Date.now() / 1000);
    return handler.webhook(raw, `t=${String(timestamp)},v1=${createHmac('sha256', runtimeBase.SKY_STRIPE_WEBHOOK_SECRET).update(`${String(timestamp)}.${raw}`).digest('hex')}`);
  };
  return { db, sqlite, handler, invoiceId, calls, transfers, behavior, doc, edit, allocation, posts, lookups, webhook, w };
}

void test('port-day-8: outside the port day no transfer leaves through this path, and no request mark is left behind', async (t) => {
  for (const [name, options] of [
    ['a port day ten days away', { portDay: 'outside' }],
    ['no seed', { portDay: 'inside', runtime: { NOAH_PORT_DAY_SEED: undefined } }],
    ['a weak seed', { portDay: 'inside', runtime: { NOAH_PORT_DAY_SEED: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } }],
  ]) await t.test(name, async (child) => {
    const f = await fixture(child, options);
    for (let round = 0; round < 2; round += 1) await f.handler.reconcile('buyer', f.invoiceId, true);
    assert.deepEqual(await f.webhook('invoice.paid'), { received: true });
    assert.equal(f.posts().length, 0);
    assert.equal(f.lookups().length, 0);
    assert.equal(f.transfers.length, 0);
    assert.deepEqual([f.allocation().transferRef, f.allocation().transferRequestedAt], [null, null]);
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM sky_linux_service_receipts WHERE kind='transfer'").get().n, 0);
  });
  await t.test('the port day table is missing', async (child) => {
    const f = await fixture(child, { portDay: null });
    f.sqlite.exec('ALTER TABLE noah_port_days RENAME TO noah_port_days_away');
    await f.handler.reconcile('buyer', f.invoiceId, true);
    assert.equal(f.posts().length, 0);
    assert.equal(f.allocation().transferRequestedAt, null);
  });
});

void test('port-day-8: on the port day the creator is paid once; asking twice, or by webhook again, sends nothing more', async (t) => {
  const f = await fixture(t);
  const first = await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(first.i.allocations[0].transferRef, 'tr_1');
  assert.equal(f.posts().length, 1);
  assert.deepEqual([f.transfers[0].amount, f.transfers[0].destination, f.transfers[0].source_transaction], [90, 'acct_creator', 'ch_Fixture']);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  await f.webhook('invoice.paid');
  await f.webhook('invoice.updated');
  assert.equal(f.posts().length, 1);
  assert.equal(f.transfers.length, 1);
  assert.equal(f.allocation().transferRef, 'tr_1');
  // 本人の画面からの照合（payouts=false）は、送金を起こさない。
  const other = await fixture(t);
  await other.handler.reconcile('buyer', other.invoiceId, false);
  assert.equal(other.posts().length, 0);
});

void test('port-day-8: two requests at the same time send one transfer, and the month never pays more than the decided amount', async (t) => {
  const f = await fixture(t, { allocations: [
    { creatorId: 'creator', grossMinor: 100, commissionMinor: 10, payableMinor: 90, transferRef: null, transferRequestedAt: null, recoveryRequired: false },
    { creatorId: 'second', grossMinor: 50, commissionMinor: 5, payableMinor: 45, transferRef: null, transferRequestedAt: null, recoveryRequired: false },
  ] });
  const settled = await Promise.allSettled([
    f.handler.reconcile('buyer', f.invoiceId, true), f.handler.reconcile('buyer', f.invoiceId, true),
    f.webhook('invoice.paid'), f.handler.reconcile('buyer', f.invoiceId, true),
  ]);
  assert.ok(settled.some((result) => result.status === 'fulfilled'));
  // 落ちた呼び出しがあっても、もう一度流せば、残りが 1 回ずつ出る。
  await f.handler.reconcile('buyer', f.invoiceId, true).catch(() => undefined);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  for (const [creator, payable] of [['creator', 90], ['second', 45]]) {
    const sent = f.transfers.filter((item) => item.metadata.creator_id === creator);
    assert.equal(sent.length, 1, creator);
    assert.equal(sent[0].amount, payable);
    assert.equal(f.allocation(creator).transferRef, sent[0].id);
    // 提供元へ届いた頼みは、全部が同じ冪等キー（作者ごとに 1 つ）。
    assert.equal(new Set(f.posts().filter((call) => call.parameters.get('metadata[creator_id]') === creator).map((call) => call.key)).size, 1);
  }
  assert.equal(f.transfers.reduce((sum, item) => sum + item.amount, 0), 135);
});

void test('port-day-8: when the provider made the transfer but the answer was lost, the next run asks and records it; it does not send again', async (t) => {
  const f = await fixture(t);
  f.behavior.transfer = 'lost-after';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  assert.equal(f.transfers.length, 1);
  assert.equal(f.allocation().transferRef, null);
  assert.ok(f.allocation().transferRequestedAt > 0);
  f.behavior.transfer = 'ok';
  // 結果を聞けない間は、何も送らない。
  f.behavior.list = 'down';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  assert.equal(f.posts().length, 1);
  f.behavior.list = 'ok';
  const next = await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(next.i.allocations[0].transferRef, 'tr_1');
  assert.equal(f.posts().length, 1, '送ったのは、最初の 1 回だけ');
  assert.equal(f.lookups().length, 2);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.transfers.length, 1);
});

void test('port-day-8: when nothing reached the provider, the run waits, asks again, and only then asks once more with the same key; an old unknown request is never resent', async (t) => {
  const f = await fixture(t);
  f.behavior.transfer = 'lost-before';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  assert.equal(f.transfers.length, 0);
  f.behavior.transfer = 'ok';
  // すぐには送り直さない（前の頼みが、まだ動いている事があるため）。
  await f.handler.reconcile('buyer', f.invoiceId, true);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.posts().length, 1);
  assert.equal(f.lookups().length, 2);
  assert.equal(f.allocation().transferRef, null);
  // 決めた時間が過ぎて、提供元に無い事を確かめた後だけ、同じ冪等キーで、もう一度頼む。
  f.edit((w) => { w.invoices[0].allocations[0].transferRequestedAt = Date.now() - LINUX_TRANSFER_RETRY_AFTER_MS - 1_000; });
  const retried = await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(retried.i.allocations[0].transferRef, 'tr_1');
  assert.equal(f.posts().length, 2);
  assert.equal(new Set(f.posts().map((call) => call.key)).size, 1);
  assert.equal(f.transfers.length, 1);

  // 20 時間より前の、結果が分からない頼みは、自動では送らない（人が照合する）。
  const old = await fixture(t);
  old.edit((w) => { w.invoices[0].allocations[0].transferRequestedAt = Date.now() - 21 * 3_600_000; });
  await assert.rejects(old.handler.reconcile('buyer', old.invoiceId, true), /結果不明の古い送金/u);
  assert.equal(old.posts().length, 0);
  assert.equal(old.lookups().length, 1);

  // 提供元にある送金が、精算と合わない時は、記録せずに止める。
  const odd = await fixture(t);
  odd.edit((w) => { w.invoices[0].allocations[0].transferRequestedAt = Date.now() - 60_000; });
  odd.transfers.push({ id: 'tr_9', amount: 91, currency: 'usd', destination: 'acct_creator', source_transaction: 'ch_Fixture', livemode: false,
    reversed: false, amount_reversed: 0, transfer_group: `sky_linux_${odd.w.id}`, metadata: { sky_linux_invoice: odd.invoiceId, creator_id: 'creator' } });
  await assert.rejects(odd.handler.reconcile('buyer', odd.invoiceId, true), /精算と一致しません/u);
  assert.equal(odd.posts().length, 0);
  assert.equal(odd.allocation().transferRef, null);
});

void test('port-day-8 with fees-2: the 0% part of a user Agent is never sent on this path, also on the port day', async (t) => {
  const f = await fixture(t, { allocations: [
    { creatorId: 'creator', grossMinor: 300, commissionMinor: 20, payableMinor: 280, transferRef: null, transferRequestedAt: null, recoveryRequired: false, zeroTakeMinor: 100 },
    { creatorId: 'agentonly', grossMinor: 100, commissionMinor: 0, payableMinor: 100, transferRef: null, transferRequestedAt: null, recoveryRequired: false, zeroTakeMinor: 100 },
  ] });
  await f.handler.reconcile('buyer', f.invoiceId, true);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual(f.transfers.map((item) => [item.metadata.creator_id, item.amount]), [['creator', 180]]);
  assert.deepEqual([f.allocation('agentonly').transferRef, f.allocation('agentonly').transferRequestedAt], [null, null]);
  // 会社の取り分が 0% の分を、会社が実費を払って送った行は 0。
  assert.equal(f.transfers.filter((item) => item.metadata.creator_id === 'agentonly').length, 0);
});

void test('fees-2: an invoice with a 0% part is never collected on Stripe: no mark, no provider request, and the invoice stays open', async (t) => {
  const open = (zeroTakeMinor) => ({ state: 'open', allocations: [{ creatorId: 'creator', grossMinor: 300, commissionMinor: zeroTakeMinor ? 20 : 30,
    payableMinor: zeroTakeMinor ? 280 : 270, transferRef: null, transferRequestedAt: null, recoveryRequired: false, ...(zeroTakeMinor ? { zeroTakeMinor } : {}) }] });
  const f = await fixture(t, open(100));
  for (const providerInvoiceId of [null, 'in_Fixture']) {
    f.edit((w) => { Object.assign(w.invoices[0], { providerInvoiceId, collectionRequestedAt: null, paymentRef: null }); });
    const before = JSON.stringify(f.doc());
    const settled = await Promise.allSettled([f.handler.collect('buyer', f.invoiceId), f.handler.collect('buyer', f.invoiceId)]);
    for (const result of settled) {
      assert.equal(result.status, 'rejected');
      assert.equal(result.reason.status, 409);
      assert.match(result.reason.message, /この決済（Stripe）では集金できません/u);
    }
    assert.equal(JSON.stringify(f.doc()), before);
  }
  assert.equal(f.calls.length, 0, '提供元へ何も送らない（会社が実費を払う行が 0）');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM sky_linux_service_receipts').get().n, 0);
  // 集金の部品だけを呼んでも、同じに止まる。
  let calls = 0;
  const adapter = linuxStripeBilling({ secretKey: 'rk_test_Fixture', mode: 'test', customerId: 'cus_Fixture' }, async () => { calls += 1; throw new Error('No provider request allowed'); });
  await assert.rejects(adapter.prepare(f.doc(), f.doc().invoices[0]), (error) => error.status === 409);
  assert.equal(calls, 0);
  // Tool だけの請求書は、今までどおり、提供元へ頼みに行く。
  const tool = await fixture(t, open(0));
  await tool.handler.collect('buyer', tool.invoiceId).catch(() => undefined);
  assert.ok(tool.calls.length > 0);
});

void test('port-day-8: taking a transfer back after the payment was reversed does not wait for the port day', async (t) => {
  const f = await fixture(t, { portDay: 'outside', state: 'reversed', allocations: [
    { creatorId: 'creator', grossMinor: 100, commissionMinor: 10, payableMinor: 90, transferRef: 'tr_1', transferRequestedAt: Date.now() - 86_400_000, recoveryRequired: true },
  ] });
  await f.handler.reconcile('buyer', f.invoiceId, true);
  const reversals = f.calls.filter((call) => call.method === 'POST' && call.path === '/v1/transfers/tr_1/reversals');
  assert.equal(reversals.length, 1);
  assert.equal(reversals[0].parameters.get('amount'), '90');
  assert.equal(f.allocation().recoveryRequired, false);
  assert.equal(f.posts().length, 0);
});

void test('port-day-8: the transfer part itself refuses before any provider request when the port day is closed', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; throw new Error('No provider request allowed'); };
  const closed = async () => ({ message: `${LINUX_PAYOUT_PORT_DAY_TEXT}次の寄港日は、開く 72 時間前に知らせます。`, status: 409 });
  const adapter = linuxStripeBilling({ secretKey: 'rk_test_Fixture', mode: 'test', customerId: 'cus_Fixture' }, fetcher, closed);
  const invoice = { id: 'w:2026-10', state: 'paid', paymentRef: 'ch_Fixture',
    allocations: [{ creatorId: 'creator', payableMinor: 90, transferRef: null, transferRequestedAt: Date.now(), recoveryRequired: false }] };
  await assert.rejects(adapter.transfer({ id: 'w', contractDigest: 'a'.repeat(64) }, invoice, 'creator', 'acct_Fixture'),
    (error) => error.status === 409 && error.message.startsWith(LINUX_PAYOUT_PORT_DAY_TEXT));
  assert.equal(calls, 0);
});

void test('port-day-8: with the billing gate closed, the entry answers exactly as before and reads nothing', () => {
  const untouched = { prepare() { throw new Error('閉じている時は、DB を読まない'); }, batch() { throw new Error('閉じている時は、DB を読まない'); } };
  for (const runtime of [{}, { ...runtimeBase, SKY_LINUX_BILLING_ENABLED: 'false', NOAH_PORT_DAY_SEED: SEED }, { NOAH_PORT_DAY_SEED: SEED }])
    assert.throws(() => linuxPaymentHandler(untouched, runtime), (error) => error.message === '月次決済はまだ準備中です。' && error.status === 503);
});
