// アキラ決済の集金（task 213 の手順 10）。決済会社は、試験の中の偽の fetch（番号ごとに、決めた答えを返す）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

import { akiraFixture, REVIEWER, SAMPLE_RULES, NOW } from './fixtures/noah/akira.mjs';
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
      const session = { id, mode: body.get('mode'), status: 'open', methods: body.get('payment_method_types[0]'), bankType: body.get('payment_method_options[customer_balance][bank_transfer][type]'), customer: body.get('customer'), client_reference_id: body.get('client_reference_id'), url: `https://checkout.stripe.com/c/pay/${id}`, livemode: false,
        amount: Number(body.get('line_items[0][price_data][unit_amount]')), metadata: metadata('payment_intent_data[metadata]['), payment_intent: null };
      state.sessions.set(id, session);
      return Response.json(session);
    }
    const expire = path.match(/^\/v1\/checkout\/sessions\/(cs_\w+)\/expire$/u);
    if (expire) {
      const session = state.sessions.get(expire[1]);
      if (session.status === 'open') session.status = 'expired';
      return Response.json(session);
    }
    if (path.startsWith('/v1/checkout/sessions/')) {
      const session = state.sessions.get(path.split('/').pop());
      if (session.mode === 'setup') {
        return Response.json({ ...session, status: state.setup.status, customer: state.setup.customer,
          setup_intent: { status: 'succeeded', payment_method: { id: 'pm_1', card: { brand: 'visa', last4: '4242', fingerprint: 'fp_test_fixture', exp_month: 12, exp_year: 2030 } } } });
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
    const cancel = path.match(/^\/v1\/payment_intents\/(pi_\w+)\/cancel$/u);
    if (cancel) {
      const intent = state.intents.get(cancel[1]);
      if (intent.status !== 'succeeded') intent.status = 'canceled';
      return Response.json(view(intent));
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
  /** 銀行振込を選んで、振込を待っている事にする（PaymentIntent は requires_action）。 */
  function chooseBank(sessionId) {
    const session = state.sessions.get(sessionId);
    const id = `pi_${++state.seq}`;
    state.intents.set(id, { id, status: 'requires_action', amount: session.amount, amount_received: 0, fee: null, metadata: session.metadata });
    session.status = 'complete';
    session.payment_intent = id;
    return state.intents.get(id);
  }
  return { state, fetcher, completeCheckout, chooseBank };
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
  const mark = f.sql.prepare("SELECT mark FROM noah_akira_party_marks WHERE owner_id=? AND line_id='__current__' AND kind='payment'").get('user-1').mark;
  assert.match(mark, /^[0-9a-f]{64}$/u);
  assert.equal(row.includes('fp_test_fixture'), false);
  assert.equal(JSON.stringify(f.sql.prepare('SELECT * FROM noah_akira_party_marks').all()).includes('fp_test_fixture'), false);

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

void test('bank transfer: offered from 50,000 yen, waits without failing, pays later, and can be cancelled (task 217 step 11)', async (t) => {
  const { f, fake, collect } = setup(t);
  // 手数料の行と、その場の明細（task 221 の 3.4 の 1 と同じ作り方）。
  const instant = async (amountMinor, reference) => {
    const added = await f.store.addLine({ ownerId: 'seller', kind: 'broker_fee', amountMinor, reference, label: '名義の仲介の手数料', month: MONTH, instant: true });
    assert.equal(added.ok, true);
    return f.store.formStatement({ ownerId: 'seller', cause: 'instant', lineIds: [added.line.id] });
  };
  const fee = await instant(90_000, 'broker:bank-1');
  const small = await instant(49_999, 'broker:bank-2');
  assert.equal(fee.statement.collect_minor, 90_000);
  assert.equal(small.statement.collect_minor, 49_999);
  assert.equal((await f.call('seller', 'GET', '')).body.limits.bankFromMinor, 50_000);

  const card = await f.post('seller', { action: 'pay', statement: small.statement.id });
  assert.deepEqual(card.body.methods, ['card']);
  assert.equal((await f.post('seller', { action: 'pay', statement: small.statement.id, method: 'bank' })).status, 409);
  assert.equal((await f.post('seller', { action: 'pay', statement: fee.statement.id, method: 'cash' })).status, 400);

  const bank = await f.post('seller', { action: 'pay', statement: fee.statement.id, method: 'bank' });
  assert.equal(bank.status, 200);
  assert.deepEqual(bank.body.methods, ['card', 'bank']);
  const session = [...fake.state.sessions.values()].pop();
  assert.equal(session.methods, 'customer_balance');
  assert.equal(session.bankType, 'jp_bank_transfer');
  assert.equal(session.customer, 'cus_1', '振込は、決済会社の顧客に結び付ける');
  const intent = fake.chooseBank(session.id);
  const waiting = await f.call('seller', 'GET', `?statement=${fee.statement.id}`);
  assert.equal(waiting.body.statement.state, 'collecting', '振込を待つ間は、失敗にしない');
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_collections WHERE rail='stripe_bank'").get().state, 'requested');
  const listed = (await f.call('seller', 'GET', '')).body.statements.find(s => s.id === fee.statement.id);
  assert.equal(listed.waiting, 'bank');
  assert.equal((await f.post('seller', { action: 'pay', statement: fee.statement.id })).status, 409, '振込を待つ間は、別の払い方を始めない');

  // 振込が届いた（非同期の通知 → 番号で読み直す）。
  intent.status = 'succeeded';
  intent.amount_received = intent.amount;
  intent.fee = 1_350;
  const hook = createNoahAkiraWebhook({ collect: () => collect, secret: WHSEC });
  const answer = await hook(signed({ id: 'evt_bank_1', type: 'checkout.session.async_payment_succeeded', livemode: false, data: { object: { id: session.id, client_reference_id: fee.statement.id } } }));
  assert.equal(answer.status, 200);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(fee.statement.id).state, 'paid');
  assert.equal(f.balances()['psp:stripe'], -88_650);

  // 待っている振込を、本人が取り消す。
  const other = await instant(60_000, 'broker:bank-3');
  assert.equal((await f.post('seller', { action: 'pay.cancel', statement: other.statement.id })).status, 409, '待っている振込が無い');
  await f.post('seller', { action: 'pay', statement: other.statement.id, method: 'bank' });
  fake.chooseBank([...fake.state.sessions.values()].pop().id);
  assert.equal((await f.post('someone', { action: 'pay.cancel', statement: other.statement.id })).status, 404);
  const cancelled = await f.post('seller', { action: 'pay.cancel', statement: other.statement.id });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.result.collection.state, 'canceled');
  assert.equal(cancelled.body.result.statement.state, 'past_due');

  // 払い方を選ぶ前の取り消しは、Checkout を閉じる。
  await f.post('seller', { action: 'pay', statement: other.statement.id, method: 'bank' });
  const closed = await f.post('seller', { action: 'pay.cancel', statement: other.statement.id });
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  assert.equal(closed.body.result.collection.state, 'canceled');
  assert.equal([...fake.state.sessions.values()].pop().status, 'expired');
});

// ---------------------------------------------------------------------------
// 寄港日（task 278 の 1.2）。月の終わりの請求は、寄港日にだけ集める。しきい値の請求は、いつでも。
// ---------------------------------------------------------------------------
const PORT_DAY_OPENS = Date.UTC(2026, 11, 24);

async function monthStatement(f, owner = 'payer') {
  await withMethod(f, owner);
  const add = (kind, amountMinor, reference) => f.store.addLine({ ownerId: owner, kind, amountMinor, reference: `${owner}-${reference}`, label: reference, month: '2026-11' });
  await add('plan', 800, 'plan');
  assert.equal((await add('cloud_usage', 123, 'cloud')).statement, null, '1,000 円より少ないので、しきい値の請求は作らない');
  const closed = await f.store.closeMonth('2026-11', { actor: 'op' });
  assert.equal(closed.formed, 1);
  return f.sql.prepare("SELECT * FROM noah_akira_statements WHERE cause='month'").get();
}

void test('portDayOnly: the month statement is collected on a port day only', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  assert.equal(f.rules.portDayOnly, true);
  const statement = await monthStatement(f);
  assert.equal((await collect.collectDue()).collected, 0, '2026-12-05 は寄港日ではない');
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'open');
  f.advance(PORT_DAY_OPENS - 1 - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 0, '開く 1 ミリ秒前');
  f.advance(1);
  assert.equal((await collect.collectDue()).collected, 1, '開いた時');
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'paid');
});

