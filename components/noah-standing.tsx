'use client';
/**
 * 続けて任せる Agent（作業票 290・仕様書 8.1）。自分用 Agent の画面の、つながっている時の入力欄の下に置く。
 * 開いていない時（GET が { open: false }）と、読み込み中は、HTML に何も足さない。
 * 変える操作は、全部 POST（同じ Noah から・OWNER_SCOPE_HEADER・JSON）。知らせの本文と記憶の文は、画面に出すだけ。
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_STANDING_CONFIRM, NOAH_STANDING_EVERY, NOAH_STANDING_LIMITS, type NoahStandingDigestBody } from '@/lib/noah-standing-contract';
import { useNoahLocale } from './noah-locale';
import { noahPanelRunFromStanding, noahPanelRunStarted } from '@/lib/noah-work-panels';
import { NoahWorkPanels } from './noah-work-panels';
import { noteStandingFlag } from './noah-standing-pump';
import NoahHands from './noah-hands';
import styles from './noah-standing.module.css';

export type StandingAgent = {
  agentId: string; name: string; state: 'on' | 'paused' | 'attention'; reason: string | null; revision: number;
  running: boolean; runsToday: number; dailyRuns: number; timeZone: string;
  schedule: { id: string; dueAt: number; everyMs: number; untilAt: number | null; request: string; state: string } | null;
  followUps: { id: string; dueAt: number; note: string; revision: number }[];
  unread: number;
  /** 「見ない時は止めて」を選んだか（初めは切）。 */
  pauseWhenUnseen?: boolean;
  /** 本人が書いた大きい目標（書いていない時は無い）。 */
  goal?: string;
  /** 最後の回に新しい事が無かった時の、その時刻。 */
  quietAt?: number;
  /** 「稼ぐ」の目的を持つ Agent だけ。その目的の、依頼の文。 */
  earnRequest?: string;
};
export type StandingMessage = {
  id: string; agentId: string; kind: 'report' | 'ask' | 'notice'; code: string | null; title: string; body: string;
  question: string | null; choices: string[]; answer: string | null; state: string; revision: number; createdAt: number; askExpiresAt: number | null;
  /** 前の知らせの id（続きの時だけ）。 */
  follows?: string | null;
  /** 月 1 回のまとめの中身（code が digest の時だけ。無い項目は出さない）。 */
  digest?: NoahStandingDigestBody;
};
type StandingMemory = { path: string; text?: string; items?: { title?: string; at?: number }[]; writtenBy: string; confirmed: boolean; updatedAt: number };
export type StandingView = {
  open: true; ownerScope: string; closedRuns: boolean;
  limits: { dailyRunsDefault: number; dailyRunsMax: number; agentsPerOwner: number; requestChars: number; ownerNotesChars: number; answerChars: number };
  agents: StandingAgent[]; messages: StandingMessage[]; memory?: StandingMemory[];
  /** 送った操作の結果。earnReleased は、依頼の文が変わって、「稼ぐ」の目的から外れた時。 */
  result?: { earnReleased?: boolean };
};

/** 理由と知らせの符号（仕様書 8.4）を、日本語の元の文にする。画面は t() で、その言葉の文にする。ここ 1 か所だけで決める。
 * closedRuns は、端末を閉じていても続く人か（StandingView の closedRuns）。渡さない時は「Noah を開くと続きます」と言う（どちらの人にも、うそにならない）。 */
