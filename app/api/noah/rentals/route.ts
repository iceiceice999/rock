import { noahRentalApi } from '@/lib/noah-rental-server';
export const GET = (request: Request) => noahRentalApi()(request);
export const POST = GET;
