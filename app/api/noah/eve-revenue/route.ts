import { revenueRequest } from '@/lib/eve-revenue-server';
import { operatorDeskRequest } from '@/lib/noah-operator-desk-server';
// ?view=… は、運転の画面の棚と様子（運営者だけ。それ以外の人には、どの view も 404）。
const handle = (request: Request) => (new URL(request.url).searchParams.has('view') ? operatorDeskRequest(request) : revenueRequest(request));
export const GET = handle;
export const POST = handle;
