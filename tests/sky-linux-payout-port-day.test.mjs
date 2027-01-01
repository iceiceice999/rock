// 専用 Linux の作者への送金を、寄港日の決まりの対象にする（審議の記録 noah-port-day の R-noah-port-day-03、W-noah-port-day-8）。
// お金の条件: 寄港日の外では送らない。同じ送金を 2 回・同時に頼んでも、送るのは 1 回。
// 1 か月に送る額は、その月に作者へ渡すと決まった額を超えない。決済の会社から返事が無い時は、送り直さず、結果を聞きに行く。
// 決済の会社へは、つながない（にせの口で受ける）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import { sha256Hex } from '../lib/rockstar-entitlement-claim.ts';
import { LINUX_PAYOUT_CRON, LINUX_PAYOUT_LAST_CALL_MS, LINUX_PAYOUT_PORT_DAY_TEXT, LINUX_PAYOUT_RUN_MS, LINUX_TRANSFER_RETRY_AFTER_MS, linuxStripeBilling } from '../lib/sky-linux-billing.ts';
import { linuxPaymentHandler } from '../lib/sky-linux-payment-handler.ts';
import { createLinuxWorkspace, linuxTransferRenewable } from '../lib/sky-linux-service.ts';
import worker, { closeLinuxBillingMonths, payLinuxCreators } from '../services/sky-linux-service/src/worker.ts';

const SEED = '0123456789abcdef'.repeat(4);
const terms = { schema: 'sky.linux-terms/1', version: 'fixture-only', currency: 'USD', baseMinor: 1600, cpuUnitMs: 1000, cpuUnitMinor: 1,
  includedCpuMs: 1000, monthlyCapMinor: 2000, graceDays: 3, leaseSeconds: 30, retentionDays: 90, termsUrl: 'https://example.com/test-only-terms' };
const runtimeBase = { SKY_LINUX_BILLING_ENABLED: 'true', SKY_PAYMENTS_MODE: 'test', SKY_STRIPE_SECRET_KEY: 'rk_test_Fixture',
  SKY_STRIPE_WEBHOOK_SECRET: 'whsec_Fixture', SKY_PAYMENT_ORIGIN: 'http://127.0.0.1:5198', SKY_LINUX_CUSTOMERS_JSON: JSON.stringify({ buyer: 'cus_Fixture' }) };
const AMOUNT = 1701;

// 1日は「寄港日なし」の印。実行日のUTC日付を使うと毎月1日に「開いている」試験が閉じてしまう。
// 表の作成と判定が同じ時刻を見るよう、テストの Date だけを候補日の正午に固定する。
const nativeDate = Date;
test.beforeEach((t) => {
  if (Date !== nativeDate) return; // 子テストは親の時計を使う。
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 10, 12) });
});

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
  const hooks = { afterBatch: null };
  const db = {
    sqlite,
    prepare: (sql) => new Statement(sqlite, sql),
    batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => statement.run());
        sqlite.exec('COMMIT');
        hooks.afterBatch?.();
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
  const reversals = [];
  const byKey = new Map();
  const behavior = { transfer: 'ok', list: 'ok', account: {} };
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
      return Response.json({ id: url.pathname.split('/').at(-1), configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: behavior.account[url.pathname.split('/').at(-1)] ?? 'active' } } } } } });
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
    if (init.method === 'POST' && /^\/v1\/transfers\/tr_[A-Za-z0-9]+\/reversals$/u.test(url.pathname)) {
      const reversal = { amount: Number(parameters.get('amount')), currency: 'usd', transfer: url.pathname.split('/')[3] };
      reversals.push(reversal);
      return Response.json(reversal);
    }
    throw new Error(`Unexpected provider request: ${init.method} ${url.pathname}`);
  };
  const handler = linuxPaymentHandler(db, { ...runtimeBase, NOAH_PORT_DAY_SEED: SEED, ...runtime }, fetcher);
  const doc = () => JSON.parse(sqlite.prepare('SELECT payload FROM sky_linux_service_documents WHERE id=?').get(key).payload);
  const edit = (mutate) => { const payload = doc(); mutate(payload); sqlite.prepare('UPDATE sky_linux_service_documents SET payload=? WHERE id=?').run(JSON.stringify(payload), key); };
  const allocation = (creator = 'creator') => doc().invoices[0].allocations.find((a) => a.creatorId === creator);
  const posts = () => calls.filter((call) => call.method === 'POST' && call.path === '/v1/transfers');
  const lookups = () => calls.filter((call) => call.method === 'GET' && call.path === '/v1/transfers');
  const webhook = (type, object = { id: 'in_Fixture' }) => {
    const raw = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, livemode: false, data: { object } });
    const timestamp = Math.floor(Date.now() / 1000);
    return handler.webhook(raw, `t=${String(timestamp)},v1=${createHmac('sha256', runtimeBase.SKY_STRIPE_WEBHOOK_SECRET).update(`${String(timestamp)}.${raw}`).digest('hex')}`);
  };
  return { db, sqlite, hooks, handler, invoiceId, calls, transfers, reversals, charge, behavior, fetcher, key, doc, edit, allocation, posts, lookups, webhook, w };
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

