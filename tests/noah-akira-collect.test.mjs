// アキラ決済の集金（task 213 の手順 10）。決済会社は、試験の中の偽の fetch（番号ごとに、決めた答えを返す）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

import { akiraFixture, SAMPLE_RULES, NOW } from './fixtures/noah/akira.mjs';
import { akiraStripe } from '../lib/noah-akira-stripe.ts';
import { createNoahAkiraCollect, createNoahAkiraWebhook } from '../lib/noah-akira-collect.ts';

const MONTH = '2026-12';
const DAY = 86_400_000;
const KEY = 'sk_test_AkiraCollectFixtureOnly';
const WHSEC = 'whsec_AkiraCollectFixture';

/** 偽の決済会社。f.confirm で確定の結果、f.fee で実費、f.setup で登録の結果を決める。 */
function fakeStripe() {
  const state = { creates: 0, refunds: [], customers: 0, confirm: 'succeeded', fee: 54, setup: { status: 'complete', customer: 'cus_1' }, intents: new Map(), sessions: new Map(), disputes: new Map(), seq: 0 };
  const charge = (intent) => ({ id: `ch_${intent.id.slice(3)}`, amount_refunded: 0, disputed: false, balance_transaction: intent.fee === null ? null : { fee: intent.fee } });
  const view = (intent) => ({ ...intent, livemode: false, currency: 'jpy', latest_charge: intent.status === 'succeeded' ? charge(intent) : null });
  async function fetcher(url, init = {}) {
    const u = new URL(url);
    const body = new URLSearchParams(init.body ?? '');
    const path = u.pathname;
    const method = init.method ?? 'GET';
    const metadata = (prefix) => Object.fromEntries([...body].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length, -1), v]));
    if (path === '/v1/customers') { state.customers++; return Response.json({ id: 'cus_1', livemode: false }); }
    if (path === '/v1/checkout/sessions' && method === 'POST') {
      const id = `cs_${body.get('mode')}_${++state.seq}`;
      const session = { id, mode: body.get('mode'), status: 'open', client_reference_id: body.get('client_reference_id'), url: `https://checkout.stripe.com/c/pay/${id}`, livemode: false,
        amount: Number(body.get('line_items[0][price_data][unit_amount]')), metadata: metadata('payment_intent_data[metadata]['), payment_intent: null };
      state.sessions.set(id, session);
      return Response.json(session);
    }
    if (path.startsWith('/v1/checkout/sessions/')) {
      const session = state.sessions.get(path.split('/').pop());
      if (session.mode === 'setup') {
        return Response.json({ ...session, status: state.setup.status, customer: state.setup.customer,
          setup_intent: { status: 'succeeded', payment_method: { id: 'pm_1', card: { brand: 'visa', last4: '4242', exp_month: 12, exp_year: 2030 } } } });
      }
      return Response.json({ ...session, payment_intent: session.payment_intent ? view(state.intents.get(session.payment_intent)) : null });
    }
    if (path === '/v1/payment_intents' && method === 'POST') {
      state.creates++;
      const id = `pi_${++state.seq}`;
      state.intents.set(id, { id, status: 'requires_confirmation', amount: Number(body.get('amount')), amount_received: 0, fee: null, metadata: metadata('metadata[') });
      return Response.json(view(state.intents.get(id)));
    }
    const confirm = path.match(/^\/v1\/payment_intents\/(pi_\w+)\/confirm$/u);
    if (confirm) {
      const intent = state.intents.get(confirm[1]);
      const outcome = state.confirm;
      intent.status = outcome === 'timeout' ? 'processing' : outcome;
      if (intent.status === 'succeeded') { intent.amount_received = intent.amount; intent.fee = state.fee; }
      if (intent.status === 'requires_payment_method') intent.last_payment_error = { code: 'card_declined', message: 'Your card was declined (card 4000…)' };
      if (outcome === 'timeout') throw new Error('timeout');
      return Response.json(view(intent));
    }
    const read = path.match(/^\/v1\/payment_intents\/(pi_\w+)$/u);
    if (read) return Response.json(view(state.intents.get(read[1])));
    if (path === '/v1/refunds') {
      state.refunds.push(Number(body.get('amount')));
      return Response.json({ id: `re_${state.refunds.length}`, amount: Number(body.get('amount')), currency: 'jpy', status: 'succeeded' });
    }
    const dispute = path.match(/^\/v1\/disputes\/(dp_\w+)$/u);
    if (dispute) return Response.json({ ...state.disputes.get(dispute[1]), livemode: false });
    return new Response(null, { status: 404 });
  }
  /** Checkout で払い終えた事にする（本人が画面でカードを入れた）。 */
  function completeCheckout(sessionId, fee = state.fee) {
    const session = state.sessions.get(sessionId);
    const id = `pi_${++state.seq}`;
    state.intents.set(id, { id, status: 'succeeded', amount: session.amount, amount_received: session.amount, fee, metadata: session.metadata });
    session.status = 'complete';
    session.payment_intent = id;
  }
  return { state, fetcher, completeCheckout };
}

