import { noahInboxService } from '@/lib/noah-inbox-server';

export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahInboxService().keys(request);
export const POST = (request: Request) => noahInboxService().keys(request);
