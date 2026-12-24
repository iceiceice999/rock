import { resolveOperatorPool } from '@/lib/noah-operator-pool';
import { env } from 'cloudflare:workers';
import { readPoolConfig } from '@/lib/noah-compute-pool-config';
import { createComputePoolOpsApi } from '@/lib/noah-compute-pool-ops';
import { noahReviewerAccess } from '@/lib/noah-reviewer';
import { requestUser } from '@/lib/request-auth';

export async function GET(request: Request) {
  const settings = env as unknown as Record<string, unknown> & {
    DB?: D1Database;
    NOAH_REVIEWER_USER_IDS?: string;
    NOAH_REVIEWER_OWNER_SCOPES?: string;
  };
  const {config} = await resolveOperatorPool(settings);
  return createComputePoolOpsApi({
    db: settings.DB,
    config,
    closedConfig: config ?? readPoolConfig({ ...settings, NOAH_COMPUTE_POOL: 'drain' }),
    access: noahReviewerAccess(
      (candidate) => requestUser(candidate, { allowDeviceSession: false }),
      settings.NOAH_REVIEWER_USER_IDS,
      settings.NOAH_REVIEWER_OWNER_SCOPES,
    ),
  })(request);
}
