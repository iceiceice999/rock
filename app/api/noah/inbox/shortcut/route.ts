import { noahInboxService } from '@/lib/noah-inbox-server';

export const dynamic = 'force-dynamic';
export const POST = (request: Request) => noahInboxService().shortcut(request);
