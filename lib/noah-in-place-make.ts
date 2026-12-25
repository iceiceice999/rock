/**
 * Chrome の横の窓から、Noah の画面へ言葉を渡す札（W-eve-search-to-build-4）。
 *
 * 言葉は、拡張の中の一時の保存先（chrome.storage.session）に置く。Noah の画面は、札の番号だけを URL で受け取り、
 * 設定にある 1 つの拡張の番号にだけ、言葉を聞く。札は 1 回読んだら消える。期限は 5 分（候補）。
 * 拡張は、https://avoado.si 以外からの求めに答えない。URL にも記録にも、言葉を書かない。
 */
import { eveMakeRead, eveMakeTicket, eveMakeToken } from './eve-make-handoff.ts';

export const NOAH_IN_PLACE_MAKE_KEY = 'noah-make-ticket-v1';
export const NOAH_IN_PLACE_MAKE_TTL_MS = 5 * 60_000;
export const NOAH_IN_PLACE_ORIGIN = 'https://avoado.si';
/** URL に載せる札の番号の名前。 */
export const NOAH_IN_PLACE_MAKE_PARAM = 'makeTicket';
const TAKE = 'noah-make-take';
const ANSWER_MS = 3000;

/** chrome.storage.session のうち、ここで使う所。 */
export type NoahInPlaceMakeStore = {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
};
/** 札を 1 枚置く（新しい札が、前の札を消す）。置けたら true。 */
export async function noahInPlaceMakePut(store: NoahInPlaceMakeStore, words: string, token: string, now: number) {
  const ticket = eveMakeTicket(words, token, now, NOAH_IN_PLACE_MAKE_TTL_MS);
  if (!ticket) return false;
  await store.set({ [NOAH_IN_PLACE_MAKE_KEY]: ticket });
  return true;
}
/** 求めたのが https://avoado.si の画面か（別の scheme・下の名前・似た名前は通さない）。 */
export function noahInPlaceMakeSender(sender: { url?: string; origin?: string }) {
  try {
    return new URL(sender.url ?? '').origin === NOAH_IN_PLACE_ORIGIN && (sender.origin === undefined || sender.origin === NOAH_IN_PLACE_ORIGIN);
  } catch { return false; }
}
/** 拡張の側の受付。求めを 1 つずつ順に処理する（同時に 2 つ来ても、言葉を渡すのは 1 回）。 */
export function noahInPlaceMakeDesk(store: NoahInPlaceMakeStore, now: () => number = Date.now) {
  let queue: Promise<unknown> = Promise.resolve();
  return (message: unknown, sender: { url?: string; origin?: string }): Promise<{ words: string } | null> => {
    if (!noahInPlaceMakeSender(sender) || !message || typeof message !== 'object') return Promise.resolve(null);
    const { type, token } = message as { type?: unknown; token?: unknown };
    if (type !== TAKE || !eveMakeToken(token)) return Promise.resolve(null);
    const answer = queue.then(async () => {
      const ticket = eveMakeRead((await store.get(NOAH_IN_PLACE_MAKE_KEY))[NOAH_IN_PLACE_MAKE_KEY], now(), NOAH_IN_PLACE_MAKE_TTL_MS);
      // 番号の違う求めでは、本物の札を消さない。
      if (!ticket || ticket.token !== token) return null;
      await store.remove(NOAH_IN_PLACE_MAKE_KEY);
      return ticket.live ? { words: ticket.words } : null;
    }).catch(() => null);
    queue = answer;
    return answer;
  };
}

/** 拡張の番号の形（Chrome の決まり: a〜p の 32 文字）。形が違う設定は、無い物として扱う。 */
export const noahInPlaceExtensionId = (value: unknown) => typeof value === 'string' && /^[a-p]{32}$/u.test(value) ? value : null;
type Runtime = { sendMessage?: (id: string, message: unknown, answer: (value: unknown) => void) => void; lastError?: unknown };
/** Noah の画面の側。設定の拡張の番号が無い・札の番号の形が違う時は、だれにも聞かない。 */
export function noahInPlaceMakeAsk(runtime: Runtime | undefined, extensionId: string | null, token: string | null): Promise<string | null> {
  const id = noahInPlaceExtensionId(extensionId);
  if (!id || !eveMakeToken(token) || typeof runtime?.sendMessage !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), ANSWER_MS);
    const finish = (value: unknown) => {
      clearTimeout(timer);
      void runtime.lastError; // 読まないと、Chrome が誤りとして記録に出す。
      const words = (value as { words?: unknown } | null | undefined)?.words;
      resolve(typeof words === 'string' && words.trim() ? words : null);
    };
    try { runtime.sendMessage!(id, { type: TAKE, token }, finish); } catch { finish(null); }
  });
}
