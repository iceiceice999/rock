import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const scope = await ownerScopeFor('eve-telegram-ui');
const telegramDeviceModules = {
  '@/components/eve-telegram-device': { default: () => null },
  '@/components/eve-telegram-pool': { default: () => null },
};
const screenWithTelegramModules = (options = {}) => screen({ ...options, modules: { ...telegramDeviceModules, ...options.modules } });

void test('Telegram link starts with the owner scope and keeps the returned t.me URL', async () => {
  const calls = [];
  const ui = screenWithTelegramModules({ fetch: async request => {
    calls.push(request);
    if (request.method === 'GET') return { body: { available: true, ownerScope: scope, state: 'none' } };
    assert.equal(request.headers[OWNER_SCOPE_HEADER], scope);
    assert.deepEqual(request.body, { action: 'begin' });
    return { body: { available: true, ownerScope: scope, state: 'waiting', version: 'v1', url: 'https://t.me/eve_bot?start=token' } };
  } });
  const page = ui.mount('components/eve-telegram-link.tsx');
  await page.flush();
  assert.equal(page.find('button', 'Telegramとの連携を始める').length, 1);
  await page.click('Telegramとの連携を始める');
  assert.equal(page.find('a', 'Telegramで開く')[0].props.href, 'https://t.me/eve_bot?start=token');
  assert.match(page.text(), /Webへ戻ると状態を更新します/u);
  assert.equal(page.find('button', '最初からやり直す').length, 1);
  assert.equal(page.find('button', '連携を中断').length, 1);
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST']);
});

void test('Telegram confirmation requires the six-digit code and shows the private consent warning', async () => {
  let posted;
  const ui = screenWithTelegramModules({ fetch: async request => {
    if (request.method === 'GET') return { body: { available: true, ownerScope: scope, state: 'confirm', version: 'v2', label: 'Telegram ID 末尾 1234' } };
    posted = request;
    return { body: { available: true, ownerScope: scope, state: 'linked', version: 'v3', label: 'Telegram ID 末尾 1234' } };
  } });
  const page = ui.mount('components/eve-telegram-link.tsx');
  await page.flush();
  assert.match(page.text(), /DM会話をEveのクラウドに送り、続き用に最長24時間記録。外部への送信・購入なし/u);
  assert.match(page.text(), /Webと同じ無料クラウド枠/u);
  assert.match(page.text(), /Telegram側だけに表示された6桁番号です。他人に教えないでください/u);
  assert.equal(page.find('button', '連携を中断').length, 1);
  assert.equal(page.find('button', '同意して連携する')[0].props.disabled, true);
  await page.type('12345');
  assert.equal(page.find('button', '同意して連携する')[0].props.disabled, true);
  await page.type('123456');
  assert.equal(page.find('button', '同意して連携する')[0].props.disabled, false);
  await page.click('同意して連携する');
  assert.deepEqual(posted.body, { action: 'confirm', version: 'v2', code: '123456' });
  assert.equal(posted.headers[OWNER_SCOPE_HEADER], scope);
  assert.match(page.text(), /Telegramと連携しています/u);
  assert.match(page.text(), /\/batch.*\/usage.*\/last/u);
});

void test('a linked Telegram account remains revocable when availability is false, while 401 hides the control', async () => {
  let posted;
  const ui = screenWithTelegramModules({ fetch: async request => {
    if (request.method === 'GET') return { body: { available: false, ownerScope: scope, state: 'linked', version: 'v4', label: 'Telegram ID 末尾 4321' } };
    posted = request;
    return { body: { available: false, ownerScope: scope, state: 'none' } };
  } });
  const page = ui.mount('components/eve-telegram-link.tsx');
  await page.flush();
  assert.equal(page.find('button', '連携を解除').length, 1);
  assert.doesNotMatch(page.text(), /\/batch|\/usage/u);
  await page.click('連携を解除');
  assert.deepEqual(posted.body, { action: 'revoke', version: 'v4' });
  assert.equal(page.find('section').length, 0);

  const hidden = screenWithTelegramModules({ fetch: async () => ({ status: 401, body: {} }) }).mount('components/eve-telegram-link.tsx');
  await hidden.flush();
  assert.equal(hidden.text(), '');
});

void test('a stale confirmation refreshes immediately and discards the old code', async () => {
  const methods = [];
  const ui = screenWithTelegramModules({ fetch: async request => {
    methods.push(request.method);
    if (request.method === 'POST') return { status: 409, body: {} };
    return { body: { available: true, ownerScope: scope, state: 'confirm', version: 'v' + methods.length } };
  } });
  const page = ui.mount('components/eve-telegram-link.tsx');
  await page.flush();
  await page.type('123456');
  await page.click('同意して連携する');
  await page.flush();
  assert.deepEqual(methods, ['GET', 'POST', 'GET']);
  assert.equal(page.find('button', '同意して連携する')[0].props.disabled, true);
  assert.match(page.text(), /最新の状態/);
});

void test('linked and available renders the shared pool and local device adapters with the same owner/version', async () => {
  let pool, device;
  const ui = screenWithTelegramModules({
    modules: {
      '@/components/eve-telegram-pool': { default: props => { pool = props; return null; } },
      '@/components/eve-telegram-device': { default: props => { device = props; return null; } },
    },
    fetch: async request => request.method === 'GET'
      ? { body: { available: true, ownerScope: scope, state: 'linked', version: 'linked-v' } }
      : { body: {} },
  });
  const page = ui.mount('components/eve-telegram-link.tsx', { inside: { state: 'on' }, pageBusy: false });
  await page.flush();
  assert.equal(pool.ownerScope, scope);
  assert.equal(pool.version, 'linked-v');
  assert.equal(device.ownerScope, scope);
  assert.equal(device.version, 'linked-v');
  assert.equal(device.inside.state, 'on');
});

void test('only the explicit settings fragment shows a sign-in link to an anonymous visitor', async () => {
  const ui = screenWithTelegramModules({ fetch: async () => ({ status: 401, body: {} }) });
  ui.location().hash = '#eve-telegram';
  const page = ui.mount('components/eve-telegram-link.tsx');
  await page.flush();
  const link = page.find('a', 'ChatGPTでログイン')[0];
  const url = new URL(link.props.href, 'https://avoado.si');
  assert.equal(url.pathname, '/signin-with-chatgpt');
  assert.equal(url.searchParams.get('return_to'), '/noah/engineering#eve-telegram');
  assert.equal(page.find('button').length, 0);
  ui.location().hash = '';
  ui.dispatch(new Event('hashchange'));
  await page.flush();
  assert.equal(page.text(), '');
});
