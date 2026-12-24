import { noahCabinApi } from '@/lib/noah-cabin-server';

// Cabin（作業票 285）。作り方は lib/noah-cabin-server.ts。NOAH_CABINS=on の時だけ開く（閉じている時は 404）。
export const GET = (request: Request) => noahCabinApi()(request);
export const POST = (request: Request) => noahCabinApi()(request);
