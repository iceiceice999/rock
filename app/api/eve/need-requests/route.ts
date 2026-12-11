import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/fund-store';
import { createEveNeedRequestsApi } from '@/lib/eve-need-requests';

const api = () => createEveNeedRequestsApi({
  authenticate: requestUser,
  bucket: (env as unknown as { BUCKET?: R2Bucket }).BUCKET,
});

export const GET = (request: Request) => api()(request);
export const POST = (request: Request) => api()(request);
