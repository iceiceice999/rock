import { env } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { eveNeedDeskFrom, type EveNeedBuilderConfig } from '@/lib/eve-need-builder';
import { createEveNeedRequestsApi } from '@/lib/eve-need-requests';

const api = () => createEveNeedRequestsApi({
  authenticate: requestUser,
  bucket: (env as unknown as { BUCKET?: R2Bucket }).BUCKET,
  // 設定 EVE_NEED_BUILDER が開いている時だけ、作る列へ入れて、本人の分の様子を返す。
  builder: eveNeedDeskFrom(env as unknown as EveNeedBuilderConfig, database),
});

export const GET = (request: Request) => api()(request);
export const POST = (request: Request) => api()(request);
