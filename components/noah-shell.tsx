'use client';
/* oxlint-disable next/no-html-link-for-pages -- Hash destinations work in the local OS as well. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bot, Home, RefreshCw, Settings, Bookmark, Search, SlidersHorizontal, SquareTerminal, Users, Newspaper, Trophy } from 'lucide-react';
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
import { noahManagementGroups } from './noah-management-groups';
import { NOAH_OWNER_PROFILE_HREF, NOAH_USAGE_HREF, noahManagementHref } from '@/lib/noah-management-routes';
import NoahNavigationFeel from './noah-navigation-feel';
import type { NoahDetailPreview } from '@/lib/noah-detail-preview';
import { noahBrandScrollsToTop } from '@/lib/noah-back-navigation';
import { NOAH_LIVE_SEARCH_DELAY, announceNoahSearch, noahLiveSearchWord } from './noah-live-search';

export default function NoahShell({ children, mode = 'local' }: { children: ReactNode; mode?: NoahSurfaceMode }) {
  const browserPath = usePathname();
  const pathname = noahShortPageDestination(browserPath)?.split('?')[0] ?? browserPath;
  const searchParams = useSearchParams();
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
  const { t } = useNoahLocale();
  const preview = pathname.startsWith('/noah/public');
  const effectiveMode = preview ? 'public' : mode, base = preview ? '/noah/public' : '/noah';
  // 残りの枠は殻の 1 か所で読み、右上の円・利用状況の画面・プロフィールが同じ数を使う（spec-129）。
  const allowances = useNoahAllowances(effectiveMode === 'public' && !preview && pathname !== '/noah/account');
  const usageMeter = allowances.state?.status === 'ready' ? noahCloudDayMeter(allowances.state.allowances) : null;
  const [hash, setHash] = useState('');
  const storeSearchId = useId(), content = useRef<HTMLDivElement>(null);
  const liveSearchTimer = useRef<number | undefined>(undefined);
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
  const publicEditorialPage = ['/noah/community', '/noah/blog', '/noah/contests', '/noah/guides']
    .some(root => pathname === root || pathname.startsWith(`${root}/`));
  const brandName = publicStore ? 'Nöah' : 'Noah';
  const profileHref = publicStore && !preview ? NOAH_OWNER_PROFILE_HREF : `${base}/profile`;
  const groupedMenu = publicStore && !preview;
  const showPublicNavigation = publicStore && !preview && !profilePage;
  const publicNavigation = [
    { href: base, label: 'Home', Icon: Home, current: gridHome },
    { href: '/noah/community', label: 'Community', Icon: Users, current: pathname.startsWith('/noah/community') },
    { href: '/noah/blog', label: 'Blog', Icon: Newspaper, current: pathname.startsWith('/noah/blog') },
    { href: '/noah/contests', label: 'Contests', Icon: Trophy, current: pathname.startsWith('/noah/contests') },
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
  const menu = <NoahAccountMenu profileHref={profileHref} pathname={pathname}>
        <Link href={base}><Home size={19} aria-hidden="true" />{t('ホーム')}</Link>
        {showPublicNavigation && publicNavigation.slice(1).map(({ href, label, Icon, current }) =>
          <Link key={href} href={href} className={styles.mobilePublicMenuLink} aria-current={current ? 'page' : undefined}>
            <Icon size={19} aria-hidden="true" />{label}
          </Link>)}
        {groupedMenu && <Link href="/noah/engineering" prefetch={false}
          aria-current={pathname === '/noah/engineering' ? 'page' : undefined}>
          <SquareTerminal size={19} aria-hidden="true" />Eve
        </Link>}
        {groupedMenu ? noahManagementGroups.map(({ id, label, Icon }) => {
          const path = noahManagementHref(id);
          const href = id === 'cloud' ? NOAH_USAGE_HREF : path;
          return <Link key={id} href={href} prefetch={false} aria-current={pathname === path ? 'page' : undefined}>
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
  // ホームでは、打っている途中の語で一覧をその場で絞る（日本語の変換の途中は待つ）。
  function liveSearch(value: string, composing: boolean) {
    if (!gridHome || composing || typeof window.setTimeout !== 'function') return;
    window.clearTimeout(liveSearchTimer.current);
    const word = noahLiveSearchWord(value);
    if (word === null) return;
    liveSearchTimer.current = window.setTimeout(() => announceNoahSearch(word), NOAH_LIVE_SEARCH_DELAY);
  }
  function goHome(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!noahBrandScrollsToTop({ path: pathname, base, search: window.location.search })) return;
    event.preventDefault();
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="search"][name="q"]')) input.value = '';
    window.clearTimeout(liveSearchTimer.current);
    announceNoahSearch('');
    window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const searchForm = <form action={base} className={styles.gridSearch} onSubmit={event=>{
          event.preventDefault();
          const params=new URLSearchParams(window.location.search),data=new FormData(event.currentTarget);
          const word=data.get('q');
          const next=new URLSearchParams({q:typeof word==='string'?word:'',collectionSource:params.get('collectionSource')??''});
          const topic=params.get('collectionTopic'); if(topic) next.set('collectionTopic',topic);
          window.location.assign(`${base}?${next}#noah-collection`);
        }}>
          <Search size={18} aria-hidden="true" /><input aria-label={t('Agentを探す')} name="q" key={searchParams.get('q') ?? searchParams.get('collectionQuery') ?? ''} defaultValue={searchParams.get('q') ?? searchParams.get('collectionQuery') ?? ''} maxLength={200} placeholder={t('Agentを探す')} type="search"
            onInput={event => liveSearch(event.currentTarget.value, (event.nativeEvent as InputEvent).isComposing === true)}
            onCompositionEnd={event => liveSearch(event.currentTarget.value, false)} />
        </form>;
  return <NoahDetailNavigation.Provider value={(href, card) => setOpening({ href, card })}><NoahSurfaceContext.Provider value={{ mode: effectiveMode, base, hash, usageMeter, allowances: allowances.state, reloadAllowances: allowances.reload }}>
    <div className={styles.shell} data-theme={appearance} data-noah-surface={effectiveMode} data-noah-standalone>
      <a href="#noah-content" className={styles.skip}>{t('メインコンテンツへ')}</a>
      <header className={styles.gridTopbar} data-store-header={(publicStore && gridHome) || undefined} data-detail-header={!gridHome || undefined} data-profile-header={profilePage || undefined} data-public-navigation={showPublicNavigation || undefined}>
        <Link href={base} className={styles.gridBrand} aria-label={brandName} onClick={goHome}><Image className={styles.mark} src="/brand/noah-icon-v2.png" width={40} height={40} alt="" unoptimized/><strong>{brandName}</strong></Link>
        {showPublicNavigation && <nav className={styles.publicPrimaryNav} aria-label={t('メインメニュー')}>
          {publicNavigation.map(({ href, label, current }) => <Link key={href} href={href} aria-current={current ? 'page' : undefined}>{label}</Link>)}
        </nav>}
        {gridHome && <search className={styles.gridSearchSlot}>{searchForm}</search>}
        {publicStore && gridHome && <>
          <button type="button" className={styles.mobileStoreSearch} aria-label={t('Agentを探す')} popoverTarget={storeSearchId}><Search size={21}/></button>
          <search popover="auto" id={storeSearchId} className={styles.storeSearchPanel}>{searchForm}</search>
        </>}
        {publicStore && gridHome && !preview && <button type="button" className={styles.feedControlsButton}
          popoverTarget="noah-mobile-feed-controls" aria-label={t('一覧の表示設定')}><SlidersHorizontal size={22} aria-hidden="true"/></button>}
        {menu}
      </header>
      <div className={gridHome ? styles.gridBody : styles.content} data-public-editorial={publicEditorialPage || undefined} id="noah-content" ref={content} tabIndex={-1}>{navigating && opening ? <NoahDetailPending href={opening.href} card={opening.card} /> : children}</div>
      {publicStore && gridHome && !preview && <nav className={styles.mobileHomeNav} aria-label={t('ホーム')}>
        <Link href={base} onClick={goHome}><Home size={21} aria-hidden="true"/><span>{t('ホーム')}</span></Link>
        <button type="button" popoverTarget={storeSearchId}><Search size={21} aria-hidden="true"/><span>{t('検索')}</span></button>
        <Link href={noahManagementHref('cloud', 'saved', { tab: 'boards' })}><Bookmark size={21} aria-hidden="true"/><span>{t('保存済み')}</span></Link>
      </nav>}
      <NoahNavigationFeel path={pathname} search={searchParams.toString()} content={content} previewing={!!opening} />
    </div>
  </NoahSurfaceContext.Provider></NoahDetailNavigation.Provider>;
}
