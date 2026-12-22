import { noahHandsService } from '@/lib/noah-hands-server';
export const GET = (request: Request) => noahHandsService()(request);
export const POST = (request: Request) => noahHandsService()(request);
