import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';

import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { verifySkyPurchaseAccess } from '../lib/sky-purchase-connection.ts';
import { handleSkyCommerce } from '../lib/sky-commerce.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';

const origin = 'https://commerce.example.chatgpt.site';
const runtime = {
  SKY_PAYMENTS_MODE: 'test',
  SKY_STRIPE_SECRET_KEY: 'sk_test_CommerceFixtureOnly',
  SKY_STRIPE_WEBHOOK_SECRET: 'whsec_CommerceFixtureOnly',
  SKY_PAYMENT_ORIGIN: origin,
};


class Statement {
  constructor(sqlite, sql, values = []) { Object.assign(this, { sqlite, sql, values }); }
  bind(...values) { return new Statement(this.sqlite, this.sql, values); }
  first() { return this.sqlite.prepare(this.sql).get(...this.values) ?? null; }
  all() { return { success: true, results: this.sqlite.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.sqlite.prepare(this.sql).run(...this.values);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  }
}

function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  applySourceSandboxSchema(sqlite);
  return {
    sqlite,
    prepare(sql) { return new Statement(sqlite, sql); },
    batch(statements) {
      // A D1 batch commits all statements together; avoid yielding inside the transaction.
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
}

function stripeFixture() {
  const calls = [];
  const accounts = new Map();
  const sessions = new Map();
  const intents = new Map();
  const charges = new Map();
  const idempotent = new Map();
  const behavior = { refundFailure: false };
  function pay(sessionId) {
    const session = sessions.get(sessionId);
    assert.ok(session);
    const intentId = `pi_${intents.size + 1}`;
    const charge = {
      id: `ch_${charges.size + 1}`, amount: session.amount_total, amount_refunded: 0,
      refunded: false, disputed: false, paid: true, currency: session.currency,
      livemode: false, payment_intent: intentId,
      receipt_url: `https://pay.stripe.com/receipts/${session.id}`,
    };
    const creation = calls.find((call) => call.path === '/v1/checkout/sessions' &&
      call.parameters.get('client_reference_id') === session.client_reference_id);
    const deferred = creation.parameters.get('payment_intent_data[capture_method]') === 'manual';
    const intent = {
      id: intentId, amount: session.amount_total, amount_received: deferred ? 0 : session.amount_total, amount_capturable: deferred ? session.amount_total : 0,
      capture_method: deferred ? 'manual' : 'automatic',
      currency: session.currency, status: deferred ? 'requires_capture' : 'succeeded', livemode: false,
      application_fee_amount: Number(creation.parameters.get('payment_intent_data[application_fee_amount]')),
      transfer_data: { destination: creation.parameters.get('payment_intent_data[transfer_data][destination]') },
      metadata: { order_id: session.client_reference_id, ...(deferred ? { akira_connect: 'required' } : {}) }, latest_charge: charge,
    };
    Object.assign(session, { payment_intent: intentId, payment_status: deferred ? 'unpaid' : 'paid', status: 'complete', url: null });
    charges.set(charge.id, charge);
    intents.set(intentId, intent);
    return { session, intent, charge };
  }
  const fetcher = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.stripe.com');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('authorization'), `Bearer ${runtime.SKY_STRIPE_SECRET_KEY}`);
    assert.equal(init.redirect, 'manual');
    const parameters = new URLSearchParams(init.body);
    const call = { path: url.pathname, method: init.method, parameters, headers, search: url.searchParams };
    calls.push(call);
    let result;
    const key = headers.get('idempotency-key');
    if (init.method === 'GET' && url.pathname === '/v1/account') {
      result = { country: 'US' };
    } else if (init.method === 'POST' && url.pathname === '/v2/core/accounts') {
      if (!idempotent.has(key)) {
        const account = { id: `acct_${accounts.size + 1}`, charges_enabled: true,
          payouts_enabled: true, details_submitted: true, capabilities: { transfers: 'active' } };
        accounts.set(account.id, account);
        idempotent.set(key, account);
      }
      result = idempotent.get(key);
    } else if (init.method === 'GET' && /^\/v1\/accounts\/acct_[A-Za-z0-9_]+$/.test(url.pathname)) {
      result = accounts.get(url.pathname.split('/').at(-1));
    } else if (init.method === 'POST' && url.pathname === '/v1/account_links') {
      assert.ok(accounts.has(parameters.get('account')));
      result = { url: 'https://connect.stripe.com/setup/fixture' };
    } else if (init.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
      assert.ok(key?.startsWith('sky-checkout:'));
      if (!idempotent.has(key)) {
        const id = `cs_${sessions.size + 1}`;
        const session = { id, url: `https://checkout.stripe.com/c/pay/${id}`, mode: 'payment',
          livemode: false, status: 'open', payment_status: 'unpaid',
          amount_total: Number(parameters.get('line_items[0][price_data][unit_amount]')),
          currency: parameters.get('line_items[0][price_data][currency]'),
          client_reference_id: parameters.get('client_reference_id'),
          metadata: { order_id: parameters.get('metadata[order_id]'), akira_connect: parameters.get('metadata[akira_connect]') }, payment_intent: null };
        sessions.set(id, session);
        idempotent.set(key, session);
      }
      result = idempotent.get(key);
    } else if (init.method === 'GET' && /^\/v1\/checkout\/sessions\/cs_[A-Za-z0-9_]+$/.test(url.pathname)) {
      assert.equal(url.searchParams.get('expand[0]'), 'payment_intent.latest_charge');
      result = sessions.get(url.pathname.split('/').at(-1));
    } else if (init.method === 'GET' && /^\/v1\/payment_intents\/pi_[A-Za-z0-9_]+$/.test(url.pathname)) {
      assert.equal(url.searchParams.get('expand[0]'), 'latest_charge');
      result = intents.get(url.pathname.split('/').at(-1));
    } else if (init.method === 'GET' && /^\/v1\/charges\/ch_[A-Za-z0-9_]+$/.test(url.pathname)) {
      result = charges.get(url.pathname.split('/').at(-1));
    } else if (init.method === 'POST' && /^\/v1\/payment_intents\/pi_[A-Za-z0-9_]+\/(capture|cancel)$/.test(url.pathname)) {
      const [, , , intentId, operation] = url.pathname.split('/');
      const intent = intents.get(intentId);
      assert.ok(intent);
      if (operation === 'capture') {
        assert.equal(Number(parameters.get('amount_to_capture')), intent.amount);
        assert.match(key, /^akira-capture:/);
        Object.assign(intent, { status: 'succeeded', amount_received: intent.amount, amount_capturable: 0 });
      } else {
        assert.match(key, /^akira-cancel:/);
        Object.assign(intent, { status: 'canceled', amount_capturable: 0 });
      }
      result = intent;
    } else if (init.method === 'POST' && url.pathname === '/v1/refunds') {
      assert.equal(parameters.get('reverse_transfer'), 'true');
      assert.equal(parameters.get('refund_application_fee'), 'true');
      assert.ok(key?.startsWith('sky-refund:'));
      if (behavior.refundFailure) return Response.json({ error: 'fixture provider unavailable' }, { status: 502 });
      const intent = intents.get(parameters.get('payment_intent'));
      assert.ok(intent);
      Object.assign(intent.latest_charge, { refunded: true, amount_refunded: intent.amount });
      result = { id: 're_fixture', status: 'succeeded', payment_intent: intent.id,
        charge: intent.latest_charge.id, amount: intent.amount, currency: intent.currency };
    } else throw new Error(`Unexpected Stripe request: ${init.method} ${url.pathname}`);
    assert.ok(result, `Missing Stripe fixture: ${url.pathname}`);
    return Response.json(result);
  };
  return { calls, accounts, sessions, intents, charges, behavior, pay, fetcher };
}

function insertServiceEntitlement(db, owner, { status = 'active', offerId = 'lifeline-v1', expiresAt = null } = {}) {
  db.prepare(`INSERT INTO rockstar_service_entitlements
    (issuer_id,claim_id,owner_user_id,offer_id,purchase_reference_sha256,claim_code_sha256,
     form_factor,scopes_json,issuer_key_id,claim_signature,status,claimed_at,expires_at,revoked_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind('carrier-fixture', `claim-${owner}`, owner, offerId,
      createHash('sha256').update(`purchase:${owner}`).digest('hex'),
      createHash('sha256').update(`code:${owner}`).digest('hex'),
      'esim', '["sky","zema","agents"]', 'key-fixture', 'signature-fixture', status,
      Date.now() - 1_000, expiresAt, status === 'revoked' ? Date.now() : null).run();
}

function offerProfileFor(f) {
  return JSON.stringify({ schema: 'rockstar-service-offer-profiles/1', profiles: [{
    issuerId: 'carrier-fixture', offerId: 'lifeline-v1', profileId: 'lifeline',
    version: '1.0.0', label: 'Lifeline', packages: [{
      packageKey: f.saved.packageKey, manifestSha256: f.saved.manifestSha256,
    }, { packageKey: 'other.agent@1.0.0', manifestSha256: 'f'.repeat(64) }],
  }] });
}

async function setup(t) {
  const db = database(t);
  const stripe = stripeFixture();
  const draft = createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: 'https://github.com/example/paid-tool',
    developerName: 'Test Seller', developerId: 'test-seller', name: 'Reviewed MCP Tool', license: 'MIT' });
  draft.pricing.model = 'external_contract';
  draft.adapter.connectionType = 'mcp_streamable_http';
  draft.adapter.endpointUrl = 'https://tool.example/mcp';
  const saved = await skyToolPackageStore(db).create('seller', draft);
  db.prepare("UPDATE sky_tool_packages SET status = 'verified', published_at = ? WHERE package_key = ?")
    .bind(Date.now(), saved.packageKey).run();
  const reviewExpiresAt = Date.now() + 60_000;
  db.prepare(`INSERT INTO sky_tool_package_reviews
    (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind('review-fixture', saved.packageKey, saved.manifestSha256,
    'reviewer', 'verified', '{}', '[]', 'Fixture review', Date.now(), reviewExpiresAt).run();

  async function call(action, input = {}, options = {}) {
    const method = options.method ?? 'POST';
    const user = options.user === undefined ? 'buyer' : options.user;
    const request = new Request(`${options.requestOrigin ?? origin}/api/sky/commerce/${action}`, {
      method,
      headers: {
        ...(user ? { 'oai-authenticated-user-id': user } : {}),
        ...(method !== 'GET' ? { origin, 'content-type': 'application/json' } : {}),
        ...options.headers,
      },
      ...(method !== 'GET' ? { body: JSON.stringify(input) } : {}),
    });
    const response = await handleSkyCommerce(request, action, db, options.runtime ?? runtime, stripe.fetcher, options.agentFetcher);
    return { status: response.status, data: await response.json(), headers: response.headers };
  }
  const offerInput = { expectedRevision: 0, packageKey: saved.packageKey, amountMinor: 10_000, currency: 'jpy', active: true,
    termsUrl: 'https://seller.example/terms', refundPolicy: '購入後7日以内は提供者へ返金を依頼できます。' };
  async function sell() {
    const onboard = await call('seller', { action: 'onboard', email: 'seller@example.com' }, { user: 'seller' });
    assert.equal(onboard.status, 200, JSON.stringify(onboard.data));
    const offer = await call('offers', offerInput, { user: 'seller' });
    assert.equal(offer.status, 200, JSON.stringify(offer.data));
    return offer.data.offer;
  }
  async function checkout(extra = {}, options = {}) {
    const offer = db.prepare('SELECT revision FROM sky_commerce_offers WHERE package_key = ?').bind(saved.packageKey).first();
    return call('checkout', { packageKey: saved.packageKey, offerRevision: offer.revision, ...extra }, options);
  }
  async function webhook(type, object, options = {}) {
    const event = { id: options.id ?? `evt_${crypto.randomUUID()}`, type, livemode: false, data: { object } };
    const raw = JSON.stringify(event);
    const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
    const signature = `t=${timestamp},v1=${createHmac('sha256', options.secret ?? runtime.SKY_STRIPE_WEBHOOK_SECRET)
      .update(`${timestamp}.${raw}`).digest('hex')}`;
    const response = await handleSkyCommerce(new Request(`${origin}/api/sky/commerce/webhook`, {
      method: 'POST', headers: { 'stripe-signature': signature }, body: raw,
    }), 'webhook', db, options.runtime ?? runtime, stripe.fetcher, options.agentFetcher);
    return { status: response.status, data: await response.json() };
  }
  function order(id) { return db.prepare('SELECT * FROM sky_commerce_orders WHERE id = ?').bind(id).first(); }
  return { db, stripe, saved, reviewExpiresAt, call, sell, checkout, webhook, order, offerInput };
}

void test('seller onboarding, reviewed offer, checkout and signed payment grant buyer access with server-owned 10% terms', async (t) => {
  const f = await setup(t);
  await f.sell();
  const seller = await f.call('seller', {}, { user: 'seller', method: 'GET' });
  assert.equal(seller.data.seller.ready, true);
  assert.equal(seller.data.packages[0].installable, true);
  const publicOffers = await f.call('offers', {}, { user: null, method: 'GET' });
  assert.equal(publicOffers.data.offers.length, 1);
  assert.equal(publicOffers.data.offers[0].amountMinor, 10_000);
  const checkout = await f.checkout({ amountMinor: 1, commissionMinor: 0, currency: 'usd', accountId: 'acct_attacker', buyerUserId: 'attacker' });
  assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
  assert.match(checkout.data.url, /^https:\/\/checkout\.stripe\.com\//);
  const order = f.order(checkout.data.orderId);
  assert.equal(order.buyer_user_id, 'buyer');
  assert.equal(order.amount_minor, 10_000);
  assert.equal(order.commission_minor, 1_000);
  assert.equal(order.currency, 'jpy');
  assert.equal(order.account_id, 'acct_1');
  const creation = f.stripe.calls.find((call) => call.path === '/v1/checkout/sessions');
  assert.equal(creation.parameters.get('line_items[0][price_data][unit_amount]'), '10000');
  assert.equal(creation.parameters.get('payment_intent_data[application_fee_amount]'), '1000');
  assert.equal(creation.parameters.get('payment_intent_data[transfer_data][destination]'), 'acct_1');
  assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
  f.stripe.pay(order.session_id);
  const paid = await f.webhook('checkout.session.completed', { id: order.session_id }, { id: 'evt_paid_once' });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal((await f.webhook('checkout.session.completed', { id: order.session_id }, { id: 'evt_paid_once' })).status, 200);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM sky_commerce_events WHERE id = 'evt_paid_once'").first().count, 1);
  const purchases = await f.call('purchases', {}, { method: 'GET' });
  assert.equal(purchases.data.purchases.length, 1);
  assert.equal(purchases.data.purchases[0].status, 'paid');
  assert.equal(purchases.data.purchases[0].access, true);
  assert.equal(purchases.data.purchases[0].endpointUrl, 'https://tool.example/mcp');
  assert.match(purchases.data.purchases[0].receiptUrl, /^https:\/\/pay\.stripe\.com\//);
  assert.equal(purchases.headers.get('cache-control'), 'no-store');
  assert.equal((await f.checkout()).data.owned, true);
  const revised = await f.call('offers', { ...f.offerInput, expectedRevision: 1, amountMinor: 20_000 }, { user: 'seller' });
  assert.equal(revised.status, 200);
  assert.equal(revised.data.offer.revision, 2);
  assert.equal(f.order(order.id).offer_revision, 1);
  assert.equal(f.order(order.id).amount_minor, 10_000, 'later offer edits cannot alter purchased terms');
  assert.equal(f.order(order.id).commission_minor, 1_000);
  assert.doesNotMatch(JSON.stringify(purchases.data), /sk_test_|whsec_|acct_1/);
});

void test('rate switch (task 220 step 6): the Stripe path keeps the 10% commission even with the Akira rules at 0%', async (t) => {
  const f = await setup(t);
  await f.sell();
  const akiraOpen = { ...runtime, NOAH_AKIRA: 'on', NOAH_AKIRA_RULES: JSON.stringify({ takeBps: 0 }) };
  const checkout = await f.checkout({}, { runtime: akiraOpen });
  assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
  const order = f.order(checkout.data.orderId);
  assert.equal(order.amount_minor, 10_000);
  assert.equal(order.commission_minor, 1_000);
  const creation = f.stripe.calls.find((call) => call.path === '/v1/checkout/sessions');
  assert.equal(creation.parameters.get('payment_intent_data[application_fee_amount]'), '1000');
});

void test('active SIM/eSIM offer package blocks direct Marketplace checkout on the server', async (t) => {
  const f = await setup(t);
  await f.sell();
  insertServiceEntitlement(f.db, 'buyer');
  const stripeCheckoutsBefore = f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').length;
  const result = await f.checkout({}, { runtime: {
    ...runtime,
    ROCKSTAR_SERVICE_OFFER_PROFILES: offerProfileFor(f),
  } });
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.match(result.data.error, /有効なSIM\/eSIM利用権に含まれています/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM sky_commerce_orders').first().count, 0);
  assert.equal(f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').length, stripeCheckoutsBefore);
});

void test('expired and revoked SIM/eSIM claims do not block a legitimate package checkout', async (t) => {
  const f = await setup(t);
  await f.sell();
  insertServiceEntitlement(f.db, 'expired-buyer', { expiresAt: Date.now() - 1 });
  insertServiceEntitlement(f.db, 'revoked-buyer', { status: 'revoked' });
  const options = { runtime: { ...runtime, ROCKSTAR_SERVICE_OFFER_PROFILES: offerProfileFor(f) } };
  const expired = await f.checkout({}, { ...options, user: 'expired-buyer' });
  const revoked = await f.checkout({}, { ...options, user: 'revoked-buyer' });
  assert.equal(expired.status, 200, JSON.stringify(expired.data));
  assert.equal(revoked.status, 200, JSON.stringify(revoked.data));
  assert.equal(f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').length, 2);
});

void test('an included package cannot be bought twice beyond the registry and claim history pages', async t => {
  const f = await setup(t);
  await f.sell();
  insertServiceEntitlement(f.db, 'buyer');
  const options = { runtime: { ...runtime, ROCKSTAR_SERVICE_OFFER_PROFILES: offerProfileFor(f) } };
  assert.equal((await f.checkout({}, options)).status, 409);
  const packageStore = skyToolPackageStore(f.db);
  for (let index = 0; index < 200; index++) {
    const draft = createSkyToolPackageDraft({ sourceKind: 'github',
      sourceUrl: `https://github.com/example/unrelated-${index}`,
      developerName: 'Unrelated Fixture', developerId: 'unrelated-fixture', license: 'MIT' });
    const row = await packageStore.create('unrelated-seller', draft);
    f.db.prepare("UPDATE sky_tool_packages SET status = 'verified', published_at = ? WHERE package_key = ?")
      .bind(Date.now() + index + 1, row.packageKey).run();
    f.db.prepare(`INSERT INTO sky_tool_package_reviews
      (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at)
      VALUES (?,?,?,'reviewer','verified','{}','[]','Fixture review',?,NULL)`)
      .bind(`unrelated-${index}`, row.packageKey, row.manifestSha256, Date.now()).run();
  }
  assert.equal((await packageStore.listRegistry()).some(row => row.packageKey === f.saved.packageKey), false);
  assert.equal((await f.checkout({}, options)).status, 409);
  for (let index = 0; index < 100; index++) {
    const fixtureOwner = `old-plan-${index}`;
    insertServiceEntitlement(f.db, fixtureOwner, { expiresAt: Date.now() - 1 });
    f.db.prepare('UPDATE rockstar_service_entitlements SET owner_user_id=?,claimed_at=? WHERE owner_user_id=?')
      .bind('buyer', Date.now() + index, fixtureOwner).run();
  }
  const result = await f.checkout({}, options);
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.match(result.data.error, /有効なSIM\/eSIM利用権に含まれています/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM sky_commerce_orders').first().count, 0);
  assert.equal(f.stripe.calls.some(call => call.path === '/v1/checkout/sessions'), false);
  // The entitlement remains private; it does not block a different owner.
  assert.equal((await f.checkout({}, { ...options, user: 'another-buyer' })).status, 200);
});

void test('an invalid service offer profile configuration fails closed before Stripe checkout', async (t) => {
  const f = await setup(t);
  await f.sell();
  insertServiceEntitlement(f.db, 'buyer');
  const result = await f.checkout({}, { runtime: { ...runtime, ROCKSTAR_SERVICE_OFFER_PROFILES: '{invalid' } });
  assert.equal(result.status, 503, JSON.stringify(result.data));
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM sky_commerce_orders').first().count, 0);
  assert.equal(f.stripe.calls.some((call) => call.path === '/v1/checkout/sessions'), false);
});

void test('return reconciliation grants access only after fresh paid Stripe state and keeps buyer and seller isolated', async (t) => {
  const f = await setup(t);
  await f.sell();
  assert.equal((await f.call('offers', f.offerInput, { user: 'stranger' })).status, 403);
  assert.equal((await f.checkout({}, { user: 'seller' })).status, 409);
  assert.equal((await f.checkout({ offerRevision: 0 })).status, 409);
  const checkout = await f.checkout();
  const order = f.order(checkout.data.orderId);
  assert.equal((await f.call('reconcile', { orderId: order.id }, { user: 'stranger' })).status, 404);
  assert.equal((await f.call('refund', { orderId: order.id }, { user: 'buyer' })).status, 404);
  assert.equal((await f.call('purchases', {}, { user: 'stranger', method: 'GET' })).data.purchases.length, 0);
  const pending = await f.call('reconcile', { orderId: order.id });
  assert.equal(pending.data.purchase.access, false);
  f.stripe.pay(order.session_id);
  const paid = await f.call('reconcile', { orderId: order.id });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.purchase.access, true);
  assert.ok(f.stripe.calls.some((call) => call.path.startsWith('/v1/payment_intents/')));
  const sales = await f.call('seller', {}, { user: 'seller', method: 'GET' });
  assert.equal(sales.data.sales.length, 1);
  assert.equal(sales.data.sales[0].access, false);
  assert.equal(sales.data.sales[0].endpointUrl, null);
});

void test('concurrent and repeated checkout share one active order and one Stripe idempotency key', async (t) => {
  const f = await setup(t);
  await f.sell();
  const attempts = await Promise.all(Array.from({ length: 6 }, () => f.checkout()));
  for (const attempt of attempts) assert.equal(attempt.status, 200, JSON.stringify(attempt.data));
  assert.equal(new Set(attempts.map((attempt) => attempt.data.orderId)).size, 1);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM sky_commerce_orders').first().count, 1);
  assert.equal(f.stripe.sessions.size, 1);
  const keys = f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions')
    .map((call) => call.headers.get('idempotency-key'));
  assert.equal(new Set(keys).size, 1);
  assert.equal((await f.checkout()).data.orderId, attempts[0].data.orderId);
});

void test('forged or stale webhook signatures cannot change orders or trigger Stripe lookups', async (t) => {
  const f = await setup(t);
  await f.sell();
  const result = await f.checkout();
  const order = f.order(result.data.orderId);
  f.stripe.pay(order.session_id);
  const count = f.stripe.calls.length;
  assert.equal((await f.webhook('checkout.session.completed', { id: order.session_id }, { secret: 'whsec_Forged' })).status, 400);
  assert.equal((await f.webhook('checkout.session.completed', { id: order.session_id }, { timestamp: Math.floor(Date.now() / 1000) - 301 })).status, 400);
  assert.equal(f.stripe.calls.length, count);
  assert.equal(f.order(order.id).status, 'pending');
  assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
});

void test('refund reverses seller transfer and platform fee; late completion cannot restore access', async (t) => {
  const f = await setup(t);
  await f.sell();
  const result = await f.checkout();
  const order = f.order(result.data.orderId);
  const { charge } = f.stripe.pay(order.session_id);
  await f.call('reconcile', { orderId: order.id });
  const refunded = await f.call('refund', { orderId: order.id }, { user: 'seller' });
  assert.equal(refunded.status, 200, JSON.stringify(refunded.data));
  assert.equal(refunded.data.purchase.status, 'refunded');
  assert.equal(f.order(order.id).active_key, null);
  assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
  assert.ok(f.stripe.calls.some((call) => call.path === '/v1/refunds'));
  Object.assign(charge, { refunded: false, amount_refunded: 0 });
  assert.equal((await f.webhook('checkout.session.completed', { id: order.session_id })).status, 200);
  assert.equal(f.order(order.id).status, 'refunded', 'late paid state must never undo a recorded refund');
  const next = await f.checkout();
  assert.equal(next.status, 200);
  assert.notEqual(next.data.orderId, order.id);
});

void test('refund or dispute webhooks block access even when they arrive before payment completion', async (t) => {
  for (const type of ['charge.refunded', 'charge.dispute.created']) {
    await t.test(type, async (child) => {
      const f = await setup(child);
      await f.sell();
      const result = await f.checkout();
      const order = f.order(result.data.orderId);
      const { charge } = f.stripe.pay(order.session_id);
      const refunded = type === 'charge.refunded';
      Object.assign(charge, refunded ? { refunded: true, amount_refunded: charge.amount } : { disputed: true });
      const session = f.stripe.sessions.get(order.session_id);
      f.stripe.sessions.delete(order.session_id);
      const previousCalls = f.stripe.calls.length;
      const outcome = await f.webhook(type, refunded ? { id: charge.id } : { id: 'dp_fixture', charge: charge.id });
      assert.equal(outcome.status, 200, JSON.stringify(outcome.data));
      assert.equal(f.stripe.calls.slice(previousCalls).some((call) => call.path.startsWith('/v1/checkout/sessions/')), false,
        'charge revocations must work even when checkout session lookup is unavailable');
      assert.equal(f.order(order.id).status, refunded ? 'refunded' : 'disputed');
      f.stripe.sessions.set(order.session_id, session);
      Object.assign(charge, { refunded: false, amount_refunded: 0, disputed: false });
      await f.webhook('checkout.session.completed', { id: order.session_id });
      assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
      assert.equal(f.order(order.id).status, refunded ? 'refunded' : 'disputed');
    });
  }
});

void test('partial refund records its amount and blocks repurchase until the remaining amount is refunded', async (t) => {
  const f = await setup(t);
  await f.sell();
  const result = await f.checkout();
  const order = f.order(result.data.orderId);
  const { charge } = f.stripe.pay(order.session_id);
  await f.call('reconcile', { orderId: order.id });
  charge.amount_refunded = 2_000;
  assert.equal((await f.webhook('charge.refunded', { id: charge.id })).status, 200);
  let stored = f.order(order.id);
  assert.equal(stored.status, 'partially_refunded');
  assert.equal(stored.refunded_minor, 2_000);
  assert.ok(stored.active_key);
  const purchase = (await f.call('purchases', {}, { method: 'GET' })).data.purchases[0];
  assert.equal(purchase.access, false);
  assert.equal(purchase.refundedMinor, 2_000);
  charge.amount_refunded = 0;
  await f.webhook('checkout.session.completed', { id: order.session_id });
  stored = f.order(order.id);
  assert.equal(stored.status, 'partially_refunded');
  assert.equal(stored.refunded_minor, 2_000, 'stale Stripe state cannot reduce the known refund');
  assert.equal((await f.checkout()).status, 409);
  assert.equal(f.stripe.sessions.size, 1);
  charge.amount_refunded = 2_000;
  const refunded = await f.call('refund', { orderId: order.id }, { user: 'seller' });
  assert.equal(refunded.status, 200, JSON.stringify(refunded.data));
  assert.equal(refunded.data.purchase.status, 'refunded');
  assert.equal(refunded.data.purchase.refundedMinor, 10_000);
  assert.equal(f.order(order.id).active_key, null);
});

void test('reconciliation cannot refresh an unknown refund past its original idempotency retry window', async (t) => {
  const f = await setup(t);
  await f.sell();
  const result = await f.checkout();
  const order = f.order(result.data.orderId);
  const { charge } = f.stripe.pay(order.session_id);
  await f.call('reconcile', { orderId: order.id });
  f.stripe.behavior.refundFailure = true;
  const firstRequest = Date.now();
  assert.equal((await f.call('refund', { orderId: order.id }, { user: 'seller' })).status, 502);
  assert.equal(f.order(order.id).status, 'refund_pending');
  const refundCalls = () => f.stripe.calls.filter((call) => call.path === '/v1/refunds').length;
  assert.equal(refundCalls(), 1);
  // A partial refund may become known while the full refund is still unclear.
  // Preserve that monetary fact without restoring access or resetting retries.
  charge.amount_refunded = 2_000;
  assert.equal((await f.webhook('charge.refunded', { id: charge.id })).status, 200);
  assert.equal(f.order(order.id).status, 'refund_pending');
  assert.equal(f.order(order.id).refunded_minor, 2_000);
  assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
  t.mock.method(Date, 'now', () => firstRequest + 21 * 60 * 60 * 1000);
  await f.call('reconcile', { orderId: order.id });
  const retry = await f.call('refund', { orderId: order.id }, { user: 'seller' });
  assert.equal(retry.status, 409, JSON.stringify(retry.data));
  assert.equal(refundCalls(), 1, 'an unknown refund must not be recreated after its idempotency retry window');
  assert.equal(f.order(order.id).status, 'refund_pending');
});

void test('seller account creation does not retry an unresolved reservation after 20 hours', async (t) => {
  const f = await setup(t);
  f.db.prepare('INSERT INTO sky_commerce_sellers (id,user_id,mode,account_id,created_at) VALUES (?,?,?,?,?)')
    .bind('seller-reservation', 'seller', 'test', null, Date.now() - 21 * 60 * 60 * 1000).run();
  const response = await f.call('seller', { action: 'onboard', email: 'seller@example.com' }, { user: 'seller' });
  assert.equal(response.status, 409, JSON.stringify(response.data));
  assert.equal(f.stripe.calls.length, 0);
});

void test('a later partial refund preserves a recorded dispute while updating the known refunded amount', async t => {
  const f = await setup(t);
  await f.sell();
  const checkout = await f.checkout();
  const order = f.order(checkout.data.orderId);
  const { charge } = f.stripe.pay(order.session_id);
  await f.call('reconcile', { orderId: order.id });
  charge.disputed = true;
  assert.equal((await f.webhook('charge.dispute.created', { id: 'dp_fixture', charge: charge.id })).status, 200);
  Object.assign(charge, { disputed: false, amount_refunded: 2_000 });
  assert.equal((await f.webhook('charge.refunded', { id: charge.id })).status, 200);
  assert.equal(f.order(order.id).status, 'disputed');
  assert.equal(f.order(order.id).refunded_minor, 2_000);
  charge.amount_refunded = 0;
  await f.webhook('checkout.session.completed', { id: order.session_id });
  const purchase = (await f.call('purchases', {}, { method: 'GET' })).data.purchases[0];
  assert.equal(purchase.status, 'disputed');
  assert.equal(purchase.refundedMinor, 2_000);
  assert.equal(purchase.access, false);
  assert.equal((await f.checkout()).status, 409);
  assert.equal(f.stripe.sessions.size, 1);
});

void test('revoked package, changed manifest and expired review block purchased access and further sales', async (t) => {
  for (const reason of ['revoked', 'changed-manifest', 'expired-review']) {
    await t.test(reason, async (child) => {
      const f = await setup(child);
      await f.sell();
      const result = await f.checkout();
      const order = f.order(result.data.orderId);
      f.stripe.pay(order.session_id);
      assert.equal((await f.call('reconcile', { orderId: order.id })).data.purchase.access, true);
      if (reason === 'revoked') f.db.prepare("UPDATE sky_tool_packages SET status = 'revoked' WHERE package_key = ?").bind(f.saved.packageKey).run();
      if (reason === 'changed-manifest') f.db.prepare('UPDATE sky_tool_packages SET manifest_sha256 = ? WHERE package_key = ?').bind('f'.repeat(64), f.saved.packageKey).run();
      if (reason === 'expired-review') child.mock.method(Date, 'now', () => f.reviewExpiresAt + 1);
      const purchases = await f.call('purchases', {}, { method: 'GET' });
      assert.equal(purchases.data.purchases[0].access, false);
      assert.equal(purchases.data.purchases[0].endpointUrl, null);
      assert.equal((await f.call('offers', {}, { user: null, method: 'GET' })).data.offers.length, 0);
      assert.equal((await f.checkout({}, { user: 'other-buyer' })).status, 409);
    });
  }
});

void test('Stripe amount, currency, mode, destination, fee and identity mismatches never grant access', async (t) => {
  const mutations = {
    'session amount': ({ session }) => { session.amount_total = 1; },
    'session currency': ({ session }) => { session.currency = 'usd'; },
    'session mode': ({ session }) => { session.livemode = true; },
    'session owner': ({ session }) => { session.client_reference_id = 'other-order'; },
    'intent amount': ({ intent }) => { intent.amount = 1; },
    'intent currency': ({ intent }) => { intent.currency = 'usd'; },
    'intent mode': ({ intent }) => { intent.livemode = true; },
    'intent destination': ({ intent }) => { intent.transfer_data.destination = 'acct_attacker'; },
    'intent reduced seller transfer': ({ intent }) => { intent.transfer_data.amount = 1; },
    'intent fee': ({ intent }) => { intent.application_fee_amount = 0; },
    'intent owner': ({ intent }) => { intent.metadata.order_id = 'other-order'; },
    'charge amount': ({ charge }) => { charge.amount = 1; },
    'charge currency': ({ charge }) => { charge.currency = 'usd'; },
    'charge mode': ({ charge }) => { charge.livemode = true; },
    'charge intent': ({ charge }) => { charge.payment_intent = 'pi_other'; },
    'negative refund': ({ charge }) => { charge.amount_refunded = -1; },
    'fractional refund': ({ charge }) => { charge.amount_refunded = 0.5; },
    'excess refund': ({ charge }) => { charge.amount_refunded = 10_001; },
    'missing refund amount': ({ charge }) => { delete charge.amount_refunded; },
  };
  for (const [name, change] of Object.entries(mutations)) {
    await t.test(name, async (child) => {
      const f = await setup(child);
      await f.sell();
      const result = await f.checkout();
      const order = f.order(result.data.orderId);
      change(f.stripe.pay(order.session_id));
      const reconciliation = await f.call('reconcile', { orderId: order.id });
      assert.equal(reconciliation.status, 409, JSON.stringify(reconciliation.data));
      assert.equal(f.order(order.id).status, 'pending');
      assert.equal((await f.call('purchases', {}, { method: 'GET' })).data.purchases[0].access, false);
    });
  }
});

void test('unconfigured reads show setup state and writes cannot create charges', async (t) => {
  const f = await setup(t);
  for (const action of ['offers', 'seller', 'purchases']) {
    const response = await f.call(action, {}, { user: null, method: 'GET', runtime: {} });
    assert.equal(response.status, 200);
    assert.equal(response.data.configured, false);
  }
  for (const action of ['seller', 'offers', 'checkout', 'refund', 'reconcile'])
    assert.equal((await f.call(action, {}, { runtime: {} })).status, 503);
  assert.equal(f.stripe.calls.length, 0);
});

void test('unknown actions and unsupported methods are rejected before configuration and authentication', async (t) => {
  const f = await setup(t);
  for (const configuration of [{}, runtime]) {
    const options = { user: null, method: 'GET', runtime: configuration };
    for (const action of ['probe-id', 'status', 'constructor'])
      assert.equal((await f.call(action, {}, options)).status, 404);
    const checkout = await f.call('checkout', {}, options);
    assert.equal(checkout.status, 405);
    assert.equal(checkout.headers.get('Allow'), 'POST');
    const purchases = await f.call('purchases', {}, { ...options, method: 'POST' });
    assert.equal(purchases.status, 405);
    assert.equal(purchases.headers.get('Allow'), 'GET');
  }
  assert.equal(f.stripe.calls.length, 0);
});

void test('authentication, same-origin and live gateway checks reject untrusted requests', async (t) => {
  const f = await setup(t);
  assert.equal((await f.call('seller', {}, { method: 'GET', user: null })).status, 401);
  assert.equal((await f.call('seller', { action: 'onboard', email: 'seller@example.com' }, { user: null })).status, 401);
  assert.equal((await f.call('seller', { action: 'onboard', email: 'seller@example.com' }, { headers: { origin: 'https://attacker.example' } })).status, 403);
  assert.equal((await f.call('seller', {}, { method: 'GET', requestOrigin: 'https://attacker.example' })).status, 403);
  const live = { ...runtime, SKY_PAYMENTS_MODE: 'live', SKY_STRIPE_SECRET_KEY: ['sk', 'live', 'CommerceFixtureOnly'].join('_') };
  assert.equal((await f.call('seller', {}, { method: 'GET', runtime: live })).status, 401);
  assert.equal(f.stripe.calls.length, 0);
});

void test('offer CAS: concurrent creates and updates have one winner and preserve its values', async (t) => {
  const f = await setup(t);
  await f.call('seller', { action: 'onboard', email: 'seller@example.com' }, { user: 'seller' });
  const create = await Promise.all([3100, 4200].map((amountMinor) => f.call('offers', { ...f.offerInput, amountMinor }, { user: 'seller' })));
  assert.deepEqual(create.map((r) => r.status).sort((a, b) => a - b), [200, 409]);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_offers').first().n, 1);
  const first = create.find((r) => r.status === 200).data.offer;
  assert.equal(first.revision, 1);
  assert.equal(f.db.prepare('SELECT amount_minor AS amount FROM sky_commerce_offers').first().amount, first.amountMinor);
  const updates = await Promise.all([5300, 6400].map((amountMinor) => f.call('offers', {
    ...f.offerInput, expectedRevision: 1, amountMinor, refundPolicy: `条件${amountMinor}`,
  }, { user: 'seller' })));
  assert.deepEqual(updates.map((r) => r.status).sort((a, b) => a - b), [200, 409]);
  const winner = updates.find((r) => r.status === 200).data.offer;
  const row = f.db.prepare('SELECT * FROM sky_commerce_offers').first();
  assert.equal(winner.revision, 2);
  assert.equal(row.revision, 2);
  assert.equal(row.amount_minor, winner.amountMinor);
  assert.equal(row.refund_policy, winner.refundPolicy);
  const reread = await f.call('seller', {}, { user: 'seller', method: 'GET' });
  const resave = await f.call('offers', { ...f.offerInput, expectedRevision: reread.data.offers[0].revision, amountMinor: 7500 }, { user: 'seller' });
  assert.equal(resave.status, 200);
  assert.equal(resave.data.offer.revision, 3);
  assert.equal(resave.data.offer.amountMinor, 7500);
});

void test('offer CAS: missing/invalid/stale revisions and foreign owners never mutate rows', async (t) => {
  const f = await setup(t);
  await f.sell();
  const snapshot = () => JSON.stringify(f.db.prepare('SELECT * FROM sky_commerce_offers').all().results);
  const before = snapshot();
  const callsBefore = f.stripe.calls.length;
  for (const expectedRevision of [undefined, null, -1, 1.5, '1', true, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision, amountMinor: 9000 }, { user: 'seller' })).status, 400);
    assert.equal(snapshot(), before);
  }
  assert.equal(f.stripe.calls.length, callsBefore, 'invalid versions fail before provider lookup');
  for (const expectedRevision of [0, 2, 200]) {
    assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision, amountMinor: 9000 }, { user: 'seller' })).status, 409);
    assert.equal(snapshot(), before);
  }
  assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision: 1 }, { user: 'stranger' })).status, 403);
  assert.equal(snapshot(), before);
});

