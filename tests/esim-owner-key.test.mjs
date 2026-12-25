// eSIM の利用開始の中で、本人の端末に鍵を作る段（R-esim-design-06）。端末・サーバー・画面を、本物の部品でつなぐ。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as server from '../lib/esim-owner-key.ts';
import * as device from '../lib/esim-owner-key-device.ts';
import { newRecoveryCode, openOwnerText, openOwnerKey, sealOwnerText } from '../lib/owner-key.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { ServiceSetupError } from '../lib/rockstar-service-setup.ts';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const OWNER = 'buyer-one', scope = await ownerScopeFor(OWNER);
const place = { ownerScope: scope, kind: 'memory', itemId: 'memory-1' };
const refused = (status) => (error) => error instanceof ServiceSetupError && error.status === status;

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../drizzle/0103_noah_owner_key_wraps.sql', import.meta.url), 'utf8'));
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
  const text = JSON.stringify({ action: 'save-owner-key', ...body });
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
  assert.deepEqual(Object.keys(JSON.parse(sent[0])).sort(), ['action', 'ownerScope', 'wrap']);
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
  const body = { action: 'save-owner-key', ownerScope: scope, wrap };
  await assert.rejects(server.saveEsimOwnerKey(db, OWNER, body, false), refused(403));
  await assert.rejects(server.saveEsimOwnerKey(db, 'someone-else', body, true), refused(409));
  for (const bad of [null, {}, { ...body, recoveryCode: code }, { ...body, prf: 'x' }, { ...body, wrap: { ...wrap, code } },
    { ...body, wrap: { ...wrap, method: 'passkey_prf', credentialId: 'a'.repeat(22) } }])
    await assert.rejects(server.saveEsimOwnerKey(db, OWNER, bad, true), refused(400));
  assert.deepEqual(rows(), []);
  // 表が無くても、利用開始は読める。
  assert.deepEqual(await server.esimOwnerKeyView(d1(new DatabaseSync(':memory:')).db, OWNER), { state: 'unavailable' });
});