void test('port-day-8: day 1 means no port day even during the first day of the month', async (t) => {
  t.mock.timers.setTime(Date.UTC(2027, 0, 1, 6));
  const f = await fixture(t, { portDay: null });
  f.sqlite.prepare('INSERT INTO noah_port_days (month, day, announced_at) VALUES (?, 1, ?)').run('2027-01', Date.now());
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.posts().length, 0);
  assert.equal(f.allocation().transferRequestedAt, null);
  assert.equal(f.transfers.length, 0);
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

  // 20 時間より前の、結果が分からない頼みは、自動では送らない（次の寄港日に、提供元に無い事を確かめてから進む）。
  const old = await fixture(t);
  old.edit((w) => { w.invoices[0].allocations[0].transferRequestedAt = Date.now() - 21 * 3_600_000; });
  await assert.rejects(old.handler.reconcile('buyer', old.invoiceId, true), /次の寄港日に確かめてから進めます/u);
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

// ---- 見直しで見つかった、返事の無い送金・残る印・1 人の失敗（W-noah-port-day-8 のお金の条件）----

const twoCreators = () => [
  { creatorId: 'creator', grossMinor: 100, commissionMinor: 10, payableMinor: 90, transferRef: null, transferRequestedAt: null, recoveryRequired: false },
  { creatorId: 'second', grossMinor: 50, commissionMinor: 5, payableMinor: 45, transferRef: null, transferRequestedAt: null, recoveryRequired: false },
];
const sentTo = (f, creator) => f.transfers.filter((item) => item.metadata.creator_id === creator);
/** 前の寄港日に付いた印にする（32 日前。必ず前の月より前になる）。 */
const markLastPortDay = (f, creators = ['creator']) => f.edit((w) => {
  const at = Date.now() - 32 * 86_400_000;
  for (const a of w.invoices[0].allocations) if (creators.includes(a.creatorId) && a.transferRequestedAt) {
    a.transferRequestedAt = at;
    if (a.transferKeyPeriod) a.transferKeyPeriod = new Date(at).toISOString().slice(0, 7);
  }
});

void test('port-day-8: a transfer whose answer was lost is asked for outside the port day too, and recorded without sending', async (t) => {
  const f = await fixture(t);
  f.behavior.transfer = 'lost-after';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  f.behavior.transfer = 'ok';
  portDayRow(f.sqlite, 'outside');
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.lookups().length, 1);
  assert.equal(f.allocation().transferRef, 'tr_1');
  assert.equal(f.allocation().recoveryRequired, false);
  assert.equal(f.posts().length, 1, '寄港日の外では、新しく頼まない');
  // 記録した後の返金は、寄港日を待たずに、送った額だけを 1 回取り消す。
  Object.assign(f.charge, { refunded: true, amount_refunded: AMOUNT });
  await f.webhook('charge.refunded', { id: 'ch_Fixture' });
  await f.webhook('charge.refunded', { id: 'ch_Fixture' });
  assert.deepEqual(f.reversals, [{ amount: 90, currency: 'usd', transfer: 'tr_1' }]);
  assert.equal(f.allocation().recoveryRequired, false);
});