export function standingCodeText(code: string | null | undefined, closedRuns = false): string | null {
  switch (code) {
    case 'owner': return '止めています。';
    case 'stopped': return 'やめました。記憶と知らせは残っています。';
    case 'failures': case 'paused:failures': return '3 回続けて失敗したので、止めました。';
    case 'idle': case 'paused:idle': return '30 日開かれなかったので、止めました。';
    case 'authorize': case 'attention:authorize': return '任せ方の設定が変わりました。確かめて、再開してください。';
    case 'connection': case 'attention:connection': return '接続が切れています。接続し直して、再開してください。';
    case 'version': case 'attention:version': return 'Agent の版が変わりました。確かめて、再開してください。';
    case 'agent-missing': case 'attention:agent-missing': return 'この Agent が見つかりません。';
    case 'trial': case 'attention:trial': return '初回の仕事の実行枠を使い切りました。売上の確認の後に、続けられます。';
    case 'quota': return '今日の枠を使い切りました。明日続きます。';
    case 'quota-all': return '今日はみんなの分の枠を使い切りました。次は明日 9 時ごろ';
    case 'earn:full': return closedRuns ? '今は始められませんでした。明日、続きます。' : '今は始められませんでした。明日、Noah を開くと続きます。';
    case 'earn:expired': return '1 日たっても始められなかったので、この回は取り消しました。もう一度「稼ぎたい」と送ると、また順番を待ちます。';
    case 'earn:expired-closed': return '1 日たっても始められなかったので、この回は取り消しました。';
    case 'earn:failed': return 'うまくいかなかったので、この回は終わりにしました。もう一度「稼ぎたい」と送ると、また順番を待ちます。';
    case 'earn:failed-closed': return 'うまくいかなかったので、この回は終わりにしました。';
    case 'earn:reached': return 'ここまでできました。続きは、あなたの一言を待っています。';
    case 'unknown-run': return '1 回、結果を確かめられませんでした。送り直していません。「今すぐ動かす」で動かせます。';
    case 'ask-expired': return '答えが無かったので、質問を取り消しました。';
    case 'expired': return '待っていた仕事が 24 時間のうちに始まらなかったので、取り消しました。「今すぐ動かす」で動かせます。';
    case 'trial-ended': return '最初の入金を確かめたので、試しの期間が終わりました。これからは、Noah を開いている間だけ進みます。';
    case 'digest': return 'しばらく開かれていないので、月 1 回のまとめで知らせます。';
    case 'too-large': return '設計と記憶が長すぎて、動かせませんでした。本人の決まりを短くしてください。';
    case 'hands:document': return '登録エージェントに、本人確認の書類まで渡す登録を頼みました。';
    case 'hands:proposal': return '応募の文ができました。募集の頁を開いて、送ってください。';
    case 'hands:choose': return '応募の文の採点が割れました。上の 3 つから 1 つ選んでください。';
    case 'hands:nochoice': return '応募の文が、送る前の確かめを通りませんでした。この応募は送っていません。';
    case 'hands:brake': return '同じ相手で失敗か結果不明が続いたので、その相手への手を止めました。';
    case 'hands:needs-user': return '登録に、本人の確かめが要ります。手の記録の「登録の続きを開く」から進めてください。';
    case 'hands:mandate': return '委任状の期限が切れたか、文が新しくなったので、手を止めています。続ける時は、委任状に同意し直してください。';
    case 'hands:trust': return '任せ方を読めなかったので、手を止めました。手の記録を見てください。';
    case 'venue:check': return '売り場への登録の結果が分かりません。もう一度は頼んでいません。売り場を開いて、登録が済んでいるか確かめてください。';
    case 'hands:ask': return '聞かずに進められない手を見送りました。手の記録を見てください。範囲を広げる時は、委任状を出し直してください。';
    case 'hands:mandate-soon': return '委任状の期限が近づいています。続ける時は、委任状の「期限を延ばす」を 1 回押してください。';
    case 'hands:mandate-expired': return '委任状の期限が切れたので、手を止めました。続ける時は、委任状の「期限を延ばす」を 1 回押してください。';
    case 'hands:mandate-soon-reagree': return '委任状の期限が近づいています。続ける時は、委任状を読み直して、もう一度同意してください。';
    case 'hands:mandate-reagree': return '委任状の文が新しくなったので、手を止めました。続ける時は、委任状を読み直して、もう一度同意してください。';
    case 'hands:mandate-expired-reagree': return '委任状の期限が切れたので、手を止めました。続ける時は、委任状を読み直して、もう一度同意してください。';
    case 'hands:after': return 'あなたが送る返信か納品があります。「続けて任せる」の中の一覧を見てください。';
    case 'hands:sent': return '委任状の範囲の中で、返信か納品を Noah が送りました。手の記録を見てください。';
    case 'hands:unsure': return '送った返信か納品が、相手に届いたかを確かめられませんでした。送り直していません。手の記録を見て、売り場の頁で確かめてください。';
    case 'hands:acceptance': return '合格の条件を機械で読めないので、納められません。条件を直すか、あなたが確かめて納めてください。';
    default: return null;
  }
}
/** Agent の今の様子の、短い札。 */
export function standingStateLabel(agent: Pick<StandingAgent, 'state' | 'reason'>): string {
  if (agent.state === 'on') return '続けています';
  if (agent.state === 'attention') return '確かめが要ります';
  return agent.reason === 'stopped' ? 'やめました' : '止めています';
}
/** 予定の時刻（分まで）。少し後ろへずらして始めるので、画面では「ごろ」を付ける。 */
export const standingAround = (ms: number, locale: string) => new Date(ms).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
/** 答えを待っている質問か（期限の前で、まだ答えていない）。 */
export const standingAskOpen = (message: StandingMessage) =>
  message.kind === 'ask' && (message.state === 'new' || message.state === 'read') && (message.askExpiresAt ?? 0) > Date.now();

