/**
 * リンクのページ（/u/<名前>）から来た印（`via=u_<名前>`）を、この tab の中だけに持つ（W-eve-link-page-1）。
 * 試行の札（components/noah-trial-entry.tsx の noah-trial-via）とは、別の名前・別の形で持つ。混ざらない。
 * 印は、開いた Agent と一緒に持つ。ほかの Agent への依頼には使わない。24 時間（候補）で消える。最初の依頼が受け付けられたら捨てる。
 * 使った人の名前・番号は持たない。サーバーは、この印を信じずに確かめる（lib/noah-link-use.ts）。
 */
import { noahLinkViaValue, parseNoahLinkVia } from './noah-link-page.ts';

export const NOAH_LINK_VIA_HEADER = 'X-Noah-Link-Via';
/** 印を持つ時間（候補）。 */
export const NOAH_LINK_VIA_TTL_MS = 24 * 60 * 60 * 1000;
const KEY = 'noah-link-via';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Held = { via: string; agentId: string; manifestSha256: string; at: number };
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

/** Agent の詳細を、印つきの住所で開いた時に持つ。印でない `via`（試行の札など）では、何もしない。 */
export function rememberNoahLinkVia(via: unknown, agent: { agentId: string; manifestSha256: string }, now = Date.now(), store = tabStore()) {
  const handle = parseNoahLinkVia(via);
  if (!handle || !store) return false;
  // 同じ印で同じ Agent を開き直しても、時間は延びない。
  const before = held(store, now);
  if (before?.via === via && before.agentId === agent.agentId && before.manifestSha256 === agent.manifestSha256) return true;
  try {
    store.setItem(KEY, JSON.stringify({ via: noahLinkViaValue(handle), agentId: agent.agentId, manifestSha256: agent.manifestSha256, at: now } satisfies Held));
    return true;
  } catch { return false; }
}

/** この Agent への依頼に付ける見出し。印が無い・ほかの Agent の印・24 時間を過ぎた時は空。 */
export function noahLinkViaHeaders(target: NoahLinkViaTarget, now = Date.now(), store = tabStore()): Record<string, string> {
  const value = store && held(store, now);
  if (!value) return {};
  const same = 'agentId' in target ? value.agentId === target.agentId : value.manifestSha256 === target.manifestSha256;
  return same ? { [NOAH_LINK_VIA_HEADER]: value.via } : {};
}

/** 印を付けた依頼が受け付けられた後に捨てる（次の依頼は「最初の依頼」ではない）。 */
export function forgetNoahLinkVia(store = tabStore()) {
  try { store?.removeItem(KEY); } catch { /* 残っても、24 時間で使わなくなる。 */ }
}
