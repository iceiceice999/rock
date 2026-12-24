'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FileText, History, RefreshCw } from 'lucide-react';
import { NOAH_CLOUD_ACTIVITY_HREF } from '@/lib/noah-management-routes';
import { noahOperationLabel } from '@/lib/noah-operation-labels';
import { noahWorkHref } from '@/lib/noah-work-view';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { receivedJobs, readTimelinePage, TimelineOwnerChanged, type TimelineEntry } from '@/lib/noah-result-timeline';
import { readOwnerScope } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-result-timeline.module.css';

type State = 'loading' | 'ready' | 'signed-out' | 'error' | 'changed';

export default function NoahResultTimeline({ ownerScope }: { ownerScope: string | null }) {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<State>('loading');
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [remaining, setRemaining] = useState<NoahAskItem[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!ownerScope) return;
    const owner = ownerScope;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function clear() {
      request.current?.abort();
      clearTimeout(timer);
      setEntries([]);
      setRemaining([]);
      setBusy(false);
      setMoreError(false);
      setState('loading');
    }
    function refresh() {
      clear();
      if (document.hidden) return;
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      void (async () => {
        const response = await fetch('/api/noah/ask', { cache: 'no-store', signal });
        if (signal.aborted) return;
        if (response.status === 401) { setState('signed-out'); return; }
        if (!response.ok) throw Error();
        const body = await response.json() as { asks: NoahAskItem[]; ownerScope: string | null };
        if (!readOwnerScope(ownerScope) || body.ownerScope !== ownerScope) throw new TimelineOwnerChanged();
        const jobs = receivedJobs(body.asks);
        const page = await readTimelinePage(jobs.slice(0, 2), owner, signal);
        if (signal.aborted) return;
        setEntries(page.entries);
        setMoreError(page.failed);
        setRemaining(jobs.slice(2));
        setState(!page.entries.length && page.failed ? 'error' : 'ready');
        // Refresh only while there is work to wait for. Never send an instruction.
        if (body.asks.some(job => job.state === 'running' || job.state === 'queued')) {
          timer = setTimeout(refresh, 30000);
        }
      })().catch(error => {
        if (!signal.aborted) setState(error instanceof TimelineOwnerChanged ? 'changed' : 'error');
      });
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', refresh);
    return () => {
      request.current?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', refresh);
    };
  }, [attempt, ownerScope]);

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
  return <section id="noah-results" className={styles.feed} aria-labelledby="noah-results-title">
    <header>
      <h2 id="noah-results-title"><History size={19} aria-hidden="true" />{t('成果のタイムライン')}</h2>
      <Link href={NOAH_CLOUD_ACTIVITY_HREF}>{t('すべての仕事')}</Link>
      {ownerScope && <button type="button" onClick={() => setAttempt(n => n + 1)} aria-label={t('成果を読み直す')}><RefreshCw size={16} aria-hidden="true" /></button>}
    </header>
    {state !== 'ready' || !entries.length ? <output>{t(
      !ownerScope ? 'Agentに頼んだ仕事の返答やファイルが、ここに新しい順で届きます。' :
      state === 'loading' ? '読み込んでいます…' :
      state === 'error' ? '成果を読み込めませんでした。もう一度お試しください。' :
      state === 'changed' ? '利用者が変わりました。画面を読み直してください。' :
      state === 'signed-out' ? '接続を確認すると、あなたの仕事と成果が開きます。' :
      remaining.length ? '詳細を開いて内容を確認できます' : 'Agentに頼んだ仕事の返答やファイルが、ここに新しい順で届きます。'
    )}</output> : <ol>
      {entries.map(({ job, excerpt }) => {
        const time = new Date(job.finishedAt!);
        return <li key={job.id}>
          <Link href={noahWorkHref(job.id) + '?from=results'}>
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
    </ol>}
    {moreError && state === 'ready' && <p role="alert">{t('成果を読み込めませんでした。もう一度お試しください。')}</p>}
    {remaining.length > 0 && <button className={styles.more} type="button" disabled={busy} onClick={() => void more()}>
      {t(busy ? '読み込んでいます…' : '前の成果を見る')}
    </button>}
    <Link className={styles.plan} href="/noah/engineering?starter=work-planner">{t('次の仕事を考えるAgentを作る')}</Link>
  </section>;
}
