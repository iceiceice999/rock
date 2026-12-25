// 投函口の箱（作業票 292）の Sites 側のつなぎ。公開鍵はリポジトリのファイルから読む（環境変数にしない）。
// ここには、開ける鍵（登録を実行する Worker の秘密）を読む所も、封を開ける関数を呼ぶ所も無い。
import { env } from 'cloudflare:workers';
import sealKeys from '../data/noah-identity-seal-keys.json' with { type: 'json' };
import { requestUser } from './fund-store';
import { parseSealPublicKeys } from './noah-identity-seal';
import { createNoahIdentitySealStore } from './noah-identity-seal-store';
import { createNoahIdentitySealApi } from './noah-identity-seal-api';
import { noahIdentitySealSweepFrom } from './noah-identity-seal-sweep';
import { noahPushService } from './noah-push-server';

export const noahSealPublicKeys = () => parseSealPublicKeys(sealKeys);
/** 設定 NOAH_IDENTITY_SEAL が on の時だけ開く。公開鍵のファイルが空の間は、on でも閉じる。 */
export function noahIdentitySealEnabled() {
  return (env as unknown as { NOAH_IDENTITY_SEAL?: string }).NOAH_IDENTITY_SEAL === 'on';
}
export function noahIdentitySealStore() {
  const config = env as unknown as { BUCKET?: R2Bucket; DB?: D1Database };
  return createNoahIdentitySealStore({ bucket: config.BUCKET, db: config.DB, keys: noahSealPublicKeys() });
}
export const noahIdentitySealApi = () => createNoahIdentitySealApi({
  store: noahIdentitySealStore(), keys: noahSealPublicKeys(), enabled: noahIdentitySealEnabled(), authenticate: requestUser,
});
/** 期限の知らせと自動の掃除（W-noah-registration-agent-1 の (e)）。毎分の合図から呼ぶ。設定が閉じている時は、D1 にも R2 にも触らない。 */
export const noahIdentitySealSweep = () => noahIdentitySealSweepFrom(noahIdentitySealEnabled(), () => ({
  db: (env as unknown as { DB: D1Database }).DB, store: noahIdentitySealStore(), now: Date.now,
  notify: (owner, source, retry) => noahPushService().notifyWithRetry(owner, source, retry),
}));
