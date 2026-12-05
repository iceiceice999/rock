'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import type { ResearchPage } from '@/lib/noah-research-types';
import {
  COWAGENT_COMMUNITY_CARD,
  COWAGENT_ID,
  COWAGENT_TUTORIAL,
  noahCommunityAuthorHref,
  noahCommunityCard,
  noahCommunityCardHref,
} from '@/lib/noah-community';
import { useNoahLocale } from './noah-locale';
import { NoahPinMotion } from './noah-art-motion';
import styles from './noah-store-community.module.css';

const selectionKey = 'noah.community.featured-agent';

function Media({
  card,
  hero = false,
}: {
  card: NoahAgentCard;
  hero?: boolean;
}) {
  const { locale, t } = useNoahLocale();
  const video = useRef<HTMLVideoElement>(null);
  const source =
    card.id === COWAGENT_ID ? COWAGENT_TUTORIAL.video : card.pinVideo?.url;
  const captions =
    card.id === COWAGENT_ID ? COWAGENT_TUTORIAL.captions : undefined;
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    const playIfAllowed = () => {
      if (visible && !document.hidden && !reduced.matches)
        void element.play().catch(() => undefined);
      else element.pause();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        playIfAllowed();
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    document.addEventListener('visibilitychange', playIfAllowed);
    reduced.addEventListener('change', playIfAllowed);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', playIfAllowed);
      reduced.removeEventListener('change', playIfAllowed);
      element.pause();
    };
  }, [source]);
  return source ? (
    <video
      ref={video}
      className={styles.media}
      muted
      loop
      playsInline
      preload={hero ? 'metadata' : 'none'}
      poster={
        card.id === COWAGENT_ID
          ? COWAGENT_TUTORIAL.poster
          : card.pinVideo?.poster
      }
      aria-label={t('{title}の紹介', { title: card.name })}
    >
      <source src={source} type="video/mp4" />
      {captions && (
        <track
          kind="captions"
          src={captions}
          srcLang="ja"
          label={t('日本語字幕')}
          default={locale === 'ja'}
        />
      )}
    </video>
  ) : (
    <div className={styles.art}>
      <NoahPinMotion
        id={card.id}
        name={card.name}
        summary={card.summary}
        caption={locale === 'ja' ? card.summaryJa ?? card.summary : card.summary}
      />
    </div>
  );
}

function uniqueCards(cards: readonly NoahAgentCard[]) {
  const seen = new Set<string>();
  return cards.filter((card) => {
    const id = card.feedbackId ?? card.id;
    if (seen.has(id) || !card.name || !noahCommunityCardHref(card))
      return false;
    seen.add(id);
    return true;
  });
}

export default function NoahHomeCommunity({
  cards,
}: {
  cards?: readonly NoahAgentCard[];
}) {
  const { locale, t } = useNoahLocale();
  const [loaded, setLoaded] = useState<readonly NoahAgentCard[]>(cards ?? []);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    cards ? 'ready' : 'loading',
  );
  const merged = useMemo(
    () =>
      uniqueCards([
        COWAGENT_COMMUNITY_CARD,
        ...(cards ?? loaded).filter(
          (card) => (card.feedbackId ?? card.id) !== COWAGENT_ID,
        ),
      ]),
    [cards, loaded],
  );
  const featured = merged.slice(0, 3);
  const below = merged.filter((card) => !featured.includes(card)).slice(0, 8);
  const [selectedId, setSelectedId] = useState(COWAGENT_ID);
  const selected =
    featured.find((card) => (card.feedbackId ?? card.id) === selectedId) ??
    featured[0];

  useEffect(() => {
    const saved = sessionStorage.getItem(selectionKey);
    if (!saved) return;
    const frame = requestAnimationFrame(() => setSelectedId(saved));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (cards) return;
    const controller = new AbortController();
    async function load() {
      try {
        const pins = await fetch('/api/noah/pins', {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (pins.ok) {
          const value = (await pins.json()) as { items?: NoahAgentCard[] };
          if (value.items?.length) {
            setLoaded(value.items);
            setStatus('ready');
            return;
          }
        }
        const catalog = await fetch(
          '/api/noah/public-catalog?kind=agent&limit=12&order=recommended',
          { signal: controller.signal, cache: 'no-store' },
        );
        const value = (await catalog.json()) as ResearchPage & {
          error?: string;
        };
        if (!catalog.ok)
          throw new Error(value.error || 'Communityを読み込めません。');
        setLoaded(value.entries.map(noahCommunityCard));
        setStatus('ready');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }
    void load();
    return () => controller.abort();
  }, [cards]);

  function choose(id: string) {
    setSelectedId(id);
    sessionStorage.setItem(selectionKey, id);
  }
  if (!selected) return null;
  const href = noahCommunityCardHref(selected)!;
  const authorHref = noahCommunityAuthorHref(
    selected.sources?.find((source) => source.author)?.author,
  );
  return (
    <section
      className={styles.homeCommunity}
      aria-labelledby="noah-community-heading"
    >
      <header className={styles.sectionHeading}>
        <h2 id="noah-community-heading">{t('コミュニティの作品を探す')}</h2>
        <Link href="/noah/community">{t('すべて見る')}</Link>
      </header>
      <div className={styles.featured}>
        <Link
          className={styles.hero}
          href={href}
          aria-label={t('{title}の使い方を見る', { title: selected.name })}
        >
          <Media key={selected.id} card={selected} hero />
          <span className={styles.heroCopy}>
            <strong>{selected.name}</strong>
            <span>{locale === 'ja' ? selected.summaryJa ?? selected.summary : selected.summary}</span>
          </span>
        </Link>
        <aside className={styles.selection} aria-label={t('Noahのおすすめ')}>
          <p className={styles.selectedMark}>{t('Noahのおすすめ')}</p>
          <div className={styles.selectorList}>
            {featured.map((card) => {
              const id = card.feedbackId ?? card.id;
              return (
                <button
                  type="button"
                  key={id}
                  className={styles.selector}
                  aria-pressed={id === (selected.feedbackId ?? selected.id)}
                  onClick={() => choose(id)}
                >
                  <span className={styles.selectorMedia}>
                    <Media card={card} />
                  </span>
                  <span>
                    <strong>{card.name}</strong>
                    <small>{card.provider}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <div className={styles.featureActions}>
            <Link className={styles.watch} href={href}>
              {t('使い方を見る')}
            </Link>
            <span className={styles.author}>
              {t('作者')}{' '}
              {authorHref ? (
                <Link href={authorHref}>{selected.provider}</Link>
              ) : (
                selected.provider
              )}
            </span>
          </div>
        </aside>
      </div>
      {below.length > 0 ? (
        <div className={styles.projectGrid} aria-label={t('コミュニティのAgent')}>
          {below.map((card) => (
            <Link
              key={card.feedbackId ?? card.id}
              className={styles.projectCard}
              href={noahCommunityCardHref(card)!}
            >
              <span className={styles.projectMedia}>
                <Media card={card} />
              </span>
              <strong>{card.name}</strong>
              <small>{card.provider}</small>
            </Link>
          ))}
        </div>
      ) : status === 'loading' ? (
        <p className={styles.state} aria-live="polite">
          {t('公開Agentを読み込んでいます…')}
        </p>
      ) : status === 'error' ? (
        <p className={styles.state}>
          {t('追加の公開Agentを読み込めませんでした。CowAgentの詳細は開けます。')}
        </p>
      ) : (
        <p className={styles.state}>
          {t('この選集に追加できる公開Agentはまだありません。')}
        </p>
      )}
    </section>
  );
}
