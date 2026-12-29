import { NOAH_HANDOFF_MAX } from './noah-handoff.ts';
import { looksLikeNoahSecret, sha256Hex } from './noah-connect-requirements.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

export const NOAH_INBOX_MAX_ITEMS = 500;
export const NOAH_INBOX_MAX_TEXT = 1_000;
export const NOAH_INBOX_MAX_KEYS = 3;
export const NOAH_INBOX_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const NOAH_INBOX_REQUEST_MAX_BYTES = NOAH_INBOX_IMAGE_MAX_BYTES + 256 * 1024;

export type NoahInboxSource = 'paste' | 'share' | 'shortcut' | `sns:${string}`;
export type NoahInboxState = 'new' | 'kept' | 'done';
export type NoahInboxItem = {
  id: string;
  createdAt: number;
  revision: number;
  source: NoahInboxSource;
  url: string;
  title: string;
  note: string;
  host: string;
  image: boolean;
  imageText: string;
  state: NoahInboxState;
};

export type NoahInboxParsedInput = Omit<NoahInboxItem, 'id' | 'createdAt' | 'revision'>;

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/iu;
const URL_IN_TEXT_ALL = /https?:\/\/[^\s<>"'`]+/giu;
const SCHEME_IN_TEXT = /(?:javascript|data|file):/iu;
const TRACKING_PARAMS = /^(?:utm_[^=]*|igsh|igshid|fbclid|gclid|si)$/iu;

function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return Array.from(value)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 || code === 9 || code === 10 || code === 13;
    })
    .join('')
    .slice(0, max)
    .trim();
}

function trimUrlPunctuation(value: string): string {
  return value.replace(/[),.!?:;\]}]+$/u, '');
}

function normalizedUrl(value: string): { url: string; host: string } {
  if (!value) return { url: '', host: '' };
  if (Array.from(value).length > 2_000) throw new NoahAgentError('リンクが長すぎます。');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new NoahAgentError('リンクの形を確認してください。');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new NoahAgentError('http または https のリンクだけ送れます。');
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new NoahAgentError('リンクの形を確認してください。');
  }
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (TRACKING_PARAMS.test(key)) parsed.searchParams.delete(key);
  }
  if (Array.from(parsed.href).length > 2_000) throw new NoahAgentError('リンクが長すぎます。');
  return { url: parsed.href, host: parsed.hostname.toLowerCase().replace(/\.$/u, '') };
}

/** 通信・保存をせず、共有された値を受け取り箱へ保存できる形に整える。 */
export function parseNoahInboxInput(input: { url?: unknown; title?: unknown; text?: unknown; hasImage?: boolean }): NoahInboxParsedInput {
  const suppliedUrl = clean(input?.url, 2_001);
  const suppliedText = clean(input?.text, 2_000);
  if (SCHEME_IN_TEXT.test(suppliedUrl) || (!suppliedUrl && SCHEME_IN_TEXT.test(suppliedText))) {
    throw new NoahAgentError('安全でないリンクは送れません。');
  }

  let urlText = suppliedUrl;
  let noteText = suppliedText;
  if (!urlText) {
    const found = URL_IN_TEXT.exec(suppliedText);
    if (found) {
      urlText = trimUrlPunctuation(found[0]);
      noteText = `${suppliedText.slice(0, found.index)} ${suppliedText.slice(found.index + found[0].length)}`.trim();
    }
  }
  const { url, host } = normalizedUrl(urlText);
  const title = clean(input?.title, 120);
  const note = clean(noteText, 2_000).replace(/[ \t]{2,}/gu, ' ');
  if (looksLikeNoahSecret(note)) throw new NoahAgentError('鍵やパスワードのような文字列は送れません。');
  const image = input.hasImage === true;
  if (!url && !title && !note && !image) throw new NoahAgentError('リンク・題・文・写真のどれかを入れてください。');
  return { source: 'paste', url, title, note, host, image, imageText: '', state: 'new' };
}

function cut(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('');
}