void test('offer CAS: missing update target cannot create; SQL owner and mode scopes hold', async (t) => {
  const f = await setup(t);
  await f.call('seller', { action: 'onboard', email: 'seller@example.com' }, { user: 'seller' });
  assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision: 1 }, { user: 'seller' })).status, 409);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_offers').first().n, 0);
  const row = await f.sell();
  const { skyCommerceStore } = await import('../lib/sky-commerce-store.ts');
  const store = skyCommerceStore(f.db);
  assert.equal(await store.saveOffer({ ...row, sellerUserId: 'stranger', amountMinor: 8000 }, 1), null);
  assert.equal(await store.saveOffer({ ...row, sellerUserId: 'stranger', amountMinor: 8000 }, 0), null);
  assert.equal(await store.saveOffer({ ...row, mode: 'live', amountMinor: 8000 }, 1), null);
  await assert.rejects(store.saveOffer(row, undefined), /Invalid expected/);
  await assert.rejects(store.saveOffer(row, -1), /Invalid expected/);
  assert.deepEqual({ ...await store.offer(row.packageKey, 'test') }, row);
});

void test('offer CAS: RETURNING is the saved operation even if another update wins before response', async (t) => {
  const f = await setup(t);
  const row = await f.sell();
  const { skyCommerceStore } = await import('../lib/sky-commerce-store.ts');
  const statements = [];
  const intercepted = {
    batch: (statements) => f.db.batch(statements),
    prepare(sql) {
      statements.push(sql);
      return { bind(...values) { return { async first() {
        const saved = f.db.prepare(sql).bind(...values).first();
        f.db.prepare('UPDATE sky_commerce_offers SET revision=revision+1, amount_minor=8700 WHERE package_key=?')
          .bind(row.packageKey).run();
        return saved;
      } }; } };
    },
  };
  const saved = await skyCommerceStore(intercepted).saveOffer({ ...row, amountMinor: 7600 }, 1);
  assert.equal(saved.revision, 2);
  assert.equal(saved.amountMinor, 7600);
  assert.equal(statements.length, 1, 'no post-write SELECT');
  assert.match(statements[0], /RETURNING/);
  const actual = await skyCommerceStore(f.db).offer(row.packageKey, 'test');
  assert.equal(actual.revision, 3);
  assert.equal(actual.amountMinor, 8700);
});

