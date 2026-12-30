'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FileText, History, RefreshCw } from 'lucide-react';
import { NOAH_CLOUD_ACTIVITY_HREF } from '@/lib/noah-management-routes';
import { noahOperationLabel } from '@/lib/noah-operation-labels';
import { noahWorkHref } from '@/lib/noah-work-view';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { nextTimelinePoll, receivedJobs, readTimelinePage, TimelineOwnerChanged, type TimelineEntry, type TimelinePoll } from '@/lib/noah-result-timeline';
import { readOwnerScope } from '@/lib/owner-intent';
import { noahPanelNoticeOn, noahPanelNoticeSubscribe } from '@/lib/noah-panel-notice';
import { noahPanelRunFromAsk } from '@/lib/noah-work-panels';
import { useNoahLocale } from './noah-locale';
import { NoahWorkPanels } from './noah-work-panels';
import styles from './noah-result-timeline.module.css';

/** 受け取った仕事（ホームの活動記録）。シルバの画面のリンクと同じ行き先。 */
const RECEIVED_HREF = '/noah?tab=activity#noah-activity';

/** 前に成果が出た時の、所の高さ（この端末だけ。本人の印と高さの数だけで、成果の中身は書かない）。読む間に同じ高さを取り、下の表紙が後から跳ばないようにする。
 * 同じ端末を使う別の人に、前の人の成果があった事を見せないよう、今の本人の印と合うと分かった後だけ使い、合わない時は消す。 */
const SPACE_KEY = 'noah-results-space';
export type NoahResultsSpace = { scope: string; height: number; narrow: boolean };
const narrow = () => window.innerWidth <= 600;
const readSpace = () => { try { return window.localStorage.getItem(SPACE_KEY); } catch { return null; } };
const never = () => () => {};
export function useNoahResultsSpace(): NoahResultsSpace | null {
  const raw = useSyncExternalStore(never, readSpace, () => null);
  if (!raw) return null;
  try {
    const space = JSON.parse(raw) as Partial<NoahResultsSpace> | null;
    return space && typeof space.scope === 'string' && typeof space.height === 'number' && space.height > 0 && space.height <= 2000 && space.narrow === narrow()
      ? space as NoahResultsSpace : null;
  } catch { return null; }
}

/**
 * 見出しの行（成果が無い人は、1 行の案内）の中に差し込む物。行を増やさない（R-noah-home-10）。
 * status は、動いている記録がある時だけの 1 行（訳した文）。action は押す所。panel は、押した後に、行の下へ重ねて出す物（場所を取らない）。
 */
export type NoahTimelineCreate = { status: string | null; action: ReactNode; panel: ReactNode };

type State = 'loading' | 'ready' | 'signed-out' | 'error' | 'changed';

/**
 * 本人の成果のタイムライン。成果が 1 件以上ある時だけ、枠と一覧を出す。読み込みの間・成果が無い時・つないでいない時・読めない時は、同じ高さの 1 行だけ
 * （下の動く表紙が、読み込みの間に動かないように。docs/precedents/rulings/noah-home.md の R-noah-home-03）。
 */
