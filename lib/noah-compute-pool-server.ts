import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { authenticateEsimCloudRequest, esimCloudAccessStore } from './esim-cloud-access';
import { createComputePoolApi } from './noah-compute-pool-api';
import { subscriptionBase } from './noah-compute-pool-base';
import { resolveOperatorPool } from './noah-operator-pool';
import { ownerScopeFor } from './owner-intent';
import { noahProfileStore } from './noah-profile-server';
import { readComputeBillingScope } from './noah-shared-compute-plan';

/**
 * みんなの計算の設定（NOAH_COMPUTE_POOL ほか。docs/services/noah-compute-pool.md）。閉の時は null。
 * 入口（/api/noah/shared-compute/pool）と、「仕事・配給」の送り口（lib/noah-work-share-server.ts）が同じ物を読む。
 */
export async function noahComputePoolConfig() {
  return (await resolveOperatorPool(env as unknown as Record<string, unknown>))
    .config;
}

/** みんなの計算の入口。「仕事・配給」も、この入口を同じ人のまま呼んで塊を送る（作り方を 2 つにしない）。 */
export function noahComputePoolHandler() {
  const settings = env as unknown as Record<string, unknown>;
  return async (incoming: Request) => {
    const { config, operatorOnly } = await resolveOperatorPool(settings);
    const db = database();
    return createComputePoolApi({
      db,
      config,
      monthlyBase: subscriptionBase(
        db,
        readComputeBillingScope(settings),
        config,
      ),
      authorize: noahProfileStore().authorizeRevision,
      authenticate: async (request) => {
        if (!operatorOnly)
          return authenticateEsimCloudRequest(request, db, env);
        const user = await requestUser(request, { allowDeviceSession: false });
        if (
          !user ||
          user.startsWith('noah-browser:') ||
          !config?.owners?.includes(await ownerScopeFor(user))
        )
          throw Error('UNAUTHORIZED');
        return user;
      },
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
    })(incoming);
  };
}
