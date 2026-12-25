'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { readNoahWorn, type NoahWornView } from '@/lib/noah-worn-character';
import { useNoahBrowserReady } from './noah-browser-ready';
import { NOAH_CHARACTERS_API } from './noah-character-view';

/** 着せた姿の読み置き。1 つの画面に絵がいくつあっても、入口を呼ぶのは 1 回（R-noah-character-09）。 */
const FRESH_MS = 60_000;
const listeners = new Set<() => void>();
let view: NoahWornView | null = null;
let readAt = 0;
/** 最後に読み始めた日（UTC）。日が変わると、今日のピースを引けるかの答えも変わる。 */
let readDay = '';
let turn = 0;
let reading: Promise<NoahWornView | null> | null = null;

/** 読む。force は、着せ替えた後など、古い答えを使わない時。読めない時は null（決まった担当の絵のまま）。 */
export function loadNoahWorn(force = false): Promise<NoahWornView | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const today = new Date().toISOString().slice(0, 10);
  const sameDay = readDay === today;
  if (!force && sameDay && reading) return reading;
  if (!force && sameDay && readAt && Date.now() - readAt < FRESH_MS) return Promise.resolve(view);
  const mine = ++turn;
  readDay = today;
  reading = (async () => {
    let next: NoahWornView | null = null, signedOut = false;
    try {
      const response = await fetch(`${NOAH_CHARACTERS_API}?view=worn`, { cache: 'no-store' });
      signedOut = response.status === 401;
      if (response.ok) next = readNoahWorn(await response.json());
    } catch { /* 決まった担当の絵のまま、仕事は続ける。 */ }
    // 後から始めた読み込みがある時は、古い答えで上書きしない。
    if (mine !== turn) return next;
    reading = null;
    view = next;
    // 本人の印がまだ無い答え（401）は、読み置きにしない。印ができた後に、もう一度読む。
    readAt = signedOut ? 0 : Date.now();
    listeners.forEach(listener => listener());
    return next;
  })();
  return reading;
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** 着せた姿の絵が出せなかった。どの画面でも、決まった担当の絵と名前に戻す（次に読み直した時に、もう一度出す）。 */
export function noahWornImageFailed(image: string): void {
  if (!view) return;
  view = { ...view, worn: Object.fromEntries(Object.entries(view.worn).filter(([, look]) => look.image !== image)) };
  listeners.forEach(listener => listener());
}

/** 本人が着せた姿。設定が閉じている時・サインインしていない時・読めない時は null。needed が false の時（着せる所の無い絵）は読まない。 */
export function useNoahWorn(needed = true): NoahWornView | null {
  const browserReady = useNoahBrowserReady();
  useEffect(() => { if (needed && browserReady) void loadNoahWorn(); }, [needed, browserReady]);
  return useSyncExternalStore(subscribe, () => view, () => null);
}
