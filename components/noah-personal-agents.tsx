'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NOAH_EVE_HERMES_PROJECT, type NoahPersonalModel } from '@/lib/noah-cloud-contract';
import type { McpBuild } from '@/lib/eve-model-source';
import type { EveDeviceBuild } from '@/lib/eve-personal-build';
import { eveShelfReasonText, readEveShelfChoice, type EveShelfChoiceRecord } from '@/lib/eve-shelf-select';
import { noahSnsAgentHref, noahSnsAgentUsable } from '@/lib/noah-sns-agent';
import { readOwnerScope } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import NoahCloudAgent from './noah-cloud-agent';
import NoahDetailPending from './noah-detail-pending';
import NoahGuidedDetail from './noah-guided-detail';
import NoahEngineeringActions from './noah-engineering-actions';
import styles from './noah-engineering.module.css';
import detail from './noah-project-detail.module.css';

type Agent = { id: string; name: string; summary: string; input: string; outcome: string; acceptance: string; build?: { model: NoahPersonalModel; instructions: string; source?: undefined } | EveDeviceBuild | McpBuild; model?: NoahPersonalModel; shelf?: EveShelfChoiceRecord; trial?: 'untested' | 'passed'; hands?: string[] };
type View = { ownerScope: string; agents: Agent[] };
/** Eve が棚から「つなげる LLM」を選んだ理由（task 249）。記録が読める時だけ出す。広告枠の文は lib/eve-shelf-select.ts の 1 か所だけ。 */
function NoahShelfChoice({ value }: { value: unknown }) {
  const { t } = useNoahLocale();
  const choice = readEveShelfChoice(value);
  if (!choice) return null;
  const reason = eveShelfReasonText(choice);
  return <div className={detail.summarySource}>
    <p>{t('つなげたLLM')} <strong>{choice.modelRef.split('/').at(-1)}</strong></p>
    <p>{t(reason.source, reason.values)}</p>
    <p><small>{t('例題 {examSet}・棚 {month}', { examSet: choice.examSet, month: choice.month })}</small></p>
  </div>;
}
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
  const agent = view?.agents[0];
  if (id !== null && !error) {
    if (!view || agent?.id !== id) return <NoahDetailPending href={'/noah/engineering?personal=' + encodeURIComponent(id)} />;
    return <NoahGuidedDetail
      id={agent.id} name={agent.name} summary={agent.summary} privateAgent
      delivery={{ destination: 'work', example: agent.outcome }}
      facts={[t('本人用')]}
      action={<a className={detail.primary} href="#noah-personal-use">{t(agent.trial === 'untested' ? '試しに使う' : '使う')}</a>}
      intro={<section className={styles.postBuild} aria-label={t('Agentの作成後にできること')}>
        {agent.trial === 'untested' && <p data-eve-trial="untested"><strong>{t('まだ使えません（試験に通っていません）')}</strong></p>}
        <p>{t('作成済み')} · {t('実行モデル')} {agent.model?.split('/').at(-1)}</p>
        <p>{t('次は「使う」で接続して実例を試し、合格条件と比べましょう。接続後に継続実行も設定できます。')}</p>
        <Link className={detail.primary} href={'/noah/engineering?improve='+encodeURIComponent(agent.id)}>{t('Eveで改良版を作る')}</Link>
        {noahSnsAgentUsable({ source: 'personal', trial: agent.trial, hands: agent.hands }) && <Link className={detail.back} href={noahSnsAgentHref('personal', agent.id)} data-noah-sns-use>{t('SNS で使う')}</Link>}
        <NoahEngineeringActions personal />
        <p>{t('ストア掲載には、別途配布用のAgentを登録して審査に提出します。')}</p>
      </section>}
      usageCases={[{ title: agent.name, input: agent.input, output: agent.outcome }]}
      steps={[agent.input, t('依頼内容を確認する'), agent.outcome]}
      detailsLabel={t('このAgentに任せること')}
      documentation={<div id="noah-personal-use" className={detail.usage} tabIndex={-1}>
        <NoahCloudAgent key={agent.id} projectId={NOAH_EVE_HERMES_PROJECT} profile="hermes" providerFamilyId={null}
          personal={{ id: agent.id, input: agent.input, ownerScope: view.ownerScope }} />
        <Link className={detail.back} href="/noah/engineering?personal=list">{t('自分用Agentの一覧')}</Link>
      </div>}
    >
      <dl className={detail.personalCriteria}><dt>{t('確認すること')}</dt><dd>{agent.acceptance}</dd></dl>
      {agent.build && <details className={detail.summarySource}>
        <summary>{t('ビルドに使ったモデル')} <strong>{agent.build.model.split('/').at(-1)}</strong></summary>
        {agent.build.source === 'mcp' && <p>{t('MCPの返答から確認して保存した手順')}</p>}
        {agent.build.source === 'device' && <p>端末から保存したビルド結果</p>}
        <pre className={detail.buildInstructions}>{agent.build.instructions}</pre>
      </details>}
      <NoahShelfChoice value={agent.shelf} />
    </NoahGuidedDetail>;
  }
  return <div className={styles.page}>
    <header className={styles.heading}>
      <Link className={styles.back} href={id === null ? '/noah/engineering' : '/noah/engineering?personal=list'}>{t(id === null ? 'Eveに相談する' : '自分用Agentの一覧')}</Link>
      <h1>{t('自分用Agent')}</h1>
    </header>
    {error ? <div className={styles.status} role="alert">{t(error)} <button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>{t('読み直す')}</button></div>
      : !view ? <output>{t('読み込み中…')}</output>
        : view.agents.length ? <ul className={styles.personalList}>{view.agents.map(item => <li key={item.id}>
          <Link href={'/noah/engineering?personal=' + encodeURIComponent(item.id)}>{item.name}</Link>
          <p>{item.summary}</p>
          {item.trial === 'untested' && <p data-eve-trial="untested"><strong>{t('まだ使えません（試験に通っていません）')}</strong></p>}
        </li>)}</ul> : <p>{t('まだ自分用Agentがありません。Eveに困りごとを伝えて作れます。')}</p>}
  </div>;
}
