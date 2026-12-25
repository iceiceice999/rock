import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { readPoolConfig } from './noah-compute-pool-config';
import { createPointsLedger } from './noah-compute-points';
import { createNoahReferralApi, createNoahReferralStore } from './noah-referral';

/**
 * 友だちの紹介の依存（W-noah-launch-6）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_REFERRAL=on で、計算枠の台帳（NOAH_COMPUTE_POOL）が開いている時だけ。既定は閉。開けるのは本人。
 * eSIM の 1 回線で 1 人と見分ける仕組みと、月の請求が本番で動くまで、開けない（codex/tasks/366-noah-referral-reward.md）。
 */
export function noahReferralPool(config: Record<string, string | undefined>) {
  if (config.NOAH_REFERRAL !== 'on') return null;
  return readPoolConfig(config);
}
function store() {
  const pool = noahReferralPool(env as unknown as Record<string, string | undefined>);
  return pool ? createNoahReferralStore(database(), createPointsLedger(database(), pool)) : null;
}
export const noahReferralApi = () => createNoahReferralApi({ store: store(), authenticate: requestUser });
export const noahReferralService = () => ({
  async tick() {
    const open = store();
    return open ? { granted: await open.settle(Date.now()) } : { disabled: true as const };
  },
});
