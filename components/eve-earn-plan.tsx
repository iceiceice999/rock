'use client';
/**
 * 「稼ぎたい」の一言への答え（W-eve-earn-phrase-2・3・4）。願いの答えの所（noah-wish-home.tsx）と、Eve の相談（noah-engineering-eve.tsx）が、同じ部品を出す。
 * 受け取るのは GET /api/eve/earn の答えだけ。登録情報の中身は、ここへ来ない。
 * 答えに運転の様子（earn）が付いている時だけ、「稼ぐ」の Agent（続けて任せる Agent。1 人 1 つ）を起こす（POST /api/noah/standing の操作 earn）。
 * 付いていない時は、今までと同じく、選び出しを出すだけ。押しても・送っても、応募・公開・登録・支払いは起きない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { EveEarnAgentView, EveEarnResult } from '@/lib/eve-earn-agent';
import type { EveEarnRun, EveEarnSheetView, EveEarnView } from '@/lib/eve-earn-api';
import type { EarnButtonTurn, EarnButtonView } from '@/lib/eve-earn-button-flow';
import type { EveEarnNeed, EveEarnOption, EveEarnSend, EveEarnStop, EveEarnStopWhy } from '@/lib/eve-earn-plan';
import { EVE_INVENT_RESULTS } from '@/lib/eve-invent-result';
import { noahCharacterOf } from '@/lib/noah-character';
import { NOAH_CLOUD_ACTIVITY_HREF, NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import EveInvent from './eve-invent';
import NoahCharacterTile from './noah-character';
import NoahDepositMatch from './noah-deposit-match';
import { useNoahLocale } from './noah-locale';
import { noteStandingFlag } from './noah-standing-pump';
import wish from './noah-wish.module.css';
import styles from './eve-earn-plan.module.css';

/** pick は、読んだ時の 1 問の答え（読み直す時に、同じ選び出しになるように持つ）。 */
type ButtonViewEnvelope = {
  /** The button flow is deliberately optional so the closed/preview path stays byte-compatible. */
  buttonAvailable?: boolean;
  button?: unknown;
  buttonView?: unknown;
  earnButton?: unknown;
};
type OpenView = Extract<EveEarnView, { open: true }> & ButtonViewEnvelope & { readAt: number; pick?: string | null };

function isEarnButtonView(value: unknown): value is EarnButtonView {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EarnButtonView>;
  return candidate.open === true && (candidate.state === 'setup' || candidate.state === 'running' || candidate.state === 'stopped')
    && typeof candidate.sheet === 'object' && candidate.sheet !== null && Array.isArray(candidate.active) && Array.isArray(candidate.turns);
}

/** The server may expose the new view as `button`, while fixtures and older adapters may use a direct view. */
function buttonOf(view: OpenView): EarnButtonView | null {
  if (view.buttonAvailable !== true) return null;
  const direct = [view.button, view.buttonView, view.earnButton].find(isEarnButtonView);
  return direct ?? (isEarnButtonView(view) ? view : null);
}
/**
 * closed は、この人には動かせない時（続けて任せる仕組みが閉じた・その人に開いていない）。文は出さない。
 * signin は、続けて任せる口が本人を確かめられない時（401。eSIM の印だけの人は、まだこの口を使えない）。slow は、用意が、決めた回数の送り直しで終わらなかった時。
 * quota は、ブラウザだけの本人の、全員で 1 日の上限に当たった時（429。lib/noah-browser-quota.ts。数は UTC の 0 時に戻る）。
 */
type Note = EveEarnResult | 'error' | 'closed' | 'signin' | 'slow' | 'quota';
type Sent = { note: Note | null; next: OpenView | null };
const NEED_LABELS: Record<EveEarnNeed, string> = { email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座', identity: '本人確認書類' };
const SEND_LABELS: Record<EveEarnSend, string> = {
  owner: '応募は、あなたが送ります（Eve は文を作ります）。',
  consent: '同意すると、あなたの端末が送ります。同意が無ければ、あなたが送ります。',
  confirm: '応募は、あなたが 1 件ずつ確かめて、押すと送ります。',
};
const STOP_LABELS: Record<EveEarnStopWhy, string> = { yours: 'あなたがする所です。', gap: 'まだ Eve ができません。', outside: 'あなたが許すまで、進めません。' };
const ACCEPTED = '受け付けました。順番が来たら、作り始めます。', BLOCKED = '任せ方の設定で、続けて任せられません。設定を変えると、始められます。';
const NOTES: Partial<Record<Note, string>> = {
  started: ACCEPTED, woken: ACCEPTED, resumed: ACCEPTED, same: '今日の分は、もう受け取りました。',
  connecting: '始める用意をしています。少し待ってください。',
  switched: '次の回から、替えた物を作ります。前の試作は、そのまま残ります。',
  confirm: BLOCKED, denied: BLOCKED,
  full: '任せている Agent の数が上限です。1 つやめると、始められます。',
  crowded: '今は、続けて任せられる人の数がいっぱいです。',
  other: 'この Agent は、あなたの別の依頼で動いています。',
  error: '今は始められませんでした。少し後で、もう一度送ってください。',
  signin: 'サインインすると、始められます。',
  slow: '用意に時間がかかっています。少し後で、もう一度始めてください。',
  quota: '今日は、ブラウザだけで使う人の受け付けが、上限になりました。日本時間の 9 時を過ぎてから、もう一度送ってください。',
};
/** 止まっている所で「また始める」を押して、できなかった時の文。止まっている 1 行に足して出す。受け付けた時の文は、止まっている間は出さない。 */
const HALTED_NOTES: Partial<Record<Note, string>> = {
  confirm: NOTES.confirm, denied: NOTES.denied, full: NOTES.full, crowded: NOTES.crowded, connecting: NOTES.connecting, slow: NOTES.slow, signin: NOTES.signin, error: NOTES.error, quota: NOTES.quota,
  none: '今は、始められる稼ぎ方が見つかりませんでした。',
  consent: '登録情報の再利用が止まっています。使ってよい時は、登録情報の画面で同意してください。',
  closed: '今は、始められません。',
  paused: '様子が変わっていたので、始めませんでした。確かめてから、もう一度押してください。',
};
/** 運転の記録が、この時間より古い時は「下書きを作っています」と言わない（続けて任せる仕組みは、15 分で実行を打ち切る）。 */
const RUN_FRESH_MS = 30 * 60_000;
/** 動かす場所の用意を待って、同じ番号でもう一度送る間隔と回数（候補）。 */
const CONNECT_RETRY_MS = 3_000, CONNECT_RETRIES = 5;
/** 実行中の間、様子を読み直す間隔と回数（候補）。初めの 2 分は短く、その後は間をあける。合わせて 17 分で、実行を打ち切る 15 分より長い。 */
const RUN_POLL_MS = 15_000, RUN_POLLS = 8, RUN_SLOW_POLL_MS = 60_000, RUN_SLOW_POLLS = 15;
/** 「また始める」を受け付けた後の様子が読めなかった時に、読み直す間隔と回数（候補）。読めたら止める。 */
const TAKEN_POLL_MS = 5_000, TAKEN_POLLS = 6;
/** この頁で、もう送った番号。同じ番号を 2 回送らない（サーバーも、同じ番号を 1 回だけ数える）。 */
const sent = new Set<string>();

async function readEarn(pick: string | null, signal?: AbortSignal): Promise<OpenView | null> {
  const response = await fetch(`/api/eve/earn${pick ? `?${new URLSearchParams({ pick }).toString()}` : ''}`, { cache: 'no-store', signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(10_000)]) });
  const next = await response.json() as EveEarnView;
  if (!response.ok) throw Error();
  return next.open === true ? { ...next, readAt: Date.now(), pick } : null;
}