void test('portDayOnly off: the month statement is collected any day', async (t) => {
  const { f, collect } = setup(t, { rules: JSON.stringify({ takeBps: 0, pspBearer: 'creator', portDayOnly: false }) });
  await monthStatement(f);
  assert.equal((await collect.collectDue()).collected, 1);
});

void test('portDayOnly: a threshold statement is still collected on an ordinary day', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  assert.equal(f.sql.prepare('SELECT cause FROM noah_akira_statements WHERE id=?').get(statement.id).cause, 'threshold');
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'paid');
});

void test('portDayOnly: the month statement is due 14 days after its port day, so one failed charge there does not restrict at once', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  const statement = await monthStatement(f);
  const DAY = 86_400_000;
  const dueOf = () => f.sql.prepare('SELECT due_at FROM noah_akira_statements WHERE id=?').get(statement.id).due_at;
  // 集める前の仮の期限は、いちばん遅い寄港日（25 日）から。種を変えても同じ数なので、表を見ても寄港日は分からない。
  assert.equal(statement.due_at, Date.UTC(2026, 11, 25) + f.rules.graceDays * DAY);
  const other = setup(t, { rules: SAMPLE_RULES, portDaySeed: 'another-seed-that-is-long-enough-000001' });
  assert.equal((await monthStatement(other.f)).due_at, statement.due_at);
  // 画面と運営の一覧には、仮の期限も出さない。
  const seen = async () => (await f.call('payer', 'GET')).body.statements[0].dueAt;
  assert.equal(await seen(), null);
  assert.equal((await f.call(REVIEWER, 'GET', '?statements=2026-11')).body.statements[0].dueAt, null);
  assert.equal((await f.call('payer', 'GET', `?statement=${statement.id}`)).body.statement.dueAt, null);
  // 寄港日に集めて失敗したら、期限はその寄港日から 14 日。すぐには止めない。過ぎたら止める。
  fake.state.confirm = 'requires_payment_method';
  f.advance(PORT_DAY_OPENS + 3_600_000 - f.deps.now());
  await collect.collectDue();
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'past_due');
  assert.equal(dueOf(), PORT_DAY_OPENS + f.rules.graceDays * DAY);
  assert.equal(await seen(), dueOf());
  assert.equal((await f.store.person('payer')).restricted, false);
  f.advance(dueOf() + 1 - f.deps.now());
  await collect.collectDue();
  assert.equal((await f.store.person('payer')).restricted, true);
});

