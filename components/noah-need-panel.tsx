'use client';

import { useEffect, useRef, useState } from 'react';
import { noahNeedRun, type NoahNeedEngineResult } from '@/lib/noah-need-engine';
import { NOAH_NEED_DEEP_HREF, noahCardProfiles, type NoahCardProfile } from '@/lib/noah-need-route';
import { NOAH_CARD_ROLE_LABEL } from '@/lib/noah-need-concepts';
import { noahHashEmbedder } from '@/lib/noah-need-embed';
import { noahNeedWorkerEmbedder } from '@/lib/noah-need-model';
import { noahNeedClock, noahNeedRemember, noahNeedStoreLoad, noahNeedStoreUpdate, noahNeedTimezoneOffset, type NoahNeedStoreState } from '@/lib/noah-need-store';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import cardsFile from '@/data/noah-part-cards.json';
import vectorsFile from '@/data/noah-part-card-vectors.json';
import type { NoahPartCard } from '@/lib/noah-part-cards';
import type { NoahVectorFile } from '@/lib/noah-need-embed';
import styles from './noah-need.module.css';

type Props = { ownerScope?: string | null };
type Connection = { type?: string; saveData?: boolean };
type CardFile = { cards: NoahPartCard[] };

const profiles: NoahCardProfile[] = noahCardProfiles((cardsFile as CardFile).cards);
const vectorFile = vectorsFile as unknown as NoahVectorFile;

