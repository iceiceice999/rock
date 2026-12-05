import { database, requestUser } from '@/lib/fund-store';
import { createNoahPersonalAgentsApi } from '@/lib/noah-personal-agents';

function handle(request: Request) {
  return createNoahPersonalAgentsApi({ authenticate: requestUser, db: database() })(request);
}
export const GET = handle;
export const POST = handle;
