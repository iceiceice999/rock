import { noahSnsService } from '@/lib/noah-sns-server';
// SNS の自動の返事のルール（一覧・下書きを作る）。task 231。
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahSnsService().rules(request);
export const POST = (request: Request) => noahSnsService().rules(request);
