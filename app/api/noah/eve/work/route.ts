import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { noahProfileStore } from '@/lib/noah-profile-server';
import { eveWorkApi } from '@/lib/eve-work-api';

function handle(request: Request) {
  const config = env as unknown as Record<string, string | undefined>;
  return eveWorkApi(request, {
    db: database(),
    authenticate: requestUser,
    authorize: noahProfileStore().authorize,
    waitUntil,
    secret: config.EVE_WORK_PLAN_KEY || config.NOAH_CLOUD_KEY,
    closed: config.EVE_WORK_CLOSED === 'true',
    browserUrl: config.EVE_WORK_BROWSER_URL,
    browserKey: config.EVE_WORK_BROWSER_KEY,
    computeUrl: config.EVE_WORK_COMPUTE_URL,
    computeKey: config.EVE_WORK_COMPUTE_KEY,
  });
}
export const GET = handle;
export const POST = handle;
