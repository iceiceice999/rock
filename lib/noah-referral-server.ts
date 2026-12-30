import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { readPoolConfig } from './noah-compute-pool-config';
import { createPointsLedger } from './noah-compute-points';
import { createNoahReferralLink } from './noah-referral-link';
import { createNoahReferralApi, createNoahReferralStore } from './noah-referral';

/**
 * 友だちの紹介の依存（W-noah-launch-6）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_REFERRAL=on で、計算枠の台帳（NOAH_COMPUTE_POOL）が開いている時だけ。既定は閉。開けるのは本人。
 * eSIM の 1 回線で 1 人と見分ける仕組みと、月の請求が本番で動くまで、開けない（codex/tasks/373-noah-referral-reward.md）。
 */
export function noahReferralPool(config: Record<string, string | undefined>) {
  if (config.NOAH_REFERRAL !== 'on') return null;
  return readPoolConfig(config);
}
/** 紹介リンク（作業票 402）。NOAH_REFERRAL_LINK=on で、紹介そのものも開いている時だけ。既定は閉。開けるのは本人。 */
export const noahReferralLinkOpen = (config: Record<string, string | undefined>) => config.NOAH_REFERRAL_LINK === 'on' && noahReferralPool(config) !== null;
export const noahReferralLinkStore = () =>
  noahReferralLinkOpen(env as unknown as Record<string, string | undefined>) ? createNoahReferralLink(database()) : null;
function store() {
  const pool = noahReferralPool(env as unknown as Record<string, string | undefined>);
  return pool ? createNoahReferralStore(database(), createPointsLedger(database(), pool)) : null;
}
export const noahReferralApi = () => createNoahReferralApi({ store: store(), authenticate: requestUser, link: noahReferralLinkStore() });
export const noahReferralService = () => ({
  async tick() {
    const open = store();
    return open ? { granted: await open.settle(Date.now()) } : { disabled: true as const };
  },
});