function noRawUrl(value: string): string {
  return value.replace(URL_IN_TEXT_ALL, '[リンク]').replace(/\bwww\.[^\s<>"'`]+/giu, '[リンク]');
}

/** 文を max 字までに切る。切り目が URL の途中に来る時は、その URL ごと落とす（途中で切れた URL は、別の頁を指すため）。 */
function cutBeforeUrl(value: string, max: number): string {
  const kept = cut(value, max);
  if (kept.length === value.length) return value;
  for (const found of value.matchAll(URL_IN_TEXT_ALL)) {
    if (found.index < kept.length && found.index + found[0].length > kept.length) return kept.slice(0, found.index).trim();
  }
  return kept.trim();
}

/**
 * 奥の入口へ渡す文（メモ。無ければ写真から読んだ文）と、元の頁の URL。文が無い項目は空（「奥を見る」を出さない）。
 * 渡しの上限（NOAH_HANDOFF_MAX.deep）を超える時は、文の側を切って URL を丸ごと残す。URL を入れる余地が無い時は、URL を付けない。
 */
export function noahInboxDeepText(item: Pick<NoahInboxItem, 'note' | 'imageText' | 'url'>): string {
  const text = item.note?.trim() || item.imageText?.trim() || '';
  const max = NOAH_HANDOFF_MAX.deep;
  // 渡しは NFKC でそろえてから数える（「㌀」が 4 字になるなど、字が増える事がある）。同じ形で数える。
  const plain = text.normalize('NFKC');
  const size = Array.from(plain).length;
  const url = text && item.url && !text.includes(item.url) ? item.url : '';
  const urlSize = url ? Array.from(url.normalize('NFKC')).length + 1 : 0;
  if (size + urlSize <= max) return url ? `${text}\n${url}` : text;
  if (url && urlSize < max) {
    const head = cutBeforeUrl(plain, max - urlSize);
    return head ? `${head}\n${url}` : url;
  }
  return cutBeforeUrl(plain, max);
}

/** 選んだ物を Eve/困りごとの入口へ渡す文。元の URL は意図的に含めない。 */
export function noahInboxText(items: readonly Pick<NoahInboxItem, 'title' | 'note' | 'imageText' | 'host'>[]): string {
  if (items.length > 10) throw new NoahAgentError('一度に選べるのは 10 件までです。');
  if (!items.length) return '';
  const lines = items.map((item, index) => {
    const title = noRawUrl(clean(item.title, 120));
    const note = noRawUrl(clean(item.note, 2_000));
    const imageText = noRawUrl(clean(item.imageText, 2_000));
    const host = clean(item.host, 255);
    return [`${index + 1}. ${title || host || '受け取った物'}`, note, imageText ? `写真から読んだ文: ${imageText}` : '', host ? `サイト: ${host}` : '']
      .filter(Boolean)
      .join('\n');
  });
  const full = lines.join('\n\n');
  if (Array.from(full).length <= NOAH_INBOX_MAX_TEXT) return full;
  // まず各カードを同じ比率で縮め、見出しとサイト名はできるだけ残す。
  const budget = Math.max(1, Math.floor(NOAH_INBOX_MAX_TEXT / items.length));
  const reduced = lines.map((line) => cut(line, budget));
  return cut(reduced.join('\n\n'), NOAH_INBOX_MAX_TEXT);
}

/** `nsk_` と 32 字の乱数からなる、表示時に一度だけ渡す鍵。 */
export function noahInboxKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return `nsk_${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')}`;
}

export function noahInboxKeyHash(key: string): Promise<string> {
  return sha256Hex(key);
}

/**
 * 端末が 1 回の共有に付けた番号（UUID）から、受け取り箱の id を決める。
 * 同じ持ち主の同じ番号は同じ id になり、表の主キーが 2 件目を止める。持ち主が違えば別の id になる。
 */
export async function noahInboxRequestItemId(ownerId: string, requestId: string): Promise<string> {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(requestId)) throw new NoahAgentError('共有の番号を確認してください。');
  const hash = await sha256Hex(`noah-inbox-request:${requestId.toLowerCase()}:${ownerId}`);
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
}

function startsWith(bytes: Uint8Array, values: number[]): boolean {
  return values.every((value, index) => bytes[index] === value);
}

