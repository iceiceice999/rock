import { noahComputePoolHandler } from '@/lib/noah-compute-pool-server';

// 作り方は lib/noah-compute-pool-server.ts（「仕事・配給」の送り口と共有する）。
function handle(request: Request) {
  return noahComputePoolHandler()(request);
}

export const GET = handle;
export const POST = handle;
