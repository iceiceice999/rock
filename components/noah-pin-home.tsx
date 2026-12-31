'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import NoahResultTimeline from './noah-result-timeline';
import NoahCreateStart from './noah-create-start';
import NoahTimelineModels from "./noah-timeline-models";
import type { EveShelfResult } from '@/lib/eve-shelf-results';
import { useSearchParams } from 'next/navigation';
import type { NoahFirstJob } from '@/lib/noah-first-jobs';
import { useNoahLocale } from './noah-locale';
import { NOAH_DESIRE_LABELS, noahPinShape, noahPinTopic } from '@/lib/noah-pins';
import { NOAH_COLLECTION_LABELS, NOAH_COLLECTION_SOURCES } from '@/lib/noah-collection';
import { isNoahWidePinVideo } from '@/lib/noah-pin-video';
import { NoahAgentPin, NoahAgentPinGrid } from './noah-agent-pin';
import NoahRecommendations from './noah-recommendations';
import NoahPinGrid, {type NoahPinView} from './noah-pin-grid';
import { NoahRevenuePackCard, NoahRevenuePackDetail } from './noah-revenue-pack';
import Link from 'next/link';
import { ArrowDown, ChevronDown } from 'lucide-react';
import RevenueAgentDetail from './noah-combination-entry';
import type { ServiceCombination } from '@/lib/noah-combinations';
import NoahLoading from './noah-loading';
import { useNoahAutoPage } from './use-noah-auto-page';
import NoahSwipeCard, { noahHasInlineConnection } from './noah-swipe-card';
import { NoahAdultNotice, useNoahAdultAllowed } from './noah-adult';
import { noahAdultCard } from '@/lib/noah-adult';
import NoahHomeVideoPins from './noah-home-video-pins';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_WISH_CAST, noahCastOrder } from '@/lib/noah-wish-cast';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import NoahDeck, { noahDeckBrowse, type NoahDeckPage } from './noah-deck';
import { NoahHelperPage, NoahWishHero, NoahWishView, newNoahWishDraft, useNoahNow } from './noah-wish-home';
import NoahStorefront from './noah-storefront';
import NoahSearchEmpty from './noah-search-empty';
import NoahSearchNear from './noah-search-near';
import NoahHowtoCard, { useNoahHowtoCard } from './noah-howto-card';
import { NoahHomeSignals, noahSearchSettled } from './noah-home-signals';
import { useNoahBrowserReady } from './noah-browser-ready';
import { noahBrowserStarted } from '@/lib/noah-browser-start';
import styles from './noah-pins.module.css';
import wish from './noah-wish.module.css';
import { noahHomePageKey } from '@/lib/noah-home-first-page-key';
import type { NoahDirectoryOrder } from '@/lib/noah-agent-directory';
import NoahHomeGuide from './noah-home-guide';
import { useNoahIdle } from './use-noah-idle';
import NoahNeedPanel from './noah-need-panel';
import NoahDailyPiece from './noah-daily-piece';
import NoahHomeMascots, { NoahMascotMotionToggle } from './noah-home-mascots';
/** Noah の小さな Agent のカードなら、その id（noah-pin-grid.tsx の noahInstantOf と同じ式。ここでは値として import しない。試験の台が部品ごと差し替えるため）。 */
const noahInstantOf = (card: Pick<NoahPinView, 'instant'>): NoahInstantId | null =>
  card.instant && Object.hasOwn(NOAH_WISH_CAST, card.instant) ? card.instant as NoahInstantId : null;
const mobileQuery = '(max-width: 600px)';
const isMobile = () => typeof window.matchMedia === 'function' && window.matchMedia(mobileQuery).matches;
function watchMobile(notify: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
/** 収益業務パックと、準備のできた収益の Agent のカードは、一覧の先頭から何枚より後ろに置くか（仕様書 250 の 2.2。最初の画面から外す）。 */
const FEATURED_AFTER = 30;
/** 動く表紙が無い並び（出た順・ランキングなど）で、一覧より上から移した物を、先頭から何枚の後に置くか（候補。R-noah-home-10。スマホの 2 列で段がそろい、5 枚目までの表紙の決まりにも当たらない数）。 */
const AFTER_FIRST_CARDS = 6;
function featuredCard(id: string, name: string, summary: string, href: string): NoahPinView {
  return { id, name, summary, href, external: false, host: null, provider: 'Noah', users: 0,
    oneTap: false, savedIn: [], shape: noahPinShape(id), topic: noahPinTopic(name, summary) };
}

export type NoahPinHomePage={items:NoahPinView[];nextCursor:string|null;ownerScope:string|null;total:number;firstJobs?:NoahFirstJob[];near?:boolean};
type Page = NoahPinHomePage;

// Only retry list GETs. A rejected fetch, a truncated response or a temporary
// gateway failure gets one more try. Do not repeat a stale cursor or a 4xx.
async function readList(params: string, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    if (signal.aborted) throw Error('一覧を読み込めませんでした。');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 10_000);
    let retry = true;
    try {
      const r = await fetch(`/api/noah/discover?${params}`, { cache: 'no-store', signal: controller.signal });
      retry = r.ok || [500, 502, 503, 504].includes(r.status);
      const page = await r.json() as Page & {error?: string; restart?: boolean};
      if (!attempt && retry && !r.ok) continue;
      return { r, page };
    } catch {
      if (attempt || !retry || signal.aborted) throw Error('一覧を読み込めませんでした。再試行してください。');
    } finally {
      signal.removeEventListener('abort', cancel);
      clearTimeout(timer);
    }
  }
}

