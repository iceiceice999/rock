'use client';
import { useEffect, useState } from 'react';
import { timelineVisit, timelineVisitKey, modelDirectory, type TimelineModel, type TimelineVisit, type ModelConnection } from '@/lib/eve-model-source';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import type { NoahProjectDetail } from '@/lib/noah-project-view';
import type { NoahReadyDetailData } from './noah-ready-detail';
import NoahConnectButton from './noah-connect-button';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

async function read<T>(path: string, id: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/noah/' + path + '?' + new URLSearchParams({ id }), { cache: 'no-store', signal });
  if (!response.ok) throw Error();
  return response.json();
}

function Candidate({ card, owner, select }: { card: NoahAgentCard; owner: string; select: (value: TimelineModel) => void }) {
  const { t } = useNoahLocale();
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
    {detail && <p>{detail.name} · {detail.host}</p>}
    {!detail ? t(notice || '接続先を確認中…') : live?.state === 'connected' ?
      <button type="button" onClick={() => select({ connectionId: live.id })}>{t('この接続を使う')}</button> :
      <NoahConnectButton agentId={detail.id} listed={detail.listed} signedIn ownerScope={owner} connection={live ?? null} askAs="none"
        onChange={connection => {
          setDetail({ ...detail, connection });
          if (connection.state === 'connected') select({ connectionId: connection.id });
        }} />}
  </div>;
}

export default function NoahTimelineModels({ token, items }: { token: string; items: NoahAgentCard[] }) {
  const { t } = useNoahLocale();
  const [visit, setVisit] = useState<TimelineVisit>();
  const [connections, setConnections] = useState<ModelConnection[]>([]);
  const [picked, setPicked] = useState('');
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
  const candidates = items.filter(card => !card.introduced && !card.marketplace && !connections.some(c => c.agentId === card.id));
  return <section className={styles.timelineModels} aria-label={t('ビルド用LLM')}>
    <header><strong>{t('Buildに使うLLM')}</strong><button type="button" onClick={() => window.history.back()}>{t('相談に戻る')}</button></header>
    {error && <p role="alert">{t(error)}</p>}
    {visit && <>
      <p>{t('選ぶと元の相談に戻ります。Buildの前に内容を確認できます。')}</p>
      <div>{visit.available.map(model => <button type="button" key={model.id} onClick={() => select({ model: model.id })}>{model.label}</button>)}</div>
      {connections.length > 0 && <><h2>{t('接続済みMCP')}</h2><div>{connections.map(c =>
        <button type="button" key={c.id} onClick={() => select({ connectionId: c.id })}>{c.name}</button>)}</div></>}
      {candidates.length > 0 && <><h2>{t('タイムラインの候補')}</h2>
      <p>{t('名前を押すと接続先を確認します。Buildには文章生成ツールが必要です。')}</p>
      <div>{candidates.map(card => <div key={card.id}>
        <button type="button" aria-expanded={picked === card.id} onClick={() => setPicked(picked === card.id ? '' : card.id)}>
          {card.name} · {card.provider}</button>
        {picked === card.id && <Candidate card={card} owner={visit.owner} select={select} />}
      </div>)}</div></>}
    </>}
  </section>;
}
