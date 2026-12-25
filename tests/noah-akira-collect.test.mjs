// アキラ決済の集金（task 213 の手順 10）。決済会社は、試験の中の偽の fetch（番号ごとに、決めた答えを返す）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

import { akiraFixture, REVIEWER, SAMPLE_RULES, NOW } from './fixtures/noah/akira.mjs';
import { akiraStripe } from '../lib/noah-akira-stripe.ts';
import { createNoahAkiraCollect, createNoahAkiraWebhook } from '../lib/noah-akira-collect.ts';
import { createNoahAkiraLines } from '../lib/noah-akira-lines.ts';

// 決済会社とのやりとり・やり直しの日の数え方だけを見る試験は、寄港日の決まりを切って動かす。寄港日の決まりは、下の「寄港日」の試験で見る。
const ANY_DAY = JSON.stringify({ takeBps: 0, pspBearer: 'creator', portDayOnly: false });
const MONTH = '2026-12';
const DAY = 86_400_000;
const KEY = 'sk_test_AkiraCollectFixtureOnly';
const WHSEC = 'whsec_AkiraCollectFixture';

/** 偽の決済会社。f.confirm で確定の結果、f.fee で実費、f.setup で登録の結果を決める。 */
function fakeStripe() {
  const state = { creates: 0, refunds: [], customers: 0, confirm: 'succeeded', fee: 54, setup: { status: 'complete', customer: 'cus_1' }, intents: new Map(), sessions: new Map(), disputes: new Map(), seq: 0 };
  const charge = (intent) => ({ id: `ch_${intent.id.slice(3)}`, amount_refunded: 0, disputed: false, balance_transaction: intent.fee === null ? null : { fee: intent.fee, currency: 'jpy' } });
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
  // 入口（運営の操作）が 2026-12-21 の決定で断る行（eSIM でない月額・cloud_usage）を、残した関数で足すための口。
  const lines = createNoahAkiraLines(f.store, { db: f.db, now: f.deps.now, teikibin: null });
  return { f, fake, stripe, collect, lines };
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
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: false, terms: 'akira-payer-2', capMinor: 3_000 })).status, 409);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'old', capMinor: 3_000 })).status, 409);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-2', capMinor: 30_001 })).status, 400);
  assert.equal((await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-2' })).status, 400);
  const started = await f.post('user-1', { action: 'method.start', agreed: true, terms: 'akira-payer-2', capMinor: 4_000 });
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
  const { f, fake } = setup(t, { rules: ANY_DAY });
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
  const { f, fake } = setup(t, { rules: ANY_DAY });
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
  const { f, fake } = setup(t, { rules: JSON.stringify({ portDayOnly: false }) });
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
    fake.state.disputes.set('dp_1', { id: 'dp_1', status: 'needs_response', amount: 1_493, payment_intent: fake.state.intents.get(paymentRef), balance_transactions: [{ fee: 1_500, currency: 'jpy' }] });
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

// 2026-12-25（W-noah-port-day-7）: しきい値の請求も、寄港日まで待つ。前の期待（いつでも集める）は、12/13 の「寄港日にまとめて請求する」に合わせて直した。
void test('portDayOnly: crossing the threshold charges nothing before the port day, and exactly one charge on it, even when two runs overlap', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const early = await p4(f);
  assert.equal(early.cause, 'threshold');
  await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 700, reference: 'payer-later', label: 'later', month: MONTH });
  for (let at = f.deps.now(); at < PORT_DAY_OPENS; at += 86_400_000) {
    assert.equal((await collect.collectDue()).collected, 0);
    f.advance(86_400_000);
  }
  assert.equal(fake.state.creates, 0);
  f.advance(PORT_DAY_OPENS - f.deps.now());
  await Promise.all([collect.collectDue(), collect.collectDue()].map((work) => work.catch(() => null)));
  await collect.collectDue();
  assert.equal(fake.state.creates, 1);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(early.id).state, 'paid');
});

