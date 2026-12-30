import { createNoahConnectApi } from '@/lib/noah-connect';
import { noahIntakeDependencies } from '@/lib/noah-intake-server';
import { noahReferralCounted } from '@/lib/noah-referral-link-server';
export const GET = (request: Request) => createNoahConnectApi(noahIntakeDependencies()).collection(request);
export const POST = (request: Request) => noahReferralCounted(request, 'connected', (r) => createNoahConnectApi(noahIntakeDependencies()).collection(r));
