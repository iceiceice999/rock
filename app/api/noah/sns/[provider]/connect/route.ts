import { noahSnsService } from '@/lib/noah-sns-server';
// SNS をつなぐ: 同意の画面へ送る（task 231）。
type Context = { params: Promise<{ provider: string }> };
export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: Context) => noahSnsService().connect(request, (await context.params).provider);
