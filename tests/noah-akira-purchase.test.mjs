// 今ある買い切り（アキラ決済のテスト台帳）を帳簿につなぐ（task 212 の手順 8）。見本 P3 は docs/noah/akira-payment-design.md の 18 章。
import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { handleSkyCommerce, skyCommerce } from '../lib/sky-commerce.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { akiraRulesForTest, parseAkiraRules } from '../lib/noah-akira-config.ts';
import { akiraAgentRef, akiraMonthOf } from '../lib/noah-akira.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { noahAkiraPurchaseHook } from '../lib/noah-akira-purchase.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';

const requestOrigin = 'http://localhost:3107';
const endpoint = 'https://tool.example/mcp';
const secret = 'akira-fixture-key-with-at-least-32-characters';
const sandbox = {
  SKY_PAYMENTS_PROVIDER: 'akira', SKY_PAYMENTS_MODE: 'test', SKY_PAYMENT_ORIGIN: requestOrigin,
  SKY_AKIRA_AGENT_ENDPOINT: endpoint, SKY_AKIRA_AGENT_SECRET: secret,
};
const OPEN = { ...sandbox, NOAH_AKIRA: 'on' };

class Statement {
  constructor(owner, sql, values = []) { Object.assign(this, { owner, sql, values }); }
  bind(...values) { return new Statement(this.owner, this.sql, values); }
  first() { return this.owner.sqlite.prepare(this.sql).get(...this.values) ?? null; }
  all() { return { success: true, results: this.owner.sqlite.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.owner.sqlite.prepare(this.sql).run(...this.values);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  }
}

async function setup(t, { tables = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  applySourceSandboxSchema(sqlite);
  if (tables) sqlite.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  else {
    // The sandbox now applies migration 0072, which creates the Akira tables. A bare
    // fixture removes only those tables so the hook still meets a database without them.
    for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'noah\\_akira\\_%' ESCAPE '\\'").all()) {
      sqlite.exec(`DROP TABLE IF EXISTS "${String(name)}"`);
    }
  }
  const hooks = {};
  const db = {
    sqlite,
    prepare(sql) { return new Statement(db, sql); },
    batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        if (hooks.failAkira && statements.some(statement => statement.sql.includes('noah_akira_moves'))) throw Error('Synthetic ledger failure');
        const results = statements.map((statement) => statement.run());
        sqlite.exec('COMMIT');
        return Promise.resolve(results);
      } catch (error) {
        sqlite.exec('ROLLBACK');
        return Promise.reject(error);
      }
    },
  };
  const draft = createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: 'https://github.com/example/paid-tool',
    developerName: 'Test Seller', developerId: 'test-seller', name: 'Reviewed MCP Tool', license: 'MIT' });
  draft.pricing.model = 'external_contract';
  draft.adapter.connectionType = 'mcp_streamable_http';
  draft.adapter.endpointUrl = endpoint;
  const saved = await skyToolPackageStore(db).create('seller', draft);
  db.prepare("UPDATE sky_tool_packages SET status = 'verified', published_at = ? WHERE package_key = ?").bind(Date.now(), saved.packageKey).run();
  db.prepare(`INSERT INTO sky_tool_package_reviews
    (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind('review-fixture', saved.packageKey, saved.manifestSha256,
    'reviewer', 'verified', '{}', '[]', 'Fixture review', Date.now(), Date.now() + 60_000).run();

  const state = { failConnection: false };
  const agentFetcher = async (_url, init) => {
    if (state.failConnection) return new Response(null, { status: 503 });
    const request = JSON.parse(init.body);
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const result = request.method === 'initialize' ? { protocolVersion: request.params.protocolVersion, serverInfo: { name: 'Akira' } }
      : request.method === 'tools/list' ? { tools: [{ name: 'normalize_text', annotations: { readOnlyHint: true } }] }
        : { content: [{ type: 'text', text: request.params.arguments.text.trim() }] };
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  };
  async function call(action, input = {}, options = {}) {
    const method = options.method ?? 'POST';
    const user = options.user === undefined ? 'buyer' : options.user;
    const request = new Request(`${requestOrigin}/api/sky/commerce/${action}`, {
      method,
      headers: {
        ...(user ? { 'oai-authenticated-user-id': user } : {}),
        ...(method !== 'GET' ? { origin: requestOrigin, 'content-type': 'application/json' } : {}),
      },
      ...(method !== 'GET' ? { body: JSON.stringify(input) } : {}),
    });
    const response = await handleSkyCommerce(request, action, db, options.runtime ?? OPEN, fetch, agentFetcher);
    return { status: response.status, data: await response.json() };
  }
  async function buy(runtime = OPEN) {
    assert.equal((await call('seller', { action: 'onboard' }, { user: 'seller', runtime })).status, 200);
    const sale = await call('offers', { expectedRevision: 0, packageKey: saved.packageKey, amountMinor: 300, currency: 'jpy', active: true,
      termsUrl: 'https://seller.example/terms', refundPolicy: '購入後7日以内は提供者へ返金を依頼できます。' }, { user: 'seller', runtime });
    assert.equal(sale.status, 200, JSON.stringify(sale.data));
    const checkout = await call('checkout', { packageKey: saved.packageKey, offerRevision: sale.data.offer.revision }, { runtime });
    assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
    return checkout.data.orderId;
  }
  const count = (table, where = '1=1') => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get().n;
  function balances() {
    const rows = sqlite.prepare(`SELECT account, SUM(delta) AS balance FROM (
      SELECT m.to_account AS account, m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
      UNION ALL SELECT m.from_account, -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
    ) GROUP BY account`).all();
    return Object.fromEntries(rows.map(row => [row.account, Number(row.balance)]));
  }
  const store = () => createNoahAkiraStore({ db, now: Date.now, rules: parseAkiraRules(undefined), realm: 'test' });
  return { db, sqlite, hooks, saved, state, call, buy, count, balances, store };
}

void test('P3: a 300 yen purchase writes one line, one instant statement, one test collection and one payment', async (t) => {
  const f = await setup(t);
  const orderId = await f.buy();
  const result = await f.call('reconcile', { orderId });
  assert.equal(result.data.purchase.status, 'paid');
  assert.equal(f.count('noah_akira_lines'), 1);
  assert.equal(f.count('noah_akira_statements', "cause='instant'"), 1);
  assert.equal(f.count('noah_akira_collections', "rail='akira_test' AND fee_minor=11"), 1);
  assert.equal(f.count('noah_akira_entries', "kind='statement_paid' AND state='posted'"), 1);
  const b = f.balances();
  // 2026-12-11 の本人の決定（利用者が作った Agent の買い切りの会社の取り分 0%・決済の実費は受け取る側）で、作業票 220 の手順 6 の表の数に直した。
  assert.equal(b['person:seller'], 289);
  assert.equal(b.company, 0);
  assert.equal(b['psp:akira_test'], -289);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  const take = f.sqlite.prepare("SELECT SUM(amount_minor) AS n FROM noah_akira_moves WHERE kind='market_take'").get().n;
  const order = f.sqlite.prepare('SELECT commission_minor FROM sky_commerce_orders WHERE id=?').get(orderId);
  assert.equal(order.commission_minor, 0);
  assert.equal(take ?? 0, 0);
  const line = f.sqlite.prepare('SELECT agent_ref FROM noah_akira_lines').get();
  assert.equal(line.agent_ref, akiraAgentRef(f.saved.packageKey));
  assert.ok(!line.agent_ref.includes('@'), '名義の単位は、版を含まない tool_id（判断 1）');
  assert.equal((await f.store().audit()).J16, 0);
});

void test('rate switch (task 220 step 6): a purchase line made at 10% before the switch keeps creator 270 and company 19 when paid after it', async (t) => {
  const f = await setup(t);
  const month = akiraMonthOf(Date.now());
  const agentRef = akiraAgentRef(f.saved.packageKey);
  // 切り替えの前（take_bps 1000・実費は会社）の決まりで、行だけを作る。
  const before = createNoahAkiraStore({ db: f.db, now: Date.now, rules: akiraRulesForTest({ takeBps: 1_000 }), realm: 'test' });
  const added = await before.addLine({ ownerId: 'buyer', kind: 'purchase', amountMinor: 300, reference: 'order:before-switch', label: 'Tool',
    month, creatorOwnerId: 'seller', agentRef, instant: true });
  assert.equal(added.ok, true);
  assert.deepEqual([added.line.take_bps, added.line.psp_bearer], [1_000, 'company']);
  // 切り替えの後（今の決まり: take_bps 0・実費は作者）に、入金になる。注文の取り分は、作った時の 30 円のまま。
  const now = f.store();
  const paid = await now.purchasePaid({ orderId: 'before-switch', buyer: 'buyer', seller: 'seller', amountMinor: 300, commissionMinor: 30, label: 'Tool', agentRef, month });
  assert.equal(paid.ok, true, JSON.stringify(paid));
  const line = f.sqlite.prepare("SELECT take_bps, psp_bearer, state FROM noah_akira_lines WHERE reference='order:before-switch'").get();
  assert.deepEqual({ ...line }, { take_bps: 1_000, psp_bearer: 'company', state: 'paid' });
  const b = f.balances();
  assert.equal(b['person:seller'], 270);
  assert.equal(b.company, 19);
  assert.equal(b['psp:akira_test'], -289);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  assert.equal((await now.audit()).J16, 0);
});

void test('the seller screen: the sale badge and the received amount follow the Akira path (task 220 steps 4 and 5)', () => {
  const source = readFileSync(new URL('../components/sky-commerce.tsx', import.meta.url), 'utf8');
  // 買い切り販売の札は、アキラ決済の道だけ 0%。Stripe の道は 10% のまま。
  assert.match(source, /<span className=\{styles\.feeBadge\}>\{sandbox \? <NoahText text=\{NOAH_LEDGER_FEE_BADGE\} \/> : '手数料 10%'\}<\/span>/u);
  // 値段の画面の受取分は、アキラ決済の道では「決済の実費を引く前」と書く（手順 4）。
  assert.match(source, /sandbox \? 'あなたの受取分（決済の実費を引く前）' : 'あなたの受取分'/u);
  // 売り手の受取分は、分け前レシートがあればその receive。無ければ 値段 − 取り分。
  assert.match(source, /row\.key === 'receive'/u);
  assert.match(source, /receive \? receive\.amountMinor : order\.amountMinor - order\.commissionMinor/u);
  assert.match(source, /受取分 \{commerceAmount\(sellerReceive\(order\), order\.currency\)\}/u);
});

void test('versions of the same agent share one agent reference', () => {
  assert.equal(akiraAgentRef('noah.tool-a@0.1.0'), 'noah.tool-a');
  assert.equal(akiraAgentRef('noah.tool-a@1.2.3'), 'noah.tool-a');
  assert.equal(akiraAgentRef('noah.tool-a'), 'noah.tool-a');
  assert.equal(akiraAgentRef(null), null);
});

void test('a purchase that never connects leaves nothing in the ledger', async (t) => {
  const f = await setup(t);
  f.state.failConnection = true;
  const orderId = await f.buy();
  const result = await f.call('reconcile', { orderId });
  assert.equal(result.data.purchase.status, 'failed');
  assert.equal(f.count('noah_akira_lines'), 0);
  assert.equal(f.count('noah_akira_entries'), 0);
});

void test('reconciling three times writes each record once', async (t) => {
  const f = await setup(t);
  const orderId = await f.buy();
  for (let n = 0; n < 3; n++) assert.equal((await f.call('reconcile', { orderId })).status, 200);
  assert.equal(f.count('noah_akira_lines'), 1);
  assert.equal(f.count('noah_akira_statements'), 1);
  assert.equal(f.count('noah_akira_entries'), 1);
});

void test('refund returns every share and the company keeps the processor fee', async (t) => {
  const f = await setup(t);
  const orderId = await f.buy();
  await f.call('reconcile', { orderId });
  const refunded = await f.call('refund', { orderId }, { user: 'seller' });
  assert.equal(refunded.data.purchase.status, 'refunded');
  const b = f.balances();
  // 2026-12-11 の本人の決定（利用者が作った Agent の買い切りの会社の取り分 0%・決済の実費は受け取る側）で、作業票 220 の手順 6 の表の数に直した。
  assert.equal(b['person:seller'], -11);
  assert.equal(b.company, 0);
  assert.equal(b['person:buyer'], 0);
  assert.equal(b['psp:akira_test'], 11);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  assert.equal(f.sqlite.prepare('SELECT state FROM noah_akira_lines').get().state, 'refunded');
  const again = await f.call('refund', { orderId }, { user: 'seller' });
  assert.equal(again.status, 200);
  assert.deepEqual(f.balances(), b);
  assert.equal(f.count('noah_akira_entries', "kind='refund'"), 1);
  assert.equal((await f.store().audit()).J16, 0);
});

void test('receipts show each side its own split and hide the buyer from the seller', async (t) => {
  const f = await setup(t);
  const orderId = await f.buy();
  await f.call('reconcile', { orderId });
  const purchases = await f.call('purchases', {}, { method: 'GET' });
  const payer = Object.fromEntries(purchases.data.purchases[0].receipt.map(row => [row.key, row.amountMinor]));
  // 2026-12-11 の本人の決定（利用者が作った Agent の買い切りの会社の取り分 0%・決済の実費は受け取る側）で、作業票 220 の手順 6 の表の数に直した。
  assert.equal(payer.toCreator, 289);
  assert.equal(payer.toCompany, 0);
  assert.equal(payer.toPsp, 11);
  const seller = await f.call('seller', {}, { method: 'GET', user: 'seller' });
  const sale = seller.data.sales[0];
  const creator = Object.fromEntries(sale.receipt.map(row => [row.key, row.amountMinor]));
  assert.deepEqual(creator, { sold: 300, company: 0, pspShare: 11, receive: 289 });
  assert.equal(JSON.stringify(sale).includes('buyer'), false);
});

void test('closed: without NOAH_AKIRA or without tables, the hook is null and nothing changes', async (t) => {
  const f = await setup(t);
  assert.equal(await noahAkiraPurchaseHook(sandbox, f.db), null);
  assert.equal(await noahAkiraPurchaseHook({ ...OPEN, NOAH_AKIRA_RULES: '{bad' }, f.db), null);
  const orderId = await f.buy(sandbox);
  const result = await f.call('reconcile', { orderId }, { runtime: sandbox });
  assert.equal(result.data.purchase.status, 'paid');
  assert.equal(result.data.purchase.receipt, null);
  assert.equal(f.count('noah_akira_lines'), 0);

  const bare = await setup(t, { tables: false });
  assert.equal(await noahAkiraPurchaseHook(OPEN, bare.db), null);
  const bareOrder = await bare.buy();
  const bareResult = await bare.call('reconcile', { orderId: bareOrder });
  assert.equal(bareResult.data.purchase.status, 'paid');
  assert.equal(bareResult.data.purchase.receipt, null);
});

void test('a failing ledger does not stop the purchase and catches up on the next reconcile', async (t) => {
  const f = await setup(t);
  const orderId = await f.buy();
  f.hooks.failAkira = true;
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    const result = await f.call('reconcile', { orderId });
    assert.equal(result.data.purchase.status, 'paid');
    assert.equal(result.data.purchase.connected, true);
  } finally {
    console.error = original;
  }
  assert.ok(logged.length >= 1);
  assert.equal(logged[0][0], '[noah-akira] purchase_post_failed');
  assert.equal(JSON.stringify(logged).includes(orderId), false, '注文の番号を出さない');
  f.hooks.failAkira = false;
  assert.equal((await f.store().audit()).J16, 1);
  const used = await f.call('agent', { orderId, tool: 'normalize_text', args: { text: ' ok ' } });
  assert.equal(used.data.result.content[0].text, 'ok');
  await f.call('reconcile', { orderId });
  assert.equal((await f.store().audit()).J16, 0);
  assert.equal(f.balances()['person:seller'], 289); // 作業票 220 の表（会社の取り分 0・実費は受け取る側）
});

void test('the Stripe path never calls the ledger', async (t) => {
  const f = await setup(t);
  const calls = [];
  const spy = {
    paid: async () => { calls.push('paid'); },
    refunded: async () => { calls.push('refunded'); },
    receipt: async () => null,
  };
  const now = Date.now();
  f.sqlite.prepare(`INSERT INTO sky_commerce_orders (id, buyer_user_id, seller_user_id, mode, package_key, manifest_sha256, name, amount_minor,
    commission_minor, refunded_minor, currency, account_id, offer_revision, terms_url, refund_policy, status, created_at, updated_at)
    VALUES ('order-stripe', 'buyer', 'seller', 'test', ?, ?, 'Tool', 300, 30, 0, 'jpy', 'acct_1', 1, 'https://seller.example/terms', '返金の決まり', 'paid', ?, ?)`)
    .run(f.saved.packageKey, f.saved.manifestSha256, now, now);
  const commerce = skyCommerce(f.db, { mode: 'test', secretKey: 'sk_test_LedgerSpyOnly', webhookSecret: 'whsec_LedgerSpyOnly', origin: 'https://commerce.example.chatgpt.site' }, fetch, undefined, undefined, spy);
  await commerce.reconcile('buyer', 'order-stripe');
  assert.deepEqual(calls, []);
});
