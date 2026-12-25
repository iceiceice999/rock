import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { computePoolAccess } from './noah-compute-pool-access';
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
    // 参加・依頼・速い便は、eSIM の利用権がある人（試しの人も同じ）だけ。
    const access = computePoolAccess({
      db,
      config: env,
      trialOpen: settings.NOAH_FIRST_EARNING === 'true',
      signedIn: (request) => requestUser(request, { allowDeviceSession: false }),
    });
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
          return access.authenticate(request);
        const user = await requestUser(request, { allowDeviceSession: false });
        if (
          !user ||
          user.startsWith('noah-browser:') ||
          !config?.owners?.includes(await ownerScopeFor(user))
        )
          throw Error('UNAUTHORIZED');
        return user;
      },
      expressEntitled: access.entitled,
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
