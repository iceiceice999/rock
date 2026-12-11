import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { parseNoahLeagueFlags } from './noah-forecast-league-api';
import { noahReviewerAccess } from './noah-reviewer';
import { noahAgentFactsFromDb } from './noah-title-market-facts';

/**
 * 予測リーグの入口の依存（task 224 の段 2）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_FORECAST_LEAGUE=on の時だけ。使えるのは、審査者と NOAH_FORECAST_ALLOW の人だけ。
 * 名義の数は、アキラ決済の帳簿（NOAH_AKIRA_RULES と realm）から読む。お金は動かさない。
 */
export function noahForecastLeagueDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return {
    db: database(),
    now: Date.now,
    flags: parseNoahLeagueFlags(config),
    rules: parseAkiraRules(config.NOAH_AKIRA_RULES),
    realm: parseAkiraFlags(config).realm,
    agentFacts: noahAgentFactsFromDb(database()),
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}