export default function NoahPinHome({fallback,searchQuery='',initialSource='',onClearQuery,showFirstJobs=false,mobileHome=false,learn=false,view,companion,packages,packagesPage,initialHowto,initialPage,mascotEra,activity,shelfResults}:{activity?:ReactNode;shelfResults?:EveShelfResult[];fallback?:ReactNode;searchQuery?:string;initialSource?:string;onClearQuery?:()=>void;showFirstJobs?:boolean;mobileHome?:boolean;learn?:boolean;view?:'discover';companion?:ReactNode;
  /** パッケージの列（task 126 の 3.2）。PC の正規ホームでは単発 Agent 一覧の直前に置く。 */
  packages?:ReactNode;
  /** スマホで 1 枚ずつ見る時のパッケージの列。並びの、願いの入口の次の 1 枚にする（一覧の上に置くと、画面に固定の並びの下に隠れる）。 */
  packagesPage?:ReactNode;
  initialHowto?: boolean;
  mascotEra?: string | null;
  /** The server-rendered first page, when the request was the plain home. */
  initialPage?: { key: string; page: Page }}) {
  const params=useSearchParams();
  const {t,locale}=useNoahLocale();
  const now = useNoahNow();
  const phone = useSyncExternalStore(watchMobile, isMobile, () => false);
  const [singleCard, setSingleCard] = useState(false);
  // 願いの欄は一覧の中にあり、並べ方やジャンルを変えて一覧を読み直すと作り直される。打った途中の字は、作り直されないここで持つ。
  const [wishDraft] = useState(newNoahWishDraft);
  const mobile = phone && !searchQuery && (!mobileHome || singleCard);
  const mobileFeed = mobileHome && !singleCard;
  const frontPage = mobileFeed && !searchQuery;
  const controlsInPopover = frontPage && phone;
  function changeHomeLayout(single: boolean) {
    window.scrollTo({ top: 0 });
    setSingleCard(single);
  }
  const [passed, setPassed] = useState<{ id: string; name: string; skipped: boolean }[]>([]);
  const passedIds = new Set(passed.map(item => item.id));
  const lastPassed = passed.at(-1);
  // 「見送りました・元に戻す」の知らせは、6 秒で消す（全画面の並びの絵を、隠したままにしない）。
  const [undoHidden, setUndoHidden] = useState(0);
  useEffect(() => {
    if (!passed.length) return;
    const count = passed.length;
    const timer = setTimeout(() => setUndoHidden(count), 6000);
    return () => clearTimeout(timer);
  }, [passed.length]);
  const [revenueAgents, setRevenueAgents] = useState<ServiceCombination[] | null>(null);
  const [source,setSource]=useState(params.get('collectionSource')??initialSource),[attempt,setAttempt]=useState(0);
  const [topic,setTopic]=useState(params.get('collectionTopic')??'');
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [order,setOrder]=useState<NoahDirectoryOrder>('hot');
  const prioritizeVideos = showFirstJobs && !searchQuery && !source && !topic && order === 'hot';
  const browserReady=useNoahBrowserReady();
  const initialKey = noahHomePageKey({q:searchQuery,source,order,lang:locale,topic,firstJobs:showFirstJobs,homeVideos:prioritizeVideos,learn});
  const [state,setState]=useState<{key:string;page?:Page;error?:string;more?:boolean;restart?:boolean;
    /** 保存先ができる前に読み始めた頁（返った ownerScope が null でも、本人がいないとは限らない。docs/noah/spec-251-first-result.md の 2.4）。 */
    early?:boolean} | undefined>(() => initialPage?.key === initialKey ? { key: initialPage.key, page: initialPage.page, early: !browserReady } : undefined);
  // 初めての人に、一覧の 1 枚目で「使い方」を 1 回だけ見せる（仕様書 250 の 2.4 の 2。見せるかどうかは components/noah-howto-card.tsx が決める）。
  const howto = useNoahHowtoCard(initialHowto);
  // 一覧の API に、今の言葉をいつも渡す（仕様書 251 の 1.1。日本語の時だけ、Noah の小さな Agent が一覧に入り、ホームの先頭の列で並ぶ）。続きの頁も、この key から同じ lang で読む。
  // 「学ぶ」の頁（learn。一覧の上から何枚かを「人気」に出す）は、ホームの先頭の列で並べ替えないよう、言葉を渡さない（今と同じ並び）。
  const key=initialKey,current=state?.key===key?state:undefined;
  const hasFirstPage = Boolean(current?.page);
  const idle = useNoahIdle();
  // ホームの本物の場所を指す案内（R-noah-home-05）。auto は、使い方のカードが出る人（初めての人）にだけ、1 段目を自動で出す。自動で出すのは 1 回だけ（出した印は components/noah-home-guide.tsx が残す）。
  // ホームを指す案内の ?guide=1 だけ一度で外す。「学ぶ」の共有リンクは残す。
  const [guide, setGuide] = useState<'auto' | 'open' | 'closed'>(() => showFirstJobs && params.get('guide') === '1' ? 'open' : 'auto');
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('guide') !== '1') return;
    url.searchParams.delete('guide');
    window.history.replaceState(window.history.state, '', url);
  }, []);
  const closeGuide = useCallback(() => {
    setGuide('closed');
    document.getElementById?.('noah-collection')?.focus({ preventScroll: true });
  }, []);
  function openGuide() {
    if (singleCard) changeHomeLayout(false);
    setGuide('open');
  }
  // 文字の入口「シルバ: 銘柄情報」が、2 体の部品の銘柄情報を開くための口（R-noah-home-11）。
  const silvaSheet = useRef<(() => void) | null>(null);
  const generation=useRef(0), inFlight=useRef<string|null>(null);
  const listRequest=useRef<AbortController | null>(null);
  const previousInitial=useRef(initialPage);
  // 保存先（docs/noah/spec-251-first-result.md の 2.4）。一覧は、保存先を待たずに読む（登録なしの一覧が返る）。
  // 保存先ができた後で、今の頁に本人の印（ownerScope）が無ければ、?scope=1 で印だけを読んで入れる（カードは読み直さない）。
  const scopeRequest=useRef<Promise<string|null>|null>(null), scopeAsked=useRef('');
  const [scopeSettled,setScopeSettled]=useState('');
  function ownerScopeNow():Promise<string|null>{
    const requestKey=key;
    // 門の外（ready の既定は true）では、保存先を待たない（門が無いので、待ちを解く人がいない）。
    if (scopeRequest.current) return scopeRequest.current;
    const request: Promise<string|null> = (browserReady?Promise.resolve():noahBrowserStarted()).then(async()=>{
      const r=await fetch('/api/noah/discover?scope=1',{cache:'no-store'});
      const body=await r.json() as {ownerScope?:string|null};
      if(!r.ok || scopeRequest.current !== request)throw Error('scope');
      const scope=typeof body.ownerScope==='string'?body.ownerScope:null;
      if(scope)setState(old=>old?.page && old.page.ownerScope===null?{...old,page:{...old.page,ownerScope:scope}}:old);
      return scope;
    }).finally(()=>{
      if (scopeRequest.current !== request) return;
      scopeRequest.current=null;
      setScopeSettled(requestKey);
    });
    scopeRequest.current = request;
    return request;
  }
  const pageScope=current?.page?current.page.ownerScope:undefined, early=Boolean(current?.early);
  useEffect(()=>{
    if(!browserReady || !early || pageScope!==null || scopeAsked.current===key)return;
    scopeAsked.current=key;
    void ownerScopeNow().catch(()=>undefined);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- ownerScopeNow は、今の key と browserReady だけを使う（どちらも並べてある）。
  },[browserReady,early,pageScope,key]);
  // 保存先か本人の印を待っている間（保存と「表示しない」は押せて、印が入ってから送る）。
  const scopeWaiting=pageScope===null && (!browserReady || (early && scopeSettled!==key));
  const picker = params.get('evePick');
  const llmQuery = Boolean(picker) && searchQuery.trim().toLowerCase() === 'llm';
  const llmTab = llmQuery && !source && !topic;
  const tab = params.get('tab');
  const [activityOpen, setActivityOpen] = useState(tab === 'activity' || tab === 'companies');
  function toggleActivity() {
    const url = new URL(window.location.href);
    if (activityOpen) {
      if (tab === 'activity' || tab === 'companies') url.searchParams.delete('tab');
      if (url.hash === '#noah-activity') url.hash = '';
      window.history.replaceState(window.history.state, '', url);
    }
    setActivityOpen(!activityOpen);
  }
  const [pickedCard, setPickedCard] = useState<NoahPinView>();
  const selecting = Boolean(llmTab && picker);
  function navigateTab(href: string) {
    // 「相談に戻る」は直前のタブを経由せず、元のEveを開く。
    if (picker) window.location.replace(href);
    else window.location.assign(href);
  }
  function openLlmTab() {
    if (llmTab) return;
    const next = new URLSearchParams({ q: 'LLM' });
    if (picker) next.set('evePick', picker);
    navigateTab('/noah?' + next + '#timeline-llm');
  }
  function leaveLlmTab(key: 'collectionSource' | 'collectionTopic', value: string) {
    const next = new URLSearchParams(params.toString());
    for (const name of ['q', 'collectionQuery', 'collectionSource', 'collectionTopic']) next.delete(name);
    if (value) next.set(key, value);
    navigateTab('/noah' + (next.size ? '?' + next : '') + '#timeline');
  }
  function chooseSource(value:string){
    if (llmQuery) return leaveLlmTab('collectionSource', value);
    if (activityOpen) toggleActivity();
    setSource(value);setTopic('');
    const url=new URL(window.location.href);
    if(view === 'discover') url.searchParams.set('view', 'discover');
    if(value)url.searchParams.set('collectionSource',value);else url.searchParams.delete('collectionSource');
    url.searchParams.delete('collectionTopic');
    window.history.replaceState(window.history.state,'',url);
  }
  function chooseTopic(value:string){
    if (llmQuery) return leaveLlmTab('collectionTopic', value);
    if (activityOpen) toggleActivity();
    setTopic(value); if(value)setSource('');
    const url=new URL(window.location.href);
    if(value){url.searchParams.set('collectionTopic',value);url.searchParams.delete('collectionSource');}
    else url.searchParams.delete('collectionTopic');
    window.history.replaceState(window.history.state,'',url);
  }
  useEffect(()=>{
    const restore=()=>{
      const search=new URLSearchParams(window.location.search);
      setSource(search.get('collectionSource')??initialSource);
      setTopic(search.get('collectionTopic')??'');
    };
    window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
  },[initialSource]);
  useEffect(()=>{
    const version=++generation.current,controller=new AbortController(),early=!browserReady;
    listRequest.current=controller;
    inFlight.current=null;
    const replaced = previousInitial.current !== initialPage;
    previousInitial.current = initialPage;
    if (initialPage?.key === key && replaced) {
      // A new server page may have the same query but a different viewer.
      // Release the old continuation and never append its result to this page.
      scopeRequest.current = null;
      scopeAsked.current = '';
      setScopeSettled('');
      setState({ key, page:initialPage.page, early });
      return () => controller.abort();
    }
    if (initialPage?.key === key && current?.page && attempt === 0) return () => controller.abort();
    void readList(key,controller.signal).then(({r,page})=>{
      if(!r.ok || !Array.isArray(page.items))throw Error(page.error??'一覧を読み込めませんでした。');
      if(version===generation.current)setState({key,page,early});
    }).catch(e=>{if(!controller.signal.aborted && version===generation.current)setState({key,error:e.message});});
    return ()=>controller.abort();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 保存先ができても、一覧は読み直さない（読み始めた時に保存先があったかだけを覚える。2.4）。
  },[key,attempt,initialPage]);
  useEffect(() => {
    // The server-rendered first page already puts a card on screen. Otherwise
    // wait for the browser to become idle before fetching below-the-fold data.
    if (!showFirstJobs || (!idle && !hasFirstPage)) return;
    const abort = new AbortController();
    void fetch('/api/noah/combinations', { signal: abort.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const items = await response.json() as ServiceCombination[];
        if (!Array.isArray(items)) throw Error();
        if (!abort.signal.aborted) setRevenueAgents(items);
      }).catch(() => { if (!abort.signal.aborted) setRevenueAgents([]); });
    return () => abort.abort();
  }, [showFirstJobs, idle, hasFirstPage]);
  // 検索の結果（最初の頁）が来た時に、検索の数を数える部品へ渡す（仕様書 250 の 2.4 の 3）。同じ key では 1 回だけ。
  const settledKey = useRef('');
  const searchTotal = searchQuery.trim() && current?.page ? current.page.total : null;
  useEffect(() => {
    if (searchTotal === null || settledKey.current === key) return;
    settledKey.current = key;
    noahSearchSettled(searchQuery, searchTotal);
  }, [key, searchQuery, searchTotal]);
  async function more(){
    if(!current?.page?.nextCursor || current.more || inFlight.current || !listRequest.current)return;
    const cursor=current.page.nextCursor,version=generation.current, requestKey=`${key}:${version}:${cursor}`;
    inFlight.current=requestKey;
    setState({...current,more:true,error:undefined});
    try{
      const params=new URLSearchParams(key);params.set('cursor',cursor);params.delete('firstJobs');
      const {r,page}=await readList(params.toString(),listRequest.current.signal);
      if(r.status===409 && page.restart){
        if(version!==generation.current)return;
        if(page.ownerScope!==current.page.ownerScope){setState(undefined);setAttempt(n=>n+1);return;}
        setState(old=>old?.key===key?{...old,more:false,error:page.error,restart:true}:old);
        return;
      }
      if(!r.ok || !Array.isArray(page.items))throw Error(page.error??'続きを読み込めませんでした。');
      if(version!==generation.current)return;
      if(page.nextCursor===cursor)throw Error('続きを確認できませんでした。再試行してください。');
      // 本人が変わった時は、最初から読み直す。ただし、前の頁を登録なしで読んだ（ownerScope が null）時は、保存先ができた本人の印を受け取って続ける
      // （API は、並びが同じ時だけ続きを返す。docs/noah/spec-251-first-result.md の 2.4 の (1)）。
      if(current.page.ownerScope!==null && page.ownerScope!==current.page.ownerScope){setState(undefined);setAttempt(n=>n+1);return;}
      const known=new Set(current.page.items.map(i=>i.feedbackId??i.id));
      setState(old=>old?.key===key && old.page ? {key,page:{...page,near:old.page.near || page.near,firstJobs:old.page.firstJobs,items:[...old.page.items,...page.items.filter(i=>{const id=i.feedbackId??i.id;if(known.has(id))return false;known.add(id);return true;})]}}:old);
    }catch(e){if(version===generation.current)setState(old=>old?.key===key?{...old,more:false,error:e instanceof Error?e.message:'続きを読み込めませんでした。'}:old);}
    finally{if(inFlight.current===requestKey)inFlight.current=null;}
  }
  async function hide(id:string){
    if(!current?.page)return;
    const version=generation.current;
    // 本人の印がまだ無い時（保存先ができる前に押した時を含む）は、保存先と本人の印を待ってから送る（2.4 の (2)）。
    // それでも印が無い（登録なしのまま）時は、今のとおり空の印で送り、失敗を伝える。
    const ownerScope=current.page.ownerScope ?? await ownerScopeNow().catch(()=>null);
    if(version!==generation.current)return;
    const r=await fetch('/api/noah/boards',{method:'POST',headers:{'Content-Type':'application/json','X-Rock-Owner-Scope':ownerScope??''},body:JSON.stringify({action:'hide',familyId:id})});
    if(version!==generation.current)return;
    if(r.ok)setState(old=>{
      if(old?.key!==key || !old.page)return old;
      const projectId=old.page.items.find(item=>item.id===id)?.feedbackId??id;
      const firstJobs=old.page.firstJobs?.filter(job=>!job.href || new URL(job.href,window.location.href).searchParams.get('project')!==projectId);
      return {...old,page:{...old.page,firstJobs,items:old.page.items.filter(item=>item.id!==id)}};
    });
    else setState({...current,error:'非表示にできませんでした。再試行してください。'});
  }
  const selectedRevenueAgent = params.get('revenueAgent');
  const revenueParams = new URLSearchParams(params.toString());
  revenueParams.delete('revenueAgent');
  revenueParams.delete('pack');
  const timelineHref = revenueParams.size ? `/noah?${revenueParams}#timeline` : '/noah#timeline';
  const packParams = new URLSearchParams(revenueParams);
  packParams.set('pack', 'revenue');
  const featured = showFirstJobs && !searchQuery && !source &&
    (topic === 'greed' || (!topic && (view === 'discover' || current?.page?.items.length !== 0)));
  const packHref = `/noah?${packParams}`;
  // 準備中（state === 'preparing'）の収益の Agent は、ホームの一覧に出さない。`/noah?revenueAgent=<id>` で直接開く道は、上の revenueAgents から開く（仕様書 250 の 2.2）。
  const revenueCards = featured ? (revenueAgents ?? []).filter(item => item.state !== 'preparing').map(item => {
    const next = new URLSearchParams(revenueParams);
    next.set('revenueAgent', item.id);
    return { item, href: `/noah?${next}` };
  }) : [];
  // 収益業務パックと、準備のできた収益の Agent は、先頭から 30 枚より後ろに置く。読み込んだカードが 30 枚より少なく続きがある間は、
  // まだ置かない（20 枚の時に末尾に出て、続きを読んだ時に位置が動かないように）。続きが無い時（一覧が 30 枚より短い時）は、末尾に置く。
  const loadedItems = current?.page?.items ?? [];
  const featuredReady = Boolean(current?.page) && (loadedItems.length >= FEATURED_AFTER || !current?.page?.nextCursor);
  const timelineEntries = featured && !mobile && featuredReady
    ? [
        <NoahRevenuePackCard key="noah-revenue-pack" href={packHref} />,
        ...revenueCards.map(({ item, href }) => <NoahAgentPin key={item.id} id={item.id} name={item.title} summary={item.summary}
          href={href} meta={t(item.state === 'ready' ? '準備票を作る · 広告を含む場合があります' : '利用条件を確認する')} />),
      ] : [];
  // 成人向け・顔の差し替えの紹介は、「18 歳以上です」と答えた人にだけ見せる（lib/noah-adult.ts）。かくした数は、一覧の上に出す。
  const adultAllowed = useNoahAdultAllowed();
  const items = adultAllowed ? loadedItems : loadedItems.filter(item => !noahAdultCard(item));
  const hiddenAdult = loadedItems.length - items.length;
  const mobileFeatured = featured && mobile ? [
    featuredCard('noah-revenue-pack', '収益業務パック', '商品設計、納品サンプル、提案書を3つの担当で作る', packHref),
    ...revenueCards.map(({ item, href }) => ({
      ...featuredCard(item.id, item.title, item.summary, href),
      notice: item.state === 'ready' ? 'noah-ad' as const : undefined,
    })),
  ] : [];
  // スマホの並びの順（1 画面に 1 枚）: 動画の付いた Agent → その場で接続できる Agent → ほか。
  // 収益業務パックと収益の Agent（mobileFeatured）は、この並びの 30 枚目の後に入れる（PC の格子と同じ決まり。仕様書 250 の 2.2）。
  // 30 枚目は、見送った物も数えた並びで決める（見送るたびに後ろへ逃げないように）。見送った物は、入れた後で外す。
  // 一覧に Noah の小さな Agent が入っている時（日本語。仕様書 251 の 1.2）は、それを動画の次に置く（日本語のホームの先頭の列は、小さな Agent から始まる）。
  const video = (item: NoahPinView) => prioritizeVideos && Boolean(item.homeVideo);
  const instant = (item: NoahPinView) => noahInstantOf(item) !== null;
  const listHasInstants = items.some(instant);
  const sequence = mobile && current?.page ? [
    ...items.filter(video),
    ...items.filter(item => !video(item) && instant(item)),
    ...items.filter(item => !video(item) && !instant(item) && noahHasInlineConnection(item)),
    ...items.filter(item => !video(item) && !instant(item) && !noahHasInlineConnection(item)),
  ] : [];
  const featuredAt = featuredReady ? Math.min(FEATURED_AFTER, sequence.length) : null;
  const ordered = (featuredAt === null ? sequence : [...sequence.slice(0, featuredAt), ...mobileFeatured, ...sequence.slice(featuredAt)])
    .filter(item => !passedIds.has(item.id));
  // 願いの入口（なにがほしい？）と、Noah の小さな Agent は、ホームで、日本語の時に出す（最初の相手は日本・日本語。2026-11-21）。
  // 検索中は、入口を出さない（探した結果だけを、2 列の一覧で見せる）。
  const wishHome = view !== 'discover' && showFirstJobs && locale === 'ja' && !searchQuery;
  // 一覧に小さな Agent が入っている時は、並びの中の 1 枚として出すので、2 枚ごとに足す処理はしない（同じ物を 2 回出さない）。
  const helperIds = wishHome && mobile && !topic && !source && now && !listHasInstants ? noahCastOrder(now).filter(id => !passedIds.has(`noah-wish:${id}`)) : [];
  const pass = (id: string, name: string, skipped: boolean) => setPassed(previous => previous.some(item => item.id === id) ? previous : [...previous, { id, name, skipped }]);
  const helperPage = (id: NoahInstantId): NoahDeckPage => ({ key: `noah-wish:${id}`, label: NOAH_WISH_CAST[id].name,
    render: () => <NoahHelperPage id={id} onSkip={() => pass(`noah-wish:${id}`, NOAH_WISH_CAST[id].name, true)} /> });
  // 案内の 1 段目が指すカード: 一番上の動く表紙。無ければ最初のカード。
  const guideCard = (items.find(video) ?? items[0])?.id;
  const deckPages: NoahDeckPage[] = [];
  let nextHelper = 0;
  ordered.forEach((card, index) => {
    // 小さな Agent のカードは、NoahSwipeCard ではなく、小さな Agent の頁にする。
    const helper = noahInstantOf(card);
    if (helper) { deckPages.push(helperPage(helper)); return; }
    const name = card.pinVideo ? card.name : card.pin?.title ?? card.name;
    const href = noahCardHref(card, Object.fromEntries(params)) ?? noahReadyDetailHref(card.id);
    deckPages.push({ key: `${current?.page?.ownerScope ?? ''}:${card.id}`, label: name, render: () => <div className={wish.cardPage}>
      <NoahSwipeCard fill card={card} href={href} ownerScope={current?.page?.ownerScope ?? null} onNext={skipped => pass(card.id, name, skipped)} />
    </div> });
    // 2 枚ごとに、Noah の小さな Agent を 1 枚入れる。
    if (index % 2 === 1 && nextHelper < helperIds.length) deckPages.push(helperPage(helperIds[nextHelper++]));
  });
  // 一覧を読んでいる間・一覧が短い時も、小さな Agent は見られる。
  if (nextHelper === 0) for (const id of helperIds.slice(0, ordered.length ? 1 : 3)) deckPages.push(helperPage(id));
  // パッケージの列は、スマホで 1 枚ずつ見る時、願いの入口（1 枚目。task 171）の次の 1 枚にする（単発の Agent より上。task 126 の「パッケージを上、単発は下」）。
  // PC では下の return で一覧の上（相棒の案内の次）に、スマホの表紙の格子（ホームの既定。本人の 2026-12-05 の形）では表紙の最初のまとまりの後に置く。
  // 並びの中で絞った時は出さない（絞ると、並びは 1 枚目の次へ動くので、そこに絞った Agent が来るように）。
  if (mobile && packagesPage && featured && !topic) deckPages.unshift({ key: 'noah-packages', label: t('パッケージ'), render: () => packagesPage });
  // スマホは、今の束を見終わった時に、続きを読む（残りが 3 枚より少なくなった時にも、並びが先に読む。components/noah-deck.tsx）。
  const canLoadMore = Boolean(current?.page && !current.more && !current.error && (!mobile || ordered.length === 0));
  const end = useNoahAutoPage(canLoadMore, current?.page?.nextCursor, more);
  if (wishHome && (params.get('wish') !== null || params.get('helper'))) return <NoahWishView wish={(params.get('wish') ?? '').slice(0, 400)} helper={params.get('helper')} />;
  if (showFirstJobs && params.get('pack') === 'revenue') return <NoahRevenuePackDetail returnHref={timelineHref} />;
  if (showFirstJobs && selectedRevenueAgent) {
    const item = revenueAgents?.find(agent => agent.id === selectedRevenueAgent);
    if (item) return <RevenueAgentDetail key={item.id} item={item} returnHref={timelineHref} />;
    if (!revenueAgents) return <NoahLoading variant="page" />;
    return <section className={styles.status} role="alert">
      <p>{t('このAgentの詳細を読み込めませんでした。')}</p>
      <Link href={timelineHref}>{t('ホームへ戻る')}</Link>
    </section>;
  }
  const availableJobs=current?.page?.firstJobs?.filter((job):job is NoahFirstJob & {href:string}=>job.href!==null);
  const genreLabel = Object.hasOwn(NOAH_DESIRE_LABELS, topic)
    ? t(NOAH_DESIRE_LABELS[topic as keyof typeof NOAH_DESIRE_LABELS]) : '';
  // 0 件の時は、NoahSearchEmpty の中に同じボタンがあるので、「検索条件をクリア」は出さない（仕様書 250 の 2.4 の 1）。
  const emptyPage = current?.page?.items.length === 0 && !timelineEntries.length;
  // 「ランキング」を選んだが、順位の付いたカードがまだ 1 枚も無い時の 1 行（数え始める前・つないだ人がまだいない時）。順位は、つないだ人がいるカードにだけ付く（R-noah-home-06）。
  // 検索・ジャンル・提供元で絞っている時は、順位があっても出さない（lib/noah-agent-directory-api.ts の showRanks）ので、この 1 行も出さない。
  // 並びを選ぶ所（一覧の表示設定）の中に出す。一覧より上には、物を足さない（R-noah-home-10）。
  const rankEmpty = order === 'rank' && !searchQuery.trim() && !source && !topic && Boolean(current?.page) && !emptyPage && !loadedItems.some(item => item.rank)
    && <output className={styles.rankNote} data-noah-rank-empty="">{t('まだ順位がありません。サインインしてつないだ人の数で、順位が決まります。')} {t('詳細の「つないだ人」とは、数え方が違います。')}</output>;
  const genres = <>
    <fieldset className={styles.timelineTabs} aria-label={t('ジャンル')} data-noah-guide="genre">
      <button type="button" aria-pressed={!source && !topic && !llmTab} onClick={()=>chooseSource('')}>{t('すべて')}</button>
      {picker && <button type="button" aria-pressed={llmTab} popoverTarget={selecting ? 'noah-llm-choices' : undefined} onClick={openLlmTab}>LLM{selecting && <ChevronDown size={14} aria-hidden="true" />}</button>}
      {Object.entries(NOAH_DESIRE_LABELS).map(([id,label])=><button key={id} type="button" aria-pressed={topic===id} onClick={()=>chooseTopic(id)}>{t(label)}</button>)}
    </fieldset>
    {!mobile && activity && !picker && <button type="button" className={styles.activityToggle}
      aria-expanded={activityOpen} aria-controls="noah-activity" onClick={toggleActivity}>
      {t('活動記録')}<ChevronDown size={14} aria-hidden="true" />
    </button>}
  </>;
  const tools = <div className={styles.timelineTools} id={llmTab ? 'timeline-llm' : undefined}>
      {!controlsInPopover && genres}
      {controlsInPopover && <div className={styles.timelineTabs}>
        {!view && wishHome && <button type="button" onClick={() => changeHomeLayout(true)}>{t('なにが ほしい？')}</button>}
        <Link className={styles.painEntry} href="/noah/pain">{t('困りごとから選ぶ')}</Link>
      </div>}
      <details className={styles.timelineOptions}>
        <summary aria-label={t('一覧の表示設定')} data-noah-guide="settings">＋</summary>
        <div className={styles.timelineMenu}>
          {!controlsInPopover && <Link className={styles.painEntry} href="/noah/pain">{t('困りごとから選ぶ')}</Link>}
          {mobileHome && phone && !searchQuery && <button type="button" className={styles.layoutSwitch}
            onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              changeHomeLayout(!singleCard);
            }}>{t(singleCard ? '2列で見る' : '1枚ずつ見る')}</button>}
          <label>{t('並び')}<select aria-label={t('並び')} value={order} onChange={event=>setOrder(event.target.value as NoahDirectoryOrder)}><option value="hot">{t('おすすめ順')}</option><option value="new">{t('出た順')}</option><option value="month">{t('この 1 か月')}</option><option value="rank">{t('ランキング')}</option></select></label>
          {rankEmpty}
          <label>{t('提供元')}<select aria-label={t('提供元で絞り込む')} value={source} onChange={event=>chooseSource(event.target.value)}><option value="">{t('すべて')}</option><option value="noah">{t('接続できる')}</option><option value="discovered">{t('新しく見つかった')}</option>{NOAH_COLLECTION_SOURCES.map(value=><option key={value} value={value}>{t(NOAH_COLLECTION_LABELS[value])}</option>)}</select></label>
          {current?.page?.ownerScope && <details onToggle={event => setShowRecommendations(event.currentTarget.open)}>
            <summary>{t('おすすめの設定')}</summary>
            {showRecommendations && <NoahRecommendations key={current.page.ownerScope} ownerScope={current.page.ownerScope} onChange={() => setAttempt(n => n + 1)} />}
          </details>}
          {showFirstJobs && !searchQuery && <button type="button" className={styles.layoutSwitch} onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            if (controlsInPopover) event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover?.();
            openGuide();
          }}>{t('場所を見る')}</button>}
          {mascotEra !== undefined && <NoahMascotMotionToggle />}
          {/* シルバと Eve への文字の入口（R-noah-home-11）。2 体が出ない時（散歩を切った時・手が止まる前・絵を読めない時）も、昭和の画面でも、2 つの入口がここに必ずある。行き先は 2 体と同じ。 */}
          {mascotEra !== undefined && <div className={styles.textEntrances} data-noah-text-entrances="">
            <button type="button" className={styles.layoutSwitch} aria-haspopup="dialog" onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              if (controlsInPopover) event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover?.();
              silvaSheet.current?.();
            }}>{t('シルバ: 銘柄情報')}</button>
            <Link className={styles.layoutSwitch} href="/noah/engineering" prefetch={false}>{t('Eve を開く')}</Link>
          </div>}
          {current?.page && <span>{t('{count}件', { count: current.page.total.toLocaleString(locale) })}</span>}
        </div>
      </details>
    </div>;
  const needPanel = showFirstJobs && !searchQuery && !source && !topic
    ? <NoahNeedPanel ownerScope={current?.page?.ownerScope ?? null} />
    : null;
  const clear = (searchQuery && onClearQuery && !emptyPage) && <button type="button" className={styles.recovery} onClick={()=>{onClearQuery?.();}}>{t('検索条件をクリア')}</button>;
  const failed = current?.error && <div role="alert" className={styles.status}>{t(current.error)}<button type="button" className={styles.recovery} onClick={()=>current.page&&!current.restart?void more():setAttempt(n=>n+1)}>{t(current.restart ? '一覧を読み直す' : '再試行')}</button></div>;
  const feedEnd = current?.page?.nextCursor && <output ref={end} className={styles.moreRow} data-noah-feed-end aria-live="polite">{current.more || (mobile && ordered.length === 0 && !current.error) ? t('読み込み中…') : mobile ? t('ここまで見ました。続きを読み込んでいます…') : ''}</output>;
  const adult = hiddenAdult > 0 && <NoahAdultNotice count={hiddenAdult} />;
  // パッケージの列（task 126 の 3.2）の、スマホの表紙の格子での置き場所。表紙はヘッダーの直下のまま（本人の 2026-12-05「写真と動画をヘッダー直下に置き」）、
  // 表紙の最初のまとまりの後に、格子の 2 列分の 1 段として入れる。格子は高さで段を取る（masonry）ので、2 列の高さがそろう所にだけ入れる:
  // 最初の 4 枚が横長の動画（縦長にそろえて出す）で、5 枚目も横長の動画（2 列分で出す）なら 5 枚目の後、5 枚目がそうでなければ 4 枚目の後
  // （noah-agent-pin.module.css の、スマホの格子の nth-child の決まりと同じ数え方）。そろう所が無い時は、格子には入れない（PC と並びはそのまま）。
  const wideCover = (item: NoahPinView) => !item.marketplace?.cover && Boolean(item.pinVideo && isNoahWidePinVideo(item.pinVideo));
  // 日本語のホームの先頭は、小さな Agent の列（同じ形の絵にそろえてある。noah-agent-pin.module.css）。2 枚ずつ並ぶので、先頭から続く小さな Agent の偶数枚の後なら、2 列の高さがそろう。
  const firstOther = items.findIndex(item => !instant(item)), leadingInstants = firstOther === -1 ? items.length : firstOther;
  const packagesAfter = controlsInPopover && !topic && !source && packages && current?.page
    ? leadingInstants >= 2 ? leadingInstants - leadingInstants % 2
      : items.length >= 5 && items.slice(0, 5).every(wideCover) ? 5 : items.length >= 4 && items.slice(0, 4).every(wideCover) ? 4 : null
    : null;
  // 一覧より上に置くのは、何をするサイトかの 1 文・成果の所・案内のカードの 3 つだけ（R-noah-home-10）。
  // 前は一覧より上にあった、ほかの物（願いの入口・相棒の欄・目的の欄・パッケージの列）は、消さずに、一覧の中の、動く表紙の段の後へ置く（成果の有り無しで変えない。R-noah-home-03 の順のまま）。
  // 動く表紙がまだ続くか分からない間は置かない（後で動かさない）。動く表紙が無い並び（出た順・ランキングなど）では、先頭の AFTER_FIRST_CARDS 枚の後。
  const movingEnd = items.findIndex(item => !video(item)), movingCovers = movingEnd === -1 ? items.length : movingEnd;
  const stageKnown = movingEnd !== -1 || movingCovers >= FEATURED_AFTER || !current?.page?.nextCursor;
  const stageEnd = !current?.page || !stageKnown ? null : movingCovers > 0 ? Math.min(movingCovers, FEATURED_AFTER) : Math.min(items.length, AFTER_FIRST_CARDS);
  // パッケージの列: PC は、ほかの物と同じ所。スマホの表紙の格子は、今までどおり 2 列の高さがそろう所だけ（そろう所が無ければ出さない。Discover のスマホには出さない）。
  const shelfHere = Boolean(packages) && !mobile && !topic && !source && (controlsInPopover ? view !== 'discover' && packagesAfter !== null : !(phone && view));
  // スマホの棚だけは、ほかの物と別の段にする（棚は高さのそろう所、ほかの物は動く表紙の段の後）。同じ所に来た時は、棚が先。
  const shelfAlone = controlsInPopover && shelfHere;
  const afterCovers = <>
    {!mobile && wishHome && <div className={styles.desktopWish}><NoahWishHero compact draft={wishDraft} /></div>}
    {!controlsInPopover && companion && <div className={frontPage ? styles.desktopCompanion : undefined}>{companion}</div>}
    {!mobile && needPanel}
    {shelfHere && !shelfAlone && packages}
  </>;
  // 置く物が 1 つも無い表示（検索の結果・絞った一覧など）では、段を作らない。置いた部品が何も出さなかった時（目的の欄が空の時など）は、CSS が段ごと隠す（格子に、空の 1 段を作らない）。
  const movedAny = Boolean((!mobile && wishHome) || (!controlsInPopover && companion) || (!mobile && needPanel) || (shelfHere && !shelfAlone));
  const gridRow = (content: ReactNode) => ({ style: { gridColumn: '1 / -1' }, children: <div style={{ display: 'flow-root' }}>{content}</div> });
  const inserts = [
    ...(shelfAlone && packagesAfter !== null ? [{ after: packagesAfter, node: <li key="noah-packages" data-noah-package-slot="" {...gridRow(packages)} /> }] : []),
    ...(movedAny && !mobile && stageEnd !== null ? [{ after: stageEnd, node: <li key="noah-after-covers" data-noah-after-covers="" data-noah-package-slot={shelfHere && !shelfAlone ? '' : undefined} {...gridRow(afterCovers)} /> }] : []),
  ];
  if (learn) return <main data-noah-learn-home="">
    <h1 className={styles.feedTitle}>{t('学ぶ')}</h1>
    <NoahStorefront cards={items} params={Object.fromEntries(params)} />
    {!current && <NoahLoading label={t('読み込んでいます…')} variant="cards"/>}
    {failed}
    {current?.error && !current.page && fallback}
  </main>;
  const showHowto = showFirstJobs && !searchQuery && !source && !topic && howto.show;
  const lead = showHowto ? <li key="noah-howto" data-noah-howto=""><NoahHowtoCard onClose={howto.dismiss} onShowPlaces={openGuide} /></li> : undefined;
  // 何をするサイトかの 1 文（R-noah-home-04）。使い方のカードを閉じた人・2 回目の人にも、いつも出す。
  // 「ここに」と言うので、成果の所が無い表示（検索・ジャンルや提供元で絞った時・道具の一覧・活動記録を開いた時・1 枚ずつ見る時）には出さない。
  const showResults = !mobile && frontPage && !picker && !source && !topic && !activityOpen;
  const purpose = showResults && <p className={styles.purpose} data-noah-purpose="">{t('頼むと、Agent が仕事をして、成果がここに届く。')}</p>;
  return <><span id="timeline" /><span id="first-jobs" tabIndex={-1} />
  {mascotEra !== undefined && <NoahHomeMascots eraParam={mascotEra} sheetRef={silvaSheet}
    cards={mobile ? sequence.filter(item => !passedIds.has(item.id)) : items}
    loading={!current?.page && !current?.error} error={current?.error}
    loadingMore={Boolean(current?.more)} onMore={current?.page?.nextCursor ? more : undefined} />}
  {mascotEra !== undefined && <NoahDailyPiece />}
  {showFirstJobs && <NoahHomeSignals />}
  <section id="noah-collection" tabIndex={-1} className={styles.home} data-noah-view={view} data-noah-mobile-home={mobileFeed ? '' : undefined} aria-label={t('Agent一覧')}>
    {prioritizeVideos && <NoahHomeVideoPins />}
    {purpose}
    <h1 className={styles.feedTitle}>{t(searchQuery ? '検索結果' : 'Agentを見つける')}</h1>
    {!llmTab && searchQuery && current?.page?.near && <NoahSearchNear query={searchQuery} ownerScope={pageScope ?? null} />}
    {!mobile && frontPage && <div id="noah-mobile-feed-controls" data-noah-feed-controls="" className={styles.feedControls} popover={controlsInPopover ? 'auto' : undefined}
      role={controlsInPopover ? 'region' : undefined} aria-label={controlsInPopover ? t('一覧の表示設定') : undefined}>
      {tools}
      {controlsInPopover && companion}
      {adult}
    </div>}
    {controlsInPopover && <div className={styles.timelineTools}>{genres}</div>}
    {!mobile && !frontPage && tools}
    {showResults && <NoahCreateStart key={pageScope ?? 'guest'} ready={browserReady && !scopeWaiting && pageScope !== undefined}>
      {create => <NoahResultTimeline ownerScope={browserReady && pageScope || null}
        waiting={!browserReady || scopeWaiting || pageScope === undefined} create={create} />}
    </NoahCreateStart>}
    {!mobile && activity && !picker && <div id="noah-activity" className={styles.activityPanel}>
      {activityOpen && activity}
    </div>}
    {llmTab && picker && <NoahTimelineModels key={picker} token={picker} results={shelfResults} card={items.find(item => item.id === pickedCard?.id)} onClose={() => setPickedCard(undefined)} />}
    {!mobile && !llmTab && clear}
    {!mobile && !frontPage && adult}
    {/* スマホの格子では、一覧を待つ間も「使い方」のカードを、来た後と同じ格子の 1 段目に出す（来た時に 1 枚目が約 360px 下へずれないように。引き継ぎ書 4.3 の 2 の 8）。 */}
    {!mobile && !current && phone && mobileFeed && lead && <NoahAgentPinGrid mobileHome>{lead}</NoahAgentPinGrid>}
    {!mobile && !current && <NoahLoading label={t('読み込んでいます…')} variant="cards"/>}
    {!mobile && failed}
    {!mobile && emptyPage && <NoahSearchEmpty ownerScope={pageScope ?? null} query={searchQuery || genreLabel}
      onClear={searchQuery ? onClearQuery : genreLabel ? () => chooseTopic('') : undefined} />}
    {mobile && <NoahDeck focusKey={`${source}|${topic}|${order}`} shortTop={!wishHome} onNearEnd={() => { if (!current?.error) void more(); }}
      top={wishHome
        ? <NoahWishHero draft={wishDraft}><div className={wish.browse}><button type="button" onClick={noahDeckBrowse}>{t('Agent をながめる')}<ArrowDown size={18} aria-hidden="true" /></button>{tools}{needPanel}{adult}</div></NoahWishHero>
        : <>{tools}{needPanel}{clear}{adult}</>}
      pages={deckPages}
      end={<>
        {!current && <NoahLoading label={t('読み込んでいます…')} variant="cards"/>}
        {failed}
        {current?.page && ordered.length === 0 && !current.page.nextCursor && <p className={styles.status}>{t('表示できるAgentはここまでです。')}</p>}
        {feedEnd}
      </>} />}
    {mobile && lastPassed && undoHidden !== passed.length && <div className={wish.undo}><output>{lastPassed.skipped ? t('{agent}を見送りました', { agent: lastPassed.name }) : lastPassed.name}</output>
      <button type="button" onClick={() => setPassed(previous => previous.slice(0, -1))}>{t('元に戻す')}</button></div>}
    {!mobile && (current?.page || timelineEntries.length > 0) && <div className={styles.desktopGrid} data-search-results={searchQuery ? '' : undefined}><NoahPinGrid onPickModel={selecting ? setPickedCard : undefined} mobileHome={mobileFeed && !searchQuery} inserts={inserts} guideCard={guideCard} lead={lead} entries={timelineEntries} entriesAfter={FEATURED_AFTER} jobs={availableJobs} items={items} signedIn={Boolean(current?.page?.ownerScope)} waitingScope={scopeWaiting} ownerScope={current?.page?.ownerScope ?? null} onChange={(id,savedIn)=>setState(old=>old?.key===key && old.page?{...old,page:{...old.page,items:old.page.items.map(i=>i.id===id?{...i,savedIn}:i)}}:old)} onHide={id=>void hide(id)}/></div>}
    {!mobile && feedEnd}
    {current?.error && !current.page && fallback}
    {/* 一覧を読めなかった時は、一覧の中に置く所が無いので、動く表紙の段の後へ移した物（R-noah-home-10）を、知らせの後に出す（消さない）。 */}
    {!mobile && movedAny && current?.error && !current.page && <div data-noah-after-covers="">{afterCovers}</div>}
    {(guide === 'open' || (guide === 'auto' && showFirstJobs && howto.show)) && <NoahHomeGuide key={guide} auto={guide === 'auto'} ready={Boolean(current?.page || current?.error)} onClose={closeGuide} />}
  </section></>;
}