/**
 * 成果の知らせ（report）を、話ごとにまとめる。1 つの話は、最初の知らせと、その続き（古い順）。新しい動きがあった話が先。
 * 続きにするのは、同じ Agent の知らせを指している時だけ。前の知らせが一覧に無い時は、その知らせから話を始める。
 */
export function standingThreads(messages: StandingMessage[]): StandingMessage[][] {
  const reports = messages.filter(message => message.kind === 'report' && message.state !== 'dropped').reverse().sort((a, b) => a.createdAt - b.createdAt);
  const threads = new Map<string, StandingMessage[]>();
  for (const message of reports) {
    // 古い順に見るので、指している先は、もう話に入っている（後の知らせや自分を指していても、続きにはならない）。
    const before = message.follows ? threads.get(message.follows) : undefined;
    const thread = before && before[0].agentId === message.agentId ? before : [];
    thread.push(message);
    threads.set(message.id, thread);
  }
  return [...new Set(threads.values())].sort((a, b) => b[b.length - 1].createdAt - a[a.length - 1].createdAt);
}

function isStandingView(value: unknown): value is StandingView {
  const view = value as Partial<StandingView> | null;
  return view?.open === true && typeof view.ownerScope === 'string' && view.ownerScope.length > 0 &&
    Array.isArray(view.agents) && Array.isArray(view.messages);
}

class StandingCapacityRefusal extends Error {}

/** /api/noah/standing へ POST する（同じ Noah から・OWNER_SCOPE_HEADER・JSON）。返すのは、GET と同じ形の今の状態。 */
export async function postStanding(ownerScope: string, body: Record<string, unknown>): Promise<StandingView> {
  const response = await fetch('/api/noah/standing', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const value = await response.json().catch(() => null) as { ownerScope?: string; error?: string; code?: string; accepted?: boolean; retryAt?: number | null } | null;
  if (!response.ok) {
    const message = value?.error || '続けて任せる設定を保存できません。';
    if (body.action === 'enable' && response.status === 409 && value?.code === 'standing_capacity' &&
        value.accepted === false && value.retryAt === null && value.ownerScope === ownerScope) throw new StandingCapacityRefusal(message);
    throw Error(message);
  }
  if (!isStandingView(value)) throw Error('操作の結果を確認できませんでした。');
  if (value.ownerScope !== ownerScope) throw Error('アカウントが変わりました。読み直してください。');
  return value;
}
/** GET で今の状態を読む（何も変えない）。開いていない・読めない時は null。 */
export async function readStanding(url: string): Promise<StandingView | null> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const value: unknown = await response.json().catch(() => null);
  return response.ok && isStandingView(value) ? value : null;
}