void test('portDayOnly: closing the month folds an early threshold statement and the later lines into one statement, once', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const add = (amountMinor, reference) => f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor, reference: `line-${reference}`, label: reference, month: MONTH });
  const early = (await add(1_200, 'a')).statement;
  await add(700, 'b');
  f.advance(Date.UTC(2027, 0, 2) - f.deps.now());
  const closed = await f.store.closeMonth(MONTH, { actor: 'op' });
  assert.equal(closed.formed, 1);
  assert.equal((await f.store.closeMonth(MONTH, { actor: 'op' })).formed, 0, '2 回締めても 1 枚');
  assert.equal((await f.store.statementById(early.id)).state, 'void');
  f.advance(Date.UTC(2027, 0, 22) - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(fake.state.creates, 1);
  assert.deepEqual({ ...f.sql.prepare("SELECT cause, total_minor FROM noah_akira_statements WHERE state='paid'").get() }, { cause: 'month', total_minor: 1_900 });
  // 同じ寄港日の間に新しい明細ができても、その人への請求は 1 件のまま。残りは次の寄港日（2 月 13 日）。
  assert.equal((await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 1_100, reference: 'line-c2', label: 'c', month: '2027-01' })).statement.cause, 'threshold');
  assert.equal((await collect.collectDue()).collected, 0);
  f.advance(Date.UTC(2027, 1, 13) - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(fake.state.creates, 2);
});

void test('portDayOnly: the unpaid total stops at the person’s cap, one notice per reach, two at once never pass it, and payment opens it again', async (t) => {
  const told = [];
  const { f, collect } = setup(t, { rules: SAMPLE_RULES, onCapReached: async (owner, source) => { told.push(`${owner} ${source}`); } });
  // D1 は batch を 1 つずつ流す。台でも、同時に来た batch を順番に流す。
  const batch = f.db.batch.bind(f.db);
  let line = Promise.resolve();
  f.db.batch = (statements) => { const run = line.then(() => batch(statements)); line = run.catch(() => {}); return run; };
  await withMethod(f, 'payer', 3_000);
  const add = (amountMinor, reference, kind = 'cloud_usage') => f.store.addLine({ ownerId: 'payer', kind, amountMinor, reference: `line-${reference}`, label: reference, month: MONTH, ...(kind === 'purchase' ? { creatorOwnerId: 'maker' } : {}) });
  assert.equal((await add(1_500, 'a')).ok, true);
  const both = await Promise.all([add(1_000, 'b1', 'purchase'), add(1_000, 'b2', 'purchase')]);
  assert.equal(both.filter((row) => row.ok).length, 1);
  assert.equal(both.find((row) => !row.ok).reason, 'cap_exceeded');
  assert.equal(await f.store.unpaid('payer'), 2_500);
  assert.equal((await f.call('payer', 'GET')).body.me.capReached, false);
  assert.equal((await add(500, 'c')).ok, true);
  assert.equal((await add(500, 'c')).duplicate, true, '同じ操作の 2 回目は、行を足さない');
  assert.deepEqual(await add(1, 'd'), { ok: false, reason: 'cap_exceeded' });
  assert.deepEqual(await add(1, 'e', 'purchase'), { ok: false, reason: 'cap_exceeded' });
  assert.equal((await f.call('payer', 'GET')).body.me.capReached, true);
  assert.deepEqual([...new Set(told)], ['payer akira-cap:test:3000:0'], '印は 1 つ。同じ印は、知らせの口が 1 回しか鳴らさない');
  assert.doesNotMatch(told[0], /2026|2027|24/u, '日を書かない');
  // 契約で決まった月額は、上限で止めない（今の決まりのまま）。
  assert.equal((await add(800, 'plan-1', 'plan')).ok, true);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0, '上限に届いても、請求しない');
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal((await add(700, 'f')).ok, true, '払った 1,500 の分だけ、また使える（残り 2,300 ＋ 700 で 3,000）');
  assert.equal((await add(1, 'g')).reason, 'cap_exceeded');
});

