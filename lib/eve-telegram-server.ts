import { env, waitUntil } from 'cloudflare:workers';
import { requestUser } from './request-auth';
import { noahSnsCipher } from './noah-sns-accounts';
import { noahProfileStore } from './noah-profile-server';
import { noahCloudRuntime } from './noah-cloud-api';
import { noahAgentDirectory } from './noah-agent-directory-server';
import { noahSettingAllows, readNoahSetting } from './noah-setting-scope';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { telegramLinks } from './eve-telegram-link';
import { createTelegramConsult } from './eve-telegram-consult';
import { telegramBot } from './eve-telegram-bot';
import { eveTelegram } from './eve-telegram';

type Config = NoahOperatorConfig & {
  DB?: D1Database; EVE_TELEGRAM?: string; EVE_TELEGRAM_BOT_TOKEN?: string;
  EVE_TELEGRAM_BOT_USERNAME?: string; EVE_TELEGRAM_WEBHOOK_SECRET?: string; EVE_TELEGRAM_KEY?: string;
  NOAH_CLOUD_MODE?: string; NOAH_CLOUD_URL?: string; NOAH_CLOUD_KEY?: string;
};
export function eveTelegramServer() {
  const config = env as unknown as Config;
  const setting = readNoahSetting(config.EVE_TELEGRAM);
  const token = config.EVE_TELEGRAM_BOT_TOKEN ?? '', secret = config.EVE_TELEGRAM_WEBHOOK_SECRET ?? '';
  const username = config.EVE_TELEGRAM_BOT_USERNAME ?? '';
  const db = config.DB, botId = token.split(':')[0];
  const cipher = noahSnsCipher(config.EVE_TELEGRAM_KEY, 'eve-telegram-v1');
  const configured = db && cipher && /^[1-9]\d{3,15}:[\w-]{30,100}$/.test(token)
    && /^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i.test(username) && /^[\w-]{32,256}$/.test(secret);
  const enabled = configured && setting && noahProfileStore().available &&
    config.NOAH_CLOUD_MODE === 'free' && /^https:\/\/noah-free-cloud-agents\.[a-z0-9-]+\.workers\.dev$/.test(config.NOAH_CLOUD_URL ?? '')
    && (config.NOAH_CLOUD_KEY?.length ?? 0) >= 32;
  const allows = async (owner: string) => !!enabled && noahSettingAllows(setting, owner, who => noahIsOperator(who, config));
  const shared = { db: db!, botId, username, secret, now: Date.now, allows };
  function link(request: Request) {
    if (!db || (!token && !setting && !config.EVE_TELEGRAM_KEY)) return Response.json({ available: false, state: 'none' },
      { status: request.method === 'GET' ? 200 : 404, headers: { 'Cache-Control': 'private, no-store' } });
    // The web account, never a runner, a device token or a temporary browser identity.
    return telegramLinks(shared).linkApi(request, req => requestUser(req, { allowDeviceSession: false, allowEsimCloudIdentity: false }));
  }
  const service = configured && cipher ? eveTelegram({
    ...shared, cipher, bot: telegramBot(token), later: waitUntil,
    consult: createTelegramConsult({
      directory: noahAgentDirectory, authorize: noahProfileStore().authorize,
      runtime: noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY, timeoutMs: 19_000 }),
    }),
  }) : null;
  return {
    link,
    webhook: (request: Request) => service?.webhook(request) ?? new Response(null, { status: 404 }),
    sweep: async () => {
      if (service) return service.sweep();
      if (db && config.EVE_TELEGRAM_KEY) await db.prepare('DELETE FROM eve_telegram_turns WHERE expires_ms<=?').bind(Date.now()).run();
    },
  };
}
