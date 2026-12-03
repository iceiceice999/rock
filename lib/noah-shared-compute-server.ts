import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createSharedComputeApi } from './noah-shared-compute-api';
import { noahProfileStore } from './noah-profile-server';
import { readComputeBillingScope } from './noah-shared-compute-plan';
import { readComputePilot } from './noah-compute-pilot';

/**
 * 参加型の計算の設定（試行・月額・実機の受入）。環境変数を読むのは、この file だけ。
 * /api/noah/shared-compute と、それを同じ人で呼ぶ「仕事・配給」の入口（/api/noah/work-share）が同じ設定を使う。
 */
export async function noahSharedComputeSettings() {
  const config = env as unknown as Record<string, unknown>;
  const scope = readComputeBillingScope(config);
  return {
    pilot: await readComputePilot(config),
    reviewEnabled: config.NOAH_COMPUTE_REVIEW_BOOK === 'true',
    paidEve:
      scope?.mode === 'test' ||
      (scope?.mode === 'live' &&
        config.NOAH_COMPUTE_LIVE_EVE_ACCEPTANCE === 'approved'),
    scope:
      scope?.mode === 'live' &&
      config.NOAH_COMPUTE_LIVE_DEVICE_ACCEPTANCE !== 'approved'
        ? null
        : scope,
  };
}

export async function noahSharedComputeHandler() {
  return createSharedComputeApi({
    db: database(),
    ...(await noahSharedComputeSettings()),
    authorize: noahProfileStore().authorizeRevision,
    authenticate: (req) =>
      requestUser(req, {
        allowEsimCloudIdentity: false,
        allowDeviceSession: false,
      }),
  });
}
