// 買い切りを、受け取り残高（相殺）とカードの仮売上で払う（task 219 の手順 9）。決済会社は、試験の中の偽の fetch。
// 作業票の表の額は、昔の率（会社 10%・実費は会社）で書いてある。率は 2026-12-11 の本人の決定で 0%・実費は受け取る側に変わったので、残高の数は今の決まりで計算し直した。
import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { handleSkyCommerce } from '../lib/sky-commerce.ts';
import { akiraPayments, HOLD_MS } from '../lib/sky-akira-payments.ts';
import { skyCommerceStore } from '../lib/sky-commerce-store.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { parseAkiraFlags, parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { akiraStripe } from '../lib/noah-akira-stripe.ts';
import { noahAkiraPurchaseHook } from '../lib/noah-akira-purchase.ts';
import { createNoahAkiraApi } from '../lib/noah-akira-api.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const ORIGIN = 'http://localhost:3107', ENDPOINT = 'https://tool.example/mcp', KEY = ['sk', 'test', 'AkiraInstantFixtureOnly'].join('_');
const RULES = '{"instantRail":"stripe_card","portDayOnly":false}';
const OPEN = {
  SKY_PAYMENTS_PROVIDER: 'akira', SKY_PAYMENTS_MODE: 'test', SKY_PAYMENT_ORIGIN: ORIGIN, SKY_STRIPE_SECRET_KEY: KEY,
  SKY_AKIRA_AGENT_ENDPOINT: ENDPOINT, SKY_AKIRA_AGENT_SECRET: 'akira-fixture-key-with-at-least-32-characters', NOAH_AKIRA: 'on', NOAH_AKIRA_RULES: RULES,
};

/** 偽の決済会社。同じ冪等キーの 2 回目は、数えずに同じ答えを返す。 */
function fakeStripe() {
  const state = { fee: 11, sessions: new Map(), intents: new Map(), seen: new Map(), calls: [], captures: 0, refunds: [], fail: new Set(), change: {} };
  const view = (i) => ({ ...i, livemode: false, currency: 'jpy', latest_charge: i.status === 'succeeded' ? { id: `ch_${i.id.slice(3)}`, amount_refunded: 0, disputed: false, balance_transaction: state.fee === null ? null : { fee: state.fee, currency: 'jpy' } } : null, ...state.change });
  let seq = 0;
  async function fetcher(url, init = {}) {
    const path = new URL(url).pathname, method = init.method ?? 'GET', body = new URLSearchParams(init.body ?? ''), key = new Headers(init.headers).get('idempotency-key');
    state.calls.push(`${method} ${path}`);
    for (const word of state.fail) if (path.endsWith(word) && method === 'POST') throw Error('network');
    if (key && state.seen.has(key)) return Response.json(state.seen.get(key)());
    const done = (read) => { if (key) state.seen.set(key, read); return Response.json(read()); };
    if (path === '/v1/checkout/sessions') {
      const id = `cs_${++seq}`, at = 'payment_intent_data[metadata]';
      state.sessions.set(id, { id, status: 'open', livemode: false, url: `https://checkout.stripe.com/c/pay/${id}`, client_reference_id: body.get('client_reference_id'), payment_intent: null,
        amount: Number(body.get('line_items[0][price_data][unit_amount]')), capture: body.get('payment_intent_data[capture_method]'), back: body.get('success_url'), keys: [...body.keys()],
        metadata: Object.fromEntries(['akira_statement', 'akira_realm', 'akira_attempt'].map((name) => [name, body.get(`${at}[${name}]`)])) });
      return done(() => state.sessions.get(id));
    }
    const session = /^\/v1\/checkout\/sessions\/(cs_\d+)(\/expire)?$/u.exec(path);
    if (session) {
      const found = state.sessions.get(session[1]);
      if (session[2] && found.status === 'open') found.status = 'expired';
      return Response.json({ ...found, url: found.status === 'open' ? found.url : null, payment_intent: found.payment_intent ? view(state.intents.get(found.payment_intent)) : null });
    }
    const intent = /^\/v1\/payment_intents\/(pi_\d+)(?:\/(capture|cancel))?$/u.exec(path);
    if (intent) {
      const found = state.intents.get(intent[1]);
      if (intent[2] === 'capture' && found.status === 'requires_capture') { state.captures++; Object.assign(found, { status: 'succeeded', amount_received: Number(body.get('amount_to_capture')), amount_capturable: 0 }); }
      if (intent[2] === 'cancel' && found.status === 'requires_capture') Object.assign(found, { status: 'canceled', amount_capturable: 0 });
      return Response.json(view(found));
    }
    if (path === '/v1/refunds') {
      const amount = Number(body.get('amount')), id = `re_${++seq}`;
      state.refunds.push(amount);
      return done(() => ({ id, amount, currency: 'jpy', status: 'succeeded' }));
    }
    return new Response(null, { status: 404 });
  }
  /** 本人が、カードの画面で払い終えた（仮売上）。 */
  function hold(id = [...state.sessions.keys()].at(-1)) {
    const found = state.sessions.get(id), pi = `pi_${++seq}`;
    state.intents.set(pi, { id: pi, status: 'requires_capture', amount: found.amount, amount_capturable: found.amount, amount_received: 0, metadata: found.metadata });
    Object.assign(found, { status: 'complete', payment_intent: pi });
    return state.intents.get(pi);
  }
  return { state, fetcher, hold };
}

