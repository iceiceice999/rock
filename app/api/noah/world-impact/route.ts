import { database, requestUser } from '@/lib/fund-store';
import { createWorldImpactApi } from '@/lib/noah-world-impact-store';

export const GET = (request: Request) => createWorldImpactApi({ db: database(), authenticate: requestUser })(request);
