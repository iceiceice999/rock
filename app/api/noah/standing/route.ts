import { noahStandingService } from '@/lib/noah-standing-server';
export const GET = (request: Request) => noahStandingService().handle(request);
export const POST = (request: Request) => noahStandingService().handle(request);
