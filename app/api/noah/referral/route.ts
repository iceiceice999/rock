import { noahReferralApi } from '@/lib/noah-referral-server';
export const GET = (request: Request) => noahReferralApi()(request);
export const POST = GET;
