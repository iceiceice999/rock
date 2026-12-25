'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { EveChatCandidate, EveChatPlan } from '@/lib/eve-chat';
import { isEveParticipantAgent, normalizeEveRecipe, type EveRecipe } from '@/lib/noah-eve-participant';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { ParticipantReview, ReviewPlanNotice, type ParticipantReviewState, type ReviewPlan } from './noah-participant-review';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

const csvId = 'market:tool:rockstar-csv-cleanup';
const articleId = 'market:tool:mr-free-article';
const endpoint = '/api/noah/shared-compute';
const states = { queued: '参加端末を待っています', leased: '参加端末で実行中', completed: '検収済み', cancelled: '取り消し済み', expired: '期限内に検収できませんでした' };
type Job = ParticipantReviewState & { id: string; requestId: string; status: keyof typeof states; inputKind: string; receiptId: string | null; result: { text: string; steps: string[] } | null };
type Board = { ownerScope: string; reviewEnabled?: boolean; chainConsentVersion: string; canSubmitChain: boolean; pilot: { active: boolean; jobLimit: number | null; expiresAt?: number | null }; jobs: Job[] };
type Form = { source: string; afterChars: string; summary: string; price: string; paidContents: string; noteUrl: string };
const emptyForm: Form = { source: '', afterChars: '', summary: '', price: '', paidContents: '', noteUrl: '' };

