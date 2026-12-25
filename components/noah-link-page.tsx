'use client';
/**
 * リンクのページ（`/u/<名前>`。SNS のプロフィールに貼る 1 枚）。設計: docs/services/noah-link-page.md。
 * インスタなどのアプリの中のブラウザーで開かれる。ログインを求めない。Cookie を置かない。外のスクリプトを読まない。
 * 開いた時に 1 回と、押した時に、数える口（/api/noah/link-page/hit）へ { handle, item } だけを送る。
 */
import { useEffect, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, AtSign, Camera, CirclePlay, Globe, MessageCircle, MessagesSquare, Music2, NotebookPen, ShoppingBag } from 'lucide-react';
import { noahLinkPageItems, noahLinkService, noahLinkVia, type NoahLinkService } from '@/lib/noah-link-page';
import type { NoahLinkPageView } from '@/lib/noah-link-page-view';
import { profileAgentCharacterVideo } from '@/lib/noah-profile-agent-view';
import { noahManagementHref } from '@/lib/noah-management-routes';
import { NoahPinMotion } from './noah-art-motion';
import { useNoahLocale } from './noah-locale';
import styles from './noah-link-page.module.css';

/** 下の 1 行の行き先。自分のページを作る所（管理の「公開プロフィール」）。 */
const MAKE_PAGE_HREF = `${noahManagementHref('cloud', 'profile')}#profile-sharing-title`;
const HIT_ENDPOINT = '/api/noah/link-page/hit';
/** 写真が無い時の影絵（共有プロフィールと同じ絵。components/noah-profile-portfolio.tsx の noahPortfolioPortrait）。 */
const PORTRAIT = '/brand/noah-portfolio-silhouette.webp';
/** Noah の表示モード（components/noah-appearance.tsx と同じ保存の名前）。選んでいない人は、端末の明るさの設定に合わせる。 */
const APPEARANCE_KEY = 'noah-detail-theme';

/** 線の絵と、会社の名前（他社のロゴの画像は置かない。設計書 3 章）。 */
export const NOAH_LINK_SERVICE_VIEW: Record<NoahLinkService, { icon: typeof Globe; label: string }> = {
  instagram: { icon: Camera, label: 'Instagram' },
  x: { icon: AtSign, label: 'X' },
  youtube: { icon: CirclePlay, label: 'YouTube' },
  tiktok: { icon: Music2, label: 'TikTok' },
  threads: { icon: MessagesSquare, label: 'Threads' },
  line: { icon: MessageCircle, label: 'LINE' },
  note: { icon: NotebookPen, label: 'note' },
  shop: { icon: ShoppingBag, label: 'お店' },
  other: { icon: Globe, label: '' },
};

function sendHit(handle: string, item: string) {
  const body = JSON.stringify({ handle, item });
  try {
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(HIT_ENDPOINT, new Blob([body], { type: 'text/plain' }))) return;
  } catch { /* 送れない時は fetch に任せる。 */ }
  void fetch(HIT_ENDPOINT, { method: 'POST', body, keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined);
}

// 開いた数は、この画面を開くたびに 1 回だけ（同じ画面の描き直しで増やさない）。
const viewed = new Set<string>();

function subscribeAppearance(listener: () => void) {
  const storage = (event: StorageEvent) => { if (!event.key || event.key === APPEARANCE_KEY) listener(); };
  window.addEventListener('storage', storage);
  return () => window.removeEventListener('storage', storage);
}
function savedAppearance() {
  try { const value = localStorage.getItem(APPEARANCE_KEY); return value === 'light' || value === 'dark' ? value : null; }
  catch { return null; }
}

/** リンクの下の行に出す短い住所（`instagram.com/example`）。 */
function shortAddress(url: string) {
  try {
    const { hostname, pathname } = new URL(url);
    return `${hostname.replace(/^(?:www|m)\./, '')}${pathname === '/' ? '' : pathname.replace(/\/$/, '')}`;
  } catch { return ''; }
}

