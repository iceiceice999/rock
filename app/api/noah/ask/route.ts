import { createNoahAskApi } from '@/lib/noah-ask';
import { noahIntakeDependencies } from '@/lib/noah-intake-server';
import { noahReferralCounted } from '@/lib/noah-referral-link-server';
export const GET = (request: Request) => createNoahAskApi(noahIntakeDependencies()).collection(request);
export const POST = (request: Request) => noahReferralCounted(request, 'used', (r) => createNoahAskApi(noahIntakeDependencies()).collection(r));