void test('port-day-8: when the payment is refunded before the lost answer was found, the transfer is found, recorded and taken back', async (t) => {
  const f = await fixture(t);
  f.behavior.transfer = 'lost-after';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  f.behavior.transfer = 'ok';
  portDayRow(f.sqlite, 'outside');
  Object.assign(f.charge, { refunded: true, amount_refunded: AMOUNT });
  // 提供元へ聞けない間は、取り消しも、新しい送金も出さない。
  f.behavior.list = 'down';
  await assert.rejects(f.webhook('charge.refunded', { id: 'ch_Fixture' }));
  assert.equal(f.doc().invoices[0].state, 'reversed');
  assert.equal(f.reversals.length, 0);
  f.behavior.list = 'ok';
  await f.webhook('charge.refunded', { id: 'ch_Fixture' });
  assert.deepEqual(f.reversals, [{ amount: 90, currency: 'usd', transfer: 'tr_1' }]);
  assert.deepEqual([f.allocation().transferRef, f.allocation().recoveryRequired], ['tr_1', false]);
  // 次の寄港日に流しても、もう一度送る事も、もう一度取り消す事も無い。
  portDayRow(f.sqlite, 'inside');
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual([f.posts().length, f.transfers.length, f.reversals.length], [1, 1, 1]);
  // 提供元に何も無い時は、返金の後に、送金も取り消しも出さない。
  const none = await fixture(t);
  none.behavior.transfer = 'lost-before';
  await assert.rejects(none.handler.reconcile('buyer', none.invoiceId, true));
  none.behavior.transfer = 'ok';
  Object.assign(none.charge, { refunded: true, amount_refunded: AMOUNT });
  await none.webhook('charge.refunded', { id: 'ch_Fixture' });
  markLastPortDay(none);
  await none.handler.reconcile('buyer', none.invoiceId, true);
  assert.deepEqual([none.posts().length, none.transfers.length, none.reversals.length], [1, 0, 0]);
});

void test('port-day-8: a creator whose account is not active gets no request mark and does not stop the next creator; once fixed, the creator is paid once', async (t) => {
  const f = await fixture(t, { allocations: twoCreators() });
  f.behavior.account.acct_creator = 'inactive';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true), /受取能力が有効ではありません/u);
  assert.equal(f.allocation('creator').transferRequestedAt, null);
  assert.deepEqual([sentTo(f, 'creator').length, sentTo(f, 'second').length], [0, 1]);
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true), /受取能力が有効ではありません/u);
  assert.deepEqual([sentTo(f, 'creator').length, sentTo(f, 'second').length], [0, 1]);
  f.behavior.account.acct_creator = 'active';
  await f.handler.reconcile('buyer', f.invoiceId, true);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual([sentTo(f, 'creator').map((item) => item.amount), sentTo(f, 'second').map((item) => item.amount)], [[90], [45]]);
  // 入金が返金になっていた時も、印は付かない。
  const refunded = await fixture(t);
  Object.assign(refunded.charge, { disputed: true });
  await refunded.handler.reconcile('buyer', refunded.invoiceId, true);
  assert.deepEqual([refunded.allocation().transferRequestedAt, refunded.posts().length], [null, 0]);
});