void test('portDayOnly: a failed charge is retried only on the next port day, and use stops only after that retry fails', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  await p4(f);
  fake.state.confirm = 'requires_payment_method';
  f.advance(PORT_DAY_OPENS - f.deps.now());
  await collect.collectDue();
  const tries = () => f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_collections WHERE presence='off_session'").get().n;
  assert.equal(tries(), 1);
  const next = Date.UTC(2027, 0, 22);
  while (f.deps.now() + 86_400_000 < next) {
    f.advance(86_400_000);
    assert.deepEqual(await collect.collectDue(), { reread: 0, collected: 0, retried: 0, restricted: 0, needsConsent: 0, failed: [] });
  }
  assert.equal(tries(), 1, '3 日後・7 日後には請求しない');
  assert.equal((await f.store.person('payer')).restricted, false, '14 日を過ぎても、次の寄港日より前には止めない');
  f.advance(next - f.deps.now());
  assert.deepEqual(await collect.collectDue(), { reread: 0, collected: 0, retried: 1, restricted: 1, needsConsent: 0, failed: [] });
  assert.equal(tries(), 2);
  assert.equal((await f.store.person('payer')).restricted, true);
});

void test('portDayOnly: the operator cannot charge a pay-later statement outside the port day; refunds, a purchase on the spot and pay-now go through', async (t) => {
  const { f, fake } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  const charge = () => f.operator({ action: 'collect', statement: statement.id, rail: 'stripe_card' });
  const refused = await charge();
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /後払いの請求は、寄港日にだけ/u);
  assert.equal(fake.state.creates, 0);
  await withMethod(f, 'other');
  const own = await p4(f, 'other');
  assert.equal((await f.post('other', { action: 'pay', statement: own.id })).status, 200, '本人が押す「今すぐ払う」は、いつでも');
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.equal((await charge()).body.result.statement.state, 'paid');
  // 返金は、寄港日の外でも通る（1 つの行に 1 回だけ）。
  f.advance(7 * 86_400_000);
  const line = f.sql.prepare("SELECT id FROM noah_akira_lines WHERE kind='cloud_usage'").get().id;
  assert.equal((await f.operator({ action: 'refund', line, reason: '取りやめ' })).status, 200);
  assert.equal((await f.operator({ action: 'refund', line, reason: '取りやめ' })).body.duplicate, true);
  assert.equal(fake.state.refunds.length, 1);
  // その場の買い物は、寄港日の決まりの外。
  const bought = await f.store.addLine({ ownerId: 'payer', kind: 'purchase', amountMinor: 300, reference: 'spot', label: '買い切り', month: MONTH, creatorOwnerId: 'maker', instant: true });
  const spot = await f.store.formStatement({ ownerId: 'payer', cause: 'instant', lineIds: [bought.line.id] });
  assert.equal((await f.operator({ action: 'collect', statement: spot.statement.id, rail: 'stripe_card' })).status, 200);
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
  // 止めるのは、次の寄港日のやり直しも失敗した後（W-noah-port-day-7）。
  f.advance(dueOf() + 1 - f.deps.now());
  await collect.collectDue();
  assert.equal((await f.store.person('payer')).restricted, false);
  f.advance(Date.UTC(2027, 0, 22) - f.deps.now());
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

void test('portDayOnly: while the month statement waits, reaching the threshold does not collect it before the port day', async (t) => {
  const { f, collect } = setup(t, { rules: SAMPLE_RULES });
  const statement = await monthStatement(f);
  const more = await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 1_000, reference: 'payer-more-1', label: 'more', month: '2026-12' });
  assert.equal(more.statement?.id, statement.id, '開いている月の明細があるので、しきい値の明細は作られない（今の明細が返る）');
  assert.equal((await collect.collectDue()).collected, 0, '未請求が 1,000 に届いても、寄港日まで待つ（W-noah-port-day-7）');
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
});

void test('no seed, a weak seed or no table: nothing pay-later is collected on any day of two months', async (t) => {
  for (const options of [{ portDaySeed: null }, { portDaySeed: 'ab'.repeat(20) }, { portDayTable: false }]) {
    const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES, ...options });
    await monthStatement(f);
    await withMethod(f, 'other');
    await p4(f, 'other');
    for (let day = 0; day < 60; day++) {
      assert.equal((await collect.collectDue()).collected, 0);
      f.advance(86_400_000);
    }
    assert.equal(fake.state.creates, 0);
  }
});

