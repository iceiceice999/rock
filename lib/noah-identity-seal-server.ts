// 投函口の箱（作業票 292）の Sites 側のつなぎ。公開鍵はリポジトリのファイルから読む（環境変数にしない）。
// ここには、開ける鍵（登録を実行する Worker の秘密）を読む所も、封を開ける関数を呼ぶ所も無い。
import { env } from 'cloudflare:workers';
import sealKeys from '../data/noah-identity-seal-keys.json' with { type: 'json' };
import { requestUser } from './fund-store';
import { parseSealPublicKeys } from './noah-identity-seal';
import { createNoahIdentitySealStore } from './noah-identity-seal-store';
import { createNoahIdentitySealApi } from './noah-identity-seal-api';
import { createNoahIdentitySealKeeper } from './noah-identity-seal-keep';
import { noahTrustDecide, type NoahTrustDecision } from './noah-trust';
import { createNoahTrustStore } from './noah-trust-store';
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
/**
 * 身分証の番号を出す時の、本人の任せ方の段（R-noah-registration-agent-07）。「任せる」「知らせる」は待たずに入れ、「たずねる」は本人が選ぶ・入れる。読めない時は「たずねる」。
 * closed は、任せ方の設定（NOAH_TRUST）が閉じている間の答え。
 */
export const noahIdentityStage = (closed: NoahTrustDecision) => async (owner: string): Promise<NoahTrustDecision> => {
  const config = env as unknown as { NOAH_TRUST?: string; DB?: D1Database };
  if (config.NOAH_TRUST !== 'on' || !config.DB) return closed;
  try { return noahTrustDecide({ category: 'identity', level: (await createNoahTrustStore({ db: config.DB }).setting(owner, 'identity'))?.level ?? null }); } catch { return 'ask'; }
};
export const noahIdentitySealApi = () => createNoahIdentitySealApi({
  store: noahIdentitySealStore(), keys: noahSealPublicKeys(), enabled: noahIdentitySealEnabled(), authenticate: requestUser, stage: noahIdentityStage('ask'),
});
/**
 * 期限の知らせと掃除（毎分の合図から）。公開鍵のファイルが空の間は、預けた物が 1 つも無いので、D1 に触らない。
 * 設定を閉じた後も、預かった物の掃除は続ける（閉じている間は、知らせだけを止める）。
 */
export function noahIdentitySealKeeper() {
  const config = env as unknown as { BUCKET?: R2Bucket; DB?: D1Database };
  if (!noahSealPublicKeys().length || !config.BUCKET || !config.DB) return { tick: async () => ({ disabled: true as const }) };
  return createNoahIdentitySealKeeper({
    bucket: config.BUCKET, db: config.DB,
    notify: async (owner, source) => (noahIdentitySealEnabled() ? noahPushService().notifyWithRetry(owner, source, { attempts: 3, gapMs: 600_000, until: Date.now() + 20_000 }) : 'closed'),
  });
}
