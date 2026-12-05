import { createNoahAllowancesApi } from '@/lib/noah-allowance';
import { noahAllowanceDependencies } from '@/lib/noah-allowance-server';
export const GET = (request: Request) => createNoahAllowancesApi(noahAllowanceDependencies())(request);
