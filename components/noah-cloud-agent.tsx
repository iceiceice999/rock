'use client';
import { noahProjectHref } from '@/lib/noah-page-routes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_CLOUD_TOKEN_SAMPLES, NOAH_FREE_CLOUD_LIMITS, noahCloudListYen, type NoahCloudConnection, type NoahCloudFile, type NoahCloudProfile, type NoahCloudUsage } from '@/lib/noah-cloud-contract';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { noahPanelEpisode, noahPanelRunFromCloud, noahPanelRunStarted, noahPanelSignFromText, type NoahPanelAgent } from '@/lib/noah-work-panels';
import NoahSchedules from './noah-schedules';
import NoahStanding from './noah-standing';
import NoahLoading from './noah-loading';
import NoahWorkspacePanel from './noah-workspace-panel';
import { NoahWorkPanels } from './noah-work-panels';
import type { EveProposal } from '@/lib/eve-consultation-proposal';
import NoahReadyDetail from './noah-ready-detail';
import NoahResultText from './noah-result-text';
import { useNoahLocale } from './noah-locale';
import { NoahNeuronSlap, NoahNeuronsLeft, NoahNeuronsOutText, useNoahNeuronGate } from './noah-neurons-out';
import { NOAH_CLOUD_STAGE_COUNT, NOAH_CLOUD_UNWATCHED_MS, noahCloudAnswer, noahCloudOffline, noahCloudStage, type NoahCloudQueued } from './noah-cloud-offline';
import styles from './noah-cloud-agent.module.css';

