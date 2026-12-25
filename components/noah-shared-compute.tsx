'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import { encodePublicTopicTerms, readPublicTopicTerms } from '@/lib/noah-shared-workload';
import { EVE_WORKLOAD } from '@/lib/noah-eve-participant';
import { WORK_SHARE_VIEWS, type WorkShareView } from '@/lib/noah-work-share-view';
import { ParticipantReview, ParticipantReviewBook, type ParticipantReviewState } from './noah-participant-review';
import NoahComputePool from './noah-compute-pool';
import NoahWorkShare from './noah-work-share';
import { useNoahLocale } from './noah-locale';
import topicModel from '@/public/noah-shared-compute/model.json';
import common from './noah-unified.module.css';
import styles from './noah-shared-compute.module.css';

const endpoint = '/api/noah/shared-compute';
const sampleTitle = new Map(topicModel.samples.map(sample => [sample.id, sample.title]));
const termGroups = ['会議', '在庫・発注', '研究', '記録・分析'];
const categories: Record<string, string> = { meeting: '会議', inventory: '在庫', research: '研究' };
type JobStatus = 'queued' | 'leased' | 'completed' | 'cancelled' | 'expired';
const states: Record<JobStatus, string> = {
  queued: '参加端末を待っています', leased: '参加端末で計算中', completed: '検収済み', cancelled: '取り消し済み', expired: '期限切れ',
};
type Job = ParticipantReviewState & { id: string; title?: string; sampleId: string; status: JobStatus; receiptId: string | null } & (
  { inputKind:'eve-chain'; result: {text:string; steps:string[]} | null } |
  { inputKind?:'term-counts'|'sample'; result: {label: string; score: number} | null }
);
type Dashboard = {
  quotaAdjustments?: {jobId: string; delta: number; periodStart: number | null; at: number}[];
  ownerScope: string; reviewEnabled?: boolean; consentVersion: string; chainConsentVersion?: string; canHostChain?: boolean; pilot?: { active: boolean }; acceptingDevices: boolean; devices: { id: string; active: boolean; enrolledAt: number; mode: 'test' | 'live' | 'pilot'; chain?: boolean; currentEnvironment: boolean }[]; jobs: Job[];
};
type PlanState = {
  ownerScope: string; configured: boolean; testMode: boolean;
  plan: {amountMinor: number; currency: string; merchant: string; monthlyJobs: number; termsVersion: string} | null;
  contract: {termsVersion: string; amountMinor: number; currency: string; merchant: string; monthlyJobs: number} | null;
  subscription: {status: 'none' | 'pending' | 'active' | 'ending' | 'inactive'; entitled: boolean; attempt: string | null; periodEnd: number | null; canCancel: boolean; renewalStopped: boolean};
};
const planStates = { none: '未契約', pending: '申込み手続き中', active: '利用中', ending: '期間終了時に解約', inactive: '利用停止中' };

const SHARED_COMPUTE_TABS: readonly { key: 'pool' | WorkShareView; label: string; href: string }[] = [
  { key: 'pool', label: 'みんなの計算', href: '/noah/shared-compute#pool-title' },
  { key: 'join', label: '仕事に参加する', href: '/noah/shared-compute?view=join#work-share-content' },
  { key: 'phone', label: 'スマホで参加する', href: '/noah/shared-compute?view=phone#work-share-content' },
  { key: 'ledger', label: '仕事と配給の記録', href: '/noah/shared-compute?view=ledger#work-share-content' },
];

