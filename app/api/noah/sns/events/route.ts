import { noahSnsService } from '@/lib/noah-sns-server';
// SNS の自動の返事の記録（本人の物だけ。他の人の本文は持たない）。task 231。
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahSnsService().events(request);
