'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { noahNeedRun, type NoahNeedEngineResult } from '@/lib/noah-need-engine';
import { NOAH_NEED_DEEP_HREF, noahCardProfiles, type NoahCardProfile } from '@/lib/noah-need-route';
import { NOAH_CARD_ROLE_LABEL } from '@/lib/noah-need-concepts';
import { noahHashEmbedder } from '@/lib/noah-need-embed';
import { noahNeedWorkerEmbedder } from '@/lib/noah-need-model';
import { noahNeedClock, noahNeedRemember, noahNeedStoreLoad, noahNeedStoreUpdate, noahNeedTimezoneOffset, type NoahNeedStoreState } from '@/lib/noah-need-store';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import {
  eveNeedBuildLine, eveNeedBuildReplay, eveNeedReplayText, eveNeedRequestBody, eveNeedSentText, eveNeedWhy,
  type EveNeedBuildAction, type EveNeedBuildView, type EveNeedPast,
} from '@/lib/eve-need-offer';
import { noahWorkAgentHref } from '@/lib/noah-work-view';
import { noahSearchEveHref, noahSearchHandOver } from './noah-search-empty';
import { useNoahLocale } from './noah-locale';
import NoahNeedEarnEntry from './noah-need-earn-entry';
import cardsFile from '@/data/noah-part-cards.json';
import vectorsFile from '@/data/noah-part-card-vectors.json';
import type { NoahPartCard } from '@/lib/noah-part-cards';
import type { NoahNeedEmbedder, NoahVectorFile } from '@/lib/noah-need-embed';
import styles from './noah-need.module.css';

type Props = { ownerScope?: string | null };
type Connection = { type?: string; saveData?: boolean };
type CardFile = { cards: NoahPartCard[] };
/** 頼みの口の返事。builds は、作る処理が開いている時だけ付く。tomorrow は、同じ日にもう終わっていて、列に入らなかった時だけ付く。 */
type NeedReply = { error?: string; builder?: unknown; tomorrow?: unknown; builds?: EveNeedBuildView[]; ownerScope?: string; nextBuild?: string };
/** 届いた物。scope は、読んだ時の本人の印（本人が変わったら出さない）。 */
type Builds = { scope: string; items: EveNeedBuildView[]; nextBuild: string | null };

const profiles: NoahCardProfile[] = noahCardProfiles((cardsFile as CardFile).cards);
const vectorFile = vectorsFile as unknown as NoahVectorFile;

/** 負の印が同じか。サーバーは、重なりを除いて並べ直してから返すので、並びは見ない。 */
function sameNeed(left: readonly string[], right: readonly string[]) {
  const a = new Set(left), b = new Set(right);
  return a.size === b.size && [...a].every(term => b.has(term));
}
function modelAllowed() {
  if (typeof navigator === 'undefined' || navigator.onLine === false) return false;
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return connection?.saveData !== true && connection?.type !== 'cellular';
}
export default function NoahNeedPanel({ ownerScope = null }: Props) {
  return <NoahNeedAccountPanel key={ownerScope === null ? 'anonymous' : `owner:${ownerScope}`} ownerScope={ownerScope} />;
}

