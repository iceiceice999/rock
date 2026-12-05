/** JWT を、端末の中だけで開く（決まった式）。署名は確かめない。 */
const TIME_CLAIMS = ['iat', 'nbf', 'exp', 'auth_time'];
const MAX_SECONDS = 8.64e12;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** base64url の 1 つの部分を、UTF-8 の文字に戻す。形が違う時は投げる。 */
export function decodeBase64Url(part) {
  if (!/^[A-Za-z0-9_-]+$/u.test(part) || part.length % 4 === 1) throw new Error('shape');
  const base64 = part.replace(/-/gu, '+').replace(/_/gu, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/**
 * JWT（「ヘッダー.中身.署名」の形）を開く。前に付いた「Bearer 」と、前後の空白は外す。
 * 返すのは、ヘッダー・中身・署名の長さ・時刻の項目（秒と日時）・期限が切れているか（exp が無い時は null）。
 */
export function decodeJwt(token, now = Date.now()) {
  const parts = String(token).trim().replace(/^Bearer\s+/iu, '').split('.');
  if (parts.length !== 3) throw new Error('shape');
  let header;
  let payload;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    payload = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    throw new Error('shape');
  }
  if (!isObject(header) || !isObject(payload) || (parts[2] && !/^[A-Za-z0-9_-]+$/u.test(parts[2]))) throw new Error('shape');
  const times = TIME_CLAIMS
    .filter((claim) => typeof payload[claim] === 'number' && Number.isFinite(payload[claim]) && Math.abs(payload[claim]) <= MAX_SECONDS)
    .map((claim) => ({ claim, seconds: payload[claim], iso: new Date(payload[claim] * 1000).toISOString() }));
  const exp = times.find((item) => item.claim === 'exp');
  return { header, payload, signatureLength: parts[2].length, times, expired: exp ? exp.seconds * 1000 <= now : null };
}
