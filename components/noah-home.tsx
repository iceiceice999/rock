'use client';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import NoahPinHome from './noah-pin-home';
import { useNoahShelfOpen } from './noah-shelf-open';
import NoahCompanionTutorial from './noah-companion-tutorial';
import NoahLoading from './noah-loading';
import { useState, type ReactNode } from 'react';
import type { NoahSurfaceMode } from '@/lib/noah-surface';
import { noahHomeView } from '@/lib/noah-page-routes';
import { noahCanGoBack } from '@/lib/noah-back-navigation';
import { announceNoahSearch, useNoahLiveSearch } from './noah-live-search';
const MarketDetail = dynamic(() => import('./sky-marketplace'), { ssr: false, loading: () => <NoahLoading variant="page" /> });
// ホームの最初の列（パッケージ。task 126 の 3.2）。棚が開いている時だけ要るので、その時に読む。
const NoahPackageRow = dynamic(() => import('./noah-package-row'));
// Search and legacy timeline anchors use the same home, without replacing it.
export default function NoahHome({ mode = 'local', tools }: { mode?: NoahSurfaceMode; base?: string; tools?: ReactNode }) {
  const params = useSearchParams();
  const router = useRouter();
  const shelfOpen = useNoahShelfOpen();
  const view = mode === 'public' ? noahHomeView(params) : undefined;
  // スマホの並びの 1 枚にした列が、読めない・載る物が無いと分かったら、並びから外す（何も無い 1 枚を残さない）。
  const [noPackages, setNoPackages] = useState(false);
  function closeMarketDetail() {
    if (noahCanGoBack(window as unknown as Parameters<typeof noahCanGoBack>[0])) { router.back(); return; }
    const url = new URL(window.location.href); url.searchParams.delete('package'); url.searchParams.delete('model');
    router.replace(url.pathname + url.search + '#timeline', { scroll: false });
  }
  // 頭の検索欄で打っている途中の語（あれば）を、URL の語より先に使う。
  const query = useNoahLiveSearch((params.get('q') ?? params.get('collectionQuery') ?? '').slice(0, 200));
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
  const packages = shelfOpen && mode === 'public' && !query && !source && !tools;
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
  return <>
    {/* ホームの最初の列はパッケージ、単発の一覧はその下（本人の決定 2026-11-22「パッケージを上、単発は下」。task 126 の 3.2）。棚が誰にでも開いている時だけ。探している間・絞っている間は出さない。
        置き場所は、今の並べ方を知っている NoahPinHome が決める。PC は一覧の上（相棒の案内の次）。スマホの表紙の格子（本人の 2026-12-05 の形。表紙はヘッダーの直下）では、
        表紙の最初のまとまりの後の 1 段。スマホで 1 枚ずつ見る時は、並びの、願いの入口の次の 1 枚（task 171。一覧の上に置くと、画面に固定の並びの下に隠れる）。 */}
    <NoahPinHome key={`${view ?? ''}:${source}`} view={view === 'discover' ? view : undefined} searchQuery={query} initialSource={source} onClearQuery={clearQuery} companion={mode === 'public' && view !== 'discover' && !query && !source && !tools ? <NoahCompanionTutorial/> : undefined} mobileHome={mode === 'public' && !tools} showFirstJobs={mode === 'public' && !query}
      packages={packages ? <NoahPackageRow/> : undefined}
      packagesPage={packages && !noPackages ? <NoahPackageRow deck onEmpty={() => setNoPackages(true)}/> : undefined}/>
    {tools}
  </>;
}
