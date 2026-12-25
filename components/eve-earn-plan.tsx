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
import type { EveEarnNeed, EveEarnOption, EveEarnSend, EveEarnStop, EveEarnStopWhy } from '@/lib/eve-earn-plan';
import { noahCharacterOf } from '@/lib/noah-character';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import NoahCharacterTile from './noah-character';
import { useNoahLocale } from './noah-locale';
import { noteStandingFlag } from './noah-standing-pump';
import wish from './noah-wish.module.css';
import styles from './eve-earn-plan.module.css';

/** pick は、読んだ時の 1 問の答え（読み直す時に、同じ選び出しになるように持つ）。 */
type OpenView = Extract<EveEarnView, { open: true }> & { readAt: number; pick?: string | null };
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
    if (!ownerScope || !(state === 'on' || (state === 'none' && startable))) return;
    if (sent.has(`${ownerScope}|${number}`)) return;
    void send('start').then((done) => settle(done));
  }, [ownerScope, state, startable, number, send, settle]);
  // 動かす場所の用意ができるまで、同じ番号で送り直す。
  useEffect(() => {
    if (waits < 1 || waits > CONNECT_RETRIES) return;
    const timer = setTimeout(() => { void send(last.current).then((done) => settle(done, waits)); }, CONNECT_RETRY_MS);
    return () => clearTimeout(timer);
  }, [waits, send, settle]);
  // 実行中の間だけ、様子を読み直す（終わった後に「下書きを作っています」を出し続けない）。読めなかった時も、次をまた読む。
  const running = shown.run?.state === 'running', reading = polls.count < RUN_POLLS + RUN_SLOW_POLLS;
  useEffect(() => {
    if (!ownerScope || !running || !reading) return;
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
  }, [ownerScope, running, reading, polls.count, pick]);
  // 「また始める」を受け付けた後の様子を読めなかった時は、少し後で読み直す。古い「止まっている」様子は、もう出さない（halted を消す）。
  const unread = taken !== null && shown.readAt <= taken.at, tries = taken?.count ?? 0;
  useEffect(() => {
    if (!unread || tries >= TAKEN_POLLS) return;
    let left = false;
    const timer = setTimeout(() => {
      void readEarn(pick).catch(() => null).then((view) => {
        if (left) return;
        if (!view?.earn) { setTaken((old) => old && { ...old, count: old.count + 1 }); return; }
        setFresh(view); setTaken(null); setPolls({ count: 0, at: view.readAt, lost: false });
      });
    }, TAKEN_POLL_MS);
    return () => { left = true; clearTimeout(timer); };
  }, [unread, tries, pick]);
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

/** sendId は、送った一言の番号（出す所が持っている時だけ）。同じ番号は、1 回だけ数える。 */
export default function EveEarnPlanCard({ view, onPick, sendId }: { view: OpenView; onPick: (id: string) => void; sendId?: string }) {
  const { t } = useNoahLocale();
  const { shown, earn, note, busy, running, live, at, press, unread, blind, again, retry } = useEarnRun(view, sendId);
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
export function EveEarnInChat({ sendId }: { sendId?: string } = {}) {
  const { view, pick } = useEveEarn(true);
  return view ? <EveEarnPlanCard view={view} onPick={pick} sendId={sendId} /> : null;
}