// ---------------------------------------------------------------------------
// 2 回目の見直し（2026-12-25）: 締めと「今すぐ払う」の重なり・同意の版・eSIM の月額
// ---------------------------------------------------------------------------
/** 次の 1 回の batch の直前に、割り込む操作を入れる（読んでから書く間に、ほかの操作が入った形）。 */
function interrupt(f, work) {
  const batch = f.db.batch.bind(f.db);
  let waiting = true;
  f.db.batch = async (statements) => { if (waiting) { waiting = false; await work(); } return batch(statements); };
}

void test('closing the month while the person pays now: the payment lands in the ledger once, nothing is charged twice, and others are collected', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  for (const owner of ['payer', 'other']) {
    await withMethod(f, owner);
    await f.store.addLine({ ownerId: owner, kind: 'cloud_usage', amountMinor: 1_200, reference: `${owner}-a`, label: 'a', month: MONTH });
    await f.store.addLine({ ownerId: owner, kind: 'cloud_usage', amountMinor: 700, reference: `${owner}-b`, label: 'b', month: MONTH });
  }
  const early = String(f.sql.prepare("SELECT id FROM noah_akira_statements WHERE owner_id='payer'").get().id);
  f.advance(Date.UTC(2027, 0, 2) - f.deps.now());
  // 締めの対象は owner の順（other → payer）。payer の batch の直前に、payer が払い始める。
  const batch = f.db.batch.bind(f.db);
  let paid = null;
  f.db.batch = async (statements) => {
    if (!paid && statements.some((item) => item.query.includes("state='void'") && item.args.includes(early))) {
      paid = f.post('payer', { action: 'pay', statement: early });
      assert.equal((await paid).status, 200);
    }
    return batch(statements);
  };
  const closed = await f.store.closeMonth(MONTH, { actor: 'op' });
  f.db.batch = batch;
  assert.equal(closed.formed, 1, 'other だけをまとめ直す');
  assert.equal((await f.store.statementById(early)).state, 'collecting');
  assert.deepEqual(f.sql.prepare("SELECT state FROM noah_akira_lines WHERE reference='payer-a'").all().map((row) => row.state), ['billed'], '行だけが請求待ちへ戻らない');
  fake.completeCheckout(f.sql.prepare("SELECT session_ref FROM noah_akira_collections WHERE presence='on_session'").get().session_ref);
  assert.equal((await f.call('payer', 'GET', `?statement=${early}`)).body.statement.state, 'paid');
  // もう一度締めると、残りの行だけが明細になる。寄港日には、1 人 1 件。
  assert.equal((await f.store.closeMonth(MONTH, { actor: 'op' })).formed, 1);
  f.advance(Date.UTC(2027, 0, 22) - f.deps.now());
  const result = await collect.collectDue();
  assert.deepEqual([result.collected, result.failed], [2, []]);
  const total = (owner) => f.sql.prepare("SELECT SUM(collect_minor) AS n FROM noah_akira_statements WHERE state='paid' AND owner_id=?").get(owner).n;
  assert.deepEqual([total('payer'), total('other')], [1_900, 1_900]);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE state<>'paid'").get().n, 0);
  const audit = await f.store.audit();
  for (const key of ['J1', 'J2', 'J3', 'J4', 'J5']) assert.equal(audit[key], 0, key);
});

void test('the other order: a statement voided just before the payment starts is refused, with no collection left behind', async (t) => {
  const { f, fake } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  const statement = await p4(f);
  interrupt(f, () => f.store.voidStatement(statement.id, { reason: 'x', actor: 'op' }));
  const pay = await f.post('payer', { action: 'pay', statement: statement.id });
  assert.equal(pay.status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0);
  assert.equal(fake.state.sessions.size, 0);
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT state FROM noah_akira_lines').all().map((row) => row.state), ['open']);
});