type Job = { id: string; revision: number; state: string; prompt: string; result?: { text: string }; proposal?: EveProposal; runtimePurpose?: 'eve-combination-advice'; files: NoahCloudFile[]; error?: string; calls: number; usage?: NoahCloudUsage | null };
type State = { ownerScope: string; connection: NoahCloudConnection | null; jobs: Job[]; firstEarning?: { availableMs: number; usedMs: number; /** 速い計算を使い切った後も、順番を待つ無料の計算で続くか。 */ waits?: boolean; /** 最初の入金を確かめたか、停止中か。 */ ended?: boolean } };
/** つながり直した時・開き直した時に、止まっていた間に進んだ段（docs/services/noah-screenless.md）。 */
type Advance = { reason: 'offline' | 'unwatched'; count: number; stage: number };
const active = (job: Job) => ['queued', 'running'].includes(job.state);
// queued は「クラウドが受け付けた」。ここから先は、端末がオフラインでもクラウドで続く（本人の言葉、チャット 197）。
const label: Record<string, string> = { queued: 'クラウド受付済み', running: '実行中', returned: '結果を受け取りました', failed: '実行できませんでした', cancelled: '停止済み', unknown: '結果を確認できません' };
const queuedLabel: Record<NoahCloudQueued['state'], string> = { waiting: '送信待ち', confirm: '送る前の確認', rejected: '送れませんでした' };
const deviceOffline = () => globalThis.navigator?.onLine === false;
function download(file: NoahCloudFile) {
  const blob = new Blob([Uint8Array.from(atob(file.base64), c => c.charCodeAt(0))], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = file.name.split('/').at(-1) || 'result'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function CombinationReply({ proposal }: { proposal: EveProposal }) {
  const { t } = useNoahLocale();
  return <section data-eve-proposal="" aria-label={t('Agentの組み合わせ案')}>
    <h4>{t('Agentの組み合わせ案')}</h4>
    <p>{t('各Agentの担当と、次に渡すものを並べた設計案です。')}</p>
    {proposal.scheme && <section data-eve-scheme="" aria-label={t('スキームの成立条件')}>
      <h5>{t('スキームの成立条件')}</h5>
      <p>{t(proposal.scheme.kind === 'conversion'
        ? '成果地点に到達するとスキームが成立します。到達は未検証です。'
        : '本人が目的を決めるとスキームが成立します。目的の達成は未検証です。')}</p>
      <dl>
        <div><dt>{t('届ける相手')}</dt><dd>{proposal.scheme.recipient}</dd></div>
        <div><dt>{t('相手が受け取る価値')}</dt><dd>{proposal.scheme.outcome}</dd></div>
        <div><dt>{t(proposal.scheme.kind === 'conversion' ? '成果地点' : 'ユーザーの目的')}</dt><dd>{proposal.scheme.acceptance}</dd></div>
        <div><dt>{t('確かめる記録')}</dt><dd>{proposal.scheme.evidence}</dd></div>
      </dl>
    </section>}
    <ol>{proposal.steps.map((step, index) => <li key={index}>
      <strong>{step.profile ? NOAH_CLOUD_PROFILES[step.profile].name : step.role}</strong>
      {step.profile && <p>{step.role}</p>}
      {step.projectId && <a href={noahProjectHref(step.projectId)}>{t('ストアの掲載を見る')}</a>}
      <small>{t(step.profile ? '対応する実行先の候補' : '新しく作る役割の候補')}</small>
      <dl><dt>{t(index === 0 ? '最初に渡すもの' : '前のAgentから受け取るもの')}</dt><dd>{step.input}</dd>
        <dt>{t(index === proposal.steps.length - 1 ? '最後に受け取る成果' : '次のAgentに渡すもの')}</dt><dd>{step.output}</dd></dl>
    </li>)}</ol>
  </section>;
}
/** 本人用の Agent の履歴は、サーバーが新しい順に 20 件まで返す（lib/noah-personal-agents.ts の personalWorks）。20 件に届いたら、もっとあるかもしれない。 */
const PERSONAL_HISTORY_LIMIT = 20;
const panelsEnded = (job: Job) => ['succeeded', 'failed', 'stopped'].includes(noahPanelRunFromCloud(job, null)?.state ?? '');
/** 仕事 1 件の漫画のコマ。看板は、今読めている記録から毎回作る（仕事の記録が変わらない間だけ、計算を省く）。
 * 履歴の中の、前に終わった仕事は、終わりの 1 枚だけを小さく出す。 */
function JobPanels({ job, jobs, whole, agentId, agentName }: { job: Job; jobs: Job[]; whole: boolean; agentId?: string; agentName?: string }) {
  const agent: NoahPanelAgent | null = agentId && agentName ? { id: agentId, name: agentName } : null;
  const sign = useMemo(() => job.state === 'returned' ? noahPanelSignFromText(job.result, job.files?.[0]?.name) : null, [job]);
  const run = noahPanelRunFromCloud(job, agent);
  if (!run) return null;
  const compact = jobs[0]?.id !== job.id && panelsEnded(job);
  const episode = noahPanelEpisode(jobs, job.id, whole, panelsEnded);
  return <NoahWorkPanels run={run} sign={sign} compact={compact}
    episode={episode && { number: episode.number, previous: compact ? null : noahPanelRunFromCloud(episode.previous, agent) }} />;
}
export default function NoahCloudAgent({ projectId, profile, providerFamilyId, eveDraft, proposeCombination = false, onExistingAgent, personal }: { personal?: { id: string; /** 漫画のコマの姿を、続けて任せる画面と同じにするための名前。無い時は、姿を決めない。 */ name?: string; input: string; ownerScope: string }; projectId: string; profile: NoahCloudProfile; providerFamilyId: string | null; eveDraft?: string; proposeCombination?: boolean; onExistingAgent?: (input: string, file?: File) => void }) {
  const { t, locale } = useNoahLocale();
  const neurons = useNoahNeuronGate();
  const [state, setState] = useState<State | null>(null), [error, setError] = useState(''), [readError, setReadError] = useState('');
  const [materialsPending,setMaterialsPending]=useState(false);
  const [pending, setPending] = useState(false), [prompt, setPrompt] = useState(eveDraft ?? ''), [place, setPlace] = useState<'cloud' | 'provider'>('cloud');
  const [confirmation, setConfirmation] = useState<'connect' | 'start' | null>(null);
  const submission = useRef<{ id: string; prompt: string; connectionId: string; proposalLanguage?: string } | null>(null);
  // 押したばかりで、記録がまだ一覧に無い依頼（R-eve-work-panels-10）。端末の中だけの印で、保存しない。
  const [starting, setStarting] = useState<{ jobId: string; ownerScope: string; endpoint: string } | null>(null);
  const current = useRef(0);
  // 圏外の間の記録: queued は、この端末の中の送信待ち。offline は、最後の読み込みが応答を受け取れなかった（最後に確かめた状態を出している）。
  const [queued, setQueued] = useState<NoahCloudQueued[]>([]), [offline, setOffline] = useState(false), [stored, setStored] = useState(0), [advances, setAdvances] = useState<Record<string, Advance>>({});
  const watch = useRef<{ lost: boolean; seenAt: number | null; state: State | null }>({ lost: false, seenAt: null, state: null });
  const personalOwner = personal?.ownerScope;
  // 本人用の Agent の送信待ちは、その Agent ごとに分ける（同じ Hermes の掲載の画面や、ほかの本人用の Agent の画面には出さない）。
  const personalId = personal?.id;
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const definition = NOAH_CLOUD_PROFILES[profile];
  const consultation = eveDraft !== undefined;
  const combinationAdvice = consultation && proposeCombination;
  const ownAgent = Boolean(personal || consultation);
  const directThinking = profile === 'thinking' && !ownAgent;
  const sample = NOAH_CLOUD_TOKEN_SAMPLES[profile];
  const currentSample = !ownAgent && sample?.version === definition.version ? sample : undefined;
  const tokenGuide = currentSample ?? state?.jobs.find(job => job.state === 'returned' && job.usage)?.usage;
  const purpose = consultation ? 'eve-engineering' as const : undefined;
  const requestTarget: Record<string, string> = { projectId };
  if (personal) requestTarget.personalAgentId = personal.id;
  if (consultation) requestTarget.purpose = 'eve-engineering';
  const endpoint = `/api/noah/cloud-agents?${new URLSearchParams(requestTarget)}`;
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const generation = ++current.current;
    // 応答が無い（圏外・切断・時間切れ）時は、最後に確かめた状態を残して、つながったら読み直す。HTTP の失敗は、今までどおり状態を隠す。
    const lost = () => {
      if (signal?.aborted || current.current !== generation) return;
      watch.current.lost = true; setOffline(true);
      if (!watch.current.state) setReadError('オフラインです。つながると自動で確かめ直します。');
    };
    try {
      if (deviceOffline()) { lost(); return; }
      const answer = await noahCloudAnswer(fetch, endpoint, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000) });
      if (!answer) { lost(); return; }
      const data = answer.data as State & { error?: string };
      if (!answer.ok || !answer.json) throw Error(data.error || '接続を確認できません。');
      if (personalOwner && personalOwner !== data.ownerScope) throw Error('利用者が変わりました。画面を読み直してください。');
      const running = data.jobs.filter(active).slice(0, 2);
      for (const job of running) {
        const reply = await noahCloudAnswer(fetch, `${endpoint}&jobId=${encodeURIComponent(job.id)}`, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
        if (!reply) { lost(); return; }
        const value = reply.data as { job?: Job; ownerScope?: string; error?: string };
        if (!reply.ok || value.ownerScope !== data.ownerScope || !value.job) throw Error(value.error || '結果を確認できません。');
        data.jobs = data.jobs.map(item => item.id === job.id ? value.job! : item);
      }
      if (!signal?.aborted && current.current === generation) {
        // 止まっていた間に進んだ段: オフラインの後、または 10 秒より長く読めていなかった後（開き直した時を含む）だけ出す。
        const book = noahCloudOffline(), at = Date.now();
        const reason = watch.current.lost ? 'offline' : watch.current.seenAt === null || at - watch.current.seenAt > NOAH_CLOUD_UNWATCHED_MS ? 'unwatched' : null;
        const changes = book.seen(data.ownerScope, data.jobs);
        if (changes.length) setAdvances(old => {
          const next = { ...old };
          // 見ている間に進んだ時は、止まっていた間の知らせが古くなるので消す（作った数を出さない）。
          for (const change of changes) {
            if (reason) next[change.jobId] = { reason, count: change.to - change.from, stage: change.to };
            else delete next[change.jobId];
          }
          return next;
        });
        watch.current = { lost: false, seenAt: at, state: data };
        setState(data); setReadError(''); setOffline(false);
        setQueued(book.queued(data.ownerScope, projectId, purpose, personalId)); setStored(book.stored(data.ownerScope));
      }
    } catch (e) { if (!signal?.aborted && current.current === generation) { watch.current.state = null; setState(null); setReadError(e instanceof Error ? e.message : '接続を確認できません。'); } }
  }, [endpoint, projectId, purpose, personalOwner, personalId]);
  useEffect(() => { const controller = new AbortController(); const timer = setTimeout(() => { void refresh(controller.signal); }, 0); return () => { clearTimeout(timer); controller.abort(); }; }, [refresh]);
  const progressing = state?.connection?.state === 'preparing' || state?.jobs.some(active);
  useEffect(() => { if (!progressing || pending) return; const timer = setInterval(() => { if (!deviceOffline()) void refresh(); }, 2000); return () => clearInterval(timer); }, [progressing, pending, refresh]);
  // 送信待ちは、この端末の記録（components/noah-cloud-offline.ts）から読む（読み込みの後に refresh が入れる）。別のタブ・Noah の別の画面が送った時も、ここに出す。
  const scope = state?.ownerScope;
  useEffect(() => {
    if (!scope) return;
    const book = noahCloudOffline();
    let known = book.queued(scope, projectId, purpose, personalId);
    const stop = book.subscribe(() => {
      const next = book.queued(scope, projectId, purpose, personalId);
      const sent = known.some(item => item.state === 'waiting' && !next.some(entry => entry.jobId === item.jobId));
      known = next; setQueued(next); setStored(book.stored(scope));
      if (sent) void refresh();
    });
    if (known.some(item => item.state === 'waiting') && !deviceOffline()) void book.flush().catch(() => {});
    return stop;
  }, [scope, projectId, purpose, personalId, refresh]);
  // つながった・画面に戻った時に、読み直して、送信待ちを送る。オフラインになった時は、すぐに印を付ける。
  useEffect(() => {
    const target = globalThis.window, page = globalThis.document;
    if (!target?.addEventListener) return;
    const back = () => { if (deviceOffline() || page?.hidden) return; void refresh(); void noahCloudOffline().flush().catch(() => {}); };
    const gone = () => { watch.current.lost = true; setOffline(true); };
    target.addEventListener('online', back); target.addEventListener('offline', gone); page?.addEventListener?.('visibilitychange', back);
    return () => { target.removeEventListener('online', back); target.removeEventListener('offline', gone); page?.removeEventListener?.('visibilitychange', back); };
  }, [refresh]);
  // 送信待ちがある間・最後の読み込みが圏外だった間は、5 秒ごとに確かめる（'online' が来ない回線の切れ方もあるため）。
  const waiting = queued.some(item => item.state === 'waiting');
  useEffect(() => {
    if (!waiting && !offline) return;
    const timer = setInterval(() => {
      if (deviceOffline()) return;
      if (offline && !progressing) void refresh();
      if (waiting) void noahCloudOffline().flush().catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, offline, progressing, refresh]);
  /** 圏外で押した依頼を、同じ依頼 ID のまま、この端末の送信待ちに入れる。 */
  function keep(item: NoahCloudQueued) {
    const book = noahCloudOffline();
    book.put(item);
    submission.current = null; setPrompt(''); setConfirmation(null); setOffline(true);
    setQueued(book.queued(item.ownerScope, projectId, purpose, personalId));
  }
  function confirmQueued(jobId: string) { const book = noahCloudOffline(); book.confirm(jobId); if (!deviceOffline()) void book.flush().catch(() => {}); }
  function restoreQueued(item: NoahCloudQueued) { noahCloudOffline().remove(item.jobId); submission.current = null; setPrompt(item.prompt); setConfirmation(null); }
  async function act(action: 'connect' | 'disconnect' | 'start' | 'stop', jobId?: string, confirmed = false) {
    if (!state || pending || (action === 'start' && materialsPending)) return;
    // ニューロンが 1 件分より少ない時は、送らずに跳ね返す。モデルを使わない項目の記録と、つながっていない間の送信待ちは、止めない。
    // 残りを読めていない時は送る（受付が、同じ残りをもう一度確かめる）。
    if (action === 'start' && !directThinking && !deviceOffline() && neurons.stop('start')) { setError(''); setConfirmation(null); return; }
    setPending(true); setError(''); if (action === 'start') neurons.clear();
    let accepted = false;
    try {
      let extra: Record<string, unknown> = {};
      let start: NoahCloudQueued | null = null;
      if (action === 'connect') extra = { id: crypto.randomUUID() };
      if (action === 'stop') extra = { jobId };
      if (action === 'start') {
        const connectionId = state.connection?.id ?? '';
        const proposalLanguage = combinationAdvice ? locale : undefined;
        if (!submission.current || submission.current.prompt !== prompt || submission.current.connectionId !== connectionId || submission.current.proposalLanguage !== proposalLanguage) {
          submission.current = { id: crypto.randomUUID(), prompt, connectionId, proposalLanguage };
        }
        extra = { jobId: submission.current.id, connectionId, prompt, proposalLanguage };
        start = { jobId: submission.current.id, ownerScope: state.ownerScope, projectId, ...(purpose ? { purpose } : {}), ...(personalId ? { personalAgentId: personalId } : {}), connectionId, prompt, ...(proposalLanguage ? { proposalLanguage } : {}),
          confirm: confirmed, queuedAt: Date.now(), attempts: 0, nextAt: 0, state: 'waiting', uncertain: false };
        // 機内モード・圏外: 送らずに、この端末の送信待ちに入れる（まだ端末の中にある）。
        if (deviceOffline()) { keep(start); return; }
        setStarting({ jobId: start.jobId, ownerScope: state.ownerScope, endpoint });
      }
      const answer = await noahCloudAnswer(fetch, '/api/noah/cloud-agents', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: state.ownerScope }, body: JSON.stringify({ action, ...requestTarget, ...extra, confirm: confirmed }), signal: AbortSignal.timeout(25000) });
      // 送った後に応答が無い: 届いたかを確かめられない。同じ依頼 ID のまま送信待ちに残す（サーバーが二重の実行を防ぐ）。
      if ((!answer || (answer.ok && !answer.json)) && start) { keep({ ...start, uncertain: true, nextAt: Date.now() + 5000 }); return; }
      if (!answer) { watch.current.lost = true; setOffline(true); throw Error('オフラインです。つながってから、もう一度押してください。'); }
      const data = answer.data as { error?: string; confirmationRequired?: boolean };
      if (!answer.ok) {
        if (data.confirmationRequired && (action === 'start' || action === 'connect')) setConfirmation(action);
        else if (answer.status >= 400 && answer.status < 500 && action === 'start') { submission.current = null; await refresh(); }
        if (action === 'start' && neurons.refused('start', data.error)) { setConfirmation(null); return; }
        throw Error(data.error || '操作できませんでした。');
      }
      setConfirmation(null); accepted = true;
      if (action === 'start') { submission.current = null; setPrompt(''); }
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : '操作できませんでした。'); }
    // 受け付けられなかった依頼を、始まったと見せ続けない。受け付けた依頼の印は、記録が一覧に届くと使わなくなる。
    finally { setPending(false); if (action === 'start' && !accepted) setStarting(null); }
  }
  function prepareExisting(file?: File) {
    try { onExistingAgent?.(prompt, file); setError(''); setConfirmation(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Agentの入力を確認してください。'); }
  }
  const panelAgent = { id: personal ? personal.id : consultation ? 'eve' : projectId, name: personal ? personal.name : consultation ? 'Eve' : definition.name };
  const showStarted = starting && state && starting.ownerScope === state.ownerScope && starting.endpoint === endpoint && !state.jobs.some(job => job.id === starting.jobId);
  const newestResult = state?.jobs.find(job => job.result)?.id;
  return <section className={styles.panel} aria-label={t('クラウドで使う')}>
    {providerFamilyId && <div className={styles.places} aria-label={t('実行先')}><button aria-pressed={place === 'cloud'} onClick={() => setPlace('cloud')}>{t('Noahのクラウド')}</button><button aria-pressed={place === 'provider'} onClick={() => setPlace('provider')}>{t('提供元に直接接続')}</button></div>}
    {place === 'provider' && providerFamilyId ? <NoahReadyDetail id={providerFamilyId} internalOnly /> : <>
      <div className={styles.heading}>
        <h2>{t(personal ? 'Noahで仕事を頼む' : consultation ? 'Eveに相談する' : 'Noahのクラウドで使う')}</h2>
        <span>{personal ? t('本人用') : combinationAdvice ? t('Noahの無料クラウド') : <>{consultation && 'Hermes · '}v{definition.version}</>}</span>
      </div>
      {!personal && <p>{t(combinationAdvice ? 'やりたいことを教えてください。EveがAgentの担当と、次のAgentに何を渡すかを提案します。' : consultation ? '作りたいAgentについて教えてください。EveはNoahの無料クラウドでHermesを使い、設計案をこの画面に返します。' : directThinking ? '入力した項目を公式Sequential Thinkingで順番に記録し、一覧を返します。' : definition.description)}</p>}
      <p className={styles.note}>{personal ? t('文章の整理や計画の下書きを作ります。今回の入力と保存した設計をNoahの無料クラウドとCloudflareのモデルに送信します。外部サービスを使う工程には別途接続が必要です。') : combinationAdvice
        ? t('相談文をNoahの無料クラウドに送り、Cloudflare Workers AIの{model}で設計案を作ります。', { model: NOAH_CLOUD_MODEL.split('/').pop() ?? NOAH_CLOUD_MODEL })
        : t(directThinking ? '入力した項目はNoahのクラウド内で処理します。' : 'インストールやモデルの設定は不要です。入力はNoahのクラウドとCloudflareのモデルに送信されます。')}</p>
      {directThinking ? <div className={styles.tokenGuide}>
        <p><strong>{t('モデル消費 0 トークン')}</strong></p>
        <p className={styles.note}>{t('考えや作業を1行ずつ書くと、上から順番に記録します。')}</p>
      </div> : <div className={styles.tokenGuide}>
        <p><strong>{t('1回のトークン消費の目安')}</strong>{tokenGuide && <>
          {' · '}{t('{n} トークン', { n: (tokenGuide.inputTokens + tokenGuide.outputTokens).toLocaleString(locale) })}
        </>}</p>
        <p className={styles.note}>{tokenGuide ? <>
          {t(currentSample ? '短い依頼の利用記録' : 'このAgentの前回の利用記録')}
          {' · '}{t('入力 {input}・出力 {output} トークン', { input: tokenGuide.inputTokens.toLocaleString(locale), output: tokenGuide.outputTokens.toLocaleString(locale) })}
          {' '}{t('消費量は依頼の長さや処理回数によって変わります。')}
        </> : t('このAgentの目安は、依頼の利用記録ができると表示されます。')}</p>
        {!ownAgent && <p className={styles.note}>{t('無料クラウドのモデル呼び出しは、1件につき最大 {calls} 回です。', { calls: NOAH_FREE_CLOUD_LIMITS.modelCalls })}</p>}
      </div>}
      {readError && <div role="alert"><p>{t(readError)}</p><button onClick={() => void refresh()}>{t('再確認')}</button></div>}
      {offline && state && <output className={styles.offline}>{t('オフラインです。最後に確かめた状態を出しています。つながると自動で確かめ直します。')}</output>}
      {state && stored > 0 && <p className={styles.note} data-noah-offline-stored={stored}>{t('通信が無い間にためた物 {count} 件', { count: stored })}</p>}
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      {confirmation && <div data-eye-lock="confirm"><p>{t('表示中の入力と送信先を確認して、この操作を実行します。')}</p><button disabled={pending || !state || (confirmation === 'start' && materialsPending)} onClick={() => void act(confirmation, undefined, true)}>{t(confirmation === 'connect' ? '確認して接続' : '確認して依頼')}</button><button disabled={pending} onClick={() => setConfirmation(null)}>{t('戻る')}</button></div>}
      {!state && !readError && <NoahLoading compact label={t('クラウドの接続を確認中')} />}
      {consultation && <><label htmlFor="eve-engineering-question">{t(onExistingAgent ? '相談したいこと・既存AgentのURLやコード' : '相談したいこと')}</label>
        <textarea id="eve-engineering-question" value={prompt} placeholder={onExistingAgent ? t('作りたいAgentの相談、または既存AgentのURL・コードを貼り付ける') : proposeCombination ? t('例：会議メモから要点をまとめ、担当者ごとのタスクを作りたい') : undefined} maxLength={onExistingAgent ? 65536 : 12000} rows={5} disabled={pending} onChange={event => { setPrompt(event.target.value); setConfirmation(null); }} /></>}
      {consultation && onExistingAgent && <div className={styles.files}>
        <button type="button" disabled={pending || !prompt.trim() || prompt === eveDraft} onClick={() => prepareExisting()}>{t('このAgentを整えて掲載する')}</button>
        <label className={styles.attachment}>{t('Agentのファイルを添付')}<input type="file" disabled={pending} onChange={event => {
          const file = event.target.files?.[0]; if (file) prepareExisting(file); event.target.value = '';
        }} /></label>
        <p className={styles.note}>{t('原本を保存し、対応するコードをリファクタしてから掲載内容を確認します。URLだけの場合は接続情報を準備します。')}</p>
      </div>}
      {state && <>
        {!personal && state.firstEarning && <p className={styles.note}>
          <Link href="/noah/first-earning">初回の売上・納品・振込確認</Link>
          {' · '}AI実行の残り {Math.floor(state.firstEarning.availableMs / 60_000)}分 {Math.floor(state.firstEarning.availableMs / 1000) % 60}秒
          {state.firstEarning.availableMs === 0 && state.firstEarning.waits && !state.firstEarning.ended && <>{' · '}{t('速い計算は使い切りました。順番を待って続けます。')}</>}
        </p>}
        {state.connection?.state === 'preparing' ? <div className={styles.preparing}><NoahLoading variant="connection" label={t('実行環境を準備しています')} /><p>{t('実行環境を準備しています')}</p><button disabled={pending} onClick={() => void act('disconnect')}>{t('準備を止める')}</button></div> : state.connection?.state === 'connected' ? <>
          <div className={styles.connected}><span>{t('接続済み')}</span><button disabled={pending} onClick={() => void act('disconnect')}>{t('切断')}</button></div>
          {!personal && !consultation && !directThinking && <NoahWorkspacePanel ownerScope={state.ownerScope} blocked={pending} onBusy={setMaterialsPending} request={prompt} onPrepared={value => { setPrompt(value); setConfirmation(null); submission.current = null; }} />}
          <form onSubmit={event => { event.preventDefault(); void act('start'); }}>
            {!consultation && <><label htmlFor={`cloud-prompt-${profile}`}>{personal ? t('この仕事の入力') : profile === 'boss' ? '面接を準備したい求人票' : profile === 'memory' ? t('整理したいメモ') : directThinking ? t('順番に記録する項目') : '何をしてほしいですか'}</label>
            <textarea ref={promptRef} id={`cloud-prompt-${profile}`} value={prompt} maxLength={12000} onChange={event => { setPrompt(event.target.value); setConfirmation(null); }} placeholder={personal ? personal.input : profile === 'boss' ? '求人票の仕事内容・応募条件を貼り付ける' : profile === 'time' ? '例: 東京の現在時刻とロンドンとの時差を教えて' : profile === 'hermes' ? '例: 小さなサービスを公開する3工程の計画を作り、重要な条件をメモして' : directThinking ? t('材料をそろえる\n開店前に確認する\n店を開ける') : profile === 'memory' ? t('例：春の展示会は田中さんが会場、森さんが招待状を担当。人と担当の関係をまとめて。') : '例: 1200と800の合計を計算し、total.txtに保存して'} rows={5} disabled={pending || materialsPending} />
            </>}
            <NoahNeuronSlap refusal={neurons.refusal} place="start" className={styles.send}>
              <button className={styles.primary} disabled={pending || materialsPending || !prompt.trim() || state.jobs.some(active) || queued.some(item => item.state !== 'rejected') || (state.firstEarning?.availableMs === 0 && !state.firstEarning.waits)}>{t(pending ? '受付中…' : consultation ? 'Eveに送る' : '依頼する')}</button>
            </NoahNeuronSlap>
            {!directThinking && <NoahNeuronsLeft gate={neurons} />}
            <NoahNeuronsOutText refusal={neurons.refusal} place="start" />
            {showStarted && <NoahWorkPanels run={noahPanelRunStarted(panelAgent.name ? { id: panelAgent.id, name: panelAgent.name } : null)} />}
            {offline && <p className={styles.note}>{t('オフラインです。依頼は送信待ちとしてこの端末に残り、つながっている時にNoahを開くと送ります。')}</p>}
          </form>
          {!personal && !consultation && <NoahSchedules projectId={projectId} prompt={prompt} blocked={pending || materialsPending} />}
          {personal && state.ownerScope === personal.ownerScope && state.connection?.id && <NoahStanding key={personal.ownerScope + ':' + personal.id} expectedOwnerScope={personal.ownerScope} personalAgentId={personal.id} agentName={personal.name} connectionId={state.connection.id} prompt={prompt} blocked={pending || materialsPending} />}
        </> : <><button className={styles.primary} disabled={pending} onClick={() => void act('connect')}>{t(pending ? '接続中…' : '接続して使う')}</button>{state.connection?.error && <p role="alert">{t(state.connection.error)}</p>}</>}
        {!!(state.jobs.length || queued.length) && <div className={styles.history} aria-live={personal || consultation ? 'polite' : undefined}><h3>{t(personal ? '届いた成果と依頼履歴' : consultation ? '相談と返答' : '依頼と結果')}</h3>{queued.map(item => <article key={item.jobId} data-noah-cloud-queued={item.state}>
          <div className={styles.jobHeading}><strong>{t(queuedLabel[item.state])}</strong></div>
          <p className={styles.note}>{t(item.state === 'confirm' ? '表示中の入力と送信先を確認して、この操作を実行します。'
            : item.state === 'rejected' ? 'クラウドが受け付けなかったので、実行していません。入力は、この端末に残しています。'
            : item.uncertain ? 'クラウドの受付を、まだ確かめられていません。この端末に残し、同じ依頼IDで確かめ直します。同じ依頼が2回動くことはありません。'
            : 'まだこの端末の中にあります。つながっている時にNoahを開くと、同じ依頼IDで送ります。同じ依頼が2回動くことはありません。')}</p>
          {item.state === 'rejected' && item.error && <p role="alert">{t(item.error)}</p>}
          <p className={styles.prompt}>{item.prompt}</p>
          <div className={styles.files}>
            {item.state === 'confirm' && <button onClick={() => confirmQueued(item.jobId)}>{t('確認して送る')}</button>}
            {item.state === 'rejected' && <button onClick={() => restoreQueued(item)}>{t('入力欄に戻す')}</button>}
            <button onClick={() => noahCloudOffline().remove(item.jobId)}>{t(item.state === 'rejected' ? '消す' : '送らずに消す')}</button>
          </div>
        </article>)}{state.jobs.map(job => <article key={job.id} data-job-id={job.id}>
          <JobPanels job={job} jobs={state.jobs} whole={Boolean(personal) && state.jobs.length < PERSONAL_HISTORY_LIMIT}
            agentId={panelAgent.id} agentName={panelAgent.name} />
          <div className={styles.jobHeading}><strong>{t(label[job.state] || job.state)}</strong>{active(job) && <button disabled={pending} onClick={() => void act('stop', job.id)}>{t('停止')}</button>}</div>
          {noahCloudStage(job.state) > 0 && <p className={styles.stage}>{t('全{total}段のうち{stage}段目', { total: NOAH_CLOUD_STAGE_COUNT, stage: noahCloudStage(job.state) })}</p>}
          {advances[job.id] && <output className={styles.advanced}>{t(advances[job.id].reason === 'offline' ? 'オフラインの間に{count}段進みました（全{total}段のうち{stage}段目まで）' : '前に確かめた時から{count}段進みました（全{total}段のうち{stage}段目まで）', { count: advances[job.id].count, total: NOAH_CLOUD_STAGE_COUNT, stage: advances[job.id].stage })}</output>}
          {!(personal && job.result) && <p className={styles.prompt}>{job.prompt}</p>}
          {job.result && <>{consultation && <strong>{t(job.runtimePurpose === 'eve-combination-advice' ? 'Eveの返答（設計相談用モデル）' : 'Eveの返答（Hermesで実行）')}</strong>}{consultation && job.proposal ? <CombinationReply proposal={job.proposal} /> : personal ? <>
            {/* 一番新しい成果は、開いた状態で一番上に出す。入力の写しは、成果と見間違えないように折りたたむ。 */}
            <details className={styles.result} open={job.id === newestResult}><summary>{t('成果を開く')}</summary><NoahResultText text={job.result.text} /></details>
            <details className={styles.result}><summary>{t('頼んだ内容')}</summary><p className={styles.prompt}>{job.prompt}</p></details>
          </> : <pre>{job.result.text}</pre>}<p className={styles.note}>{t('Agentから受け取った内容です。利用前に確認してください。')}</p></>}
          {personal && job.state === 'returned' && state.connection?.state === 'connected' && <button
            type="button" disabled={pending} onClick={() => promptRef.current?.focus()}>{t('同じAgentに別の仕事を頼む')}</button>}
          {job.state === 'returned' && !personal && !consultation && <NoahWorkspacePanel ownerScope={state.ownerScope} source={{id:job.id,revision:job.revision,files:job.files}} />}
          {job.error && <p role="alert">{t(job.error)}</p>}
          {!!job.files?.length && <div className={styles.files}>{job.files.map(file => <button key={file.name} onClick={() => download(file)}>{t('{name}を保存',{name:file.name})}</button>)}</div>}
          {active(job) && <p className={styles.note}>{t('端末がオフラインでも、画面を閉じても、クラウドで続きます。進み具合と成果は、つながっている時に見られます。')}</p>}
          {job.usage && <p className={styles.note}>{t('使った量: モデル {calls} 回・{neurons} ニューロン（無料の枠の中。有料プランの値段なら 約 {yen} 円）', { calls: job.calls, neurons: job.usage.neurons.toLocaleString(locale), yen: noahCloudListYen(job.usage) })}
            {' · '}{t('入力 {input}・出力 {output} トークン', { input: job.usage.inputTokens.toLocaleString(locale), output: job.usage.outputTokens.toLocaleString(locale) })}</p>}
        </article>)}</div>}
      </>}
    </>}
  </section>;
}
