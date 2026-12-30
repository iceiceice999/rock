import { noahReferralStopApi } from '@/lib/noah-referral-link-server';
export const GET = (request: Request) => noahReferralStopApi()(request);
export const POST = GET;
