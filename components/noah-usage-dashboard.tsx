'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import WorkspaceShell from './workspace-shell';
import { noahManagementHref } from '@/lib/noah-management-routes';
import type { NoahCompanyCredit } from '@/lib/noah-company-credits';
import type { NoahCloudUsageReport, NoahUsageReport, NoahUsageScope, NoahUsageSource } from '@/lib/noah-usage';
import styles from './noah-agent-catalog.module.css';
const scopes: [NoahUsageScope,string][] = [['personal','自分の利用'],['publisher','提供したAgent'],['operator','Noah全体']];
const sourceLabels: Record<NoahUsageSource,string> = { platform_agent: 'Noah経由の外部Agent', local_agent: 'このMacで実行したAgent', model: 'LLMの利用', reported: 'Agentからの利用報告' };
function amount(minor: number, currency: string, locale: string) {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
  return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}
function CloudUsage({ cloud }: { cloud: NoahCloudUsageReport }) {
  const { t, locale } = useNoahLocale();
  const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
  const { current, currentMonth, remainingUsd, trigger } = cloud;
  return <section aria-labelledby="noah-cloud-usage">
    <div className={styles.sectionTitle}><h2 id="noah-cloud-usage">{t('クラウドの従量')}</h2><span>{t('UTC の暦月・定価換算')}</span></div>
    <div className={styles.metrics}>
      <div><small>{t('今月の従量（{month}）', { month: currentMonth })}</small><strong>{current ? usd.format(current.totalUsd) : t('未計測')}</strong></div>
      <div><small>{t('引き金（{amount}）まで', { amount: usd.format(trigger.thresholdUsd) })}</small><strong>{remainingUsd === null ? t('未確定') : usd.format(remainingUsd)}</strong></div>
    </div>
    {current && current.unpriced > 0 && <p className={styles.muted}>{t('単価未確定 {count} 件。表示額は下限です。', { count: current.unpriced })}</p>}
    <p>{trigger.triggered
      ? t('終了済みの月が {count} か月連続で引き金を超えました。', { count: trigger.streak })
      : t('終了済みの月で {required} か月連続の超過が判定条件です。現在は {streak} か月連続です。', { required: trigger.consecutive, streak: trigger.streak })}</p>
    {!!cloud.months.length && <div className={styles.tableWrap}><table>
      <caption>{t('月別の実費')}</caption>
      <thead><tr><th scope="col">{t('月')}</th><th scope="col">Containers</th><th scope="col">Workers AI</th><th scope="col">{t('合計')}</th><th scope="col">{t('単価未確定')}</th></tr></thead>
      <tbody>{cloud.months.slice().reverse().map(month => <tr key={month.month}>
        <th scope="row">{month.month}</th><td>{usd.format(month.containersUsd)}</td><td>{usd.format(month.modelsUsd)}</td>
        <td>{usd.format(month.totalUsd)}{month.unpriced ? t('（下限）') : ''}</td><td>{month.unpriced}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
function CompanyCredits({ credits }: { credits: NoahCompanyCredit[] }) {
  const { t, locale } = useNoahLocale();
  const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
  const notices = credits.flatMap(c => [
    ...(c.low ? [t('{company} の支援枠の残りが少なくなっています（{amount}）。', { company: c.name, amount: usd.format(c.remainingUsd) })] : []),
    ...(c.expiry === 'soon' ? [t('{company} の支援枠の期限まで、あと {days} 日です。', { company: c.name, days: c.daysLeft })] : []),
    ...(c.expiry === 'expired' ? [t('{company} の支援枠は期限が切れています。', { company: c.name })] : []),
    ...(c.stopsAtEnd === true ? [] : [c.stopsAtEnd === false
      ? t('{company} は、枠が切れると有料の請求に替わります。', { company: c.name })
      : t('{company} は、枠が切れた時に止まるかを確かめていません。', { company: c.name })]),
  ]);
  return <section aria-labelledby="noah-company-credits">
    <div className={styles.sectionTitle}><h2 id="noah-company-credits">{t('会社の支援枠')}</h2><span>{t('各社の請求の画面で確かめた数')}</span></div>
    {!!notices.length && <div role="alert" className={styles.notice}>{notices.map(line => <p key={line}>{line}</p>)}</div>}
    <div className={styles.tableWrap}><table>
      <thead><tr><th scope="col">{t('会社')}</th><th scope="col">{t('残り')}</th><th scope="col">{t('使った額')}</th><th scope="col">{t('枠の期限')}</th><th scope="col">{t('確かめた日')}</th></tr></thead>
      <tbody>{credits.map(c => <tr key={c.company}><th scope="row">{c.name}</th><td>{usd.format(c.remainingUsd)}</td><td>{usd.format(c.usedUsd)} / {usd.format(c.grantedUsd)}</td><td>{c.expiresOn}</td><td>{c.checkedOn}</td></tr>)}</tbody>
    </table></div>
  </section>;
}
export default function NoahUsageDashboard({ initialScope, agent, children, management = false }: { management?: boolean; initialScope: 'personal' | 'publisher'; agent: string; children?: ReactNode }) {
  const { t, locale } = useNoahLocale();
  const duration = (ms: number | null) => ms === null ? t('未計測')
    : t('{seconds}秒', { seconds: (ms / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }) });
  const [scope, setScope] = useState<NoahUsageScope>(initialScope);
  const [days, setDays] = useState(30), [source, setSource] = useState<NoahUsageSource>('platform_agent');
  const [report, setReport] = useState<NoahUsageReport | null>(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  // 「Noah全体」は運営だけ。サーバーが operatorAllowed を返した人にだけ見せる（押して 403 になるボタンを出さない）。
  const [operatorAllowed, setOperatorAllowed] = useState(false);
  useEffect(() => {
    const controller = new AbortController(), query = new URLSearchParams({ scope, days: String(days), ...(agent ? { agent } : {}) });
    fetch(`/api/noah/usage?${query}`, { cache: 'no-store', signal: controller.signal }).then(async r => {
      const data = await r.json() as NoahUsageReport & { error?: string };
      if (!r.ok) throw new Error(data.error || '利用状況を読み込めません。');
      if (!controller.signal.aborted) { setReport(data); setOperatorAllowed(data.operatorAllowed === true); }
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [scope, days, agent, attempt]);
  function reset() { setReport(null); setError(''); }
  const selected = report?.sources.find(s => s.source === source);
  return <WorkspaceShell title="Noah" tone="sky"><div className={styles.page}>
    {!management && <nav className={styles.nav}><Link href="/noah/explore">{t('Agent一覧')}</Link><Link href="/noah/saved?tab=agents">{t('自分のAgent')}</Link><Link href="/noah/engineering?step=create#engineering-work">{t('Agentを追加')}</Link></nav>}
    <header className={styles.hero}><div><h1>{t('誰が、何を、どのくらい使ったか。')}</h1><p>{t('利用回数、結果、計測時間、確認できた費用を見渡す。')}</p></div>
      <label>{t('期間')} <select value={days} onChange={e => { reset(); setDays(Number(e.target.value)); }}><option value={7}>{t('過去{days}日', { days: 7 })}</option><option value={30}>{t('過去{days}日', { days: 30 })}</option><option value={90}>{t('過去{days}日', { days: 90 })}</option></select></label></header>
    <div className={styles.actions} aria-label={t('閲覧範囲')}>{scopes.filter(([value]) => value !== 'operator' || operatorAllowed || scope === 'operator').map(([value,label]) => <button key={value} aria-pressed={scope === value} className={scope === value ? styles.primary : undefined} onClick={() => { if (value !== scope) { reset(); setScope(value); } }}>{t(label)}</button>)}</div>
    {agent && <p className={styles.notice}>{t('特定のAgentを表示中。')} <Link href={management ? noahManagementHref('cloud', 'usage') : '/noah/usage'}>{t('すべて表示する')}</Link></p>}
    {scope === 'publisher' && <p className={styles.muted}>{t('提供したAgentだけを表示します。Noahの利用者は匿名化ID、外部Agentの利用元は提供者からの申告として表示します。')}</p>}
    {scope === 'operator' && <p className={styles.muted}>{t('全体表示はサーバーで許可された運営アカウント限定です。')}</p>}
    {scope === 'personal' && <div className={styles.notice}>
      <p>{t('ここには選んだ期間の実行記録と、確認できた費用を表示します。')}</p>
      <nav className={styles.nav} aria-label={t('利用記録')}>
        <Link href="#cloud-results">{t('このページのクラウド明細')}</Link>
        <Link href={management ? noahManagementHref('cloud', 'purchases') : '/noah/purchases'}>{t('回線の購入代金')}</Link>
        <Link href={(management ? noahManagementHref('cloud', 'esim') : '/noah/esim') + '#reward-observations'}>{t('自分のAgentの月間実績')}</Link>
      </nav>
    </div>}
    {error && <div role="alert" className={styles.error}>{t(error)}<button onClick={() => { reset(); setAttempt(n => n + 1); }}>{t('再確認')}</button></div>}
    {!report && !error && <div className={styles.loading} aria-busy="true">
      <output>{t('記録を読み込んでいます…')}</output>
      <div className={styles.loadingMetrics} aria-hidden="true">
        {[0, 1, 2, 3].map(index => <span key={index} />)}
      </div>
      <div className={styles.loadingTable} aria-hidden="true" />
    </div>}
    {report && <>
      {scope === 'operator' && report.cloud && <CloudUsage cloud={report.cloud} />}
      {scope === 'operator' && report.cloudError && <p role="alert">{t(report.cloudError)}</p>}
      {scope === 'operator' && !!report.companyCredits?.length && <CompanyCredits credits={report.companyCredits} />}
      {scope === 'operator' && report.companyCreditsError && <p role="alert">{t(report.companyCreditsError)}</p>}
      <div className={styles.sectionTitle}><h2>{t('記録の種類')}</h2><span>{t('種類をまたいで実行回数を合算しません')}</span></div>
      <div className={styles.actions}>{report.sources.map(s => <button key={s.source} aria-pressed={source === s.source} onClick={() => setSource(s.source)}>{t(sourceLabels[s.source])} · {s.metrics.runs}</button>)}</div>
      {selected && <>
        <div className={styles.metrics}><div><small>{t('記録数')}</small><strong>{selected.metrics.runs.toLocaleString(locale)}</strong></div><div><small>{t('成功 / 失敗')}</small><strong>{selected.metrics.succeeded} / {selected.metrics.failed}</strong></div><div><small>{t('進行中・その他')}</small><strong>{selected.metrics.other}</strong></div><div><small>{t('計測された実行時間')}</small><strong>{duration(selected.metrics.durationMs)}</strong></div></div>
        <div className={styles.notice}><h2>{t('確認できた費用')}</h2><p>{selected.costs.length ? selected.costs.map(c => `${amount(c.amountMinor, c.currency, locale)} (${c.currency})`).join(' / ') : t('確定費用の記録はありません。')}</p><p className={styles.muted}>{t('費用未計測・未確定：{count}件。異なる通貨は別集計です。購入代金や月額契約の総額は含みません。', { count: selected.metrics.runs - selected.metrics.knownCostRuns })}</p></div>
        <p className={styles.muted}>{source === 'reported' ? t('Agent側から届いた利用報告です。利用元は匿名の導入IDで、Noahアカウントとの同一性や業務成果は未確認です。') : source === 'local_agent' ? t('既存の仕事に保存されたAgent実行です。結果の返却を示し、業務成果の合格ではありません。電力・設備・契約の費用は未計測です。') : source === 'model' ? t('Agentとの対応が記録されていない利用は、モデル名で表示します。') : t('Noahが依頼を記録した外部Agentです。remote完了と業務成果の合格は別です。実行時間が取得できないものは未計測です。')}</p>
        {!selected.metrics.runs && <div className={styles.empty}><h3>{t('この範囲の利用記録はまだありません。')}</h3><p>{t('接続や画面を開いただけでは、利用回数は増えません。外部Agentは利用報告の接続が必要です。')}</p><Link href="/noah/explore">{t('Agentを確認する')} →</Link></div>}
        <section><div className={styles.sectionTitle}><h2>{t('Agent別')}</h2><span>{t('利用回数の上位50件')}</span></div><div className={styles.tableWrap}><table><thead><tr><th>{t('Agent / モデル')}</th><th>{t('回数')}</th><th>{t('成功')}</th><th>{t('失敗')}</th><th>{t('計測時間')}</th><th>{t('最終記録')}</th></tr></thead><tbody>{selected.agents.map(a => <tr key={a.agentRef}><td>{a.name}<small>{a.agentRef}</small></td><td>{a.runs}</td><td>{a.succeeded}</td><td>{a.failed}</td><td>{duration(a.durationMs)}</td><td>{new Date(a.lastUsedAt).toLocaleString(locale)}</td></tr>)}</tbody></table></div></section>
        <section><div className={styles.sectionTitle}><h2>{t('利用者・利用元別')}</h2><span>{t('Agentと利用元の組合せ・上位50件')}</span></div><div className={styles.tableWrap}><table><thead><tr><th>{t('利用者 / 利用元')}</th><th>Agent</th><th>{t('回数')}</th><th>{t('計測時間')}</th><th>{t('最終記録')}</th></tr></thead><tbody>{selected.users.map(u => <tr key={`${u.agentRef}:${u.actorId}`}><td>{u.actorId}<small>{u.actorKind === 'account' ? t('Noahアカウント') : t('提供者申告の匿名利用元')}</small></td><td>{u.name}</td><td>{u.runs}</td><td>{duration(u.durationMs)}</td><td>{new Date(u.lastUsedAt).toLocaleString(locale)}</td></tr>)}</tbody></table></div></section>
        <section><div className={styles.sectionTitle}><h2>{t('実行履歴')}</h2><span>{t('直近50件')}</span></div><div className={styles.tableWrap}><table><thead><tr><th>{t('記録時刻')}</th><th>Agent</th><th>{t('利用元')}</th><th>{t('結果')}</th><th>{t('費用')}</th></tr></thead><tbody>{selected.recent.map(r => <tr key={r.id}><td>{new Date(r.occurredAt).toLocaleString(locale)}</td><td>{r.name}</td><td>{r.actorId}</td><td>{r.outcome === 'succeeded' ? t('成功の記録') : ['failed','rejected'].includes(r.outcome) ? t('失敗') : t('進行中・その他')}</td><td>{r.costMinor === null || !r.currency ? t('未計測・未確定') : amount(r.costMinor, r.currency, locale)}</td></tr>)}</tbody></table></div></section>
      </>}
    </>}
    {children}
  </div></WorkspaceShell>;
}