void test('offer CAS: price boundaries, checkout snapshots and review expiry remain enforced', async (t) => {
  const f = await setup(t);
  await f.sell();
  for (const amountMinor of [49, 100_000_000, 50.5]) {
    assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision: 1, amountMinor }, { user: 'seller' })).status, 400);
  }
  for (const amountMinor of [50, 99_999_999]) {
    const latest = (await f.call('seller', {}, { user: 'seller', method: 'GET' })).data.offers[0];
    const saved = await f.call('offers', { ...f.offerInput, expectedRevision: latest.revision, amountMinor }, { user: 'seller' });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.offer.amountMinor, amountMinor);
  }
  const checkout = await f.checkout();
  assert.equal(checkout.status, 200);
  const order = f.order(checkout.data.orderId);
  assert.equal(order.offer_revision, 3);
  assert.equal(order.amount_minor, 99_999_999);
  assert.equal(order.commission_minor, 9_999_999);
  const saved = await f.call('offers', { ...f.offerInput, expectedRevision: 3, amountMinor: 80 }, { user: 'seller' });
  assert.equal(saved.status, 200);
  assert.deepEqual(f.order(order.id), order);
  assert.equal((await f.checkout({ offerRevision: 3 })).status, 409);
  assert.equal((await f.checkout({ offerRevision: 4 })).status, 409, 'old pending order cannot silently use new terms');
  t.mock.method(Date, 'now', () => f.reviewExpiresAt + 1);
  assert.equal((await f.call('offers', { ...f.offerInput, expectedRevision: 4 }, { user: 'seller' })).status, 409);
  assert.equal(f.db.prepare('SELECT revision FROM sky_commerce_offers').first().revision, 4);
});

