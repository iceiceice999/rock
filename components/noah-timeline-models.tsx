'use client';
import { useEffect, useRef, useState } from 'react';
import { timelineVisit, timelineVisitKey, modelDirectory, type TimelineModel, type TimelineVisit, type ModelConnection } from '@/lib/eve-model-source';
import type { EveShelfResult } from '@/lib/eve-shelf-results';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import type { NoahProjectDetail } from '@/lib/noah-project-view';
import type { NoahReadyDetailData } from './noah-ready-detail';
import NoahConnectButton from './noah-connect-button';
import NoahDetailDelivery, { noahAgentDelivery } from './noah-detail-delivery';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

async function read<T>(path: string, id: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/noah/' + path + '?' + new URLSearchParams({ id }), { cache: 'no-store', signal });
  if (!response.ok) throw Error();
  return response.json();
}

function Candidate({ card, owner, select }: { card: NoahAgentCard; owner: string; select: (value: TimelineModel) => void }) {
  const { t, locale } = useNoahLocale();
  const [detail, setDetail] = useState<NoahReadyDetailData>();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    void (async () => {
      let id = card.id;
      if (card.sources?.length || card.external) {
        const project = await read<NoahProjectDetail>('discover/project', card.feedbackId ?? id, signal);
        if (controller.signal.aborted) return;
        if (project.connection.kind !== 'ready') {
          setNotice('この掲載にはBuild用のMCP接続がありません。');
          return;
        }
        id = project.connection.familyId;
      }
      const data = await read<NoahReadyDetailData>('intake', id, signal);
      if (controller.signal.aborted) return;
      if (data.id !== id || data.ownerScope !== owner) throw Error();
      setDetail(data);
    })().catch(() => { if (!controller.signal.aborted) setNotice('接続先を確認できません。別の候補を選んでください。'); });
    return () => controller.abort();
  }, [card.id, card.feedbackId, card.external, card.sources, owner]);
  const live = detail?.connection;
  return <div aria-live="polite">
    {detail && <p data-eye-lock="destination">{[detail.name !== card.name && detail.name, detail.host].filter(Boolean).join(' · ')}</p>}
    {/* つなぐ前に、何がどこに届くかを 1 行ずつ出す（R-noah-detail-04）。文は、その Agent の詳細と同じ式から読む。 */}
    {detail?.listed && live?.state !== 'connected' && <NoahDetailDelivery compact here={false} info={noahAgentDelivery(detail, { locale, t })} />}
    {!detail ? t(notice || '接続先を確認中…') : live?.state === 'connected' ?
      <button type="button" onClick={() => select({ connectionId: live.id })}>{t('この接続を使う')}</button> :
      <NoahConnectButton agentId={detail.id} listed={detail.listed} signedIn ownerScope={owner} connection={live ?? null} askAs="none"
        onChange={connection => {
          setDetail({ ...detail, connection });
          if (connection.state === 'connected') select({ connectionId: connection.id });
        }} />}
  </div>;
}

/** 棚のモデルごとの、例題の合格の数。並びは lib/eve-shelf-results.ts が決める。 */
function ShelfResults({ results, available }: { results: EveShelfResult[]; available?: TimelineVisit['available'] }) {
  const { t } = useNoahLocale();
  return <section className={styles.modelGroup} aria-label={t('例題での検証')}>
    <div className={styles.modelProvider}>{t('例題での検証')}</div>
    {results.map(result => <div className={styles.modelHint} key={result.modelRef + ' ' + result.place} data-shelf-model={result.modelRef}>
      <span><strong>{available?.find(model => model.id === result.modelRef)?.label ?? result.modelRef}</strong>
        {result.place === 'device' && <> · {t('端末')}</>}
        {result.sponsored && <> · {t('掲載枠')}</>}</span>
      {!result.measured ? <span>{t('まだ測っていない')}</span> : result.steps.map(step => <span key={step.stepRef}>
        {t('例題（' + step.nameJa + '）')}: {step.exam
          ? <>{t('{total} 問中 {passed} 問 合格', { total: step.exam.total, passed: step.exam.passed })} <time dateTime={step.exam.measuredOn}>{t('測った日 {date}', { date: step.exam.measuredOn })}</time></>
          : t('まだ測っていない')}</span>)}
    </div>)}
  </section>;
}

export default function NoahTimelineModels({ token, card, results, onClose }: { token: string; results?: EveShelfResult[]; card?: NoahAgentCard; onClose: () => void }) {
  const { t } = useNoahLocale();
  const [visit, setVisit] = useState<TimelineVisit>();
  const [connections, setConnections] = useState<ModelConnection[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (card && !dialog.current?.open) dialog.current?.showModal();
  }, [card]);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(async () => {
      if (!mounted) return;
      const active = timelineVisit(token, window.sessionStorage);
      if (!active || active.selection) { setError('元の相談からもう一度開いてください。'); return; }
      setVisit(active);
      const data = await modelDirectory()(active.owner);
      if (mounted) setConnections(data.connections!.filter(c => c.state === 'connected'));
    }).catch(() => { if (mounted) setError('接続済みMCPを取得できません。'); });
    return () => { mounted = false; };
  }, [token]);
  function select(selection: TimelineModel) {
    const active = timelineVisit(token, window.sessionStorage);
    if (!active || active.selection || active.owner !== visit?.owner) {
      setError('元の相談からもう一度開いてください。'); return;
    }
    const params = new URLSearchParams({ eveChat: active.chat });
    try {
      window.sessionStorage.setItem(timelineVisitKey, JSON.stringify({ ...active, selection }));
      params.set('eveSelection', token);
    } catch { setError('選択を保存できません。ブラウザーの保存設定を確認してください。'); return; }
    window.location.replace('/noah/engineering?' + params + (active.design ? '#eve-imported-' + encodeURIComponent(active.design) : ''));
  }
  const connected = card && connections.find(c => c.agentId === card.id);
  return <>
    <div id="noah-llm-choices" popover="auto" className={styles.modelPanel} aria-label={t('ビルド用LLM')}>
      {error && <p role="alert">{t(error)}</p>}
      {visit?.available.map(model => <button type="button" className={styles.modelOption} key={model.id}
        onClick={() => select({ model: model.id })}><span>{model.label}{typeof model.provider === 'string' && model.provider.length <= 80 &&
          <small data-llm-status="">{model.provider} · {t('準備完了')}</small>}</span></button>)}
      {connections.map(c => <button type="button" className={styles.modelOption} key={c.id}
        onClick={() => select({ connectionId: c.id })}>{c.name} <small data-llm-status="">MCP · {t('接続済み')}</small></button>)}
      {Boolean(results?.length) && <ShelfResults results={results!} available={visit?.available} />}
      <button type="button" className={styles.modelBack} onClick={() => window.history.back()}>{t('相談に戻る')}</button>
    </div>
    {card && <dialog ref={dialog} className={styles.modelDialog} aria-label={card.name} onClose={onClose}>
      <strong>{card.name}</strong>
      {error && <p role="alert">{t(error)}</p>}
      {visit && (connected
        ? <button type="button" onClick={() => select({ connectionId: connected.id })}>{t('この接続を使う')}</button>
        : <Candidate key={card.id} card={card} owner={visit.owner} select={select} />)}
      <button type="button" onClick={() => dialog.current?.close()}>{t('閉じる')}</button>
    </dialog>}
  </>;
}