/** 1 つの質問（ask）。選択肢のボタン（無い時は入力欄）と「答える」。 */
export function StandingAsk({ message, answerChars, busy, onAnswer }: { message: StandingMessage; answerChars: number; busy: boolean; onAnswer: (message: StandingMessage, answer: string) => Promise<boolean> }) {
  const { t } = useNoahLocale();
  const [answer, setAnswer] = useState('');
  const open = standingAskOpen(message);
  return <div className={styles.ask} data-standing-ask={message.id}>
    <p className={styles.question}>{message.question}</p>
    {open ? <form onSubmit={event => { event.preventDefault(); if (answer.trim()) void onAnswer(message, answer).then(done => { if (done) setAnswer(''); }); }}>
      {message.choices.length ? <fieldset className={styles.choices}><legend>{t('選択肢')}</legend>
        {message.choices.map(choice => <button key={choice} type="button" aria-pressed={answer === choice} disabled={busy} onClick={() => setAnswer(choice)}>{choice}</button>)}
      </fieldset> : <label>{t('答えを書く')}<input value={answer} maxLength={answerChars} disabled={busy} onChange={event => setAnswer(event.target.value)} /></label>}
      <button type="submit" disabled={busy || !answer.trim()}>{t('答える')}</button>
    </form> : message.state === 'answered' && message.answer !== null
      ? <p className={styles.note}>{t('答え: {answer}', { answer: message.answer })}</p>
      : message.state === 'expired' ? <p className={styles.note}>{t(standingCodeText('ask-expired')!)}</p> : null}
  </div>;
}

/** 月 1 回のまとめの中身。取れなかった項目は、行ごと出さない。 */
function StandingDigest({ digest }: { digest: NoahStandingDigestBody }) {
  const { t, locale } = useNoahLocale();
  return <div data-standing-digest="">
    {digest.runs !== undefined && <p>{t('進めた回数: {n} 回', { n: digest.runs.toLocaleString(locale) })}</p>}
    {digest.incomeYen !== undefined && <p>{t('あなたの確かめた入金: {yen} 円', { yen: digest.incomeYen.toLocaleString(locale) })}</p>}
    {!!digest.venues?.length && <p>{t('止まっている売り場: {names}', { names: digest.venues.join(', ') })}</p>}
    {digest.permitUntil !== undefined && <p>{t('委任状の期限: {date}', { date: new Date(digest.permitUntil).toLocaleDateString(locale) })}</p>}
  </div>;
}

/** 知らせ 1 件（report は題名と本文。notice は符号の文。ask は StandingAsk）。 */
export function StandingMessageItem({ message, answerChars, busy, closedRuns, onAnswer }: { message: StandingMessage; answerChars: number; busy: boolean; closedRuns?: boolean; onAnswer: (message: StandingMessage, answer: string) => Promise<boolean> }) {
  const { t, locale } = useNoahLocale();
  const text = standingCodeText(message.code, closedRuns);
  return <article className={styles.message} data-standing-kind={message.kind} data-standing-state={message.state}>
    <small className={styles.note}>{new Date(message.createdAt).toLocaleString(locale)}</small>
    {message.kind === 'ask' ? <StandingAsk message={message} answerChars={answerChars} busy={busy} onAnswer={onAnswer} />
      : message.kind === 'notice' ? <><p>{text ? t(text) : message.title}</p>{message.digest && <StandingDigest digest={message.digest} />}</>
      : <>{message.title && <strong>{message.title}</strong>}{message.body && <p className={styles.body}>{message.body}</p>}</>}
  </article>;
}

const EVERY_LABEL: Record<number, string> = { 0: '1回だけ', 3_600_000: '1時間ごと', 86_400_000: '毎日', 604_800_000: '毎週' };