class AccountRequired extends Error {}
type Translate = (source: string, values?: Record<string, string | number>) => string;
async function api<T>(path: string, signal: AbortSignal, action?: {owner: string; body: object}): Promise<T> {
  const response = await fetch(endpoint + path, {
    method: action ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    ...(action ? {headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: action.owner }, body: JSON.stringify(action.body)} : {}),
  });
  if (response.status === 401) throw new AccountRequired();
  const data = await response.json();
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : null;
    throw new Error(typeof message === 'string' ? message : '操作を完了できませんでした。再度お試しください。');
  }
  return data as T;
}
function errorText(error: unknown, translate: Translate) {
  if (error instanceof Error && error.name === 'Error') return translate(error.message);
  return translate('接続を確認して、もう一度お試しください。');
}
function priceLabel(plan: {amountMinor: number; currency: string}, locale: string) {
  const money = new Intl.NumberFormat(locale, {style: 'currency', currency: plan.currency});
  const digits = money.resolvedOptions().maximumFractionDigits ?? 2;
  return money.format(plan.amountMinor / 10 ** digits);
}
function Consent({value, change, disabled, children}: {value: boolean; change: (value: boolean) => void; disabled?: boolean; children: ReactNode}) {
  return <label data-eye-lock="consent" className={styles.consent}><input type="checkbox" disabled={disabled} checked={value} onChange={event => change(event.target.checked)} />{children}</label>;
}

