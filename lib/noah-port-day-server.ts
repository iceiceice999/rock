import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { createNoahPortDay } from './noah-port-day';
import { createNoahPortDayNotifier } from './noah-port-day-notify';
import { noahPushService } from './noah-push-server';

/**
 * 寄港日の知らせの組み立て。環境変数を読むのは、この file だけ。
 * アキラ決済が閉じている時・設定が壊れている時・寄港日の種が無い時は、D1 に触らず { disabled: true }。
 */
export function noahPortDayNotices() {
  const config = env as unknown as Record<string, string | undefined>;
  const flags = parseAkiraFlags(config);
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  const portDay = createNoahPortDay(config.NOAH_PORT_DAY_SEED);
  if (!flags.open || rules.invalid || !rules.portDayOnly || !portDay.ready) return { tick: async () => ({ disabled: true as const }) };
  return createNoahPortDayNotifier({
    db: database(), now: Date.now, realm: flags.realm, portDay,
    notify: (owner, source) => noahPushService().notifyOwner(owner, source),
  });
}
