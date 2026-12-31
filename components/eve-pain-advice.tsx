'use client';
/* oxlint-disable next/no-html-link-for-pages -- 相談の画面のほかの行き先と同じく、ふつうのリンクで開く。 */
import { useEffect, useRef, useState } from 'react';
import type { EvePainRouteView } from '@/lib/eve-pain-advice';
import type { EveLocalMessage } from '@/lib/eve-chat-local';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

/** 型を決める部品の読み込みも含めて、待つのはここまで（候補。lib/eve-pain-advice.ts の EVE_PAIN_ADVICE_MS と同じ値）。 */
const WAIT_MS = 2_000;

/**
 * 設計ができた時（作る前）に、負の台帳を 1 回引く（W-noah-data-commons-5）。
 * ask は、2 秒以内に必ず終わり、失敗しない。同じ設計・同じ型では、2 回引かない。
 */
export function useEvePainAdvice(messages: readonly EveLocalMessage[] | undefined, canSearch: () => boolean) {
  const { locale } = useNoahLocale();
  const [found, setFound] = useState<{ design: string; route: EvePainRouteView } | null>(null);
  const byDesign = useRef(new Map<string, Promise<void>>());
  const byWant = useRef(new Map<string, Promise<EvePainRouteView | null>>());
  async function look(texts: string[]) {
    const lib = await import('@/lib/eve-pain-advice');
    if (!canSearch()) return null;
    const want = lib.evePainWant(texts, locale);
    if (!want) return null;
    const known = byWant.current.get(want) ?? lib.evePainAdvice(want, { fetch: (url, init) => fetch(url, init) }).then(advice => lib.evePainRouteView(advice));
    byWant.current.set(want, known);
    return known;
  }
  function ask(all: readonly EveLocalMessage[], design: string): Promise<void> {
    const before = byDesign.current.get(design);
    if (before) return before;
    const at = all.findIndex(message => message.id === design), plan = all[at]?.plan;
    if (!plan) return Promise.resolve();
    // 初めに言った困りごとから順に見る。本人の言葉が無い時（読み込んだ設計）は、設計の説明を見る。
    const texts = [...all.slice(0, at).filter(message => message.role === 'user').map(message => message.content), plan.summary];
    const run = (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), WAIT_MS); });
      const route = await Promise.race([look(texts).catch(() => null), late]);
      clearTimeout(timer);
      if (route) setFound({ design, route });
    })();
    byDesign.current.set(design, run);
    return run;
  }
  const latest = messages?.findLast(message => message.plan)?.id;
  useEffect(() => {
    if (messages && latest) void ask(messages, latest);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 新しい設計ができた時に 1 回だけ引く。
  }, [latest]);
  return { ask, routeFor: (design: string) => (design === latest && found?.design === design ? found.route : null) };
}

/** 作る前の 1 つの知らせ。押さなければ、下のボタンや自動の流れで、そのまま作る。 */
export function EvePainAdviceNote({ route }: { route: EvePainRouteView | null }) {
  const { t } = useNoahLocale();
  if (!route) return null;
  return <aside className={styles.next} data-eve-pain-advice="">
    {route.name && <strong>{route.name}</strong>}
    <p>{t('この道で消えた人が {count} 人います。先に試しますか', { count: route.people })}</p>
    <a className={styles.personalLink} href={route.href}>{t('先に試す')}</a>
    <p className={styles.note}>{t('押さなければ、そのまま作れます。')}</p>
  </aside>;
}
