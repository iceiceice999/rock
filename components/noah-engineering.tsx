'use client';
/* oxlint-disable next/no-html-link-for-pages -- Stage navigation respects the editor's native unsaved-changes prompt. */
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Monitor } from 'lucide-react';
import { prepareEveExistingAgent, type EveExistingAgent } from '@/lib/eve-existing-agent';
import type { NoahUpload } from '@/lib/noah-agent-store';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { eveEngineeringNavigation } from '@/lib/eve-engineering-navigation';
import { noahEngineeringHref, type NoahEngineeringStep } from '@/lib/noah-engineering';
import NoahAgentUploadForm from './noah-agent-upload-form';
import NoahAgentDetail from './noah-agent-detail';
import NoahPublisher from './noah-publisher';
import NoahEngineeringEve from './noah-engineering-eve';
import NoahEngineeringActions, { engineeringActions as actions } from './noah-engineering-actions';
import type { EngineeringStarter } from '@/lib/noah-engineering-eve';
import type { EveShelfAgent } from '@/lib/eve-home';
import type { NoahLocale } from '@/lib/noah-i18n';
import { useNoahLocale } from './noah-locale';
import columns from './noah-engineering-columns.module.css';
import styles from './noah-engineering.module.css';

const EveHomeShelf = dynamic(() => import('./eve-home-shelf'));
const NoahSales = dynamic(() => import('./sky-commerce').then(module => module.SkySeller));

type OwnerAgents =
  | { status: 'loading' | 'signedOut' | 'error' }
  | { status: 'ready'; agents: NoahUpload[] };

function RegisteredAgent({ step, agent, management }: { management: boolean; step: 'test' | 'publish'; agent: string | null }) {
  const { t } = useNoahLocale();
  const [result, setResult] = useState<OwnerAgents>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const returnTo = noahEngineeringHref(step, agent, { management });
  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: 'no-store' as const, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) };
    async function readOwnerAgents() {
      const response = await fetch('/api/noah/agents', options);
      if (response.status === 401) return { status: 'signedOut' } as const;
      if (!response.ok) throw new Error('list');
      const { agents, ownerScope } = await response.json() as { agents: NoahUpload[]; ownerScope: string };
      if (!Array.isArray(agents) || !ownerScope) throw new Error('list');
      // A bookmarked Agent can be older than the most recent page of uploads.
      if (agent && !agents.some(item => item.id === agent)) {
        const single = await fetch('/api/noah/agents/' + encodeURIComponent(agent), options);
        if (single.ok) {
          const item = await single.json() as { agent: NoahUpload; ownerScope: string };
          if (item.ownerScope !== ownerScope || item.agent.id !== agent) throw new Error('owner');
          agents.push(item.agent);
        } else if (single.status !== 404 && single.status !== 403) throw new Error('detail');
      }
      return { status: 'ready' as const, agents: agents.filter(item => item.uploadState === 'ready') };
    }
    readOwnerAgents().then(value => {
      if (!controller.signal.aborted) setResult(value);
    }).catch(() => { if (!controller.signal.aborted) setResult({ status: 'error' }); });
    return () => controller.abort();
  }, [agent, attempt]);

  if (result.status === 'signedOut') return <a className={styles.textLink} href={noahEsimAccessHref(returnTo)}>{t('eSIMの利用案内')} <ArrowRight size={16} /></a>;
  if (result.status === 'error') return <div className={styles.status} role="alert">
    {t('自分のAgentを読み込めませんでした。')} <button type="button" onClick={() => { setResult({ status: 'loading' }); setAttempt(value => value + 1); }}>{t('読み直す')}</button>
  </div>;
  if (result.status !== 'ready') return <output>{t('読み込み中…')}</output>;
  const selected = result.agents.find(item => item.id === agent);
  return <>
    {agent && !selected && <output>{t('この登録版を開けません。本人の一覧から選び直してください。')}</output>}
    {result.agents.length ? <label className={styles.select}>{t('登録済みのAgentを選ぶ')}
      <select value={selected?.id ?? ''} onChange={event => {
        if (event.target.value) window.location.assign(noahEngineeringHref(step, event.target.value, { management }) + '#engineering-work');
      }}>
        <option value="">{t('Agentを選択')}</option>
        {result.agents.map(item => <option key={item.id} value={item.id}>{item.manifest.name} · v{item.manifest.version}</option>)}
      </select>
    </label> : <div className={styles.empty}>
      <p>{t('最初にAgentを作るか、外部Agentをつないでください。')}</p>
      <a href={noahEngineeringHref('create', null, { management })}>{t(actions.create.label)} <ArrowRight size={16} /></a>
      <a href={noahEngineeringHref('connect', null, { management })}>{t(actions.connect.label)} <ArrowRight size={16} /></a>
    </div>}
    {selected && !management && <NoahEngineeringActions agent={selected.id} step={step} />}
    {selected && (step === 'publish'
      ? <NoahPublisher key={selected.id} engineeringAgentId={selected.id} />
      : <>
        <NoahAgentDetail key={selected.id} id={selected.id} remote engineering />
        <a className={styles.next} href={noahEngineeringHref('publish', selected.id, { management }) + '#engineering-work'}>{t('このAgentをストアに載せる')} <ArrowRight size={17} /></a>
      </>)}
  </>;
}