export function NoahLinkPage({ displayName, avatar, handle, bio, order, agents, links }: NoahLinkPageView) {
  const { t } = useNoahLocale();
  const appearance = useSyncExternalStore(subscribeAppearance, savedAppearance, () => null);
  useEffect(() => {
    if (viewed.has(handle)) return;
    viewed.add(handle);
    sendHit(handle, 'view');
  }, [handle]);
  const items = noahLinkPageItems({ own: agents, pinned: [], links, order });
  const agentItems = items.flatMap(item => item.type === 'agent' ? [item] : []);
  const linkItems = items.flatMap(item => item.type === 'link' ? [item] : []);
  const name = displayName.trim() || handle;

  const agentSection = agentItems.length > 0 && <section key="agents" className={styles.section} aria-labelledby="link-page-agents">
    <h2 id="link-page-agents" className={styles.visuallyHidden}>{t('Agent')}</h2>
    <ul className={styles.list}>{agentItems.map(({ key, agent }) => {
      const video = profileAgentCharacterVideo(agent);
      return <li key={key}>
        <Link className={styles.agent} href={noahLinkVia(agent.href, handle)} prefetch={false} onClick={() => sendHit(handle, key)} data-link-page-item={key}>
          <span className={styles.agentArt} aria-hidden="true">
            <NoahPinMotion id={agent.id} name={agent.name} summary={agent.summary} cover={agent.cover} video={video}
              fallback={<span className={styles.monogram} dir="auto">{Array.from(agent.name.trim())[0] ?? '・'}</span>} />
          </span>
          <span className={styles.agentText}>
            <strong dir="auto">{agent.name}</strong>
            {agent.summary && <span dir="auto">{agent.summary}</span>}
          </span>
          <span className={styles.use}>{t('使う')}</span>
        </Link>
      </li>;
    })}</ul>
  </section>;

  const linkSection = linkItems.length > 0 && <section key="links" className={styles.section} aria-labelledby="link-page-links">
    <h2 id="link-page-links" className={styles.visuallyHidden}>{t('リンク')}</h2>
    <ul className={styles.list}>{linkItems.map(({ key, link }) => {
      const service = NOAH_LINK_SERVICE_VIEW[noahLinkService(link.url)];
      const Icon = service.icon;
      // 名前に会社の名前が入っていれば、下の行は住所にする（「Instagram / Instagram」のように同じ字を 2 回出さない）。
      const serviceLabel = service.label ? t(service.label) : '';
      const repeated = !serviceLabel || [service.label, serviceLabel].some(label => link.label.toLowerCase().includes(label.toLowerCase()));
      return <li key={key}>
        <a className={styles.link} href={link.url} rel="ugc nofollow noreferrer" onClick={() => sendHit(handle, key)} data-link-page-item={key}>
          <span className={styles.linkIcon} aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
          <span className={styles.linkText}>
            <strong dir="auto">{link.label}</strong>
            <span dir={repeated ? 'ltr' : 'auto'}>{repeated ? shortAddress(link.url) : serviceLabel}</span>
          </span>
          <ArrowUpRight className={styles.outward} size={18} aria-hidden="true" />
        </a>
      </li>;
    })}</ul>
  </section>;

  return <main className={styles.screen} data-theme={appearance ?? undefined} data-noah-link-page>
    <div className={styles.column}>
      <header className={styles.identity}>
        <div className={styles.avatar} aria-hidden="true">
          {avatar
            /* oxlint-disable-next-line next/no-img-element -- Saved profile photos are bounded JPEG data URLs. */
            ? <img src={avatar} alt="" />
            : <Image src={PORTRAIT} width={900} height={823} alt="" unoptimized priority />}
        </div>
        <h1 dir="auto">{name}</h1>
        <p className={styles.handle} dir="ltr">@{handle}</p>
        {bio && <p className={styles.bio} dir="auto">{bio}</p>}
      </header>
      {order === 'links-first' ? <>{linkSection}{agentSection}</> : <>{agentSection}{linkSection}</>}
      {!agentItems.length && !linkItems.length && <p className={styles.empty}>{t('まだ何も載っていません。')}</p>}
      <footer className={styles.footer}>
        <Link href={MAKE_PAGE_HREF} prefetch={false}>
          <Image src="/brand/noah-icon-v2.png" width={20} height={20} alt="" unoptimized />
          {t('Noahで自分のページを作る')}
        </Link>
      </footer>
    </div>
  </main>;
}
