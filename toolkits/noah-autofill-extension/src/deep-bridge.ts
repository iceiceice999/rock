/**
 * 橋: Nöah の /noah/pain#deep と /noah/pain の頁に入り、頁と拡張の裏側をつなぐ（task 260。決まりの正本は docs/noah/spec-260-deep-bridge.md の 7 章）。
 *
 * - 頁からの知らせは、同じ窓（event.source === window）・同じ origin の物だけを受け、noahBridgeMessage に通った物だけを扱う。
 * - ready: 拡張がある事（版）を知らせ、裏側に渡しを 1 回だけ聞いて、文があれば頁へ知らせる。種類が今の path と合う時だけ。
 * - ask: /noah/pain#deep の頁の時だけ、裏側にたずねてもらい、結果を頁へ返す。送るのは場所の id と言葉だけ（URL は送らない）。
 * - 頁へ送る時は、送り先の origin を今の頁の origin に決める。
 * - 頁は SPA なので、/noah/pain から /noah/pain#deep へ読み込み直さずに移る事がある。path は知らせを受けるたびに読む。
 * 文を記録（console）に出さない。保存しない。
 */
import { NOAH_BRIDGE_TAG, type NoahBridgeMessage, type NoahHandoffKind, noahBridgeMessage, noahHandoffKindOfPath } from '../../../lib/noah-handoff.ts';
import { NOAH_PUBLIC_ORIGIN } from '../../../lib/noah-public-origin.ts';
import { chrome } from './chrome.ts';

const send = (message: NoahBridgeMessage) => window.postMessage(message, location.origin);
const kindHere = (): NoahHandoffKind | null => noahHandoffKindOfPath(location.pathname, location.hash);
const announce = () => send({ noah: NOAH_BRIDGE_TAG, type: 'extension', version: chrome.runtime.getManifest().version });

/** 知らせの形に通らなかった ask にも、id が読める時だけ「断った」と返す（頁が待ち続けないように）。場所の名前は短い英数字の時だけ返す。 */
function refusedAsk(data: unknown): { id: string; place: string } | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as { noah?: unknown; type?: unknown; id?: unknown; place?: unknown };
  if (m.noah !== NOAH_BRIDGE_TAG || m.type !== 'ask' || typeof m.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/u.test(m.id)) return null;
  return { id: m.id, place: typeof m.place === 'string' && /^[a-z0-9-]{1,64}$/u.test(m.place) ? m.place : '' };
}

async function take(kind: NoahHandoffKind): Promise<void> {
  let text: unknown = null;
  try { text = await chrome.runtime.sendMessage({ type: 'noah:handoff-take', kind }); } catch { text = null; }
  // 待つ間に頁が移った時は、渡さない（違う頁の欄に入らないように）。
  if (typeof text !== 'string' || kindHere() !== kind) return;
  const message = noahBridgeMessage({ noah: NOAH_BRIDGE_TAG, type: 'handoff', kind, text });
  if (message) send(message);
}

async function ask(id: string, place: string, terms: { ja: string[]; latin: string[] }): Promise<void> {
  let result: unknown = null;
  try { result = await chrome.runtime.sendMessage({ type: 'noah:deep-ask', place, terms }); } catch { result = null; }
  // 裏側が答えない・失敗した時は、通信できなかった事にする。結果の形は、頁が noahDeepResultProblems で確かめ直す。
  send({ noah: NOAH_BRIDGE_TAG, type: 'answer', id, result: result && typeof result === 'object' ? result : { place, state: 'failed', reason: 'network' } });
}

if (location.origin === NOAH_PUBLIC_ORIGIN) {
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const here = kindHere();
    if (!here) return;
    const message = noahBridgeMessage(event.data);
    if (!message) {
      const refused = here === 'deep' ? refusedAsk(event.data) : null;
      if (refused) send({ noah: NOAH_BRIDGE_TAG, type: 'answer', id: refused.id, result: { place: refused.place, state: 'failed', reason: 'blocked' } });
      return;
    }
    if (message.type === 'ready' && message.kind === here) {
      announce();
      void take(here);
    } else if (message.type === 'ask' && here === 'deep') {
      void ask(message.id, message.place, message.terms);
    }
  });
  // 橋が頁より先に読み込まれた時のために、読み込みの時にも 1 回知らせる。
  if (kindHere()) announce();
}
