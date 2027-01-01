'use client';
/* oxlint-disable next/no-html-link-for-pages -- Hash destinations work in the local OS as well. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft, Bot, CircleHelp, Home, RefreshCw, Settings, Bookmark, Search, SlidersHorizontal, SquareTerminal, UserRound, Users, Newspaper } from 'lucide-react';
import { EVE_HOME_HREF } from '@/lib/eve-home-href';
import { NOAH_DISCOVER_HREF, noahHomeView, noahSelectedProject } from '@/lib/noah-page-routes';
import { noahLegacyHref, type NoahSurfaceMode } from '@/lib/noah-surface';
import { noahShortPageDestination } from '../services/sky-web/noah-page-routes.mjs';
import { useNoahLocale } from './noah-locale';
import styles from './noah-service-shell.module.css';
import eveNavigationStyles from './eve-navigation.module.css';
import { useNoahAllowances } from './use-noah-usage-meter';
import { useNoahBrowserReady } from './noah-browser-ready';
import { noahAllowanceSummary, noahCloudDayMeter, noahPrimaryAllowance } from './noah-allowance-view';
import { NoahAllowanceDial } from './noah-usage-ring';
import { NoahAccountMenu } from './noah-account-menu';
import { NoahRevenuePackMenuItem } from './noah-revenue-pack';
import { NoahSurfaceContext } from './noah-surface-context';
import { useNoahAppearance } from './noah-appearance';
import { useNoahEra, useNoahEraStillVideos } from './noah-era';
import NoahEraBanner from './noah-era-banner';
import { NoahDetailNavigation } from './noah-detail-navigation';
import NoahDetailPending from './noah-detail-pending';
import { NOAH_OWNER_PROFILE_HREF, noahManagementHref } from '@/lib/noah-management-routes';
import NoahNavigationFeel from './noah-navigation-feel';
import type { NoahDetailPreview } from '@/lib/noah-detail-preview';
import { eveChatFromSearch, eveChatHref, noahBrandScrollsToTop } from '@/lib/noah-back-navigation';
import { announceNoahSearch } from './noah-live-search';
import NoahEveDevelopment from './noah-eve-development';
import NoahGlobalSearch, { requestNoahGlobalSearch } from './noah-global-search';
import { useNoahIdle } from './use-noah-idle';
import EveSupportStudio from './eve-support-studio';

const orangeMark = '/brand/noah-icon-v2.png';
const EVE_WORDMARK = 'ėṿė';

// Noah へ移ったタブだけで、直前の相談へ戻れるようにする。本文やほかの引き継ぎ条件は保存しない。
const returnChatKey = 'noah-return-to-eve';
function rememberEveChat() {
  try {
    const id = eveChatFromSearch(window.location.search);
    if (id) window.sessionStorage.setItem(returnChatKey, id);
    else window.sessionStorage.removeItem(returnChatKey);
  } catch { /* 保存できない時は Eve の通常の入口を使う。 */ }
}

