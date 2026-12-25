import { noahSnsService } from '@/lib/noah-sns-server';
// 予約投稿（一覧・下書き・予約する・取り消す）。R-eve-sns-extension-03。
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahSnsService().posts(request);
export const POST = (request: Request) => noahSnsService().posts(request);
