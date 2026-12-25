import { env } from 'cloudflare:workers';
import { createEsimCancellationApi, esimCancellationEnabled, esimCancellationStore, esimCloudUsableUntil } from '@/lib/esim-cancellation';
import { resolveEsimCloudGrant, type EsimCloudConfig } from '@/lib/esim-cloud-grant';
import { database, requestUser } from '@/lib/fund-store';

function api() {
  const config = env as unknown as EsimCloudConfig & { ESIM_CANCELLATION_ENABLED?: string; ESIMGO_PLAN_CATALOG_JSON?: string };
  return createEsimCancellationApi({
    enabled: esimCancellationEnabled(config),
    // 解約は本人のサインインだけで受ける。eSIM のクラウドの鍵・端末の鍵では受けない。
    authenticate: (request) => requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false }),
    store: () => {
      const db = database();
      return esimCancellationStore(db, config.ESIMGO_PLAN_CATALOG_JSON,
        (owner, orderId) => esimCloudUsableUntil(db, config.ESIM_CLOUD_ACCESS_POLICIES_JSON, owner, orderId,
          async () => (await resolveEsimCloudGrant(db, config, owner, orderId))?.expiresAt ?? null));
    },
  });
}

export const GET = (request: Request) => api().GET(request);
export const POST = (request: Request) => api().POST(request);
