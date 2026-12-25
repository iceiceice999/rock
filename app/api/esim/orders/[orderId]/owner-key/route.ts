import { env } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { EsimOwnerKeyError, esimOwnerKeyEnabled, saveEsimOwnerKey } from '@/lib/esim-owner-key';
import { GET as orderStatus } from '../status/route';

const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' },
});

/** 本人の端末で包んだ鍵を置く。注文の持ち主で、利用権が有効な人だけ（R-esim-design-06）。 */
export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    if (!esimOwnerKeyEnabled(env as unknown as { ESIM_OWNER_KEY_ENABLED?: string })) return json({ error: 'not_found' }, 404);
    // 鍵を置くのは本人のサインインだけ。eSIM のクラウドの鍵・端末の鍵では受けない。
    const owner = await requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false });
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 2048) return json({ error: 'request_too_large' }, 413);
    // 利用権の判定は、注文の状態の API と同じ物を使う（ここに写さない）。ownerKey は、有効な時だけ付いている。
    const headers = new Headers(request.headers);
    for (const name of ['content-length', 'content-type', 'transfer-encoding']) headers.delete(name);
    const status = await orderStatus(new Request(request.url, { headers }), context);
    if (status.status === 404) return json({ error: 'order_not_found' }, 404);
    if (!status.ok) return json({ error: 'owner_key_unavailable' }, 503);
    const eligible = Boolean(((await status.json()) as { ownerKey?: unknown }).ownerKey);
    return json({ ownerKey: await saveEsimOwnerKey(database(), owner, JSON.parse(text), eligible) });
  } catch (error) {
    if (error instanceof EsimOwnerKeyError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: 'owner_key_invalid' }, 400);
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'unauthorized' }, 401);
    if (error instanceof Error && error.message === 'ORIGIN') return json({ error: 'origin_rejected' }, 403);
    return json({ error: 'owner_key_unavailable' }, 503);
  }
}
