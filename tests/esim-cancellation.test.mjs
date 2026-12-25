// eSIM の解約（W-esim-design-12、R-esim-design-12）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createEsimCancellationApi, esimCancellationEnabled, esimCancellationStore, esimCloudUsableUntil } from '../lib/esim-cancellation.ts';
import { NOAH_LOCALES, NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import { renderEsimComponent } from './fixtures/noah/esim-markup.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ORDER = '11111111-1111-4111-8111-111111111111';
const AGENT_ORDER = '22222222-2222-4222-8222-222222222222';
const HASH = 'a'.repeat(64);
const catalog = JSON.stringify({ version: 'pricing-v1', plans: [{
  packageKey: 'esim-plan', manifestSha256: HASH, providerBundleName: 'provider_bundle',
  providerCurrency: 'USD', maximumWholesaleMinor: 850, retailCurrency: 'jpy', retailAmountMinor: 1500,
  providerMinorToRetailNumerator: 1, providerMinorToRetailDenominator: 1,
  providerFeeReserveRetailMinor: 50, minimumGrossMarginRetailMinor: 600,
  starterAgentPack: { id: 'lifeline', version: '1.0.0', packages: [{ packageKey: 'offline-guide@1.0.0', manifestSha256: HASH }] },
}] });

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  applySourceSandboxSchema(sqlite);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const bind = (...values) => ({
      first: async () => statement.get(...values) ?? null,
      all: async () => ({ results: statement.all(...values) }),
      run: async () => ({ meta: { changes: Number(statement.run(...values).changes) } }),
    });
    return { bind, ...bind() };
  } };
  const order = (id, owner, packageKey, status = 'paid', mode = 'live') => sqlite.prepare(`INSERT INTO sky_commerce_orders
    (id,buyer_user_id,seller_user_id,mode,package_key,manifest_sha256,name,amount_minor,commission_minor,refunded_minor,
     currency,account_id,offer_revision,terms_url,refund_policy,status,created_at,updated_at)
    VALUES (?,?,'seller',?,?,?,?,1500,0,0,'jpy','acct',1,'https://example.test/terms','条件',?,1,1)`)
    .run(id, owner, mode, packageKey, HASH, `${packageKey} の注文`, status);
  const issued = (id, owner) => sqlite.prepare(`INSERT INTO esim_provider_orders
    (sky_order_id,provider,owner_user_id,package_key,manifest_sha256,pricing_snapshot_json,pricing_snapshot_sha256,
     provider_bundle_name,quote_digest,quote_total,quote_currency,state,created_at,updated_at)
    VALUES (?,'esim-go-v3',?,'esim-plan',?,'{}',?,'provider_bundle',?,'8.50','USD','reconciliation_required',1,1)`)
    .run(id, owner, HASH, HASH, HASH);
  const rows = () => sqlite.prepare('SELECT * FROM esim_cancellations').all().map((row) => ({ ...row }));
  const dump = () => JSON.stringify(['sky_commerce_orders', 'esim_provider_orders', 'esim_device_entitlements', 'esim_cloud_access_keys']
    .map((table) => sqlite.prepare(`SELECT * FROM ${table}`).all()));
  const api = ({ plans = catalog, until = async () => 9_000, enabled = true } = {}) => {
    const handlers = createEsimCancellationApi({
      enabled,
      authenticate: async (request) => {
        const user = request.headers.get('x-user');
        if (!user) throw new Error('UNAUTHORIZED');
        return user;
      },
      store: () => esimCancellationStore(db, plans, until),
    });
    return async (method, { user = 'alice', body, origin = 'https://rock.test', query = '' } = {}) => {
      const response = await handlers[method](new Request(`https://rock.test/api/esim/cancellation${query}`, {
        method, headers: { ...(user ? { 'x-user': user } : {}), origin },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }));
      return { status: response.status, body: await response.json() };
    };
  };
  return { db, sqlite, order, issued, rows, dump, api };
}