function setup(t, options = {}) {
  const fake = fakeStripe();
  const stripe = akiraStripe({ secretKey: KEY, realm: 'test', origin: 'https://noah.test' }, fake.fetcher);
  const f = akiraFixture(t, { ...options, stripe });
  const collect = createNoahAkiraCollect(f.store, stripe, f.deps.now);
  return { f, fake, stripe, collect };
}

async function withMethod(f, owner = 'payer', cap = 5_000) {
  f.method(owner);
  f.sql.prepare("UPDATE noah_akira_people SET payer_ref='cus_1', method_ref='pm_1' WHERE owner_id=?").run(owner);
  await f.store.saveSettings(owner, { capMinor: cap });
}

async function p4(f, owner = 'payer') {
  const add = (kind, amountMinor, reference, creatorOwnerId) => f.store.addLine({ ownerId: owner, kind, amountMinor, reference: `${owner}-${reference}`, label: reference, month: MONTH, creatorOwnerId });
  await add('plan', 800, 'plan');
  await add('cloud_usage', 123, 'cloud');
  await add('agent_usage', 70, 'agent-b', 'creator-b');
  return (await add('agent_usage', 500, 'agent-a', 'creator-a')).statement;
}

void test('method registration needs consent, a cap, and a matching customer; no card numbers are kept', async (t) => {
  const { f, fake } = setup(t);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: false, terms: 'akira-payer-1', capMinor: 3_000 })).status, 409);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'old', capMinor: 3_000 })).status, 409);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-1', capMinor: 30_001 })).status, 400);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-1' })).status, 400);
  const started = await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-1', capMinor: 4_000 });
  assert.equal(started.status, 200);
  assert.match(started.body.url, /^https:\/\/checkout\.stripe\.com\//u);
  const sessionId = [...fake.state.sessions.keys()][0];

  fake.state.setup = { status: 'complete', customer: 'cus_other' };
  assert.equal((await f.call('user-1', 'GET', `?akira_setup=${sessionId}`)).body.me.method, null);
  fake.state.setup = { status: 'open', customer: 'cus_1' };
  assert.equal((await f.call('user-1', 'GET', `?akira_setup=${sessionId}`)).body.me.method, null);
  fake.state.setup = { status: 'complete', customer: 'cus_1' };
  const view = await f.call('user-1', 'GET', `?akira_setup=${sessionId}`);
  assert.deepEqual(view.body.me.method, { label: 'Visa 4242' });
  assert.equal(view.body.me.capMinor, 4_000);
  const row = JSON.stringify(f.sql.prepare('SELECT * FROM noah_akira_people').all());
  assert.equal(/exp_|"card"|2030,/u.test(row), false);

  await f.store.addLine({ ownerId: 'user-1', kind: 'plan', amountMinor: 800, reference: 'u1-plan', label: '月額', month: MONTH });
  assert.equal((await f.post('user-1', { action: 'method.remove' })).status, 409);
});

void test('postpaid success matches the ledger cycle and the Stripe account', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  const result = await collect.collectStatement(statement.id);
  assert.equal(result.statement.state, 'paid');
  const b = f.balances();
  assert.equal(b['person:creator-a'], 482);
  assert.equal(b['person:creator-b'], 67);
  assert.equal(b.company, 890);
  assert.equal(b['psp:stripe'], -1_439);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
});

void test('the payment number is saved before confirming and a timeout is read back once', async (t) => {
  const { f, fake } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  fake.state.confirm = 'timeout';
  const collected = await f.operator({ action: 'collect', statement: statement.id, rail: 'stripe_card' });
  assert.equal(collected.body.result.collection.state, 'unknown');
  const row = f.sql.prepare('SELECT provider_ref, state FROM noah_akira_collections').get();
  assert.match(row.provider_ref, /^pi_/u);
  assert.equal(row.state, 'unknown');
  const intent = fake.state.intents.get(row.provider_ref);
  Object.assign(intent, { status: 'succeeded', amount_received: intent.amount, fee: 54 });
  const due = await f.operator({ action: 'collect.due' });
  assert.equal(due.body.reread, 1);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements').get().state, 'paid');
  assert.equal(fake.state.creates, 1);
});