void test('port-day-8: when the port day closes right after the mark, nothing is sent; on the next port day a new key is used once, also with four requests at once', async (t) => {
  const f = await fixture(t, { allocations: twoCreators() });
  let batches = 0;
  f.hooks.afterBatch = () => { batches += 1; if (batches === 1) portDayRow(f.sqlite, 'outside'); };
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true), (error) => error.status === 409 && error.message.startsWith(LINUX_PAYOUT_PORT_DAY_TEXT));
  f.hooks.afterBatch = null;
  assert.equal(f.posts().length, 0, '頼む直前にも寄港日を確かめる。外では送らない');
  assert.ok(f.allocation('creator').transferRequestedAt > 0);
  assert.equal(f.allocation('second').transferRequestedAt, null);
  // 寄港日の外では、古い印も、そのまま（聞くだけ）。
  markLastPortDay(f);
  const old = f.allocation('creator');
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual(f.allocation('creator'), old);
  // 次の寄港日。
  portDayRow(f.sqlite, 'inside');
  await Promise.allSettled([1, 2, 3, 4].map(() => f.handler.reconcile('buyer', f.invoiceId, true)));
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual([sentTo(f, 'creator').map((item) => item.amount), sentTo(f, 'second').map((item) => item.amount)], [[90], [45]]);
  assert.equal(f.allocation('creator').transferKeyPeriod, new Date().toISOString().slice(0, 7));
  assert.equal(new Set(f.posts().filter((call) => call.parameters.get('metadata[creator_id]') === 'creator').map((call) => call.key)).size, 1);
});

void test('port-day-8: the key changes only for the next port day, after the provider says there is no transfer; an existing transfer is only recorded', async (t) => {
  const f = await fixture(t);
  // 2 つの月の 10 日から、それぞれ 48 時間の寄港日。
  const today = new Date();
  const opens = [0, 1].map((step) => Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + step, 10));
  for (const at of opens)
    f.sqlite.prepare('INSERT OR REPLACE INTO noah_port_days (month, day, announced_at) VALUES (?, 10, 1)').run(new Date(at).toISOString().slice(0, 7));
  let clock = opens[0] + 3_600_000;
  const time = t.mock.method(Date, 'now', () => clock);
  f.behavior.transfer = 'lost-before';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  // 24 時間を過ぎても、同じ寄港日の中では、新しいキーを作らず、次の寄港日まで待つ。
  clock = opens[0] + 30 * 3_600_000;
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true), /次の寄港日に確かめてから進めます/u);
  assert.equal(f.posts().length, 1);
  clock = opens[1] + 3_600_000;
  // 聞けない時は、頼まない。
  f.behavior.list = 'down';
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  assert.equal(f.posts().length, 1);
  f.behavior.list = 'ok';
  // 新しいキーの頼みも届かなかった時、同じ寄港日の中の頼み直しは、同じ新しいキー。
  await assert.rejects(f.handler.reconcile('buyer', f.invoiceId, true));
  f.behavior.transfer = 'ok';
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.posts().length, 2, '10 分（候補）が過ぎるまでは、待つ');
  clock += LINUX_TRANSFER_RETRY_AFTER_MS + 1_000;
  await f.handler.reconcile('buyer', f.invoiceId, true);
  const keys = f.posts().map((call) => call.key);
  assert.equal(keys.length, 3);
  assert.notEqual(keys[0], keys[1]);
  assert.equal(keys[1], keys[2]);
  assert.equal(f.transfers.length, 1);
  time.mock.restore();
  // 提供元に「ある」時は、次の寄港日でも、記録するだけ。
  const found = await fixture(t);
  found.behavior.transfer = 'lost-after';
  await assert.rejects(found.handler.reconcile('buyer', found.invoiceId, true));
  found.behavior.transfer = 'ok';
  markLastPortDay(found);
  await found.handler.reconcile('buyer', found.invoiceId, true);
  assert.deepEqual([found.posts().length, found.transfers.length, found.allocation().transferRef], [1, 1, 'tr_1']);
});

