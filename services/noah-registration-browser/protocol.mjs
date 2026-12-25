export const SESSION_MS = 240_000;
const enc = new TextEncoder();
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });
/** 封（投函口の箱）を含む要求の上限（候補）。封は番号だけなので、封筒の分を足した大きさで足りる。X-Noah-Sealed: 1 の要求だけが使える。 */
export const SEALED_BODY_MAX = 32 * 1024;
/** 封を含まない要求の上限（前と同じ）。 */
export const SMALL_BODY_MAX = 16_384;
/** 封の部品は番号だけ。画像の部品は受けない（lib/noah-identity-seal.ts の NOAH_SEAL_PARTS と同じ）。 */
export const SEAL_PARTS = ['number'];
export const SEALED_HEADER = 'X-Noah-Sealed';
/**
 * 本文を読む前の確かめ。Content-Length が在って上限以下、時刻が 30 秒の窓の中、署名の形が正しい事。
 * どれかがだめなら、読まずに断る。返すのは { limit } か { reject: [本文, status] }。
 */
export const HEAD_SIGNATURE_HEADER = 'X-Noah-Head-Signature';
/** ヘッダーだけの署名の文字列。本文を読む前に確かめられる（時刻・長さ・封の印・method・path）。 */
const headText = (time, length, sealed, method, path) => `noah-head/1\n${time}\n${length}\n${sealed ? 1 : 0}\n${method}\n${path}`;
export async function headSignature(secret, time, length, sealed, method = 'POST', path = '/v1/session') {
  return signature(secret, 'head', headText(time, length, sealed, method, path));
}
/**
 * 本文を読む前の確かめ。Content-Length が在って上限以下、時刻が 30 秒の窓の中、署名の形が正しい事。
 * 大きい方の上限を使う要求（X-Noah-Sealed: 1）は、ヘッダーだけの署名も、ここで確かめる（鍵を持たない人に、大きい本文を読ませない）。
 * どれかがだめなら、読まずに断る。返すのは { limit, sealed } か { reject: [本文, status] }。
 */
