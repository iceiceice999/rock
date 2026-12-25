'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { noahEsimMonthlyYenText } from '@/lib/noah-esim-price';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import type { NoahRewardMode, NoahRewardScenario, NoahRewardView } from '@/lib/noah-rewards-estimate';
import NoahRewardObservations from './noah-reward-observations';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './sky-commerce.module.css';

const modes: Record<NoahRewardMode, string> = { reward: '還元から払う', card: 'カードで別に払う' };
const inputs = [
  ['recipientCount', '受取人数（人）'], ['profitableOwnerCount', '仕事を受ける人数（人）'],
  ['jobsPerOwner', '1人あたりの月間受注件数'], ['netPerJobYen', '1件の確定利益（円）'],
  ['companySurplusYen', '会社の月間余剰（円）'], ['openingGoodsYen', '本人の繰越現物予算（円）'],
  ['boxCostYen', '送料込みの箱原価（円）'], ['monthlyUsageYen', '月の従量料金（円）'],
  ['agentCount', '対象Agent数（不明なら空欄）'], ['cashGoalYen', '本人が月に残したい現金（円）'],
] as const satisfies ReadonlyArray<readonly [keyof NoahRewardScenario, string]>;
type Field = typeof inputs[number][0];
const toForm = (s: NoahRewardScenario) => Object.fromEntries(inputs.map(([k]) => [k, String(s[k] ?? '')])) as Record<Field, string>;

