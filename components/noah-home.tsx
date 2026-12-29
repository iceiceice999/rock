'use client';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import NoahPinHome from './noah-pin-home';
import { useNoahShelfOpen } from './noah-shelf-open';
import NoahCompanionTutorial from './noah-companion-tutorial';
import NoahLoading from './noah-loading';
import styles from './noah-pins.module.css';
import { useState, type ReactNode } from 'react';
import type { NoahSurfaceMode } from '@/lib/noah-surface';
import { noahHomeView } from '@/lib/noah-page-routes';
import { noahCanGoBack } from '@/lib/noah-back-navigation';
import { announceNoahSearch, useNoahLiveSearch } from './noah-live-search';
import type { NoahPinHomePage } from './noah-pin-home';
import type { EveShelfResult } from '@/lib/eve-shelf-results';
const CompanyTimeline = dynamic(() => import('./noah-company-timeline'), { loading: () => <NoahLoading variant="page" /> });
const MarketDetail = dynamic(() => import('./sky-marketplace'), { ssr: false, loading: () => <NoahLoading variant="page" /> });
const NoahReady = dynamic(() => import('./noah-ready'));
// パッケージの列（task 126 の 3.2）。棚が開いている時に読む。
const NoahPackageRow = dynamic(() => import('./noah-package-row'));
// Search and legacy timeline anchors use the same home, without replacing it.
export default function NoahHome({ mode = 'local', project, tools, section = 'home', initialPage, initialHowto, shelfResults }: { shelfResults?: EveShelfResult[]; mode?: NoahSurfaceMode; base?: string; project?: ReactNode; tools?: ReactNode; section?: 'home' | 'learn'; initialPage?: { key: string; page: NoahPinHomePage }; initialHowto?: boolean }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const shelfOpen = useNoahShelfOpen();
  const legacyWish = params.has('wish') || params.has('helper');
  const view = mode === 'public' && !legacyWish ? noahHomeView(params) : undefined;
  // スマホの並びの 1 枚にした列が、読めない・載る物が無いと分かったら、並びから外す（何も無い 1 枚を残さない）。
  const [noPackages, setNoPackages] = useState(false);
  function closeMarketDetail() {
    if (noahCanGoBack(window as unknown as Parameters<typeof noahCanGoBack>[0])) { router.back(); return; }
    const url = new URL(window.location.href); url.searchParams.delete('package'); url.searchParams.delete('model');
    router.replace(url.pathname + url.search + '#timeline', { scroll: false });
  }
  // 頭の検索欄で打っている途中の語（あれば）を、URL の語より先に使う。
  const query = useNoahLiveSearch((params.get('q') ?? params.get('collectionQuery') ?? '').slice(0, 200));
  if (project) return project;
  const packageKey = params.get('package')?.slice(0, 256), model = packageKey ? null : params.get('model')?.slice(0, 200);
  if (packageKey || model) {
    const back = new URLSearchParams(params.toString());
    back.delete('package');
    back.delete('model');
    const returnHref = `/noah${back.size ? `?${back}` : ''}#timeline`;
    return <MarketDetail key={`${packageKey ?? ''}:${model ?? ''}`} initialPackageKey={packageKey ?? null}
      initialModel={model ?? null} detailsOnly onClose={closeMarketDetail} returnHref={returnHref} />;
  }
  const source = params.get('collectionSource') ?? '';
  const topic = params.get('collectionTopic') ?? '';
  const packages = section === 'home' && shelfOpen && mode === 'public' && !query && !source && !topic && !tools;
  function clearQuery() {
    const url = new URL(window.location.href);
    const inUrl = url.searchParams.has('q') || url.searchParams.has('collectionQuery');
    url.searchParams.delete('q'); url.searchParams.delete('collectionQuery');
    // 打っている途中の語だけで絞っていた時は、ページを読み直さずに、欄と一覧を元に戻す。
    if (!inUrl && typeof document !== 'undefined' && 'querySelectorAll' in document) {
      for (const input of document.querySelectorAll<HTMLInputElement>('input[type="search"][name="q"]')) input.value = '';
      announceNoahSearch('');
      return;
    }
    if (view === 'discover') url.searchParams.set('view', 'discover');
    window.location.assign(url.pathname + url.search + '#noah-collection');
  }
  const mascots = pathname === '/noah' && section === 'home' && mode === 'public'
    && !tools && !query && !source && !topic && !legacyWish
    && !params.has('pack') && !params.has('revenueAgent');
  const eraParam = params.get('era');
  const showConnections = mode === 'public' && section === 'home' && params.get('tab') === 'ready' && !tools && !query && !source && !topic;
  // 棚が開いている場合、PC の正規ホームは、単発 Agent 一覧の直前に置く。
  // 旧 1 枚表示の深いリンクでは、願いの入口の次の 1 枚を維持する。
  const home = <NoahPinHome key={`${section}:${view ?? ''}:${source}:${params.get('tab') ?? ''}`} learn={section === 'learn'} view={view === 'discover' ? view : undefined} searchQuery={query} initialPage={initialPage} initialHowto={initialHowto} shelfResults={shelfResults} initialSource={source} onClearQuery={clearQuery} companion={mode === 'public' && view !== 'discover' && !query && !source && !tools ? <NoahCompanionTutorial/> : undefined} mobileHome={section === 'home' && mode === 'public' && !tools} showFirstJobs={section === 'home' && mode === 'public' && !query}
      activity={mode === 'public' && section === 'home' && !query && !tools ? <CompanyTimeline cards={initialPage?.page.items} /> : undefined}
      mascotEra={mascots ? eraParam : undefined}
      packages={packages ? <NoahPackageRow/> : undefined}
      packagesPage={packages && !noPackages ? <NoahPackageRow deck onEmpty={() => setNoPackages(true)}/> : undefined}/>;
  return <>
    {showConnections && <NoahReady connectionsOnly />}
    {tools ? <div className={styles.besideTools}>{home}</div> : home}
    {tools}
  </>;
}