/** buttonAvailable is only a gate on the normal GET. The working button view is
 * deliberately read from the private sheet endpoint, so the normal response
 * never has to carry state, revision, turns, or the consent paper. */
async function readEarnButton(signal?: AbortSignal): Promise<EarnButtonView | null> {
  const response = await fetch('/api/eve/earn?action=sheet', {
    cache: 'no-store', signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(10_000)]),
  });
  const body = await response.json().catch(() => null) as unknown;
  if (!response.ok || !isEarnButtonView(body)) return null;
  return body;
}

/** active の時だけ読む。閉じている時・読めない時は view が null（出す所は、今までのまま動く）。 */
export function useEveEarn(active: boolean) {
  const [choice, setChoice] = useState<string | null>(null);
  const [view, setView] = useState<OpenView | null>(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void readEarn(choice, controller.signal)
      .then((next) => { if (!controller.signal.aborted) setView(next); })
      .catch(() => { if (!controller.signal.aborted) setChoice(null); });
    return () => controller.abort();
  }, [active, choice]);
  const pick = useCallback((id: string) => setChoice(id), []);
  return { view: active ? view : null, pick };
}

/** Eve の様子。本当に動いている運転の記録を受け取った時だけ出す。記録が無ければ、何も出さない。 */
export function EveEarnStatus({ run, at }: { run: EveEarnRun | null | undefined; at: number }) {
  const { t } = useNoahLocale();
  if (run?.state !== 'running' || !Number.isFinite(run.updatedAt) || at - run.updatedAt > RUN_FRESH_MS) return null;
  return <output className={wish.say}>{t('Eve が下書きを作っています。')}</output>;
}

