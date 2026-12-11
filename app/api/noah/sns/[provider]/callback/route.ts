import { noahSnsService } from '@/lib/noah-sns-server';
// SNS の同意の後（task 231）。トークンを暗号にして保存し、/noah/sns へ戻す。
type Context = { params: Promise<{ provider: string }> };
export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: Context) => noahSnsService().callback(request, (await context.params).provider);