export default function NoahShell({ children, mode = 'local' }: { children: ReactNode; mode?: NoahSurfaceMode }) {
  const browserPath = usePathname();
  const pathname = noahShortPageDestination(browserPath)?.split('?')[0] ?? browserPath;
  const searchParams = useSearchParams();
  const [returnChat, setReturnChat] = useState<string | null>(null);
  const [eveNavigationOpen, setEveNavigationOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [supportOwner, setSupportOwner] = useState<string>();
  const [hasSupport, setHasSupport] = useState(false);
  const eveNavigationPopover = useRef<HTMLDivElement>(null);
  const openedByHover = useRef(false);
  const eveNavigationCloseTimer = useRef<number | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (pathname !== '/noah') window.sessionStorage.removeItem(returnChatKey);
        const id = window.sessionStorage.getItem(returnChatKey);
        setReturnChat(id ? eveChatFromSearch(new URLSearchParams({ eveChat: id }).toString()) : null);
      } catch { setReturnChat(null); }
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  useEffect(() => () => {
    if (eveNavigationCloseTimer.current !== null) window.clearTimeout(eveNavigationCloseTimer.current);
  }, []);
  const selectedView = searchParams.get('view');
  const [opening, setOpening] = useState<{ href: string; card: NoahDetailPreview } | null>(null);
  const destination = opening ? new URL(opening.href, 'https://avoado.si') : null;
  const navigating = destination && (pathname !== destination.pathname || searchParams.get('id') !== destination.searchParams.get('id') || searchParams.get('project') !== destination.searchParams.get('project'));
  useEffect(() => {
    if (!opening) return;
    // A failed route must not leave a display-only preview covering the usable page.
    const timeout = window.setTimeout(() => setOpening(null), navigating ? 15000 : 0);
    return () => window.clearTimeout(timeout);
  }, [opening, navigating]);
  const appearance = useNoahAppearance();
  const era = useNoahEra(searchParams.get('era'));
  useNoahEraStillVideos(era);
  useEffect(() => {
    // ブラウザの上の帯の色を、画面の地の色に合わせる。
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', appearance === 'light' ? '#ffffff' : '#080808');
    // 最初の HTML の地の色（app/noah/layout.tsx の <style>）も、今の値に合わせる。Noah を離れたら印を外す（spec-250 の 4.1）。
    const root = document.documentElement;
    if (!root) return;
    root.dataset.noahAppearance = appearance;
    return () => { delete root.dataset.noahAppearance; };
  }, [appearance]);
  useEffect(() => {
    // 最初の HTML の印（app/noah/layout.tsx の script）を、今の時代に合わせる。Noah を離れたら外す。
    const root = document.documentElement;
    if (!root) return;
    root.dataset.noahEra = era;
    return () => { delete root.dataset.noahEra; };
  }, [era]);
  const { t, locale } = useNoahLocale();
  const preview = pathname.startsWith('/noah/public');
  const effectiveMode = preview ? 'public' : mode, base = preview ? '/noah/public' : '/noah';
  // 残りの枠は殻の 1 か所で読み、右上の円・利用状況の画面・プロフィールが同じ数を使う（spec-129）。
  // 残りの枠は本人の物なので、保存先ができてから読む（読むだけの頁は、保存先を待たずに描く。docs/noah/spec-251-first-result.md の 2.3）。
  const browserReady = useNoahBrowserReady();
  const idle = useNoahIdle();
  const allowances = useNoahAllowances(browserReady && idle && effectiveMode === 'public' && !preview && pathname !== '/noah/account');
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
  const isTimeline = pathname === base || pathname === '/' || pathname === '/os';
  const projectOpen = isTimeline && !!noahSelectedProject(searchParams.getAll('project'));
  const gridHome = isTimeline && !projectOpen;
  const profilePage = pathname === '/aries' || pathname === `${base}/profile`
    || pathname.startsWith('/noah/u/')
    || (pathname === '/noah/manage/cloud' && searchParams.get('view') === 'profile');
  const publicStore = effectiveMode === 'public';
  const view = publicStore && gridHome && !preview ? noahHomeView(searchParams) : undefined;
  const publicEditorialPage = ['/noah/learn', '/noah/community', '/noah/blog', '/noah/contests', '/noah/guides']
    .some(root => pathname === root || pathname.startsWith(`${root}/`));
  const profileHref = publicStore && !preview ? NOAH_OWNER_PROFILE_HREF : `${base}/profile`;
  const groupedMenu = publicStore && !preview;
  const showEveDevelopment = groupedMenu && (pathname === '/noah/engineering' || pathname.startsWith('/noah/engineering/'));
  const eveChatPage = groupedMenu && pathname === EVE_HOME_HREF &&
    !['step', 'mode', 'personal', 'manage', 'mii'].some(key => searchParams.has(key));
  // Warm the view code only. Prefetching the full route could reuse another
  // account's cards after a session change in a different tab.
  useEffect(() => {
    if (!eveChatPage || !browserReady || !idle || navigator.onLine === false) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    void import('./noah-home').catch(() => undefined);
  }, [eveChatPage, browserReady, idle]);
  // Theme, idle and return-link updates can arrive before the feed has
  // hydrated. Only notify its consumers when their actual data changes.
  const openDetail = useCallback((href: string, card: NoahDetailPreview) => setOpening({ href, card }), []);
  const surface = useMemo(() => ({
    mode: effectiveMode, base, hash,
    usageMeter: allowances.state?.status === 'ready' ? noahCloudDayMeter(allowances.state.allowances) : null,
    allowances: allowances.state,
    reloadAllowances: allowances.reload,
    setSupportOwner: eveChatPage ? setSupportOwner : undefined,
  }), [effectiveMode, base, hash, allowances.state, allowances.reload, eveChatPage]);
  if (pathname === '/noah/account') return <NoahSurfaceContext.Provider value={{ mode: effectiveMode, base, hash }}><div className={styles.shell} data-theme={appearance} data-era={era} data-noah-surface={effectiveMode} data-noah-standalone>{children}</div></NoahSurfaceContext.Provider>;
  const primary = eveChatPage && allowances.state?.status === 'ready' ? noahPrimaryAllowance(allowances.state.allowances) : null;
  const remaining = primary && allowances.state?.status === 'ready'
    ? noahAllowanceSummary(primary, t, locale, { now: allowances.state.checkedAt }) : null;
  const showGlobalSearch = groupedMenu && !profilePage && !showEveDevelopment;
  const accountEditorialNavigation = [
    { href: '/noah/community', label: 'コミュニティ', Icon: Users, current: pathname.startsWith('/noah/community') },
    { href: '/noah/blog', label: 'ブログ', Icon: Newspaper, current: pathname.startsWith('/noah/blog') },
  ];
  const supportOpen = hash === '#eve-support';
  const supportLink = <a href="#eve-support" className={eveNavigationStyles.support}
    data-unread={hasSupport || undefined} onClick={() => eveNavigationPopover.current?.hidePopover()}>
    <span>Support Studio</span>
    {hasSupport && <small>{locale === 'ja' ? '新着' : 'New'}</small>}
  </a>;
  function closeSupport() {
    const location = new URL(window.location.href);
    location.hash = '';
    window.history.replaceState(window.history.state, '', location.href);
    setHash('');
    document.querySelector<HTMLButtonElement>('[aria-controls="eve-navigation"]')?.focus({ preventScroll: true });
  }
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
    parentPopover={eveChatPage ? eveNavigationPopover : undefined}
    profileCurrent={pathname === '/noah/manage/cloud' && selectedView === 'profile'}
    usageCurrent={pathname === '/noah/manage/cloud' && (!selectedView || selectedView === 'usage')}>
        {eveChatPage && accountOpen && supportLink}
        {groupedMenu && accountEditorialNavigation.map(({ href, label, Icon, current }) =>
          <Link key={href} href={href} aria-current={current ? 'page' : undefined}>
            <Icon size={19} aria-hidden="true" />{t(label)}
          </Link>)}
        {groupedMenu && <a href="/noah/engineering?eveStart=new"
          aria-current={pathname === '/noah/engineering' ? 'page' : undefined}>
          <SquareTerminal size={19} aria-hidden="true" />Eve
        </a>}
        {!groupedMenu && <>
          <NoahRevenuePackMenuItem />
          {legacyMenuItems.map(({ href, label, Icon }) => (
            <Link key={href} href={href} prefetch={false}><Icon size={19} aria-hidden="true" />{t(label)}</Link>
          ))}
        </>}
        <Link href="/noah/learn?guide=help" prefetch={false} aria-current={pathname === '/noah/learn' && searchParams.get('guide') === 'help' ? 'page' : undefined}><CircleHelp size={19} aria-hidden="true" />{t('使い方')}</Link>
        <Link href={settingsHref}><Settings size={19} aria-hidden="true" />{t('操作の設定')}</Link>
  </NoahAccountMenu>;
  const menuReturnChat = eveChatFromSearch(searchParams.toString()) ?? returnChat;
  const eveNavigationItems = [
    { href: menuReturnChat ? eveChatHref(EVE_HOME_HREF, menuReturnChat) : EVE_HOME_HREF, label: 'Eve', detail: '相談する', current: pathname === EVE_HOME_HREF },
    { href: NOAH_DISCOVER_HREF, label: 'Agent一覧', detail: 'AGENTS' },
    { href: '/noah/learn', label: '学ぶ', detail: 'LEARN' },
    { href: '/noah/community', label: 'コミュニティ', detail: 'COMMUNITY' },
    { href: noahManagementHref('cloud', 'saved', { tab: 'boards' }), label: '保存したもの', detail: 'SAVED' },
    { href: '/noah/inbox', label: '受け取り箱', detail: 'INBOX' },
    { href: profileHref, label: 'プロフィール', detail: 'PROFILE' },
  ];
  function clearEveNavigationClose() {
    if (eveNavigationCloseTimer.current !== null) {
      window.clearTimeout(eveNavigationCloseTimer.current);
      eveNavigationCloseTimer.current = null;
    }
  }
  function openEveNavigation() {
    clearEveNavigationClose();
    const popover = eveNavigationPopover.current;
    if (popover && !popover.matches(':popover-open')) {
      popover.showPopover();
      openedByHover.current = true;
    }
  }
  function scheduleEveNavigationClose() {
    clearEveNavigationClose();
    eveNavigationCloseTimer.current = window.setTimeout(() => {
      eveNavigationCloseTimer.current = null;
      const active = document.activeElement;
      if (eveNavigationPopover.current?.contains(active)) return;
      eveNavigationPopover.current?.hidePopover();
    }, 180);
  }
  function goHome(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!noahBrandScrollsToTop({ path: pathname, base, search: window.location.search })) return;
    event.preventDefault();
    announceNoahSearch('');
    window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  return <NoahDetailNavigation.Provider value={openDetail}><NoahSurfaceContext.Provider value={surface}>
    <div className={styles.shell} data-theme={appearance} data-era={era} data-noah-surface={effectiveMode} data-noah-standalone>
      <a href="#noah-content" className={styles.skip}>{t('メインコンテンツへ')}</a>
      {era === 'showa' && <NoahEraBanner />}
      <header className={styles.gridTopbar} data-store-header={(publicStore && gridHome) || undefined} data-noah-view={view} data-detail-header={!gridHome || undefined} data-profile-header={profilePage || undefined} data-public-navigation>
        {eveChatPage ? <nav className={styles.eveNav} aria-label={t('ストアナビゲーション')}>
          <span aria-current="page"><bdi aria-hidden="true">{EVE_WORDMARK}</bdi><b className="sr-only" lang="ja">エヴァ</b></span>
          <Link href={NOAH_DISCOVER_HREF} prefetch={false} onClick={rememberEveChat} aria-label={t('Agent一覧')} title={t('Agent一覧')}><Bot size={20} aria-hidden="true" /></Link>
        </nav> : <Link href={base} className={styles.gridBrand} aria-label={projectOpen ? t('Agent一覧') : 'Nöah'} onClick={goHome}>
          {projectOpen ? <ArrowLeft size={22} aria-hidden="true" /> : <Image className={styles.mark} src={orangeMark} width={40} height={40} alt="" unoptimized/>}
          <strong>Nöah</strong>
        </Link>}
        {showEveDevelopment ? <NoahEveDevelopment /> : <nav className={styles.publicPrimaryNav} aria-label={t('ストアナビゲーション')}>
          {groupedMenu && gridHome && <Link href={returnChat ? eveChatHref(EVE_HOME_HREF, returnChat) : EVE_HOME_HREF} prefetch={false} aria-label="エヴァ">{EVE_WORDMARK}</Link>}
          <Link href="/noah/learn" aria-current={pathname === '/noah/learn' ? 'page' : undefined}>{t('学ぶ')}</Link>
        </nav>}
        {showGlobalSearch && <NoahGlobalSearch />}
        {publicStore && gridHome && !preview && <button type="button" className={styles.feedControlsButton}
          popoverTarget="noah-mobile-feed-controls" aria-label={t('一覧の表示設定')}><SlidersHorizontal size={22} aria-hidden="true"/></button>}
        {eveChatPage ? <div className={eveNavigationStyles.control}>
          <button type="button" className={eveNavigationStyles.trigger} data-support={hasSupport || undefined} popoverTarget="eve-navigation"
            aria-controls="eve-navigation" aria-expanded={eveNavigationOpen} aria-haspopup="true"
            aria-label={t('メインメニュー')} title={remaining ?? t('メインメニュー')}
            onClick={event => {
              // ポインターを重ねて開いた直後のクリックで閉じない。再クリックとタップは通常の切替。
              if (openedByHover.current && event.detail > 0) event.preventDefault();
              openedByHover.current = false;
            }}
            onPointerMove={event => { if (event.pointerType !== 'touch') openEveNavigation(); }}
            onPointerLeave={event => { if (event.pointerType !== 'touch') scheduleEveNavigationClose(); }}>
            {primary && <NoahAllowanceDial allowance={primary} showDot={false} />}
            <span className={eveNavigationStyles.mark} aria-hidden="true"><Image src={orangeMark} width={40} height={40} alt="" unoptimized /></span>
            <span className={eveNavigationStyles.letter} aria-hidden="true">K</span>
          </button>
          <div ref={eveNavigationPopover} id="eve-navigation" popover="auto" className={eveNavigationStyles.menu}
            aria-label={t('メインメニュー')} onBeforeToggle={event => {
              if (event.newState === 'closed') {
                openedByHover.current = false;
                setAccountOpen(false);
              }
            }}
            onToggle={event => setEveNavigationOpen(event.currentTarget.matches(':popover-open'))}
            onPointerEnter={event => { if (event.pointerType !== 'touch') clearEveNavigationClose(); }}
            onPointerLeave={event => { if (event.pointerType !== 'touch') scheduleEveNavigationClose(); }}>
            <nav className={eveNavigationStyles.links} data-account-open={accountOpen || undefined} aria-label={t('メインメニュー')}>
              {eveNavigationItems.map(item => <Link key={item.label} href={item.href} prefetch={false}
                aria-current={item.current ? 'page' : undefined} onClick={rememberEveChat}>
                <span>{t(item.label)}</span><small>{item.detail}</small>
              </Link>)}
              {!accountOpen && supportLink}
              <button type="button" aria-expanded={accountOpen} aria-controls="eve-account"
                onClick={() => setAccountOpen(open => !open)}>
                {accountOpen ? <ArrowLeft size={18} aria-hidden="true" /> : <UserRound size={18} aria-hidden="true" />}
                {accountOpen ? t('戻る') : t('アカウント')}
              </button>
            </nav>
            <div id="eve-account" className={eveNavigationStyles.account} hidden={!accountOpen}>{menu}</div>
          </div>
        </div> : menu}
      </header>
      <div className={gridHome ? styles.gridBody : styles.content} data-public-editorial={publicEditorialPage || undefined} id="noah-content" ref={content} tabIndex={-1}>{navigating && opening ? <NoahDetailPending href={opening.href} card={opening.card} /> : children}</div>
      {publicStore && gridHome && !preview && <nav className={styles.mobileHomeNav} aria-label={t('ホーム')}>
        {/* 下の 3 つは「ホーム／検索／保存」（spec-250 の決めた事 4）。この帯はホームにだけ出るので、ホームはいつも今いる所。 */}
        <Link href={base} onClick={goHome} aria-current="page"><Home size={21} aria-hidden="true"/><span>{t('ホーム')}</span></Link>
        <button type="button" onClick={() => requestNoahGlobalSearch()}><Search size={21} aria-hidden="true"/><span>{t('検索')}</span></button>
        <Link href={noahManagementHref('cloud', 'saved', { tab: 'boards' })}><Bookmark size={21} aria-hidden="true"/><span>{t('保存')}</span></Link>
      </nav>}
      {eveChatPage && <EveSupportStudio key={supportOwner ?? 'session'} owner={supportOwner}
        locale={locale} open={supportOpen} onClose={closeSupport} onUnread={setHasSupport} />}
      <NoahNavigationFeel path={pathname} search={searchParams.toString()} content={content} previewing={!!opening} />
    </div>
  </NoahSurfaceContext.Provider></NoahDetailNavigation.Provider>;
}
