/**
 * 「この Agent を作る」を 1 回押した時の札（W-eve-search-to-build-1。docs/services/noah-make-on-miss.md の 7 章）。
 *
 * 札は、このタブの中の保存先（sessionStorage）だけに置く。1 回読んだら消える。期限は 10 分（候補）。
 * Eve の画面が自動で送ってよいのは、URL の印（make=1）と、期限の中の札が、両方ある時だけ。
 * URL の印だけ・札だけでは送らない（ほかのサイトのリンクや、前に押した残りから、勝手に送らせないため）。
 * ここは通信も時計も持たない（時刻と札の番号は、呼ぶ側が渡す）。言葉を記録に出さない。
 */
export const EVE_MAKE_KEY = 'eve-make-ticket-v1';
/** 札が生きている時間（候補）。 */
export const EVE_MAKE_TTL_MS = 10 * 60_000;
export const EVE_MAKE_MAX_CHARS = 1000;
/** Eve の画面を開く URL に付ける印。言葉は載せない。 */
export const EVE_MAKE_MARK = 'make';

export type EveMakeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type EveMakeTicket = { token: string; words: string; expiresAt: number };

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const eveMakeToken = (value: unknown): value is string => typeof value === 'string' && TOKEN.test(value);
export const eveMakeWords = (value: unknown) => typeof value === 'string' ? Array.from(value.trim()).slice(0, EVE_MAKE_MAX_CHARS).join('').trim() : '';

/** 札の中身を作る。言葉が空・番号の形が違う・時刻が数でない時は null。 */
export function eveMakeTicket(words: unknown, token: string, now: number, ttl = EVE_MAKE_TTL_MS): EveMakeTicket | null {
  const clean = eveMakeWords(words);
  return clean && eveMakeToken(token) && Number.isFinite(now) ? { token, words: clean, expiresAt: now + ttl } : null;
}
/** 置き場から読んだ札を確かめる。live は、期限の中か（期限が長すぎる作り物も、期限切れとして扱う）。形が違う時は null。 */
export function eveMakeRead(value: unknown, now: number, ttl = EVE_MAKE_TTL_MS): { token: string; words: string; live: boolean } | null {
  let data = value;
  if (typeof value === 'string') { try { data = JSON.parse(value); } catch { return null; } }
  if (!data || typeof data !== 'object') return null;
  const { token, words, expiresAt } = data as Partial<EveMakeTicket>;
  const clean = eveMakeWords(words);
  if (!clean || !eveMakeToken(token) || typeof expiresAt !== 'number') return null;
  return { token, words: clean, live: expiresAt > now && expiresAt - now <= ttl };
}
/** 札を置く。置けたら true。置けない時は、開いた先で書いてもらう。 */
export function eveMakePut(storage: EveMakeStorage | null | undefined, words: unknown, token: string, now: number): boolean {
  const ticket = eveMakeTicket(words, token, now);
  if (!ticket || !storage) return false;
  try { storage.setItem(EVE_MAKE_KEY, JSON.stringify(ticket)); return true; } catch { return false; }
}
/**
 * 札を 1 回だけ受け取る。読んだら、期限が切れていても、その場で消す。
 * 消せない置き場では、2 回目を防げないので、live を false にして返す（下書きには入れられる）。
 */
export function eveMakeTake(storage: EveMakeStorage | null | undefined, now: number) {
  if (!storage) return null;
  let raw: string | null;
  try { raw = storage.getItem(EVE_MAKE_KEY); } catch { return null; }
  if (raw === null) return null;
  let cleared = false;
  try { storage.removeItem(EVE_MAKE_KEY); cleared = storage.getItem(EVE_MAKE_KEY) === null; } catch { /* 消せない時は、自動で送らない。 */ }
  const ticket = eveMakeRead(raw, now);
  return ticket && { ...ticket, live: ticket.live && cleared };
}
/** 今のブラウザーのタブの置き場。使えない時は null。 */
export function eveMakeTab(): EveMakeStorage | null {
  try { return window.sessionStorage; } catch { return null; }
}
/** 押した時に札を置く。 */
export const eveMakePress = (words: string) => eveMakePut(eveMakeTab(), words, crypto.randomUUID(), Date.now());
/** Eve の画面の URL に、印を足す（言葉も札の番号も載せない）。 */
export function eveMakeHref(href: string) {
  const [path, hash] = href.split('#');
  return path + (path.includes('?') ? '&' : '?') + EVE_MAKE_MARK + '=1' + (hash ? '#' + hash : '');
}
