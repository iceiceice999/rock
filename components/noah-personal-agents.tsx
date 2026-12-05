'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NOAH_EVE_HERMES_PROJECT, type NoahPersonalModel } from '@/lib/noah-cloud-contract';
import type { EveDeviceBuild } from '@/lib/eve-personal-build';
import { readOwnerScope } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import NoahCloudAgent from './noah-cloud-agent';
import styles from './noah-engineering.module.css';
import eve from './noah-engineering-eve.module.css';

type Agent = { id: string; name: string; summary: string; input: string; outcome: string; acceptance: string; build?: { model: NoahPersonalModel; instructions: string; source?: undefined } | EveDeviceBuild };
type View = { ownerScope: string; agents: Agent[] };
export default function NoahPersonalAgents({ id }: { id: string | null }) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const url = '/api/noah/personal-agents' + (id === null ? '' : '?' + new URLSearchParams({ id }));
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]) });
      const data = await response.json() as { error?: string; ownerScope?: string; agents?: Agent[]; agent?: Agent };
      if (!response.ok) throw Error(data.error || '自分用Agentを開けませんでした。');
      const ownerScope = readOwnerScope(data.ownerScope);
      if (!ownerScope || (id === null ? !Array.isArray(data.agents) : data.agent?.id !== id)) throw Error('保存先を確認できませんでした。');
      if (!controller.signal.aborted) setView({ ownerScope, agents: id === null ? data.agents! : [data.agent!] });
    })().catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '自分用Agentを開けませんでした。');
    });
    return () => controller.abort();
  }, [id, attempt]);
  const agent = id !== null ? view?.agents[0] : undefined;
  return <div className={styles.page}>
    <header className={styles.heading}>
      <Link className={styles.back} href={id === null ? '/noah/engineering' : '/noah/engineering?personal=list'}>{t(id === null ? 'Eveに相談する' : '自分用Agentの一覧')}</Link>
      <h1>{agent?.name || t('自分用Agent')}</h1>
    </header>
    {error ? <div className={styles.status} role="alert">{t(error)} <button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>{t('読み直す')}</button></div>
      : !view ? <output>{t('読み込み中…')}</output>
        : agent ? <>
          <p>{agent.summary}</p>
          <details className={eve.privacy}><summary>{t('このAgentに任せること')}</summary>
            <dl><dt>{t('入力')}</dt><dd>{agent.input}</dd><dt>{t('受け取る成果')}</dt><dd>{agent.outcome}</dd><dt>{t('確認すること')}</dt><dd>{agent.acceptance}</dd></dl>
          </details>
          {agent.build && <details className={eve.privacy}>
            <summary>{t('ビルドに使ったモデル')} <strong>{agent.build.model.split('/').at(-1)}</strong></summary>
            {agent.build.source === 'device' && <p>端末から保存したビルド結果</p>}
            <p>{agent.build.instructions}</p>
          </details>}
          <NoahCloudAgent key={agent.id} projectId={NOAH_EVE_HERMES_PROJECT} profile="hermes" providerFamilyId={null}
            personal={{ id: agent.id, input: agent.input, ownerScope: view.ownerScope }} />
        </> : view.agents.length ? <ul className={styles.personalList}>{view.agents.map(item => <li key={item.id}>
          <Link href={'/noah/engineering?personal=' + encodeURIComponent(item.id)}>{item.name}</Link>
          <p>{item.summary}</p>
        </li>)}</ul> : <p>{t('まだ自分用Agentがありません。Eveに困りごとを伝えて作れます。')}</p>}
  </div>;
}
