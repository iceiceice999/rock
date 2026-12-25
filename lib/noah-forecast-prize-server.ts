import { env } from 'cloudflare:workers';
import { requestUser } from './request-auth';
import { readPoolConfig } from './noah-compute-pool-config';
import { createPointsLedger } from './noah-compute-points';
import { noahReviewerAccess } from './noah-reviewer';
import { ownerScopeFor } from './owner-intent';
import type { NoahForecastPrizeDeps } from './noah-forecast-prize-api';

/**
 * 予測の賞の入口の依存（作業票 287）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_FORECAST_PRIZES=on の時だけ（既定は閉）。閉じている時は、DB の口も取らない。
 * 運営は、今ある審査者（NOAH_REVIEWER_USER_IDS・NOAH_REVIEWER_OWNER_SCOPES）。
 * ニューロンは、計算枠の台帳（NOAH_COMPUTE_POOL が on か drain の時だけ。閉じている時は、ニューロンのある賞を渡さずに残す）。
 */
export function noahForecastPrizeDependencies(db: D1Database): NoahForecastPrizeDeps | undefined {
  const config = env as unknown as Record<string, string | undefined>;
  if (config.NOAH_FORECAST_PRIZES !== 'on') return undefined;
  const pool = readPoolConfig(config);
  return {
    open: true,
    portDaySeed: config.NOAH_PORT_DAY_SEED,
    ledger: pool ? createPointsLedger(db, pool) : null,
    isOperator: async (request) => {
      const access = noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
      try { return access.reviewers.includes(await access.authenticate(request)); } catch { return false; }
    },
    // 予測市場に参加できるのは、eSIM の鍵を持つ人だけ（app/api/noah/point-market/route.ts の authenticateContext）。
    // その持ち主から印を作って、賞の行の印と合わせる。印から持ち主へは戻せないため。
    resolveOwners: async (scopes) => {
      const wanted = new Set(scopes);
      const found = new Map<string, string>();
      if (!wanted.size) return found;
      const rows = (await db.prepare('SELECT DISTINCT owner_user_id AS owner FROM esim_cloud_access_keys').all<{ owner: string }>()).results;
      for (const { owner } of rows) {
        const scope = await ownerScopeFor(owner);
        if (wanted.has(scope)) found.set(scope, owner);
        if (found.size === wanted.size) break;
      }
      return found;
    },
  };
}