void test('port-day-8: with little time left on the port day no new mark is made, and the renewal rule needs both 24 hours and another month', async (t) => {
  const f = await fixture(t);
  // 今月 10 日から 48 時間の寄港日。終わりの少し前の時刻で流す。
  const today = new Date();
  const closesAt = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 12);
  f.sqlite.prepare('INSERT OR REPLACE INTO noah_port_days (month, day, announced_at) VALUES (?, 10, 1)').run(today.toISOString().slice(0, 7));
  let clock = closesAt - LINUX_PAYOUT_LAST_CALL_MS + 1;
  t.mock.method(Date, 'now', () => clock);
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.deepEqual([f.allocation().transferRequestedAt, f.posts().length], [null, 0]);
  clock = closesAt - LINUX_PAYOUT_LAST_CALL_MS - 60_000;
  await f.handler.reconcile('buyer', f.invoiceId, true);
  assert.equal(f.allocation().transferRef, 'tr_1');
  const day = 86_400_000;
  const at = Date.UTC(2026, 10, 24);
  const mark = (transferRequestedAt, transferRef = null) => ({ transferRequestedAt, transferRef });
  assert.equal(linuxTransferRenewable(mark(at), at + 47 * 3_600_000), false, '同じ寄港日の中');
  assert.equal(linuxTransferRenewable(mark(Date.UTC(2026, 10, 30, 12)), Date.UTC(2026, 11, 1, 11)), false, '24 時間より前');
  assert.equal(linuxTransferRenewable(mark(at), at + 12 * day), true);
  assert.equal(linuxTransferRenewable(mark(at, 'tr_1'), at + 12 * day), false);
  assert.equal(linuxTransferRenewable(mark(null), at), false);
  assert.equal(linuxTransferRenewable(mark(at + 40 * day), at), false);
});

// ---- 寄港日の中の、送金の回（毎日の月締めの 100 契約の上限と、別に動く）と、書かない確かめ ----

/** 毎日の処理と送金の回は、決済の会社へ、global の fetch でつなぐ。試験の間だけ、にせの口に替える。 */
function useFetch(t, fetcher) {
  const real = globalThis.fetch;
  globalThis.fetch = fetcher;
  t.after(() => { globalThis.fetch = real; });
}
const envOf = (f, extra = {}) => ({ DB: f.db, SKY_LINUX_SERVICE_ENABLED: 'true', ...runtimeBase, NOAH_PORT_DAY_SEED: SEED, ...extra });

/** 入金済みで、まだ送っていない請求書を持つ契約を、あと n 件足す（それぞれ別の利用者。決済の会社の記録も足す）。 */
async function manyContracts(f, n) {
  const customers = { buyer: 'cus_Fixture' };
  const invoices = new Map();
  for (let k = 0; k < n; k += 1) {
    const owner = `buyer${String(k)}`;
    customers[owner] = `cus_${String(k)}`;
    const w = f.doc();
    Object.assign(w, { id: crypto.randomUUID(), ownerId: owner });
    const id = `${w.id}:2026-10`;
    Object.assign(w.invoices[0], { id, providerInvoiceId: `in_${String(k)}`, paymentRef: `ch_${String(k)}` });
    invoices.set(String(k), { w, id });
    f.sqlite.prepare("INSERT INTO sky_linux_service_documents (id,owner_user_id,kind,revision,payload,updated_at) VALUES (?,?,'workspace',0,?,?)")
      .run(`workspace:${await sha256Hex(owner)}`, owner, JSON.stringify(w), k + 1);
  }
  const fetcher = async (input, init) => {
    const url = new URL(input);
    const match = /^\/v1\/(invoices\/in|payment_intents\/pi|charges\/ch)_(\d+)$/u.exec(url.pathname);
    if (init.method !== 'GET' || !match) return f.fetcher(input, init);
    const [, kind, k] = match;
    const { w, id } = invoices.get(k);
    const charge = { ...f.charge, id: `ch_${k}`, payment_intent: `pi_${k}` };
    if (kind.startsWith('charges')) return Response.json(charge);
    if (kind.startsWith('payment')) return Response.json({ id: `pi_${k}`, customer: `cus_${k}`, status: 'succeeded', amount_received: AMOUNT, currency: 'usd', livemode: false, latest_charge: charge });
    return Response.json({ id: `in_${k}`, customer: `cus_${k}`, currency: 'usd', livemode: false, status: 'paid',
      metadata: { sky_linux_workspace: w.id, sky_linux_invoice: id, contract_digest: w.contractDigest },
      total: AMOUNT, amount_due: AMOUNT, amount_paid: AMOUNT, amount_remaining: 0, hosted_invoice_url: null,
      payments: { data: [{ status: 'paid', amount_paid: AMOUNT, payment: { type: 'payment_intent', payment_intent: `pi_${k}` } }], has_more: false } });
  };
  return { fetcher, env: envOf(f, { SKY_LINUX_CUSTOMERS_JSON: JSON.stringify(customers) }) };
}