/** 種類・サイズ・マジックバイトの三つを検査する（画像の中身はここでは読まない）。 */
export function noahInboxImageOk(input: { type?: unknown; bytes?: ArrayBuffer | ArrayBufferView | Uint8Array }): boolean {
  const type = typeof input?.type === 'string' ? input.type.toLowerCase() : '';
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(type)) return false;
  const bytes = input?.bytes instanceof Uint8Array
    ? input.bytes
    : input?.bytes instanceof ArrayBuffer
      ? new Uint8Array(input.bytes)
      : input?.bytes && ArrayBuffer.isView(input.bytes)
        ? new Uint8Array(input.bytes.buffer, input.bytes.byteOffset, input.bytes.byteLength)
        : null;
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > NOAH_INBOX_IMAGE_MAX_BYTES) return false;
  if (type === 'image/jpeg') return startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (type === 'image/png') return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === 'image/webp') return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50]);
  return startsWith(bytes.subarray(4), [0x66, 0x74, 0x79, 0x70]) && ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].some((brand) => new TextDecoder().decode(bytes.subarray(8, 12)) === brand);
}

/** 月名を 2 桁数字に変換（Jan→01, March→03, Dec→12）。数字も同様に処理する。 */
export function normalizeDate(date: string): string {
  const months: Record<string, string> = {
    Jan: '01', 'January': '01',
    Feb: '02', 'February': '02',
    Mar: '03', 'March': '03',
    Apr: '04', 'April': '04',
    May: '05', 'May': '05',
    Jun: '06', 'June': '06',
    Jul: '07', 'July': '07',
    Aug: '08', 'August': '08',
    Sep: '09', 'September': '09',
    Oct: '10', 'October': '10',
    Nov: '11', 'November': '11',
    Dec: '12', 'Dec': '12',
    Decem: '12', 'December': '12',
  };
  const parts = date.split(' ');
  const mappedMonth = months[parts[0]] || parts[0];
  const day = parts[parts.length - 1] || '';
  const combined = `${mappedMonth}${day}`;
  const is3LetterMonth = parts[0].length === 3;
  const is5LetterMonth = parts[0].length === 5;
  const is7LetterMonth = parts[0].length === 7;
  const is8LetterMonth = parts[0].length === 8;
  // For 3-char combos: use 3-letter month + day
  // For 4-char combos with 5/7/8-letter month: use 3-letter month + day
  return combined.length === 4 ?
    (is5LetterMonth || is7LetterMonth || is8LetterMonth ? parts[0].slice(0, 3) + day : combined) :
    (combined.length === 3 ? (is5LetterMonth || is7LetterMonth || is8LetterMonth ? parts[0].slice(0, 3) + day : parts[0] + day) : mappedMonth);
}

/** 2 つの項目が重複しているか判定。body 文字、次に URL、次に日付順に重視。 */
export function itemsAreDuplicates(a: Pick<NoahInboxItem, 'note' | 'imageText' | 'url' | 'host'>, b: Pick<NoahInboxItem, 'note' | 'imageText' | 'url' | 'host'>): boolean {
  if (a.note === b.note && a.imageText === b.imageText) return true;
  const combinedA = `${a.note || ''}${a.imageText || ''}${a.url || ''}`;
  const combinedB = `${b.note || ''}${b.imageText || ''}${b.url || ''}`;
  return combinedA === combinedB;
}

/** 複数の項目から主項目を選出。日付の長さが長いもの（新しい）が上位、次に body の有無、次に URL の有無で並べる。 */
export function selectPrimaryItem(items: readonly Pick<NoahInboxItem, 'note' | 'imageText' | 'url' | 'host'>[]): Pick<NoahInboxItem, 'note' | 'imageText' | 'url' | 'host'> | null {
  if (!items.length) return null;
  return [...items].sort((x, y) => {
    const bodyA = (x.note || x.imageText)?.length || 0;
    const bodyB = (y.note || y.imageText)?.length || 0;
    if (bodyA > bodyB) return -1;
    if (bodyA < bodyB) return 1;
    const urlA = x.url ? 1 : 0;
    const urlB = y.url ? 1 : 0;
    if (urlA > urlB) return -1;
    if (urlA < urlB) return 1;
    return 0;
  })[0];
}

/** 複数の項目が連続したシリーズを成しているか検証。日付が半分以上重複していればシリーズとみなす。 */
export function itemsAreASeries(items: readonly Pick<NoahInboxItem, 'note' | 'imageText' | 'url' | 'host'>[]): boolean {
  if (items.length <= 3) return true;
  const dates = new Set<string>();
  for (const item of items) {
    const body = item.note || item.imageText || '';
    for (const match of body.matchAll(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/gu)) {
      dates.add(match[1]);  // Use month name for finer uniqueness
    }
  }
  return dates.size <= items.length;
}
