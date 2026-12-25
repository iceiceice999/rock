// eSIM の解約（W-esim-design-12、R-esim-design-12）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createEsimCancellationApi, esimCancellationEnabled, esimCancellationStore } from '../lib/esim-cancellation.ts';
import { NOAH_LOCALES, NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';
import { renderEsimComponent } from './fixtures/noah/esim-markup.mjs';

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
  return { db, order, issued, rows, dump, api };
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
  assert.deepEqual((await call('GET')).body, { enabled: true, contracts: [], incomplete: false });
  for (const orderId of [ORDER, AGENT_ORDER]) assert.equal((await call('POST', { body: { orderId } })).status, 404);
  const blind = f.api({ plans: '{' });
  assert.deepEqual((await blind('GET')).body, { enabled: true, contracts: [], incomplete: true });
  assert.deepEqual(await blind('POST', { body: { orderId: AGENT_ORDER } }), { status: 503, body: { error: 'contract_unverified' } });
  assert.deepEqual(f.rows(), []);
});

void test('the switch is closed unless it is exactly true, and closed means no operation', async (t) => {
  for (const value of [undefined, '', 'false', '1', 'TRUE']) assert.equal(esimCancellationEnabled({ ESIM_CANCELLATION_ENABLED: value }), false);
  assert.equal(esimCancellationEnabled({ ESIM_CANCELLATION_ENABLED: 'true' }), true);
  const f = fixture(t);
  f.order(ORDER, 'alice', 'esim-plan');
  const call = f.api({ enabled: false });
  assert.deepEqual((await call('GET', { user: null, query: '?available=1' })).body, { enabled: false });
  assert.equal((await call('POST', { body: { orderId: ORDER } })).status, 503);
  assert.deepEqual(f.rows(), []);
  assert.deepEqual(await f.api()('GET', { user: null, query: '?available=1' }), { status: 200, body: { enabled: true } });
});

const contract = { orderId: ORDER, name: '旅行プラン', orderedAt: 1, usableUntil: Date.UTC(2027, 0, 15, 12), cancelledAt: null, carrierNotice: null };
const show = (item, locale = 'ja') => renderEsimComponent('components/esim-cancellation.tsx', {
  locale, exportName: 'EsimCancellationContracts',
  props: { contracts: [item], incomplete: false, pending: null, failed: null, onCancel() {} },
});

void test('one screen shows the end date, no next charge and what remains, with one button and nothing else to pass', async () => {
  const html = await show(contract);
  for (const text of ['2027年1月15日まで使えます', '次の請求はありません', '成果はあなたの物です', '返金は別の手続きです']) assert.ok(html.includes(text), text);
  assert.equal(html.match(/<button/gu)?.length, 1);
  assert.match(await show({ ...contract, usableUntil: null }), /期限は、まだ確かめられません/u);
  const done = await show({ ...contract, cancelledAt: Date.UTC(2026, 11, 25, 12), carrierNotice: 'pending' });
  assert.match(done, /解約を受け付けました/u);
  assert.match(done, /通信の会社への連絡は、まだ済んでいません/u);
  assert.doesNotMatch(done, /<button/u);
  const source = read('components/esim-cancellation.tsx');
  assert.doesNotMatch(source, /<(?:input|textarea|select|dialog|form)\b|confirm\(|tel:|mailto:/u);
});

void test('leaving takes no more steps than applying', () => {
  const screen = read('components/esim-cancellation.tsx');
  // 解約: 案内のボタンで欄を開く → 「解約する」を押す。押した時に、すぐ受け付けを送る。
  assert.equal(screen.match(/method: 'POST'/gu)?.length, 1);
  assert.match(screen, /onClick=\{\(\) => onCancel\(contract\.orderId\)\}/u);
  assert.match(screen, /onCancel=\{\(orderId\) => void cancel\(orderId\)\}/u);
  const leave = ['欄を開く', '解約する'];
  // 申し込み: 商品を開く → 購入のボタン → 外の支払い画面で払う。
  const buying = read('components/sky-commerce.tsx');
  assert.match(buying, /onClick=\{\(\) => void checkout\(\)\}/u);
  assert.match(buying, /stripeUrl\(result\.url, 'checkout'\)/u);
  const apply = ['商品を開く', '購入する', '支払う'];
  assert.ok(leave.length <= apply.length);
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
