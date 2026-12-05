'use client';
/**
 * スマホの幅か（600px まで）。ホームは、この幅の時だけ 1 画面に 1 枚の並び（components/noah-deck.tsx）にする。
 * 並びを決める components/noah-pin-home.tsx と、パッケージの列（task 126 の 3.2）の置き場所を決める components/noah-home.tsx が、
 * 同じ値を使う（片方だけが並びに変わると、列が並びの下に隠れる）。サーバーで作る時は、スマホでないとして作る。
 */
import { useSyncExternalStore } from 'react';

const query = '(max-width: 600px)';
const read = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
function watch(notify: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const media = window.matchMedia(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

export function useNoahPhone(): boolean {
  return useSyncExternalStore(watch, read, () => false);
}
