import { noahInboxService } from '@/lib/noah-inbox-server';

export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: { params: Promise<{ id: string }> }) => noahInboxService().image(request, (await context.params).id);
