// 投函口の箱（作業票 292）の封を、登録を実行する Worker の中だけで開ける。
// 開ける鍵は、この Worker の秘密 NOAH_SEAL_PRIVATE_JWKS だけ。Noah の画面のサーバーは、このファイルを読み込まない。
import { validSealed } from './protocol.mjs';
import { sealFromBase64, unsealIdentity } from '../../lib/noah-identity-seal.ts';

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
 * 封を開ける。開けられない・形が違う・知らない kid の時は null（使わない）。
 * 開けた中身は、この関数の呼び手の変数にだけ置く。Durable Object・ログ・返事には入れない。
 */
export async function openSealed(env, sealed) {
  try {
    if (!validSealed(sealed)) return null;
    const blobs = {}; for (const [name, text] of Object.entries(sealed.parts)) blobs[name] = sealFromBase64(text);
    return await unsealIdentity(sealPrivateKeys(env.NOAH_SEAL_PRIVATE_JWKS), sealed.envelope, blobs, sealed.ownerScope);
  } catch { return null; }
}
