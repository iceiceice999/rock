'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import {
  noahContestDateLabel,
  noahContestPhase,
  noahContests,
  noahText,
} from '@/lib/noah-editorial';
import type { ResearchPage } from '@/lib/noah-research-types';
import type { SkySocialPost, SkySocialState } from '@/lib/sky-social';
import {
  COWAGENT_COMMUNITY_CARD,
  COWAGENT_ID,
  COWAGENT_TUTORIAL,
  NOAH_COMMUNITY_NAV,
  type NoahCommunityNavId,
  noahCommunityAuthorHref,
  noahCommunityCard,
  noahCommunityCardHref,
  noahCommunityTab,
  noahCommunityTabHref,
} from '@/lib/noah-community';
import { NoahText, useNoahLocale } from './noah-locale';
import styles from './noah-community.module.css';

export type NoahCommunityView = 'community' | 'rooms' | 'room';
type CatalogState = {
  status: 'loading' | 'ready' | 'empty' | 'error';
  cards: NoahAgentCard[];
  error?: string;
};
type SocialState = {
  status: 'idle' | 'loading' | 'ready' | 'permission' | 'error';
  value: SkySocialState | null;
  error?: string;
};

function cardKey(card: NoahAgentCard) {
  return card.feedbackId ?? card.id;
}
function distinct(cards: readonly NoahAgentCard[]) {
  const ids = new Set<string>();
  return cards.filter((card) => {
    const id = cardKey(card);
    if (ids.has(id) || !noahCommunityCardHref(card)) return false;
    ids.add(id);
    return true;
  });
}

function CommunityNav({ current }: { current: NoahCommunityNavId }) {
  const { t } = useNoahLocale();
  const params = useSearchParams();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = nav.current;
    const active = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !active) return;
    const left = active.offsetLeft - bar.scrollLeft;
    if (left < 0 || left + active.offsetWidth > bar.clientWidth) {
      bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
    }
  }, [current]);
  return (
    <nav ref={nav} className={styles.nav} aria-label={t('コミュニティ')}>
      {NOAH_COMMUNITY_NAV.map((item) => (
        <Link
          key={item.id}
          href={'href' in item ? item.href : noahCommunityTabHref(item.id, params)}
          aria-current={item.id === current ? 'page' : undefined}
        >
          {t(item.label)}
        </Link>
      ))}
    </nav>
  );
}

function ProjectVisual({ card, hero = false }: { card: NoahAgentCard; hero?: boolean }) {
  const { locale, t } = useNoahLocale();
  const marketplace = card.marketplace?.cover;
  const video =
    card.id === COWAGENT_ID
      ? COWAGENT_TUTORIAL.video
      : card.pinVideo?.url ??
        (marketplace?.type.startsWith('video/') ? marketplace.url : undefined);
  const poster =
    card.id === COWAGENT_ID
      ? COWAGENT_TUTORIAL.poster
      : card.pinVideo?.poster;
  const image =
    !video && marketplace?.type.startsWith('image/')
      ? marketplace.url
      : undefined;
  return video ? (
    <video muted loop playsInline preload={hero ? 'metadata' : 'none'} poster={poster}>
      <source src={video} type={marketplace?.type.startsWith('video/') ? marketplace.type : 'video/mp4'} />
      {card.id === COWAGENT_ID && (
        <track
          kind="captions"
          src={COWAGENT_TUTORIAL.captions}
          srcLang="ja"
          label={t('日本語字幕')}
          default={locale === 'ja'}
        />
      )}
    </video>
  ) : image ? (
    // The catalog has already restricted marketplace covers to image media.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" loading={hero ? 'eager' : 'lazy'} />
  ) : (
    <span className={styles.mediaFallback}>
      <span>{t('プレビュー未登録')}</span>
      <small>{t('実在する公開Agentのメディアは未登録です')}</small>
    </span>
  );
}

