'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { noahCardHref } from '@/lib/noah-project-view';
import { NoahPinMotion } from './noah-art-motion';
import styles from './noah-community-detail.module.css';

type State =
  | { status: 'idle' | 'loading' | 'error'; cards: readonly NoahAgentCard[] }
  | { status: 'ready'; cards: readonly NoahAgentCard[] };

/**
 * The shared related-agent rail for every public detail surface.
 * It uses the same canonical href builder as the cards that opened the detail.
 */
export default function NoahRelatedPublicAgents({ currentId }: { currentId: string }) {
  const section = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ status: 'idle', cards: [] });

  useEffect(() => {
    const target = section.current;
    if (!target || typeof IntersectionObserver !== 'function') return;
    const controller = new AbortController();
    let requested = false;
    const observer = new IntersectionObserver((entries) => {
      if (requested || !entries.some((entry) => entry.isIntersecting)) return;
      requested = true;
      observer.disconnect();
      setState({ status: 'loading', cards: [] });
      void fetch('/api/noah/pins', { signal: controller.signal, cache: 'no-store' })
        .then(async (response) => {
          const body = await response.json() as { items?: NoahAgentCard[] };
          if (!response.ok || !Array.isArray(body.items)) throw new Error();
          const seen = new Set<string>();
          const cards = body.items.filter((card) => {
            const id = card.feedbackId ?? card.id;
            const href = noahCardHref(card);
            if (!href?.startsWith('/noah/') || id === currentId || card.id === currentId || seen.has(id)) return false;
            seen.add(id);
            return true;
          }).slice(0, 7);
          if (!controller.signal.aborted) setState({ status: 'ready', cards });
        })
        .catch(() => { if (!controller.signal.aborted) setState({ status: 'error', cards: [] }); });
    }, { rootMargin: '240px 0px' });
    observer.observe(target);
    return () => { observer.disconnect(); controller.abort(); };
  }, [currentId]);

  return <div ref={section}>
    <h2>関連Agent</h2>
    {state.cards.map((card) => <Link
      key={card.feedbackId ?? card.id}
      className={styles.related}
      href={noahCardHref(card)!}
    >
      <span><NoahPinMotion id={card.id} name={card.name} summary={card.summary} /></span>
      <span><strong>{card.name}</strong><small>{card.provider}</small></span>
    </Link>)}
    {state.status === 'idle' || state.status === 'loading' ? <p className={styles.relatedEmpty}>関連する公開Agentを読み込んでいます。</p> : null}
    {state.status === 'error' ? <p className={styles.relatedEmpty}>関連Agentを読み込めませんでした。この詳細の使い方はそのまま読めます。</p> : null}
    {state.status === 'ready' && state.cards.length === 0 ? <p className={styles.relatedEmpty}>現在表示できる関連Agentはありません。</p> : null}
  </div>;
}