void test('a declined card leaves the statement past due until the person pays now', async (t) => {
  const { f, fake } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  fake.state.confirm = 'requires_payment_method';
  const before = f.balances();
  await f.operator({ action: 'collect', statement: statement.id, rail: 'stripe_card' });
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements').get().state, 'past_due');
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT state FROM noah_akira_lines').all().map(r => r.state), ['billed']);
  assert.equal(f.sql.prepare("SELECT failure FROM noah_akira_collections WHERE state='failed'").get().failure, 'card_declined');
  assert.deepEqual(f.balances(), before);
  const pay = await f.post('payer', { action: 'pay', statement: statement.id });
  assert.equal(pay.status, 200);
  assert.match(pay.body.url, /^https:\/\/checkout\.stripe\.com\//u);
  const tricked = await f.call('payer', 'GET', `?statement=${statement.id}&paid=1`);
  assert.equal(tricked.body.statement.state, 'collecting', '戻りの URL の値では入金にしない');
  const sessionId = f.sql.prepare("SELECT session_ref FROM noah_akira_collections WHERE presence='on_session'").get().session_ref;
  fake.completeCheckout(sessionId);
  const back = await f.call('payer', 'GET', `?statement=${statement.id}`);
  assert.equal(back.body.statement.state, 'paid');
});

void test('retries on day 3 and day 7 only, restriction after the due date, lifted on payment', async (t) => {
  const { f, fake } = setup(t);
  await withMethod(f, 'payer', 30_000);
  const added = await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 1_200, reference: 'retry-1', label: '従量', month: MONTH });
  const statement = added.statement;
  assert.equal(statement.due_at, NOW + 14 * DAY);
  fake.state.confirm = 'requires_payment_method';
  await f.operator({ action: 'collect.due' });
  const attempts = () => f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_collections WHERE presence='off_session'").get().n;
  assert.equal(attempts(), 1);
  f.advance(2 * DAY);
  await f.operator({ action: 'collect.due' });
  assert.equal(attempts(), 1);
  f.advance(1 * DAY);
  await f.operator({ action: 'collect.due' });
  assert.equal(attempts(), 2);
  f.advance(4 * DAY);
  await f.operator({ action: 'collect.due' });
  assert.equal(attempts(), 3);
  f.advance(1 * DAY);
  await f.operator({ action: 'collect.due' });
  assert.equal(attempts(), 3, '3 回目のやり直しは無い');
  assert.equal((await f.store.person('payer')).restricted, false);
  f.advance(7 * DAY);
  await f.operator({ action: 'collect.due' });
  assert.equal((await f.store.person('payer')).restricted, true);
  assert.deepEqual(await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 10, reference: 'retry-2', label: '従量', month: MONTH }), { ok: false, reason: 'payment_required' });
  fake.state.confirm = 'succeeded';
  fake.state.fee = 43;
  const pay = await f.post('payer', { action: 'pay', statement: statement.id });
  fake.completeCheckout([...fake.state.sessions.keys()].pop());
  await f.call('payer', 'GET', `?statement=${statement.id}`);
  assert.equal(pay.status, 200);
  assert.equal((await f.store.person('payer')).restricted, false);
});

void test('a missing processor fee keeps the statement unpaid until it is read back', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  fake.state.fee = null;
  await collect.collectStatement(statement.id);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements').get().state, 'collecting');
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_collections').get().state, 'unknown');
  for (const intent of fake.state.intents.values()) intent.fee = 54;
  await collect.collectDue();
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements').get().state, 'paid');
});

void test('a payment that does not match the statement writes nothing', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    const realFetch = fake.fetcher;
    const stripe = akiraStripe({ secretKey: KEY, realm: 'test', origin: 'https://noah.test' }, async (url, init) => {
      const response = await realFetch(url, init);
      if (!(typeof url === "string" ? url : url.href).includes('/v1/payment_intents/') || (init?.method ?? 'GET') !== 'GET') return response;
      const body = await response.json();
      return Response.json({ ...body, amount: body.amount + 1 });
    });
    await createNoahAkiraCollect(f.store, stripe, f.deps.now).collectStatement(statement.id);
  } finally {
    console.error = original;
  }
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements').get().state, 'collecting');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='statement_paid'").get().n, 0);
  assert.deepEqual(logged.map(args => args[0]), ['[noah-akira] payment_mismatch']);
  assert.equal(JSON.stringify(logged).includes(statement.id), false);
  void collect;
});