/** 本物の route を、にせの本人確認と手続きの表で動かす。 */
function route(db, env, setup = { revision: 3 }) {
  const code = ts.transpileModule(readFileSync(new URL('../app/api/rockstar/service-setup/route.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const modules = {
    'cloudflare:workers': { env },
    '@/lib/fund-store': { database: () => db, requestUser: async () => OWNER },
    '@/lib/rockstar-service-setup-store': { serviceSetupStore: () => ({ view: async () => ({ setup, access: { state: 'contract_required' } }), get: async () => setup }) },
    '@/lib/rockstar-service-setup': { ServiceSetupError, serviceSetupReadiness: () => ({ osReady: true }), serviceSetupView: () => ({}) },
    '@/lib/esim-owner-key': server,
    '@/lib/sky-linux-service': { LinuxServiceError: class extends Error {}, linuxRequestText: (request) => request.text() },
  };
  const unit = { exports: {} };
  vm.runInNewContext(code, { exports: unit.exports, module: unit, require: (id) => modules[id], Response, Request, JSON, Object, Array, Number, Error, SyntaxError });
  const call = async (body) => {
    const response = await (body ? unit.exports.POST : unit.exports.GET)(new Request('https://avoado.si/api/rockstar/service-setup', body ? { method: 'POST', body: JSON.stringify(body) } : {}));
    return { status: response.status, body: await response.json() };
  };
  return call;
}

void test('closed by default: the reply is unchanged and no key is accepted', async (t) => {
  const { db, rows } = database(t), { wrap } = await device.prepareOwnerKey(scope), body = { action: 'save-owner-key', ownerScope: scope, wrap };
  for (const env of [{}, { ESIM_OWNER_KEY_ENABLED: '1' }, { ESIM_OWNER_KEY_ENABLED: 'false' }]) {
    const call = route(db, env);
    assert.deepEqual((await call()).body, { setup: { revision: 3 }, access: { state: 'contract_required' } });
    assert.equal((await call(body)).status, 400);
    assert.equal((await call({ ...body, revision: 3 })).status, 400);
  }
  assert.deepEqual(rows(), []);
  const open = { ESIM_OWNER_KEY_ENABLED: 'true' };
  assert.equal((await route(db, open)()).body.ownerKey.state, 'none');
  assert.equal((await route(db, open, null)(body)).status, 403);
  assert.deepEqual(await route(db, open)(body), { status: 200, body: { ownerKey: 'saved' } });
  assert.equal((await route(db, open)()).body.ownerKey.keyId, wrap.keyId);
  assert.equal(rows().length, 1);
});

/** 利用開始の画面。前半は、eSIM の利用権を選ぶ所から始まる。 */
function setupScreen(t, { enabled = true, here = vault(), down = () => false, storage = database(t), prepare = device.prepareOwnerKey } = {}) {
  let setup = null;
  const terms = { baseMinor: 1, includedCpuMs: 1000, cpuUnitMs: 1000, cpuUnitMinor: 1, monthlyCapMinor: 1, retentionDays: 1, termsUrl: 'https://example.invalid/', version: 'fixture' };
  const ui = screen({
    modules: {
      '@/lib/esim-owner-key-device': { ...device, prepareOwnerKey: prepare, browserOwnerKeyVault: here },
      './workspace-shell': { default: ({ children }) => children },
    },
    fetch: async ({ method, body }) => {
      if (method === 'GET') return { body: { readiness: { osReady: true }, setup, eligibleOrders: [{ orderId: 'order' }],
        access: { state: setup ? 'contract_required' : 'profile_required', canOpenSkyEve: false },
        ...(enabled ? { ownerKey: await server.esimOwnerKeyView(storage.db, OWNER) } : {}) } };
      if (body.action === 'draft') { setup = { revision: 0, payload: { terms, acceptedAt: null, billing: {}, workspaceId: null } }; return { status: 201, body: { setup } }; }
      if (down()) return { status: 503, body: {} };
      return { body: { ownerKey: await server.saveEsimOwnerKey(storage.db, OWNER, body, true) } };
    },
  });
  const open = async () => { const page = ui.mount('components/rockstar-service-setup.tsx'); await page.flush(); return page; };
  // WebCrypto は台の外の thread で終わるので、文が出るまで待つ。
  const until = async (page, pattern) => {
    for (let i = 0; i < 400 && !pattern.test(page.text()); i++) { await new Promise((resolve) => setTimeout(resolve, 5)); await page.flush(); }
    assert.match(page.text(), pattern);
  };
  const verify = async (page) => { await page.change(page.find('select')[0], 'order'); await page.click('請求内容を確認する'); };
  const codes = (page) => page.nodes().filter((node) => node.type === 'textarea').map((node) => node.props.value);
  const copy = async (page) => { page.find('label', '書き写しました')[0].props.children[0].props.onChange({ target: { checked: true } }); page.render(); await page.flush(); };
  return { ui, open, until, verify, codes, copy, rows: storage.rows, here, storage };
}

void test('one round on the screen: the key is made, the code is shown once, and the setup goes on', async (t) => {
  const s = setupScreen(t), page = await s.open();
  assert.doesNotMatch(page.text(), /本人の鍵/);
  await s.verify(page);
  await s.until(page, /見せるのは、この1回だけです/);
  const [code] = s.codes(page);
  assert.match(page.text(), /2\. 請求内容と契約/);
  assert.equal(page.find('button', 'この端末に鍵を保存する')[0].props.disabled, true);
  assert.equal(s.rows().length, 0);
  await s.copy(page);
  await page.click('この端末に鍵を保存する');
  await s.until(page, /この端末に鍵があります/);
  assert.deepEqual([s.rows().length, s.here.keys.size, s.codes(page).length], [1, 1, 0]);
  assert.equal(JSON.stringify(s.ui.calls).includes(code), false, 'the code never leaves the device');
  const again = await s.open();
  await s.until(again, /この端末に鍵があります/);
  assert.equal(again.text().includes(code), false);
  assert.equal(again.find('button', '鍵を作る').length, 0);
  // 鍵が無い別の端末では、復旧コードで戻す。
  const second = setupScreen(t, { storage: s.storage }), other = await second.open();
  await second.verify(other);
  await s.until(other, /この端末にはありません/);
  await other.change(other.find('input').find((node) => node.props.type === 'text'), code);
  await other.click('この端末に鍵を戻す');
  await s.until(other, /この端末に鍵があります/);
  assert.equal(second.here.keys.size, 1);
});

void test('a failure leaves the setup usable, says there is no key yet, and lets the owner make it later', async (t) => {
  let works = false;
  const s = setupScreen(t, { prepare: async (value) => { if (!works) throw Error('no crypto'); return device.prepareOwnerKey(value); } }), page = await s.open();
  await s.verify(page);
  await s.until(page, /鍵はまだありません/);
  await s.until(page, /利用開始は、このまま続けられます/);
  assert.match(page.text(), /2\. 請求内容と契約/);
  assert.equal(s.rows().length, 0);
  works = true;
  await page.click('この端末に鍵を作る');
  await s.until(page, /見せるのは、この1回だけです/);

  let down = true;
  const lost = setupScreen(t, { down: () => down }), second = await lost.open();
  await lost.verify(second);
  await lost.until(second, /見せるのは、この1回だけです/);
  const [code] = lost.codes(second);
  await lost.copy(second);
  await second.click('この端末に鍵を保存する');
  await lost.until(second, /確かめられません/);
  assert.deepEqual(lost.codes(second), [code], 'the same key and code stay for the retry');
  down = false;
  await second.click('この端末に鍵を保存する');
  await lost.until(second, /この端末に鍵があります/);
  assert.equal(lost.rows().length, 1);
});

void test('with the setting closed the screen is as before', async (t) => {
  const s = setupScreen(t, { enabled: false }), page = await s.open();
  await s.verify(page);
  await page.flush();
  assert.match(page.text(), /2\. 請求内容と契約/);
  assert.doesNotMatch(page.text(), /鍵/);
  assert.equal(s.ui.calls.some((call) => call.body?.action === 'save-owner-key'), false);
});

void test('the screen makes no promise that nothing can be taken', () => {
  const source = readFileSync(new URL('../components/esim-owner-key.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /抜かれない|漏れない|ハッキングされない/);
});
