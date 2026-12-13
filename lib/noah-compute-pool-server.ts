import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { authenticateEsimCloudRequest, esimCloudAccessStore } from './esim-cloud-access';
import { createComputePoolApi } from './noah-compute-pool-api';
import { subscriptionBase } from './noah-compute-pool-base';
import { readPoolConfig } from './noah-compute-pool-config';
import { noahProfileStore } from './noah-profile-server';
import { readComputeBillingScope } from './noah-shared-compute-plan';

/**
 * みんなの計算の設定（NOAH_COMPUTE_POOL ほか。docs/services/noah-compute-pool.md）。閉の時は null。
 * 入口（/api/noah/shared-compute/pool）と、「仕事・配給」の送り口（lib/noah-work-share-server.ts）が同じ物を読む。
 */
export function noahComputePoolConfig() {
  return readPoolConfig(env as unknown as Record<string, unknown>);
}

/** みんなの計算の入口。「仕事・配給」も、この入口を同じ人のまま呼んで塊を送る（作り方を 2 つにしない）。 */
export function noahComputePoolHandler() {
  const settings = env as unknown as Record<string, unknown>;
  const config = readPoolConfig(settings);
  const db = database();
  return createComputePoolApi({
    db,
    config,
    monthlyBase: subscriptionBase(db, readComputeBillingScope(settings), config),
    authorize: noahProfileStore().authorizeRevision,
    authenticate: (request) => authenticateEsimCloudRequest(request, db, env),
    // 速い便は、eSIM の利用権がある人だけ（lib/noah-plan-server.ts と同じ読み方）。
    expressEntitled: async (user, now) =>
      (await esimCloudAccessStore(db, env).listActive(user, now)).length > 0,
    report: (error) =>
      console.error(
        JSON.stringify({
          event: 'compute-pool-error',
          message: error instanceof Error ? error.message : String(error),
        }),
      ),
  });
}
