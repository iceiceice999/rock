import { noahSnsService } from '@/lib/noah-sns-server';
// ルール 1 つ（読む・直す・動かす・止める・続ける・消す）。task 231。
type Context = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: Context) => noahSnsService().rule(request, (await context.params).id);
export const PUT = async (request: Request, context: Context) => noahSnsService().rule(request, (await context.params).id);
export const POST = async (request: Request, context: Context) => noahSnsService().rule(request, (await context.params).id);