function NoahNeedAccountPanel({ ownerScope }: { ownerScope: string | null }) {
  const [store, setStore] = useState<NoahNeedStoreState | null>(null);
  const [result, setResult] = useState<NoahNeedEngineResult | null>(null);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  /** 頼んだ後の様子。null: まだ頼んでいない。building: Eve が自動で作る。manual: まだ自動では作れない（続きは Eve の画面で本人がする）。tomorrow: 今日はもう頼めない。 */
  const [sent, setSent] = useState<{ mode: 'building' | 'manual' | 'tomorrow'; brief: string } | null>(null);
  const [builds, setBuilds] = useState<Builds | null>(null);
  const [buildPageScope, setBuildPageScope] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);
  /** 届いた物に当てる、端末の中の過去の記録。サーバーへは送らない。 */
  const [past, setPast] = useState<EveNeedPast | null>(null);
  const { locale } = useNoahLocale();
  const lastRun = useRef('');
  const lifetime = useRef<AbortController | null>(null);
  const continuation = useRef<AbortController | null>(null);

  async function calculate(next: NoahNeedStoreState, now: number, tzOffsetMinutes: number, signal: AbortSignal) {
    if (signal.aborted) return;
    if (!Object.values(next.consent).some(Boolean) || next.events.length === 0) {
      setResult(null);
      setPast(null);
      return;
    }
    const runKey = JSON.stringify([next.events.map(event => `${event.source}:${event.at}:${event.text}`), next.homeRegions, next.declined, next.hidden, next.gapDeclined]);
    if (lastRun.current === runKey) return;
    lastRun.current = runKey;
    setBusy(true);
    setError('');
    try {
      const run = (embedder: NoahNeedEmbedder, cardVectors: ReadonlyMap<string, Float32Array> | null) => noahNeedRun({
        events: next.events,
        embedder,
        profiles,
        cardVectors,
        now,
        tzOffsetMinutes,
        options: { homeRegions: next.homeRegions, declined: new Set(next.declined.map(item => item.key)), hidden: new Set(next.hidden) },
        gapDeclined: next.gapDeclined,
      });
      let nextResult: NoahNeedEngineResult | null = null;
      if (modelAllowed()) {
        try {
          const worker = noahNeedWorkerEmbedder();
          const { noahUnpackVectors } = await import('@/lib/noah-need-embed');
          nextResult = await run(worker, noahUnpackVectors(vectorFile, worker));
        } catch {
          // モデルを読むのは計算の途中なので、計算ごとやり直す。モデルが無い・取得できない端末では、言葉の重なりで合わせる。
        }
      }
      if (signal.aborted) return;
      nextResult ??= await run(noahHashEmbedder(), null);
      if (signal.aborted) return;
      setResult(nextResult);
      setPast({ frames: nextResult.frames, events: next.events, now, tzOffsetMinutes });
      setBrief(nextResult.gaps[0]?.sensitive ? '' : nextResult.gaps[0]?.example ?? '');
    } catch {
      if (signal.aborted) return;
      setResult(null);
      setPast(null);
      setError('この端末の中で計算できませんでした。少し待ってから、もう一度開いてください。');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const lifetimeController = new AbortController();
    const { signal } = lifetimeController;
    lifetime.current = lifetimeController;
    void noahNeedStoreLoad().then(async next => {
      if (signal.aborted) return;
      setStore(next);
      const now = noahNeedClock();
      await calculate(next, now, noahNeedTimezoneOffset(now), signal);
    });
    return () => lifetimeController.abort();
  }, []);

  /** 返事に届いた物が付いている時だけ、画面に入れる。作る処理が閉じている時は、何も出さない。 */
  function showBuilds(scope: string, data: NeedReply, after: string | null = null) {
    if (data.ownerScope !== scope || data.builder !== true || !Array.isArray(data.builds)) {
      setBuilds(old => old?.scope === scope ? null : old);
      return;
    }
    const items = data.builds;
    const nextBuild = typeof data.nextBuild === 'string' && data.nextBuild && data.nextBuild !== after ? data.nextBuild : null;
    if (after === null) {
      setBuilds({ scope, items, nextBuild });
      return;
    }
    setBuilds(old => {
      if (old?.scope !== scope || old.nextBuild !== after) return old;
      return { scope, items: [...new Map([...old.items, ...items].map(build => [build.id, build])).values()], nextBuild };
    });
  }

  async function fetchBuilds(scope: string, signal?: AbortSignal, after: string | null = null) {
    try {
      const params = new URLSearchParams({ builds: '1', ...(after ? { after } : {}) });
      const response = await fetch(`/api/eve/need-requests?${params}`, { headers: { [OWNER_SCOPE_HEADER]: scope }, cache: 'no-store', signal });
      return { status: response.status, data: await response.json() as NeedReply };
    } catch {
      // 届いた物を読めない時も、道の一覧は今までどおり使える。
      return null;
    }
  }
  async function readBuilds(scope: string, signal: AbortSignal) {
    const response = await fetchBuilds(scope, signal);
    if (signal.aborted) return;
    if (response?.status === 200) showBuilds(scope, response.data);
    else if (response?.status === 401 || response?.status === 409) setBuilds(old => old?.scope === scope ? null : old);
  }

  useEffect(() => {
    if (!ownerScope) return;
    const stop = new AbortController();
    void fetchBuilds(ownerScope, stop.signal).then(response => {
      if (stop.signal.aborted) return;
      if (response?.status === 200) showBuilds(ownerScope, response.data);
      else if (response?.status === 401 || response?.status === 409) setBuilds(old => old?.scope === ownerScope ? null : old);
    });
    return () => {
      stop.abort();
      continuation.current?.abort();
    };
    // 本人が同じ間は最初の頁を読み直さない。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerScope]);

  async function moreBuilds() {
    if (!ownerScope || !builds?.nextBuild || builds.scope !== ownerScope || continuation.current && !continuation.current.signal.aborted) return;
    const scope = ownerScope, after = builds.nextBuild, stop = new AbortController();
    continuation.current = stop;
    setBuildPageScope(scope);
    setError('');
    try {
      const response = await fetchBuilds(scope, stop.signal, after);
      if (stop.signal.aborted) return;
      if (response?.status === 200) showBuilds(scope, response.data, after);
      else if (response?.status === 401 || response?.status === 409) setBuilds(old => old?.scope === scope ? null : old);
      else setError('続きを読めませんでした。もう一度お試しください。');
    } finally {
      if (continuation.current === stop) {
        continuation.current = null;
        if (lifetime.current?.signal.aborted === false) setBuildPageScope(null);
      }
    }
  }

  async function postNeed(scope: string, body: unknown, failed: string, signal: AbortSignal) {
    continuation.current?.abort();
    const response = await fetch('/api/eve/need-requests', {
      method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body), signal,
    });
    const data = await response.json().catch(() => ({})) as NeedReply;
    if (signal.aborted) return null;
    if (!response.ok || data.ownerScope !== scope) throw new Error(data.error || failed);
    showBuilds(scope, data);
    return data;
  }

  async function answerBuild(id: string, action: EveNeedBuildAction) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || !ownerScope || answering) return;
    setAnswering(true); setError('');
    try {
      await postNeed(ownerScope, { id, action }, '答えを保存できませんでした。', signal);
    } catch (reason) {
      if (signal.aborted) return;
      setError(reason instanceof Error ? reason.message : '答えを保存できませんでした。');
      // ほかの画面で先に答えた時のために、今の様子を読み直す。
      await readBuilds(ownerScope, signal);
    } finally {
      if (!signal.aborted) setAnswering(false);
    }
  }

  async function update(operation: (current: NoahNeedStoreState) => NoahNeedStoreState) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted) return;
    const now = noahNeedClock();
    const result = await noahNeedStoreUpdate(operation, now);
    if (signal.aborted) return;
    setStore(result.state);
    if (!result.saved) setError('このブラウザーに設定を保存できませんでした。');
    await calculate(result.state, now, noahNeedTimezoneOffset(now), signal);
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
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || !store || !result?.gaps[0] || !ownerScope || !brief.trim() || sending) return;
    const gap = result.gaps[0];
    setSending(true); setError(''); setSent(null);
    try {
      const data = await postNeed(ownerScope, eveNeedRequestBody(gap, brief), 'Eveに頼めませんでした。', signal);
      if (!data || signal.aborted) return;
      // 型から用意できた時は、届いた提案を表示する。
      if (data.builder === true && data.builds?.some(build => build.state === 'offered' && sameNeed(build.signature, gap.signature))) return;
      setSent({ mode: data.tomorrow === true ? 'tomorrow' : data.builder === true ? 'building' : 'manual', brief: brief.trim() });
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : 'Eveに頼めませんでした。');
    } finally {
      if (!signal.aborted) setSending(false);
    }
  }

  const arrived = builds && builds.scope === ownerScope ? builds.items : [];
  const hasRoutes = Boolean(result?.earn || result?.feed.length || result?.gaps.length);
  if (!store || (!hasRoutes && !arrived.length)) return null;

  return <section className={styles.panel} aria-labelledby="noah-need-heading" aria-busy={busy}>
    <h2 id="noah-need-heading">今きいていそうな道</h2>
    {hasRoutes && <p className={styles.lead}>オンにした入口だけを、この端末の中でまとめました。合っていなければ消せます。</p>}
    <NoahNeedEarnEntry earn={result?.earn} />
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
      {sent && <output className={styles.sent}>{eveNeedSentText(sent.mode)}</output>}
      {sent?.mode === 'manual' && <Link className={styles.try} href={noahSearchEveHref(locale)} onClick={() => noahSearchHandOver(NOAH_WISH_EVE_KEY, sent.brief)}>Eve の画面で続ける</Link>}
    </div>}
    {arrived.length > 0 && <div className={styles.gap}>
      <h3>Eveに頼んだ事</h3>
      <ul className={styles.cards}>
        {arrived.map(build => <li className={styles.card} key={build.id}>
          <p className={styles.reason} id={`noah-need-build-${build.id}`}>{eveNeedBuildLine(build)}</p>
          {(build.state === 'offered' || build.state === 'accepted') && <>
            <dl className={styles.spec}>
              <div><dt>なぜこれか</dt><dd>{eveNeedWhy(build.coarse, build.sensitive, build.signature)}</dd></div>
              <div><dt>過去では</dt><dd>{eveNeedReplayText(eveNeedBuildReplay(build, past), build.sensitive)}</dd></div>
            </dl>
            <div className={styles.actions}>
              {build.state === 'offered' && <>
                <button type="button" aria-describedby={`noah-need-build-${build.id}`} disabled={answering} onClick={() => void answerBuild(build.id, 'accept')}>{build.needsTrial ? '試運転用に受け取る' : '使う'}</button>
                <button type="button" aria-describedby={`noah-need-build-${build.id}`} disabled={answering} onClick={() => void answerBuild(build.id, 'decline')}>いらない</button>
              </>}
              {build.state === 'accepted' && build.agentId && <Link className={styles.try} href={noahWorkAgentHref('cloud', build.agentId)}>この Agent を開く</Link>}
              {build.state === 'accepted' && !build.solved && !build.needsTrial && <button type="button" aria-describedby={`noah-need-build-${build.id}`} disabled={answering} onClick={() => void answerBuild(build.id, 'solved')}>消えた</button>}
            </div>
          </>}
        </li>)}
      </ul>
      {builds?.scope === ownerScope && builds.nextBuild && <footer>
        <button className={styles.decline} type="button" disabled={buildPageScope === ownerScope || answering || sending} onClick={() => void moreBuilds()}>
          {buildPageScope === ownerScope ? '読み込んでいます…' : '続きを読む'}
        </button>
      </footer>}
    </div>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