void test('an Akira Agent is connected before a 300 yen sandbox order is captured, and only the buyer can use it', async t => {
  const f = await setup(t);
  await f.sell();
  const updated = await f.call('offers', { ...f.offerInput, expectedRevision: 1, amountMinor: 300 }, { user: 'seller' });
  assert.equal(updated.status, 200);
  const endpoint = 'https://tool.example/mcp';
  const secret = 'akira-fixture-key-with-at-least-32-characters';
  const settings = { ...runtime, SKY_AKIRA_AGENT_ENDPOINT: endpoint, SKY_AKIRA_AGENT_SECRET: secret };
  const events = [];
  const agentFetcher = async (url, init) => {
    assert.equal(String(url), endpoint);
    const request = JSON.parse(init.body);
    const phase = f.order(orderId).status === 'paid' ? 'use' : 'probe';
    const access = await verifySkyPurchaseAccess(new Headers(init.headers).get('x-noah-managed-agent'), secret, {
      endpoint, packageKey: f.saved.packageKey, digest: f.saved.manifestSha256, mode: 'test', phase,
    });
    assert.equal(access?.order, orderId);
    events.push([request.method, phase]);
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const result = request.method === 'initialize' ? { protocolVersion: request.params.protocolVersion, serverInfo: { name: 'Akira test' } }
      : request.method === 'tools/list' ? { tools: [{ name: 'normalize_text', annotations: { readOnlyHint: true } }] }
        : { content: [{ type: 'text', text: request.params.arguments.text.trim() }] };
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  };
  const options = { runtime: settings, agentFetcher };
  const checkout = await f.checkout({}, options);
  assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
  const orderId = checkout.data.orderId;
  assert.equal(f.order(orderId).amount_minor, 300);
  assert.equal((await f.call('reconcile', { orderId }, options)).data.purchase.access, false);
  const denied = await f.call('agent', { orderId, tool: 'normalize_text', args: { text: 'x' } }, options);
  assert.equal(denied.status, 403);
  const { intent, session } = f.stripe.pay(f.order(orderId).session_id);
  assert.equal(intent.status, 'requires_capture');
  assert.equal(events.length, 0);
  const callback = await f.webhook('checkout.session.completed', { id: session.id }, options);
  assert.equal(callback.status, 200, JSON.stringify(callback.data));
  assert.deepEqual(events.map(entry => entry[0]), ['initialize', 'notifications/initialized', 'tools/list']);
  assert.equal(intent.status, 'succeeded');
  assert.equal(intent.amount_received, 300);
  assert.equal(f.order(orderId).status, 'paid');
  const purchases = await f.call('purchases', {}, { ...options, method: 'GET' });
  assert.equal(purchases.data.purchases[0].connected, true);
  const duplicate = await f.webhook('checkout.session.completed', { id: session.id }, options);
  assert.equal(duplicate.status, 200);
  assert.equal(f.stripe.calls.filter(call => call.path.endsWith('/capture')).length, 1);
  const use = { orderId, tool: 'normalize_text', args: { text: ' test  ' } };
  assert.equal((await f.call('agent', use, { ...options, user: 'other' })).status, 404);
  assert.equal((await f.call('agent', use, options)).data.result.content[0].text, 'test');
  assert.equal((await f.call('refund', { orderId }, { ...options, user: 'seller' })).status, 200);
  assert.equal((await f.call('agent', use, options)).status, 403);
});