void test('portDayOnly: a port day with no run is caught up on the next port day', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  const statement = await monthStatement(f);
  // 2026-12-24〜26 の寄港日に、一度も動かなかった。次の寄港日（2027-01-22）の前日までは集めない。
  f.advance(Date.UTC(2027, 0, 21) - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 0);
  f.advance(Date.UTC(2027, 0, 22) - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'paid');
});

void test('portDayOnly: while the month statement waits, reaching the threshold still collects it on an ordinary day', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  const statement = await monthStatement(f);
  await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 600, reference: 'payer-more-1', label: 'more', month: '2026-12' });
  assert.equal((await collect.collectDue()).collected, 0, '月の明細の後の未請求は 600。しきい値より少ない');
  const more = await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 400, reference: 'payer-more-2', label: 'more', month: '2026-12' });
  assert.equal(more.statement?.id, statement.id, '開いている月の明細があるので、しきい値の明細は作られない（今の明細が返る）');
  assert.equal((await collect.collectDue()).collected, 1, '未請求が 1,000 に届いたので、寄港日でなくても月の明細を集める');
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'paid');
});

void test('no seed: the month statement is never collected, on any day of two months; a threshold statement still is', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES, portDaySeed: null });
  const statement = await monthStatement(f);
  for (let day = 0; day < 60; day++) {
    assert.equal((await collect.collectDue()).collected, 0);
    f.advance(86_400_000);
  }
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'open');
  await withMethod(f, 'other');
  await p4(f, 'other');
  assert.equal((await collect.collectDue()).collected, 1);
});
