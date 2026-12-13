// 投函口の箱（作業票 292）の Sites 側のつなぎ。公開鍵はリポジトリのファイルから読む（環境変数にしない）。
// ここには、開ける鍵（NOAH_SEAL_PRIVATE_JWKS）を読む所も、unsealIdentity を呼ぶ所も無い。
import { env } from 'cloudflare:workers';
import sealKeys from '../data/noah-identity-seal-keys.json' with { type: 'json' };
import { requestUser } from './fund-store';
import { parseSealPublicKeys } from './noah-identity-seal';
import { createNoahIdentitySealStore } from './noah-identity-seal-store';
import { createNoahIdentitySealApi } from './noah-identity-seal-api';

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
