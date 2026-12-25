// eSIM の利用開始の中で、本人の端末に鍵を作る段（R-esim-design-06）。端末・サーバー・画面を、本物の部品でつなぐ。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as server from '../lib/esim-owner-key.ts';
import * as device from '../lib/esim-owner-key-device.ts';
import { newRecoveryCode, openOwnerText, openOwnerKey, sealOwnerText } from '../lib/owner-key.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const OWNER = 'buyer-one', scope = await ownerScopeFor(OWNER);
const place = { ownerScope: scope, kind: 'memory', itemId: 'memory-1' };
const refused = (status) => (error) => error instanceof server.EsimOwnerKeyError && error.status === status;

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../drizzle/0112_noah_owner_key_wraps.sql', import.meta.url), 'utf8'));
  return { sql, db: d1(sql).db, rows: () => sql.prepare('SELECT * FROM noah_owner_key_wraps').all().map((row) => ({ ...row })) };
}
/** 1 台の端末の中（IndexedDB の代わり）。 */
function vault({ broken = false } = {}) {
  const keys = new Map(), id = (ownerScope, keyId) => `${ownerScope}:${keyId}`;
  return {
    keys,
    has: async (ownerScope, keyId) => keys.has(id(ownerScope, keyId)),
    put: async (ownerScope, key) => { if (broken) throw Error('blocked'); keys.set(id(ownerScope, key.id), key); },
    remove: async (ownerScope, keyId) => { keys.delete(id(ownerScope, keyId)); },
  };
}
const sender = (db, sent = [], owner = OWNER) => async (body) => {
  const text = JSON.stringify(body);
  sent.push(text);
  return server.saveEsimOwnerKey(db, owner, JSON.parse(text), true);
};

void test('the device keeps the key, and only the wrapped key is sent', async (t) => {
  const { db, rows } = database(t), here = vault(), sent = [];
  assert.deepEqual(await server.esimOwnerKeyView(db, OWNER), { state: 'none', ownerScope: scope });
  const prepared = await device.prepareOwnerKey(scope);
  assert.deepEqual([rows().length, here.keys.size], [0, 0], 'nothing is stored before the code was copied');
  assert.equal(await device.savePreparedOwnerKey(prepared, here, sender(db, sent)), 'saved');
  const [key] = here.keys.values();
  assert.equal(key.key.extractable, false);
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(sent[0])).sort(), ['ownerScope', 'wrap']);
  for (const text of [sent[0], JSON.stringify(rows())])
    for (const secret of [prepared.code, prepared.code.replaceAll('-', ''), '"prf"', 'recoveryCode']) assert.equal(text.includes(secret), false);
  // 別の端末で、復旧コードだけで同じ鍵に戻る。
  const view = await server.esimOwnerKeyView(db, OWNER), other = vault();
  assert.equal(view.state, 'ready');
  await assert.rejects(device.restoreOwnerKey(scope, view.recovery, newRecoveryCode(), other));
  assert.equal(other.keys.size, 0);
  await device.restoreOwnerKey(scope, view.recovery, prepared.code.toLowerCase(), other);
  const [restored] = other.keys.values();
  assert.equal(await openOwnerText(restored, place, await sealOwnerText(key, place, 'mine')), 'mine');
  assert.equal(restored.key.extractable, false);
});

void test('the same round sent twice, or two rounds at once, leave one key', async (t) => {
  const { db, rows } = database(t), a = vault(), b = vault();
  const first = await device.prepareOwnerKey(scope), second = await device.prepareOwnerKey(scope);
  assert.deepEqual(await Promise.all([device.savePreparedOwnerKey(first, a, sender(db)), device.savePreparedOwnerKey(first, a, sender(db))]), ['saved', 'saved']);
  const both = await Promise.all([device.savePreparedOwnerKey(first, a, sender(db)), device.savePreparedOwnerKey(second, b, sender(db))]);
  assert.deepEqual(both, ['saved', 'exists']);
  assert.deepEqual([rows().length, rows()[0].key_id, rows()[0].revision], [1, first.wrap.keyId, 1]);
  assert.deepEqual([a.keys.size, b.keys.size], [1, 0], 'the losing key does not stay on its device');
  await openOwnerKey(scope, (await server.esimOwnerKeyView(db, OWNER)).recovery, { method: 'recovery_code', code: first.code });
});

