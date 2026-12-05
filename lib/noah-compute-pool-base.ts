import type { PoolConfig } from './noah-compute-pool-config.ts';
import type { BillingScope } from './noah-shared-compute-plan.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;

// The month's base points come with a verified monthly contract of the shared compute
// service. One grant per paid period, usable until the end of the following period.
// A dedicated eSIM plan will be a second source once its monthly billing exists.
export function subscriptionBase(
  db: Database,
  scope: BillingScope | null,
  config: PoolConfig | null,
) {
  return async (owner: string, now: number) => {
    if (!scope || !config || config.monthlyPoints <= 0) return null;
    const row = await db
      .prepare(
        `SELECT attempt,period_start AS periodStart,period_end AS periodEnd FROM noah_compute_subscriptions
        WHERE mode=? AND stripe_account=? AND owner_scope=? AND closed=0 AND status IN ('active','ending')
          AND period_start<=? AND period_end>?`,
      )
      .bind(scope.mode, scope.accountId, owner, now, now)
      .first<{ attempt: string; periodStart: number; periodEnd: number }>();
    if (!row) return null;
    return {
      ref: `base:${row.attempt}:${row.periodStart}`,
      amount: config.monthlyPoints,
      expiresAt: row.periodEnd + (row.periodEnd - row.periodStart),
    };
  };
}
