import { createEveBuildRecordApi } from '@/lib/eve-build-record-api';
import { eveBuildRecordApiDependencies } from '@/lib/eve-build-record-server';

// Eve の精度（4 つの数）と「Eve の穴」の記録。運営だけ。EVE_BUILD_RECORD が閉なら 404（lib/eve-build-record-api.ts）。
const handle = (request: Request) => createEveBuildRecordApi(eveBuildRecordApiDependencies())(request);
export const GET = handle;
export const POST = handle;
