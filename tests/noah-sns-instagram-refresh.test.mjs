import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoahSnsApi } from '../lib/noah-sns-api.ts';
import { noahSnsTokenAad } from '../lib/noah-sns-accounts.ts';
import { createNoahSnsEngine } from '../lib/noah-sns-engine.ts';
import { instagramAdapter } from '../lib/noah-sns-instagram.ts';
import { NOW, OWNER, comment, snsFixture } from './fixtures/noah/sns.mjs';

const day = 86_400_000;
const config = { NOAH_IG_APP_ID: 'fixture-app', NOAH_IG_APP_SECRET: 'fixture-app-secret', NOAH_IG_VERIFY_TOKEN: 'fixture-verify' };
const firstExpiry = NOW + 6 * day;
const newAccess = 'fixture-renewed';
const reply = () => Response.json({ access_token: newAccess, expires_in: (60 * day) / 1000 });

function prepare(t, onRequest) {
  const f = snsFixture(t);
  const calls = [];
  const engine = createNoahSnsEngine({
    store: f.store, adapters: { instagram: instagramAdapter }, now: f.time, config, cipher: f.cipher,
    async fetch(input, options) {
      const url = new URL(input);
      calls.push({ origin: url.origin, path: url.pathname, grant: url.searchParams.get('grant_type'), redirect: options.redirect });
      return onRequest ? onRequest() : reply();
    },
  });
  return { f, calls, engine };
}

void test('Instagram scheduled tick renews active long-lived grants without a pending event or a rule', async t => {
  const { f, engine, calls } = prepare(t);
  for (const [accountId, tokenExpiresAt] of [['acct1', firstExpiry], ['unexpired-later', NOW + 8 * day], ['expired', NOW - 1], ['unknown', null], ['paused', firstExpiry], ['revoked', firstExpiry]]) {
    await f.connect({ accountId, tokenExpiresAt });
  }
  await f.store.updateAccount(OWNER, 'instagram', 'paused', { sending: 'off' });
  await f.store.disconnect(OWNER, 'instagram', 'revoked');
  const previous = await f.store.account(OWNER, 'instagram', 'acct1');
  await engine.tick();
  assert.deepEqual(calls, [{ origin: 'https://graph.instagram.com', path: '/refresh_access_token', grant: 'ig_refresh_token', redirect: 'error' }]);
  const current = await f.store.account(OWNER, 'instagram', 'acct1');
  assert.notEqual(current.tokenCipher, previous.tokenCipher);
  assert.equal(current.tokenExpiresAt, f.time() + 60 * day);
  assert.deepEqual(await f.cipher.open(OWNER, noahSnsTokenAad('instagram', 'acct1'), current.tokenCipher), { accessToken: newAccess });
  assert.ok(!current.tokenCipher.includes(newAccess));
  await engine.tick();
  assert.equal(calls.length, 1);
});

void test('failed or malformed Instagram renewal keeps the still-valid grant', async t => {
  for (const onRequest of [
    () => { throw Error('fixture offline'); },
    () => Response.json({ access_token: newAccess, expires_in: -5 }),
    () => Response.json({ access_token: newAccess, expires_in: 10 }, { status: 302 }),
  ]) {
    const { f, engine, calls } = prepare(t, onRequest);
    await f.connect({ tokenExpiresAt: firstExpiry });
    const before = await f.store.account(OWNER, 'instagram', 'acct1');
    await engine.tick();
    assert.deepEqual(await f.store.account(OWNER, 'instagram', 'acct1'), before);
    assert.equal(calls.length, 1);
  }
});

void test('an in-flight Instagram refresh cannot overwrite a newer grant or reconnect a revoked account', async t => {
  for (const replacement of ['reconnect', 'revoke']) {
    const { f, engine } = prepare(t, async () => {
      if (replacement === 'reconnect') await f.connect({ tokenExpiresAt: NOW + 40 * day });
      else await f.store.disconnect(OWNER, 'instagram', 'acct1');
      return reply();
    });
    await f.connect({ tokenExpiresAt: firstExpiry });
    await engine.tick();
    const current = await f.store.account(OWNER, 'instagram', 'acct1');
    assert.equal(current.status, replacement === 'reconnect' ? 'active' : 'revoked');
    assert.equal(current.tokenExpiresAt, replacement === 'reconnect' ? NOW + 40 * day : null);
  }
});

void test('an expired Instagram grant cannot send or call the renewal endpoint', async t => {
  const { f, engine, calls } = prepare(t);
  await f.connect({ tokenExpiresAt: NOW - 1 });
  await f.rule();
  await engine.receive('instagram', [comment()]);
  assert.equal(f.events()[0].error_code, 'token-unavailable');
  assert.deepEqual(calls, []);
});

void test('the SNS account list offers reconnection for an expired Instagram grant', async t => {
  const { f, engine } = prepare(t);
  await f.connect({ tokenExpiresAt: NOW - 1 });
  const api = createNoahSnsApi({ authenticate: async () => OWNER, store: f.store, engine,
    adapters: { instagram: instagramAdapter }, cipher: f.cipher, stateKey: null, config,
    fetch: async () => assert.fail('account rendering must not fetch a provider'), now: f.time });
  const response = await api.accounts(new Request('https://example.test/api/noah/sns/accounts'));
  const { accounts } = await response.json();
  assert.equal(accounts[0].status, 'error');
  assert.equal(accounts[0].errorCode, 'token-expired');
  assert.equal((await f.store.account(OWNER, 'instagram', 'acct1')).status, 'active');
});