function modelAllowed() {
  if (typeof navigator === 'undefined' || navigator.onLine === false) return false;
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return connection?.saveData !== true && connection?.type !== 'cellular';
}
export default function NoahNeedPanel({ ownerScope = null }: Props) {
  const [store, setStore] = useState<NoahNeedStoreState | null>(null);
  const [result, setResult] = useState<NoahNeedEngineResult | null>(null);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const lastRun = useRef('');

  async function calculate(next: NoahNeedStoreState, now: number, tzOffsetMinutes: number) {
    if (!Object.values(next.consent).some(Boolean) || next.events.length === 0) {
      setResult(null);
      return;
    }
    const runKey = JSON.stringify([next.events.map(event => `${event.source}:${event.at}:${event.text}`), next.homeRegions, next.declined, next.hidden, next.gapDeclined]);
    if (lastRun.current === runKey) return;
    lastRun.current = runKey;
    setBusy(true);
    setError('');
    try {
      let embedder = noahHashEmbedder();
      let cardVectors: ReadonlyMap<string, Float32Array> | null = null;
      if (modelAllowed()) {
        try {
          const worker = noahNeedWorkerEmbedder();
          const { noahUnpackVectors } = await import('@/lib/noah-need-embed');
          cardVectors = noahUnpackVectors(vectorFile, worker);
          embedder = worker;
        } catch {
          // モデルが無い・取得できない端末では既存の lexical fallback を使う。
          embedder = noahHashEmbedder();
          cardVectors = null;
        }
      }
      const nextResult = await noahNeedRun({
        events: next.events,
        embedder,
        profiles,
        cardVectors,
        now,
        tzOffsetMinutes,
        options: { homeRegions: next.homeRegions, declined: new Set(next.declined.map(item => item.key)), hidden: new Set(next.hidden) },
        gapDeclined: next.gapDeclined,
      });
      setResult(nextResult);
      setBrief(nextResult.gaps[0]?.sensitive ? '' : nextResult.gaps[0]?.example ?? '');
    } catch {
      setResult(null);
      setError('この端末の中で計算できませんでした。少し待ってから、もう一度開いてください。');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void noahNeedStoreLoad().then(async next => {
      if (cancelled) return;
      setStore(next);
      const now = noahNeedClock();
      await calculate(next, now, noahNeedTimezoneOffset(now));
    });
    return () => { cancelled = true; };
  }, []);

  async function update(operation: (current: NoahNeedStoreState) => NoahNeedStoreState) {
    const now = noahNeedClock();
    const result = await noahNeedStoreUpdate(operation, now);
    setStore(result.state);
    if (!result.saved) setError('このブラウザーに設定を保存できませんでした。');
    await calculate(result.state, now, noahNeedTimezoneOffset(now));
  }

  async function declineRoute(route: NoahNeedEngineResult['feed'][number]) {
    if (!store) return;
    const key = route.steps.find(step => step.key)?.key;
    if (!key) return;
    const now = noahNeedClock();
    await update(current => ({ ...current, declined: [...current.declined.filter(item => item.key !== key), { key, at: now }].slice(-500) }));
    void noahNeedRemember({ source: 'noah-outcome', text: route.reason.slice(0, 300), at: now, outcome: { cardKey: key, result: 'declined' } }, now);
  }

  async function confirmRoute(route: NoahNeedEngineResult['feed'][number]) {
    const key = route.steps.find(step => step.key)?.key;
    if (!key) return;
    const now = noahNeedClock();
    void noahNeedRemember({ source: 'noah-outcome', text: route.reason.slice(0, 300), at: now, outcome: { cardKey: key, result: 'solved' } }, now);
  }

  async function hideRoute(route: NoahNeedEngineResult['feed'][number]) {
    if (!store) return;
    const key = route.steps.find(step => step.key)?.key;
    if (!key) return;
    await update(current => ({ ...current, hidden: [...new Set([...current.hidden, key])].slice(-500) }));
  }

  async function declineGap() {
    if (!store || !result?.gaps[0]) return;
    const gap = result.gaps[0];
    const now = noahNeedClock();
    await update(current => ({ ...current, gapDeclined: [...current.gapDeclined.filter(item => item.signature.join(',') !== gap.signature.join(',')), { signature: gap.signature, at: now }].slice(-500) }));
  }

  async function sendGap() {
    if (!store || !result?.gaps[0] || !ownerScope || !brief.trim() || sending) return;
    const gap = result.gaps[0];
    setSending(true); setError(''); setSent('');
    try {
      const body: Record<string, unknown> = { signature: gap.signature, brief: brief.trim().slice(0, 200), sensitive: gap.sensitive, frame: gap.coarse };
      if (gap.missing.length) body.missing = gap.missing;
      const response = await fetch('/api/eve/need-requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Eveに頼めませんでした。');
      setSent('Eveに頼みました。試運転まで作り、使い始める前に確認してもらいます。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Eveに頼めませんでした。');
    } finally {
      setSending(false);
    }
  }

  if (!store || (!result?.feed.length && !result?.gaps.length)) return null;

  return <section className={styles.panel} aria-labelledby="noah-need-heading" aria-busy={busy}>
    <h2 id="noah-need-heading">今きいていそうな道</h2>
    <p className={styles.lead}>オンにした入口だけを、この端末の中でまとめました。合っていなければ消せます。</p>
    {result?.feed.length ? <ul className={styles.cards}>
      {result.feed.map(route => <li className={styles.card} key={route.frameId}>
        <h3>{route.tier === 'maybe' ? '合っているか確認してください' : 'この道が合いそうです'}</h3>
        {route.sensitive && <p className={styles.note}>あなたにだけ見えています。</p>}
        <p className={styles.reason}>{route.reason}</p>
        <ul className={styles.steps}>
          {route.steps.map((step, index) => <li key={`${route.frameId}-${step.role}-${index}`}>
            {NOAH_CARD_ROLE_LABEL[step.role]}：{step.key ? <a href={noahReadyDetailHref(step.key)}>{step.name ?? '道具を見る'}</a> : step.owner ? 'あなたが押す' : step.build ? 'Eveが試運転' : '準備中'}
          </li>)}
          {route.deep && <li>調べる：<a href={NOAH_NEED_DEEP_HREF}>検索に出ない所から探す</a></li>}
        </ul>
        <div className={styles.actions}>
          {route.tier === 'maybe' && <button type="button" className={styles.try} onClick={() => void confirmRoute(route)}>はい</button>}
          {route.steps.find(step => step.key)?.key && <a className={styles.try} href={noahReadyDetailHref(route.steps.find(step => step.key)?.key ?? '')}>試す</a>}
          <button type="button" onClick={() => void declineRoute(route)}>これじゃない</button>
          <button type="button" onClick={() => void hideRoute(route)}>この道を出さない</button>
        </div>
      </li>)}
    </ul> : null}
    {result?.gaps[0] && <div className={styles.gap}>
      <h3>合う道がまだ無い所</h3>
      {!result.gaps[0].sensitive && result.gaps[0].spec.title && <p className={styles.specTitle}>{result.gaps[0].spec.title}</p>}
      <dl className={styles.spec}>
        <div><dt>きっかけ</dt><dd>{result.gaps[0].spec.trigger.label}</dd></div>
        <div><dt>合格の形</dt><dd>{result.gaps[0].spec.proof.check}</dd></div>
        <div><dt>部品</dt><dd><ul>{result.gaps[0].spec.parts.map(part => <li key={part.role}>{part.label}：{part.use ? '今ある道具' : part.build ? 'Eveが試運転' : '未定'}</li>)}</ul></dd></div>
      </dl>
      {result.gaps[0].sensitive ? <p>最近の様子に合う道は、まだありません。</p> : result.gaps[0].replay.sentence && <p>{result.gaps[0].replay.sentence}</p>}
      {!result.gaps[0].sensitive && result.gaps[0].replay.baseline && result.gaps[0].replay.best && result.gaps[0].replay.baseline.cron !== result.gaps[0].replay.best.cron && <p className={styles.note}>初めの案（{result.gaps[0].replay.baseline.label}）では、{result.gaps[0].replay.occurrences}回のうち{result.gaps[0].replay.baseline.covered}回でした。</p>}
      {result.routes.find(item => item.frame.id === result.gaps[0].frameId)?.route.deep && <p>調べれば済みそうな時は、<a href={NOAH_NEED_DEEP_HREF}>検索に出ない所から探す</a>事もできます。</p>}
      <p>あなたが直して送る時だけ、Eveに試運転を頼みます。過去の入力文や端末の印は送りません。</p>
      <textarea aria-label="Eveに頼む文" maxLength={200} value={brief} onChange={event => setBrief(event.target.value)} />
      <footer>
        <button className={styles.send} type="button" disabled={!ownerScope || !brief.trim() || sending} onClick={() => void sendGap()}>{sending ? '送信中…' : 'Eveに作ってもらう'}</button>
        <button className={styles.decline} type="button" disabled={sending} onClick={() => void declineGap()}>今回はいらない</button>
        {!ownerScope && <span className={styles.note}>サインイン後に、押した時だけ送れます。</span>}
      </footer>
      {sent && <output className={styles.sent}>{sent}</output>}
    </div>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
