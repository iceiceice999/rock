import { noahTrustService } from '@/lib/noah-trust-server';
export const GET = (request: Request) => noahTrustService().handle(request);
export const POST = (request: Request) => noahTrustService().handle(request);
