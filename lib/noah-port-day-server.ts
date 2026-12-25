import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { database } from './fund-store';
import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin';
import { noahPortDayNewsFor, noahPortDayNoticesFrom } from './noah-port-day-notify';
import { noahPushService } from './noah-push-server';
import { requestUser } from './request-auth';

const config = () => env as unknown as Record<string, string | undefined>;

/** 寄港日の知らせの組み立て。環境変数を読むのは、この file だけ。 */
export function noahPortDayNotices() {
  return noahPortDayNoticesFrom(config(), {
    db: database, now: Date.now, notify: (owner, source, retry) => noahPushService().notifyWithRetry(owner, source, retry),
  });
}

/** 画面（サーバー側）で、寄港日の 1 行を置くかを決める。path は、その画面の道筋。 */
export function noahPortDayNewsOpen(path: string): Promise<boolean> {
  return noahPortDayNewsFor(config(), async () => requestUser(new Request(new URL(path, NOAH_PUBLIC_ORIGIN), { headers: await headers() })));
}
