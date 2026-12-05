import { noahIdentityFill } from '@/lib/noah-identity-fill-server';

export const GET = (request: Request) => noahIdentityFill().handle(request);
export const POST = GET;
