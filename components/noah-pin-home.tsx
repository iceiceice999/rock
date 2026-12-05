'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { NOAH_DISCOVER_HREF } from '@/lib/noah-page-routes';
import type { NoahFirstJob } from '@/lib/noah-first-jobs';
import { useNoahLocale } from './noah-locale';
import { NOAH_PIN_TOPIC_LABELS, noahPinShape, noahPinTopic } from '@/lib/noah-pins';
import { NOAH_COLLECTION_LABELS, NOAH_COLLECTION_SOURCES } from '@/lib/noah-collection';
import { isNoahWidePinVideo } from '@/lib/noah-pin-video';
import { NoahAgentPin } from './noah-agent-pin';
import NoahRecommendations from './noah-recommendations';
import NoahPinGrid, {type NoahPinView} from './noah-pin-grid';
import { NoahRevenuePackCard, NoahRevenuePackDetail } from './noah-revenue-pack';
import Link from 'next/link';
import { ArrowDown } from 'lucide-react';
import RevenueAgentDetail from './noah-combination-entry';
import type { ServiceCombination } from '@/lib/noah-combinations';
import NoahLoading from './noah-loading';
import NoahMotorPoll from './noah-motor-poll';
import { useNoahAutoPage } from './use-noah-auto-page';
import NoahSwipeCard, { noahHasInlineConnection } from './noah-swipe-card';
import { NoahAdultNotice, useNoahAdultAllowed } from './noah-adult';
import { noahAdultCard } from '@/lib/noah-adult';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_WISH_CAST, noahCastOrder } from '@/lib/noah-wish-cast';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import NoahDeck, { noahDeckBrowse, type NoahDeckPage } from './noah-deck';
import { NoahHelperPage, NoahWishHero, NoahWishView, useNoahNow } from './noah-wish-home';
import NoahStorefront from './noah-storefront';
import type { NoahProblemFilter } from '@/lib/noah-storefront';
import styles from './noah-pins.module.css';
import wish from './noah-wish.module.css';
const mobileQuery = '(max-width: 600px)';
const isMobile = () => typeof window.matchMedia === 'function' && window.matchMedia(mobileQuery).matches;
function watchMobile(notify: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
function featuredCard(id: string, name: string, summary: string, href: string): NoahPinView {
  return { id, name, summary, href, external: false, host: null, provider: 'Noah', users: 0,
    oneTap: false, savedIn: [], shape: noahPinShape(id), topic: noahPinTopic(name, summary) };
}

type Page={items:NoahPinView[];nextCursor:string|null;ownerScope:string|null;total:number;firstJobs?:NoahFirstJob[]};
export default function NoahPinHome({fallback,searchQuery='',initialSource='',onClearQuery,showFirstJobs=false,mobileHome=false,view,companion,packages,packagesPage}:{fallback?:ReactNode;searchQuery?:string;initialSource?:string;onClearQuery?:()=>void;showFirstJobs?:boolean;mobileHome?:boolean;view?:'landing'|'discover';companion?:ReactNode;
  /** パッケージの列（task 126 の 3.2）。PC は一覧の上（相棒の案内の次）。スマホの表紙の格子（本人の 2026-12-05 の形）では、表紙の最初のまとまりの後に、格子の 1 段として入れる。 */
  packages?:ReactNode;
  /** スマホで 1 枚ずつ見る時のパッケージの列。並びの、願いの入口の次の 1 枚にする（一覧の上に置くと、画面に固定の並びの下に隠れる）。 */
  packagesPage?:ReactNode}) {
  const params=useSearchParams();
  const {t,locale}=useNoahLocale();
  const now = useNoahNow();
  const phone = useSyncExternalStore(watchMobile, isMobile, () => false);
  const [singleCard, setSingleCard] = useState(false);
  const mobile = phone && !searchQuery && (!mobileHome || singleCard);
  const mobileFeed = mobileHome && !singleCard;
  const frontPage = mobileFeed && !searchQuery;
  const controlsInPopover = frontPage && phone && view !== 'landing';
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
  const [order,setOrder]=useState<'hot'|'new'>('hot');
  const [state,setState]=useState<{key:string;page?:Page;error?:string;more?:boolean;restart?:boolean}>();
  const prioritizeVideos = showFirstJobs && !searchQuery && !source && !topic && order === 'hot';
  const key=new URLSearchParams({q:searchQuery,source,order,cursor:'0',...(topic?{topic}:{}),...(showFirstJobs?{firstJobs:'1'}:{}),...(prioritizeVideos?{homeVideos:'1'}:{})}).toString(),current=state?.key===key?state:undefined;
  const generation=useRef(0), inFlight=useRef<string|null>(null);
  function chooseSource(value:string){
    setSource(value);setTopic('');
    const url=new URL(window.location.href);
    if(view === 'discover') url.searchParams.set('view', 'discover');
    if(value)url.searchParams.set('collectionSource',value);else url.searchParams.delete('collectionSource');
    url.searchParams.delete('collectionTopic');
    window.history.replaceState(window.history.state,'',url);
  }
  function chooseTopic(value:string){
    setTopic(value); if(value)setSource('');
    const url=new URL(window.location.href);
    if(value){url.searchParams.set('collectionTopic',value);url.searchParams.delete('collectionSource');}
    else url.searchParams.delete('collectionTopic');
    window.history.replaceState(window.history.state,'',url);
  }
  function chooseStoreFilter(filter: NoahProblemFilter){
    const nextSource=filter.source??'',nextTopic=filter.topic??'';
    setSource(nextSource);setTopic(nextTopic);
    const url=new URL(window.location.href);
    url.searchParams.delete('collectionSource');url.searchParams.delete('collectionTopic');
    if(nextSource)url.searchParams.set('collectionSource',nextSource);
    if(nextTopic)url.searchParams.set('collectionTopic',nextTopic);
    url.hash='noah-collection';window.history.replaceState(window.history.state,'',url);
    requestAnimationFrame(()=>document.getElementById('noah-collection')?.focus());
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
    const version=++generation.current,controller=new AbortController();
    inFlight.current=null;
    void fetch(`/api/noah/discover?${key}`,{cache:'no-store',signal:controller.signal}).then(async r=>{
      const page=await r.json() as Page & {error?:string;restart?:boolean};
      if(!r.ok || !Array.isArray(page.items))throw Error(page.error??'一覧を読み込めませんでした。');
      if(version===generation.current)setState({key,page});
    }).catch(e=>{if(!controller.signal.aborted && version===generation.current)setState({key,error:e.message});});
    return ()=>controller.abort();
  },[key,attempt]);
  useEffect(() => {
    if (!showFirstJobs) return;
    const abort = new AbortController();
    void fetch('/api/noah/combinations', { signal: abort.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const items = await response.json() as ServiceCombination[];
        if (!Array.isArray(items)) throw Error();
        if (!abort.signal.aborted) setRevenueAgents(items);
      }).catch(() => { if (!abort.signal.aborted) setRevenueAgents([]); });
    return () => abort.abort();
  }, [showFirstJobs]);
  async function more(){
    if(!current?.page?.nextCursor || current.more || inFlight.current)return;
    const cursor=current.page.nextCursor,version=generation.current, requestKey=`${key}:${version}:${cursor}`;
    inFlight.current=requestKey;
    setState({...current,more:true,error:undefined});
    try{
      const params=new URLSearchParams(key);params.set('cursor',cursor);params.delete('firstJobs');
      const r=await fetch(`/api/noah/discover?${params}`,{cache:'no-store'}),page=await r.json() as Page & {error?:string;restart?:boolean};
      if(r.status===409 && page.restart){
        if(version!==generation.current)return;
        if(page.ownerScope!==current.page.ownerScope){setState(undefined);setAttempt(n=>n+1);return;}
        setState(old=>old?.key===key?{...old,more:false,error:page.error,restart:true}:old);
        return;
      }
      if(!r.ok || !Array.isArray(page.items))throw Error(page.error??'続きを読み込めませんでした。');
      if(version!==generation.current)return;
      if(page.nextCursor===cursor)throw Error('続きを確認できませんでした。再試行してください。');
      if(page.ownerScope!==current.page.ownerScope){setState(undefined);setAttempt(n=>n+1);return;}
      const known=new Set(current.page.items.map(i=>i.feedbackId??i.id));
      setState(old=>old?.key===key && old.page ? {key,page:{...page,firstJobs:old.page.firstJobs,items:[...old.page.items,...page.items.filter(i=>{const id=i.feedbackId??i.id;if(known.has(id))return false;known.add(id);return true;})]}}:old);
    }catch(e){if(version===generation.current)setState(old=>old?.key===key?{...old,more:false,error:e instanceof Error?e.message:'続きを読み込めませんでした。'}:old);}
    finally{if(inFlight.current===requestKey)inFlight.current=null;}
  }
  async function hide(id:string){
    if(!current?.page)return;
    const version=generation.current;
    const r=await fetch('/api/noah/boards',{method:'POST',headers:{'Content-Type':'application/json','X-Rock-Owner-Scope':current.page.ownerScope??''},body:JSON.stringify({action:'hide',familyId:id})});
    if(version!==generation.current)return;
    if(r.ok)setState(old=>{
      if(old?.key!==key || !old.page)return old;
      const projectId=old.page.items.find(item=>item.id===id)?.feedbackId??id;
      const firstJobs=old.page.firstJobs?.filter(job=>!job.href || new URL(job.href,window.location.href).searchParams.get('id')!==projectId);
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
  const featured = showFirstJobs && !source && !topic;
  const packHref = `/noah?${packParams}`;
  const revenueCards = featured ? (revenueAgents ?? []).map(item => {
    const next = new URLSearchParams(revenueParams);
    next.set('revenueAgent', item.id);
    return { item, href: `/noah?${next}` };
  }) : [];
  const timelineEntries = featured && !mobile && (!prioritizeVideos || current)
    ? [
        <NoahRevenuePackCard key="noah-revenue-pack" href={packHref} />,
        ...revenueCards.map(({ item, href }) => <NoahAgentPin key={item.id} id={item.id} name={item.title} summary={item.summary}
          href={href} meta={t(item.state === 'ready' ? '準備票を作る · 広告を含む場合があります' : '利用条件を確認する')} />),
      ] : [];
  // 成人向け・顔の差し替えの紹介は、「18 歳以上です」と答えた人にだけ見せる（lib/noah-adult.ts）。かくした数は、一覧の上に出す。
  const adultAllowed = useNoahAdultAllowed();
  const loadedItems = current?.page?.items ?? [];
  const items = adultAllowed ? loadedItems : loadedItems.filter(item => !noahAdultCard(item));
  const hiddenAdult = loadedItems.length - items.length;
  const storeHome = !view && showFirstJobs && !searchQuery && !source && !topic;
  const mobileFeatured = featured && mobile ? [
    featuredCard('noah-revenue-pack', '収益業務パック', '商品設計、納品サンプル、提案書を3つの担当で作る', packHref),
    ...revenueCards.map(({ item, href }) => ({
      ...featuredCard(item.id, item.title, item.summary, href),
      notice: item.state === 'ready' ? 'noah-ad' as const : undefined,
    })),
  ] : [];
  const remaining = mobile && current?.page ? items.filter(item => !passedIds.has(item.id)) : [];
  // スマホの並びの順（1 画面に 1 枚）: 動画の付いた Agent → その場で接続できる Agent → Noah 自身の道具 → ほか。
  const video = (item: NoahPinView) => prioritizeVideos && Boolean(item.homeVideo);
  const ordered = mobile && current?.page ? [
    ...remaining.filter(video),
    ...remaining.filter(item => !video(item) && noahHasInlineConnection(item)),
    ...mobileFeatured.filter(item => !passedIds.has(item.id)),
    ...remaining.filter(item => !video(item) && !noahHasInlineConnection(item)),
  ] : [];
  // 願いの入口（なにがほしい？）と、Noah の小さな Agent は、ホームで、日本語の時に出す（最初の相手は日本・日本語。2026-11-21）。
  // 検索中は、入口を出さない（探した結果だけを、2 列の一覧で見せる）。
  const wishHome = view !== 'discover' && showFirstJobs && locale === 'ja' && !searchQuery;
  const helperIds = wishHome && mobile && now ? noahCastOrder(now).filter(id => !passedIds.has(`noah-wish:${id}`)) : [];
  const pass = (id: string, name: string, skipped: boolean) => setPassed(previous => previous.some(item => item.id === id) ? previous : [...previous, { id, name, skipped }]);
  const helperPage = (id: NoahInstantId): NoahDeckPage => ({ key: `noah-wish:${id}`, label: NOAH_WISH_CAST[id].name,
    render: () => <NoahHelperPage id={id} onSkip={() => pass(`noah-wish:${id}`, NOAH_WISH_CAST[id].name, true)} /> });
  const deckPages: NoahDeckPage[] = [];
  let nextHelper = 0;
  ordered.forEach((card, index) => {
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
  if (mobile && packagesPage && featured) deckPages.unshift({ key: 'noah-packages', label: t('パッケージ'), render: () => packagesPage });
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
      <p>このAgentの詳細を読み込めませんでした。</p>
      <Link href={timelineHref}>{t('ホームへ戻る')}</Link>
    </section>;
  }
  const availableJobs=current?.page?.firstJobs?.filter((job):job is NoahFirstJob & {href:string}=>job.href!==null);
  const tools = <div className={styles.timelineTools}>
      <div className={styles.timelineTabs} aria-label={t('Agentを絞り込む')}>
        {!view && mobileHome && phone && !searchQuery && wishHome && !singleCard &&
          <button type="button" onClick={() => changeHomeLayout(true)}>{t('なにが ほしい？')}</button>}
        <Link className={styles.painEntry} href="/noah/pain">{t('困りごとから選ぶ')}</Link>
        {[['','すべて'],['noah','接続できる'],['discovered','新しく見つかった']].map(([value,label])=><button key={value} type="button" aria-pressed={source===value && !topic} onClick={()=>chooseSource(value)}>{t(label)}</button>)}
        {Object.entries(NOAH_PIN_TOPIC_LABELS).map(([id,label])=><button key={id} type="button" aria-pressed={topic===id} onClick={()=>chooseTopic(id)}>{t(label)}</button>)}
      </div>
      <details className={styles.timelineOptions}>
        <summary aria-label={t('一覧の表示設定')}>＋</summary>
        <div className={styles.timelineMenu}>
          {mobileHome && phone && !searchQuery && <button type="button" className={styles.layoutSwitch}
            onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              changeHomeLayout(!singleCard);
            }}>{t(singleCard ? '2列で見る' : '1枚ずつ見る')}</button>}
          <label>{t('並び')}<select aria-label={t('並び')} value={order} onChange={event=>setOrder(event.target.value as 'hot'|'new')}><option value="hot">{t('おすすめ順')}</option><option value="new">{t('出た順')}</option></select></label>
          <label>{t('提供元')}<select aria-label={t('提供元で絞り込む')} value={source} onChange={event=>chooseSource(event.target.value)}><option value="">{t('すべて')}</option><option value="noah">{t('接続できる')}</option><option value="discovered">{t('新しく見つかった')}</option>{NOAH_COLLECTION_SOURCES.map(value=><option key={value} value={value}>{t(NOAH_COLLECTION_LABELS[value])}</option>)}</select></label>
          {current?.page?.ownerScope && <details onToggle={event => setShowRecommendations(event.currentTarget.open)}>
            <summary>{t('おすすめの設定')}</summary>
            {showRecommendations && <NoahRecommendations key={current.page.ownerScope} ownerScope={current.page.ownerScope} onChange={() => setAttempt(n => n + 1)} />}
          </details>}
          {current?.page && <span>{t('{count}件', { count: current.page.total.toLocaleString(locale) })}</span>}
        </div>
      </details>
    </div>;
  const clear = (searchQuery && onClearQuery) && <button type="button" className={styles.recovery} onClick={()=>{onClearQuery?.();}}>{t('検索条件をクリア')}</button>;
  const failed = current?.error && <div role="alert" className={styles.status}>{t(current.error)}<button type="button" className={styles.recovery} onClick={()=>current.page&&!current.restart?void more():setAttempt(n=>n+1)}>{t(current.restart ? '一覧を読み直す' : '再試行')}</button></div>;
  const feedEnd = current?.page?.nextCursor && <output ref={end} className={styles.moreRow} data-noah-feed-end aria-live="polite">{current.more || (mobile && ordered.length === 0 && !current.error) ? t('読み込み中…') : mobile ? t('ここまで見ました。続きを読み込んでいます…') : ''}</output>;
  const adult = hiddenAdult > 0 && <NoahAdultNotice count={hiddenAdult} />;
  // パッケージの列（task 126 の 3.2）の、スマホの表紙の格子での置き場所。表紙はヘッダーの直下のまま（本人の 2026-12-05「写真と動画をヘッダー直下に置き」）、
  // 表紙の最初のまとまりの後に、格子の 2 列分の 1 段として入れる。格子は高さで段を取る（masonry）ので、2 列の高さがそろう所にだけ入れる:
  // 最初の 4 枚が横長の動画（縦長にそろえて出す）で、5 枚目も横長の動画（2 列分で出す）なら 5 枚目の後、5 枚目がそうでなければ 4 枚目の後
  // （noah-agent-pin.module.css の、スマホの格子の nth-child の決まりと同じ数え方）。そろう所が無い時は、格子には入れない（PC と並びはそのまま）。
  const wideCover = (item: NoahPinView) => !item.marketplace?.cover && Boolean(item.pinVideo && isNoahWidePinVideo(item.pinVideo));
  const packagesAfter = controlsInPopover && packages && current?.page
    ? items.length >= 5 && items.slice(0, 5).every(wideCover) ? 5 : items.length >= 4 && items.slice(0, 4).every(wideCover) ? 4 : null
    : null;
  const packagesSlot = packagesAfter === null ? undefined : { after: packagesAfter,
    node: <li key="noah-packages" data-noah-package-slot="" style={{ gridColumn: '1 / -1' }}><div style={{ display: 'flow-root' }}>{packages}</div></li> };
  return <><span id="timeline" /><span id="first-jobs" tabIndex={-1} />
  {!controlsInPopover && companion && !storeHome && <div className={view === 'landing' ? styles.landingCompanion : frontPage ? styles.desktopCompanion : undefined}>{companion}</div>}
    {storeHome && <NoahStorefront cards={items} params={Object.fromEntries(params)} onChoose={chooseStoreFilter}/>}
  {!view && !mobile && !controlsInPopover && packages}
  <section id="noah-collection" tabIndex={-1} className={styles.home} data-noah-view={view} data-noah-mobile-home={mobileFeed ? '' : undefined} aria-label={t('Agent一覧')}>
    <h1 className={styles.feedTitle}>{t(searchQuery ? '検索結果' : 'Agentを見つける')}</h1>
    {!mobile && wishHome && <div className={styles.desktopWish}><NoahWishHero compact /></div>}
    {!mobile && frontPage && view !== 'landing' && <div id="noah-mobile-feed-controls" data-noah-feed-controls="" className={styles.feedControls} popover={controlsInPopover ? 'auto' : undefined}
      role={controlsInPopover ? 'region' : undefined} aria-label={controlsInPopover ? t('一覧の表示設定') : undefined}>
      {tools}
      {controlsInPopover && companion}
      {adult}
    </div>}
    {!mobile && (!frontPage || view === 'landing') && tools}
    {!mobile && clear}
    {!mobile && (!frontPage || view === 'landing') && adult}
    {frontPage && !source && !topic && <NoahMotorPoll returnHref={view === 'discover' ? `${NOAH_DISCOVER_HREF}#street-poll` : undefined} />}
    {view && !mobile && !controlsInPopover && packages}
    {!mobile && !current && <NoahLoading label={t('読み込んでいます…')} variant="cards"/>}
    {!mobile && failed}
    {!mobile && current?.page?.items.length === 0 && <div className={styles.status}><p>{t('この条件のAgentはまだありません。')}</p><p>{t('別の言葉で探すか、すぐ使えるAgentを見てください。')}</p><Link className={styles.recovery} href="/noah?collectionSource=noah">{t('すぐ使えるAgentを見る')}</Link></div>}
    {mobile && <NoahDeck focusKey={`${source}|${topic}|${order}`} shortTop={!wishHome} onNearEnd={() => { if (!current?.error) void more(); }}
      top={wishHome
        ? <NoahWishHero><div className={wish.browse}><button type="button" onClick={noahDeckBrowse}>{t('Agent をながめる')}<ArrowDown size={18} aria-hidden="true" /></button>{tools}{adult}</div></NoahWishHero>
        : <>{tools}{clear}{adult}</>}
      pages={deckPages}
      end={<>
        {!current && <NoahLoading label={t('読み込んでいます…')} variant="cards"/>}
        {failed}
        {current?.page && ordered.length === 0 && !current.page.nextCursor && <p className={styles.status}>{t('表示できるAgentはここまでです。')}</p>}
        {feedEnd}
      </>} />}
    {mobile && lastPassed && undoHidden !== passed.length && <div className={wish.undo}><output>{lastPassed.skipped ? t('{agent}を見送りました', { agent: lastPassed.name }) : lastPassed.name}</output>
      <button type="button" onClick={() => setPassed(previous => previous.slice(0, -1))}>{t('元に戻す')}</button></div>}
    {!mobile && (current?.page || timelineEntries.length > 0) && <div className={styles.desktopGrid} data-search-results={searchQuery ? '' : undefined}><NoahPinGrid mobileHome={mobileFeed && !searchQuery} insert={packagesSlot} entries={timelineEntries} entriesAfter={prioritizeVideos ? items.filter(item => item.homeVideo).length : 0} jobs={availableJobs} items={items} signedIn={Boolean(current?.page?.ownerScope)} ownerScope={current?.page?.ownerScope ?? null} onChange={(id,savedIn)=>setState(old=>old?.key===key && old.page?{...old,page:{...old.page,items:old.page.items.map(i=>i.id===id?{...i,savedIn}:i)}}:old)} onHide={id=>void hide(id)}/></div>}
    {!mobile && feedEnd}
    {current?.error && !current.page && fallback}
  </section></>;
}
