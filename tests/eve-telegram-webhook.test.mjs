import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureEveWebhook } from '../scripts/eve-telegram-webhook.mjs';
const config = {
  EVE_TELEGRAM_BOT_TOKEN: '600001:' + 'a'.repeat(35),
  EVE_TELEGRAM_BOT_USERNAME: 'test_eve_bot',
  EVE_TELEGRAM_WEBHOOK_SECRET: 'b'.repeat(40),
};
const url = 'https://avoado.si/api/eve/telegram/webhook';
function api(initial = '') {
  const calls = [];
  let saved = { url: initial };
  async function request(address, options) {
    const method = address.split('/').at(-1);
    calls.push(method);
    assert.equal(options.redirect, 'error');
    if (address === url) {
      assert.equal(options.headers['X-Telegram-Bot-Api-Secret-Token'], config.EVE_TELEGRAM_WEBHOOK_SECRET);
      return new Response(null, { status: 204 });
    }
    if (method === 'setWebhook') {
      saved = JSON.parse(options.body);
      assert.equal(saved.url, url);
      assert.equal(saved.secret_token, config.EVE_TELEGRAM_WEBHOOK_SECRET);
      assert.equal(saved.drop_pending_updates, undefined);
      assert.deepEqual(saved.allowed_updates, ['message', 'callback_query']);
      assert.equal(saved.max_connections, 1);
    }
    return Response.json({ ok: true, result: method === 'getMe' ? { id: 600001, is_bot: true, username: 'test_eve_bot' } : saved });
  }
  return { request, calls };
}
void test('setup only writes after deliberate apply, checks bot identity, does not replace other webhooks', async () => {
  const preview = api();
  assert.equal((await configureEveWebhook(config, false, preview.request)).connected, false);
  assert.deepEqual(preview.calls, ['getMe', 'getWebhookInfo']);
  const other = api('https://example.test/another');
  await assert.rejects(configureEveWebhook(config, true, other.request), /different webhook/);
  await assert.rejects(configureEveWebhook({ ...config, EVE_TELEGRAM_BOT_USERNAME: 'wrong_bot' }, true, other.request), /wrong bot/);
  assert.equal(other.calls.includes('setWebhook'), false);
  const dedicated = api();
  assert.equal((await configureEveWebhook(config, true, dedicated.request)).connected, true);
  assert.deepEqual(dedicated.calls, ['getMe', 'getWebhookInfo', 'webhook', 'setWebhook', 'getWebhookInfo']);
});