void test('cancelling twice, even at once, keeps one record and touches no order, line or key', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  f.issued(ORDER, 'alice');
  const before = f.dump();
  const call = f.api();
  const [first, second] = await Promise.all([1, 2].map(() => call('POST', { body: { orderId: ORDER } })));
  const third = await call('POST', { body: { orderId: ORDER } });
  assert.equal(first.status, 200);
  assert.deepEqual(second, first);
  assert.deepEqual(third, first);
  assert.equal(f.rows().length, 1);
  assert.equal(f.rows()[0].usable_until, 9_000);
  assert.equal(f.dump(), before);
  const list = (await call('GET')).body;
  assert.equal(list.contracts.length, 1);
  assert.equal(list.contracts[0].cancelledAt, f.rows()[0].cancelled_at);
});

void test('nobody can see or cancel another person\'s eSIM, and a cloud or device key is not a sign-in here', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  const call = f.api();
  assert.deepEqual(await call('POST', { user: 'bob', body: { orderId: ORDER } }), { status: 404, body: { error: 'contract_not_found' } });
  assert.deepEqual((await call('GET', { user: 'bob' })).body.contracts, []);
  assert.equal((await call('POST', { user: null, body: { orderId: ORDER } })).status, 401);
  assert.equal((await call('GET', { user: null })).status, 401);
  assert.equal((await call('POST', { origin: 'https://evil.test', body: { orderId: ORDER } })).status, 403);
  for (const body of ['{', {}, { orderId: 'x' }, { orderId: ORDER, reason: 'x' }]) assert.equal((await call('POST', { body })).status, 400);
  assert.equal((await call('POST', { body: 'x'.repeat(2_000) })).status, 413);
  assert.deepEqual(f.rows(), []);
  await call('POST', { body: { orderId: ORDER } });
  assert.equal(await esimCancellationStore(f.db, catalog, async () => null).find('bob', ORDER), null);
  assert.match(read('app/api/esim/cancellation/route.ts'), /allowEsimCloudIdentity: false, allowDeviceSession: false/u);
});

void test('the record is kept first, unsent, when the carrier, the plan list or the end date is unavailable', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  f.issued(ORDER, 'alice');
  const call = f.api({ plans: undefined, until: async () => { throw new Error('provider down'); } });
  const result = await call('POST', { body: { orderId: ORDER } });
  assert.equal(result.status, 200);
  assert.equal(result.body.cancellation.carrierNotice, 'pending');
  assert.equal(result.body.cancellation.usableUntil, null);
  assert.equal(f.rows()[0].carrier_notified_at, null);
  // 送るコードは、まだ無い。
  for (const file of ['lib/esim-cancellation.ts', 'app/api/esim/cancellation/route.ts'])
    assert.doesNotMatch(read(file), /\bfetch\(|esimgo-provider|stripe/iu, file);
});

void test('only paid eSIM orders are contracts, and an unverifiable one is reported instead of hidden', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan', 'refunded');
  f.order(AGENT_ORDER, 'alice', 'ordinary-agent');
  const call = f.api();
  assert.deepEqual((await call('GET')).body, { enabled: true, contracts: [], unverified: false, more: false, cloudContract: 'none' });
  for (const orderId of [ORDER, AGENT_ORDER]) assert.equal((await call('POST', { body: { orderId } })).status, 404);
  const blind = f.api({ plans: '{' });
  assert.deepEqual((await blind('GET')).body, { enabled: true, contracts: [], unverified: true, more: false, cloudContract: 'none' });
  assert.deepEqual(await blind('POST', { body: { orderId: AGENT_ORDER } }), { status: 503, body: { error: 'contract_unverified' } });
  assert.deepEqual(f.rows(), []);
});

