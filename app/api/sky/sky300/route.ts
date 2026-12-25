import { requestUser } from '@/lib/fund-store';
import { json } from '@/lib/operations-api';
import { LedgerQueryError, searchSky300 } from '@/lib/sky300-ledger';
/** Sky300 の調査台帳を読むだけの口。操作の実行と外への通信はしない。 */
export async function GET(request: Request) {
  try {
    await requestUser(request);
    return json(searchSky300(new URL(request.url).searchParams));
  } catch (error) {
    if (error instanceof LedgerQueryError) return json({ error: error.message }, 400);
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインして台帳を検索してください。' }, 401);
    return json({ error: '台帳を読み込めませんでした。' }, 503);
  }
}
