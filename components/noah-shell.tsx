'use client';
/* oxlint-disable next/no-html-link-for-pages -- Hash destinations work in the local OS as well. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bot, Compass, Home, RefreshCw, Settings, Bookmark, Search, SlidersHorizontal, SquareTerminal, Users, Newspaper, Trophy } from 'lucide-react';
import { NOAH_DISCOVER_HREF, noahHomeView } from '@/lib/noah-page-routes';
import { noahLegacyHref, type NoahSurfaceMode } from '@/lib/noah-surface';
import { noahShortPageDestination } from '../services/sky-web/noah-page-routes.mjs';
import { useNoahLocale } from './noah-locale';
import styles from './noah-service-shell.module.css';
import { useNoahAllowances } from './use-noah-usage-meter';
import { noahCloudDayMeter } from './noah-allowance-view';
import { NoahAccountMenu } from './noah-account-menu';
import { NoahRevenuePackMenuItem } from './noah-revenue-pack';
import { NoahSurfaceContext } from './noah-surface-context';
import { useNoahAppearance } from './noah-appearance';
import { NoahDetailNavigation } from './noah-detail-navigation';
import NoahDetailPending from './noah-detail-pending';
import { noahCloudManagementItems, noahManagementGroups } from './noah-management-groups';
import { NOAH_OWNER_PROFILE_HREF, NOAH_USAGE_HREF, noahManagementHref } from '@/lib/noah-management-routes';
import NoahNavigationFeel from './noah-navigation-feel';
import type { NoahDetailPreview } from '@/lib/noah-detail-preview';
import { noahBrandScrollsToTop } from '@/lib/noah-back-navigation';
import { NOAH_LIVE_SEARCH_DELAY, announceNoahSearch, noahLiveSearchWord } from './noah-live-search';

export default function NoahShell({ children, mode = 'local' }: { children: ReactNode; mode?: NoahSurfaceMode }) {
  const browserPath = usePathname();
  const pathname = noahShortPageDestination(browserPath)?.split('?')[0] ?? browserPath;
  const searchParams = useSearchParams();
  const searchInput = useRef<HTMLInputElement>(null);
  const searchDelay = useRef<number>(undefined);
  const selectedView = searchParams.get('view');
  useEffect(() => () => window.clearTimeout(searchDelay.current), [pathname, selectedView]);
  const [opening, setOpening] = useState<{ href: string; card: NoahDetailPreview } | null>(null);
  const destination = opening ? new URL(opening.href, 'https://avoado.si') : null;
  const navigating = destination && (pathname !== destination.pathname || searchParams.get('id') !== destination.searchParams.get('id'));
  useEffect(() => {
    if (!opening) return;
    // A failed route must not leave a display-only preview covering the usable page.
    const timeout = window.setTimeout(() => setOpening(null), navigating ? 15000 : 0);
    return () => window.clearTimeout(timeout);
  }, [opening, navigating]);
  const appearance = useNoahAppearance();
  useEffect(() => {
    // ブラウザの上の帯の色を、画面の地の色に合わせる。
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', appearance === 'light' ? '#ffffff' : '#080808');
  }, [appearance]);
  const { t, locale } = useNoahLocale();
  const preview = pathname.startsWith('/noah/public');
  const effectiveMode = preview ? 'public' : mode, base = preview ? '/noah/public' : '/noah';
  // 残りの枠は殻の 1 か所で読み、右上の円・利用状況の画面・プロフィールが同じ数を使う（spec-129）。
  const allowances = useNoahAllowances(effectiveMode === 'public' && !preview && pathname !== '/noah/account');
  const usageMeter = allowances.state?.status === 'ready' ? noahCloudDayMeter(allowances.state.allowances) : null;
  const [hash, setHash] = useState('');
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const currentHash = window.location.hash;
      if(currentHash==='#noah-content')return;
      const legacy = noahLegacyHref(currentHash, effectiveMode, base);
      if (currentHash === '#communities' || currentHash.startsWith('#community=') || currentHash === '#social') {
        window.location.replace(`${base}#timeline`);
      } else if (legacy) { window.location.replace(legacy); }
      else setHash(currentHash);
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener('hashchange', update); window.addEventListener('popstate', update);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update); };
  }, [pathname, effectiveMode, base]);
  if (pathname === '/noah/account') return <NoahSurfaceContext.Provider value={{ mode: effectiveMode, base, hash }}><div className={styles.shell} data-theme={appearance} data-noah-surface={effectiveMode} data-noah-standalone>{children}</div></NoahSurfaceContext.Provider>;
  const isTimeline = pathname === base || pathname === '/' || pathname === '/os';
  const gridHome = isTimeline;
  const profilePage = pathname === '/aries' || pathname === `${base}/profile`
    || pathname.startsWith('/noah/u/')
    || (pathname === '/noah/manage/cloud' && searchParams.get('view') === 'profile');
  const publicStore = effectiveMode === 'public';
  const view = publicStore && gridHome && !preview ? noahHomeView(searchParams) : undefined;
  const searchWord = searchParams.get('q') ?? searchParams.get('collectionQuery') ?? '';
  const publicEditorialPage = ['/noah/community', '/noah/blog', '/noah/contests', '/noah/guides']
    .some(root => pathname === root || pathname.startsWith(`${root}/`));
  const brandName = publicStore ? 'Nöah' : 'Noah';
  const profileHref = publicStore && !preview ? NOAH_OWNER_PROFILE_HREF : `${base}/profile`;
  const groupedMenu = publicStore && !preview;
  const showPublicNavigation = groupedMenu && !profilePage;
  const publicNavigation = [
    { href: NOAH_DISCOVER_HREF, label: '探す', Icon: Compass, current: view === 'discover' },
    { href: '/noah/community', label: 'コミュニティ', Icon: Users, current: pathname.startsWith('/noah/community') },
    { href: '/noah/blog', label: 'ブログ', Icon: Newspaper, current: pathname.startsWith('/noah/blog') },
    { href: '/noah/contests', label: 'コンテスト', Icon: Trophy, current: pathname.startsWith('/noah/contests') },
  ];
  const settingsHref = `${base}/preferences`;
  const legacyMenuItems = publicStore ? [
    { href: '/noah/engineering', label: 'Agentエンジニアリング', Icon: SquareTerminal },
    { href: '/leo', label: '自分のAgent', Icon: Bot },
    { href: `${base}/activity`, label: '実行中', Icon: RefreshCw },
    { href: `${base}/saved?tab=results`, label: '保存した成果を見る', Icon: Bookmark },
  ] : [
    { href: `${base}/activity`, label: '実行中', Icon: RefreshCw },
    { href: `${base}/saved`, label: '保存', Icon: Bookmark },
    { href: `${base}/engineering`, label: 'Agentエンジニアリング', Icon: SquareTerminal },
  ];
  const menu = <NoahAccountMenu profileHref={profileHref} pathname={pathname}
    profileCurrent={pathname === '/noah/manage/cloud' && selectedView === 'profile'}>
        {groupedMenu && publicNavigation.slice(1).map(({ href, label, Icon, current }) =>
          <Link key={href} href={href} aria-current={current ? 'page' : undefined}>
            <Icon size={19} aria-hidden="true" />{t(label)}
          </Link>)}
        {groupedMenu && <Link href="/noah/engineering" prefetch={false}
          aria-current={pathname === '/noah/engineering' ? 'page' : undefined}>
          <SquareTerminal size={19} aria-hidden="true" />Eve
        </Link>}
        {groupedMenu ? noahManagementGroups.filter(group => group.id !== 'connections').map(({ id, label, Icon }) => {
          const path = noahManagementHref(id);
          const href = id === 'cloud' ? NOAH_USAGE_HREF : path;
          const current = pathname === path && (id !== 'cloud' || !selectedView ||
            noahCloudManagementItems.some(([item]) => item === selectedView));
          return <Link key={id} href={href} prefetch={false} aria-current={current ? 'page' : undefined}>
            <Icon size={19} aria-hidden="true" />{t(label)}
          </Link>;
        }) : <>
          <NoahRevenuePackMenuItem />
          {legacyMenuItems.map(({ href, label, Icon }) => (
            <Link key={href} href={href} prefetch={false}><Icon size={19} aria-hidden="true" />{t(label)}</Link>
          ))}
        </>}
        <Link href={settingsHref}><Settings size={19} aria-hidden="true" />{t('操作の設定')}</Link>
  </NoahAccountMenu>;
  function goHome(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!noahBrandScrollsToTop({ path: pathname, base, search: window.location.search })) return;
    event.preventDefault();
    window.clearTimeout(searchDelay.current);
    if (searchInput.current) searchInput.current.value = '';
    announceNoahSearch('');
    window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function queueSearch(value: string, composing: boolean) {
    window.clearTimeout(searchDelay.current);
    if (view !== 'discover' || composing) return;
    const word = noahLiveSearchWord(value);
    if (word !== null) searchDelay.current = window.setTimeout(() => announceNoahSearch(word), NOAH_LIVE_SEARCH_DELAY);
  }

  return <NoahDetailNavigation.Provider value={(href, card) => setOpening({ href, card })}><NoahSurfaceContext.Provider value={{ mode: effectiveMode, base, hash, usageMeter, allowances: allowances.state, reloadAllowances: allowances.reload }}>
    <div className={styles.shell} data-theme={appearance} data-noah-surface={effectiveMode} data-noah-standalone>
      <a href="#noah-content" className={styles.skip}>{t('メインコンテンツへ')}</a>
      <header className={styles.gridTopbar} data-store-header={(publicStore && gridHome) || undefined} data-noah-view={view} data-detail-header={!gridHome || undefined} data-profile-header={profilePage || undefined} data-public-navigation={showPublicNavigation || undefined}>
        <Link href={base} className={styles.gridBrand} aria-label={brandName} onClick={goHome}><Image className={styles.mark} src="/brand/noah-icon-v2.png" width={40} height={40} alt="" unoptimized/><strong>{brandName}</strong></Link>
        {showPublicNavigation && <nav className={styles.publicPrimaryNav} aria-label={t('ストアナビゲーション')}>
          {publicNavigation.map(({ href, label, current }) => <Link key={href} href={href} aria-current={current ? 'page' : undefined}>{t(label)}</Link>)}
        </nav>}
        {view === 'discover' && <search className={styles.gridSearchSlot}><form action={base} className={styles.gridSearch} onSubmit={event => {
          event.preventDefault();
          window.clearTimeout(searchDelay.current);
          const next = new URLSearchParams({ view: 'discover' });
          const word = searchInput.current?.value.trim();
          if (word) next.set('q', word);
          const current = new URLSearchParams(window.location.search);
          for (const key of ['collectionSource', 'collectionTopic']) {
            const value = current.get(key);
            if (value) next.set(key, value);
          }
          window.location.assign(`${base}?${next}#noah-collection`);
        }}>
          <input type="hidden" name="view" value="discover" />
          <button type="submit" aria-label={t('検索')}><Search size={18} aria-hidden="true" /></button>
          <input key={searchWord} ref={searchInput} name="q" type="search" aria-label={t('Agentを探す')}
            placeholder={t('Agentを探す')} defaultValue={searchWord} maxLength={200}
            onInput={event => queueSearch(event.currentTarget.value, (event.nativeEvent as InputEvent).isComposing)}
            onCompositionEnd={event => queueSearch(event.currentTarget.value, false)} />
        </form></search>}
        {publicStore && gridHome && !preview && <button type="button" className={styles.feedControlsButton}
          popoverTarget="noah-mobile-feed-controls" aria-label={t('一覧の表示設定')}><SlidersHorizontal size={22} aria-hidden="true"/></button>}
        {menu}
      </header>
      <div className={gridHome ? styles.gridBody : styles.content} data-public-editorial={publicEditorialPage || undefined} id="noah-content" ref={content} tabIndex={-1}>{navigating && opening ? <NoahDetailPending href={opening.href} card={opening.card} /> : children}</div>
      {publicStore && gridHome && !preview && <nav className={styles.mobileHomeNav} aria-label={t('ホーム')}>
        {view === 'discover' ? <>
          <Link href={NOAH_DISCOVER_HREF} aria-current="page"><Compass size={21} aria-hidden="true"/><span>{t('探す')}</span></Link>
          <button type="button" onClick={() => searchInput.current?.focus()}><Search size={21} aria-hidden="true"/><span>{t('検索')}</span></button>
        </> : <>
          <Link href={base} onClick={goHome}><Home size={21} aria-hidden="true"/><span>{t('ホーム')}</span></Link>
          {locale === 'ja' && <a href={`${base}#noah-wish-input`}><Search size={21} aria-hidden="true"/><span>{t('検索')}</span></a>}
        </>}
        <Link href={noahManagementHref('cloud', 'saved', { tab: 'boards' })}><Bookmark size={21} aria-hidden="true"/><span>{t('保存済み')}</span></Link>
      </nav>}
      <NoahNavigationFeel path={pathname} search={searchParams.toString()} content={content} previewing={!!opening} />
    </div>
  </NoahSurfaceContext.Provider></NoahDetailNavigation.Provider>;
}