async function world(t, { runtime = OPEN, balance = 0 } = {}) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  applySourceSandboxSchema(sqlite);
  sqlite.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const hooks = {}, wrap = (sql, values = []) => ({ sql, bind: (...next) => wrap(sql, next), first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }), run: () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }) });
  const db = { prepare: (sql) => wrap(sql), async batch(list) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      if (hooks.failPaid && list.some((s) => s.sql.includes("noah_akira_statements SET state='paid'"))) throw Error('Synthetic ledger failure');
      const out = list.map((s) => s.run()); sqlite.exec('COMMIT'); return out;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } };
  const draft = createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: 'https://github.com/example/paid-tool', developerName: 'Test Seller', developerId: 'test-seller', name: 'Reviewed MCP Tool', license: 'MIT' });
  draft.pricing.model = 'external_contract'; draft.adapter.connectionType = 'mcp_streamable_http'; draft.adapter.endpointUrl = ENDPOINT;
  const saved = await skyToolPackageStore(db).create('seller', draft);
  sqlite.prepare("UPDATE sky_tool_packages SET status='verified', published_at=1 WHERE package_key=?").run(saved.packageKey);
  sqlite.prepare("INSERT INTO sky_tool_package_reviews (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at) VALUES ('r',?,?,'reviewer','verified','{}','[]','Fixture review',?,NULL)").run(saved.packageKey, saved.manifestSha256, Date.now());
  const fake = fakeStripe(), agent = { fail: false, calls: 0 };
  const agentFetcher = async (_url, init) => {
    agent.calls++;
    if (agent.fail) return new Response(null, { status: 503 });
    const request = JSON.parse(init.body);
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    return Response.json({ jsonrpc: '2.0', id: request.id, result: request.method === 'initialize' ? { protocolVersion: request.params.protocolVersion, serverInfo: { name: 'Akira' } }
      : request.method === 'tools/list' ? { tools: [{ name: 'normalize_text', annotations: { readOnlyHint: true } }] } : { content: [{ type: 'text', text: request.params.arguments.text.trim() }] } });
  };
  const call = async (action, input = {}, user = 'buyer') => {
    const response = await handleSkyCommerce(new Request(`${ORIGIN}/api/sky/commerce/${action}`, { method: 'POST', headers: { 'oai-authenticated-user-id': user, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(input) }), action, db, runtime, fake.fetcher, agentFetcher);
    return { status: response.status, data: await response.json() };
  };
  const store = createNoahAkiraStore({ db, now: Date.now, rules: parseAkiraRules(RULES), realm: 'test' });
  if (balance) await store.adjust({ from: 'company', to: 'person:buyer', amountMinor: balance, reference: 'seed', note: '試験のための最初の残高です。', actor: 'test' });
  assert.equal((await call('seller', { action: 'onboard' }, 'seller')).status, 200);
  const sale = await call('offers', { expectedRevision: 0, packageKey: saved.packageKey, amountMinor: 300, currency: 'jpy', active: true, termsUrl: 'https://seller.example/terms', refundPolicy: '購入後7日以内は返金を依頼できます。' }, 'seller');
  assert.equal(sale.status, 200, JSON.stringify(sale.data));
  const buy = () => call('checkout', { packageKey: saved.packageKey, offerRevision: sale.data.offer.revision });
  const read = (orderId) => call('reconcile', { orderId });
  const count = (table, where = '1=1') => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get().n;
  const balances = () => Object.fromEntries(sqlite.prepare(`SELECT account, SUM(d) AS n FROM (SELECT m.to_account AS account, m.amount_minor AS d FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
    UNION ALL SELECT m.from_account, -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted') GROUP BY account`).all().map((row) => [row.account, Number(row.n)]));
  const order = () => sqlite.prepare('SELECT * FROM sky_commerce_orders ORDER BY created_at DESC LIMIT 1').get();
  /** 注文と行を、ms だけ昔に作った事にする。 */
  const age = (ms) => { sqlite.prepare('UPDATE sky_commerce_orders SET created_at=created_at-?').run(ms); sqlite.prepare('UPDATE noah_akira_lines SET created_at=created_at-?').run(ms); };
  const provider = akiraStripe({ secretKey: KEY, realm: 'test', origin: ORIGIN }, fake.fetcher);
  const api = createNoahAkiraApi({ db, now: Date.now, rules: parseAkiraRules(runtime.NOAH_AKIRA_RULES), flags: parseAkiraFlags(runtime), stripe: provider, reviewers: ['boss'], authenticate: async (r) => { const who = r.headers.get('who'); if (!who) throw Error('UNAUTHORIZED'); return who; } });
  const money = async (who, query, body) => {
    const response = await api(new Request(`${ORIGIN}/api/noah/akira${query}`, { method: body ? 'POST' : 'GET', headers: { who, ...(body ? { origin: ORIGIN, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, data: await response.json() };
  };
  /** 全部の口の合計が 0・預かりが残っていない・監査が合格。 */
  const clean = async (label) => {
    const b = balances();
    assert.equal(Object.values(b).reduce((x, y) => x + y, 0), 0, label);
    assert.deepEqual(Object.entries(b).filter(([name, n]) => name.startsWith('hold:') && n), [], label);
    const audit = await store.audit();
    for (const key of ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'J11', 'J16']) assert.equal(audit[key], 0, `${label ?? ''} ${key}`);
  };
  return { sqlite, db, hooks, fake, agent, call, buy, read, count, balances, order, age, store, money, clean, provider };
}
const pick = (b, ...names) => names.map((name) => b[name] ?? 0);

void test('4 つの場面: 残高を先に使い、残りだけをカードで払う。全部の口の合計は 0 で、預かりは残らない', async (t) => {
  for (const [balance, fee, card, seller, psp, left] of [[0, 11, 300, 289, -289, 0], [100, 7, 200, 293, -193, 0], [280, 2, 50, 298, -48, 30], [500, null, 0, 300, 0, 200]]) {
    const label = `残高 ${balance}`, f = await world(t, { balance });
    f.fake.state.fee = fee ?? 11;
    const bought = await f.buy();
    assert.equal(bought.status, 200, JSON.stringify(bought.data));
    if (card) {
      assert.match(bought.data.url, /^https:\/\/checkout\.stripe\.com\//u, label);
      const session = [...f.fake.state.sessions.values()][0];
      assert.deepEqual([session.amount, session.capture, session.back], [card, 'manual', `${ORIGIN}/noah/purchases?order=${bought.data.orderId}`], label);
      assert.equal(session.keys.some((key) => key.includes('order_id')), false, '今ある買い切りの通知が、自分の注文と読まない');
      assert.equal(f.order().status, 'pending');
      assert.equal(f.agent.calls, 0, '仮売上の前は、接続を呼ばない');
      f.fake.hold();
    } else assert.equal(bought.data.authorized, true, label);
    const done = await f.read(bought.data.orderId);
    assert.equal(done.data.purchase?.status, 'paid', JSON.stringify(done.data));
    assert.deepEqual(pick(f.balances(), 'person:seller', 'psp:stripe', 'company', 'person:buyer'), [seller, psp, 0 - balance, left], label);
    assert.equal(f.fake.state.captures, card ? 1 : 0);
    if (!card) assert.deepEqual(f.fake.state.calls, [], '残高だけの時は、決済会社を呼ばない');
    await f.clean(label);
    await f.read(bought.data.orderId);
    assert.deepEqual([f.count('noah_akira_lines'), f.count('noah_akira_statements'), f.fake.state.captures], [1, 1, card ? 1 : 0], '読み直しても増えない');
  }
});

void test('順番: 帳簿に入金を書き終わる前に、注文は paid にならない。途中で止まっても、次の読み直しが続きを書く', async (t) => {
  const f = await world(t), { orderId } = (await f.buy()).data;
  f.fake.hold();
  f.fake.state.fail.add('/capture');
  assert.equal((await f.read(orderId)).status, 503);
  assert.deepEqual([f.order().status, f.balances()['person:seller'] ?? 0], ['pending', 0]);
  f.fake.state.fail.clear();
  // 実費がまだ読めない間は、待つ。
  f.fake.state.fee = null;
  assert.equal((await f.read(orderId)).status, 503);
  assert.equal(f.order().status, 'pending');
  f.fake.state.fee = 11;
  f.hooks.failPaid = true;
  assert.equal((await f.read(orderId)).status, 503);
  assert.equal(f.order().status, 'pending');
  f.hooks.failPaid = false;
  assert.equal((await f.read(orderId)).data.purchase.status, 'paid');
  assert.equal(f.fake.state.captures, 1, '確定は 1 回');
  assert.equal(f.agent.calls > 0, true);
  await f.clean();
});

void test('つながらない: 仮売上を取り消し、預かった残高を戻す。確定は 0 回', async (t) => {
  const f = await world(t, { balance: 100 }), { orderId } = (await f.buy()).data;
  assert.equal(f.balances()['person:buyer'], 0, '預かっている');
  const intent = f.fake.hold();
  f.agent.fail = true;
  assert.equal((await f.read(orderId)).data.purchase.status, 'failed');
  assert.deepEqual([intent.status, f.fake.state.captures, f.balances()['person:buyer']], ['canceled', 0, 100]);
  assert.deepEqual([f.count('noah_akira_statements', "state='void'"), f.count('noah_akira_lines', "state='void'")], [1, 1]);
  await f.clean();
  // もう一度買う時は、新しい注文になる。
  f.agent.fail = false;
  const again = (await f.buy()).data;
  assert.notEqual(again.orderId, orderId);
  f.fake.hold();
  assert.equal((await f.read(again.orderId)).status, 200);
});

void test('カードの画面を閉じた: 30 分までは待つ。過ぎたら期限切れになり、画面が閉じて、預かりが戻る。運営の片付けでも同じ', async (t) => {
  for (const way of ['read', 'due']) {
    const f = await world(t, { balance: 100 }), { orderId } = (await f.buy()).data, session = [...f.fake.state.sessions.values()][0];
    assert.equal((await f.read(orderId)).data.purchase.status, 'pending');
    assert.equal(f.agent.calls, 0);
    f.age(HOLD_MS * 2 + 1000);
    if (way === 'read') assert.equal((await f.read(orderId)).data.purchase.status, 'expired');
    else {
      const due = await f.money('boss', '', { action: 'collect.due' });
      assert.equal(due.status, 200, JSON.stringify(due.data));
      assert.deepEqual(due.data.instant ?? due.data.result?.instant, { done: 1, failed: 0 });
    }
    assert.deepEqual([f.order().status, session.status, f.agent.calls, f.balances()['person:buyer']], ['expired', 'expired', 0, 100], way);
    assert.equal(f.count('noah_akira_people', 'restricted_at IS NOT NULL'), 0, '買わなかっただけの人を、止めない');
    await f.clean(way);
  }
});

void test('仮売上のまま期限を過ぎた: 接続を呼ばずに取り消す。もう確定していた時は、入金を書いてから返金する', async (t) => {
  const f = await world(t, { balance: 100 }), { orderId } = (await f.buy()).data, intent = f.fake.hold();
  f.age(HOLD_MS + 1000);
  assert.equal((await f.read(orderId)).data.purchase.status, 'expired');
  assert.deepEqual([intent.status, f.agent.calls, f.balances()['person:buyer']], ['canceled', 0, 100]);
  await f.clean('仮売上');
  const g = await world(t, { balance: 100 }), order = (await g.buy()).data.orderId;
  g.fake.state.fee = 7; g.fake.hold();
  g.hooks.failPaid = true;
  assert.equal((await g.read(order)).status, 503, '確定の後、帳簿の前で止まった');
  g.hooks.failPaid = false; g.age(HOLD_MS + 1000);
  assert.equal((await g.read(order)).data.purchase.status, 'expired');
  assert.deepEqual([g.fake.state.refunds, g.fake.state.captures, g.balances()['person:buyer'], g.balances()['person:seller']], [[200], 1, 100, -7], '今の返金の決まり: 決済会社が返さない実費は、受け取る側が持つ');
  await g.clean('確定の後');
  await g.read(order);
  assert.deepEqual(g.fake.state.refunds, [200], '読み直しても、返金は 1 回');
});

void test('2 回押す: 行・明細・カードの画面は 1 つ。画面が期限切れになったら、次の回の画面を作る', async (t) => {
  const f = await world(t), first = (await f.buy()).data;
  for (let i = 0; i < 2; i += 1) assert.deepEqual((await f.buy()).data, first);
  assert.deepEqual([f.count('noah_akira_lines'), f.count('noah_akira_statements'), f.count('noah_akira_collections'), f.fake.state.sessions.size], [1, 1, 1, 1]);
  [...f.fake.state.sessions.values()][0].status = 'expired';
  const next = (await f.buy()).data;
  assert.equal(next.orderId, first.orderId);
  assert.notEqual(next.url, first.url);
  assert.deepEqual([f.count('noah_akira_lines'), f.count('noah_akira_statements'), f.count('noah_akira_collections')], [1, 1, 2]);
  f.fake.hold();
  assert.equal((await f.buy()).data.owned, true, '仮売上の後に押したら、続きが進む');
  await f.clean();
});

void test('食い違い: 仮売上の額・通貨・本物の印・明細の番号が違えば、接続を呼ばず、入金を書かない', async (t) => {
  const quiet = console.error; console.error = () => {}; t.after(() => { console.error = quiet; });
  for (const change of [{ amount: 299 }, { amount_capturable: 299 }, { currency: 'usd' }, { livemode: true }, { metadata: { akira_statement: 'other', akira_realm: 'test' } }, { metadata: {} }]) {
    const f = await world(t), { orderId } = (await f.buy()).data;
    f.fake.hold(); f.fake.state.change = change;
    await f.read(orderId);
    assert.deepEqual([f.order().status, f.agent.calls, f.fake.state.captures, f.count('noah_akira_entries')], ['pending', 0, 0, 0], JSON.stringify(change));
  }
});

void test('返金: カードの分は決済会社で、残高の分は残高へ。結果が分からない時は帳簿に書かず、次の読み直しが続ける', async (t) => {
  const quiet = console.error; console.error = () => {}; t.after(() => { console.error = quiet; });
  const f = await world(t, { balance: 100 }), { orderId } = (await f.buy()).data;
  f.fake.state.fee = 7; f.fake.hold();
  await f.read(orderId);
  f.fake.state.fail.add('/refunds');
  assert.equal((await f.call('refund', { orderId }, 'seller')).data.purchase?.status ?? f.order().status, 'refunded');
  assert.equal(f.count('noah_akira_lines', "state='paid'"), 1, '帳簿は、まだ返金になっていない');
  assert.equal((await f.store.audit()).J16, 1);
  f.fake.state.fail.clear();
  assert.equal((await f.read(orderId)).data.purchase.status, 'refunded');
  assert.deepEqual([f.fake.state.refunds, f.balances()['person:buyer'], f.balances()['psp:stripe']], [[200], 100, 7]);
  await f.clean();
});

void test('既定は今のまま: 設定が無い・akira_test・鍵が無い・デモの時は、残高とカードの道が無い。内訳の入口も閉じている', async (t) => {
  const f = await world(t);
  const hook = (config, options) => noahAkiraPurchaseHook({ ...OPEN, ...config }, f.db, Date.now, options);
  assert.ok((await hook({}, { fetcher: f.fake.fetcher })).instant);
  for (const [config, options] of [[{ NOAH_AKIRA_RULES: undefined }], [{ NOAH_AKIRA_RULES: '{"instantRail":"akira_test"}' }], [{ SKY_STRIPE_SECRET_KEY: undefined }], [{ SKY_STRIPE_SECRET_KEY: ['sk', 'live', 'x'].join('_') }], [{}, { demo: true }]]) assert.equal((await hook(config, options)).instant, null, JSON.stringify([config, options]));
  assert.equal(parseAkiraRules(undefined).instantRail, 'akira_test');
  const plain = await world(t, { runtime: { ...OPEN, NOAH_AKIRA_RULES: undefined }, balance: 100 }), bought = (await plain.buy()).data;
  assert.deepEqual([bought.authorized, 'url' in bought], [true, false]);
  assert.equal((await plain.read(bought.orderId)).data.purchase.status, 'paid');
  assert.deepEqual([plain.fake.state.calls, plain.balances()['person:buyer']], [[], 100]);
  assert.equal((await plain.money('buyer', '?quote=300')).status, 404);
  assert.equal('instantRail' in (await plain.money('buyer', '')).data, false);
});

void test('内訳: 今の残高で計算して返すだけで、何も書かない。画面は、残高とカードの額と、決まる時を出す', async (t) => {
  const f = await world(t, { balance: 280 }), before = f.count('noah_akira_moves');
  assert.deepEqual((await f.money('buyer', '?quote=300')).data, { offsetMinor: 250, collectMinor: 50 });
  assert.deepEqual((await f.money('someone', '?quote=300')).data, { offsetMinor: 0, collectMinor: 300 });
  for (const bad of ['0', '-1', 'x', '1.5']) assert.equal((await f.money('buyer', `?quote=${bad}`)).status, 400, bad);
  assert.equal(f.count('noah_akira_moves'), before);
  assert.equal((await f.money('buyer', '')).data.instantRail, 'stripe_card');
  const show = async (akira) => {
    const ui = screen({ fetch: () => ({ body: { offsetMinor: 250, collectMinor: 50 } }) }), page = ui.mount('components/noah-akira-money.tsx#AkiraPayWith', { akira, amountMinor: 300 });
    await page.flush();
    return { text: page.text(), calls: ui.calls.length };
  };
  const on = await show({ open: true, instantRail: 'stripe_card' });
  assert.match(on.text, /残高から .250・カードから .50/u);
  assert.match(on.text, /実際の内訳は、買うボタンを押した時の残高で決まります。/u);
  assert.deepEqual(await show({ open: true }), { text: 'テスト取引（お金は動きません）', calls: 0 });
});

void test('片付け: 途中の新しい注文には触らない。1 つが失敗しても、ほかを止めない', async (t) => {
  const quiet = console.error; console.error = () => {}; t.after(() => { console.error = quiet; });
  const f = await world(t, { balance: 100 });
  await f.buy();
  assert.deepEqual(await f.store.stuckPurchases(Date.now() - 2 * HOLD_MS, 10), []);
  f.age(HOLD_MS * 2 + 1000);
  const orders = skyCommerceStore(f.db), { instant } = await noahAkiraPurchaseHook(OPEN, f.db, Date.now, { fetcher: f.fake.fetcher });
  f.fake.state.fail.add('/expire');
  const stuck = await instant.sweep(10, { read: (id) => orders.order(id), akira: akiraPayments(orders) });
  assert.deepEqual([stuck.done, stuck.failed.length, f.count('noah_akira_statements', "state='void'")], [0, 1, 0]);
  f.fake.state.fail.clear();
  assert.equal((await instant.sweep(10, { read: (id) => orders.order(id), akira: akiraPayments(orders) })).done, 1);
  assert.equal(f.balances()['person:buyer'], 100);
  await f.clean();
});
