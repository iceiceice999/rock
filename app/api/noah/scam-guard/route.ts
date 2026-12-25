import { database, requestUser } from '@/lib/fund-store';
import { noahPushService } from '@/lib/noah-push-server';
import { createScamGuardApi } from '@/lib/noah-scam-guard-api';

async function handle(request: Request) {
  return createScamGuardApi({
    db: database(), authenticate: requestUser,
    notify: async (guardian, source) => { await noahPushService().notifyOwner(guardian, source); },
  })(request);
}
export const GET = handle;
export const POST = handle;