void test('voiding gives back the held balance in the same step, or not at all when a payment got in first', async (t) => {
  for (const race of [false, true]) {
    const { f } = setup(t, { rules: SAMPLE_RULES });
    await withMethod(f);
    await f.store.post({ kind: 'credit', reference: 'c-1', actor: 'test', totalMinor: 400, moves: [{ seq: 1, kind: 'credit', from: 'company', to: 'person:payer', amountMinor: 400, lineId: null }] });
    const statement = await p4(f);
    assert.equal(statement.offset_minor, 400);
    if (race) {
      interrupt(f, () => f.store.startCollection(statement.id, { rail: 'akira_test', presence: 'on_session' }));
      await assert.rejects(f.store.voidStatement(statement.id, { reason: 'x', actor: 'op' }), { status: 409 });
    } else assert.equal((await f.store.voidStatement(statement.id, { reason: 'x', actor: 'op' })).statement.state, 'void');
    assert.equal(f.balances()['person:payer'] ?? 0, race ? 0 : 400);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='statement_void'").get().n, race ? 0 : 1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE state='posting'").get().n, 0);
    const audit = await f.store.audit();
    for (const key of ['J1', 'J2', 'J3']) assert.equal(audit[key], 0, key);
  }
});

void test('one broken statement does not stop the others; it is reported and goes through on the next run once repaired', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  for (const owner of ['a-broken', 'b-fine', 'c-fine']) { await withMethod(f, owner); await p4(f, owner); }
  const id = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE owner_id='a-broken'").get().id;
  f.sql.prepare("UPDATE noah_akira_lines SET state='open', statement_id=NULL WHERE statement_id=?").run(id);
  f.advance(PORT_DAY_OPENS - f.deps.now());
  const first = await collect.collectDue();
  assert.equal(first.collected, 2);
  assert.deepEqual(first.failed.map((row) => [row.statement, row.reason]), [[id, 'Akira statement lines do not match']]);
  const states = () => Object.fromEntries(f.sql.prepare('SELECT owner_id, state FROM noah_akira_statements').all().map((row) => [row.owner_id, row.state]));
  assert.deepEqual([states()['b-fine'], states()['c-fine']], ['paid', 'paid']);
  assert.equal((await collect.collectDue()).failed.length, 1, '直すまでは、毎回報告する');
  f.sql.prepare("UPDATE noah_akira_lines SET state='billed', statement_id=? WHERE owner_id='a-broken'").run(id);
  assert.deepEqual((await collect.collectDue()).failed, []);
  assert.equal(states()['a-broken'], 'paid');
  assert.equal(fake.state.creates, 3, '決済会社への請求は、1 人 1 回');
});

void test('an older consent is never charged: the person is asked once, the saved record is untouched until they agree, then it is collected', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f);
  f.sql.prepare("UPDATE noah_akira_people SET payer_terms='akira-payer-1', payer_agreed_at=5 WHERE owner_id='payer'").run();
  const statement = await p4(f);
  const saved = () => ({ ...f.sql.prepare('SELECT payer_terms, payer_agreed_at FROM noah_akira_people').get() });
  assert.equal((await f.call('payer', 'GET')).body.me.payerAgreed, false);
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.deepEqual(await collect.collectDue(), { reread: 0, collected: 0, retried: 0, restricted: 0, needsConsent: 1, failed: [] });
  assert.deepEqual((await f.operator({ action: 'collect', statement: statement.id, rail: 'stripe_card' })).body.result, { needs: 'consent' });
  assert.equal(fake.state.creates, 0);
  assert.deepEqual(saved(), { payer_terms: 'akira-payer-1', payer_agreed_at: 5 });
  assert.equal((await f.store.person('payer')).restricted, false);
  assert.equal((await f.post('payer', { action: 'method.agree', agreed: false, terms: 'akira-payer-2' })).status, 400);
  assert.equal((await f.post('payer', { action: 'method.agree', agreed: true, terms: 'akira-payer-1' })).status, 409);
  assert.equal((await f.post('nobody', { action: 'method.agree', agreed: true, terms: 'akira-payer-2' })).status, 409);
  assert.deepEqual(saved(), { payer_terms: 'akira-payer-1', payer_agreed_at: 5 });
  assert.equal((await f.post('payer', { action: 'method.agree', agreed: true, terms: 'akira-payer-2' })).body.me.payerAgreed, true);
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(fake.state.creates, 1);
});

