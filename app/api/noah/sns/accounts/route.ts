import { noahSnsService } from '@/lib/noah-sns-server';
// つないだ SNS のアカウント（一覧・外す・全部を止める・また動かす・自分で試す）。task 231。
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahSnsService().accounts(request);
export const POST = (request: Request) => noahSnsService().accounts(request);
