import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { noahReviewerAccess } from './noah-reviewer';

/**
 * アキラ決済の入口の依存（task 211）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_AKIRA=on の時だけ。live は、さらに SKY_PAYMENTS_MODE=live と NOAH_AKIRA_LIVE=approved の時だけ（R27）。
 */
export function noahAkiraDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return {
    db: database(),
    now: Date.now,
    rules: parseAkiraRules(config.NOAH_AKIRA_RULES),
    flags: parseAkiraFlags(config),
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}