void test('an unavailable Akira Agent cancels authorization without capture or buyer access', async t => {
  const f = await setup(t);
  await f.sell();
  const options = {
    runtime: { ...runtime, SKY_AKIRA_AGENT_ENDPOINT: 'https://tool.example/mcp', SKY_AKIRA_AGENT_SECRET: 'akira-fixture-key-with-at-least-32-characters' },
    agentFetcher: async () => new Response(null, { status: 503 }),
  };
  const checkout = await f.checkout({}, options);
  assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
  const orderId = checkout.data.orderId;
  const { session, intent } = f.stripe.pay(f.order(orderId).session_id);
  const result = await f.webhook('checkout.session.completed', { id: session.id }, options);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(intent.status, 'canceled');
  assert.equal(f.order(orderId).status, 'failed');
  assert.equal(f.stripe.calls.filter(call => call.path.endsWith('/capture')).length, 0);
  assert.equal((await f.call('purchases', {}, { ...options, method: 'GET' })).data.purchases[0].access, false);
});

void test('native Akira sandbox registers the recipient, captures only after MCP, and isolates its orders', async t => {
  const f = await setup(t);
  const requestOrigin = 'http://localhost:3107';
  const endpoint = 'https://tool.example/mcp';
  const secret = 'akira-fixture-key-with-at-least-32-characters';
  const runtime = {
    SKY_PAYMENTS_PROVIDER: 'akira', SKY_PAYMENTS_MODE: 'test', SKY_PAYMENT_ORIGIN: requestOrigin,
    SKY_AKIRA_AGENT_ENDPOINT: endpoint, SKY_AKIRA_AGENT_SECRET: secret,
  };
  let orderId;
  let failConnection = false;
  const agentFetcher = async (url, init) => {
    assert.equal(String(url), endpoint);
    if (failConnection) return new Response(null, { status: 503 });
    const order = f.order(orderId);
    const phase = order.status === 'paid' ? 'use' : 'probe';
    const access = await verifySkyPurchaseAccess(new Headers(init.headers).get('x-noah-managed-agent'), secret, {
      endpoint, packageKey: f.saved.packageKey, digest: f.saved.manifestSha256, mode: 'akira_test', phase,
    });
    assert.equal(access?.order, orderId);
    const request = JSON.parse(init.body);
    if (phase === 'probe') {
      assert.equal(order.status, 'pending');
      assert.equal(order.payment_intent_id, `akira-payment:${orderId}`);
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const result = request.method === 'initialize' ? { protocolVersion: request.params.protocolVersion, serverInfo: { name: 'Akira' } }
      : request.method === 'tools/list' ? { tools: [{ name: 'normalize_text', annotations: { readOnlyHint: true } }] }
        : { content: [{ type: 'text', text: request.params.arguments.text.trim() }] };
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  };
  const options = { runtime, requestOrigin, headers: { origin: requestOrigin }, agentFetcher };
  const call = (action, input, overrides) => f.call(action, input, { ...options, ...overrides });
  assert.equal((await call('seller', { action: 'onboard' }, { runtime: { ...runtime, SKY_PAYMENTS_MODE: 'live' } })).status, 503);
  assert.equal((await call('seller', { action: 'onboard' }, { headers: { origin: 'https://invalid.example' } })).status, 403);
  for (let n = 0; n < 2; n++) {
    assert.deepEqual((await call('seller', { action: 'onboard' }, { user: 'seller' })).data, { registered: true });
  }
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM sky_commerce_sellers').first().n, 1);
  const sale = await call('offers', { ...f.offerInput, amountMinor: 300 }, { user: 'seller' });
  assert.equal(sale.status, 200, JSON.stringify(sale.data));
  const request = { packageKey: f.saved.packageKey, offerRevision: sale.data.offer.revision, amountMinor: 1 };
  const checkout = await call('checkout', request);
  assert.equal(checkout.status, 200, JSON.stringify(checkout.data));
  assert.equal(checkout.data.authorized, true);
  orderId = checkout.data.orderId;
  assert.equal(f.order(orderId).amount_minor, 300);
  // 2026-12-11 の本人の決定で、アキラ決済の道の注文の会社の取り分は 0（作業票 220 の表）。Stripe の道は 10% のまま。
  assert.equal(f.order(orderId).commission_minor, 0);
  const use = { orderId, tool: 'normalize_text', args: { text: ' test ' } };
  assert.equal((await call('agent', use)).status, 403);
  assert.equal((await call('reconcile', { orderId }, { user: 'other' })).status, 404);
  assert.equal((await f.call('reconcile', { orderId })).status, 404, 'Stripe test cannot see native orders');
  for (const result of await Promise.all([call('reconcile', { orderId }), call('reconcile', { orderId })])) {
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.purchase.connected, true);
  }
  const events = () => f.db.prepare('SELECT id FROM sky_commerce_events WHERE order_id = ? ORDER BY rowid').bind(orderId).all().results.map(row => row.id);
  assert.deepEqual(events(), [`akira-payment:${orderId}:authorized`, `akira-connect:${orderId}`, `akira-payment:${orderId}:captured`]);
  assert.equal((await call('agent', use)).data.result.content[0].text, 'test');
  assert.equal((await call('refund', { orderId }, { user: 'seller' })).data.purchase.refundedMinor, 300);
  assert.equal((await call('agent', use)).status, 403);
  failConnection = true;
  orderId = (await call('checkout', request)).data.orderId;
  const failed = await call('reconcile', { orderId });
  assert.equal(failed.data.purchase.status, 'failed');
  assert.equal(failed.data.purchase.access, false);
  assert.deepEqual(events(), [`akira-payment:${orderId}:authorized`, `akira-connect:${orderId}`, `akira-payment:${orderId}:canceled`]);
  orderId = (await call('checkout', request)).data.orderId;
  f.db.prepare('UPDATE sky_commerce_orders SET created_at = ? WHERE id = ?').bind(Date.now() - 31 * 60 * 1000, orderId).run();
  assert.equal((await call('reconcile', { orderId })).data.purchase.status, 'expired');
  assert.deepEqual(events(), [`akira-payment:${orderId}:authorized`, `akira-payment:${orderId}:expired`]);
  assert.deepEqual(f.stripe.calls, []);
});

