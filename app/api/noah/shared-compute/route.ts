import { noahSharedComputeHandler } from '@/lib/noah-shared-compute-server';

// 設定の読み方は lib/noah-shared-compute-server.ts（「仕事・配給」の入口と共有する）。
async function handle(request: Request) {
  return (await noahSharedComputeHandler())(request);
}

export const GET = handle;
export const POST = handle;
