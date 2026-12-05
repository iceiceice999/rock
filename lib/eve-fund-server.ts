import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahRevenueConfig } from './noah-revenue-operation';
import { noahReviewerAccess } from './noah-reviewer';

/**
 * Eve のファンドの運営の入口の依存（指示書 4.11）。環境変数を読むのは、この file だけ。
 * 審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES から読む（ほかの運営の画面と同じ）。
 * 入金の記録の受け口は NOAH_REVENUE_*（lib/noah-revenue-operation.ts）。無ければ「未接続」で、0 円の実績にしない。
 */
export function eveFundDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return {
    db: database(),
    now: Date.now,
    revenueConfig: noahRevenueConfig(config),
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}