void test('port-day-8: the payout run on the port day is not limited to 100 contracts, pays each once, and outside the port day it only reads', async (t) => {
  const f = await fixture(t, { portDay: 'outside' });
  const { fetcher, env } = await manyContracts(f, 120);
  useFetch(t, fetcher);
  const before = f.sqlite.prepare('SELECT id,revision,updated_at,payload FROM sky_linux_service_documents ORDER BY id').all();
  assert.deepEqual(await payLinuxCreators(env), { open: false, done: 0, held: 0, left: 0 });
  assert.equal(f.calls.length, 0);
  assert.deepEqual(f.sqlite.prepare('SELECT id,revision,updated_at,payload FROM sky_linux_service_documents ORDER BY id').all(), before);
  portDayRow(f.sqlite, 'inside');
  assert.deepEqual(await payLinuxCreators(env), { open: true, done: 121, held: 0, left: 0 });
  assert.equal(f.transfers.length, 121);
  assert.equal(new Set(f.transfers.map((item) => item.metadata.sky_linux_invoice)).size, 121);
  // 送り終わった後の回は、選ぶ請求書が 0。
  assert.deepEqual(await payLinuxCreators(env), { open: true, done: 0, held: 0, left: 0 });
  assert.equal(f.transfers.length, 121);
});

void test('port-day-8: a payout run stops at its time limit and the next one goes on; a stuck invoice moves behind the others', async (t) => {
  const f = await fixture(t);
  const { fetcher, env } = await manyContracts(f, 5);
  let clock = Date.now();
  // 時計を読むたびに、上限の 6 分の 1 の時間が過ぎる。
  const slow = () => { const at = clock; clock += LINUX_PAYOUT_RUN_MS / 6; return at; };
  let failing = true;
  useFetch(t, async (input, init) => {
    if (failing && String(input).includes('/v1/invoices/in_0')) throw new Error('this one is stuck');
    return fetcher(input, init);
  });
  const first = await payLinuxCreators(env, slow);
  assert.equal(first.open, true);
  assert.equal(first.held, 1);
  assert.ok(first.left > 0, JSON.stringify(first));
  const sent = f.transfers.length;
  assert.equal(first.done, sent);
  const second = await payLinuxCreators(env);
  assert.deepEqual([second.held, second.left], [1, 0]);
  assert.equal(f.transfers.length, 5, '止まった 1 件のほかは、全部送った');
  failing = false;
  assert.deepEqual(await payLinuxCreators(env), { open: true, done: 1, held: 0, left: 0 });
  assert.equal(f.transfers.length, 6);
  // 2 つの回が同じ時に動いても、1 回だけ。
  const twice = await fixture(t);
  globalThis.fetch = twice.fetcher;
  await Promise.all([payLinuxCreators(envOf(twice)), payLinuxCreators(envOf(twice))]);
  await payLinuxCreators(envOf(twice));
  assert.equal(twice.transfers.length, 1);
});