export async function preflight(request, secret, now = Date.now()) {
  const sealed = request.headers.get(SEALED_HEADER) === '1';
  const limit = sealed ? SEALED_BODY_MAX : SMALL_BODY_MAX;
  const length = request.headers.get('content-length');
  if (!/^\d{1,9}$/.test(length ?? '') || Number(length) > limit) return { reject: [{ state: 'rejected', reason: 'size' }, 413] };
  const time = request.headers.get('X-Noah-Time'), sig = request.headers.get('X-Noah-Signature');
  if (!/^\d{13}$/.test(time ?? '') || Math.abs(now - Number(time)) > 30_000 || !/^[a-f0-9]{64}$/.test(sig ?? '')) return { reject: [{ error: 'unauthorized' }, 401] };
  if (sealed) {
    const head = request.headers.get(HEAD_SIGNATURE_HEADER);
    if (!secret || secret.length < 32 || !/^[a-f0-9]{64}$/.test(head ?? '')) return { reject: [{ error: 'unauthorized' }, 401] };
    const url = new URL(request.url);
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, Uint8Array.from(head.match(/../g), x => parseInt(x, 16)), enc.encode(`head\n${headText(time, length, true, request.method, url.pathname)}`));
    if (!ok) return { reject: [{ error: 'unauthorized' }, 401] };
  }
  return { limit, sealed };
}
export async function boundedText(request, maximum) {
  const reader = request.body?.getReader(); if (!reader) throw Error('body');
  let size = 0, result = ''; const decoder = new TextDecoder('utf-8', { fatal: true });
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > maximum) throw Error('size'); result += decoder.decode(value, { stream: true }); } return result + decoder.decode(); }
  finally { await reader.cancel().catch(() => {}); }
}
export async function boundedJson(request, maximum = 16_384) {
  const reader = request.body?.getReader(); if (!reader) throw Error('body');
  let size = 0, result = ''; const decoder = new TextDecoder();
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > maximum) throw Error('size'); result += decoder.decode(value, { stream: true }); } return JSON.parse(result + decoder.decode()); }
  finally { await reader.cancel().catch(() => {}); }
}
export async function signature(secret, timestamp, body) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}\n${body}`)))].map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function authenticate(secret, request, body, now = Date.now()) {
  const time = request.headers.get('X-Noah-Time'), sig = request.headers.get('X-Noah-Signature');
  if (!secret || secret.length < 32 || !/^\d{13}$/.test(time ?? '') || Math.abs(now - Number(time)) > 30_000 || !/^[a-f0-9]{64}$/.test(sig ?? '')) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(sig.match(/../g), x => parseInt(x, 16)), enc.encode(`${time}\n${body}`));
}
export function validEnvelope(input) {
  return input && /^[a-f0-9]{64}$/.test(input.owner) && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id) && /^[a-z][a-z0-9_-]{0,79}$/.test(input.providerId) && ['register','status','frame','input','resume','cancel'].includes(input.action);
}
export function recipes(raw) {
  try {
    const list = JSON.parse(raw || '[]'); if (!Array.isArray(list) || list.length > 20) return [];
    const ids = new Set();
    for (const r of list) {
      if (!/^[a-z][a-z0-9_-]{0,79}$/.test(r.id) || r.id === 'fixture' || ids.has(r.id) || !Number.isSafeInteger(r.revision) || r.revision < 1) throw Error('recipe');
      ids.add(r.id);
      if (!Array.isArray(r.domains) || !r.domains.length || r.domains.length > 20 || r.domains.some(d => !/^(?!localhost$)(?!.*\.local$)[a-z0-9](?:[a-z0-9-]*\.)+[a-z]{2,}$/.test(d))) throw Error('domains');
      for (const value of [r.startUrl, r.verifyUrl]) { const u = new URL(value); if (u.protocol !== 'https:' || u.username || u.password || u.port || !r.domains.includes(u.hostname)) throw Error('url'); }
      if (!Array.isArray(r.fields) || !r.fields.length || r.fields.length > 16 || r.fields.some(f => !/^[a-z][a-z0-9_]{0,39}$/.test(f.key) || ['constructor','prototype','__proto__'].includes(f.key) || typeof f.selector !== 'string' || f.selector.length > 160 || (f.seal !== undefined && !SEAL_PARTS.includes(f.seal))) || new Set(r.fields.map(f => f.key)).size !== r.fields.length) throw Error('fields');
      const sealParts = r.fields.flatMap(f => f.seal ? [f.seal] : []); if (new Set(sealParts).size !== sealParts.length) throw Error('seal');
      if (typeof r.submit !== 'string' || !r.submit || r.submit.length > 160 || typeof r.credentialSelector !== 'string' || !r.credentialSelector || r.credentialSelector.length > 160 || !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(r.identityField)) throw Error('verification');
      if (r.doneSelector !== undefined && (typeof r.doneSelector !== 'string' || !r.doneSelector || r.doneSelector.length > 160)) throw Error('done');
      // 封の欄を持つ recipe は、自分で根拠（本人確認の書類が要ると読める公式の文・その URL・確かめた日）を持つ。
      if (sealParts.length || r.identityBasis !== undefined) {
        const b = r.identityBasis;
        if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).sort().join(',') !== 'checkedOn,source,text' || typeof b.text !== 'string' || !b.text || b.text.length > 500 || !/^\d{4}-\d{2}-\d{2}$/.test(b.checkedOn)) throw Error('basis');
        const u = new URL(b.source); if (u.protocol !== 'https:' || u.username || u.password || u.port || !r.domains.includes(u.hostname)) throw Error('basis');
      }
    }
    return list;
  } catch { return []; }
}
// 封の項目（seal）は、文字の値として受けない。Worker が封から入れるか、本人が画面で入れる。
export function validValues(recipe, values) {
  return values && typeof values === 'object' && !Array.isArray(values) && Object.keys(values).every(k => recipe.fields.some(f => f.key === k && !f.seal) && typeof values[k] === 'string' && values[k].length <= 1024) && recipe.fields.every(f => f.seal || !f.required || typeof values[f.key] === 'string' && Boolean(values[f.key].trim()));
}
/** 封をしたまま届く物の形（中身の検査は unsealIdentity、署名 sign の検査は seal.mjs）。 */
export function validSealed(sealed) {
  if (!sealed || typeof sealed !== 'object' || Array.isArray(sealed) || !['envelope,ownerScope,parts', 'envelope,ownerScope,parts,sign'].includes(Object.keys(sealed).sort().join(','))) return false;
  if (typeof sealed.ownerScope !== 'string' || !/^owner-v1:[a-f0-9]{64}$/.test(sealed.ownerScope) || !sealed.envelope || typeof sealed.envelope !== 'object') return false;
  const parts = sealed.parts;
  return Boolean(parts) && typeof parts === 'object' && !Array.isArray(parts) && Object.keys(parts).length === SEAL_PARTS.length && Object.entries(parts).every(([k, v]) => SEAL_PARTS.includes(k) && typeof v === 'string' && v.length === 64 && /^[A-Za-z0-9+/]*={0,2}$/.test(v));
}
/** Noah の登録先の設定にある封の欄（{ key, seal } の並び）が、この recipe の封の欄と 1 つも違わない事。 */
export function sealFieldsMatch(recipe, sealFields) {
  if (!Array.isArray(sealFields) || sealFields.length > SEAL_PARTS.length) return false;
  const mine = recipe.fields.filter(f => f.seal).map(f => `${f.key}:${f.seal}`).sort((a, b) => a.localeCompare(b));
  const theirs = sealFields.map(f => (f && typeof f.key === 'string' && typeof f.seal === 'string' ? `${f.key}:${f.seal}` : '?')).sort((a, b) => a.localeCompare(b));
  return mine.length > 0 && mine.join(',') === theirs.join(',');
}
export function validInput(input) {
  if (!input || !Number.isSafeInteger(input.sequence) || input.sequence < 1) return false;
  if (input.kind === 'click') return Number.isFinite(input.x) && Number.isFinite(input.y) && input.x >= 0 && input.x < 390 && input.y >= 0 && input.y < 640;
  if (input.kind === 'text') return typeof input.text === 'string' && input.text.length > 0 && input.text.length <= 1024 && !Array.from(input.text).some(c => [0,10,13].includes(c.charCodeAt(0)));
  if (input.kind === 'key') return ['Tab','Backspace','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(input.key);
  if (input.kind === 'scroll') return Number.isFinite(input.delta) && Math.abs(input.delta) <= 640;
  return false;
}
