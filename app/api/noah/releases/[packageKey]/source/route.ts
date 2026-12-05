import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { createNoahReleaseApi } from '@/lib/noah-release';
import { recordReleaseDownload } from '@/lib/noah-public-activity';
export async function GET(request: Request, context: { params: Promise<{ packageKey: string }> }) {
  const { packageKey } = await context.params;
  const config = env as unknown as { BUCKET?: R2Bucket; SKY_PAYMENTS_MODE?: string; ROCKSTAR_SERVICE_OFFER_PROFILES?: string };
  const bucket = config.BUCKET;
  return createNoahReleaseApi({ db: database(), authenticate: requestUser, bucket,
    recordDownload: bucket && (digest => {
      waitUntil(recordReleaseDownload(bucket, digest).catch(() => console.warn('Noah download count write failed')));
    }),
    serviceOfferProfiles: config.ROCKSTAR_SERVICE_OFFER_PROFILES,
    mode: config.SKY_PAYMENTS_MODE === 'test' || config.SKY_PAYMENTS_MODE === 'live' ? config.SKY_PAYMENTS_MODE : undefined }).download(request, packageKey);
}