void test('port-day-8: a stuck invoice at the head of the line does not hold the later ones when every run has time for one invoice only', async (t) => {
  const f = await fixture(t);
  const { fetcher, env } = await manyContracts(f, 3);
  // 並びの先頭（updated_at が一番古い in_0）だけが、いつも止まる。
  useFetch(t, async (input, init) => {
    if (String(input).includes('/v1/invoices/in_0')) throw new Error('this one is stuck');
    return fetcher(input, init);
  });
  // 1 つの請求書を回すたびに、上限の時間が過ぎる時計。1 回の回で、回すのは 1 件だけ。
  const oneOnly = () => { const start = Date.now(); let reads = 0; return () => { reads += 1; return reads <= 2 ? start : start + LINUX_PAYOUT_RUN_MS; }; };
  const runs = [];
  for (let round = 0; round < 4; round += 1) runs.push(await payLinuxCreators(env, oneOnly()));
  assert.deepEqual(runs.map((run) => [run.done, run.held]), [[0, 1], [1, 0], [1, 0], [1, 0]]);
  assert.equal(f.transfers.length, 3, '止まった 1 件のほかは、全部送った');
});

void test('port-day-8: when the book refuses the result because of another write, the same run writes it again; the transfer stays one', async (t) => {
  for (const failures of [1, 4, 5]) await t.test(`refused ${String(failures)} times`, async (child) => {
    const f = await fixture(child);
    const batch = f.db.batch.bind(f.db);
    let refused = 0;
    f.db.batch = (statements) => {
      if (refused < failures && /transferRef\\*":\\*"tr_/u.test(JSON.stringify(statements.map((item) => item.values)))) {
        refused += 1;
        return Promise.reject(new Error('another write came first'));
      }
      return batch(statements);
    };
    const run = f.handler.reconcile('buyer', f.invoiceId, true);
    if (failures < 5) await run;
    else await assert.rejects(run, /another write came first/u);
    assert.equal(refused, failures);
    assert.equal(f.allocation().transferRef, failures < 5 ? 'tr_1' : null);
    // 書き切れなかった時も、次の回は、聞いて記録するだけ。
    await f.handler.reconcile('buyer', f.invoiceId, true);
    assert.equal(f.allocation().transferRef, 'tr_1');
    assert.deepEqual([f.transfers.length, f.posts().length], [1, 1]);
  });
});

void test('port-day-8: this path never decides or writes the port day; without a kept row it stays closed, also on the day the seed gives', async (t) => {
  const f = await fixture(t, { portDay: null });
  useFetch(t, f.fetcher);
  const today = new Date();
  const month = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1);
  let clock = month;
  t.mock.method(Date, 'now', () => clock);
  for (; clock < month + 28 * 86_400_000; clock += 86_400_000) {
    await f.handler.reconcile('buyer', f.invoiceId, true);
    assert.equal((await payLinuxCreators(envOf(f))).open, false);
  }
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM noah_port_days').get().n, 0);
  assert.equal(f.posts().length, 0);
  assert.equal(f.allocation().transferRequestedAt, null);
});

void test('port-day-8: the hourly signal runs only the payout, the daily one runs the month close, and the closed gates read nothing', async (t) => {
  const config = readFileSync(new URL('../services/sky-linux-service/wrangler.example.jsonc', import.meta.url), 'utf8');
  const crons = JSON.parse(/"crons": (\[[^\]]*\])/u.exec(config)[1]);
  assert.deepEqual(crons, ['15 0 * * *', LINUX_PAYOUT_CRON]);
  assert.match(config, /"SKY_LINUX_BILLING_ENABLED": "false"/u);
  const untouched = { prepare() { throw new Error('閉じている時は、DB を読まない'); }, batch() { throw new Error('閉じている時は、DB を読まない'); } };
  for (const extra of [{ SKY_LINUX_BILLING_ENABLED: 'false' }, { SKY_LINUX_BILLING_ENABLED: undefined }, { SKY_LINUX_SERVICE_ENABLED: undefined }]) {
    const env = { DB: untouched, SKY_LINUX_SERVICE_ENABLED: 'true', ...runtimeBase, NOAH_PORT_DAY_SEED: SEED, ...extra };
    assert.deepEqual(await payLinuxCreators(env), { open: false, done: 0, held: 0, left: 0 });
    assert.deepEqual(await closeLinuxBillingMonths(env), { processed: 0, held: 0 });
  }
  const f = await fixture(t);
  useFetch(t, f.fetcher);
  const waits = [];
  await worker.scheduled({ cron: LINUX_PAYOUT_CRON }, envOf(f), { waitUntil: (promise) => waits.push(promise) });
  await Promise.all(waits);
  assert.equal(f.transfers.length, 1);
  assert.equal(f.doc().invoices.length, 1, '送金の合図では、月を締めない');
});

