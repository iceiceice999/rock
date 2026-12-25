'use client';

import ImpactComparison from './noah-impact-comparison';
import { impactKey, impactPrefix } from '@/lib/noah-impact-comparison';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import { impactEdges, mergeImpactEntries, summarizeImpact, type ImpactEntry, type ImpactPage, type ImpactSource, type ImpactState } from '@/lib/noah-world-impact';
import { noahWorkHref } from '@/lib/noah-work-view';
import { useNoahLocale } from './noah-locale';
import styles from './noah-world-impact.module.css';

const SOURCES: Record<ImpactSource, string> = {
  eve: 'Eve', 'eve-tool': 'Eveの道具', news: 'Eveニュース', remote: '外部・クラウドAgent',
  local: '端末内Agent', package: 'Agentの組み合わせ', amc: 'AMC', revenue: '収益記録',
  cloud: 'クラウド生成', delegated: '委託工程',
};
const STATES: Record<ImpactState, string> = {
  registered: '受付済み', running: '作業中', waiting: '確認待ち', observed: '応答を観測',
  inspected: '内部検査済み', accepted: '検収・受領済み', failed: '失敗', stopped: '停止済み',
  unknown: '未確認', ledger: '収益記録あり',
};
const STATE_COLORS: Record<ImpactState, string> = {
  registered: 'neutral', running: 'active', waiting: 'attention', observed: 'observed',
  inspected: 'verified', accepted: 'verified', failed: 'attention', stopped: 'neutral', unknown: 'attention', ledger: 'neutral',
};

type LoadState = 'loading' | 'ready' | 'error' | 'signed-out';

function ImpactMap({ entries, picked, select, label }: {
  entries: ImpactEntry[]; picked: string | null; select: (id: string) => void; label: (entry: ImpactEntry) => string;
}) {
  // The graph displays only this set; edges represent stored parent/child
  // relationships, never a correlation inferred from timing or text.
  const nodes = entries.slice(0, 12);
  const points = new Map(nodes.map((node, index) => [
    node.id, { x: 12.5 + (index % 4) * 25, y: 18 + Math.floor(index / 4) * 32 },
  ]));
  const edges = impactEdges(nodes);
  return <div className={styles.map}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {edges.map(edge => {
        const a = points.get(edge.from)!, b = points.get(edge.to)!;
        return <line key={JSON.stringify(edge)} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke"/>;
      })}
    </svg>
    {nodes.map((node, i) => {
      const point = points.get(node.id)!;
      return <button key={node.id} type="button" aria-label={label(node)} title={node.title || label(node)}
        aria-pressed={picked === node.id} data-tone={STATE_COLORS[node.state]}
        style={{ left: `${point.x}%`, top: `${point.y}%` }} onClick={() => select(node.id)}>
        <span>{String(i + 1).padStart(2, '0')}</span>
      </button>;
    })}
  </div>;
}

