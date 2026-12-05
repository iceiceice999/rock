import { createNoahWorkShareApi } from '@/lib/noah-work-share-api';
import { noahWorkShareDependencies } from '@/lib/noah-work-share-server';

// 仕事・配給の入口（docs/services/noah-work-share.md）。設定の読み方は lib/noah-work-share-server.ts。
async function handle(request: Request) {
  return createNoahWorkShareApi(await noahWorkShareDependencies())(request);
}

export const GET = handle;
export const POST = handle;