function participantSteps(plan: EveChatPlan, candidates: EveChatCandidate[]) {
  const agents: string[] = [];
  if (!plan.steps.length || plan.steps.length > 4) return { agents, reason: '参加端末には1〜4工程の設計を依頼できます。' };
  for (const [index, step] of plan.steps.entries()) {
    if (!step.agentId) return { agents, reason: '工程{step}には、新しく開発するAgentが必要です。', step: index + 1 };
    if (!candidates.some(agent => agent.id === step.agentId)) return { agents, reason: '工程{step}のAgentを相談時の候補から確認できません。', step: index + 1 };
    if (!isEveParticipantAgent(step.agentId)) return { agents, reason: '工程{step}のAgentは参加端末での処理に未対応です。', step: index + 1 };
    agents.push(step.agentId);
  }
  if (agents.includes(csvId) && agents.some(id => id !== csvId)) return { agents, reason: 'CSV整形と原稿の工程は入力形式が異なります。Eveに別々の設計を依頼してください。' };
  return { agents, reason: '' };
}
async function computeRequest<T>(url: string, owner: string, signal: AbortSignal, body?: object): Promise<T> {
  const result = await fetch(url, {
    method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin',
    headers: body ? { [OWNER_SCOPE_HEADER]: owner, 'Content-Type': 'application/json' } : { [OWNER_SCOPE_HEADER]: owner },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (result.status === 401) throw new Error('参加端末を利用するには、Noahにログインしてください。');
  const data = await result.json();
  if (!result.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : null;
    throw new Error(typeof message === 'string' ? message : '参加端末への依頼を確認できませんでした。');
  }
  return data as T;
}
function errorText(error: unknown) {
  return error instanceof Error && error.name === 'Error' ? error.message : '通信できませんでした。接続を確認して、状況を更新してください。';
}
export default function EveParticipantRun({ plan, candidates, owner, requestId, onNewRun, newRunDisabled }: { plan: EveChatPlan; candidates: EveChatCandidate[]; owner: string; requestId: string; onNewRun: () => void; newRunDisabled?: boolean }) {
  const { locale, t } = useNoahLocale();
  const { agents, reason, step } = participantSteps(plan, candidates);
  const [open, setOpen] = useState(false), [board, setBoard] = useState<Board | null>(null);
  const [form, setForm] = useState<Form>(emptyForm), [preview, setPreview] = useState<EveRecipe | null>(null);
  const [planResponse, setPlanResponse] = useState<{ key:string; plan?:ReviewPlan; error?:string } | null>(null);
  const [accepted, setAccepted] = useState(''), [error, setError] = useState(''), [inputError, setInputError] = useState('');
  const [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0);
  const action = useRef<AbortController | null>(null);
  const job = board?.jobs.find(item => item.requestId === requestId && item.inputKind === 'eve-chain');
  const funding = board?.pilot?.active ? 'pilot' : 'monthly';
  const consentIntent = board?.chainConsentVersion ? board.chainConsentVersion + '/' + funding : '';
  const needsPlan = Boolean(board?.reviewEnabled && board.canSubmitChain && !job);
  const agentsKey = JSON.stringify(agents);
  const planKey = JSON.stringify([owner, agentsKey, funding, requestId, refresh]);
  const prospective = needsPlan && planResponse?.key === planKey ? planResponse.plan : null;
  const planError = needsPlan && planResponse?.key === planKey ? planResponse.error : '';
  useEffect(() => {
    if (!needsPlan) return;
    const ctl = new AbortController();
    void computeRequest<{reviewPlan: ReviewPlan}>(endpoint, owner, ctl.signal, {
      action: 'reviewPlan', agents: JSON.parse(agentsKey), funding,
    }).then(response => { if (!ctl.signal.aborted) setPlanResponse({ key:planKey, plan:response.reviewPlan }); })
      .catch(err => { if (!ctl.signal.aborted) setPlanResponse({ key:planKey, error:errorText(err) }); });
    return () => ctl.abort();
  }, [needsPlan, agentsKey, owner, funding, planKey]);
  const blockedByReview = needsPlan && (!prospective || prospective.mode === 'paused' || prospective.waiting);
  const pending = job?.status === 'queued' || job?.status === 'leased';
  const name = (id: string) => candidates.find(candidate => candidate.id === id)?.name ?? id;
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (!open || reason) return;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await computeRequest<Board>(endpoint + '?requestId=' + encodeURIComponent(requestId), owner, ctl.signal);
        if (ctl.signal.aborted) return;
        if (next.ownerScope !== owner) throw new Error('相談を作ったアカウントでログインし直してください。');
        setBoard(next); setError('');
        if (next.jobs.some(item => item.status === 'queued' || item.status === 'leased')) timer = setTimeout(() => void load(), 6000);
      } catch (err) {
        if (!ctl.signal.aborted) { setBoard(null); setAccepted(''); setError(errorText(err)); }
      }
    }
    void load();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [open, reason, requestId, owner, refresh]);
  function edit(key: keyof Form, value: string) {
    setForm(prev => ({ ...prev, [key]: value })); setPreview(null); setAccepted(''); setInputError('');
  }
  function prepare() {
    try {
      setPreview(normalizeEveRecipe({ agents, source: form.source, ...(agents.includes(articleId) ? { options: {
        afterChars: Number(form.afterChars), summary: form.summary, price: Number(form.price), paidContents: form.paidContents, noteUrl: form.noteUrl,
      } } : {}) })); setAccepted(''); setInputError('');
    } catch (err) { setInputError(errorText(err)); }
  }
  async function changeJob(cancel: boolean) {
    if (action.current || !board) return;
    if (cancel ? !pending : !board.canSubmitChain || blockedByReview || !preview || !board.chainConsentVersion || accepted !== consentIntent || job) return;
    const ctl = new AbortController(); action.current = ctl; setBusy(true); setError('');
    try {
      await computeRequest(endpoint, owner, ctl.signal, cancel ? { action: 'cancel', jobId: job!.id } :
        { action: 'submitChain', requestId, funding, ...(board.reviewEnabled && { reviewRequired: true }), consentVersion: board.chainConsentVersion, acceptThirdParty: true, recipe: preview });
      if (ctl.signal.aborted) return;
      setForm(emptyForm); setPreview(null); setAccepted(''); setBoard(null); setRefresh(n => n + 1);
    } catch (err) { if (!ctl.signal.aborted) { setError(errorText(err)); setAccepted(''); } }
    finally { action.current = null; if (!ctl.signal.aborted) setBusy(false); }
  }
  if (reason) return <p className={styles.note}>{t('参加端末で実行できません。')} {t(reason, { step: step ?? '' })}</p>;
  if (!open) return <p><button type="button" onClick={() => setOpen(true)}>{t('参加端末で実行・結果を確認')}</button></p>;
  return <section className={styles.participant} aria-label={t('参加端末で実行')}>
    <h4>{t('参加端末で実行')}</h4>
    {error && <div role="alert">{t(error)} <button type="button" disabled={busy} onClick={() => setRefresh(n => n + 1)}>{t('状況を更新')}</button></div>}
    {!board && !error && <output>{t('依頼状況を確認中…')}</output>}
    {job ? <>
      <output>{t(states[job.status])}</output>
      {pending && <button type="button" disabled={busy} onClick={() => void changeJob(true)}>{t('依頼を取り消す')}</button>}
      {job.status === 'completed' && job.result && <><p>{t('完了した工程')} {job.result.steps.map(name).join(' → ')}</p><pre aria-label={t('検収済みの成果')}>{job.result.text}</pre></>}
      {job.receiptId && <small>{t('検収記録')} {job.receiptId}</small>}
      {job.reviewPlan?.needsRevision && <p>{t('原文の数値を確認して作り直してください。')}</p>}
      {board?.reviewEnabled && job.status === 'completed' && job.result && job.receiptId && !job.reviewForgotten && job.reviewPlan &&
        <ParticipantReview key={owner + job.id} owner={owner} jobId={job.id} receiptId={job.receiptId} resultText={job.result.text}
          review={job.review ?? null} plan={job.reviewPlan} onRefresh={() => setRefresh(n => n + 1)} />}
      {!pending && board?.canSubmitChain && <button type="button" disabled={newRunDisabled} onClick={onNewRun}>{t('別の入力で実行する')}</button>}
    </> : board?.canSubmitChain ? <>
      {prospective && <ReviewPlanNotice plan={prospective} />}
      {planError && <p role="alert">{t(planError)} <button type="button" onClick={() => setRefresh(n => n + 1)}>{t('検収方法を再確認')}</button></p>}
      {board.pilot?.active ? <p>{t('本人限定の無料試験です。依頼側と端末提供側は、登録した別々のアカウントでログインしてください。')}{board.pilot.expiresAt && t('期限は{date}です。', { date: new Date(board.pilot.expiresAt).toLocaleString(locale) })}{board.pilot.jobLimit ? t('試験枠は合計{count}件です。', { count: board.pilot.jobLimit }) : ''}</p> : <p>{t('契約中の月額プランの利用枠から1件を使います。')}</p>}
      <p>{t(agents.includes(csvId) ? '公開できるCSVを入力してください。同意後、この内容と工程をNoahと参加端末の提供者が読める状態で送ります。' : '公開できる原稿を入力してください。同意後、この内容と工程をNoahと参加端末の提供者が読める状態で送ります。')}</p>
      {agents.includes(csvId) && <p className={styles.note}>{t('CSVの各項目の前後の空白を除き、重複する行をまとめます。')}</p>}
      <fieldset disabled={busy} className={styles.participantFields}>
        <label>{t(agents.includes(csvId) ? '公開CSV' : '公開原稿（Markdown）')}<textarea rows={5} value={form.source} onChange={event => edit('source', event.target.value)} maxLength={4096} spellCheck={false} /></label>
        <small>{t('入力はUTF-8で4 KiBまで')}</small>
        {agents.includes(articleId) && <>
          <label>{t('無料で掲載する文字数')}<input type="number" min="1" value={form.afterChars} onChange={event => edit('afterChars', event.target.value)} /></label>
          <label>{t('まとめ（「- 」で始まる3〜5行）')}<textarea rows={4} value={form.summary} onChange={event => edit('summary', event.target.value)} /></label>
          <label>{t('記事に記載する価格（円）')}<input type="number" min="1" value={form.price} onChange={event => edit('price', event.target.value)} /></label>
          <label>{t('完全版の内容')}<input value={form.paidContents} onChange={event => edit('paidContents', event.target.value)} /></label>
          <label>{t('完全版のnote記事URL')}<input type="url" value={form.noteUrl} onChange={event => edit('noteUrl', event.target.value)} /></label>
        </>}
        <button type="button" onClick={prepare}>{t('送信内容を確認')}</button>
      </fieldset>
      {inputError && <p role="alert">{t(inputError)}</p>}
      {preview && <div className={styles.dispatch}>
        <h4>{t('参加端末に届く内容')}</h4>
        <p>{preview.agents.map(name).join(' → ')}</p><pre>{preview.source}</pre>
        {preview.options && <dl><dt>{t('無料で掲載する文字数')}</dt><dd>{preview.options.afterChars}</dd><dt>{t('まとめ')}</dt><dd>{preview.options.summary}</dd><dt>{t('記事に記載する価格')}</dt><dd>{new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' }).format(preview.options.price)}</dd><dt>{t('完全版の内容')}</dt><dd>{preview.options.paidContents}</dd><dt>{t('完全版のURL')}</dt><dd>{preview.options.noteUrl}</dd></dl>}
        <label className={styles.dispatchConsent}><input type="checkbox" checked={Boolean(accepted) && accepted === consentIntent} disabled={busy} onChange={event => setAccepted(event.target.checked ? consentIntent : '')} />{t('この内容を参加端末の提供者と共有し、表示した順で実行することに同意します。')}</label>
        <button type="button" className={styles.primary} disabled={busy || blockedByReview || !accepted || accepted !== consentIntent} onClick={() => void changeJob(false)}>{t('同意して依頼する')}</button>
      </div>}
    </> : board && <p>{t('このアカウントでは現在、参加端末への依頼を受け付けていません。')}</p>}
    <Link href="/noah/shared-compute">{t('参加端末の登録と試験用ID')}</Link>
  </section>;
}
