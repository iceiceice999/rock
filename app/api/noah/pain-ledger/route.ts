import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/fund-store';
import { createNoahPainLedgerApi } from '@/lib/noah-pain-ledger';
// 負の台帳（task 153 の 6）。保存先は R2 の 1 つの物で、D1 の表は足さない。lib/noah-pain-ledger.ts。
const handler = (request: Request) => createNoahPainLedgerApi({ authenticate: requestUser, bucket: (env as unknown as { BUCKET?: R2Bucket }).BUCKET })(request);
export const GET = handler;
export const POST = handler;