void test('hosted Akira demo seeds one approved 300 yen offer and connects its bundled MCP Agent', async t => {
  const f = await setup(t);
  const { AKIRA_DEMO_ORIGIN, AKIRA_DEMO_ENDPOINT, seedAkiraDemo, akiraDemoMcp } = await import('../lib/sky-akira-demo.ts');
  const { skyCommerce } = await import('../lib/sky-commerce.ts');
  const { skyPurchaseConnection } = await import('../lib/sky-purchase-connection.ts');
  const packageKey = await seedAkiraDemo(f.db);
  assert.equal(await seedAkiraDemo(f.db), packageKey);
  const secret = '1234567890abcdef'.repeat(4);
  const connection = skyPurchaseConnection({ SKY_AKIRA_AGENT_ENDPOINT: AKIRA_DEMO_ENDPOINT, SKY_AKIRA_AGENT_SECRET: secret },
    (url, init) => akiraDemoMcp(new Request(url, init), secret));
  const demo = skyCommerce(f.db, { mode: 'test', provider: 'akira', origin: AKIRA_DEMO_ORIGIN, packageKey }, f.stripe.fetcher, undefined, connection);
  const [offer] = await demo.offers();
  assert.equal(offer.amountMinor, 300);
  const checkout = await demo.checkout('buyer', { packageKey, offerRevision: offer.revision });
  assert.equal(checkout.authorized, true);
  assert.equal(f.order(checkout.orderId).status, 'pending');
  const purchase = await demo.reconcile('buyer', checkout.orderId);
  assert.equal(purchase.connected, true);
  assert.equal(purchase.status, 'paid');
  assert.equal((await demo.agent('buyer', checkout.orderId, 'normalize_text', { text: ' x   y ' })).content[0].text, 'x y');
  assert.equal(f.stripe.calls.length, 0);
});

void test('public Akira demo fails closed while eSIM verification is unconfigured', async t => {
  const f = await setup(t);
  const { AKIRA_DEMO_ORIGIN, seedAkiraDemo } = await import('../lib/sky-akira-demo.ts');
  const { mainPageStatus } = await import('../services/sky-web/main-page-policy.mjs');
  assert.equal(mainPageStatus('/noah/account/login'), 410);
  const packageKey = await seedAkiraDemo(f.db);
  const runtime = { SKY_AKIRA_HOSTED_TEST: 'true', SKY_AKIRA_DEMO_KEY: 'fedcba9876543210'.repeat(4) };
  const response = await handleSkyCommerce(new Request(AKIRA_DEMO_ORIGIN + '/api/sky/commerce/checkout', {
    method: 'POST', headers: { origin: AKIRA_DEMO_ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ packageKey, offerRevision: 1 }),
  }), 'checkout', f.db, runtime, f.stripe.fetcher);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'akira_esim_unavailable');
  assert.deepEqual(f.stripe.calls, []);
});

void test('public offers identify the hosted purchase demo while seller reads and writes stay closed', async t => {
  const f = await setup(t);
  const { AKIRA_DEMO_ORIGIN } = await import('../lib/sky-akira-demo.ts');
  const config = { SKY_AKIRA_HOSTED_TEST: 'true', SKY_AKIRA_DEMO_KEY: 'fedcba9876543210'.repeat(4) };
  const call = method => handleSkyCommerce(new Request(AKIRA_DEMO_ORIGIN + '/api/sky/commerce/seller',
    { method, headers: {origin: AKIRA_DEMO_ORIGIN} }), 'seller', f.db, config, f.stripe.fetcher);
  const offers = await handleSkyCommerce(new Request(AKIRA_DEMO_ORIGIN + '/api/sky/commerce/offers'),
    'offers', f.db, config, f.stripe.fetcher);
  assert.equal(offers.status, 200);
  assert.equal((await offers.json()).identity, 'esim');
  assert.equal((await call('GET')).status, 404);
  assert.equal((await call('POST')).status, 404);
  assert.deepEqual(f.stripe.calls, []);
});

// ---- 利用者の Agent と、Agent でない Tool（審議の記録 noah-fees の R-noah-fees-01、W-noah-fees-2 の条件 1〜3）----
// Stripe の道は、利用者の Agent の買い切りを扱わない。Agent でない Tool は、今までどおり 10%。
// 見分けは、出品者が書けない印（Noah の登録の行と合う、配布の固定版。lib/sky-package-kind.ts）。

const { NOAH_AGENT_LABEL_SELLER_TEXT } = await import('../lib/noah-fee-text.ts');
const feeHex = (text) => createHash('sha256').update(text).digest('hex');
const AGENT_NOT_SOLD = /この決済（Stripe）では/u;
const KIND_UNREADABLE = /AgentかToolかを、Noahの記録で確かめられません/u;

