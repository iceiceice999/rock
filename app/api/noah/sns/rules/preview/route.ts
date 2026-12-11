import { noahSnsService } from '@/lib/noah-sns-server';
// ルールを試す（何も送らない・何も保存しない）。task 231。
export const dynamic = 'force-dynamic';
export const POST = (request: Request) => noahSnsService().preview(request);