export default function NoahRewardPreview() {
  const { t, locale } = useNoahLocale();
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' });
  const yen = (value: number | null) => value === null ? t('未算定') : currency.format(value);
  const [view, setView] = useState<NoahRewardView | null>(null);
  const [form, setForm] = useState<Record<Field, string> | null>(null);
  const [reload, setReload] = useState(0), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const action = useRef<AbortController | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    void fetch('/api/noah/rewards/estimate', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(15000)]) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const next = await response.json() as NoahRewardView;
        if (next.kind !== 'simulation' || !next.estimate?.modes || !next.scenario) throw new Error();
        if (!ctl.signal.aborted) { setView(next); setForm(toForm(next.scenario)); }
      }).catch(() => { if (!ctl.signal.aborted) setError('現在、試算を読み込めません。'); });
    return () => { ctl.abort(); action.current?.abort(); };
  }, [reload]);

  async function update(mode?: NoahRewardMode | null) {
    if (!view || !form || action.current) return;
    const preference = mode !== undefined;
    if (preference && (!view.preferenceAvailable || !view.ownerScope)) return;
    const ctl = new AbortController();
    action.current = ctl; setBusy(true); setError(''); setNotice('');
    try {
      const scenario = { ...view.scenario };
      if (!preference) {
        for (const [key] of inputs) {
          if (form[key].trim() === '' && key === 'agentCount') { scenario.agentCount = null; continue; }
          if (form[key].trim() === '' || !Number.isSafeInteger(Number(form[key]))) throw new Error('各試算条件を整数で入力してください。');
          scenario[key] = Number(form[key]);
        }
      }
      const response = await fetch('/api/noah/rewards/estimate', {
        method:'POST', credentials:'same-origin', cache:'no-store', signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(15000)]),
        headers: { 'Content-Type': 'application/json', ...(view.ownerScope && {[OWNER_SCOPE_HEADER]: view.ownerScope}) },
        body: JSON.stringify(preference ? {action:'preference', mode, expectedRevision:view.preferenceRevision} : {action:'estimate', scenario}),
      });
      const next = await response.json() as NoahRewardView & {error?: string};
      if (ctl.signal.aborted) return;
      if (response.status === 409 || response.status === 401 || (response.ok && next.ownerScope !== view.ownerScope)) {
        setView(null); setError('利用者または保存した選択が変わりました。読み直してください。'); return;
      }
      if (!response.ok || next.kind !== 'simulation' || !next.estimate?.modes) throw new Error(next.error || '試算を更新できませんでした。');
      if (preference) {
        setView({ ...view, selectedMode: next.selectedMode, preferenceRevision:next.preferenceRevision, preferenceAvailable:next.preferenceAvailable });
        setNotice(mode === null ? '試算用の選択を解除しました。' : 'この支払方法を試算用に保存しました。');
      } else { setView(next); setForm(toForm(next.scenario)); setNotice('試算を更新しました。'); }
    } catch (e) { if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : '通信できませんでした。'); }
    finally { action.current = null; if (!ctl.signal.aborted) setBusy(false); }
  }
  return <section data-eye-lock="price" className={styles.esimCatalog} aria-labelledby="rewards-preview">
    <div className={styles.esimCatalogTitle}><h2 id="rewards-preview">{t('eSIM月{yen}円と定期便の試算', { yen: noahEsimMonthlyYenText(locale) })}</h2>
      <p>{t('初回の無料体験を終えた後の2つの案です。試算や選択の保存で請求は発生しません。')}</p></div>
    {view && form ? <>
      <p className={styles.subtle}>{t('受取人{recipients}人、受注する人{owners}人。1人あたりの還元は月{allocation}、生活必需品1箱は送料・梱包込み{boxCost}と仮定します。', { recipients: view.scenario.recipientCount, owners: view.scenario.profitableOwnerCount, allocation: yen(view.estimate.grossAllocationYen), boxCost: yen(view.scenario.boxCostYen) })}</p>
      <div className={styles.esimPlanList}>{(Object.keys(modes) as NoahRewardMode[]).map(mode => {
        const preview = view.estimate.modes[mode];
        return <article key={mode} className={styles.esimPlanCard}><h3>{t(modes[mode])}</h3>
          {preview.status === 'insufficient' ? <p>{t('還元額が料金に届かず、支払方法は未決です。')}</p> : <dl>
            <div><dt>{t('本人の月間現金支出')}</dt><dd>{yen(preview.cashOutlayYen)}</dd></div>
            <div><dt>{t('受注した人に残る現金')}</dt><dd>{yen(preview.ownerCashYen)}</dd></div>
            <div><dt>{t('毎月の箱用予算')}</dt><dd>{yen(preview.monthlyGoodsYen)}</dd></div>
            <div><dt>{t('最初の1箱分が貯まる時期')}</dt><dd>{preview.monthsToBox === null ? t('現条件では届かない') : preview.monthsToBox === 0 ? t('繰越で手配可能') : t('{months}か月目', { months: preview.monthsToBox })}</dd></div>
            <div><dt>{t('1箱の割当後の残高')}</dt><dd>{yen(preview.afterBoxYen)}</dd></div>
          </dl>}
          <details className={styles.rewardConditions}><summary>{t('目標に必要な受注件数')}</summary>
            <p>{t('月に{goal}の現金を残す目標　{jobs}', { goal: yen(view.scenario.cashGoalYen), jobs: preview.targetCashJobs === null ? t('未算定') : t('1人{jobs}件（残る現金{cash}）', { jobs: preview.targetCashJobs, cash: yen(preview.cashAtTargetYen) }) })}</p>
            <p>{t('全員に毎月1箱を手配する目標　{jobs}', { jobs: preview.monthlyBoxJobsPerOwner === null ? t('未算定') : t('受注する1人につき月{jobs}件（利益{profit}）', { jobs: preview.monthlyBoxJobsPerOwner, profit: yen(preview.monthlyBoxProfitPerOwnerYen) }) })}</p>
          </details>
          {!!view.ownerScope && view.preferenceAvailable && <button className={styles.secondary} type="button" disabled={busy || view.selectedMode === mode}
            onClick={() => void update(mode)}>{view.selectedMode === mode ? t('試算用に保存済み') : t('{mode}案を試算用に保存', { mode: t(modes[mode]) })}</button>}
        </article>;
      })}</div>
      {view.selectedMode && view.preferenceAvailable && <button className={styles.secondary} type="button" disabled={busy} onClick={() => void update(null)}>{t('試算用の選択を解除')}</button>}
      <p className={styles.esimDeviceNote}>{t('箱は各月の確定残高を積み立てて手配します。到着日は在庫と発送日で決まります。')}</p>
      <details className={styles.rewardConditions}><summary>{t('受注件数や原価を変えて比較する')}</summary>
        <form onSubmit={e => { e.preventDefault(); void update(); }}><fieldset disabled={busy}>
          {inputs.map(([key, label]) => <label key={key}>{t(label)}<input type="number" step="1" required={key !== 'agentCount'} value={form[key]} onChange={e => setForm({...form, [key]:e.target.value})} /></label>)}
          </fieldset><button className={styles.secondary} disabled={busy} type="submit">{t('この条件で再計算')}</button></form>
      </details>
      <details className={styles.rewardConditions}><summary>{t('共同還元の内訳と収入の平均')}</summary>
        <p>{t('会社から{company}、個人から{individual}。最低給付用に{deposit}を積み立て、{draw}を取り崩した後、{distributable}が当月の配分額です。', { company: yen(view.estimate.companyShareYen), individual: yen(view.estimate.contributionReceivedYen), deposit: yen(view.estimate.reserveDepositYen), draw: yen(view.estimate.reserveDrawYen), distributable: yen(view.estimate.distributableYen) })}</p>
        <p>{t('共同還元前の利益は、受取人全員で平均{mean}、中央値{median}。黒字の割合は{share}％です。Agent一体の平均は{agent}です。', { mean: yen(view.estimate.ownerMeanYen), median: yen(view.estimate.ownerMedianYen), share: Math.round(view.estimate.profitableShare * 100), agent: view.estimate.agentMeanYen === null ? t('対象数が未入力のため未算定') : yen(view.estimate.agentMeanYen) })}</p>
      </details>
      {view.ownerScope ? <NoahRewardObservations owner={view.ownerScope} key={view.ownerScope} /> :
        <p id="reward-observations"><Link className={styles.back} href={noahEsimAccessHref('/noah/esim#reward-observations')}><NoahText text={"eSIMの利用案内"} /></Link></p>}
    </> : !error && <output>{t('試算を読み込んでいます。')}</output>}
    {notice && <output>{t(notice)}</output>}{error && <p role="alert" className={styles.error}>{t(error)} {!view && <button className={styles.secondary} type="button" onClick={() => { setError(''); setNotice(''); setReload(n => n + 1); }}><NoahText text={"読み直す"} /></button>}</p>}
  </section>;
}
