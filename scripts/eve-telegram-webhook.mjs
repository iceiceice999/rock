// Dedicated Eve bot only. No polling, message delivery, webhook deletion or pending-update discard.
import { pathToFileURL } from 'node:url';

const webhook = 'https://avoado.si/api/eve/telegram/webhook';
const allowed = ['message', 'callback_query'];
export async function configureEveWebhook(config, apply = false, fetcher = fetch) {
  const token = config.EVE_TELEGRAM_BOT_TOKEN ?? '';
  const name = config.EVE_TELEGRAM_BOT_USERNAME ?? '';
  const secret = config.EVE_TELEGRAM_WEBHOOK_SECRET ?? '';
  if (!/^[1-9]\d{3,15}:[\w-]{30,100}$/.test(token) || !/^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i.test(name)
    || !/^[\w-]{32,256}$/.test(secret)) throw Error('invalid configuration');
  async function call(method, body = {}) {
    try {
      const response = await fetcher('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const answer = await response.json();
      if (!response.ok || answer?.ok !== true || !answer.result) throw Error();
      return answer.result;
    } catch { throw Error('Telegram API failed: ' + method); }
  }
  const me = await call('getMe');
  if (me.is_bot !== true || String(me.id) !== token.split(':')[0] || me.username !== name) throw Error('wrong bot');
  const before = await call('getWebhookInfo');
  if (typeof before.url !== 'string' || (before.url && before.url !== webhook)) throw Error('different webhook already configured');
  if (apply) {
    const res = await fetcher(webhook, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret }, body: '{}' });
    if (res.status !== 204) throw Error('webhook not ready');
    await call('setWebhook', { url: webhook, secret_token: secret, allowed_updates: allowed, max_connections: 1 });
  }
  const info = apply ? await call('getWebhookInfo') : before;
  const connected = info.url === webhook && info.max_connections === 1 && Array.isArray(info.allowed_updates)
    && info.allowed_updates.length === allowed.length && allowed.every(k => info.allowed_updates.includes(k));
  if (apply && !connected) throw Error('webhook could not be verified');
  return { username: name, connected, pending: info.pending_update_count };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv[2];
  if (!['--check', '--apply-dedicated-bot'].includes(flag)) {
    console.error('Use --check or --apply-dedicated-bot');
    process.exitCode = 2;
  } else {
    try { console.log(JSON.stringify(await configureEveWebhook(process.env, flag === '--apply-dedicated-bot'))); }
    catch { console.error('Eveの専用Bot、接続先、Webhookの設定を確認してください。通知用Botと共用できません。'); process.exitCode = 1; }
  }
}