/** 送った番号。出す所が渡した番号（Eve の相談の、その一言の番号）を使う。無い時は、その日で 1 つ（同じ日の送り直しは、1 回分）。 */
function sendNumber(sendId: string | undefined, at: number): string {
  if (sendId && /^[A-Za-z0-9_-]{1,60}$/u.test(sendId)) return `say:${sendId}`;
  const day = new Date(at);
  return `day:${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** 「稼ぐ」の Agent を起こす・また始める・目的を替える。運転の様子（earn）が付いていない答えでは、何も送らない。 */
function useEarnRun(view: OpenView, sendId: string | undefined) {
  const [fresh, setFresh] = useState<OpenView | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  /** 用意を待った回数（増えるたびに、同じ番号でもう一度送る）。 */
  const [waits, setWaits] = useState(0);
  /** 始める操作が、届かなかったか、用意が終わらなかった。「もう一度始める」を出す。 */
  const [again, setAgain] = useState(false);
  /** 実行中の間の、読み直し。count: 読んだ回数。at: 最後に読んだ時刻。lost: 最後の 1 回が読めなかった。 */
  const [polls, setPolls] = useState({ count: 0, at: 0, lost: false });
  /** 「また始める」をサーバーが受け付けたが、その後の様子をまだ読めていない。count: 読み直した回数。at: 受け付けた時刻。 */
  const [taken, setTaken] = useState<{ count: number; at: number } | null>(null);
  const last = useRef<'start' | 'resume'>('start'), revision = useRef<number | undefined>(undefined);
  const shown = fresh && fresh.readAt >= view.readAt && (fresh.pick ?? null) === (view.pick ?? null) ? fresh : view;
  const earn = shown.earn, ownerScope = earn?.ownerScope, pick = view.pick ?? null;
  const number = sendNumber(sendId, view.readAt);
  // The button flow owns its first press. Keep the legacy hook mounted for hook order,
  // but make every legacy side effect inert while the new server-backed view is present.
  const buttonMode = view.buttonAvailable === true;

  /** 送るだけ。結果と、送った後の様子を返す（ここでは、画面の状態を変えない）。 */
  const send = useCallback(async (op: 'start' | 'resume' | 'switch', optionId?: string): Promise<Sent> => {
    if (!ownerScope) return { note: 'error', next: null };
    // 送った番号を覚える（同じ頁で、もう一度は送らない）。
    if (op !== 'switch') { last.current = op; sent.add(`${ownerScope}|${number}`); }
    try {
      const response = await fetch('/api/noah/standing', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(30_000),
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify({ action: 'earn', op, sendId: number, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(pick ? { pick } : {}), ...(optionId ? { optionId } : {}), ...(op === 'resume' && revision.current ? { revision: revision.current } : {}) }),
      });
      // 動かせないだけの時は、誤りとして出さない（選び出しは、出したまま）。
      if (response.status === 401) { sent.delete(`${ownerScope}|${number}`); return { note: 'signin', next: null }; }
      if ([400, 404].includes(response.status)) return { note: 'closed', next: null };
      if (response.status === 429) { sent.delete(`${ownerScope}|${number}`); return { note: 'quota', next: null }; }
      const result = (await response.json().catch(() => null) as { result?: { earn?: EveEarnResult } } | null)?.result?.earn;
      if (!response.ok || !result) throw Error();
      // Noah を開いている間の合図（components/noah-standing-pump.tsx）が、この端末でも動くようにする。
      if (['started', 'woken', 'resumed', 'switched'].includes(result)) noteStandingFlag({ ownerScope, agents: [{ state: 'on' }] }, false);
      // 替える操作の same は「もう、その目的」。今日の分の話ではないので、文は出さない。
      return { note: op === 'switch' && result === 'same' ? null : result, next: await readEarn(pick).catch(() => null) };
    } catch {
      // 届かなかった番号は、覚えたままにしない（もう一度「稼ぎたい」を出した時に、送れるように）。
      if (op !== 'switch') sent.delete(`${ownerScope}|${number}`);
      return { note: 'error', next: null };
    }
  }, [ownerScope, number, pick]);
  /** 送った結果を、画面に出す。 */
  const settle = useCallback((done: Sent, waited = 0) => {
    // 決めた回数を送り終えても用意中なら、「少し待ってください」を出したままにしない。
    const slow = done.note === 'connecting' && waited >= CONNECT_RETRIES;
    setNote(slow ? 'slow' : done.note);
    setAgain(slow || done.note === 'error' || done.note === 'quota');
    if (done.note === 'connecting' && !slow) setWaits(waited + 1);
    // 運転の様子を読めない時、口は選び出しだけを返す（earn が付かない）。受け付けた後は、それも「読めなかった」とする（同じ画面のまま、後で読み直す）。
    const accepted = last.current === 'resume' && (done.note === 'resumed' || done.note === 'same'), next = accepted && !done.next?.earn ? null : done.next;
    if (next) { setFresh(next); setTaken(null); setPolls({ count: 0, at: next.readAt, lost: false }); }
    else if (accepted) setTaken({ count: 0, at: Date.now() });
  }, []);
  /** 本人が押した時。終わるまで、押す所を止める。 */
  const press = useCallback((op: 'resume' | 'switch', optionId?: string) => {
    setBusy(true);
    // 「また始める」は、押した時に見ていた行の版を付ける。用意を待つ間の送り直しも、同じ版を送る（同じ押しは 1 回分）。
    if (op === 'resume') revision.current = earn?.revision;
    setWaits(0);
    void send(op, optionId).then((done) => { settle(done); if (op === 'switch') setAgain(false); }).finally(() => setBusy(false));
  }, [send, settle, earn?.revision]);
  /** 「もう一度始める」: 前と同じ操作を、同じ番号で送る。 */
  const retry = useCallback(() => {
    setBusy(true);
    setWaits(0);
    void send(last.current).then((done) => settle(done)).finally(() => setBusy(false));
  }, [send, settle]);

  // 送った時（この部品が出た時）: 無ければ作って起こす。もう動いていれば、出来事を 1 つ入れる。止まっている物は、開けない（下の「また始める」を待つ）。
  const state = earn?.own ? undefined : earn?.state, startable = shown.plan.options.length > 0 && (shown.plan.state === 'ready' || shown.plan.state === 'empty');
  useEffect(() => {
    if (buttonMode || !ownerScope || !(state === 'on' || (state === 'none' && startable))) return;
    if (sent.has(`${ownerScope}|${number}`)) return;
    void send('start').then((done) => settle(done));
  }, [buttonMode, ownerScope, state, startable, number, send, settle]);
  // 動かす場所の用意ができるまで、同じ番号で送り直す。
  useEffect(() => {
    if (waits < 1 || waits > CONNECT_RETRIES) return;
    const timer = setTimeout(() => { void send(last.current).then((done) => settle(done, waits)); }, CONNECT_RETRY_MS);
    return () => clearTimeout(timer);
  }, [waits, send, settle]);
  // 実行中の間だけ、様子を読み直す（終わった後に「下書きを作っています」を出し続けない）。読めなかった時も、次をまた読む。
  const running = shown.run?.state === 'running', reading = polls.count < RUN_POLLS + RUN_SLOW_POLLS;
  useEffect(() => {
    if (buttonMode || !ownerScope || !running || !reading) return;
    let left = false;
    const timer = setTimeout(() => {
      void readEarn(pick).catch(() => null).then((view) => {
        if (left) return;
        // 運転の様子を読めない時、口は選び出しだけを返す（earn が付かない）。それも「読めなかった」とする。
        const next = view?.earn ? view : null;
        if (next) setFresh(next);
        // 実行が終わった後に「順番が来たら、作り始めます」へ戻さない。
        if (next && next.run?.state !== 'running') setNote((old) => (old && NOTES[old] === ACCEPTED ? null : old));
        setPolls((old) => ({ count: old.count + 1, at: Date.now(), lost: !next }));
      });
    }, polls.count < RUN_POLLS ? RUN_POLL_MS : RUN_SLOW_POLL_MS);
    return () => { left = true; clearTimeout(timer); };
  }, [buttonMode, ownerScope, running, reading, polls.count, pick]);
  // 「また始める」を受け付けた後の様子を読めなかった時は、少し後で読み直す。古い「止まっている」様子は、もう出さない（halted を消す）。
  const unread = taken !== null && shown.readAt <= taken.at, tries = taken?.count ?? 0;
  useEffect(() => {
    if (buttonMode || !unread || tries >= TAKEN_POLLS) return;
    let left = false;
    const timer = setTimeout(() => {
      void readEarn(pick).catch(() => null).then((view) => {
        if (left) return;
        if (!view?.earn) { setTaken((old) => old && { ...old, count: old.count + 1 }); return; }
        setFresh(view); setTaken(null); setPolls({ count: 0, at: view.readAt, lost: false });
      });
    }, TAKEN_POLL_MS);
    return () => { left = true; clearTimeout(timer); };
  }, [buttonMode, unread, tries, pick]);
  // 「下書きを作っています」は、読み直しが続いていて、最後に読めた様子が実行中の時だけ。古さは、今の時刻（最後に読んだ時刻）で比べる。
  const live = running && (!ownerScope || (reading && !polls.lost)) ? shown.run : null, at = Math.max(shown.readAt, polls.at);

  return { shown, earn, note, busy, running, live, at, press, unread, blind: unread && tries >= TAKEN_POLLS, again: again && !running, retry };
}

function Stops({ stops }: { stops: readonly EveEarnStop[] }) {
  const { t } = useNoahLocale();
  return <div data-eve-earn-stops=""><dt>{t('この試作が止まる所')}</dt><dd>{stops.map((stop) => `${t(stop.text, stop.place ? { place: t(stop.place) } : undefined)}（${t(STOP_LABELS[stop.why])}）`).join(' → ')}</dd></div>;
}

function Option({ option, earn, busy, onSwitch }: { option: EveEarnOption; earn?: EveEarnAgentView; busy?: boolean; onSwitch?: (id: string) => void }) {
  const { t } = useNoahLocale();
  const skill = option.skill ? t(option.skill) : '';
  const why = option.why === 'skill' ? t('スキルの「{skill}」に合うので、選びました。', { skill })
    : option.why === 'picked' ? t('「{skill}」が得意と聞いて、選びました。', { skill })
    : t(option.kind === 'job' ? '仕事を受ける形から、1 つ選びました。' : option.kind === 'work' ? '作った物を売る形から、1 つ選びました。' : '店を出す形から、1 つ選びました。');
  // この稼ぎ方が、今の目的の時だけ、運転の様子を持つ。
  const mine = earn && earn.target === option.id ? earn : null;
  // 替えられるのは、「稼ぐ」の Agent があり、やめていない時だけ。
  const canSwitch = Boolean(earn && onSwitch && !mine && !earn.own && earn.state !== 'none' && !(earn.state === 'paused' && earn.reason === 'stopped'));
  return <li>
    <div className={styles.name}><strong>{t(option.what)} × {t(option.where)}</strong>{option.ready && <em>{t('登録情報はそろっています')}</em>}{mine?.begun && <em data-eve-earn-target="">{t('これを作り始めました')}</em>}</div>
    <p>{why}</p>
    <dl>
      <div><dt>{t('始められる所')}</dt><dd>{option.steps.map((step) => t(step)).join(' → ')}</dd></div>
      {mine && mine.stops.length > 0 && <Stops stops={mine.stops} />}
      {option.yours.length > 0 && <div><dt>{t('あなたがする所')}</dt><dd>{option.yours.map((step) => t(step.text, step.place ? { place: t(step.place) } : undefined)).join(' → ')}</dd></div>}
      {option.send && <div><dt>{t('応募の送り方')}</dt><dd>{t(SEND_LABELS[option.send])}</dd></div>}
      {option.gaps.length > 0 && <div><dt>{t('まだ Eve ができない所')}</dt><dd>{option.gaps.map((gap) => t(gap)).join('・')}</dd></div>}
      {option.missing.length > 0 && <div><dt>{t('足りない登録')}</dt><dd>{option.missing.map((need) => t(NEED_LABELS[need])).join('・')}</dd></div>}
    </dl>
    {canSwitch && <button type="button" className={styles.act} disabled={busy} onClick={() => onSwitch?.(option.id)}>{t('これに替える')}</button>}
  </li>;
}

function EveEarnSheetPreview() {
  const { t } = useNoahLocale();
  const [result, setResult] = useState<EveEarnSheetView | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'closed' | 'error'>('idle');

  async function readSheet() {
    setStatus('loading');
    try {
      const response = await fetch('/api/eve/earn?action=sheet', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw Error();
      const next = await response.json() as EveEarnSheetView | { open: false };
      setResult(next.open ? next : null);
      setStatus(next.open ? 'idle' : 'closed');
    } catch {
      setStatus('error');
    }
  }

  const sheet = result?.sheet;
  return <section className={styles.sheet} aria-label={t('任せる事の紙')}>
    <button type="button" className={wish.open} disabled={status === 'loading'} onClick={() => {
      if (sheet) setResult(null);
      else void readSheet();
    }}>{t(sheet ? '紙を閉じる' : '任せる事の紙を読む')}</button>
    {status === 'loading' && <output>{t('紙を読んでいます。')}</output>}
    {status === 'closed' && <output>{t('まだ開いていません。')}</output>}
    {status === 'error' && <output>{t('紙を読めませんでした。')}</output>}
    {sheet && <div data-eve-earn-sheet>
      <h3>{t('任せる事の紙')}</h3>
      <p>{t('下書きです。ここから仕事の運転は始まりません。')}</p>
      <dl>
        <dt>{t('する事')}</dt><dd>{t(sheet.work)}<ul>{sheet.tasks.map(task => <li key={task}>{t(task)}</li>)}</ul></dd>
        <dt>{t('1 日の応募の上限')}</dt><dd>{t('{count} 件', { count: String(sheet.dailyLimit) })}</dd>
        <dt>{t('期限')}</dt><dd>{t('{days} 日', { days: String(sheet.days) })}</dd>
        <dt>{t('登録情報の段')}</dt><dd>{t('連絡先')}<ul>{sheet.registration.map(({ field, present }) =>
          <li key={field}>{t(NEED_LABELS[field])}　{t(present === null ? '未確認' : present ? 'あり' : 'なし')}</li>)}</ul></dd>
        <dt>{t(sheet.venue.label)}</dt><dd>{t(sheet.venue.send === 'confirm' ? SEND_LABELS.confirm : SEND_LABELS.owner)}
          {!sheet.venue.readReady && <p>{t('公式接続口で募集を読む機能は準備中です。')}</p>}</dd>
        <dt>{t('止め方')}</dt><dd>{t(sheet.stop)}</dd>
      </dl>
    </div>}
  </section>;
}

type ButtonOp = 'button-start' | 'button-stop' | 'button-resume' | 'button-answer' | 'button-revoke' | 'button-invent' | 'button-invent-next';
type ButtonSheetState = 'closed' | 'loading' | 'open' | 'unavailable' | 'error';

const BUTTON_RESULT_TEXT: Record<string, string> = {
  started: '始めました。', resumed: '再開しました。', same: 'この紙の運転は、もう始まっています。',
  connecting: '始める用意をしています。少し待ってください。',
  changed: '紙が変わりました。紙を読み直し、同意してから始めてください。',
  agree: '紙を読み、同意してから始めてください。',
  register: '足りない登録情報を確認してください。', hands: '応募の送り方は準備中です。',
  stopped: '止めました。', revoked: '提携の取り消しを記録しました。', submitted: '返事を受け取りました。', invalid: 'その返事は受け付けられません。様子を読み直してください。',
  invented: '考えた商売を始めました。', 'invent-busy': '考えた商売は、1 つずつ試します。今の商売の結果を選んでから、次を始めてください。',
  consent: '登録情報の再利用に同意してから始めてください。', other: 'この Agent は、あなたの別の依頼で動いています。',
  full: '任せている Agent の数が上限です。', crowded: '今は、続けて任せられる人の数がいっぱいです。',
  paused: '様子が変わっていたので、始めませんでした。確かめてから、もう一度押してください。',
  error: '今は操作できませんでした。少し後で、もう一度試してください。',
};

function buttonResultText(result: string | null | undefined): string {
  return result ? BUTTON_RESULT_TEXT[result] ?? result : BUTTON_RESULT_TEXT.invalid;
}

let buttonOperationFallbackSequence = 0;
function newButtonOperationId(fallback: string): string {
  try { return globalThis.crypto.randomUUID(); }
  catch { buttonOperationFallbackSequence += 1; return `${fallback}-${buttonOperationFallbackSequence}`.slice(0, 80); }
}

function buttonSheetList(label: string, values: readonly string[], t: ReturnType<typeof useNoahLocale>['t']) {
  if (!values.length) return null;
  return <div key={label}><dt>{t(label)}</dt><dd><ul>{values.map((value) => <li key={value}>{t(value)}</li>)}</ul></dd></div>;
}

// 紙に明記した初期費用だけを数値として訳文に渡す。別の版の文は変更しない。
const BUTTON_PAPER_COST = '0円から。収益が確定するまでお金を使いません。';
const buttonPaperCost = (value: string, t: ReturnType<typeof useNoahLocale>['t']) =>
  value === BUTTON_PAPER_COST ? t('{cost}円から。収益が確定するまでお金を使いません。', { cost: '0' }) : t(value);

function EveEarnButtonPaper({
  sheet, state, agreed, busy, onToggle, onStart, onClose,
}: {
  sheet: EarnButtonView['sheet']; state: ButtonSheetState; agreed: boolean; busy: boolean;
  onToggle: (value: boolean) => void; onStart: () => void; onClose: () => void;
}) {
  const { t } = useNoahLocale();
  return <section className={styles.buttonPaper} data-eve-earn-button-paper="">
    <button type="button" className={styles.act} disabled={busy} aria-expanded={state === 'open'} onClick={onClose}>{t('紙を閉じる')}</button>
    <h3>{t('任せる事の紙')}</h3>
    <p>{t('この紙を読み、同意してから始めます。')}</p>
    <dl className={styles.buttonFacts}>
      <div><dt>{t('する事')}</dt><dd>{t(sheet.work)}</dd></div>
      {buttonSheetList('始める稼ぎ方', sheet.plans, t)}
      {buttonSheetList('仕組みがする事', sheet.tasks, t)}
      {buttonSheetList('あなたがする事', sheet.ownerTasks, t)}
      <div><dt>{t('費用')}</dt><dd>{buttonPaperCost(sheet.cost, t)}</dd></div>
      <div><dt>{t('止め方')}</dt><dd>{t(sheet.stop)}</dd></div>
      {sheet.missing.length > 0 && buttonSheetList('足りない登録', sheet.missing, t)}
      {sheet.mandate && <div><dt>{t('委任状')}</dt><dd>{t(sheet.mandate)}</dd></div>}
    </dl>
    <label className={styles.buttonConsent}>
      <input type="checkbox" checked={agreed} disabled={busy} onChange={(event) => onToggle(event.target.checked)} />
      {t('この紙を読み、同意します')}
    </label>
    <button type="button" className={styles.buttonPrimary} disabled={busy || !agreed} onClick={onStart}>{t('始める')}</button>
  </section>;
}

function EveEarnDeposit() {
  const [open, setOpen] = useState(false);
  return <>
    <p>入金の報告は本人の申告です。承認や Wallet への入金は行いません。</p>
    <button type="button" className={styles.act} aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
      {open ? '照合を閉じて読み込んだ明細を消す' : '売上と入金の CSV を照らす'}
    </button>
    {open && <NoahDepositMatch />}
  </>;
}

function EveEarnButtonFlow({ view, initialButton, sendId }: { view: OpenView; initialButton: EarnButtonView | null; sendId?: string }) {
  const { t, locale } = useNoahLocale();
  const [current, setCurrent] = useState(view);
  const [buttonSnapshot, setButtonSnapshot] = useState<EarnButtonView | null>(initialButton);
  const [buttonLoading, setButtonLoading] = useState(initialButton === null);
  const [paper, setPaper] = useState<EarnButtonView['sheet'] | null>(null);
  const [paperState, setPaperState] = useState<ButtonSheetState>('closed');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const startId = useRef<string | null>(null);
  const pick = current.pick ?? null;
  const button = buttonSnapshot ?? buttonOf(current) ?? initialButton;
  const ownerScope = current.earn?.ownerScope;

  // The normal GET exposes only buttonAvailable. Read the actual state from the
  // sheet endpoint as soon as this gated panel mounts.
  useEffect(() => {
    let alive = true;
    void readEarnButton()
      .then((next) => { if (alive) setButtonSnapshot(next); })
      .catch(() => { if (alive) setButtonSnapshot(null); })
      .finally(() => { if (alive) setButtonLoading(false); });
    return () => { alive = false; };
  }, []);

  const operationId = (op: ButtonOp) => {
    // A start retry is the same event. Stop, resume, and each answer are new
    // events, even when they happen on the same page and base message.
    if (op === 'button-start') {
      startId.current ??= newButtonOperationId(`${sendId ?? 'earn'}-start`);
      return startId.current;
    }
    return newButtonOperationId(`${sendId ?? 'earn'}-${op.slice('button-'.length)}`);
  };

  const reload = useCallback(async () => {
    const [next, nextButton] = await Promise.all([
      readEarn(pick).catch(() => null),
      readEarnButton().catch(() => null),
    ]);
    if (next) setCurrent(next);
    if (nextButton) setButtonSnapshot(nextButton);
    return next;
  }, [pick]);

  const act = async (op: ButtonOp, extra: Record<string, unknown> = {}, sendNumberOverride = operationId(op)) => {
    setBusy(true); setNote(null);
    let result: string | null = null;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ownerScope) headers[OWNER_SCOPE_HEADER] = ownerScope;
      const response = await fetch('/api/noah/standing', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(30_000), headers,
        body: JSON.stringify({ action: 'earn', op, sendId: sendNumberOverride,
          ...(op === 'button-start' ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}), ...extra }),
      });
      const payload = await response.json().catch(() => null) as { result?: { earn?: unknown } } | null;
      result = typeof payload?.result?.earn === 'string' ? payload.result.earn : null;
      if (!response.ok || !result) result = response.status === 401 ? 'signin' : 'invalid';
      setNote(buttonResultText(result));
      if (['changed', 'agree', 'register', 'hands', 'consent'].includes(result)) {
        setPaper(null); setPaperState('closed'); setAgreed(false);
      }
      return result;
    } catch {
      result = 'error'; setNote(buttonResultText(result)); return result;
    } finally {
      // Every mutating button action is followed by a fresh normal GET, including errors.
      await reload().catch(() => null);
      setBusy(false);
    }
  };

  const openPaper = async () => {
    if (busy) return;
    setBusy(true); setNote(null); setPaperState('loading');
    try {
      // Mount-time loading already fetched the working view. The fallback keeps
      // the button usable if that first read raced with a transient failure.
      const loaded = button ?? await readEarnButton();
      if (!loaded) { setPaper(null); setPaperState('unavailable'); return; }
      setButtonSnapshot(loaded); setPaper(loaded.sheet); setPaperState('open'); setAgreed(false);
    } catch {
      setPaper(null); setPaperState('error');
    } finally { setBusy(false); }
  };

  const closePaper = () => { setPaper(null); setPaperState('closed'); setAgreed(false); };
  const start = () => {
    if (!paper) return;
    if (!agreed) { setNote(BUTTON_RESULT_TEXT.agree); return; }
    const id = operationId('button-start'), sheetVersion = paper.version;
    const send = (attempt: number) => {
      void act('button-start', { sheetVersion, agreed: true }, id).then((result) => {
        if (result === 'connecting' && attempt < CONNECT_RETRIES) {
          globalThis.setTimeout(() => send(attempt + 1), CONNECT_RETRY_MS);
        }
      });
    };
    send(0);
  };
  const stop = () => {
    if (typeof button?.revision !== 'number') { setNote(BUTTON_RESULT_TEXT.invalid); return; }
    void act('button-stop', { revision: button.revision }, operationId('button-stop'));
  };
  const resume = () => {
    if (typeof button?.revision !== 'number') { setNote(BUTTON_RESULT_TEXT.invalid); return; }
    void act('button-resume', { revision: button.revision }, operationId('button-resume'));
  };
  const answer = async (turn: EarnButtonTurn) => {
    if (!button || typeof button.revision !== 'number') { setNote(BUTTON_RESULT_TEXT.invalid); return; }
    const key = `${turn.runId}:${turn.stepId}`, value = turn.field === 'note' ? '済んだ' : (answers[key] ?? '').trim();
    if (!value) return;
    const result = await act('button-answer', { runId: turn.runId, stepId: turn.stepId, answer: { [turn.field]: value }, revision: button.revision }, operationId('button-answer'));
    if (result === 'submitted') setAnswers((old) => { const next = { ...old }; delete next[key]; return next; });
  };

  const renderPaperButton = () => {
    if (paper) return <EveEarnButtonPaper sheet={paper} state={paperState} agreed={agreed} busy={busy} onToggle={setAgreed} onStart={start} onClose={closePaper} />;
    return <>
      <button type="button" className={styles.buttonPrimary} disabled={busy} onClick={() => void openPaper()}>{t('稼ぐ')}</button>
      {paperState === 'loading' && <output>{t('紙を読んでいます。')}</output>}
      {paperState === 'unavailable' && <output>{t('まだ開いていません。')}</output>}
      {paperState === 'error' && <output>{t('紙を読めませんでした。')}</output>}
    </>;
  };
  const state = button?.state ?? 'setup';
  return <article className={`${wish.answer} ${styles.earn}`} aria-label={t('あなたにできる事')} data-eve-earn="button">
    <header>
      <NoahCharacterTile character={noahCharacterOf('eve')} motion="sway" size="mini" />
      <div><strong>Eve</strong><small>{t('稼ぐ')}</small></div>
    </header>
    <section className={styles.buttonFlow} aria-label={t('稼ぐ')} data-eve-earn-button="" data-eve-earn-button-state={state}>
      {note && <output className={wish.say} data-eve-earn-button-note="">{t(note)}</output>}
      {!button && buttonLoading && <output className={wish.say}>{t('紙を読んでいます。')}</output>}
      {!button && !buttonLoading && <output className={wish.say}>{t('今の様子を読めませんでした。ページを開き直してください。')}</output>}
      {button && state === 'setup' && renderPaperButton()}
      {button && state === 'running' && <>
        <p className={styles.buttonStatus} data-eve-earn-button-running="">{t('動いています')}</p>
        {button.active.length > 0 && <dl className={styles.buttonActive}>{button.active.map((item) => <div key={`${item.label}:${item.step}`}><dt>{t(item.label)}</dt><dd>{t(item.step)}</dd></div>)}</dl>}
        {button.gig && <p className={styles.buttonCounts}>{t('直前の 24 時間に送った応募: {sent} 件。本人の送信を待つ応募: {waiting} 件。', { sent: String(button.gig.sent), waiting: String(button.gig.waiting) })}</p>}
        {button.gig && <Link className={styles.buttonLink} href={NOAH_CLOUD_ACTIVITY_HREF}><span>{t('あなたが送る応募')}</span><ArrowRight size={18} aria-hidden="true" /></Link>}
        <button type="button" className={styles.act} disabled={busy} onClick={stop}>{t('止める')}</button>
        {!!button.approvals?.length && <section className={styles.buttonTurns} aria-label={t('提携承認')}>
          <h3>{t('提携承認')}</h3>
          {button.approvals.map(approval => <article key={approval.runId}>
            <strong>{t(approval.label)}</strong>
            <button type="button" className={styles.act} disabled={busy} onClick={() => void act('button-revoke', {
              revision: button.revision, runId: approval.runId, runRevision: approval.revision,
            })}>{t('承認が取り消された')}</button>
          </article>)}
        </section>}
        {button.turns.length > 0 && <section className={styles.buttonTurns} aria-label={t('あなたの番です')}>
          <h3>{t('あなたの番です')}</h3>
          {button.turns.map((turn) => {
            const key = `${turn.runId}:${turn.stepId}`, value = answers[key] ?? '';
            return <article key={key}>
              <strong>{t(turn.label)}</strong><p>{t(turn.why)}（{t(turn.where)}）</p>
              {turn.material && <pre>{turn.material}</pre>}
              {turn.files?.map((file) => <button type="button" key={file.path} className={styles.act}
                onClick={() => {
                  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
                  const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = file.path;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 30_000);
                }}>{file.path}</button>)}
              {turn.publication && typeof button.revision === 'number' && <a className={styles.buttonLink} download="eve-publication.zip"
                href={`/api/eve/earn?action=publication&${new URLSearchParams({ revision: String(button.revision), runId: turn.runId, stepId: turn.stepId })}`}>{t('公開用の一式を受け取る')}</a>}
              {turn.field === 'note' ? <button type="button" className={styles.act} disabled={busy} onClick={() => void answer(turn)}>{t('済んだ')}</button> : <>
                {locale === 'ja' && turn.field === 'result' && <EveEarnDeposit key={ownerScope} />}
                <label><span>{t({ affiliateUrl: '広告リンク', url: '公開したページの URL', csv: '成果の CSV', result: '試した結果' }[turn.field])}</span>
                  {turn.field === 'result'
                    ? <select value={value} disabled={busy} onChange={(event) => setAnswers((old) => ({ ...old, [key]: event.target.value }))}>
                      <option value="">{t('選んでください')}</option>
                      {Object.entries(EVE_INVENT_RESULTS).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
                    </select>
                    : turn.field === 'csv'
                    ? <textarea rows={5} value={value} disabled={busy} onChange={(event) => setAnswers((old) => ({ ...old, [key]: event.target.value }))} />
                    : <input type="text" inputMode="url" value={value} disabled={busy} onChange={(event) => setAnswers((old) => ({ ...old, [key]: event.target.value }))} />}
                </label>
                <button type="button" className={styles.act} disabled={busy || !value.trim()} onClick={() => void answer(turn)}>{t('返す')}</button>
              </>}
            </article>;
          })}
        </section>}
        {/* 文がまだ日本語だけなので、日本語の画面にだけ出す。 */}
        {locale === 'ja' && button.invent && <section className={styles.buttonTurns} aria-label="考えた商売">
          {button.invent.next && <article><strong>考えた商売の、次の一手</strong><p>{button.invent.next.text}</p>
            {button.invent.next.idea && <button type="button" className={styles.act} disabled={busy} onClick={() => void act('button-invent-next', { revision: button.revision, runId: button.invent!.next!.runId })}>{button.invent.next.idea}を始める</button>}
          </article>}
          {!button.invent.busy && <EveInvent results={button.invent.results} disabled={busy} onRun={(pick) => void act('button-invent', { revision: button.revision, ...pick })} />}
        </section>}
      </>}
      {button && state === 'stopped' && <>
        {button.canStop && <button type="button" className={styles.act} disabled={busy} onClick={stop}>{t('止める')}</button>}
        <p className={styles.buttonStatus}>{t(button.reason ?? '止まっています。確かめてから、また始められます。')}</p>
        <button type="button" className={styles.buttonPrimary} disabled={busy} onClick={resume}>{t('また始める')}</button>
      </>}
    </section>
    <p className={styles.promise}>{t('応募・公開・登録・支払いは、あなたが許すまで、しません。')}</p>
  </article>;
}

/** sendId は、送った一言の番号（出す所が持っている時だけ）。同じ番号は、1 回だけ数える。 */
export default function EveEarnPlanCard({ view, onPick, sendId }: { view: OpenView; onPick: (id: string) => void; sendId?: string }) {
  const { t } = useNoahLocale();
  const { shown, earn, note, busy, running, live, at, press, unread, blind, again, retry } = useEarnRun(view, sendId);
  // A true buttonAvailable flag is the explicit server gate for the new flow. In
  // particular, it prevents the legacy effect above from starting an Agent on GET.
  if (view.buttonAvailable === true) return <EveEarnButtonFlow key={`${view.readAt}:${view.pick ?? ''}`} view={view} initialButton={buttonOf(view)} sendId={sendId} />;
  const { plan } = shown;
  // 止まっている「稼ぐ」の Agent。本人が「また始める」を押すまで、開けない。受け付けた後で、まだ読み直せていない時は、止まっているとは言わない。
  const halted = earn && !unread && (earn.state === 'paused' || earn.state === 'attention') ? earn : null;
  const text = earn?.own
    ? (halted ? 'この Agent は、あなたの別の依頼で止まっています。また始めると、稼ぐ準備に替わります。' : NOTES.other)
    : halted
    ? (halted.state === 'paused' && halted.reason === 'owner' ? 'あなたが止めています。' : halted.state === 'paused' && halted.reason === 'stopped' ? 'あなたがやめました。' : '止まっています。確かめてから、また始められます。')
    : earn?.tomorrow && !running ? (earn.whenOpen ? '今は始められませんでした。明日、Noah を開くと続きます。' : '今は始められませんでした。明日、続きます。')
    : note && !(running && (note === 'same' || NOTES[note] === ACCEPTED)) ? NOTES[note] : undefined;
  // 止まっている所で押して、できなかった時は、その理由も出す（同意の文は、下の「登録情報の再利用が止まっています」と重ねない）。
  const failed = halted && note && !(note === 'consent' && plan.state === 'stopped') ? HALTED_NOTES[note] : undefined;
  // 今の目的が、今の選び出しに無い時も、止まる所を出す。
  const loose = earn && earn.target && earn.stops.length > 0 && !plan.options.some((option) => option.id === earn.target) ? earn.stops : null;
  return <article className={`${wish.answer} ${styles.earn}`} aria-label={t('あなたにできる事')} data-eve-earn={plan.state}>
    <header>
      <NoahCharacterTile character={noahCharacterOf('eve')} motion="sway" size="mini" />
      <div><strong>Eve</strong><small>{t(plan.state === 'ready' ? 'あなたの登録情報でできる事' : '今、始められる事')}</small></div>
    </header>
    <EveEarnStatus run={live} at={at} />
    {earn && text && <output className={wish.say} data-eve-earn-agent={earn.state}>{t(text)}</output>}
    {blind && <output className={wish.say} data-eve-earn-blind="">{t('今の様子を読めませんでした。ページを開き直してください。')}</output>}
    {failed && <output className={wish.say} data-eve-earn-failed={note}>{t(failed)}</output>}
    {halted && plan.state !== 'stopped' && <button type="button" className={styles.act} disabled={busy} onClick={() => press('resume')}>{t('また始める')}</button>}
    {again && !halted && <button type="button" className={styles.act} disabled={busy} onClick={retry}>{t('もう一度始める')}</button>}
    {earn && (note === 'confirm' || note === 'denied' || (failed && note === 'consent')) && <Link className={wish.open} href={NOAH_PROFILE_DATA_HREF}><span>{t('登録情報の画面を開く')}</span><ArrowRight size={18} aria-hidden="true" /></Link>}
    {shown.sheetAvailable && <EveEarnSheetPreview />}
    {plan.state === 'stopped' && <>
      <p className={wish.text}>{t('登録情報の再利用が止まっています。使ってよい時は、登録情報の画面で同意してください。')}</p>
      <Link className={wish.open} href={NOAH_PROFILE_DATA_HREF}><span>{t('登録情報の画面を開く')}</span><ArrowRight size={18} aria-hidden="true" /></Link>
    </>}
    {loose && <dl className={styles.loose}><Stops stops={loose} /></dl>}
    <ul className={styles.options}>{plan.options.map((option) => <Option key={option.id} option={option} earn={earn} busy={busy} onSwitch={(id) => press('switch', id)} />)}</ul>
    {plan.ask.length > 0 && <fieldset className={styles.ask}>
      <legend className={wish.question}>{t('得意な事は、どれに近いですか？')}</legend>
      <p className={wish.say}>{t('答えなくても、かまいません。')}</p>
      <div>{plan.ask.map((item) => <button key={item.id} type="button" onClick={() => onPick(item.id)}>{t(item.label)}</button>)}</div>
    </fieldset>}
    {(plan.gains.length > 0 || plan.needSkill) && <ul className={styles.gains} aria-label={t('登録を足すと、できる事')}>
      {plan.gains.map((gain) => <li key={gain.add.join()}><Link href={NOAH_PROFILE_DATA_HREF}>
        <span>{t(gain.markets.length > 0 ? '{names}を足すと、応募できる売り場が {markets} つ、稼ぎ方が {ways} つ増えます。' : '{names}を足すと、稼ぎ方が {ways} つ増えます。',
          { names: gain.add.map((need) => t(NEED_LABELS[need])).join('・'), markets: gain.markets.length, ways: gain.ways })}</span><ArrowRight size={18} aria-hidden="true" />
      </Link>
      {(['consent', 'confirm', 'owner'] as const).map((send) => ({ send, places: gain.markets.filter((market) => market.send === send) })).filter((group) => group.places.length > 0)
        .map(({ send, places }) => <p key={send}><strong>{places.map((market) => t(market.place)).join('・')}</strong> — {t(SEND_LABELS[send])}</p>)}</li>)}
      {plan.needSkill && <li><Link href={NOAH_PROFILE_DATA_HREF}><span>{t('得意な事をスキルに書くと、合う仕事も選べます。')}</span><ArrowRight size={18} aria-hidden="true" /></Link></li>}
    </ul>}
    <p className={styles.promise}>{t('応募・公開・登録・支払いは、あなたが許すまで、しません。')}</p>
  </article>;
}

/** Eve の相談の中に出す形。閉じている時は、何も出さない。 */
export function EveEarnWorks({openWorks}:{openWorks:()=>void}) {
  return <div className={styles.buttonFlow}><button type="button" onClick={openWorks} className={styles.buttonPrimary}>自分の作品で稼ぐ</button>
    <p>作品や気づきから、売り場と紹介文を準備します。収入額は問いません。</p></div>;
}

export function EveEarnInChat({ sendId }: { sendId?: string } = {}) {
  const { view, pick } = useEveEarn(true);
  return view ? <EveEarnPlanCard view={view} onPick={pick} sendId={sendId} /> : null;
}
