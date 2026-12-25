'use client';
/**
 * 画面の時代（lib/noah-era.ts）を殻に渡す。切り替えが開いているか（splitOpen）と、有料か（paid）は、サーバーの外枠（app/noah/layout.tsx）が渡す。
 * 渡されていない所（Noah の外の入口・画面の試験）は、閉じていて、全員 2027（今の画面）。
 */
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { noahEra, NOAH_ERA_STORAGE_KEY, parseNoahEra, type NoahEra } from '@/lib/noah-era';
import { createNoahStillVideos } from './noah-era-still';

const NoahEraOptions = createContext<{ splitOpen: boolean; paid: boolean }>({ splitOpen: false, paid: false });
export function NoahEraProvider({ splitOpen, paid, children }: { splitOpen: boolean; paid: boolean; children: ReactNode }) {
  return <NoahEraOptions.Provider value={{ splitOpen, paid }}>{children}</NoahEraOptions.Provider>;
}
function savedEra(): string | null {
  try { return sessionStorage.getItem(NOAH_ERA_STORAGE_KEY); } catch { return null; }
}
/** 今の時代。?era= で選んだ値は sessionStorage に入れ、同じタブの中では、ページを移っても続く。 */
export function useNoahEra(param: string | null): NoahEra {
  const options = useContext(NoahEraOptions);
  const chosen = parseNoahEra(param);
  useEffect(() => {
    if (!chosen) return;
    try { sessionStorage.setItem(NOAH_ERA_STORAGE_KEY, chosen); } catch { /* 保存できなくても、この画面では選んだ値を使う。 */ }
  }, [chosen]);
  // 最初の描画（サーバーと同じ）では保存先を読まない。描いた後に読み直す（その前の印は、html の data-noah-era が先に付けている）。
  const saved = useSyncExternalStore(() => () => {}, savedEra, () => null);
  return noahEra({ param, saved, ...options });
}

/**
 * 昭和の画面では、動画を自動で再生しない（作業票 280 の 2.2）。
 * 自分で動く動画（controls の無い、飾りの動画。autoPlay の属性・見えたら play() する部品のどちらも）は、殻（[data-era="showa"]）の中で再生が始まったら止める。
 * 本人が押して見る動画（controls が有る）は、止めない（機能を消さない）。play は泡立たないので、捕まえる側（capture）で聞く。
 * 止めた動画には、表紙の 1 枚目の絵を出す（R-noah-home-11。止め方は components/noah-era-still.ts。絵がまだ無い動画は、1 枚目が読めた所で止める）。
 */
export function useNoahEraStillVideos(era: NoahEra) {
  useEffect(() => {
    if (era !== 'showa') return;
    const still = (target: EventTarget | null): target is HTMLVideoElement => target instanceof HTMLVideoElement && !target.controls && !!target.closest('[data-era="showa"]');
    const videos = createNoahStillVideos();
    const stop = (event: Event) => { if (still(event.target)) videos.hold(event.target); };
    document.querySelectorAll('video').forEach((video) => { if (still(video)) videos.hold(video); });
    document.addEventListener('play', stop, true);
    return () => { document.removeEventListener('play', stop, true); videos.clear(); };
  }, [era]);
}