/** 審査済みの包みを 1 つ足す。artifact を付ける時は、包みの表の本物の入口（create）が、Noah の登録の行と突き合わせる。 */
async function feePackage(f, { name, id, tags, categories, artifact } = {}) {
  const draft = createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: `https://github.com/example/${name}`,
    developerName: 'Test Seller', developerId: 'test-seller', name, license: 'MIT' });
  draft.pricing.model = 'external_contract';
  if (id) draft.id = id;
  if (tags) draft.fund.tags = tags;
  if (categories) draft.fund.categories = categories;
  if (artifact) draft.source.artifact = artifact;
  const saved = await skyToolPackageStore(f.db).create('seller', draft);
  if (!saved) return null;
  f.db.prepare("UPDATE sky_tool_packages SET status = 'verified', published_at = ? WHERE package_key = ?").bind(Date.now(), saved.packageKey).run();
  f.db.prepare(`INSERT INTO sky_tool_package_reviews
    (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(`review-${saved.packageKey}`, saved.packageKey, saved.manifestSha256,
    'reviewer', 'verified', '{}', '[]', 'Fixture review', Date.now(), Date.now() + 60_000).run();
  return saved;
}

/** 利用者が Noah に登録した Agent の行（Noah が書く行）と、それを指す配布の固定版。 */
function noahUpload(f, owner = 'seller') {
  const uploadId = crypto.randomUUID();
  const artifact = { schema: 'noah-source/1', uploadId, uploadManifestSha256: feeHex(`manifest:${uploadId}`),
    sha256: feeHex(`source:${uploadId}`), originalSha256: feeHex(`source:${uploadId}`), name: 'agent.zip', bytes: 1234 };
  f.db.prepare(`INSERT INTO noah_agent_uploads
    (id, owner_id, manifest, manifest_sha256, source_key, source_name, source_bytes, source_sha256, upload_state, created_at)
    VALUES (?,?,?,?,?,?,?,?,'ready',?)`)
    .bind(uploadId, owner, '{}', artifact.uploadManifestSha256, `noah/uploads/${uploadId}`, artifact.name, artifact.bytes, artifact.sha256, Date.now()).run();
  return { uploadId, artifact };
}

/** この変更の前からある、売っている条件（入口を通さずに置く）。 */
function oldOffer(f, saved, amountMinor = 10_000) {
  f.db.prepare(`INSERT INTO sky_commerce_offers
    (package_key,seller_user_id,mode,manifest_sha256,amount_minor,currency,revision,active,terms_url,refund_policy,updated_at)
    VALUES (?,?,?,?,?,?,1,1,?,?,?)`)
    .bind(saved.packageKey, 'seller', 'test', saved.manifestSha256, amountMinor, 'jpy', 'https://seller.example/terms', '返金は提供者へ。', Date.now()).run();
}
const feeCounts = (f) => ({
  orders: f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_orders').first().n,
  sessions: f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').length,
});
const feeOffer = (saved, extra = {}) => ({ expectedRevision: 0, packageKey: saved.packageKey, amountMinor: 10_000, currency: 'jpy', active: true,
  termsUrl: 'https://seller.example/terms', refundPolicy: '返金は提供者へ。', ...extra });

void test('fees-2: nothing the seller writes lowers the rate; a Tool stays at 10%, and a package the seller labels as an Agent without a Noah record gets no rate and is not sold', async (t) => {
  const f = await setup(t);
  await f.sell();
  const plain = f.order((await f.checkout()).data.orderId);
  // 出品者が、自分で Agent と分類した包みで、Noah の登録の記録が無い物。10% にも 0% にもせず、率を決めずに止める。
  // （1 回目の実装は、ここで 0% になった。2 回目は 10% になった。）
  let n = 0;
  for (const label of [{ tags: ['agent'] }, { tags: ['道具', ' エージェント '] }, { categories: ['Agent'] }, { tags: ['agent', 'エージェント', 'Agent'], categories: ['agent', 'エージェント'] }]) {
    const labelled = await feePackage(f, { name: `agent-labelled-${String(n += 1)}`, ...label });
    const start = await f.call('offers', feeOffer(labelled), { user: 'seller' });
    assert.equal(start.status, 403, JSON.stringify(start.data));
    assert.match(start.data.error, KIND_UNREADABLE);
    // 登録しても、この決済では売れない。「先に登録」とは言わず、今できる事だけを言う。
    assert.ok(start.data.error.endsWith(NOAH_AGENT_LABEL_SELLER_TEXT), start.data.error);
    assert.doesNotMatch(start.data.error, /先に、?Agent/u);
    oldOffer(f, labelled);
    const counts = feeCounts(f);
    const refused = await f.call('checkout', { packageKey: labelled.packageKey, offerRevision: 1 });
    assert.equal(refused.status, 409, JSON.stringify(refused.data));
    assert.match(refused.data.error, KIND_UNREADABLE);
    assert.doesNotMatch(refused.data.error, /登録してください|見直してください/u, '買う人には、売る人向けの文を出さない');
    assert.deepEqual(feeCounts(f), counts);
    // 止める保存は通る。
    assert.equal((await f.call('offers', feeOffer(labelled, { active: false, expectedRevision: 1 }), { user: 'seller' })).status, 200);
  }
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_orders WHERE commission_minor = 0').first().n, 0, '分類を書いて、率が下がった注文は 0');
  // 名前や、Agent そのものではない分類（agent-tools など）は、何を書いても Tool の 10% のまま。
  const tagged = await feePackage(f, { name: 'Agent', tags: ['agent-tools', 'free', '0%'], categories: ['Agent向けの道具'] });
  assert.equal((await f.call('offers', feeOffer(tagged), { user: 'seller' })).status, 200);
  const bought = await f.call('checkout', { packageKey: tagged.packageKey, offerRevision: 1 });
  assert.equal(bought.status, 200, JSON.stringify(bought.data));
  const order = f.order(bought.data.orderId);
  assert.deepEqual([order.amount_minor, order.commission_minor], [plain.amount_minor, plain.commission_minor]);
  assert.equal(order.commission_minor, 1_000);
  for (const id of [plain.id, order.id])
    assert.equal(f.db.prepare("SELECT status FROM sky_commerce_events WHERE id = ?").bind(`fee-rule:${id}`).first().status, 'take:tool:1000:no_noah_record');
  const creation = f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').at(-1);
  assert.equal(creation.parameters.get('payment_intent_data[application_fee_amount]'), '1000');
});

void test('fees-2: a user Agent confirmed by the Noah record cannot start a sale or a new order on the Stripe path, and no 0% charge is ever created there', async (t) => {
  const f = await setup(t);
  await f.sell();
  const { artifact } = noahUpload(f);
  const agent = await feePackage(f, { name: 'user-agent', artifact });
  assert.ok(agent, '登録の行と合う固定版は、包みの表に入る');
  // 売り始める保存は断る。止める保存は通る。
  const start = await f.call('offers', feeOffer(agent), { user: 'seller' });
  // 売る側の画面は 409 を「版の食い違い」と読むので、この断りは 403。
  assert.equal(start.status, 403, JSON.stringify(start.data));
  assert.match(start.data.error, AGENT_NOT_SOLD);
  assert.match(start.data.error, /会社の手数料は0%/u);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_offers WHERE package_key = ?').bind(agent.packageKey).first().n, 0);
  const stop = await f.call('offers', feeOffer(agent, { active: false }), { user: 'seller' });
  assert.equal(stop.status, 200, JSON.stringify(stop.data));
  assert.equal(stop.data.offer.active, 0);
  // この変更の前から売っていた条件が残っていても、新しい注文は作らない。
  f.db.prepare('UPDATE sky_commerce_offers SET active = 1 WHERE package_key = ?').bind(agent.packageKey).run();
  const before = feeCounts(f);
  for (let round = 0; round < 2; round += 1) {
    const refused = await f.call('checkout', { packageKey: agent.packageKey, offerRevision: 1 });
    assert.equal(refused.status, 409, JSON.stringify(refused.data));
    assert.match(refused.data.error, AGENT_NOT_SOLD);
  }
  assert.deepEqual(feeCounts(f), before, '注文も、Stripe の支払い画面も、増えない');
  // Stripe の道に、会社の取り分が 0 の請求は 1 つも無い（会社が決済の実費を払う行が 0）。
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sky_commerce_orders WHERE mode IN ('test','live') AND commission_minor = 0").first().n, 0);
  assert.equal(f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions' &&
    call.parameters.get('payment_intent_data[application_fee_amount]') !== String(Math.floor(Number(call.parameters.get('line_items[0][price_data][unit_amount]')) / 10))).length, 0);
  // 出品者が、ほかの人の Agent の固定版を写しても、包みの表に入らない（印を自分で書けない）。
  const other = noahUpload(f, 'someone-else');
  assert.equal(await feePackage(f, { name: 'copied-artifact', artifact: other.artifact }), null);
});

void test('fees-2: an unpaid order made before the change at 10% is still payable at the amount copied on the order', async (t) => {
  const f = await setup(t);
  await f.sell();
  const { artifact } = noahUpload(f);
  const agent = await feePackage(f, { name: 'user-agent-old-order', artifact });
  oldOffer(f, agent);
  const at = Date.now() - 60_000;
  const insert = (id, buyer) => f.db.prepare(`INSERT INTO sky_commerce_orders
    (id,buyer_user_id,seller_user_id,mode,package_key,manifest_sha256,name,amount_minor,commission_minor,currency,
     account_id,offer_revision,terms_url,refund_policy,status,active_key,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, buyer, 'seller', 'test', agent.packageKey, agent.manifestSha256, 'user-agent-old-order', 10_000, 1_000, 'jpy',
      'acct_1', 1, 'https://seller.example/terms', '返金は提供者へ。', 'pending', JSON.stringify(['test', buyer, agent.packageKey]), at, at).run();
  // 1. 支払い画面を、まだ作っていない注文。
  insert('00000000-0000-4000-8000-00000000000a', 'buyer');
  const resumed = await f.call('checkout', { packageKey: agent.packageKey, offerRevision: 1 });
  assert.equal(resumed.status, 200, JSON.stringify(resumed.data));
  assert.equal(resumed.data.orderId, '00000000-0000-4000-8000-00000000000a');
  const creation = f.stripe.calls.filter((call) => call.path === '/v1/checkout/sessions').at(-1);
  assert.equal(creation.parameters.get('payment_intent_data[application_fee_amount]'), '1000');
  // 2. もう一度押しても、同じ支払い画面（注文は 1 つのまま）。
  assert.equal((await f.call('checkout', { packageKey: agent.packageKey, offerRevision: 1 })).data.url, resumed.data.url);
  const order = f.order(resumed.data.orderId);
  f.stripe.pay(order.session_id);
  assert.equal((await f.webhook('checkout.session.completed', { id: order.session_id })).status, 200);
  const paid = f.order(order.id);
  assert.deepEqual([paid.status, paid.amount_minor, paid.commission_minor], ['paid', 10_000, 1_000]);
  assert.equal(f.stripe.intents.get(paid.payment_intent_id).application_fee_amount, 1_000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_events WHERE id = ?').bind(`fee-rule:${order.id}`).first().n, 0, '前の注文に、率の控えを後から足さない');
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_orders WHERE package_key = ?').bind(agent.packageKey).first().n, 1);
  // 3. 別の人の新しい注文は、作らない。
  assert.equal((await f.call('checkout', { packageKey: agent.packageKey, offerRevision: 1 }, { user: 'another-buyer' })).status, 409);
});

