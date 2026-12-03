'use client';
/**
 * 打っている途中の語で、ホームの一覧をその場で絞る（ページを読み直さない）。
 * 頭の検索欄（noah-shell）が語を知らせ、ホーム（noah-home）が受け取る。URL は、Enter で送った時にだけ変わる（今までどおり）。
 * URL の語が変わったら、URL の語に戻る（戻る・進む・検索条件をクリア）。
 */
import { useEffect, useState } from 'react';

export const NOAH_LIVE_SEARCH = 'noah:live-search';
export const NOAH_LIVE_SEARCH_DELAY = 300;

export function announceNoahSearch(value: string) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent(NOAH_LIVE_SEARCH, { detail: value.slice(0, 200) }));
}

/** 1 文字だけの語では探さない（当たりすぎる）。空にしたら、元の並びに戻す。 */
export const noahLiveSearchWord = (value: string): string | null => {
  const word = value.trim().slice(0, 200);
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)).length === 1 ? null : word;
};

export function useNoahLiveSearch(urlQuery: string): string {
  const [live, setLive] = useState<{ from: string; value: string } | null>(null);
  useEffect(() => {
    if (typeof window.addEventListener !== 'function') return;
    const listen = (event: Event) => {
      const value = (event as CustomEvent<unknown>).detail;
      if (typeof value === 'string') setLive({ from: urlQuery, value });
    };
    window.addEventListener(NOAH_LIVE_SEARCH, listen);
    return () => window.removeEventListener(NOAH_LIVE_SEARCH, listen);
  }, [urlQuery]);
  return live && live.from === urlQuery ? live.value : urlQuery;
}
