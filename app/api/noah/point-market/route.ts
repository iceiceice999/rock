import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { esimCloudAccessStore, esimCloudRequestToken } from '@/lib/esim-cloud-access';
import { createNoahPointMarketApi } from '@/lib/noah-point-market-api';

function handle(request: Request) {
  const db = database();
  return createNoahPointMarketApi({
    db,
    authenticate: async () => {
      const token = esimCloudRequestToken(request);
      if (!token) return null;
      try {
        return await esimCloudAccessStore(db, env).authenticateContext(token, 'noah');
      } catch (error) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') return null;
        throw error;
      }
    },
  })(request);
}

export const GET = handle;
export const POST = handle;
