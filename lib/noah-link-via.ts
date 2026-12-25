/**
 * リンクのページ（/u/<名前>）から来た印（`via=u_<名前>`）を、この tab の中だけに持つ（W-eve-link-page-1）。
 * 試行の札（components/noah-trial-entry.tsx の noah-trial-via）とは、別の名前・別の形で持つ。混ざらない。
 * 印は、開いた Agent と一緒に持つ。ほかの Agent への依頼には使わない。24 時間（候補）で消える。最初の依頼が受け付けられたら捨てる。
 * 別の Agent の詳細へ移ったら、元の Agent へ戻っても使わない（仮の決め。少なく数える側）。
 * 使った人の名前・番号は持たない。サーバーは、この印を信じずに確かめる（lib/noah-link-use.ts）。
 */
import { noahLinkViaValue, parseNoahLinkVia } from './noah-link-page.ts';

export const NOAH_LINK_VIA_HEADER = 'X-Noah-Link-Via';
/** 印を持つ時間（候補）。 */
export const NOAH_LINK_VIA_TTL_MS = 24 * 60 * 60 * 1000;
const KEY = 'noah-link-via';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** used は、この印をもう使わない印（依頼が受け付けられた・別の Agent へ移った）。同じ印で開き直しても、次の依頼には付けない。 */
type Held = { via: string; agentId: string; manifestSha256: string; at: number; used?: true };
/** 依頼する Agent。画面が知っている方の番号で指す（Agent の番号か、その版の番号）。 */
export type NoahLinkViaTarget = { agentId: string } | { manifestSha256: string };

function tabStore(): Store | null {
  try { return window.sessionStorage; } catch { return null; }
}

function held(store: Store, now: number): Held | null {
  try {
    const value = JSON.parse(store.getItem(KEY) ?? 'null') as Partial<Held> | null;
    if (!value || typeof value !== 'object' || !parseNoahLinkVia(value.via) || typeof value.agentId !== 'string'
      || typeof value.manifestSha256 !== 'string' || typeof value.at !== 'number') return null;
    return value.at <= now && now - value.at < NOAH_LINK_VIA_TTL_MS ? value as Held : null;
  } catch { return null; }
}

/** Agent の詳細を、印つきの住所で開いた時に持つ。印でない `via`（試行の札など）では持たない。別の Agent の印を持っていたら、使わない物にする。 */
export function rememberNoahLinkVia(via: unknown, agent: { agentId: string; manifestSha256: string }, now = Date.now(), store = tabStore()) {
  const handle = parseNoahLinkVia(via);
  if (!store) return false;
  if (!handle) {
    const other = held(store, now);
    if (other && !other.used && other.agentId !== agent.agentId) forgetNoahLinkVia(now, store);
    return false;
  }
  // 同じ印で同じ Agent を開き直しても、時間は延びない。もう使った印も、入れ直さない（数えるのは最初の依頼だけ）。
  const before = held(store, now);
  if (before && before.via === via && before.agentId === agent.agentId && before.manifestSha256 === agent.manifestSha256) return true;
  try {
    store.setItem(KEY, JSON.stringify({ via: noahLinkViaValue(handle), agentId: agent.agentId, manifestSha256: agent.manifestSha256, at: now } satisfies Held));
    return true;
  } catch { return false; }
}

/** この Agent への依頼に付ける見出し。印が無い・ほかの Agent の印・24 時間を過ぎた時は空。 */
export function noahLinkViaHeaders(target: NoahLinkViaTarget, now = Date.now(), store = tabStore()): Record<string, string> {
  const value = store && held(store, now);
  if (!value || value.used) return {};
  const same = 'agentId' in target ? value.agentId === target.agentId : value.manifestSha256 === target.manifestSha256;
  return same ? { [NOAH_LINK_VIA_HEADER]: value.via } : {};
}

/**
 * 印を付けた依頼が受け付けられた後（次の依頼は「最初の依頼」ではない）と、別の Agent へ移った時に呼ぶ。
 * 印を「使った」として残す。同じ印の付いた住所を開き直しても、24 時間（候補）は次の依頼に付けない。残せない時は捨てる。
 */
export function forgetNoahLinkVia(now = Date.now(), store = tabStore()) {
  if (!store) return;
  try {
    const value = held(store, now);
    if (value) store.setItem(KEY, JSON.stringify({ ...value, used: true } satisfies Held));
    else store.removeItem(KEY);
  } catch {
    try { store.removeItem(KEY); } catch { /* 残っても、24 時間で使わなくなる。 */ }
  }
}
