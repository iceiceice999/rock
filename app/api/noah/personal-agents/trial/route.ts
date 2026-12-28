import { database, requestUser } from '@/lib/fund-store';
import { createEveTrialRetryApi } from '@/lib/eve-trial-retry';
import { eveNeedTypeTrialOpen, eveOneTapConfigFor } from '@/lib/eve-one-tap-server';

/**
 * 試す途中で画面を閉じた Agent を、後からもう一度試す口（W-eve-search-to-build-12）。
 * 設定が両方閉じている時は、本人も DB も読まずに 404 を返す。
 */
export async function POST(request: Request) {
  const open = (await eveOneTapConfigFor(() => request)).open, typeTrialOpen = eveNeedTypeTrialOpen();
  return createEveTrialRetryApi({ authenticate: requestUser, open, typeTrialOpen, db: open || typeTrialOpen ? database() : { prepare() { throw Error('closed'); } } })(request);
}