void test('fees-2: a held month does not stop later months in the daily run, and a held invoice is never collected automatically', async (t) => {
  const f = await fixture(t, { state: 'open', allocations: [
    { creatorId: 'creator', grossMinor: 100, commissionMinor: 0, payableMinor: 100, transferRef: null, transferRequestedAt: null, recoveryRequired: false, zeroTakeMinor: 100 },
  ] });
  const at = Date.UTC(2026, 11, 2);
  f.edit((w) => {
    Object.assign(w.invoices[0], { providerInvoiceId: null, collectionRequestedAt: null, paymentRef: null, paymentSequence: 0, dueAt: Date.UTC(2026, 10, 4), collectionHold: 'zero_take' });
    Object.assign(w, { acceptedAt: Date.UTC(2026, 9, 1), serviceWindows: [{ start: Date.UTC(2026, 9, 1), end: null }], issuer: { sequence: 1, state: 'active', validUntil: at + 86_400_000 } });
  });
  const posts = [];
  useFetch(t, async (input, init) => { if (init.method === 'POST') posts.push(new URLSearchParams(init.body)); throw new Error('no provider in this check'); });
  const held = () => f.doc().invoices.find((i) => i.period === '2026-10');
  const october = JSON.stringify(held());
  assert.deepEqual(await closeLinuxBillingMonths(envOf(f), at), { processed: 0, held: 1 });
  assert.deepEqual(f.doc().invoices.map((i) => `${i.period}:${i.state}:${i.collectionHold ?? 'none'}`), ['2026-10:open:zero_take', '2026-11:open:none']);
  assert.equal(JSON.stringify(held()), october, '保留の請求書には、頼みの印も付けない');
  assert.ok(posts.length > 0, '後の月の請求書は、集金へ進む');
  assert.deepEqual([...new Set(posts.map((body) => body.get('metadata[sky_linux_invoice]')))], [f.doc().invoices[1].id]);
  // 0% の分が無くなっても（集金の道がつながった後のつもり）、保留の印が残っている間は、自動では集金しない。
  f.edit((w) => { delete w.invoices[0].allocations[0].zeroTakeMinor; });
  posts.length = 0;
  await closeLinuxBillingMonths(envOf(f), at + 86_400_000);
  assert.equal(posts.filter((body) => body.get('metadata[sky_linux_invoice]') === held().id).length, 0);
  assert.equal(held().collectionRequestedAt, null);
  await assert.rejects(f.handler.collect('buyer', f.invoiceId), (error) => error.status === 409);
  // 使用量が決まっていない月は、今までどおり、そこで止まる（後の月へ進まない）。
  const stuck = await fixture(t);
  stuck.edit((w) => {
    Object.assign(w, { acceptedAt: Date.UTC(2026, 9, 1), serviceWindows: [{ start: Date.UTC(2026, 9, 1), end: null }], issuer: { sequence: 1, state: 'active', validUntil: at + 86_400_000 }, invoices: [],
      jobs: [{ id: 'job', period: '2026-10', state: 'running', receiptId: null, reservedMinor: 1, cpuLimitMs: 1, cpuMs: 0, computeMinor: 0, authorMinor: 0, leaseUntil: 0 }] });
  });
  assert.deepEqual(await closeLinuxBillingMonths(envOf(stuck), at), { processed: 0, held: 1 });
  assert.equal(stuck.doc().invoices.length, 0);
});
