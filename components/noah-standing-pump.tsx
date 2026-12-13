'use client';
/**
 * 続けて任せる Agent を、Noah を開いている間だけ進める部品（作業票 290・仕様書 8.3）。何も描かない。
 * この端末の印（localStorage の noah.standing.on。値は ownerScope）がある時だけ動く。印が無い時は、通信を 1 回もしない。
 * 印は、noah-standing.tsx と noah-standing-inbox.tsx が、on の Agent がある時に書き、無くなった時に消す。
 */
import { useEffect } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';

/** この端末の印の名前。値は、続けて任せている本人の ownerScope。 */
export const NOAH_STANDING_FLAG = 'noah.standing.on';
/** 「進めて」を送る間隔（仕様書 8.3 の 60 秒。サーバーは pumpMinMs より短い間隔を、何もしないで返す）。 */
const PUMP_EVERY_MS = 60_000;

/** 印を読む（読めない端末では、無い物として扱う）。 */
export function readStandingFlag(): string | null {
  try { return window.localStorage?.getItem(NOAH_STANDING_FLAG) ?? null; } catch { return null; }
}
/** 印を書く・消す。agents は、その本人の Agent の全部か（全部の時だけ、0 になった時に消す）。 */
export function noteStandingFlag(view: { ownerScope: string; agents: { state: string }[] }, all: boolean) {
  try {
    const store = window.localStorage;
    if (!store) return;
    if (view.agents.some(agent => agent.state === 'on')) store.setItem(NOAH_STANDING_FLAG, view.ownerScope);
    else if (all) store.removeItem(NOAH_STANDING_FLAG);
  } catch { /* 印は、この端末の便利のためだけ。書けなくても画面は動く。 */ }
}
function clearStandingFlag() {
  try { window.localStorage?.removeItem(NOAH_STANDING_FLAG); } catch { /* 同上 */ }
}

export default function NoahStandingPump() {
  useEffect(() => {
    let busy = false;
    const beat = async () => {
      const ownerScope = readStandingFlag();
      if (!ownerScope || busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const response = await fetch('/api/noah/standing', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
          body: JSON.stringify({ action: 'pump' }),
          signal: AbortSignal.timeout(20_000),
        });
        // 401（本人でない）・404（開いていない）・409（印の本人と今の本人が違う）は、印を消して止まる。
        if ([401, 404, 409].includes(response.status)) { clearStandingFlag(); return; }
        if (!response.ok) return;
        const view = await response.json() as { agents?: { state?: string }[] };
        if (!Array.isArray(view.agents) || !view.agents.some(agent => agent?.state === 'on')) clearStandingFlag();
      } catch { /* 次の回に、もう一度。 */ } finally { busy = false; }
    };
    const first = setTimeout(() => void beat(), 0);
    const every = setInterval(() => void beat(), PUMP_EVERY_MS);
    return () => { clearTimeout(first); clearInterval(every); };
  }, []);
  return null;
}