void test('fees-2: when the mark cannot be read, no rate is decided; the order is not created and the reason is returned', async (t) => {
  const f = await setup(t);
  await f.sell();
  const { artifact, uploadId } = noahUpload(f);
  const agent = await feePackage(f, { name: 'user-agent-unreadable', artifact });
  oldOffer(f, agent);
  const formId = await feePackage(f, { name: 'noah-form-id', id: `dev.noah-0123456789abcdef.agent-${crypto.randomUUID()}` });
  oldOffer(f, formId);
  const before = feeCounts(f);
  const buy = (saved) => f.call('checkout', { packageKey: saved.packageKey, offerRevision: 1 });
  // Noah の公開の ID なのに、Noah が作った固定版が無い。
  const form = await buy(formId);
  assert.equal(form.status, 409);
  assert.match(form.data.error, KIND_UNREADABLE);
  assert.match(form.data.error, /配布の固定版の記録がありません/u);
  assert.equal((await f.call('offers', feeOffer(formId, { expectedRevision: 1 }), { user: 'seller' })).status, 403);
  // 固定版が、Noah の登録の行と合わない。
  f.db.prepare('UPDATE noah_agent_uploads SET source_sha256 = ? WHERE id = ?').bind('0'.repeat(64), uploadId).run();
  const mismatch = await buy(agent);
  assert.equal(mismatch.status, 409);
  assert.match(mismatch.data.error, /Noahの登録の記録と合いません/u);
  // Noah の登録の表が読めない。
  f.db.sqlite.exec('ALTER TABLE noah_agent_uploads RENAME TO noah_agent_uploads_away');
  const unreadable = await buy(agent);
  assert.equal(unreadable.status, 503);
  assert.match(unreadable.data.error, /今は読めません/u);
  assert.deepEqual(feeCounts(f), before);
  // Tool は、Noah の登録の表を読まないので、表が無い所でも、今までどおり 10% で買える。
  const tool = await f.checkout();
  assert.equal(tool.status, 200, JSON.stringify(tool.data));
  assert.equal(f.order(tool.data.orderId).commission_minor, 1_000);
  // 登録を消した後（行は残る）も、Agent は Agent のまま。
  f.db.sqlite.exec('ALTER TABLE noah_agent_uploads_away RENAME TO noah_agent_uploads');
  f.db.prepare('UPDATE noah_agent_uploads SET source_sha256 = ?, deleted_at = ? WHERE id = ?').bind(artifact.sha256, Date.now(), uploadId).run();
  const removed = await buy(agent);
  assert.equal(removed.status, 409);
  assert.match(removed.data.error, AGENT_NOT_SOLD);
});

void test('fees-2: two checkouts at the same time make one order and one copy of the decided rate', async (t) => {
  const f = await setup(t);
  await f.sell();
  const [first, second] = await Promise.all([f.checkout(), f.checkout()]);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(second.data.orderId, first.data.orderId);
  await f.checkout();
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sky_commerce_orders').first().n, 1);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sky_commerce_events WHERE id LIKE 'fee-rule:%'").first().n, 1);
});

void test('fees-2: with payments unconfigured, the existing answers are byte-for-byte the same and nothing is read to decide a rate', async (t) => {
  const f = await setup(t);
  const closed = { prepare() { throw new Error('閉じている時は、DB を読まない'); }, batch() { throw new Error('閉じている時は、DB を読まない'); } };
  const send = async (action, method, body) => {
    const response = await handleSkyCommerce(new Request(`${origin}/api/sky/commerce/${action}`, {
      method, headers: { 'oai-authenticated-user-id': 'buyer', ...(method === 'POST' ? { origin, 'content-type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    }), action, closed, {}, f.stripe.fetcher);
    return [response.status, await response.text()];
  };
  const unconfigured = '{"configured":false,"mode":null,"offers":[],"packages":[],"seller":null,"sales":[],"purchases":[]}';
  for (const action of ['offers', 'seller', 'purchases']) assert.deepEqual(await send(action, 'GET'), [200, unconfigured], action);
  const refused = '{"error":"決済の接続設定が完了していません。"}';
  assert.deepEqual(await send('checkout', 'POST', { packageKey: f.saved.packageKey, offerRevision: 1 }), [503, refused]);
  assert.deepEqual(await send('offers', 'POST', f.offerInput), [503, refused]);
  assert.deepEqual(f.stripe.calls, []);
});

void test('fees-2: the market does not show a price for what this payment cannot sell; the seller screen data and the market say which kind each package is', async (t) => {
  const f = await setup(t);
  await f.sell();
  const agent = await feePackage(f, { name: 'listed-user-agent', artifact: noahUpload(f).artifact });
  const labelled = await feePackage(f, { name: 'listed-labelled', tags: ['agent'] });
  for (const saved of [agent, labelled]) oldOffer(f, saved);
  const board = (await f.call('offers', {}, { user: null, method: 'GET' })).data;
  assert.deepEqual(board.offers.map((offer) => [offer.packageKey, offer.saleKind]), [[f.saved.packageKey, 'tool']]);
  assert.deepEqual(board.unsold.sort((a, b) => a.saleKind.localeCompare(b.saleKind)),
    [{ packageKey: agent.packageKey, saleKind: 'agent' }, { packageKey: labelled.packageKey, saleKind: 'unknown' }], '値段も販売条件も入れない');
  const packages = (await f.call('seller', {}, { user: 'seller', method: 'GET' })).data.packages;
  assert.deepEqual(Object.fromEntries(packages.map((item) => [item.packageKey, item.saleKind])),
    { [f.saved.packageKey]: 'tool', [agent.packageKey]: 'agent', [labelled.packageKey]: 'unknown' });
  // 買えない物が無い時は、返事に unsold の欄を足さない。
  f.db.prepare('UPDATE sky_commerce_offers SET active = 0 WHERE package_key <> ?').bind(f.saved.packageKey).run();
  assert.equal('unsold' in (await f.call('offers', {}, { user: null, method: 'GET' })).data, false);
});

void test('fees-2: when the note of the decided rate cannot be written, the order goes on at the same amount and the failure is left in the operator log', async (t) => {
  const f = await setup(t);
  await f.sell();
  f.db.sqlite.exec("CREATE TRIGGER fee_note_fails BEFORE INSERT ON sky_commerce_events WHEN NEW.id LIKE 'fee-rule:%' BEGIN SELECT RAISE(ABORT, 'no note'); END");
  const logged = t.mock.method(console, 'error', () => undefined);
  const bought = await f.checkout();
  assert.equal(bought.status, 200, JSON.stringify(bought.data));
  assert.equal(f.order(bought.data.orderId).commission_minor, 1_000);
  const notes = logged.mock.calls.filter((call) => call.arguments[0] === '[sky-commerce] fee_rule_note_failed');
  assert.equal(notes.length, 1);
  const { reason, ...note } = notes[0].arguments[1];
  assert.deepEqual(note, { orderId: bought.data.orderId, kind: 'tool', bps: 1_000, basis: 'no_noah_record' });
  assert.equal(typeof reason, 'string');
});

void test('417 E4: 名義が売り買いで替わった後は、期限まで、替わる前の値段でだけ売れる。止める保存は通る', async (t) => {
  const f = await setup(t);
  await f.sell();
  const toolId = f.saved.manifest.id;
  f.db.sqlite.exec('CREATE TABLE IF NOT EXISTS noah_akira_titles (id TEXT PRIMARY KEY, realm TEXT, agent_ref TEXT, owner_id TEXT, cause TEXT, trade_id TEXT, effective_at INTEGER, recorded_by TEXT, created_at INTEGER)');
  f.db.prepare("INSERT INTO noah_akira_titles (id,realm,agent_ref,owner_id,cause,trade_id,effective_at,recorded_by,created_at) VALUES ('t','test',?,'seller','trade','trade-1',?,'akira',1)").bind(toolId, Date.now()).run();
  // 前の持ち主が、前の版に付けた値段。
  f.db.prepare(`INSERT INTO sky_commerce_offers (package_key,seller_user_id,mode,manifest_sha256,amount_minor,currency,revision,active,terms_url,refund_policy,updated_at)
    VALUES (?,'before','test',?,10000,'jpy',1,0,'https://seller.example/terms','返金の決まり',1)`).bind(`${toolId}@0.0.1`, 'a'.repeat(64)).run();
  const open = { ...runtime, NOAH_AKIRA_RULES: '{"titleOpen":true}', NOAH_MARKET_RULES: '{"lockOpen":true}' };
  const save = (input, use) => f.call('offers', { ...f.offerInput, ...input }, { user: 'seller', runtime: use });
  const refused = await save({ expectedRevision: 1, amountMinor: 12_000 }, open);
  assert.equal(refused.status, 409);
  assert.match(refused.data.error, /まで値段を変えられません/);
  assert.equal((await save({ expectedRevision: 1 }, open)).status, 200, '同じ値段');
  assert.equal((await save({ expectedRevision: 2, amountMinor: 12_000, active: false }, open)).status, 200, '止める保存');
  assert.equal((await save({ expectedRevision: 3, amountMinor: 12_000 }, open)).status, 409, '止めた行に書いた別の値段では、売り始められない');
  assert.equal((await save({ expectedRevision: 3, amountMinor: 13_000 }, runtime)).status, 200, '設定が閉の時は、今までどおり');
});
