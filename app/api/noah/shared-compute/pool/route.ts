import { env } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { createComputePoolApi } from '@/lib/noah-compute-pool-api';
import { subscriptionBase } from '@/lib/noah-compute-pool-base';
import { readPoolConfig } from '@/lib/noah-compute-pool-config';
import { noahProfileStore } from '@/lib/noah-profile-server';
import { readComputeBillingScope } from '@/lib/noah-shared-compute-plan';

function handle(request: Request) {
  const settings = env as unknown as Record<string, unknown>;
  const config = readPoolConfig(settings);
  const db = database();
  return createComputePoolApi({
    db,
    config,
    monthlyBase: subscriptionBase(db, readComputeBillingScope(settings), config),
    authorize: noahProfileStore().authorizeRevision,
    authenticate: (req) =>
      requestUser(req, {
        allowEsimCloudIdentity: false,
        allowDeviceSession: false,
      }),
    report: (error) =>
      console.error(
        JSON.stringify({
          event: 'compute-pool-error',
          message: error instanceof Error ? error.message : String(error),
        }),
      ),
  })(request);
}

export const GET = handle;
export const POST = handle;