export default function NoahEngineering({ step, agent, draftLocale, starter, manageListings = false, manageSales = false, management = false, shelf, examples }: { examples?: ReactNode; shelf?: readonly EveShelfAgent[]; management?: boolean; step: NoahEngineeringStep | null; agent: string | null; draftLocale?: NoahLocale; starter?: EngineeringStarter; manageListings?: boolean; manageSales?: boolean }) {
  const { t, locale } = useNoahLocale();
  const links = eveEngineeringNavigation(step, draftLocale ?? locale);
  const [existingAgent, setExistingAgent] = useState<EveExistingAgent | null>(null);
  function receiveExisting(input: string, file?: File) {
    if ((step === 'create' || step === 'connect' || new URLSearchParams(window.location.search).has('draft')) &&
      !window.confirm(t('入力中の登録フォームを閉じて、このAgentの掲載準備を始めます。保存していない入力は失われます。続けますか？'))) return;
    setExistingAgent(prepareEveExistingAgent(input, file));
  }
  useEffect(() => {
    if (existingAgent) document.getElementById('eve-existing-title')?.focus();
  }, [existingAgent]);
  useEffect(() => {
    function revealResource() {
      const hash = window.location.hash;
      if (hash === '#engineering-work') {
        document.getElementById('engineering-work')?.scrollIntoView?.({ block: 'start' });
        return;
      }
      if (management || (hash !== '#eve-combinations' && hash !== '#eve-tools')) return;
      const examples = document.querySelector<HTMLDetailsElement>('#eve-combinations');
      const target = document.querySelector<HTMLDetailsElement>(hash);
      if (!examples || !target) return;
      examples.open = true;
      target.open = true;
      target.scrollIntoView({ block: 'start' });
    }
    revealResource();
    window.addEventListener('hashchange', revealResource);
    return () => window.removeEventListener('hashchange', revealResource);
  }, [management, step]);
  return <div className={`${styles.page} ${columns.container}`}>
    {!management && step && <header className={styles.heading}>
      <h1>Eve</h1>
    </header>}
    <div className={columns.columns} data-engineering-columns data-single={!management ? '' : undefined}>
      <div className={columns.primary} data-engineering-primary>
        {!management && <NoahEngineeringEve key={starter ?? 'default'} stage={step ?? 'create'} emptyDraft={!step} buildHome={!step && !existingAgent} draftLocale={draftLocale} starter={starter} onExistingAgent={existingAgent ? undefined : receiveExisting} />}
        {!management && !step && !existingAgent && shelf && <details className={styles.shelf}><summary>{t('Agentの棚')}</summary><EveHomeShelf agents={shelf} /></details>}
        {existingAgent && <section id="eve-existing-agent" aria-labelledby="eve-existing-title" className={styles.work}>
          <h2 id="eve-existing-title" tabIndex={-1}>{t('既存Agentを整えて掲載する')}</h2>
          <p>{t('原本を保存 → 検査・リファクタ → 差分を確認 → 掲載申請')}</p>
          <NoahAgentUploadForm engineeringMode={existingAgent.manifest.adapter === 'web' ? 'connect' : 'create'} existingAgent={existingAgent}
            onRegistered={id => window.location.assign(noahEngineeringHref('test', id, { management }) + '#engineering-work')} />
        </section>}
        {!existingAgent && step && <section id="engineering-work" aria-labelledby="engineering-work-title" className={styles.work}>
          <h2 id="engineering-work-title">{t(actions[step].label)}</h2>
          {step === 'create' || step === 'connect'
            ? <NoahAgentUploadForm key={step} engineeringMode={step} onRegistered={id => window.location.assign(noahEngineeringHref('test', id, { management }) + '#engineering-work')} />
            : step === 'publish' && manageSales
              ? <NoahSales embedded />
              : step === 'publish' && manageListings
                ? <NoahPublisher embedded />
                : <RegisteredAgent key={step + (agent ?? '')} step={step} agent={agent} management={management} />}
          {step === 'publish' && !manageSales && <a className={styles.textLink} href={noahEngineeringHref('publish', null, { management, manage: 'sales' }) + '#engineering-work'}>{t('価格と販売を管理')} <ArrowRight size={16} /></a>}
          {step === 'publish' && !manageListings && <a className={styles.textLink} href={noahEngineeringHref('publish', null, { management, manage: 'listings' }) + '#engineering-work'}>{t('掲載・公開を管理')} <ArrowRight size={16} /></a>}
        </section>}
      </div>
      <div className={columns.secondary} data-engineering-secondary>
        {management && <NoahEngineeringActions agent={agent} step={step} management />}
        <div className={styles.resources}>
          {management
            ? <a href={eveEngineeringNavigation(null, links.locale).catalog}>{t('組み合わせ例')}</a>
            : <details id="eve-combinations">
                <summary>{t('組み合わせ例')}</summary>
                {examples}
              </details>}
          <a href={links.device}><Monitor size={17} aria-hidden="true" />{t('自分の端末でEveに相談する')}</a>
        </div>
      </div>
    </div>
    {!management && step && <section className={styles.contestInvitation} aria-labelledby="eve-contest-title">
      <h2 id="eve-contest-title">{t('コンテストに参加しませんか？')}</h2>
      <Link className={styles.textLink} href="/noah/contests">{t('コンテストを見る')}</Link>
    </section>}
  </div>;
}
