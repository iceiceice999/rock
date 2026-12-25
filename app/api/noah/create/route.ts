import { noahCreateApi } from '@/lib/noah-create-server';
// ホームの「仕事を作る」（W-noah-job-create-4）。今の様子と、始める。lib/noah-create-api.ts。
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => noahCreateApi()(request);
export const POST = (request: Request) => noahCreateApi()(request);