void test('the eSIM monthly fee is collected on its contract day, not the port day, once even when two runs overlap; other lines keep waiting', async (t) => {
  const { f, fake, collect, lines } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f, 'payer', 1_000);
  const DAY = 86_400_000;
  const consent = { terms: 't-1', agreedAt: Date.UTC(2026, 10, 9, 16) }; // 日本時間の 11 月 10 日に契約
  const plan = (planKey, month) => f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey, month, amount: 800, label: planKey, consent });
  // 後払いを上限（1,000 円）まで使っていても、eSIM の月額は止まらない。
  await f.store.addLine({ ownerId: 'payer', kind: 'cloud_usage', amountMinor: 1_000, reference: 'use-1', label: 'use', month: MONTH });
  for (const key of ['esim', 'esim-800']) assert.equal((await plan(key, MONTH)).body.ok, true, key);
  assert.equal((await plan('esim', MONTH)).body.duplicate, true);
  // eSIM でない月額は、入口が 409（R-noah-fees-02）。残した関数で足した行は、寄港日を待つ。
  assert.equal((await plan('esimulator', MONTH)).status, 409);
  assert.equal((await lines.accruePlan({ ownerId: 'payer', planKey: 'esimulator', month: MONTH, amountMinor: 800, label: 'esimulator', consent })).ok, true, 'esim で始まるだけの別の鍵は、今のまま');
  const due = Date.UTC(2026, 11, 9, 15); // 日本時間の 12 月 10 日 0 時
  f.advance(due - 1 - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 0, '契約の日より前');
  f.advance(1);
  const batch = f.db.batch.bind(f.db);
  let line = Promise.resolve();
  f.db.batch = (statements) => { const run = line.then(() => batch(statements)); line = run.catch(() => {}); return run; };
  const runs = await Promise.all([collect.collectDue(), collect.collectDue()]);
  assert.ok(due < PORT_DAY_OPENS - 10 * DAY);
  await collect.collectDue();
  assert.equal(fake.state.creates, 2, JSON.stringify(runs));
  const paid = () => f.sql.prepare("SELECT reference FROM noah_akira_lines WHERE state='paid' ORDER BY reference").all().map((row) => row.reference.split(':')[1] ?? row.reference);
  assert.deepEqual(paid(), ['esim-800', 'esim']);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_statements WHERE state='open'").get().n, 1, 'ほかの行は、寄港日を待つ');
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(fake.state.creates, 3);
});

void test('a failed eSIM fee is retried on days 3 and 7 without waiting for the port day; with no seed it is still collected', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES, portDaySeed: null });
  await withMethod(f);
  const DAY = 86_400_000;
  await f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey: 'esim', month: MONTH, amount: 800, label: 'eSIM', consent: { terms: 't-1', agreedAt: 1 } });
  fake.state.confirm = 'requires_payment_method';
  assert.equal((await collect.collectDue()).collected, 1);
  f.advance(2 * DAY);
  assert.equal((await collect.collectDue()).retried, 0);
  f.advance(DAY);
  assert.equal((await collect.collectDue()).retried, 1);
  fake.state.confirm = 'succeeded';
  f.advance(4 * DAY);
  assert.equal((await collect.collectDue()).retried, 1);
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_lines").get().state, 'paid');
});

/** 後払いの明細がある人を n 人作る。支払い方法の同意の版は terms。 */
async function crowd(f, prefix, n, terms = 'akira-payer-2') {
  for (let i = 0; i < n; i++) {
    const owner = `${prefix}-${i}`;
    await withMethod(f, owner);
    f.sql.prepare('UPDATE noah_akira_people SET payer_terms=? WHERE owner_id=?').run(terms, owner);
    const added = await f.store.addLine({ ownerId: owner, kind: 'cloud_usage', amountMinor: 1_200, reference: `crowd-${owner}`, label: 'use', month: MONTH });
    assert.equal(added.ok, true);
    f.advance(1);
  }
}

