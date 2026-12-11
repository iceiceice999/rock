import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createNoahInboxStore } from './noah-inbox-store.ts';
import { noahInboxApi } from './noah-inbox-api.ts';

function db(): D1Database | null {
  try { return database(); } catch { return null; }
}

function config() {
  return env as unknown as { BUCKET?: R2Bucket; NOAH_INBOX_READ_IMAGE?: (bytes: Uint8Array, type: string) => Promise<string | null> };
}

/** 受け取り箱の HTTP 入口。表がまだ無い時も read は空、write は setup-required になる。 */
export function noahInboxService() {
  const settings = config();
  return noahInboxApi({ db: db(), bucket: settings.BUCKET, authenticate: requestUser, now: Date.now, waitUntil });
}

/** SNS の本体から呼ぶ本人確認済みの追加専用入口。HTTP の read/write は持たない。 */
export function noahInboxReceiver() {
  const store = createNoahInboxStore({ db: db(), now: Date.now });
  return { receive: (input: Parameters<typeof store.receive>[0]) => store.receive(input) };
}
