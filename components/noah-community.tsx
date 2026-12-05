'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import type { ResearchPage } from '@/lib/noah-research-types';
import type { SkySocialPost, SkySocialState } from '@/lib/sky-social';
import {
  COWAGENT_COMMUNITY_CARD,
  NOAH_COMMUNITY_NAV,
  type NoahCommunityNavId,
  noahCommunityAuthorHref,
  noahCommunityCard,
  noahCommunityCardHref,
} from '@/lib/noah-community';
import NoahHomeCommunity from './noah-store-community-home';
import { NoahPinMotion } from './noah-art-motion';
import styles from './noah-community.module.css';

export type NoahCommunityView =
  | Exclude<NoahCommunityNavId, 'contests' | 'blogs'>
  | 'room';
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
  return (
    <nav className={styles.nav} aria-label="Community">
      {NOAH_COMMUNITY_NAV.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.id === current ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function ProjectVisual({ card }: { card: NoahAgentCard }) {
  return card.pinVideo?.url ? (
    <video muted loop playsInline preload="none" poster={card.pinVideo.poster}>
      <source src={card.pinVideo.url} type="video/mp4" />
    </video>
  ) : (
    <NoahPinMotion
      id={card.id}
      name={card.name}
      summary={card.summary}
      caption={card.summaryJa ?? card.summary}
    />
  );
}

function ProjectCards({
  cards,
  empty = '公開中のAgentはまだありません。',
}: {
  cards: readonly NoahAgentCard[];
  empty?: string;
}) {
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
            <p>{card.summaryJa ?? card.summary}</p>
          </div>
        </article>
      ))}
    </div>
  ) : (
    <EmptyState>{empty}</EmptyState>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className={styles.empty}>
      <p>{children}</p>
      <Link href="/noah/community/projects">公開Agentを見る</Link>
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
          {new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium' }).format(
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
          {linked.name}を見る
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
  if (social.status === 'idle' || social.status === 'loading')
    return <p className={styles.status}>ルームを読み込んでいます…</p>;
  if (social.status === 'error')
    return (
      <div role="alert" className={styles.error}>
        {social.error}
      </div>
    );
  if (!social.value?.profile)
    return (
      <div className={styles.permission}>
        <h2>ルームは参加状態に合わせて表示されます</h2>
        <p>
          サインインすると、参加中の実在するルームと閲覧権限を確認できます。匿名の状態で参加者用投稿は表示しません。
        </p>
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
            {room.member ? '参加中' : '閲覧のみ'} ·{' '}
            {room.unlocked ? '閲覧可能' : '専用鍵が必要'}
          </p>
          <h3>{room.name}</h3>
          <p>{room.description || 'このルームの公開説明はまだありません。'}</p>
          <Link href={`/noah/community/rooms/${room.id}`}>ルームを開く</Link>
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
  if (social.status === 'idle' || social.status === 'loading')
    return <p className={styles.status}>ルームを読み込んでいます…</p>;
  if (social.status === 'permission')
    return (
      <div className={styles.permission}>
        <h1>このルームには専用鍵が必要です</h1>
        <p>{social.error}</p>
        <Link href="/noah/community/rooms">ルーム一覧へ戻る</Link>
      </div>
    );
  if (social.status === 'error')
    return (
      <div role="alert" className={styles.error}>
        {social.error}
      </div>
    );
  const room = social.value?.communities.find((item) => item.id === roomId);
  if (!social.value?.profile)
    return (
      <div className={styles.permission}>
        <h1>参加状態を確認できません</h1>
        <p>サインインしてからこのルームを開いてください。</p>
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
        <Link href="/noah/community/rooms">Rooms</Link>
        <h1>{room.name}</h1>
        <p>{room.description || 'このルームの公開説明はまだありません。'}</p>
        <dl>
          <div>
            <dt>参加</dt>
            <dd>{room.member ? '参加中' : '未参加'}</dd>
          </div>
          <div>
            <dt>閲覧</dt>
            <dd>{room.unlocked ? '専用鍵を確認済み' : '専用鍵が必要'}</dd>
          </div>
        </dl>
      </header>
      <div className={styles.roomColumns}>
        <aside>
          <h2>ルール</h2>
          <p>{room.rules || '公開されたルールはありません。'}</p>
        </aside>
        <section aria-labelledby="room-posts">
          <h2 id="room-posts">投稿</h2>
          {posts.length ? (
            posts.map((post) => (
              <SocialPost key={post.id} post={post} cards={cards} />
            ))
          ) : (
            <EmptyState>公開された投稿はまだありません。</EmptyState>
          )}
        </section>
        <aside>
          <h2>関連Agent</h2>
          <ProjectCards cards={cards.slice(0, 2)} />
        </aside>
      </div>
    </>
  );
}

export default function NoahCommunity({
  view,
  roomId,
}: {
  view: NoahCommunityView;
  roomId?: string;
}) {
  const params = useSearchParams();
  const q = (params.get('q') ?? '').slice(0, 200),
    order = params.get('order') === 'latest' ? 'latest' : 'recommended';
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
        const cards = distinct([
          COWAGENT_COMMUNITY_CARD,
          ...body.entries.map(noahCommunityCard),
        ]);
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
  const current: NoahCommunityNavId = view === 'room' ? 'rooms' : view;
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
    <main className={styles.page}>
      <CommunityNav current={current} />
      {view === 'room' && roomId ? (
        <RoomDetail roomId={roomId} social={social} cards={cards} />
      ) : (
        <>
          {view === 'community' && (
            <>
              <NoahHomeCommunity cards={cards} />
              <section className={styles.block}>
                <header>
                  <h2>Featured Creators</h2>
                  <Link href="/noah/community/creators">作者をすべて見る</Link>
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
                  <h2>Open Projects</h2>
                  <Link href="/noah/community/projects">
                    Explore all projects
                  </Link>
                </header>
                <ProjectCards cards={cards.slice(0, 8)} />
              </section>
              <section className={styles.block}>
                <header>
                  <h2>Rooms</h2>
                  <Link href="/noah/community/rooms">すべて見る</Link>
                </header>
                <Rooms social={social} compact />
              </section>
            </>
          )}
          {view === 'projects' && (
            <section className={styles.block}>
              <header>
                <div>
                  <p className={styles.eyebrow}>COMMUNITY</p>
                  <h1>Projects</h1>
                </div>
              </header>
              <form className={styles.filters}>
                <label>
                  Agentを探す
                  <input
                    type="search"
                    name="q"
                    defaultValue={q}
                    maxLength={200}
                  />
                </label>
                <label>
                  並び順
                  <select name="order" defaultValue={order}>
                    <option value="recommended">おすすめ</option>
                    <option value="latest">公開一覧順</option>
                  </select>
                </label>
                <button>表示する</button>
              </form>
              {catalog.status === 'loading' ? (
                <p className={styles.status}>公開Agentを読み込んでいます…</p>
              ) : catalog.status === 'error' ? (
                <div role="alert" className={styles.error}>
                  {catalog.error}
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
                  <p className={styles.eyebrow}>SHORT DEMOS</p>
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
                  <p className={styles.eyebrow}>PUBLIC AUTHORS</p>
                  <h1>Creators</h1>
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
                          <p>{works.length}件の公開Agent</p>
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
                  <p className={styles.eyebrow}>PUBLIC UPDATES</p>
                  <h1>Feed</h1>
                </div>
              </header>
              {social.status === 'idle' || social.status === 'loading' ? (
                <p className={styles.status}>公開更新を読み込んでいます…</p>
              ) : !social.value?.profile ? (
                <div className={styles.permission}>
                  <h2>公開更新の閲覧状態を確認できません</h2>
                  <p>
                    現在のSocial契約は、サインインした本人に許可された投稿だけを返します。サインイン前に投稿や反応数を作って表示しません。
                  </p>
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
                  <p className={styles.eyebrow}>GROUPS</p>
                  <h1>Rooms</h1>
                </div>
              </header>
              <Rooms social={social} />
            </section>
          )}
          {view === 'originals' && (
            <section className={styles.block}>
              <header>
                <div>
                  <p className={styles.eyebrow}>NOAH ORIGINALS</p>
                  <h1>Originals</h1>
                </div>
              </header>
              <EmptyState>
                Noah編集部制作として登録済みの実演はまだありません。権利確認済みの短いデモはShotsで見られます。
              </EmptyState>
            </section>
          )}
        </>
      )}
    </main>
  );
}