void test('100 people waiting for consent never block the person behind them: charged on the first run, for port-day bills and eSIM fees alike', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await crowd(f, 'old', 100, 'akira-payer-1');
  await crowd(f, 'new', 1);
  const esim = (ownerId) => f.operator({ action: 'plan.accrue', ownerId, planKey: 'esim', month: MONTH, amount: 800, label: 'eSIM', consent: { terms: 't-1', agreedAt: 1 } });
  for (let i = 0; i < 100; i++) assert.equal((await esim(`old-${i}`)).body.ok, true);
  assert.equal((await esim('new-0')).body.ok, true);
  const first = await collect.collectDue();
  assert.deepEqual([first.collected, first.needsConsent, first.failed], [1, 100, []], '寄港日の外: eSIM の月額だけ');
  f.advance(PORT_DAY_OPENS - f.deps.now());
  const port = await collect.collectDue();
  assert.deepEqual([port.collected, port.needsConsent, port.failed], [1, 200, []]);
  assert.equal(fake.state.creates, 2);
  assert.deepEqual(f.sql.prepare("SELECT DISTINCT owner_id FROM noah_akira_statements WHERE state='paid'").all().map((row) => row.owner_id), ['new-0']);
});

void test('people already charged on this port day, and past-due bills with nothing to do yet, never block the ones behind them', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await crowd(f, 'early', 100);
  f.advance(PORT_DAY_OPENS - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 100);
  // 同じ寄港日に、請求の済んだ 100 人に新しい明細ができ、その後ろに 1 人が来る。
  for (let i = 0; i < 100; i++) await f.store.addLine({ ownerId: `early-${i}`, kind: 'cloud_usage', amountMinor: 1_100, reference: `again-${i}`, label: 'again', month: MONTH });
  await crowd(f, 'late', 1);
  assert.equal((await collect.collectDue()).collected, 1);
  assert.equal(fake.state.creates, 101);

  // 100 人は、やり直しも使い切り、もう止めてある。その後ろの 1 人の、次の寄港日のやり直しが進む。
  const other = setup(t, { rules: SAMPLE_RULES });
  await crowd(other.f, 'stopped', 100);
  await crowd(other.f, 'behind', 1);
  other.fake.state.confirm = 'requires_payment_method';
  other.f.advance(PORT_DAY_OPENS - other.f.deps.now());
  await other.collect.collectDue();
  await other.collect.collectDue();
  const add = other.f.sql.prepare("INSERT INTO noah_akira_collections (id, realm, statement_id, attempt, rail, presence, amount_minor, state, requested_at, settled_at) SELECT id || ?1, realm, id, ?2, 'stripe_card', 'off_session', collect_minor, 'failed', 1, 1 FROM noah_akira_statements WHERE owner_id LIKE 'stopped-%'");
  for (const attempt of [2, 3]) add.run(`-${attempt}`, attempt);
  other.f.sql.prepare("UPDATE noah_akira_statements SET attempts=3 WHERE owner_id LIKE 'stopped-%'").run();
  other.f.sql.prepare("UPDATE noah_akira_people SET restricted_at=1, restricted_reason='past_due' WHERE owner_id LIKE 'stopped-%'").run();
  other.f.advance(Date.UTC(2027, 0, 22) - other.f.deps.now());
  other.fake.state.confirm = 'succeeded';
  const next = await other.collect.collectDue();
  assert.deepEqual([next.retried, next.restricted, next.failed], [1, 0, []]);
});