export default function NoahSharedCompute() {
  const searchParams = useSearchParams();
  const { t, locale } = useNoahLocale();
  const requestedView = searchParams.get('view');
  const activeWorkShareView = WORK_SHARE_VIEWS.find(view => view === requestedView);
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric',
  }), [locale]);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${t('計算資源共有')} — Noah`;
    return () => { document.title = previousTitle; };
  }, [t]);
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [board, setBoard] = useState<Dashboard | null>(null);
  const [planError, setPlanError] = useState(''), [queueError, setQueueError] = useState('');
  const [login, setLogin] = useState(false);
  const [actionError, setActionError] = useState(''), [notice, setNotice] = useState('');
  const [acceptedPlan, setAcceptedPlan] = useState(''), [acceptedHost, setAcceptedHost] = useState(''), [acceptedJob, setAcceptedJob] = useState('');
  const [publicText, setPublicText] = useState('');
  const sample = useMemo(() => encodePublicTopicTerms(publicText), [publicText]);
  const counts = sample ? readPublicTopicTerms(sample) : null;
  const selectedPreset = topicModel.samples.find(preset => preset.text === publicText)?.id ?? '';
  const [platform, setPlatform] = useState<'android' | 'linux'>('android');
  const [workload, setWorkload] = useState('public-topic-v1');
  const chainHost = workload === EVE_WORKLOAD;
  const [secret, setSecret] = useState<{id: string; token: string; platform: 'android' | 'linux'; chain: boolean} | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pendingJob = useRef<{id: string; intent: string} | null>(null);
  const currentOwner = useRef<string | null>(null);
  const action = useRef<AbortController | null>(null);
  const running = board?.jobs.some(job => job.status === 'queued' || job.status === 'leased') ?? false;
  const pendingCheckout = plan?.subscription.status === 'pending';
  const terms = plan?.contract ?? plan?.plan;
  const planIntent = plan && terms ? [plan.ownerScope, terms.termsVersion].join('/') : '';
  const hostVersion = chainHost ? board?.chainConsentVersion : board?.consentVersion;
  const acceptsHost = chainHost ? board?.canHostChain : board?.acceptingDevices;
  const hostIntent = board && acceptsHost && hostVersion ? [board.ownerScope, hostVersion, platform, workload].join('/') : '';
  const completedEveJobs = board?.jobs.filter(job => job.inputKind === 'eve-chain' && job.status === 'completed') ?? [];
  const classificationJobs = board?.jobs.filter(job => job.inputKind !== 'eve-chain') ?? [];
  const jobIntent = sample && board && plan?.ownerScope === board.ownerScope && plan.subscription.entitled && plan.subscription.attempt && plan.contract
    ? [board.ownerScope, board.consentVersion, plan.subscription.attempt, plan.contract.termsVersion, sample].join('/') : '';
  const planConsent = !!planIntent && acceptedPlan === planIntent;
  const hostConsent = !!hostIntent && acceptedHost === hostIntent;
  const jobConsent = !!jobIntent && acceptedJob === jobIntent;

  function editPublicText(value: string) {
    setPublicText(value);
    setAcceptedJob('');
    pendingJob.current = null;
  }
  useEffect(() => {
    function clearOnPageExit() { editPublicText(''); }
    function clearOnPageRestore(event: PageTransitionEvent) { if (event.persisted) editPublicText(''); }
    window.addEventListener('pagehide', clearOnPageExit);
    window.addEventListener('pageshow', clearOnPageRestore);
    return () => {
      window.removeEventListener('pagehide', clearOnPageExit);
      window.removeEventListener('pageshow', clearOnPageRestore);
      action.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (activeWorkShareView) return;
    const controller = new AbortController();
    let accountChanged = false;
    let timer: number | undefined;
    let pendingChecks = 0;
    function observeOwner<T extends {ownerScope: string}>(data: T, commit: (data: T) => void) {
      if (controller.signal.aborted || accountChanged) return;
      const owner = readOwnerScope(data.ownerScope);
      if (!owner || (currentOwner.current && currentOwner.current !== owner)) {
        accountChanged = true;
        window.location.reload();
        return;
      }
      currentOwner.current = owner;
      commit(data);
    }
    function onError(error: unknown, target: (message: string) => void) {
      if (controller.signal.aborted) return;
      if (error instanceof AccountRequired) { setLogin(true); setSecret(null); editPublicText(''); }
      else target(errorText(error, t));
    }
    async function load(includePlan: boolean, includeJobs: boolean) {
      await Promise.all([
        includePlan && api<PlanState>('/plan', controller.signal).then(value => observeOwner(value, data => { setPlan(data); setPlanError(''); })).catch(error => onError(error, setPlanError)),
        includeJobs && api<Dashboard>('', controller.signal).then(value => observeOwner(value, data => { setBoard(data); setQueueError(''); })).catch(error => onError(error, setQueueError)),
      ]);
      if (includePlan && pendingCheckout) pendingChecks++;
      const checkCheckout = pendingCheckout && pendingChecks < 8;
      if (!controller.signal.aborted && !accountChanged && !login && (running || checkCheckout)) {
        timer = window.setTimeout(() => {
          const visible = !document.hidden && !action.current;
          void load(visible && checkCheckout, visible && running);
        }, 8000);
      }
    }
    void load(true, true);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [activeWorkShareView, refresh, running, pendingCheckout, login, t]);

  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true); setActionError(''); setNotice('');
    try { await fn(controller.signal); }
    catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof AccountRequired) { setLogin(true); setSecret(null); editPublicText(''); }
        else setActionError(errorText(error, t));
      }
    } finally {
      action.current = null;
      if (!controller.signal.aborted) { setBusy(false); setRefresh(n => n + 1); }
    }
  }
  function checkout() {
    if (!plan || !terms || !planConsent) return;
    const termsVersion = terms.termsVersion;
    void run(async signal => {
      const result = await api<{url: string}>('/plan', signal, {owner: plan.ownerScope, body: {action: 'checkout', termsVersion}});
      const destination = new URL(result.url);
      if (destination.origin !== 'https://checkout.stripe.com') throw new Error('申込み先を確認できませんでした。');
      window.location.assign(destination.href);
    });
  }
  function submit() {
    if (!sample || !board || !jobConsent || !plan?.subscription.entitled) return;
    const request = pendingJob.current?.intent === jobIntent ? pendingJob.current : {id: crypto.randomUUID(), intent: jobIntent};
    pendingJob.current = request;
    void run(async signal => {
      await api('', signal, {owner: board.ownerScope, body: {action: 'submit', requestId: request.id, sampleId: sample, consentVersion: board.consentVersion, acceptThirdParty: true}});
      editPublicText(''); setNotice(t('依頼を受け付けました。結果はこの画面で確認できます。'));
    });
  }
  function enroll() {
    if (!board || !acceptsHost || !hostConsent) return;
    const id = crypto.randomUUID();
    void run(async signal => {
      const result = await api<{deviceToken: string}>('', signal, {owner: board.ownerScope, body: {action: 'enroll', deviceId: id, consentVersion: hostVersion, acceptThirdParty: true, ...(chainHost ? {workloads: [EVE_WORKLOAD]} : {})}});
      setSecret({id, token: result.deviceToken, platform, chain: chainHost}); setAcceptedHost('');
    });
  }
  function revoke(id: string) {
    if (!board) return;
    void run(async signal => {
      await api('', signal, {owner: board.ownerScope, body: {action: 'revoke', deviceId: id}});
      setSecret(current => current?.id === id ? null : current); setNotice(t('端末の提供を停止しました。'));
    });
  }

  return <main className={common.page}>
    <header className={common.heading}><h1>{t('計算資源共有')}</h1></header>
    <nav className={styles.tabs} aria-label={t('計算資源共有の項目')}>
      {SHARED_COMPUTE_TABS.map(tab => <Link
        key={tab.key}
        href={tab.href}
        aria-current={(activeWorkShareView ?? 'pool') === tab.key ? 'page' : undefined}
      >{t(tab.label)}</Link>)}
    </nav>
    {activeWorkShareView ? <div id="work-share-content" className={styles.workShare}>
      <NoahWorkShare view={activeWorkShareView} />
    </div> : <>
      <NoahComputePool />
      {login ? <section className={styles.section}><p>{t('参加端末と計算の利用状況は、Noah用eSIMで接続すると確認できます。')}</p>
        <p>{t('参加と依頼に Noah用eSIM が要るのは、計算枠と端末を、本人の物として確かめるためです。')}</p>
        <p>{t('相談する・作る・つなぐ・自分の用事を動かす事は、eSIM が無くても無料で使えます。')}</p>
        <Link className={common.secondary} href={noahEsimAccessHref('/noah/shared-compute')}>{t('eSIMの利用案内')}</Link></section> :
      <div className={styles.groups}>
      <section className={styles.section} aria-labelledby="compute-plan">
        <h2 id="compute-plan">{t('月額プラン')}</h2>
        <p>{t('公開英文が会議・在庫・研究のどれに近いか、参加端末に分類を依頼できます。Noahが端末への割り当てと結果の検収を行います。')}</p>
        {planError && <p role="alert">{planError}</p>}
        {!plan && !planError && <output>{t('契約状況を確認中…')}</output>}
        {plan && <>
          {plan.testMode && terms && <p className={styles.note}>{t('テスト環境です。実際の請求は発生しません。')}</p>}
          {terms ? <>
            <p><strong className={styles.price}>{priceLabel(terms, locale)}</strong> {t('／月（税込）')}</p>
            <p>{t('月{count}件まで。無料期間・超過課金はありません。請求元は{merchant}です。', { count: terms.monthlyJobs.toLocaleString(locale), merchant: terms.merchant })}</p>
          </> : <p className={styles.note}>{t('現在、新規申込みの受付を準備しています。')}</p>}
          <p>{t(planStates[plan.subscription.status])}{plan.subscription.renewalStopped && plan.subscription.status === 'inactive' && ` · ${t('自動更新停止済み')}`}{plan.subscription.periodEnd && plan.subscription.entitled ? ` · ${t('利用期限 {date}', { date: new Date(plan.subscription.periodEnd).toLocaleDateString(locale) })}` : ''}</p>
          {plan.subscription.canCancel && plan.subscription.status !== 'ending' && <button type="button" disabled={busy} className={common.secondary} onClick={() => void run(async signal => {
            await api('/plan', signal, {owner: plan.ownerScope, body: {action: 'cancel'}}); setNotice(t('契約の更新停止を受け付けました。'));
          })}>{t('次回からの自動更新を停止')}</button>}
          {plan.plan && plan.configured && !plan.subscription.entitled && !plan.subscription.canCancel && <>
            <Consent value={planConsent} change={yes => setAcceptedPlan(yes ? planIntent : '')}>{t('料金と利用枠を確認しました。解約するまで毎月自動更新します。')}</Consent>
            <button type="button" className={common.secondary} disabled={busy || !planConsent} onClick={checkout}>{t('月額プランの申込みへ')}</button>
          </>}
        </>}
      </section>
      {!!(actionError || notice) && <div className={styles.feedback}>{actionError ? <p role="alert">{actionError}</p> : <output>{notice}</output>}</div>}
      <section className={styles.section} aria-labelledby="compute-job">
        <h2 id="compute-job">{t('分類を依頼する')}</h2>
        {queueError && <p role="alert">{queueError}</p>}
        <label className={styles.field}>{t('入力する文')}
          <select value={selectedPreset} disabled={busy} onChange={event => editPublicText(topicModel.samples.find(preset => preset.id === event.target.value)?.text ?? '')}>
            <option value="">{t('自分の公開英文')}</option>{topicModel.samples.map(preset => <option key={preset.id} value={preset.id}>{t('例文')} · {t(preset.title)}</option>)}
          </select>
        </label>
        <label className={styles.field}>{t('公開英文')}
          <textarea value={publicText} onChange={event => editPublicText(event.target.value)} disabled={busy}
            maxLength={8000} rows={3} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            aria-describedby="compute-text-help" placeholder="例　The meeting minutes include the research report." />
        </label>
        <p id="compute-text-help" className={styles.note}>{t('公開されている英文を8,000文字まで入力できます。本文はこのブラウザー内でだけ使い、単語の一致数に変換します。')}</p>
        <details className={styles.dictionary}>
          <summary>{t('対象の英単語を見る')}</summary>
          <dl>{termGroups.map((group, i) => <div key={group}><dt>{t(group)}</dt><dd lang="en">{topicModel.terms[i].join(' · ')}</dd></div>)}</dl>
        </details>
        {counts ? <div className={styles.preview} aria-live="polite">
          <p>{t('送信する一致数')} <small>{t('各15まで')}</small></p>
          <dl>{termGroups.map((group, i) => <div key={group}><dt>{t(group)}</dt><dd>{counts[i]}</dd></div>)}</dl>
        </div> : publicText.trim() && <output className={styles.note}>{t('対象の英単語が見つかりません。meeting、stock、study などを含む英文を入力してください。')}</output>}
        <Consent value={jobConsent} disabled={!jobIntent || busy} change={yes => setAcceptedJob(yes ? jobIntent : '')}>{t('この4つの一致数をNoahと他の利用者の参加端末に送り、分類を依頼します。')}</Consent>
        <button className={common.secondary} type="button" disabled={busy || !jobConsent} onClick={submit}>{t('参加端末に依頼')}</button>
        {plan && !plan.subscription.entitled && <p className={styles.note}>{t('依頼には有効な月額プランが必要です。')}</p>}
        {board && !!classificationJobs.length && <ul className={styles.list} aria-label={t('自分の依頼')}>{classificationJobs.map(job => <li key={job.id}>
          <strong>{t(job.title ?? sampleTitle.get(job.sampleId) ?? '公開英文')}</strong><span>{t(states[job.status])}</span>
          {job.result && <p>{t('分類結果　{label}（スコア {score}）', { label: categories[job.result.label] ? t(categories[job.result.label]) : job.result.label, score: job.result.score })}</p>}
          {job.receiptId && <small>{t('検収記録 {receipt}', { receipt: job.receiptId })}</small>}
          {(job.status === 'queued' || job.status === 'leased') && <button className={common.secondary} type="button" disabled={busy} onClick={() => void run(async signal => {
            await api('', signal, {owner: board.ownerScope, body: {action: 'cancel', jobId: job.id}}); setNotice(t('依頼を取り消しました。'));
          })}>{t('依頼を取り消す')}</button>}
        </li>)}</ul>}
      </section>
      {board && <section className={styles.section} id="review-book" aria-labelledby="compute-review">
        <h2 id="compute-review">{t(board.reviewEnabled ? 'Eveの成果と見本帳' : 'Eveの成果')}</h2>
        {completedEveJobs.length ? completedEveJobs.map(job => job.inputKind === 'eve-chain' && job.result && job.receiptId && <details className={styles.dictionary} key={board.ownerScope + job.id}>
          <summary>{t('成果を開く')} · {job.receiptId}</summary>
          <pre className={styles.chainResult}>{job.result.text}</pre>
          {board.reviewEnabled && !job.reviewForgotten && job.reviewPlan && <ParticipantReview owner={board.ownerScope} jobId={job.id} receiptId={job.receiptId} resultText={job.result.text} review={job.review ?? null} plan={job.reviewPlan} onRefresh={() => setRefresh(n => n + 1)} />}
        </details>) : <p>{t('参加端末で検収したEveの成果がここに届きます。')}</p>}
        {board.reviewEnabled && <ParticipantReviewBook key={board.ownerScope} owner={board.ownerScope} onRefresh={() => setRefresh(n => n + 1)} />}
        {!!board.quotaAdjustments?.length && <details className={styles.dictionary}>
          <summary>{t('月額の利用枠の調整明細')}</summary>
          <p>{t('過去の依頼の採否を受けて、月額プランに加算・訂正した件数です。最近の50件を表示します。')}</p>
          <ul className={styles.list}>{board.quotaAdjustments.map((item, index) => <li key={`${item.jobId}-${item.at}-${index}`}>
            <strong>{t('{delta}件 · {period}', { delta: `${item.delta > 0 ? '+' : ''}${item.delta}`, period: item.periodStart === null ? t('適用する契約期間の確定待ち') : t('{date}開始の契約期間に適用', { date: dateFormatter.format(item.periodStart) }) })}</strong>
            <small>{t('{date}記録 · 依頼 {jobId}', { date: dateFormatter.format(item.at), jobId: item.jobId })}</small>
          </li>)}</ul>
        </details>}
      </section>}
      <section className={styles.section} aria-labelledby="compute-host">
        <h2 id="compute-host">{t('自分の端末を提供する')}</h2>
        <label className={styles.field}>{t('提供する処理')}
          <select value={workload} disabled={busy} onChange={event => { setWorkload(event.target.value); setAcceptedHost(''); setSecret(null); }}>
            <option value="public-topic-v1">{t('公開英文の分類')}</option><option value={EVE_WORKLOAD}>{t('Eveで組み合わせたAgentの実行')}</option>
          </select>
        </label>
        {chainHost ? <>
          <p>{t('依頼者が共有に同意した公開原稿・CSV・記事設定を受け取り、出典整理、記事の無料版作成、CSVの空白・重複の整理を依頼された順に処理します。原稿と結果は参加中の端末で読めます。')}</p>
          <p>{board?.pilot?.active ? t('本人限定の無料試験です。もう一方の試験用アカウントから届く依頼を実行します。') : board && !board.canHostChain ? t('Eveの実機試験は登録された本人のアカウント限定です。') : t('提供する端末を登録し、参加プログラムから開始してください。')}</p>
        </> : <p>{t('他の利用者から届く英単語の一致数を、参加中の端末で分類します。')}</p>}
        <p>{t('端末の電力と通信を使い、発熱することがあります。提供者への報酬はありません。')}</p>
        <p data-eye-lock="price">{t('Android 11以降とLinuxに対応します。電源・温度・回線の条件を確認できる端末で、参加プログラムを開いている間だけ処理します。1回の起動は最大15分、30件、アプリの通信量256 KiBまでです。端末の提供は無料で、いつでも停止できます。提供停止後も月額契約は自動更新の設定に従います。')}</p>
        <label className={styles.field}>{t('参加する端末')}
          <select value={platform} onChange={event => { setPlatform(event.target.value === 'linux' ? 'linux' : 'android'); setAcceptedHost(''); }}>
            <option value="android">{t('Android 11以降')}</option><option value="linux">Linux</option>
          </select>
        </label>
        {platform === 'android' && <p className={styles.note}>{t('参加にはAndroidアプリ「Noah 端末参加」が必要です。最新版の参加アプリで対応を確認できた端末のみ利用できます。')}</p>}
        <Consent value={hostConsent} disabled={!hostIntent || busy} change={yes => setAcceptedHost(yes ? hostIntent : '')}>{chainHost ? t('他の利用者の公開原稿やCSVを受け取り、選んだ端末でEveのAgentを実行することに同意します。') : t('他の利用者の処理に、選んだ端末を提供することに同意します。')}</Consent>
        <button type="button" className={common.secondary} disabled={busy || !acceptsHost || !hostConsent} onClick={enroll}>{t('端末を登録する')}</button>
        {board && !chainHost && !board.acceptingDevices && <p className={styles.note}>{t('現在、新しい参加端末の受付を準備しています。')}</p>}
        {secret && <section className={styles.setup} aria-label={t('端末の接続手順')}>
          {secret.platform === 'android' ? <>
            <h3>{t('Androidで参加')}</h3>
            <p>{t('「Noah 端末参加」を開き、端末IDと下の接続キーを入力します。{agent}参加時間を選び、同意して開始してください。画面を離れるか、アプリの停止ボタンを押すと終了します。', { agent: secret.chain ? t('EveのAgent処理を選び、') : '' })}</p>
            <p>{t('端末ID')}</p><code>{secret.id}</code>
          </> : <>
          <h3>{t('Linux端末で起動')}</h3>
          <p>{t('Node.js 22以降を用意し、次の{count}ファイルを同じフォルダーに保存してください。', { count: secret.chain ? 3 : 2 })}</p>
          <p><a href="/noah-shared-compute/runner.mjs" download>{t('実行プログラム')}</a> · <a href="/noah-shared-compute/model.json" download>{t('分類モデル')}</a>{secret.chain && <> · <a href="/noah-shared-compute/eve-agents.mjs" download>{t('EveのAgent処理')}</a></>}</p>
          <code>node runner.mjs --device {secret.id}{secret.chain ? ' --eve' : ''}</code>
          <p>{t('起動後に接続キーを入力します。停止は Ctrl+C でできます。')}</p>
          </>}
          <p>{t('接続キーは今回だけ表示します。紛失した場合は、この端末の提供を停止して登録し直してください。')}</p>
          <code>{secret.token}</code>
          <button type="button" className={common.secondary} onClick={() => setSecret(null)}>{t('キーを閉じる')}</button>
        </section>}
        {!!board?.devices.length && <ul className={styles.list} aria-label={t('自分の参加端末')}>{board.devices.map(device => <li key={device.id}>
          <strong>{t('端末 {id}', { id: device.id.slice(0, 8) })}</strong><span>{t(device.active ? '登録済み' : '提供停止済み')} · {t(device.mode === 'pilot' ? '本人限定の無料試験' : device.mode === 'test' ? 'テスト環境' : '実運用環境')} · {t(device.chain ? 'EveのAgent処理' : '公開英文の分類')}{!device.currentEnvironment && `（${t('現在の接続先とは異なります')}）`}</span>
          {device.active && <button type="button" className={common.secondary} disabled={busy} onClick={() => revoke(device.id)}>{t('この端末の提供を停止')}</button>}
        </li>)}</ul>}
      </section>
      {board && <details className={styles.dictionary}><summary>{t('試験用IDを確認')}</summary>
        <p>{t('本人限定の試験に登録するためのアカウント識別子です。')}</p>
        <label className={styles.field}>{t('試験用ID')}<input readOnly value={board.ownerScope} onFocus={event => event.target.select()} /></label>
        <button type="button" className={common.secondary} onClick={() => {
          if (!navigator.clipboard) { setActionError(t('試験用ID欄を選択してコピーしてください。')); return; }
          void navigator.clipboard.writeText(board.ownerScope).then(() => { setActionError(''); setNotice(t('試験用IDをコピーしました。')); }).catch(() => setActionError(t('試験用ID欄を選択してコピーしてください。')));
        }}>{t('試験用IDをコピー')}</button>
      </details>}
      <div><button className={common.secondary} type="button" disabled={busy} onClick={() => { editPublicText(''); setRefresh(n => n + 1); }}>{t('状況を更新')}</button></div>
      </div>}
    </>}
  </main>;
}
