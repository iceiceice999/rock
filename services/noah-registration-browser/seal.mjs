// 投函口の箱（作業票 292）の封を、登録を実行する Worker の中だけで開ける。
// 開ける鍵は、この Worker の秘密 NOAH_SEAL_PRIVATE_JWKS だけ。Noah の画面のサーバーは、このファイルを読み込まない。
import { validSealed } from './protocol.mjs';
import { sealEnvelopeValid, sealFromBase64, unsealIdentity } from '../../lib/noah-identity-seal.ts';
import { verifySealSign } from '../../lib/noah-identity-sign.ts';

/** Worker の秘密 NOAH_SEAL_PRIVATE_JWKS（{ "<kid>": <JWK> }。3 世代まで）。形が違えば、空（封は 1 つも開かない）。 */
export function sealPrivateKeys(raw) {
  try {
    const value = JSON.parse(raw || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 3) return {};
    for (const [kid, jwk] of Object.entries(value)) if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(kid) || !jwk || jwk.kty !== 'RSA' || typeof jwk.d !== 'string') return {};
    return value;
  } catch { return {}; }
}

/**
 * 本人の署名が、今の依頼（この登録先・この版・この仕事・ページに入れるこの値）に対する物か。封筒の公開鍵で確かめる。
 * expected は { recipe, job, values }。recipe は Worker の設定、values は封でない欄に入れる値の全部。
 */
export const sealSigned = async (sealed, { recipe, job, values }, now = Date.now()) => validSealed(sealed) && sealEnvelopeValid(sealed.envelope)
  && verifySealSign(sealed.envelope.signKey, sealed.sign, { ownerScope: sealed.ownerScope, sealId: sealed.envelope.sealId, providerId: recipe.id, revision: recipe.revision, job, values }, recipe.domains, now);

/** 使った署名の記録（worker.mjs の SealSigns）を読み書きできない。封は開けていない。同じ署名で、後でもう 1 回試せる。 */
export class SealSignsDown extends Error {}
/** 署名を使い切る。初めての 1 回だけ true。同時に 2 つ来ても、true は 1 つ。確かめられない時は、開けずに SealSignsDown。 */
async function spendSign(env, sealed) {
  let status = 0;
  try {
    const signs = env.SEAL_SIGNS.get(env.SEAL_SIGNS.idFromName(`${sealed.envelope.sealId}:${sealed.sign.nonce}`));
    status = (await signs.fetch(new Request('https://signs.invalid', { method: 'POST', signal: AbortSignal.timeout(5000), body: JSON.stringify({ expiresAt: sealed.sign.expiresAt }) }))).status;
  } catch { /* 下で止める */ }
  if (status === 200) return true;
  if (status === 409 || status === 410) return false;
  throw new SealSignsDown();
}

/**
 * 封を開ける唯一の道。署名を確かめ、使い切ってから開ける。署名が無い・違う・期限切れ・使い終わり・開けられない・形が違う・知らない kid の時は null（使わない）。
 * 署名を使い切れたか分からない時は SealSignsDown。
 * 開けた中身は、この関数の呼び手の変数にだけ置く。Durable Object・ログ・返事には入れない。
 */
export async function openSealed(env, sealed, expected) {
  if (!await sealSigned(sealed, expected) || !await spendSign(env, sealed)) return null;
  try {
    const blobs = {}; for (const [name, text] of Object.entries(sealed.parts)) blobs[name] = sealFromBase64(text);
    return await unsealIdentity(sealPrivateKeys(env.NOAH_SEAL_PRIVATE_JWKS), sealed.envelope, blobs, sealed.ownerScope);
  } catch { return null; }
}