export default function NoahWorldImpact() {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<LoadState>('loading');
  const [snapshot, setSnapshot] = useState<ImpactPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState('all');
  const [pick, setPick] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    let stopped = false;
    function clear() {
      request.current?.abort();
      setSnapshot(null);
      setPick(null);
      setMoreBusy(false);
      setMoreError(false);
      setState('loading');
    }
    function load() {
      clear();
      if (document.hidden || stopped) return;
      const controller = new AbortController();
      request.current = controller;
      void (async () => {
        const res = await fetch('/api/noah/world-impact', { cache: 'no-store', signal: controller.signal });
        if (stopped || controller.signal.aborted) return;
        if (res.status === 401) { setState('signed-out'); return; }
        if (!res.ok) throw Error();
        const body = await res.json() as ImpactPage;
        if (!readOwnerScope(body.ownerScope) || !Array.isArray(body.entries)) throw Error();
        if (stopped || controller.signal.aborted) return;
        setSnapshot({ ...body, entries: mergeImpactEntries([], body.entries) });
        setState('ready');
      })().catch(() => { if (!stopped && !controller.signal.aborted) setState('error'); });
    }
    function onStorage(e: StorageEvent) {
      if (!e.key?.startsWith(impactPrefix)) load();
    }
    load();
    document.addEventListener('visibilitychange', load);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', load);
    window.addEventListener('storage', onStorage);
    return () => {
      stopped = true;
      request.current?.abort();
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('storage', onStorage);
    };
  }, [attempt]);

  async function more() {
    if (!snapshot?.nextCursor || moreBusy) return;
    const owner = snapshot.ownerScope, cursor = snapshot.nextCursor;
    const controller = request.current;
    if (!controller || controller.signal.aborted) return;
    setMoreBusy(true);
    setMoreError(false);
    try {
      const res = await fetch('/api/noah/world-impact?' + new URLSearchParams({ cursor }), {
        cache: 'no-store', signal: controller.signal, headers: { [OWNER_SCOPE_HEADER]: owner },
      });
      if (controller.signal.aborted) return;
      if (res.status === 401 || res.status === 403 || res.status === 409) {
        setSnapshot(null); setPick(null); setState(res.status === 401 ? 'signed-out' : 'error'); return;
      }
      if (!res.ok) throw Error();
      const body = await res.json() as ImpactPage;
      if (controller.signal.aborted) return;
      if (body.ownerScope !== owner) { setSnapshot(null); setPick(null); setState('error'); return; }
      if (!Array.isArray(body.entries)) throw Error();
      setSnapshot(old => old?.ownerScope === owner && old.nextCursor === cursor
        ? { ...body, entries: mergeImpactEntries(old.entries, body.entries) } : old);
    } catch { if (!controller.signal.aborted) setMoreError(true); }
    finally { if (!controller.signal.aborted) setMoreBusy(false); }
  }

  const entries = snapshot?.entries ?? [];
  const totals = summarizeImpact(entries);
  const filtered = source === 'all' ? entries : entries.filter(entry => entry.source === source);
  const selected = filtered.find(entry => entry.id === pick) ?? filtered[0];
  const links = selected ? impactEdges(entries).filter(edge => edge.from === selected.id || edge.to === selected.id) : [];
  const when = (value: string | null) => value ? new Date(value).toLocaleString(locale) : '—';
  const showRelated = (id: string) => { setSource('all'); setPick(id); };

  return <section className={styles.impact} id="noah-world-impact" aria-labelledby="noah-world-impact-title" aria-busy={state === 'loading'}>
    <header className={styles.header}>
      <div><span className={styles.kicker}>EVE / WORLD STATE</span>
        <h2 id="noah-world-impact-title">{t('世界への変化')}</h2></div>
      <button className={styles.action} type="button" onClick={() => setAttempt(n => n + 1)}>{t('読み直す')}</button>
    </header>
    {state !== 'ready' ? <output className={styles.scope}>{t(state === 'loading' ? '読み込んでいます…' : state === 'signed-out' ? '接続を確認すると、あなたの仕事と成果が開きます。' : '仕事を読み込めませんでした。')}</output> : <>
      <p className={styles.scope}>{t('仕事の記録から確認できた変化です。本人の時間とファイルの変化は、仕事を選んで端末で比較できます。')}</p>
      <div className={styles.metrics}>
        {[
          ['記録された仕事', totals.tracked], ['応答を観測', totals.observed],
          ['内部検査済み', totals.inspected], ['検収・受領済み', totals.accepted],
          ['成果物のある仕事', totals.artifactWorks], ['確認が必要な仕事', totals.attention],
        ].map(([name, value]) => <div key={name}><span>{t(String(name))}</span><strong>{Number(value).toLocaleString(locale)}</strong></div>)}
      </div>
      <p className={styles.scope}>{t('読み込んだ記録のみを集計。試験と実運用を分離し、段階の件数は重複します。')} {t('試験')}: {totals.trials.toLocaleString(locale)}</p>
      <div className={styles.controls}>
        <label>{t('担当・実行環境')} <select value={source} onChange={event => { setSource(event.target.value); setPick(null); }}>
          <option value="all">{t('すべて')}</option>
          {Object.entries(SOURCES).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
        </select></label>
        <span>{t('記録上の接続')}: {totals.linked.toLocaleString(locale)}</span>
      </div>
      {filtered.length ? <>
        <ImpactMap entries={filtered} picked={selected?.id ?? null} select={setPick}
          label={entry => `${t(SOURCES[entry.source])}: ${entry.title}, ${t(STATES[entry.state])}`}/>
        <p className={styles.scope}>{t('新しい12件。線は保存された親子関係のみを示します。')}</p>
        {selected && <article className={styles.detail} aria-label={t('変化の詳細')}>
          <div className={styles.detailHead}>
            <div><span>{t(SOURCES[selected.source])}{selected.trial ? ' · ' + t('試験') : ''}</span><h3 dir="auto">{selected.title || t('仕事')}</h3></div>
            <span className={styles.state} data-tone={STATE_COLORS[selected.state]}>{t(STATES[selected.state])}</span>
          </div>
          <dl className={styles.transition}>
            <div><dt>{t('記録開始')}</dt><dd>{when(selected.createdAt)}</dd><dd>{t('依頼の登録')}</dd></div>
            <div><dt>{t('現在の記録')}</dt><dd>{when(selected.updatedAt)}</dd><dd>{t(STATES[selected.state])}</dd></div>
          </dl>
          <dl className={styles.facts}>
            <div><dt>{t('応答の保存')}</dt><dd>{t(selected.observed ? 'あり' : '未確認')}</dd></div>
            <div><dt>{t('内部検査')}</dt><dd>{t(selected.inspected ? '合格の記録あり' : '未確認')}</dd></div>
            <div><dt>{t('ファイル件数')}</dt><dd>{selected.fileCount ?? '—'}</dd></div>
            <div><dt>{t('保存された画像件数')}</dt><dd>{selected.imageCount ?? '—'}</dd></div>
            {selected.steps !== null && <div><dt>{t('工程数')}</dt><dd>{selected.steps}</dd></div>}
            {selected.reviewedSteps !== null && <div><dt>{t('担当外の検査を通った工程')}</dt><dd>{selected.reviewedSteps}</dd></div>}
          </dl>
          {snapshot && <ImpactComparison key={impactKey(snapshot.ownerScope, selected.id, selected.revision)} owner={snapshot.ownerScope} work={selected} />}
          {links.length > 0 && <div className={styles.related}><h4>{t('この仕事との接続')}</h4>
            {links.map(edge => {
              const relatedId = edge.from === selected.id ? edge.to : edge.from;
              const related = entries.find(entry => entry.id === relatedId)!;
              return <button key={JSON.stringify(edge)} type="button" onClick={() => showRelated(relatedId)}>{t(edge.from === selected.id ? '子の仕事' : '親の仕事')}: {related.title}</button>;
            })}
          </div>}
          <details><summary>{t('証拠の参照')}</summary><p className={styles.ref}>Work / {selected.id} · rev. {selected.revision}</p>
            {selected.detailId && <Link href={noahWorkHref(selected.detailId)}>{t('元の仕事・成果を開く')}</Link>}
          </details>
        </article>}
        <ol className={styles.timeline}>
          {filtered.map(entry => <li key={entry.id}><button type="button" aria-pressed={selected?.id === entry.id} onClick={() => setPick(entry.id)}>
            <span className={styles.dot} data-tone={STATE_COLORS[entry.state]} aria-hidden="true"/>
            <span className={styles.rowTitle}><strong dir="auto">{entry.title || t('仕事')}</strong><small>{t(SOURCES[entry.source])} · {when(entry.updatedAt)}</small></span>
            <span className={styles.rowStatus}>{t(STATES[entry.state])}</span>
          </button></li>)}
        </ol>
      </> : <output className={styles.scope}>{t('この範囲に仕事の記録がありません。')}</output>}
      {moreError && <p role="alert">{t('仕事を読み込めませんでした。')}</p>}
      {snapshot?.nextCursor && <button type="button" className={styles.action} disabled={moreBusy} onClick={() => void more()}>{t(moreBusy ? '読み込んでいます…' : '以前の仕事をさらに見る')}</button>}
      <p className={styles.scope}>{t('観測していない人の行動・利益・時間短縮は数えません。')}</p>
    </>}
  </section>;
}
