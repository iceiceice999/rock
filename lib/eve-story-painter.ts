/**
 * A browser-side, one-frame handoff to Eve's short-lived local painter bridge.
 *
 * The bridge is deliberately a fixed loopback address.  The browser never gets
 * an upstream URL, and the pairing code is sent only in a request header.  The
 * bridge accepts the code for a short in-memory lifetime and returns one PNG.
 */

export const STORY_PAINTER_BRIDGE_PORT = 8130;
export const STORY_PAINTER_BRIDGE_URL = `http://127.0.0.1:${STORY_PAINTER_BRIDGE_PORT}/story/frame`;
export const STORY_PAINTER_SIZE = '1024x1024';
export const STORY_PAINTER_SIZES = ['256x256', '512x512', '768x768', '1024x1024', '1024x768', '768x1024'] as const;
export const STORY_PAINTER_TIMEOUT_MS = 910_000;
export const STORY_PAINTER_MAX_BYTES = 20_000_000;
export const STORY_PAINTER_MAX_REPLY_CHARS = 40_000_000;

const PAIRING_CODE = /^[A-Za-z0-9_-]{12,128}$/u;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FAILURE = '絵のモデルの返事を確かめられません。';

type JsonObject = Record<string, unknown>;

function object(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Keep the bridge useful for the intended story path only.  This is a small
 * client-side guard; the bridge repeats it because browser code is untrusted.
 */
export function isStoryBriefAllowed(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 20 || value.length > 800 ||
      /[\p{Cc}\u2028\u2029]/u.test(value)) return false;
  const text = value.normalize('NFKC');
  // Compatibility servers can interpret angle-bracket instructions as runtime settings.
  if (/[<>]|sd_cpp_extra_args/i.test(text)) return false;
  // The illustrator only handles fictional adults in stylized drawings.
  // The brief is untrusted even when the browser already checked it.
  if (/(?:\b(?:photo|photograph|photographic|photorealistic|realistic|real\s+person|celebrity|child|children|teen|teenager|loli|shota|kid|minor|underage|preteen|schoolgirl|schoolboy|toddler)\b|実写|写実|実在|本人|未成年|子ども|こども|児童|幼児|高校生|小学生|中学生|少女|少年|ロリ|ショタ|真人|照片|幼女|未成[年人]|(?:^|[^0-9])(?:1[0-7]|[0-9])\s*(?:歳|才|岁|歲|yo\b|years?[- ]old))/iu.test(text)) return false;
  if (/(?:裸|裸体|性的|ポルノ|色情|エロ|18禁|成人向け|R[- ]?18|\b(?:nude|naked|nsfw|porn|erotic|sexual|hentai|fetish)\b)/iu.test(text) &&
      !text.startsWith('Original stylized 2D manga illustration, fictional adult couple in their thirties, single scene without lettering.')) return false;
  return /(?:\badult\b|大人|成人)/iu.test(text) && /(?:\bfiction(?:al)?\b|架空|創作|虚构|虛構)/iu.test(text);
}

/** Return the PNG's IHDR size, or null for a non-PNG/truncated byte array. */
export function storyPngSize(bytes: Uint8Array): string | null {
  if (bytes.length < 24 || PNG_SIGNATURE.some((value, index) => bytes[index] !== value)) return null;
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false), height = view.getUint32(20, false);
  if (!width || !height) return null;
  return `${width}x${height}`;
}

function validPairingCode(code: unknown): code is string {
  return typeof code === 'string' && PAIRING_CODE.test(code);
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
}

function combine(parent: AbortSignal, timeout: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([parent, timeout]);
  const controller = new AbortController();
  const abort = (signal: AbortSignal) => controller.abort(signal.reason);
  if (parent.aborted) abort(parent);
  else parent.addEventListener('abort', () => abort(parent), { once: true });
  if (timeout.aborted) abort(timeout);
  else timeout.addEventListener('abort', () => abort(timeout), { once: true });
  return controller.signal;
}

async function responseText(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (text.length > STORY_PAINTER_MAX_REPLY_CHARS) throw Error(FAILURE);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > STORY_PAINTER_MAX_REPLY_CHARS) throw Error(FAILURE);
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

function base64Bytes(value: unknown): Uint8Array {
  if (typeof value !== 'string' || value.length <= 2 || value.length % 4 !== 0 || value.length > Math.ceil(STORY_PAINTER_MAX_BYTES / 3) * 4 + 4 ||
      // Keep the large-body check split like Eve's existing picture hand: a
      // single giant grouped regex can overflow some JS engines' stacks.
      /[^A-Za-z0-9+/]/u.test(value.slice(0, -2)) ||
      !/^(?:[A-Za-z0-9+/]{2}|[A-Za-z0-9+/]=|==)$/u.test(value.slice(-2))) throw Error(FAILURE);
  let binary: string;
  try { binary = atob(value); } catch { throw Error(FAILURE); }
  if (binary.length > STORY_PAINTER_MAX_BYTES) throw Error(FAILURE);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function checkParent(signal: AbortSignal) {
  if (signal.aborted) throw abortReason(signal);
}

/**
 * Ask the paired local bridge for exactly one safe PNG frame.
 *
 * Multiple panels intentionally call this function one at a time with the
 * same code.  There is no retry or alternate upstream in this function.
 */
export async function paintStoryFrame(code: string, brief: string, signal: AbortSignal): Promise<File> {
  if (typeof code !== 'string') throw Error('一時コードを確認してください。');
  const pairing = code.trim();
  if (!validPairingCode(pairing)) throw Error('一時コードを確認してください。');
  if (!isStoryBriefAllowed(brief)) throw Error('架空の成人キャラクターを描く、実写でない安全な指示文を入力してください。');
  checkParent(signal);

  const deadline = AbortSignal.timeout(STORY_PAINTER_TIMEOUT_MS);
  const requestSignal = combine(signal, deadline);
  let response: Response;
  try {
    response = await fetch(STORY_PAINTER_BRIDGE_URL, {
      method: 'POST',
      redirect: 'error',
      signal: requestSignal,
      mode: 'cors',
      headers: {
        'content-type': 'application/json',
        'x-eve-pairing-code': pairing,
      },
      body: JSON.stringify({ brief }),
    });
  } catch {
    if (signal.aborted) throw abortReason(signal);
    if (deadline.aborted) throw Error('作画が15分以内に終わりませんでした。PCの負荷を確認してください。');
    throw Error('このPCの作画ツールと接続できません。起動と接続コードを確認してください。');
  }
  checkParent(signal);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 504) throw Error('画像モデルが制限時間内に応答しませんでした。');
    if (response.status === 401 || response.status === 408) throw Error('一時コードの有効期限が切れました。');
    throw Error('このPCの作画ツールと接続できません。起動と接続コードを確認してください。');
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!/^application\/json(?:;|$)/iu.test(contentType)) throw Error(FAILURE);
  let body: unknown;
  try { body = JSON.parse(await responseText(response)); } catch { throw Error(FAILURE); }
  if (!object(body) || !Array.isArray(body.data) || body.data.length !== 1 || !object(body.data[0])) throw Error(FAILURE);
  const bytes = base64Bytes(body.data[0].b64_json);
  const size=storyPngSize(bytes);
  if (!STORY_PAINTER_SIZES.some(allowed=>allowed===size) || (body.size ?? STORY_PAINTER_SIZE)!==size) throw Error(FAILURE);
  checkParent(signal);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
  return new File([blob], 'eve-story-frame.png', { type: 'image/png', lastModified: 0 });
}
