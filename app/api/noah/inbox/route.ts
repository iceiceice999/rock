import { noahInboxService } from '@/lib/noah-inbox-server';

export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahInboxService().handle(request);
export const POST = (request: Request) => noahInboxService().handle(request);
