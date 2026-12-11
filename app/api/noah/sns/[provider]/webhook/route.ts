import { noahSnsService } from '@/lib/noah-sns-server';
// SNS の知らせの口（task 231）。相手の会社の署名で確かめる（本人の Cookie を使わない）。lib/noah-sns-api.ts。
type Context = { params: Promise<{ provider: string }> };
export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: Context) => noahSnsService().webhook(request, (await context.params).provider);
export const POST = async (request: Request, context: Context) => noahSnsService().webhook(request, (await context.params).provider);
