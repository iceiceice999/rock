'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NOAH_EVE_HERMES_PROJECT, type NoahPersonalModel } from '@/lib/noah-cloud-contract';
import type { McpBuild } from '@/lib/eve-model-source';
import type { EveDeviceBuild } from '@/lib/eve-personal-build';
import { SHELF_PLACEMENT_BADGE, eveShelfReasonText, readEveShelfChoice, type EveShelfChoiceRecord } from '@/lib/eve-shelf-select';
import { noahSnsAgentHref, noahSnsAgentUsable } from '@/lib/noah-sns-agent';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import NoahCloudAgent from './noah-cloud-agent';
import NoahDetailPending from './noah-detail-pending';
import NoahGuidedDetail from './noah-guided-detail';
import NoahEngineeringActions from './noah-engineering-actions';
import EveTrialRetry from './eve-trial-retry';
import styles from './noah-engineering.module.css';
import detail from './noah-project-detail.module.css';

type Agent = { id: string; name: string; summary: string; input: string; outcome: string; acceptance: string; build?: { model: NoahPersonalModel; instructions: string; source?: undefined } | EveDeviceBuild | McpBuild; model?: NoahPersonalModel; shelf?: EveShelfChoiceRecord; trial?: 'untested' | 'passed'; typeExamplePassed?: true; typeTrialOpen?: true; hands?: string[] };
type View = { ownerScope: string; agents: Agent[]; records?: boolean };
/** Eve が棚から「つなげる LLM」を選んだ理由（task 249）。記録が読める時だけ出す。掲載枠の文と札の元は lib/eve-shelf-select.ts の 1 か所だけ。 */
function NoahShelfChoice({ value }: { value: unknown }) {
  const { t } = useNoahLocale();
  const choice = readEveShelfChoice(value);
  if (!choice) return null;
  const reason = eveShelfReasonText(choice);
  return <div className={detail.summarySource}>
    <p>{t('つなげたLLM')} <strong>{choice.modelRef.split('/').at(-1)}</strong>{choice.sponsored && <> <small data-shelf-sponsored="">{t(SHELF_PLACEMENT_BADGE)}</small></>}</p>
    <p>{t(reason.source, reason.values)}</p>
    <p><small>{t('例題 {examSet}・棚 {month}', { examSet: choice.examSet, month: choice.month })}</small></p>
  </div>;
}
/** 自分の Agent の名義と成績を、1 つの JSON で受け取る（W-company-role-5）。口が開いている時だけ、詳細に出す。 */
function NoahAgentRecords({ id, ownerScope }: { id: string; ownerScope: string }) {
  const { t } = useNoahLocale();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function receive() {
    if (pending) return;
    const failed = '記録を受け取れませんでした。少し待ってから、もう一度押してください。';
    setPending(true); setError('');
    try {
      const response = await fetch('/api/noah/personal-agents?' + new URLSearchParams({ id, records: '1' }),
        { cache: 'no-store', headers: { [OWNER_SCOPE_HEADER]: ownerScope }, signal: AbortSignal.timeout(25000) });
      const data = await response.json() as { error?: string; ownerScope?: string; records?: unknown };
      if (!response.ok || !data.records || data.ownerScope !== ownerScope) {
        setError([403, 404, 409, 429].includes(response.status) && data.error ? data.error : failed);
        return;
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data.records, null, 2)], { type: 'application/json' })), link = document.createElement('a');
      link.href = url; link.download = `agent-records-${id}.json`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError(failed); } finally { setPending(false); }
  }
  return <div className={detail.summarySource}>
    <button type="button" disabled={pending} onClick={() => void receive()}>{t(pending ? '受け取っています…' : 'この Agent の名義と成績を受け取る（JSON）')}</button>
    {error && <p role="alert">{t(error)}</p>}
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
      const data = await response.json() as { error?: string; ownerScope?: string; agents?: Agent[]; agent?: Agent; records?: boolean };
      if (!response.ok) throw Error(data.error || '自分用Agentを開けませんでした。');
      const ownerScope = readOwnerScope(data.ownerScope);
      if (!ownerScope || (id === null ? !Array.isArray(data.agents) : data.agent?.id !== id)) throw Error('保存先を確認できませんでした。');
      if (!controller.signal.aborted) setView({ ownerScope, agents: id === null ? data.agents! : [data.agent!], records: data.records === true });
    })().catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '自分用Agentを開けませんでした。');
    });
    return () => controller.abort();
  }, [id, attempt]);
  const agent = view?.agents[0];
  if (id !== null && !error) {
    if (!view || agent?.id !== id) return <NoahDetailPending href={'/noah/engineering?personal=' + encodeURIComponent(id)} />;
    const needsTypeTrial = agent.typeExamplePassed && agent.trial !== 'passed';
    return <NoahGuidedDetail
      id={agent.id} name={agent.name} summary={agent.summary} privateAgent
      delivery={{ destination: 'work', example: agent.outcome }}
      facts={[t('本人用')]}
      action={<a className={detail.primary} href={needsTypeTrial ? "#noah-personal-trial" : "#noah-personal-use"}>{t(agent.trial === 'untested' ? '試しに使う' : '使う')}</a>}
      intro={<section id="noah-personal-trial" className={styles.postBuild} aria-label={t('Agentの作成後にできること')}>
        {agent.trial === 'untested' && <p data-eve-trial="untested"><strong>{t('まだ使えません（試験に通っていません）')}</strong></p>}
        {agent.trial === 'untested' && <EveTrialRetry agent={agent} ownerScope={view.ownerScope} className={detail.primary} onPassed={() => setAttempt(n => n + 1)} />}
        <p>{t('作成済み')} · {t('実行モデル')} {agent.model?.split('/').at(-1)}</p>
        {!needsTypeTrial && <p>{t('次は「使う」で接続して実例を試し、合格条件と比べましょう。接続後に継続実行も設定できます。')}</p>}
        <Link className={detail.primary} href={'/noah/engineering?improve='+encodeURIComponent(agent.id)}>{t('Eveで改良版を作る')}</Link>
        {noahSnsAgentUsable({ source: 'personal', trial: agent.trial, hands: agent.hands }) && <Link className={detail.back} href={noahSnsAgentHref('personal', agent.id)} data-noah-sns-use>{t('SNS で使う')}</Link>}
        <NoahEngineeringActions personal />
        <p>{t('ストア掲載には、別途配布用のAgentを登録して審査に提出します。')}</p>
      </section>}
      usageCases={[{ title: agent.name, input: agent.input, output: agent.outcome }]}
      steps={[agent.input, t('依頼内容を確認する'), agent.outcome]}
      detailsLabel={t('このAgentに任せること')}
      documentation={<div id="noah-personal-use" className={detail.usage} tabIndex={-1}>
        {!needsTypeTrial && <NoahCloudAgent key={agent.id} projectId={NOAH_EVE_HERMES_PROJECT} profile="hermes" providerFamilyId={null}
          personal={{ id: agent.id, name: agent.name, input: agent.input, ownerScope: view.ownerScope }} />}
        <Link className={detail.back} href="/noah/engineering?personal=list">{t('自分用Agentの一覧')}</Link>
      </div>}
    >
      <dl className={detail.personalCriteria}><dt>{t('確認すること')}</dt><dd>{agent.acceptance}</dd></dl>
      {agent.build && <details className={detail.summarySource}>
        <summary>{agent.typeExamplePassed ? t('確認済みの型の手順') : <>{t('ビルドに使ったモデル')} <strong>{agent.build.model.split('/').at(-1)}</strong></>}</summary>
        {agent.build.source === 'mcp' && <p>{t('MCPの返答から確認して保存した手順')}</p>}
        {agent.build.source === 'device' && <p>端末から保存したビルド結果</p>}
        <pre className={detail.buildInstructions}>{agent.build.instructions}</pre>
      </details>}
      <NoahShelfChoice value={agent.shelf} />
      {view.records && <NoahAgentRecords id={agent.id} ownerScope={view.ownerScope} />}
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
