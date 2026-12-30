import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { esimCloudAccessStore, esimCloudRequestToken } from '@/lib/esim-cloud-access';
import { createNoahPointMarketApi } from '@/lib/noah-point-market-api';
import { noahForecastPrizeDependencies } from '@/lib/noah-forecast-prize-server';
import { noahMarketPhase } from '@/lib/noah-market-phase';
import { noahWorthPublicOpen } from '@/lib/noah-akira-server';

function handle(request: Request) {
  const db = database();
  return createNoahPointMarketApi({
    db,
    // 予測の賞（作業票 287）。NOAH_FORECAST_PRIZES=on の時だけ。
    prizes: noahForecastPrizeDependencies(db),
    // 売り買いの段階（作業票 297）。NOAH_MARKET_PHASE=2 の時だけ第 2 段階。ほかは第 1 段階で、買う注文を 409 で断る（手放すのは通す）。
    phase: noahMarketPhase((env as unknown as Record<string, string | undefined>).NOAH_MARKET_PHASE),
    // 月ごとの記録と試算（作業票 274 の 1.3）。NOAH_MARKET_RULES の worthPublic が真の時だけ。
    worth: noahWorthPublicOpen(),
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
