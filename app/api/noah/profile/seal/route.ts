import { noahIdentitySealApi } from '@/lib/noah-identity-seal-server';
export const GET = (request: Request) => noahIdentitySealApi()(request);
export const POST = (request: Request) => noahIdentitySealApi()(request);