function CommunityShowcase({ cards }: { cards: readonly NoahAgentCard[] }) {
  const { locale, t } = useNoahLocale();
  const featured = cards.slice(0, 5);
  const [active, setActive] = useState(0);
  const touchStart = useRef<number | null>(null);
  const count = featured.length;
  const activeIndex = count ? Math.min(active, count - 1) : 0;
  const select = (next: number) => {
    if (count < 2) return;
    setActive((next + count) % count);
  };
  if (!featured.length) return null;
  const positions = count === 1
    ? [{ index: 0, position: 'active' as const }]
    : [
        { index: (activeIndex - 1 + count) % count, position: 'previous' as const },
        { index: activeIndex, position: 'active' as const },
        { index: (activeIndex + 1) % count, position: 'next' as const },
      ];
  const current = featured[activeIndex] ?? featured[0];
  return (
    <section
      className={styles.showcase}
      aria-roledescription="carousel"
      aria-label={t('注目の公開Agent')}
    >
      <p className={styles.showcaseEyebrow}>COMMUNITY SHOWCASE</p>
      <div className={styles.showcaseStage}>
        {positions.map(({ index, position }) => {
          const card = featured[index];
          const isActive = position === 'active';
          return (
            <article
              key={`${position}-${cardKey(card)}`}
              className={styles.showcaseCard}
              data-position={position}
              aria-hidden={!isActive}
            >
              <Link
                href={noahCommunityCardHref(card)!}
                tabIndex={isActive ? 0 : -1}
                aria-label={t('{title}の使い方を見る', { title: card.name })}
                onKeyDown={(event) => {
                  if (!isActive) return;
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    select(activeIndex - 1);
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    select(activeIndex + 1);
                  } else if (event.key === 'Home') {
                    event.preventDefault();
                    setActive(0);
                  } else if (event.key === 'End') {
                    event.preventDefault();
                    setActive(count - 1);
                  }
                }}
                onTouchStart={(event) => {
                  if (isActive)
                    touchStart.current = event.changedTouches[0]?.clientX ?? null;
                }}
                onTouchEnd={(event) => {
                  if (!isActive) return;
                  const start = touchStart.current;
                  const end = event.changedTouches[0]?.clientX;
                  touchStart.current = null;
                  if (
                    start === null ||
                    end === undefined ||
                    Math.abs(end - start) < 42
                  )
                    return;
                  event.preventDefault();
                  select(activeIndex + (end < start ? 1 : -1));
                }}
              >
                <span className={styles.showcaseMedia}>
                  <ProjectVisual card={card} hero />
                </span>
                <span className={styles.showcaseShade} aria-hidden="true" />
                <span className={styles.showcaseCopy}>
                  <small>{card.provider}</small>
                  <strong>{card.name}</strong>
                  <span>{locale === 'ja' ? card.summaryJa ?? card.summary : card.summary}</span>
                </span>
              </Link>
            </article>
          );
        })}
      </div>
      <button
        type="button"
        className={styles.showcasePrevious}
        onClick={() => select(activeIndex - 1)}
        disabled={count < 2}
        aria-label={t('前のAgent')}
      >
        ←
      </button>
      <button
        type="button"
        className={styles.showcaseNext}
        onClick={() => select(activeIndex + 1)}
        disabled={count < 2}
        aria-label={t('次のAgent')}
      >
        →
      </button>
      <p className={styles.showcasePosition} aria-live="polite">
        {current.name} · {activeIndex + 1}/{count}
      </p>
    </section>
  );
}