export default function NoahResultTimeline({ ownerScope, waiting = false, onResults, create = null }: { ownerScope: string | null;
  /** 本人がまだ分からない（一覧か本人の印を待っている）。 */
  waiting?: boolean;
  /** 読み終わった時に知らせる。成果が 1 件以上あれば、その本人の印。無い時と読めない時は null。 */
  onResults?: (ownerScope: string | null) => void;
  /** 「仕事を作る」（noah-create-start.tsx）。閉じている時は null で、姿も高さも変わらない。 */
  create?: NoahTimelineCreate | null }) {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<State>('loading');
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [remaining, setRemaining] = useState<NoahAskItem[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const request = useRef<AbortController | null>(null);
  // 本人が止めた端末では、終わりの 1 枚を出さない（R-eve-work-panels-08）。
  const picture = useSyncExternalStore(noahPanelNoticeSubscribe, noahPanelNoticeOn, () => true);

  useEffect(() => {
    if (!ownerScope) return;
    const owner = ownerScope;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poll: TimelinePoll | null = null;
    function clear() {
      request.current?.abort();
      clearTimeout(timer);
      setEntries([]);
      setRemaining([]);
      setBusy(false);
      setMoreError(false);
      setState('loading');
    }
    function drop() {
      setEntries([]);
      setRemaining([]);
    }
    /** quiet: 時間で読み直す時。同じ本人の成果を出したまま読み、読めた時に入れ替える（30 秒ごとに一覧が 1 行へ縮まないように）。 */
    function refresh(quiet: boolean) {
      if (quiet) {
        request.current?.abort();
        setBusy(false);
      } else clear();
      if (document.hidden) return;
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      void (async () => {
        const response = await fetch('/api/noah/ask', { cache: 'no-store', signal });
        if (signal.aborted) return;
        if (response.status === 401) { drop(); setState('signed-out'); return; }
        if (!response.ok) throw Error();
        const body = await response.json() as { asks: NoahAskItem[]; ownerScope: string | null; comparisonPending?: boolean };
        if (!readOwnerScope(ownerScope) || body.ownerScope !== ownerScope) throw new TimelineOwnerChanged();
        const jobs = receivedJobs(body.asks);
        const page = await readTimelinePage(jobs.slice(0, 2), owner, signal);
        if (signal.aborted) return;
        setEntries(page.entries);
        setMoreError(page.failed);
        setRemaining(jobs.slice(2));
        setState(!page.entries.length && page.failed ? 'error' : 'ready');
        // Refresh only while there is work to wait for. Never send an instruction.
        const next = nextTimelinePoll(poll, body.asks);
        poll = next;
        const delay = body.comparisonPending ? 30_000 : next?.delay;
        if (delay) timer = setTimeout(() => refresh(true), delay);
      })().catch(error => {
        if (signal.aborted) return;
        drop();
        setState(error instanceof TimelineOwnerChanged ? 'changed' : 'error');
      });
    }
    const reread = () => refresh(false);
    reread();
    document.addEventListener('visibilitychange', reread);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', reread);
    return () => {
      request.current?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', reread);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', reread);
    };
  }, [attempt, ownerScope]);

  const hasResults = Boolean(ownerScope) && state === 'ready' && entries.length > 0;
  const settled = ownerScope ? state !== 'loading' : !waiting;
  const section = useRef<HTMLElement>(null);
  const space = useNoahResultsSpace();
  const reserved = !settled && ownerScope && space?.scope === ownerScope ? space.height : undefined;
  // 覚えた高さを消す時: 未サインインと決まった・401・利用者が変わった・別の本人の物だった。
  const forget = ownerScope ? state === 'signed-out' || state === 'changed' || (space !== null && space.scope !== ownerScope) : !waiting;
  useEffect(() => {
    try {
      if (forget) window.localStorage.removeItem(SPACE_KEY);
      if (!ownerScope || state !== 'ready') return;
      const height = section.current?.offsetHeight;
      if (hasResults && height) window.localStorage.setItem(SPACE_KEY, JSON.stringify({ scope: ownerScope, height, narrow: narrow() } satisfies NoahResultsSpace));
      else if (!hasResults) window.localStorage.removeItem(SPACE_KEY);
    } catch { /* 覚えられない時は、1 行の高さで待つ。 */ }
  }, [ownerScope, state, hasResults, forget]);
  useEffect(() => {
    if (settled) onResults?.(hasResults ? ownerScope : null);
  }, [settled, hasResults, ownerScope, onResults]);

  async function more() {
    const signal = request.current?.signal;
    if (!ownerScope || !signal || signal.aborted || busy) return;
    setBusy(true);
    setMoreError(false);
    try {
      const next = await readTimelinePage(remaining.slice(0, 3), ownerScope, signal);
      if (signal.aborted) return;
      setEntries(old => [...old, ...next.entries]);
      setMoreError(next.failed);
      setRemaining(old => old.slice(3));
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof TimelineOwnerChanged) {
        setEntries([]);
        setRemaining([]);
        setState('changed');
      } else setMoreError(true);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  const moreButton = remaining.length > 0 && <button className={styles.more} type="button" disabled={busy} onClick={() => void more()}>
    {t(busy ? '読み込んでいます…' : '前の成果を見る')}
  </button>;
  const notice = !ownerScope ? null
    : state === 'error' || moreError ? '成果を読み込めませんでした。もう一度お試しください。'
    : state === 'changed' ? '利用者が変わりました。画面を読み直してください。'
    : state === 'signed-out' ? '接続を確認すると、あなたの仕事と成果が開きます。'
    : remaining.length ? '詳細を開いて内容を確認できます' : null;
  // 利用者が変わった・接続が切れた時は、前の人の様子も押す所も出さない。
  const slot = state === 'changed' || state === 'signed-out' ? null : create;
  // 読み込みの間も、成果が無い時と同じ文を出す（読み終わった時に、行の高さが変わらないように）。
  if (!hasResults) return <section id="noah-results" className={`${styles.feed} ${reserved ? styles.reserved : styles.line}${slot ? ` ${styles.withCreate}` : ''}`} style={reserved ? { minHeight: reserved } : undefined} aria-labelledby="noah-results-title"
    aria-busy={!settled} data-noah-results="line" data-noah-guide="results">
    <output id="noah-results-title">{notice ? t(notice) : slot?.status || <Link href={RECEIVED_HREF}>{t('Agent に頼んだ仕事の成果が、ここに届きます')}</Link>}</output>
    {ownerScope && state === 'error' && <button type="button" onClick={() => setAttempt(n => n + 1)} aria-label={t('成果を読み直す')}><RefreshCw size={16} aria-hidden="true" /></button>}
    {moreButton}
    {slot?.action}
    {slot?.panel}
  </section>;
  return <section ref={section} id="noah-results" className={styles.feed} aria-labelledby="noah-results-title" data-noah-results="list" data-noah-guide="results">
    <header className={slot ? styles.withCreate : undefined}>
      <h2 id="noah-results-title"><History size={19} aria-hidden="true" /><Link href={RECEIVED_HREF}>{slot ? <><span title={t('成果のタイムライン')}>{t('成果のタイムライン')}</span>{slot.status && <small title={slot.status}>{slot.status}</small>}</> : t('成果のタイムライン')}</Link></h2>
      <Link href={NOAH_CLOUD_ACTIVITY_HREF}>{slot ? <span>{t('すべての仕事')}</span> : t('すべての仕事')}</Link>
      <button type="button" onClick={() => setAttempt(n => n + 1)} aria-label={t('成果を読み直す')}><RefreshCw size={16} aria-hidden="true" /></button>
      {slot?.action}
      {slot?.panel}
    </header>
    <ol>
      {entries.map(({ job, excerpt }) => {
        const time = new Date(job.finishedAt!);
        // 終わりの 1 枚だけ。この一覧の記録に Agent の名前は無いので、姿は決めない（host を名前にすると、同じ Agent が別の姿になる）。
        const panelRun = picture ? noahPanelRunFromAsk(job, null) : null;
        return <li key={job.id}>
          {panelRun && <NoahWorkPanels compact run={panelRun} sign={{ title: excerpt.title, ...(job.result?.truncated ? {} : { count: excerpt.count }), ...(excerpt.title === '届いた画像' ? { images: true as const } : {}) }} />}
          <Link href={job.mode === 'eve-comparison' ? '/noah/engineering#eve-work=' + encodeURIComponent(job.id) : noahWorkHref(job.id) + '?from=results'}>
            <span className={styles.mark}><FileText size={17} aria-hidden="true" /></span>
            <div className={styles.content}>
              <div className={styles.meta}>
                <strong>{t(noahOperationLabel(job.tool))}</strong>
                <time dateTime={time.toISOString()}>{time.toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
              </div>
              <div className={styles.text} dir="auto">{excerpt.text || t(excerpt.title)}</div>
              <span className={styles.source}>{excerpt.text && t(excerpt.title)}{excerpt.count !== undefined && ' ' + t(excerpt.title === '届いた画像' ? '{count}枚' : '{count}件', { count: excerpt.count })}{job.host && ' · ' + job.host}</span>
            </div>
            <span className={styles.open}>{t('開く')}</span>
          </Link>
        </li>;
      })}
    </ol>
    {moreError && <p role="alert">{t('成果を読み込めませんでした。もう一度お試しください。')}</p>}
    {moreButton}
    <Link className={styles.plan} href="/noah/engineering?starter=work-planner">{t('次の仕事を考えるAgentを作る')}</Link>
  </section>;
}