void test('the switch is closed unless it is exactly true, and closed means no operation', async (t) => {
  for (const value of [undefined, '', 'false', '1', 'TRUE']) assert.equal(esimCancellationEnabled({ ESIM_CANCELLATION_ENABLED: value }), false);
  assert.equal(esimCancellationEnabled({ ESIM_CANCELLATION_ENABLED: 'true' }), true);
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  const call = f.api({ enabled: false });
  assert.deepEqual((await call('GET', { user: null })).body, { enabled: false });
  assert.equal((await call('POST', { body: { orderId: ORDER } })).status, 503);
  assert.deepEqual(f.rows(), []);
  // 閉じている時、案内は通信しない。値はサーバーの頁が渡す。
  assert.doesNotMatch(read('components/use-esim-cancellation.ts'), /fetch|useEffect/u);
  assert.match(read('app/noah/learn/page.tsx'), /EsimCancellationProvider open=\{esimCancellationEnabled\(env/u);
});

const contract = { orderId: ORDER, name: '旅行プラン', orderedAt: 1, usableUntil: Date.UTC(2027, 0, 15, 12), expired: false, cancelledAt: null, carrierNotice: null };
const show = (item, locale = 'ja', list = {}) => renderEsimComponent('components/esim-cancellation.tsx', {
  locale, exportName: 'EsimCancellationContracts',
  props: { contracts: [item], unverified: false, more: false, cloudContract: 'none', pending: null, failed: null, onCancel() {}, ...list },
});

void test('one screen shows the end date, no next charge and what remains, with one button and nothing else to pass', async () => {
  const html = await show(contract);
  for (const text of ['専用クラウドは2027年1月15日まで使えます', '次の請求はありません', '成果はあなたの物です', '返金は別の手続きです']) assert.ok(html.includes(text), text);
  assert.equal(html.match(/<button/gu)?.length, 1);
  assert.match(await show({ ...contract, usableUntil: null }), /専用クラウドの利用期限は、まだ確かめられません/u);
  const past = await show({ ...contract, expired: true });
  assert.match(past, /専用クラウドの利用期限（2027年1月15日）は過ぎています/u);
  assert.doesNotMatch(past, /まだ確かめられません|まで使えます/u);
  assert.match(await show(contract, 'ja', { more: true }), /100件まで出しています/u);
  assert.doesNotMatch(await show(contract, 'ja', { more: true }), /eSIMかどうかを確かめられない/u);
  const done = await show({ ...contract, cancelledAt: Date.UTC(2026, 11, 25, 12), carrierNotice: 'pending' });
  assert.match(done, /解約を受け付けました/u);
  assert.match(done, /通信の会社への連絡は、まだ済んでいません/u);
  assert.doesNotMatch(done, /<button/u);
  const source = read('components/esim-cancellation.tsx');
  assert.doesNotMatch(source, /<(?:input|textarea|select|dialog|form)\b|confirm\(|tel:|mailto:/u);
});

void test('a separate monthly cloud contract is named with its place to stop, and an unreadable one is not called absent', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  const cloud = async (user) => (await f.api()('GET', { user })).body.cloudContract;
  const setup = (owner, payload) => f.sqlite.prepare('INSERT INTO rockstar_service_setups (id,owner_user_id,revision,payload,updated_at) VALUES (?,?,0,?,1)').run(`s-${owner}`, owner, payload);
  const workspace = (owner, mode) => f.sqlite.prepare("INSERT INTO sky_linux_service_documents (id,owner_user_id,kind,revision,payload,updated_at) VALUES (?,?,'workspace',0,?,1)").run(`w-${owner}`, owner, JSON.stringify({ mode }));
  assert.equal(await cloud('alice'), 'none');
  setup('bob', JSON.stringify({ acceptedAt: null }));
  assert.equal(await cloud('bob'), 'none');
  setup('carol', JSON.stringify({ acceptedAt: 1 }));
  assert.equal(await cloud('carol'), 'setup');
  workspace('dave', 'live'); workspace('erin', 'sandbox');
  assert.equal(await cloud('dave'), 'workspace');
  assert.equal(await cloud('erin'), 'none');
  f.sqlite.exec('DROP TABLE sky_linux_service_documents');
  assert.equal(await cloud('alice'), 'unknown');

  assert.doesNotMatch(await show(contract), /基本月額/u);
  for (const [state, href] of [['setup', '/connect/service'], ['workspace', '/noah/linux'], ['unknown', '/connect/service']]) {
    const html = await show(contract, 'ja', { cloudContract: state });
    assert.match(html, /基本月額[^<]*この操作では止まりません/u, state);
    assert.ok(html.includes(`href="${href}"`), state);
  }
  assert.match(await show(contract, 'ja', { cloudContract: 'unknown' }), /契約があるかを確かめられませんでした/u);
});

void test('a past cloud end date stays known after access is gone, and a future one needs a current right', async (t) => {
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  f.sqlite.exec('PRAGMA foreign_keys=OFF');
  f.sqlite.prepare(`INSERT INTO esim_device_entitlements (challenge_id,sky_order_id,owner_user_id,profile_digest,device_ref,
    install_receipt_sha256,authority_id,key_id,starter_pack_id,starter_pack_version,starter_pack_manifest_sha256,receipt_sha256,observed_at,activated_at)
    VALUES ('c',?,'alice',?,'d',?,'a','k','p','1.0.0',?,?,1000,1000)`).run(ORDER, HASH, HASH, HASH, HASH);
  const policies = JSON.stringify([{ packageKey: 'esim-plan', manifestSha256: HASH, accessDurationDays: 1, scopes: ['rockstaros_access'] }]);
  const until = (now, current, owner = 'alice') => esimCloudUsableUntil(f.db, policies, owner, ORDER, async () => current, now);
  const end = 1000 + 86_400_000;
  assert.equal(await until(end + 1, null), end);
  assert.equal(await until(end - 1, null), null);
  assert.equal(await until(end - 1, end), end);
  assert.equal(await until(end + 1, null, 'bob'), null);
});

/** 画面を開いて押す。1 押しと、画面の移動を数える。サインインと支払いは外の画面なので、どちらの道でも 1 押し・1 移動。 */
function visitor({ signedIn, failFirst = false }) {
  const state = { signedIn, failFirst, cancelled: null, presses: 0, moves: 0, posts: [], trail: [] };
  const none = () => null, pass = ({ children }) => children;
  const reply = async ({ url, method, body }) => {
    if (!state.signedIn) return { status: 401, body: { error: 'サインインしてください。' } };
    if (url === '/api/esim/cancellation') {
      if (method === 'GET') return { body: { enabled: true, unverified: false, more: false, cloudContract: 'none', contracts: [{ ...contract, cancelledAt: state.cancelled, carrierNotice: state.cancelled && 'pending' }] } };
      state.posts.push(body);
      state.cancelled ??= Date.UTC(2026, 11, 25, 12);
      // 受け付けた後に、返事だけが届かない。
      if (state.failFirst) { state.failFirst = false; return { status: 503, body: {} }; }
      return { body: { cancellation: { orderId: body.orderId, cancelledAt: state.cancelled, usableUntil: null, carrierNotice: 'pending' } } };
    }
    if (url === '/api/sky/commerce/checkout') return { body: { orderId: ORDER, url: 'https://checkout.stripe.com/pay' } };
    if (url === '/api/sky/commerce/purchases') return { body: { configured: true, mode: 'live', purchases: [] } };
    throw Error(url);
  };
  async function open(href) {
    const { pathname, search } = new URL(href, 'https://noah.test');
    state.trail.push(pathname);
    const stage = screen({ search, pathname, fetch: reply, modules: {
      '@/components/noah-reward-preview': { default: none }, '@/components/workspace-shell': { default: pass },
      '@/components/esim-purchase-setup': { EsimPurchaseSetup: none },
      '@/components/ui/dialog': { Dialog: pass, DialogContent: pass, DialogDescription: pass, DialogTitle: pass },
      '@/lib/sky-marketplace-policy': { marketplaceCommissionMinor: () => 0 },
      '@/components/noah-akira-money': { AkiraReceipt: none, useAkiraStatus: none },
      '@/lib/noah-profile-contract': { PROFILE_CONSENT_TEXT: '', PROFILE_CONSENT_DETAILS: [] },
    } });
    const [file, props] = {
      '/noah/esim': ['components/esim-catalog.tsx', { initialCatalog: null, initialError: false, cancellation: true }],
      '/noah/purchases': ['components/sky-commerce.tsx#SkyPurchases', {}],
      '/noah': ['components/sky-commerce.tsx#MarketplacePurchase', { mode: 'live', onOfferChanged: async () => {},
        offer: { packageKey: 'esim-plan', revision: 1, amountMinor: 1500, currency: 'jpy', termsUrl: 'https://example.test/terms', refundPolicy: '条件' } }],
    }[pathname];
    state.page = stage.mount(file, props);
    state.stage = stage;
    await state.page.flush();
  }
  const move = async (href) => { state.moves++; await open(href); };
  return {
    state, open,
    async button(label) {
      state.presses++;
      await state.page.click(label);
      if (state.stage.visits.length) { state.moves++; state.leftTo = state.stage.visits.at(-1); }
    },
    async link(label) {
      const [node] = state.page.find('a', label);
      assert.ok(node, `${label}: ${state.page.text()}`);
      state.presses++;
      const { href } = node.props;
      if (href.startsWith('#')) { assert.equal(state.page.nodes().some((item) => item.props.id === href.slice(1)), true); return; }
      if (!href.startsWith('/signin-with-chatgpt')) return move(href);
      state.signedIn = true;
      await move(new URL(href, 'https://noah.test').searchParams.get('return_to'));
    },
    /** 外の支払い画面で払う。 */
    pay() { assert.equal(state.leftTo, 'https://checkout.stripe.com/pay'); state.presses++; },
  };
}

async function applySteps(signedIn) {
  const buyer = visitor({ signedIn });
  await buyer.open('/noah?package=esim-plan');
  await buyer.button('購入する');
  if (!signedIn) { await buyer.link('サインインして続ける'); await buyer.button('購入する'); }
  buyer.pay();
  return buyer.state;
}

async function leaveSteps(signedIn) {
  const leaver = visitor({ signedIn });
  await leaver.open('/noah/esim');
  await leaver.link('解約の手続きへ');
  if (!signedIn) { await leaver.link('購入履歴でサインインする'); await leaver.link('サインインして続ける'); }
  await leaver.button('解約する');
  assert.match(leaver.state.page.text(), /解約を受け付けました/u);
  assert.deepEqual(leaver.state.posts, [{ orderId: ORDER }]);
  return leaver.state;
}

void test('leaving takes no more presses or screens than applying, signed in or not', async () => {
  for (const signedIn of [true, false]) {
    const apply = await applySteps(signedIn), leave = await leaveSteps(signedIn);
    assert.ok(leave.presses <= apply.presses, `presses ${leave.presses} > ${apply.presses}`);
    assert.ok(leave.moves <= apply.moves, `screens ${leave.moves} > ${apply.moves}`);
    assert.deepEqual([leave.presses, leave.moves], signedIn ? [2, 0] : [4, 2]);
    assert.deepEqual(leave.trail, signedIn ? ['/noah/esim'] : ['/noah/esim', '/noah/purchases', '/noah/esim']);
  }
});

void test('one press sends once and changes the screen; a lost reply can be pressed again', async () => {
  const person = visitor({ signedIn: true, failFirst: true });
  await person.open('/noah/esim');
  assert.doesNotMatch(person.state.page.text(), /解約を受け付けました/u);
  await person.button('解約する');
  assert.match(person.state.page.text(), /結果を確かめられませんでした/u);
  assert.doesNotMatch(person.state.page.text(), /解約を受け付けました/u);
  await person.button('解約する');
  assert.equal(person.state.posts.length, 2);
  assert.match(person.state.page.text(), /解約を受け付けました[\s\S]*通信の会社への連絡は、まだ済んでいません/u);
  assert.doesNotMatch(person.state.page.text(), /結果を確かめられませんでした/u);
  assert.equal(person.state.page.find('button', '解約する').length, 0);
});

void test('the contract screen also leads to the cancellation', () => {
  assert.match(read('components/esim-purchase-setup.tsx'), /cancellationAvailable &&[\s\S]{0,160}いつでも解約できます[\s\S]{0,120}\/noah\/esim#esim-cancel/u);
});

void test('every sentence is translated, and none promises lock-in or unlimited data', () => {
  const source = read('components/esim-cancellation.tsx');
  const keys = [...source.matchAll(/\bt\('([^']+)'/gu)].map(([, key]) => key);
  assert.ok(keys.length > 20);
  for (const key of keys) for (const [index, locale] of NOAH_LOCALES.slice(1).entries()) assert.ok(NOAH_MESSAGES[key]?.[index], `${locale}: ${key}`);
  for (const file of ['components/esim-cancellation.tsx', 'components/esim-purchase-setup.tsx', 'lib/noah-i18n-esim.ts'])
    assert.doesNotMatch(read(file), /解約しにくい|解約しづらい|データ無制限|無制限/u, file);
});