function CommunityContests() {
  const { locale, t } = useNoahLocale();
  const contests = noahContests();
  if (!contests.length) return null;
  const featured = contests.find((contest) => contest.featured) ?? contests[0];
  return (
    <>
      <section className={styles.block}>
        <header>
          <h2>{t('コンテスト')}</h2>
          <Link href="/noah/contests">{t('すべて見る')}</Link>
        </header>
        <article className={styles.contestFeature}>
          <Link href={`/noah/contests/${featured.slug}`} className={styles.contestVisual}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={featured.cover} alt="" loading="lazy" />
          </Link>
          <div>
            <span>{t(noahContestPhase(featured) === 'planning' ? '準備中 · 応募受付前' : '公開中')}</span>
            <h3>{noahText(featured.title, locale)}</h3>
            <p>{noahText(featured.summary, locale)}</p>
            <Link href={`/noah/contests/${featured.slug}`}>{t('企画の状態を見る')}</Link>
          </div>
        </article>
      </section>
      <section className={styles.block}>
        <header>
          <h2>{t('今週の企画')}</h2>
          <Link href="/noah/contests">{t('すべて見る')}</Link>
        </header>
        <div className={styles.challengeList}>
          {contests.map((contest) => (
            <Link href={`/noah/contests/${contest.slug}`} key={contest.id}>
              <span>{noahText(contest.theme, locale)}</span>
              <small>{contest.openAt && contest.closesAt ? noahContestDateLabel(contest, locale) : t('日程未定')}</small>
              <strong>{t(noahContestPhase(contest) === 'planning' ? '提供準備中' : '詳細')}</strong>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

function ProjectCards({
  cards,
  empty = '公開中のAgentはまだありません。',
}: {
  cards: readonly NoahAgentCard[];
  empty?: string;
}) {
  const { locale } = useNoahLocale();
  return cards.length ? (
    <div className={styles.projects}>
      {cards.map((card) => (
        <article key={cardKey(card)} className={styles.project}>
          <Link
            href={noahCommunityCardHref(card)!}
            className={styles.projectVisual}
          >
            <ProjectVisual card={card} />
          </Link>
          <div className={styles.projectCopy}>
            <Link href={noahCommunityCardHref(card)!}>
              <strong>{card.name}</strong>
            </Link>
            <span>{card.provider}</span>
            <p>{locale === 'ja' ? card.summaryJa ?? card.summary : card.summary}</p>
          </div>
        </article>
      ))}
    </div>
  ) : (
    <EmptyState>{empty}</EmptyState>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  const { t } = useNoahLocale();
  return (
    <div className={styles.empty}>
      <p>{typeof children === 'string' ? t(children.trim()) : children}</p>
      <Link href={noahCommunityTabHref('projects')}>{t('公開Agentを見る')}</Link>
    </div>
  );
}

function SocialPost({
  post,
  cards,
}: {
  post: SkySocialPost;
  cards: readonly NoahAgentCard[];
}) {
  const { locale, t } = useNoahLocale();
  const linked =
    post.attachment?.kind === 'agent'
      ? cards.find(
          (card) =>
            cardKey(card) === post.attachment?.resource ||
            card.id === post.attachment?.resource,
        )
      : undefined;
  return (
    <article className={styles.post}>
      <header>
        <span className={styles.avatar} aria-hidden="true">
          {Array.from(post.author.name)[0] ?? 'N'}
        </span>
        <div>
          <strong>{post.author.name}</strong>
          {post.community && <span>{post.community.name}</span>}
        </div>
        <time dateTime={new Date(post.createdAt).toISOString()}>
          {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
            post.createdAt,
          )}
        </time>
      </header>
      <p>{post.content}</p>
      {linked && (
        <Link
          className={styles.inlineAgent}
          href={noahCommunityCardHref(linked)!}
        >
          {t('{name}を見る', { name: linked.name })}
        </Link>
      )}
    </article>
  );
}

function Rooms({
  social,
  compact = false,
}: {
  social: SocialState;
  compact?: boolean;
}) {
  const { t } = useNoahLocale();
  if (social.status === 'idle' || social.status === 'loading')
    return <p className={styles.status}>{t('ルームを読み込んでいます…')}</p>;
  if (social.status === 'error')
    return (
      <div role="alert" className={styles.error}>
        {t(social.error ?? 'Communityを読み込めません。')}
      </div>
    );
  if (!social.value?.profile)
    return (
      <div className={styles.permission}>
        <h2><NoahText text={"ルームは参加状態に合わせて表示されます"} /></h2>
        <p>{t('サインインすると、参加中の実在するルームと閲覧権限を確認できます。匿名の状態で参加者用投稿は表示しません。')}</p>
      </div>
    );
  const rooms = social.value.communities;
  if (!rooms.length)
    return <EmptyState>参加中のルームはまだありません。</EmptyState>;
  return (
    <div className={compact ? styles.roomPreview : styles.rooms}>
      {rooms.slice(0, compact ? 2 : undefined).map((room) => (
        <article key={room.id} className={styles.room}>
          <p className={styles.roomState}>
            {t(room.member ? '参加中' : '閲覧のみ')} ·{' '}
            {t(room.unlocked ? '閲覧可能' : '専用鍵が必要')}
          </p>
          <h3>{room.name}</h3>
          <p>{room.description || t('このルームの公開説明はまだありません。')}</p>
          <Link href={`/noah/community/rooms/${room.id}`}>{t('ルームを開く')}</Link>
        </article>
      ))}
    </div>
  );
}

function RoomDetail({
  roomId,
  social,
  cards,
}: {
  roomId: string;
  social: SocialState;
  cards: readonly NoahAgentCard[];
}) {
  const { t } = useNoahLocale();
  if (social.status === 'idle' || social.status === 'loading')
    return <p className={styles.status}>{t('ルームを読み込んでいます…')}</p>;
  if (social.status === 'permission')
    return (
      <div className={styles.permission}>
        <h1>{t('このルームには専用鍵が必要です')}</h1>
        <p>{t(social.error ?? '閲覧権限を確認できません。')}</p>
        <Link href="/noah/community/rooms">{t('ルーム一覧へ戻る')}</Link>
      </div>
    );
  if (social.status === 'error')
    return (
      <div role="alert" className={styles.error}>
        {t(social.error ?? 'Communityを読み込めません。')}
      </div>
    );
  const room = social.value?.communities.find((item) => item.id === roomId);
  if (!social.value?.profile)
    return (
      <div className={styles.permission}>
        <h1>{t('参加状態を確認できません')}</h1>
        <p>{t('サインインしてからこのルームを開いてください。')}</p>
      </div>
    );
  if (!room)
    return (
      <EmptyState>
        このルームは公開停止、退出済み、または見つかりません。
      </EmptyState>
    );
  const posts = social.value.posts.filter(
    (post) => post.community?.id === roomId,
  );
  return (
    <>
      <header className={styles.roomHero}>
        <Link href="/noah/community/rooms">{t('ルーム')}</Link>
        <h1>{room.name}</h1>
        <p>{room.description || t('このルームの公開説明はまだありません。')}</p>
        <dl>
          <div>
            <dt>{t('参加')}</dt>
            <dd>{t(room.member ? '参加中' : '未参加')}</dd>
          </div>
          <div>
            <dt>{t('閲覧')}</dt>
            <dd>{t(room.unlocked ? '専用鍵を確認済み' : '専用鍵が必要')}</dd>
          </div>
        </dl>
      </header>
      <div className={styles.roomColumns}>
        <aside>
          <h2>{t('ルール')}</h2>
          <p>{room.rules || t('公開されたルールはありません。')}</p>
        </aside>
        <section aria-labelledby="room-posts">
          <h2 id="room-posts"><NoahText text={"投稿"} /></h2>
          {posts.length ? (
            posts.map((post) => (
              <SocialPost key={post.id} post={post} cards={cards} />
            ))
          ) : (
            <EmptyState>公開された投稿はまだありません。</EmptyState>
          )}
        </section>
        <aside>
          <h2>{t('関連Agent')}</h2>
          <ProjectCards cards={cards.slice(0, 2)} />
        </aside>
      </div>
    </>
  );
}

export default function NoahCommunity({
  view: route,
  roomId,
}: {
  view: NoahCommunityView;
  roomId?: string;
}) {
  const params = useSearchParams();
  const view = route === 'community' ? noahCommunityTab(params.get('view')) : route;
  const q = view === 'projects' ? (params.get('q') ?? '').slice(0, 200) : '';
  const order = view === 'projects' && params.get('order') === 'latest' ? 'latest' : 'recommended';
  return (
    <main className={styles.page}>
      <CommunityNav current={view === 'room' ? 'rooms' : view} />
      {/* Keep the bar in place, but never show a previous room's posts or stale search results. */}
      <CommunityPanel
        key={JSON.stringify([view, roomId, q, order])}
        view={view}
        roomId={roomId}
        q={q}
        order={order}
      />
    </main>
  );
}

function CommunityPanel({ view, roomId, q, order }: {
  view: NoahCommunityView | ReturnType<typeof noahCommunityTab>;
  roomId?: string;
  q: string;
  order: 'latest' | 'recommended';
}) {
  const { t } = useNoahLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [catalog, setCatalog] = useState<CatalogState>({
    status: 'loading',
    cards: [COWAGENT_COMMUNITY_CARD],
  });
  const [social, setSocial] = useState<SocialState>({
    status: 'idle',
    value: null,
  });
  const wantsSocial = ['community', 'feed', 'rooms', 'room'].includes(view);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      kind: 'agent',
      limit: view === 'community' ? '20' : '40',
      order,
    });
    if (q) query.set('q', q);
    async function load() {
      try {
        const response = await fetch(`/api/noah/public-catalog?${query}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const body = (await response.json()) as ResearchPage & {
          error?: string;
        };
        if (!response.ok)
          throw new Error(body.error || '公開Agentを読み込めません。');
        const entries = body.entries.map(noahCommunityCard);
        const cards = distinct(q ? entries : [COWAGENT_COMMUNITY_CARD, ...entries]);
        setCatalog({ status: cards.length ? 'ready' : 'empty', cards });
      } catch (error) {
        if (!controller.signal.aborted)
          setCatalog({
            status: 'error',
            cards: [COWAGENT_COMMUNITY_CARD],
            error:
              error instanceof Error
                ? error.message
                : '公開Agentを読み込めません。',
          });
      }
    }
    void load();
    return () => controller.abort();
  }, [q, order, view]);
  useEffect(() => {
    if (!wantsSocial) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ mode: 'recommended' });
    if (roomId) query.set('community', roomId);
    void fetch(`/api/sky/social?${query}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const body = (await response.json()) as SkySocialState & {
          error?: string;
        };
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status)) {
            setSocial({
              status: 'permission',
              value: null,
              error: body.error || '閲覧権限を確認できません。',
            });
            return;
          }
          throw new Error(body.error || 'Communityを読み込めません。');
        }
        setSocial({ status: 'ready', value: body });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setSocial({
            status: 'error',
            value: null,
            error:
              error instanceof Error
                ? error.message
                : 'Communityを読み込めません。',
          });
      });
    return () => controller.abort();
  }, [roomId, wantsSocial]);

  const cards = catalog.cards;
  const creators = useMemo(() => {
    const grouped = new Map<string, NoahAgentCard[]>();
    for (const card of cards) {
      const list = grouped.get(card.provider) ?? [];
      list.push(card);
      grouped.set(card.provider, list);
    }
    return [...grouped]
      .filter(([name]) => name)
      .slice(0, view === 'community' ? 6 : 40);
  }, [cards, view]);
  const shots = cards.filter(
    (card) => card.id === COWAGENT_COMMUNITY_CARD.id || card.pinVideo?.url,
  );
  const socialPosts = social.value?.posts ?? [];
  return (
    <>
      {view === 'room' && roomId ? (
        <RoomDetail roomId={roomId} social={social} cards={cards} />
      ) : (
        <>
          {view === 'community' && (
            <>
              <CommunityShowcase cards={cards} />
              <section className={styles.block}>
                <header>
                  <h2>{t('注目の作り手')}</h2>
                  <Link href={noahCommunityTabHref('creators', params)}>{t('すべて見る')}</Link>
                </header>
                <div className={styles.creatorRail}>
                  {creators.map(([name, works]) => {
                    const href = noahCommunityAuthorHref(
                      works[0].sources?.find((source) => source.author)?.author,
                    );
                    const label = (
                      <>
                        <span
                          className={styles.creatorAvatar}
                          aria-hidden="true"
                        >
                          {Array.from(name)[0] ?? 'N'}
                        </span>
                        <strong>{name}</strong>
                      </>
                    );
                    return href ? (
                      <Link key={name} href={href}>
                        {label}
                      </Link>
                    ) : (
                      <div key={name}>{label}</div>
                    );
                  })}
                </div>
              </section>
              <section className={styles.block}>
                <header>
                  <h2>{t('公開プロジェクト')}</h2>
                  <Link href={noahCommunityTabHref('projects', params)}>
                    {t('すべて見る')}
                  </Link>
                </header>
                <ProjectCards cards={cards.slice(0, 8)} />
              </section>
              <CommunityContests />
              <section className={styles.block}>
                <header>
                  <h2>{t('ルーム')}</h2>
                  <Link href="/noah/community/rooms">{t('すべて見る')}</Link>
                </header>
                <Rooms social={social} compact />
              </section>
            </>
          )}
          {view === 'projects' && (
            <section className={styles.block}>
              <header>
                <div>
                  <p className={styles.eyebrow}>{t('コミュニティ')}</p>
                  <h1>{t('プロジェクト')}</h1>
                </div>
              </header>
              <form
                className={styles.filters}
                action="/noah/community"
                onSubmit={(event) => {
                  event.preventDefault();
                  const filters = new FormData(event.currentTarget);
                  router.push(noahCommunityTabHref('projects', filters), { scroll: false });
                }}
              >
                <input type="hidden" name="view" value="projects" />
                <label>
                  {t('Agentを探す')}
                  <input
                    type="search"
                    name="q"
                    defaultValue={q}
                    maxLength={200}
                  />
                </label>
                <label>
                  {t('並び順')}
                  <select name="order" defaultValue={order}>
                    <option value="recommended"><NoahText text={"おすすめ"} /></option>
                    <option value="latest"><NoahText text={"公開一覧順"} /></option>
                  </select>
                </label>
                <button><NoahText text={"表示する"} /></button>
              </form>
              {catalog.status === 'loading' ? (
                <p className={styles.status}>{t('公開Agentを読み込んでいます…')}</p>
              ) : catalog.status === 'error' ? (
                <div role="alert" className={styles.error}>
                  {t(catalog.error ?? '公開Agentを読み込めません。')}
                </div>
              ) : (
                <ProjectCards
                  cards={cards}
                  empty="条件に合う公開Agentはありません。検索条件を解除して戻れます。"
                />
              )}
            </section>
          )}
          {view === 'shots' && (
            <section className={styles.block}>
              <header>
                <div>
                  <p className={styles.eyebrow}>{t('短いデモ')}</p>
                  <h1>Shots</h1>
                </div>
              </header>
              <ProjectCards
                cards={shots}
                empty="公開中の短いデモはまだありません。ポスターと説明からAgentを探せます。"
              />
            </section>
          )}
          {view === 'creators' && (
            <section className={styles.block}>
              <header>
                <div>
                  <h1>{t('作り手')}</h1>
                </div>
              </header>
              {creators.length ? (
                <div className={styles.creatorList}>
                  {creators.map(([name, works]) => (
                    <article key={name}>
                      <div className={styles.creatorName}>
                        <span
                          className={styles.creatorAvatar}
                          aria-hidden="true"
                        >
                          {Array.from(name)[0] ?? 'N'}
                        </span>
                        <div>
                          <h2>{name}</h2>
                          <p>{t('{count}件の公開Agent', { count: works.length })}</p>
                        </div>
                      </div>
                      <ProjectCards cards={works.slice(0, 3)} />
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState>公開名のある作者はまだいません。</EmptyState>
              )}
            </section>
          )}
          {view === 'feed' && (
            <section className={styles.block}>
              <header>
                <div>
                  <h1>{t('フィード')}</h1>
                </div>
              </header>
              {social.status === 'idle' || social.status === 'loading' ? (
                <p className={styles.status}>{t('公開更新を読み込んでいます…')}</p>
              ) : !social.value?.profile ? (
                <div className={styles.permission}>
                  <h2>{t('公開更新の閲覧状態を確認できません')}</h2>
                  <p>{t('現在のSocial契約は、サインインした本人に許可された投稿だけを返します。サインイン前に投稿や反応数を作って表示しません。')}</p>
                </div>
              ) : socialPosts.length ? (
                <div className={styles.feed}>
                  {socialPosts.map((post) => (
                    <SocialPost key={post.id} post={post} cards={cards} />
                  ))}
                </div>
              ) : (
                <EmptyState>公開された更新はまだありません。</EmptyState>
              )}
            </section>
          )}
          {view === 'rooms' && (
            <section className={styles.block}>
              <header>
                <div>
                  <h1>{t('ルーム')}</h1>
                </div>
              </header>
              <Rooms social={social} />
            </section>
          )}
        </>
      )}
    </>
  );
}
