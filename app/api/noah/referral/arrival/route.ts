import { noahReferralArrivalApi } from '@/lib/noah-referral-link-server';
export const POST = (request: Request) => noahReferralArrivalApi()(request);
