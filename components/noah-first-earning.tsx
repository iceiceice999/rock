'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

import { noahManagementHref } from '@/lib/noah-management-routes';

import Link from 'next/link';
import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import type { noahFirstEarningStore } from '@/lib/noah-first-earning';
import { NOAH_EARNING_VENUES } from '@/lib/noah-earning-venues';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import NoahDepositMatch from './noah-deposit-match';
import NoahOrderTodo from './noah-order-todo';
import styles from './noah-unified.module.css';
import formStyle from './noah-first-earning.module.css';

type Progress = NonNullable<Awaited<ReturnType<ReturnType<typeof noahFirstEarningStore>['status']>>>;
type State = { ownerScope: string; reviewer: boolean; firstEarning: Progress | null };
const endpoint = '/api/noah/first-earning';
const stages: Record<Progress['stage'], string> = {
  preparing: '契約確認待ち', contracted: '制作・納品', delivered: '検収・売上確定待ち',
  payout_pending: '銀行振込待ち', bank_reported: '着金の照合中', bank_confirmed: '着金確認済み', cancelled: '案件を停止中',
};

function timeLabel(ms: number, locale: string) {
  const total = Math.floor(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const format = (value: number, unit: 'minute' | 'second') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
  if (minutes === 0) return format(seconds, 'second');
  if (seconds === 0) return format(minutes, 'minute');
  const values = [format(minutes, 'minute'), format(seconds, 'second')];
  return values.join(locale === 'ja' ? '' : ' ');
}

export default function NoahFirstEarning({ embedded = false }: { embedded?: boolean } = {}) {
  const { locale, t } = useNoahLocale();
  const yen = new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' });
  const Container = embedded ? 'section' : 'main';
  const Heading = embedded ? 'h2' : 'h1';
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [target, setTarget] = useState('');
  const [reviewing, setReviewing] = useState('');

  const read = useCallback(async (scope = '', signal?: AbortSignal) => {
    try {
      const path = scope ? `${endpoint}?${new URLSearchParams({ scope })}` : endpoint;
      const response = await fetch(path, { cache: 'no-store', signal });
      const body = await response.json() as State & { error?: string };
      if (!response.ok) {
        setSignedOut(response.status === 401);
        if (response.status === 401) setState(null);
        throw Error(body.error);
      }
      setState(body);
      setReviewing(scope);
      setSignedOut(false);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : '進捗を読み込めませんでした。');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void read('', controller.signal), 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [read]);

  function refresh(scope = '') {
    setLoading(true);
    setError('');
    void read(scope);
  }

  const progress = state?.firstEarning;
  async function update(action: string, values: Record<string, unknown> = {}) {
    if (!state || loading) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: state.ownerScope },
        body: JSON.stringify({ action, revision: progress?.revision, ...(reviewing ? { scope: reviewing } : {}), ...values }),
      });
      const body = await response.json() as State & { error?: string };
      if (!response.ok) throw Error(body.error);
      setState(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : '進捗を保存できませんでした。');
    } finally {
      setLoading(false);
    }
  }

  function report(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void update('reportBank', { amountYen: Number(values.get('amount')), bankDate: values.get('date') });
  }
  function submitProof(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void update(progress?.stage === 'preparing' ? 'contract' : 'verifyBank', {
      reference: values.get('reference'), checked: values.get('checked') === 'on',
    });
  }

  /** ココナラ以外の売り場の、照合済みの着金 1 件（lib/noah-first-earning.ts の recordReceipt）。 */
  function submitReceipt(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void update('receipt', {
      venue: values.get('venue'), kind: values.get('kind'), reference: values.get('reference'),
      amountYen: Number(values.get('amount')), bankDate: values.get('date'), checked: values.get('checked') === 'on',
    });
  }

  return <Container className={styles.page}>
    {!embedded && <Link className={styles.back} href="/noah">{t('ホームへ戻る')}</Link>}
    <header className={styles.heading}><Heading>{t('初回の売上')}</Heading></header>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {signedOut && <Link className={styles.primary} href={noahEsimAccessHref(embedded ? noahManagementHref('cloud', 'sales') : '/noah/first-earning')}><NoahText text={"eSIMの利用案内"} /></Link>}
    {loading && <output>{t('進捗を確認中…')}</output>}
    {state && <div className={styles.groups}>
      {state.reviewer && <section className={styles.task}>
        <h2>{t('試行の運営')}</h2>
        <form className={formStyle.form} onSubmit={event => { event.preventDefault(); const scope = readOwnerScope(target.trim()); if (scope) refresh(scope); }}>
          <label>{t('利用者の確認コード')}<input value={target} onChange={event => setTarget(event.target.value)} required autoComplete="off" /></label>
          <div className={styles.actions}>
            <button className={styles.secondary} disabled={loading || !readOwnerScope(target.trim())}>{t('進捗を開く')}</button>
            {reviewing && <button className={styles.secondary} type="button" disabled={loading} onClick={() => refresh()}>{t('自分の進捗に戻る')}</button>}
          </div>
        </form>
      </section>}
      {!progress && <section className={styles.task}>
        {reviewing
          ? <button className={styles.primary} disabled={loading} onClick={() => void update('enroll')}>{t('この利用者を登録する')}</button>
          : <><p>{t('この試行への参加に同意する場合だけ、担当者に確認コードを伝えてください。担当者が登録するまで仕事や取引は始まりません。')}</p><label className={formStyle.form}>{t('利用者の確認コード')}<input value={state.ownerScope} readOnly onFocus={event => event.currentTarget.select()} /></label></>}
      </section>}
      {progress && <section className={styles.task}>
        {!reviewing && progress.offerPaidPlan && progress.amountYen !== null
          ? <div className={formStyle.offer} aria-live="polite">
            <h2>{t('初めての売上 {amount} が口座に入りました', { amount: yen.format(progress.amountYen) })}</h2>
            <p>{t(progress.source?.venue === 'akira' ? 'アキラ決済の払い出しの記録で確かめた、決済の実費を引いた後の実績です。収益予測や分配額ではありません。' : '本人の報告を別の担当者が照合した、今回の手取りの実績です。収益予測や分配額ではありません。')}</p>
            <p>{t('無料の画面に戻ります。日常の利用は、今までどおり無料です。仕事を取り続ける Agent は、eSIM で続けられます。')}</p>
            <p>{t('次の案件に使う有料クラウドプランは、契約受付を準備中です。')}</p>
          </div>
          : <>
            <h2>{t(stages[progress.stage])}</h2>
            <p>{t('使えるAI実行時間')} <strong>{timeLabel(progress.availableMs, locale)}</strong></p>
            {progress.availableMs === 0 && progress.stage !== 'cancelled' && <p>{t('速い計算は使い切りました。順番を待って続けます。')}</p>}
            <p className={styles.meta}>{t('速い計算は1か月に150分までで、月が替わると戻ります。実行中は時間を取り置き、終了後に未使用分を戻します。')}</p>
          </>}
        {progress.stage === 'preparing' && <p>{t('準備の目安は30分です。超えても止まりません。')}</p>}
        {!reviewing && <>
          <div className={styles.actions}>
            <Link className={styles.secondary} href={embedded ? noahManagementHref('cloud', 'saved', { tab: 'files' }) : '/noah/saved?tab=files'}><NoahText text={"成果を開く"} /></Link>
            <a className={styles.secondary} href="https://coconala.com/mypage" target="_blank" rel="noreferrer">{t('ココナラの取引を開く')}</a>
            <button className={styles.secondary} disabled={loading} onClick={() => refresh()}>{t('進捗を再確認')}</button>
          </div>
          {progress.stage === 'contracted' && <div className={styles.actions}>
            <button className={styles.primary} disabled={loading} onClick={() => void update('deliver')}>{t('ココナラで正式に納品した')}</button>
          </div>}
          {progress.stage === 'payout_pending' && <form className={formStyle.form} onSubmit={report}>
            <p>{t('取引と振込予定はココナラで確認できます。口座への着金を確認したら、今回の案件の手取りを記録してください。')}</p>
            <label>{t('受け取った金額（円）')}<input name="amount" type="number" min="1" max="1000000000" required /></label>
            <label>{t('口座に入った日')}<input name="date" type="date" required /></label>
            <div className={styles.actions}><button className={styles.primary} disabled={loading}>{t('口座に入ったことを報告する')}</button></div>
          </form>}
          {progress.stage === 'bank_reported' && <div className={styles.actions}>
            <button className={styles.secondary} disabled={loading} onClick={() => void update('returnBank')}>{t('報告を訂正する')}</button>
          </div>}
        </>}
        {reviewing && <>
          {progress.amountYen !== null && <p>{t('着金報告 {amount}', { amount: yen.format(progress.amountYen) })} · {progress.bankDate}</p>}
          {(progress.stage === 'preparing' || progress.stage === 'bank_reported') && <form className={formStyle.form} onSubmit={submitProof}>
            <label>{t(progress.stage === 'preparing' ? 'ココナラの取引識別番号' : '今回の振込を照合した証拠の管理番号')}
              <input name="reference" autoComplete="off" required minLength={6} maxLength={100} pattern="[A-Za-z0-9_\x2D]+" />
            </label>
            {progress.stage === 'bank_reported' && <label className={formStyle.check}>
              <input name="checked" type="checkbox" required />{t('実際の買い手との取引、検収、今回の手取りと本人の銀行着金を照合しました。')} </label>}
            <div className={styles.actions}><button className={styles.primary} disabled={loading}>
              {t(progress.stage === 'preparing' ? '取引を確認した' : '銀行着金を確認した')}
            </button></div>
          </form>}
          {!['bank_confirmed', 'cancelled'].includes(progress.stage) && <details>
            <summary>{t('ほかの売り場の着金を確かめる')}</summary>
            <form className={formStyle.form} aria-label={t('ほかの売り場の着金を確かめる')} onSubmit={submitReceipt}>
              <label>{t('売り場')}<select name="venue" required defaultValue=""><option value="">{t('選んでください')}</option>{Object.entries(NOAH_EARNING_VENUES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <label>{t('確かめた物')}<select name="kind" defaultValue="payout"><option value="payout">{t('売り場の払い出し')}</option><option value="bank">{t('銀行の着金')}</option></select></label>
              <label>{t('売り場の取引番号（払い出し・着金の番号）')}<input name="reference" autoComplete="off" required minLength={6} maxLength={100} pattern="[A-Za-z0-9_\x2D]+" /></label>
              <label>{t('受け取った金額（円）')}<input name="amount" type="number" min="1" max="1000000000" required /></label>
              <label>{t('口座に入った日')}<input name="date" type="date" required /></label>
              <label className={formStyle.check}><input name="checked" type="checkbox" required />{t('実際の買い手との取引、検収、今回の手取りと本人の銀行着金を照合しました。')} </label>
              <div className={styles.actions}><button className={styles.primary} disabled={loading}>{t('着金を確認した')}</button></div>
            </form>
          </details>}
          <div className={styles.actions}>
            {progress.stage === 'delivered' && <button className={styles.primary} disabled={loading} onClick={() => void update('payoutPending')}>{t('検収・売上確定を確認した')}</button>}
            {['bank_reported', 'bank_confirmed'].includes(progress.stage) && <button className={styles.secondary} disabled={loading} onClick={() => void update('returnBank')}>{t('振込待ちに戻す')}</button>}
            {progress.stage === 'cancelled'
              ? <button className={styles.secondary} disabled={loading} onClick={() => void update('restart')}>{t('別の案件で再開')}</button>
              : progress.stage !== 'bank_confirmed' && <button className={styles.secondary} disabled={loading} onClick={() => void update('cancel')}>{t('この案件を停止する')}</button>}
          </div>
        </>}
      </section>}
    </div>}
    {/* 端末の中だけで読むので、サインインや試行の登録が無くても使える。 */}
    <div className={styles.groups}><NoahOrderTodo /><NoahDepositMatch /></div>
  </Container>;
}