void test('two different rounds racing from nothing leave one key', async (t) => {
  const { db, rows } = database(t), rounds = await Promise.all([device.prepareOwnerKey(scope), device.prepareOwnerKey(scope)]), here = vault();
  const results = await Promise.all(rounds.map((round) => device.savePreparedOwnerKey(round, here, sender(db))));
  assert.deepEqual([...results].sort(), ['exists', 'saved']);
  assert.equal(rows().length, 1);
  assert.deepEqual([...here.keys.values()].map((key) => key.id), [rows()[0].key_id], 'the winning key stays, even on the same device');
});

void test('a lost reply can be sent again, and a device that cannot store a key sends nothing', async (t) => {
  const { db, rows } = database(t), here = vault(), sent = [], prepared = await device.prepareOwnerKey(scope);
  const lost = async (body) => { await sender(db)(body); throw Error('network'); };
  assert.equal(await device.savePreparedOwnerKey(prepared, here, lost), 'unknown');
  assert.equal(await device.savePreparedOwnerKey(prepared, here, sender(db)), 'saved');
  assert.equal(rows().length, 1);
  assert.equal(await device.savePreparedOwnerKey(await device.prepareOwnerKey(scope), vault({ broken: true }), sender(db, sent)), 'no_storage');
  assert.deepEqual(sent, []);
});

void test('the server takes a recovery wrap only, from the verified eSIM owner', async (t) => {
  const { db, rows } = database(t), { wrap, code } = await device.prepareOwnerKey(scope);
  const body = { ownerScope: scope, wrap };
  await assert.rejects(server.saveEsimOwnerKey(db, OWNER, body, false), refused(403));
  await assert.rejects(server.saveEsimOwnerKey(db, 'someone-else', body, true), refused(409));
  for (const bad of [null, {}, { ...body, recoveryCode: code }, { ...body, prf: 'x' }, { ...body, wrap: { ...wrap, code } },
    { ...body, wrap: { ...wrap, method: 'passkey_prf', credentialId: 'a'.repeat(22) } }])
    await assert.rejects(server.saveEsimOwnerKey(db, OWNER, bad, true), refused(400));
  assert.deepEqual(rows(), []);
  // 表が無くても、利用開始は読める。
  assert.deepEqual(await server.esimOwnerKeyView(d1(new DatabaseSync(':memory:')).db, OWNER), { state: 'unavailable' });
});