export default function NoahStanding({ personalAgentId, connectionId, agentName, prompt = '', blocked = false, expectedOwnerScope }: { personalAgentId: string; connectionId: string; expectedOwnerScope?: string; /** 記録が届く前のコマの姿を、記録のコマと同じにするための名前。 */ agentName?: string; prompt?: string; blocked?: boolean }) {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<StandingView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  // 毎回の依頼は、本人が書き換えるまで、上の入力欄の文に合わせる（null の間）。
  const [request, setRequest] = useState<string | null>(null), [first, setFirst] = useState(''), [every, setEvery] = useState<number>(86_400_000);
  const [daily, setDaily] = useState<number | null>(null), [untilMode, setUntilMode] = useState<'never' | 'date'>('never'), [until, setUntil] = useState('');
  const [consent, setConsent] = useState('');
  // 大きい目標。本人が書き換えるまで、保存してある文を出す（null の間）。
  const [goal, setGoal] = useState<string | null>(null);
  // 「始める」「今すぐ動かす」を押してから、返事が届くまでの間だけ true（R-eve-work-panels-10）。
  const [starting, setStarting] = useState(false);
  const [memory, setMemory] = useState<StandingMemory[] | null>(null), [notes, setNotes] = useState<string | null>(null);
  const generation = useRef(0), readSent = useRef(false), command = useRef<string | null>(null);
  const endpoint = useMemo(() => '/api/noah/standing?' + new URLSearchParams({ personalAgentId }), [personalAgentId]);

  const read = useCallback(async () => {
    const n = ++generation.current;
    try {
      const value = await readStanding(endpoint);
      if (n !== generation.current) return;
      if (!value || (expectedOwnerScope && value.ownerScope !== expectedOwnerScope)) { setView(null); return; }
      setView(value);
      noteStandingFlag(value, false);
      // 開いた時に 1 回だけ「読んだ」を送る（GET は何も変えないので、POST で送る。失敗しても画面は止めない）。
      if (readSent.current || !value.agents.some(item => item.agentId === personalAgentId)) return;
      readSent.current = true;
      const after = await postStanding(value.ownerScope, { action: 'read', agentId: personalAgentId }).catch(() => null);
      if (after && n === generation.current) setView(after);
    } catch {
      // 読めない時は、開いているか分からないので、何も出さない（前に読めていた時は、その状態を残す）。
    }
  }, [endpoint, personalAgentId, expectedOwnerScope]);
  useEffect(() => {
    const id = setTimeout(() => void read(), 0);
    return () => { clearTimeout(id); generation.current += 1; };
  }, [read]);

  const requestText = request ?? prompt;
  const currentRequest = useRef<{ read: typeof read } | null>(null);
  useLayoutEffect(() => {
    currentRequest.current = { read };
    return () => { currentRequest.current = null; };
  }, [read, view?.ownerScope, connectionId, requestText, first, every, daily, untilMode, until, goal]);

  async function act(body: Record<string, unknown>): Promise<boolean> {
    if (!view || pending || (expectedOwnerScope && view.ownerScope !== expectedOwnerScope)) return false;
    const submitted = currentRequest.current, startedAt = generation.current;
    const stillCurrent = () => submitted !== null && submitted === currentRequest.current && startedAt === generation.current;
    setPending(true); setError('');
    setStarting(body.action === 'enable' || body.action === 'runNow');
    try {
      const value = await postStanding(view.ownerScope, body);
      if (!stillCurrent()) {
        void currentRequest.current?.read();
        return false;
      }
      ++generation.current;
      setView(value);
      noteStandingFlag(value, false);
      return true;
    } catch (e) {
      const current = stillCurrent();
      if (current) setError(e instanceof Error ? e.message : '続けて任せる設定を保存できません。');
      if (!current || !(e instanceof StandingCapacityRefusal)) void currentRequest.current?.read();
      return false;
    } finally { setPending(false); setStarting(false); }
  }
  const loadMemory = useCallback(async () => {
    try {
      const value = await readStanding(endpoint + '&memory=1');
      if (!value) return;
      setMemory(value.memory ?? []);
      setNotes(value.memory?.find(item => item.path === 'owner-notes')?.text ?? '');
    } catch { setError('Agent が覚えている事を読めません。'); }
  }, [endpoint]);
  async function memoryAct(body: Record<string, unknown>) {
    if (await act(body)) await loadMemory();
  }

  const agent = view?.agents.find(item => item.agentId === personalAgentId);

  if (!view || (expectedOwnerScope && view.ownerScope !== expectedOwnerScope)) return null;
  const limits = view.limits;
  const startName = agent?.name ?? agentName;
  const startedRun = starting ? noahPanelRunStarted(startName ? { id: personalAgentId, name: startName } : null) : null;
  const entrusted = agent && !(agent.state === 'paused' && agent.reason === 'stopped') ? agent : null;
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const goalText = goal ?? agent?.goal ?? '', goalValue = goalText.replace(/[\t\n]/gu, ' ').trim();
  const dailyRuns = daily ?? limits.dailyRunsDefault;
  const firstAt = first ? new Date(first).getTime() : NaN;
  const untilAt = untilMode === 'date' && until ? new Date(until + 'T23:59:59').getTime() : null;
  const formReady = !!requestText.trim() && Array.from(requestText).length <= limits.requestChars && Number.isFinite(firstAt)
    && Number.isInteger(dailyRuns) && dailyRuns >= 1 && dailyRuns <= limits.dailyRunsMax
    && (untilMode === 'never' || (untilAt !== null && Number.isFinite(untilAt) && untilAt > firstAt));
  const consentKey = JSON.stringify([goalText, requestText, first, every, dailyRuns, untilMode, until, view.ownerScope, connectionId]);
  const confirmed = consent === consentKey;
  const time = (ms: number) => new Date(ms).toLocaleString(locale);
  const messages = view.messages.filter(message => message.agentId === personalAgentId).slice(0, 5);
  const answer = (message: StandingMessage, value: string) => act({ action: 'answer', messageId: message.id, revision: message.revision, answer: value });
  const reasonText = entrusted && entrusted.reason !== 'owner' ? standingCodeText(entrusted.reason) : null;
  const memoryOf = (prefix: string) => (memory ?? []).filter(item => item.path.startsWith(prefix));
  const lastResult = memory?.find(item => item.path === 'last-result'), reported = memory?.find(item => item.path === 'reported');

  return <section className={styles.panel} aria-labelledby="noah-standing-title" data-noah-standing="">
    <h3 id="noah-standing-title">{t('続けて任せる')}</h3>
    <p className={styles.note}>{t(view.closedRuns ? '閉じても続きます。' : 'Noah を開いている間だけ進みます。閉じている間の分は、次に開いた時に 1 回にまとめます。')}</p>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {view.result?.earnReleased && <p className={styles.note} data-standing-earn="">{t('依頼が変わったので、稼ぐ目的から外れました。')}</p>}
    {!entrusted ? <form onSubmit={event => {
      event.preventDefault();
      if (!confirmed || !formReady || blocked) return;
      void act({ action: 'enable', agentId: personalAgentId, confirm: NOAH_STANDING_CONFIRM, connectionId, request: requestText, firstAt, everyMs: every, untilAt, dailyRuns, timeZone: zone, ...(goalValue !== (agent?.goal ?? '') ? { goal: goalValue } : {}) })
        .then(done => { if (done) { setConsent(''); setGoal(null); } });
    }}>
      {agent?.reason === 'stopped' && <p className={styles.note}>{t(standingCodeText('stopped')!)}</p>}
      <label>{t('大きい目標（1 文）')}<input value={goalText} maxLength={NOAH_STANDING_LIMITS.goalChars} disabled={pending}
        onChange={event => { setGoal(event.target.value); setConsent(''); }} /></label>
      <p className={styles.note}>{t('毎回、最初に Agent へ渡します。変えられるのは、あなただけです。')}</p>
      <label>{t('毎回の依頼')}<textarea value={requestText} rows={4} maxLength={limits.requestChars} disabled={pending}
        onChange={event => { setRequest(event.target.value); setConsent(''); }} /></label>
      <label>{t('最初の時刻（{zone}）', { zone })}<input type="datetime-local" value={first} required disabled={pending}
        onChange={event => { setFirst(event.target.value); setConsent(''); }} /></label>
      <label>{t('くり返し')}<select value={every} disabled={pending} onChange={event => { setEvery(Number(event.target.value)); setConsent(''); }}>
        {NOAH_STANDING_EVERY.map(ms => <option key={ms} value={ms}>{t(EVERY_LABEL[ms])}</option>)}
      </select></label>
      <label>{t('1 日の上限（回）')}<input type="number" min={1} max={limits.dailyRunsMax} value={dailyRuns} disabled={pending}
        onChange={event => { setDaily(Number(event.target.value)); setConsent(''); }} /></label>
      <label>{t('いつまで')}<select value={untilMode} disabled={pending} onChange={event => { setUntilMode(event.target.value === 'date' ? 'date' : 'never'); setConsent(''); }}>
        <option value="never">{t('止めるまで')}</option>
        <option value="date">{t('日付を決める')}</option>
      </select></label>
      {untilMode === 'date' && <label>{t('最後の日')}<input type="date" value={until} required disabled={pending}
        onChange={event => { setUntil(event.target.value); setConsent(''); }} /></label>}
      <label className={styles.check}><input type="checkbox" checked={confirmed} disabled={pending}
        onChange={event => setConsent(event.target.checked ? consentKey : '')} />{t('依頼・間隔・上限を確かめました。')}</label>
      {agent?.earnRequest !== undefined && agent.earnRequest !== requestText && <p className={styles.note} data-standing-earn="">{t('この依頼で始めると、稼ぐ目的から外れます。')}</p>}
      <button type="submit" disabled={!confirmed || !formReady || pending || blocked}>{t('始める')}</button>
      {startedRun && <NoahWorkPanels run={startedRun} />}
    </form> : <div className={styles.status} data-standing-state={entrusted.state}>
      {[startedRun ?? noahPanelRunFromStanding(entrusted, view.messages.some(message => message.agentId === personalAgentId && standingAskOpen(message)))]
        .map(run => run && <NoahWorkPanels key="panels" run={run} />)}
      {entrusted.state === 'on' ? <p>{entrusted.schedule?.state === 'active'
        ? t('続けています。次は {time} ごろ。今日 {n}／{max} 回', { time: standingAround(entrusted.schedule.dueAt, locale), n: entrusted.runsToday.toLocaleString(locale), max: entrusted.dailyRuns.toLocaleString(locale) })
        : t('続けています。今日 {n}／{max} 回', { n: entrusted.runsToday.toLocaleString(locale), max: entrusted.dailyRuns.toLocaleString(locale) })}</p>
        : <p><strong>{t(entrusted.state === 'attention' ? '確かめが要ります' : '止めています')}</strong></p>}
      {entrusted.state !== 'on' && reasonText && <p>{t(reasonText)}</p>}
      <div className={styles.actions}>
        {entrusted.state === 'on' ? <>
          <button type="button" disabled={pending || blocked} onClick={() => {
            command.current ??= crypto.randomUUID();
            void act({ action: 'runNow', agentId: personalAgentId, commandId: command.current }).then(done => { if (done) command.current = null; });
          }}>{t('今すぐ動かす')}</button>
          <button type="button" disabled={pending} onClick={() => void act({ action: 'pause', agentId: personalAgentId, revision: entrusted.revision })}>{t('止める')}</button>
        </> : <>
          <button type="button" disabled={pending || blocked || entrusted.reason === 'agent-missing'} onClick={() => void act({ action: 'resume', agentId: personalAgentId, revision: entrusted.revision, confirm: NOAH_STANDING_CONFIRM })}>{t('再開する')}</button>
          {entrusted.state === 'paused' && <button type="button" disabled={pending} onClick={() => void act({ action: 'stop', agentId: personalAgentId, revision: entrusted.revision })}>{t('この Agent をやめる')}</button>}
        </>}
      </div>
      <label className={styles.check}><input type="checkbox" checked={entrusted.pauseWhenUnseen === true} disabled={pending} data-standing-unseen=""
        onChange={event => void act({ action: 'pauseWhenUnseen', agentId: personalAgentId, on: event.target.checked })} />{t('見ない時は止めて（30 日開かない時）')}</label>
      <p className={styles.note}>{t('切ってある時は、止めずに、月 1 回のまとめで知らせます。')}</p>
      {entrusted.followUps.map(timer => <div className={styles.actions} key={timer.id} data-standing-timer={timer.id}>
        <p>{t('あとで確かめる: {time} {note}', { time: time(timer.dueAt), note: timer.note })}</p>
        <button type="button" disabled={pending} onClick={() => void act({ action: 'cancelTimer', timerId: timer.id, revision: timer.revision })}>{t('取り消す')}</button>
      </div>)}
    </div>}
    <NoahHands personalAgentId={personalAgentId} />
    {!!messages.length && <div className={styles.messages} aria-live="polite">
      <h4>{t('知らせ')}</h4>
      {messages.map(message => <StandingMessageItem key={message.id} message={message} answerChars={limits.answerChars} busy={pending} closedRuns={view.closedRuns} onAnswer={answer} />)}
    </div>}
    {agent && <details className={styles.memory} onToggle={event => { if (event.currentTarget.open && memory === null) void loadMemory(); }}>
      <summary>{t('Agent が覚えている事')}</summary>
      {memory === null ? null : <>
        {entrusted && <form onSubmit={event => { event.preventDefault(); void act({ action: 'goal', agentId: personalAgentId, goal: goalValue }).then(done => { if (done) { setGoal(null); void loadMemory(); } }); }}>
          <label>{t('大きい目標（1 文）')}<input value={goalText} maxLength={NOAH_STANDING_LIMITS.goalChars} disabled={pending} onChange={event => setGoal(event.target.value)} /></label>
          <button type="submit" disabled={pending || goalValue === (agent.goal ?? '')}>{t('保存する')}</button>
        </form>}
        <form onSubmit={event => { event.preventDefault(); void memoryAct({ action: 'ownerNotes', agentId: personalAgentId, text: notes ?? '' }); }}>
          <label>{t('本人の決まり')}<textarea value={notes ?? ''} rows={3} maxLength={limits.ownerNotesChars} disabled={pending} onChange={event => setNotes(event.target.value)} /></label>
          <button type="submit" disabled={pending || Array.from(notes ?? '').length > limits.ownerNotesChars}>{t('保存する')}</button>
        </form>
        {!!memoryOf('progress/').length && <><h5>{t('進み具合')}</h5>{memoryOf('progress/').map(item => <div className={styles.item} key={item.path}>
          <p className={styles.body}>{item.text}</p>
          <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'forget', agentId: personalAgentId, path: item.path })}>{t('消す')}</button>
        </div>)}</>}
        {!!memoryOf('notes/').length && <><h5>{t('本人についての覚え書き')}</h5>{memoryOf('notes/').map(item => <div className={styles.item} key={item.path} data-standing-note={item.confirmed ? 'confirmed' : 'waiting'}>
          <p className={styles.body}>{item.text}</p>
          <div className={styles.actions}>
            {!item.confirmed && <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'confirmNote', agentId: personalAgentId, path: item.path })}>{t('覚えてよい')}</button>}
            <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'forget', agentId: personalAgentId, path: item.path })}>{t('消す')}</button>
          </div>
        </div>)}</>}
        {lastResult?.text && <><h5>{t('前の回の成果')}</h5><div className={styles.item}>
          <p className={styles.body}>{lastResult.text}</p>
          <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'forget', agentId: personalAgentId, path: 'last-result' })}>{t('消す')}</button>
        </div></>}
        {reported && <><h5>{t('もう伝えた事')}</h5><div className={styles.item}>
          <ul>{(reported.items ?? []).map((item, index) => <li key={index}>{item.title}</li>)}</ul>
          <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'forget', agentId: personalAgentId, path: 'reported' })}>{t('消す')}</button>
        </div></>}
        {memory.length ? <button type="button" disabled={pending} onClick={() => void memoryAct({ action: 'forget', agentId: personalAgentId })}>{t('全部消す')}</button>
          : <p className={styles.note}>{t('まだ何も覚えていません。')}</p>}
      </>}
    </details>}
  </section>;
}
