import { database, requestUser } from '@/lib/fund-store';
import { createEveTrialRetryApi } from '@/lib/eve-trial-retry';
import { eveOneTapConfig } from '@/lib/eve-one-tap-server';

/**
 * 試す途中で画面を閉じた Agent を、後からもう一度試す口（W-eve-search-to-build-12）。
 * 設定 EVE_MAKE_ONE_TAP が閉じている時は、本人も DB も読まずに 404 を返す（DB の口も開かない）。
 */
export function POST(request: Request) {
  const open = eveOneTapConfig().open;
  return createEveTrialRetryApi({ authenticate: requestUser, open, db: open ? database() : { prepare() { throw Error('closed'); } } })(request);
}