void test('an unpaid eSIM fee does not eat the pay-later cap, before or after it is billed; the total still shows it', async (t) => {
  const told = [];
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES, onCapReached: async (_owner, source) => { told.push(source); } });
  await withMethod(f, 'payer', 1_000);
  assert.equal((await f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey: 'esim', month: MONTH, amount: 800, label: 'eSIM', consent: { terms: 't-1', agreedAt: 1 } })).body.ok, true);
  const use = (amountMinor, reference, kind = 'cloud_usage') => f.store.addLine({ ownerId: 'payer', kind, amountMinor, reference, label: 'use', month: MONTH, ...(kind === 'purchase' ? { creatorOwnerId: 'maker' } : {}) });
  assert.equal((await use(300, 'use-1')).ok, true);
  fake.state.confirm = 'requires_payment_method';
  await collect.collectDue(); // 月額の請求が失敗し、未払いのまま残る。
  const me = async () => (await f.call('payer', 'GET')).body.me;
  assert.deepEqual([(await me()).unpaidMinor, (await me()).capReached], [1_100, false]);
  assert.equal((await use(600, 'use-2', 'purchase')).ok, true);
  assert.deepEqual(told, []);
  assert.equal((await use(200, 'use-3', 'purchase')).reason, 'cap_exceeded');
  assert.equal((await use(100, 'use-4')).ok, true);
  assert.equal((await me()).capReached, true);
  assert.equal(told.length, 1);
  assert.equal(await f.store.unpaid('payer'), 1_800);
  // 使った分の記録（日ごと）も、残りの枠を同じ数え方で出す。
  const other = setup(t, { rules: SAMPLE_RULES });
  await withMethod(other.f, 'payer', 1_000);
  await other.f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey: 'esim', month: MONTH, amount: 800, label: 'eSIM', consent: { terms: 't-1', agreedAt: 1 } });
  // cloud_usage は入口が 409（R-noah-fees-02）なので、残した関数で足す。
  const added = await other.lines.accrueUsage({ ownerId: 'payer', kind: 'cloud_usage', day: '2026-12-02', usedMinor: 1_300, label: 'クラウド' });
  assert.equal(added.line.amount_minor, 1_000);
});

void test('an eSIM fee added by line.add follows the same rule as plan.accrue: contract day, outside the cap, consent required, one line for both', async (t) => {
  const { f, fake, collect } = setup(t, { rules: SAMPLE_RULES });
  await withMethod(f, 'payer', 1_000);
  const agreedAt = Date.UTC(2026, 10, 9, 16); // 日本時間の 11 月 10 日に契約
  const add = (extra = {}) => f.operator({ action: 'line.add', ownerId: 'payer', kind: 'plan', amount: 800, reference: `plan:esim:payer:${MONTH}`, label: 'eSIM', month: MONTH, detail: { planKey: 'esim', terms: 't-1', agreedAt }, ...extra });
  const count = () => f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n;
  for (const detail of [undefined, { terms: 't-1' }, { agreedAt }]) assert.deepEqual(await add({ detail }), { status: 409, body: { ok: false, reason: 'consent_required' } });
  for (const extra of [{ detail: { planKey: 'esim-800', terms: 't-1', agreedAt } }, { detail: { terms: 't-1', agreedAt, contractDueAt: 1 } }, { detail: [] }, { detail: 'x' }, { creatorOwnerId: 'maker' }, { agentRef: 'tool-a' }, { titleTradeId: 'trade-1' }]) {
    assert.equal((await add(extra)).status, 400, JSON.stringify(extra));
  }
  assert.equal(count(), 0);
  assert.equal((await add()).body.duplicate, false);
  assert.equal((await add({ instant: true })).body.duplicate, true);
  assert.equal((await f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey: 'esim', month: MONTH, amount: 800, label: 'eSIM', consent: { terms: 't-1', agreedAt } })).body.duplicate, true);
  assert.equal(count(), 1);
  // 後払いの上限（1,000 円）は、月額で減らない。しきい値の明細にも混ざらない。
  const use = await f.operator({ action: 'line.add', ownerId: 'payer', kind: 'agent_usage', amount: 1_000, reference: 'use-1', label: 'use', month: MONTH, creatorOwnerId: 'maker' });
  assert.equal(use.status, 200);
  assert.deepEqual([use.body.statement.totalMinor, use.body.statement.lineCount], [1_000, 1]);
  const due = Date.UTC(2026, 11, 9, 15); // 日本時間の 12 月 10 日 0 時
  f.advance(due - 1 - f.deps.now());
  assert.equal((await collect.collectDue()).collected, 0, '契約の日より前');
  f.advance(1);
  assert.equal((await collect.collectDue()).collected, 1);
  assert.deepEqual(f.sql.prepare("SELECT kind FROM noah_akira_lines WHERE state='paid'").all().map((row) => row.kind), ['plan']);
  assert.equal(fake.state.creates, 1);
});
