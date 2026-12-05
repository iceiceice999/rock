'use client';
/**
 * スマホの全画面の並び（本人の指示 2026-12-04「スマホ画面で、ぱっと見エージェントたちが全画面でスワイプできる形」）。
 * 1 画面に 1 枚。上下に送ると、次の 1 枚にぴたりと止まる。左右は、今までと同じ（右 = 接続・頼む、左 = 見送る。2026-11-30）。
 * 見えている 1 枚と前後の 2 枚だけ中身を作る（動画と接続の部品を、並びの全部の枚数ぶん同時に動かさない）。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './noah-wish.module.css';

export type NoahDeckPage = { key: string; label: string; render: () => ReactNode };

export default function NoahDeck({ top, pages, end, onNearEnd, focusKey, shortTop = false }: {
  /** 1 枚目（願いの入口、または絞り込み）。 */
  top: ReactNode;
  pages: NoahDeckPage[];
  /** 最後の印（続きの読み込み・ここまでの知らせ）。 */
  end?: ReactNode;
  /** 残りが 3 枚より少なくなった時（続きを読む）。 */
  onNearEnd?: () => void;
  /** この値が変わったら、並びの 1 枚目（top の次）へ動く（絞り込みを変えた時）。 */
  focusKey?: string;
  /** 1 枚目が短い（絞り込みだけ）。画面の高さまで広げない。 */
  shortTop?: boolean;
}) {
  const deck = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const order = pages.map((page) => page.key).join('\n');
  const near = useRef(onNearEnd), total = useRef(pages.length);
  useEffect(() => { near.current = onNearEnd; total.current = pages.length; }, [onNearEnd, pages.length]);
  // 見出しの下から画面の下までを使う（見出しの高さは、端末の字の大きさで変わるので、測る）。
  useEffect(() => {
    const element = deck.current;
    if (!element) return;
    const place = () => {
      const header = element.closest('[data-noah-surface]')?.querySelector('header');
      element.style.setProperty('--deck-top', `${Math.max(0, Math.round(header?.getBoundingClientRect().bottom ?? 57))}px`);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);
  useEffect(() => {
    const element = deck.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = Number((entry.target as HTMLElement).dataset.deckIndex);
        setActive(index);
        // 残りが 3 枚より少なくなったら、続きを先に読む（最後の 1 枚で待たせない）。
        if (index >= total.current - 3) near.current?.();
      }
    }, { root: element, threshold: 0.55 });
    for (const page of element.querySelectorAll('[data-deck-index]')) observer.observe(page);
    return () => observer.disconnect();
  }, [order]);
  // 絞り込みを変えた時は、並びの 1 枚目へ戻す。一覧は後から届き、その時ブラウザは、前に止まっていた 1 枚を追いかけて止まり直す。
  // だから、本人が自分で動かすまでは、並びが入れ替わるたびに 1 枚目へ戻す。
  const first = useRef(true), pending = useRef(false);
  const toFirst = () => deck.current?.querySelector('[data-deck-index="0"]')?.scrollIntoView({ block: 'start' });
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    pending.current = true;
    toFirst();
  }, [focusKey]);
  useEffect(() => { if (pending.current) toFirst(); }, [order]);
  useEffect(() => {
    const element = deck.current;
    if (!element) return;
    const release = () => { pending.current = false; };
    for (const type of ['touchstart', 'wheel', 'keydown'] as const) element.addEventListener(type, release, { passive: true });
    return () => { for (const type of ['touchstart', 'wheel', 'keydown'] as const) element.removeEventListener(type, release); };
  }, []);
  return <div ref={deck} className={styles.deck} data-noah-deck="">
    <div className={styles.deckTop} data-deck-top="" data-short={shortTop ? '' : undefined}>{top}</div>
    {pages.map((page, index) => <div key={page.key} className={styles.deckPage} data-deck-index={index}>
      {Math.abs(index - active) <= 2 ? page.render() : <p className={styles.deckWait}>{page.label}</p>}
    </div>)}
    {end && <div className={styles.deckEnd}>{end}</div>}
  </div>;
}

/** 並びの 1 枚目（願いの入口の次）へ動く。 */
export function noahDeckBrowse() {
  document.querySelector('[data-noah-deck] [data-deck-index="0"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