const ORDER = '00000000-0000-4000-8000-000000000001', OTHER_ORDER = '00000000-0000-4000-8000-000000000002';
/** 本物の route（注文の状態・iPhone の宣言・鍵の保存）を動かす。にせなのは、本人確認・注文の行・外の証明の読み取りだけ。 */
function routes(db, { env = { ESIM_OWNER_KEY_ENABLED: 'true' }, device: deviceActive = false, ios = null, declared = ios } = {}) {
  const plan = { starterAgentPack: { id: 'pack', version: '1', packages: [] } };
  let user = OWNER;
  const order = { mode: 'live', status: 'paid', refundedMinor: 0, buyerUserId: OWNER, profileBound: 1, providerState: 'profile_bound', hasInstallMaterial: 0,
    installMaterialDeliveredAt: 1, installationVerifiedAt: 1, installIssuer: 'i', installKeyId: 'k', installedDeviceRef: 'd', entitlementDeviceRef: 'd',
    entitlementAuthorityId: 'a', entitlementKeyId: 'k', entitlementSignatureAlgorithm: 'ES256', entitlementDevicePublicKeySha256: 'f',
    entitlementPackHash: createHash('sha256').update(JSON.stringify(plan.starterAgentPack)).digest('hex'), entitlementActivatedAt: deviceActive ? 1 : null };
  const database = () => ({ prepare: (sql) => sql.includes('FROM sky_commerce_orders')
    ? { bind: (id, owner) => ({ first: async () => (id === ORDER && owner === OWNER ? { ...order } : null) }) } : db.prepare(sql) });
  class EsimPlanCatalogError extends Error {}
  const modules = {
    'cloudflare:workers': { env },
    '@/lib/fund-store': { database, requestUser: async () => { if (!user) throw Error('UNAUTHORIZED'); return user; } },
    '@/lib/esim-owner-key': server,
    '@/lib/esim-plan-catalog': { EsimPlanCatalogError, selectEsimOrderPricing: async () => ({ plan }), describeEsimStarterAgentPack: async () => [] },
    '@/lib/sky-tool-package-store': { skyToolPackageStore: () => ({ verifiedRegistryPackages: async () => [] }) },
    '@/lib/esim-device-entitlement': { trustedEsimDeviceGatewayKeyFingerprint: async () => ({ algorithm: 'ES256', publicKeySha256: 'f' }) },
    '@/lib/esim-device-entitlement-store': { esimDeviceEntitlementStore: () => ({ attestedGatewayKey: async () => null }) },
    '@/lib/esim-install-proof': { hasTrustedEsimInstallIssuerKey: () => true, readIosEveEntitlement: async () => ios, declareIosEsimInstall: async () => declared },
    '@/lib/request-identity-hint': { requestUsesEsimCloudIdentity: () => false },
  };
  const load = (name) => {
    const code = ts.transpileModule(readFileSync(new URL(`../app/api/esim/orders/[orderId]/${name}/route.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    const unit = { exports: {} };
    vm.runInNewContext(code, { exports: unit.exports, module: unit, require: (id) => (id === '../status/route' ? load('status') : modules[id]),
      Response, Request, Headers, URL, TextEncoder, Uint8Array, crypto, JSON, Object, Array, Number, Boolean, Error, SyntaxError });
    return unit.exports;
  };
  const call = async (name, method, body, id = ORDER) => {
    const response = await load(name)[method](new Request(`https://avoado.si/api/esim/orders/${id}/${name}`,
      { method, headers: { origin: 'https://avoado.si' }, ...(body ? { body: JSON.stringify(body) } : {}) }), { params: Promise.resolve({ orderId: id }) });
    return { status: response.status, body: await response.json() };
  };
  return { call, as: (value) => { user = value; } };
}

void test('closed by default: the order replies are unchanged and no key is accepted', async (t) => {
  const { db, rows } = database(t), { wrap } = await device.prepareOwnerKey(scope), body = { ownerScope: scope, wrap };
  for (const env of [{}, { ESIM_OWNER_KEY_ENABLED: '1' }, { ESIM_OWNER_KEY_ENABLED: 'false' }]) {
    const { call } = routes(db, { env, device: true, ios: 'active' }), status = await call('status', 'GET');
    assert.deepEqual([status.status, status.body.esimDeviceEntitlementState, 'ownerKey' in status.body], [200, 'active', false]);
    assert.deepEqual((await call('install-proof/ios', 'POST')).body, { iosEveEntitlementState: 'active' });
    assert.equal((await call('owner-key', 'POST', body)).status, 404);
  }
  assert.deepEqual(rows(), []);
});

void test('only the owner of an order with an active entitlement can place a key, and twice leaves one', async (t) => {
  const { db, rows } = database(t), { wrap } = await device.prepareOwnerKey(scope), body = { ownerScope: scope, wrap };
  for (const ios of [null, 'not_declared', 'awaiting_provider', 'provider_released']) {
    const { call } = routes(db, { ios });
    assert.equal('ownerKey' in (await call('status', 'GET')).body, false, String(ios));
    assert.deepEqual(await call('owner-key', 'POST', body), { status: 403, body: { error: 'entitlement_required' } });
  }
  for (const active of [{ device: true }, { ios: 'active' }]) {
    const { call, as } = routes(db, active);
    as('someone-else');
    assert.deepEqual(await call('owner-key', 'POST', { ownerScope: await ownerScopeFor('someone-else'), wrap }), { status: 404, body: { error: 'order_not_found' } });
    as(null);
    assert.equal((await call('owner-key', 'POST', body)).status, 401);
    as(OWNER);
    assert.equal((await call('owner-key', 'POST', body, OTHER_ORDER)).status, 404);
    assert.equal((await call('owner-key', 'POST', { ...body, recoveryCode: 'x' })).status, 400);
    assert.equal((await call('owner-key', 'POST', { ...body, pad: 'x'.repeat(3000) })).status, 413);
  }
  assert.deepEqual(rows(), []);
  const { call } = routes(db, { ios: 'active' });
  assert.equal((await call('status', 'GET')).body.ownerKey.state, 'none');
  assert.equal((await call('install-proof/ios', 'POST')).body.ownerKey.state, 'none');
  assert.deepEqual(await call('owner-key', 'POST', body), { status: 200, body: { ownerKey: 'saved' } });
  assert.deepEqual(await call('owner-key', 'POST', body), { status: 200, body: { ownerKey: 'saved' } });
  const other = await device.prepareOwnerKey(scope);
  assert.deepEqual((await call('owner-key', 'POST', { ownerScope: scope, wrap: other.wrap })).body, { ownerKey: 'exists' });
  assert.equal((await call('status', 'GET')).body.ownerKey.keyId, wrap.keyId);
  assert.equal(rows().length, 1);
});

/** 購入の後の画面（/noah/purchases の注文の中）から始める。通信の先は、上の本物の route。 */
function purchase(t, { enabled = true, here = vault(), down = () => false, storage = database(t), prepare = device.prepareOwnerKey, iosConnect = false, active = { device: true } } = {}) {
  const calls = [], api = routes(storage.db, { ...active, env: enabled ? { ESIM_OWNER_KEY_ENABLED: 'true' } : {} });
  const send = async (url, method, body) => {
    calls.push({ url, method, body });
    const name = url.split(`${ORDER}/`)[1];
    if (name === 'cloud-access') return { status: 200, body: { available: false, state: 'not_issued', key: null, accessExpiresAt: null } };
    if (name === 'owner-key' && down()) return { status: 503, body: {} };
    return api.call(name, method, body);
  };
  const ui = screen({
    modules: {
      '@/lib/esim-owner-key-device': { ...device, prepareOwnerKey: prepare, browserOwnerKeyVault: here },
      '@/lib/operations-client': { OperationRequestError: class extends Error {}, OperationResponseError: class extends Error {},
        operationRequest: async (url, method, body) => { const reply = await send(url, method, body); if (reply.status >= 400) throw Error(reply.body.error); return reply.body; } },
      '@/lib/esim-ios-install': { esimInstallQr: () => null, esimIosInstallCard: () => null, supportsIosEsimLink: () => false },
    },
    fetch: ({ url, method, body }) => send(url, method, body),
  });
  // WebCrypto は台の外の thread で終わるので、文が出るまで待つ。
  const until = async (page, pattern) => {
    for (let i = 0; i < 400 && !pattern.test(page.text()); i++) { await new Promise((resolve) => setTimeout(resolve, 5)); await page.flush(); }
    assert.match(page.text(), pattern);
  };
  const open = async () => {
    const page = ui.mount('components/esim-purchase-setup.tsx#EsimPurchaseSetup', { orderId: ORDER, iosConnect });
    await page.click('状態を確認');
    await until(page, /状態を更新/);
    return page;
  };
  const codes = (page) => page.nodes().filter((node) => node.type === 'textarea').map((node) => node.props.value);
  const copy = async (page) => { page.find('label', '書き写しました')[0].props.children[0].props.onChange({ target: { checked: true } }); page.render(); await page.flush(); };
  /** 最初の 1 件へ進む道。鍵の段があれば、その後ろにある。 */
  const onward = (page) => {
    const nodes = page.nodes(), links = nodes.filter((node) => node.props.href === '/noah#first-jobs');
    assert.equal(links.length, 1);
    const step = nodes.findIndex((node) => node.props['aria-label'] === '本人の鍵');
    if (step >= 0) assert.ok(step < nodes.indexOf(links[0]), 'the key comes before the way to the first job');
    return true;
  };
  return { calls, open, until, codes, copy, onward, rows: storage.rows, here, storage };
}

void test('the key step is on a page members can open', () => {
  assert.equal(mainPageStatus('/noah/purchases'), 200);
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.match(read('components/sky-commerce.tsx'), /<EsimPurchaseSetup /);
  assert.match(read('components/esim-purchase-setup.tsx'), /<EsimOwnerKey /);
});

void test('from the purchase to the first job: the key is made, the code is shown once, and the way stays open', async (t) => {
  for (const active of [{ device: true }, { ios: 'active' }]) {
    const s = purchase(t, { active }), page = await s.open();
    await s.until(page, /見せるのは、この1回だけです/);
    const [code] = s.codes(page);
    assert.ok(s.onward(page), 'skipping is possible while the code is shown');
    assert.equal(page.find('button', 'この端末に鍵を保存する')[0].props.disabled, true);
    assert.equal(s.rows().length, 0);
    await s.copy(page);
    await page.click('この端末に鍵を保存する');
    await s.until(page, /この端末に鍵があります/);
    assert.ok(s.onward(page));
    assert.deepEqual([s.rows().length, s.here.keys.size, s.codes(page).length], [1, 1, 0]);
    assert.equal(JSON.stringify(s.calls).includes(code), false, 'the code never leaves the device');
    const again = await s.open();
    await s.until(again, /この端末に鍵があります/);
    assert.equal(again.text().includes(code), false);
    assert.equal(again.find('button', '鍵を作る').length, 0);
    // 鍵が無い別の端末では、復旧コードで戻す。
    const second = purchase(t, { storage: s.storage, active }), other = await second.open();
    await second.until(other, /この端末にはありません/);
    await other.change(other.find('input').find((node) => node.props.type === 'text'), code);
    await other.click('この端末に鍵を戻す');
    await second.until(other, /この端末に鍵があります/);
    assert.equal(second.here.keys.size, 1);
  }
});

void test('on iPhone the key step appears right after the declaration is confirmed', async (t) => {
  const s = purchase(t, { iosConnect: true, active: { ios: 'not_declared', declared: 'active' } }), page = await s.open();
  assert.doesNotMatch(page.text(), /本人の鍵|鍵の復旧コード/);
  await page.click('eSIMの導入を宣言');
  await s.until(page, /見せるのは、この1回だけです/);
  assert.ok(s.onward(page));
});

void test('a failure still leads to the first job, says there is no key yet, and lets the owner make it later', async (t) => {
  let works = false;
  const s = purchase(t, { prepare: async (value) => { if (!works) throw Error('no crypto'); return device.prepareOwnerKey(value); } }), page = await s.open();
  await s.until(page, /鍵はまだありません/);
  await s.until(page, /利用開始は、このまま続けられます/);
  assert.ok(s.onward(page));
  assert.equal(s.rows().length, 0);
  works = true;
  await page.click('この端末に鍵を作る');
  await s.until(page, /見せるのは、この1回だけです/);

  let down = true;
  const lost = purchase(t, { down: () => down }), second = await lost.open();
  await lost.until(second, /見せるのは、この1回だけです/);
  const [code] = lost.codes(second);
  await lost.copy(second);
  await second.click('この端末に鍵を保存する');
  await lost.until(second, /確かめられません/);
  assert.ok(lost.onward(second));
  assert.deepEqual(lost.codes(second), [code], 'the same key and code stay for the retry');
  down = false;
  await second.click('この端末に鍵を保存する');
  await lost.until(second, /この端末に鍵があります/);
  assert.equal(lost.rows().length, 1);
});

void test('with the setting closed the purchase screen is as before', async (t) => {
  for (const iosConnect of [false, true]) {
    const s = purchase(t, { enabled: false, iosConnect, active: { device: true, ios: 'active' } }), page = await s.open();
    assert.ok(s.onward(page));
    assert.doesNotMatch(page.text(), /本人の鍵|復旧コード|鍵はまだ/);
    assert.equal(page.nodes().some((node) => node.props['aria-label'] === '本人の鍵'), false);
    assert.deepEqual(s.calls.map((call) => call.url.split('/').at(-1)), iosConnect ? ['status'] : ['status', 'cloud-access']);
  }
  const s = purchase(t, { enabled: false, active: { ios: 'active' } }), page = await s.open();
  assert.equal(page.nodes().some((node) => node.props.href === '/noah#first-jobs'), false);
});

void test('the screen makes no promise that nothing can be taken', () => {
  const source = readFileSync(new URL('../components/esim-owner-key.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /抜かれない|漏れない|ハッキングされない/);
});
