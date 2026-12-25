'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { readNoahWorn, type NoahWornView } from '@/lib/noah-worn-character';
import { NOAH_CHARACTERS_API } from './noah-character-view';

/** 着せた姿の読み置き。1 つの画面に絵がいくつあっても、入口を呼ぶのは 1 回（R-noah-character-09）。 */
const FRESH_MS = 60_000;
const listeners = new Set<() => void>();
let view: NoahWornView | null = null;
let readAt = 0;
let reading: Promise<NoahWornView | null> | null = null;

/** 読む。force は、着せ替えた後など、古い答えを使わない時。読めない時は null（決まった担当の絵のまま）。 */
export function loadNoahWorn(force = false): Promise<NoahWornView | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (!force && reading) return reading;
  if (!force && readAt && Date.now() - readAt < FRESH_MS) return Promise.resolve(view);
  const request = (async () => {
    let next: NoahWornView | null = null;
    try {
      const response = await fetch(`${NOAH_CHARACTERS_API}?view=worn`, { cache: 'no-store' });
      if (response.ok) next = readNoahWorn(await response.json());
    } catch { /* 決まった担当の絵のまま、仕事は続ける。 */ }
    // 後から始めた読み込みがある時は、古い答えで上書きしない。
    if (reading !== request) return next;
    reading = null;
    view = next;
    readAt = Date.now();
    listeners.forEach(listener => listener());
    return next;
  })();
  reading = request;
  return request;
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** 本人が着せた姿。設定が閉じている時・サインインしていない時・読めない時は null。 */
export function useNoahWorn(): NoahWornView | null {
  useEffect(() => { void loadNoahWorn(); }, []);
  return useSyncExternalStore(subscribe, () => view, () => null);
}