function signed(event, secret = WHSEC) {
  const raw = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
  return new Request('https://noah.test/api/noah/akira/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${v1}` }, body: raw });
}

void test('webhooks are verified, read back by number, and idempotent', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  fake.state.confirm = 'timeout';
  await collect.collectStatement(statement.id);
  const paymentRef = f.sql.prepare('SELECT provider_ref FROM noah_akira_collections').get().provider_ref;
  const intent = fake.state.intents.get(paymentRef);
  Object.assign(intent, { status: 'succeeded', amount_received: intent.amount, fee: 54 });
  const hook = createNoahAkiraWebhook({ secret: WHSEC, collect: () => collect });
  const event = { id: 'evt_1', type: 'payment_intent.succeeded', livemode: false, data: { object: { id: paymentRef, amount: 1, metadata: { akira_statement: statement.id } } } };
  assert.equal((await hook(signed(event, 'whsec_wrong'))).status, 400);
  for (let n = 0; n < 3; n++) assert.deepEqual(await (await hook(signed(event))).json(), { received: true });
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='statement_paid'").get().n, 1);
  assert.equal(f.balances()['person:creator-a'], 482, '通知の本文の額（1）ではなく、読み直した額で決まる');
  const other = { id: 'evt_2', type: 'payment_intent.succeeded', livemode: false, data: { object: { id: 'pi_other', metadata: {} } } };
  const entries = f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_entries').get().n;
  assert.deepEqual(await (await hook(signed(other))).json(), { received: true });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_entries').get().n, entries);
});

void test('refunding creator A in P5 refunds the card part once and balances', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  await f.store.adjust({ from: 'company', to: 'person:payer', amountMinor: 600, reference: 'adj-p5', note: '見本 P5 の残高を作る直し', actor: 'operator-1' });
  fake.state.fee = 32;
  const statement = await p4(f);
  await collect.collectStatement(statement.id);
  assert.equal(f.balances()['person:creator-a'], 489);
  const lineA = f.sql.prepare("SELECT id FROM noah_akira_lines WHERE creator_owner_id='creator-a'").get().id;
  const before = f.balances();
  const refunded = await f.operator({ action: 'refund', line: lineA, reason: '試験の返金' });
  assert.equal(refunded.status, 200);
  assert.deepEqual(fake.state.refunds, [299]);
  const b = f.balances();
  assert.equal(b['person:payer'] - (before['person:payer'] ?? 0), 201);
  assert.equal(b['person:creator-a'], -11);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  await f.operator({ action: 'refund', line: lineA, reason: '試験の返金' });
  assert.deepEqual(fake.state.refunds, [299]);
});

void test('disputes hold shares, then return them on a win or refund and restrict on a loss', async (t) => {
  for (const outcome of ['won', 'lost']) {
    const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
    await withMethod(f);
    const statement = await p4(f);
    await collect.collectStatement(statement.id);
    const paymentRef = f.sql.prepare("SELECT provider_ref FROM noah_akira_collections WHERE state='succeeded'").get().provider_ref;
    fake.state.disputes.set('dp_1', { id: 'dp_1', status: 'needs_response', amount: 1_493, payment_intent: fake.state.intents.get(paymentRef), balance_transactions: [{ fee: 1_500 }] });
    await collect.handleEvent({ type: 'charge.dispute.created', livemode: false, data: { object: { id: 'dp_1' } } });
    const held = f.balances();
    assert.equal(held[`hold:dispute:${statement.id}`], 0, '集金の額は決済会社が引き、残りの相殺は 0');
    assert.equal(held['person:creator-a'], 482 - 500, '作者の分と、作者が持つ実費の分担（n + s。設計の 5.3）を預かる');
    assert.equal(held['psp:stripe'], -1_439 + 1_493 + 1_500);
    fake.state.disputes.get('dp_1').status = outcome;
    await collect.handleEvent({ type: 'charge.dispute.closed', livemode: false, data: { object: { id: 'dp_1' } } });
    const b = f.balances();
    assert.equal(b[`hold:dispute:${statement.id}`] ?? 0, 0);
    assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
    if (outcome === 'won') {
      assert.equal(b['person:creator-a'], 482);
    } else {
      assert.deepEqual(f.sql.prepare('SELECT DISTINCT state FROM noah_akira_lines').all().map(r => r.state), ['refunded']);
      assert.equal((await f.store.person('payer')).restricted, true);
    }
  }
});

void test('a live key cannot be used for the test realm and no secret reaches the logs', async (t) => {
  assert.throws(() => akiraStripe({ secretKey: 'sk_live_NotAllowedHere', realm: 'test', origin: 'https://noah.test' }), { status: 503 });
  assert.throws(() => akiraStripe({ secretKey: KEY, realm: 'live', origin: 'https://noah.test' }), { status: 503 });
  const { f, fake } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  fake.state.confirm = 'requires_payment_method';
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    await f.operator({ action: 'collect', statement: statement.id, rail: 'stripe_card' });
  } finally {
    console.error = original;
  }
  const text = JSON.stringify(logged) + JSON.stringify(f.sql.prepare('SELECT * FROM noah_akira_collections').all());
  assert.equal(text.includes(KEY), false);
  assert.equal(text.includes('declined (card'), false, '決済会社の文を保存しない');
});
