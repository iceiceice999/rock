'use client';
import { useNoahLocale } from './noah-locale';
/**
 * 接続のボタン。「接続」を 1 回押すと、計画を読み、つなぎ、「頼む」に変わる。失敗の時は、理由と「もう一度」。
 * 未サインインの人が押した時は、続き（操作 ID と Agent の ID だけ）を置いて、サインインの画面へ移る。
 * 戻った詳細の画面が、同じ操作 ID で続ける（押し直さない）。押せるかどうかを決めるのは、いつも API の側。
 * 仕様: docs/noah/spec-74-one-click-connect.md の 5.2・6.1・6.3・11.4・11.5。
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import Link from 'next/link';
import { NOAH_CONNECT_MENU_HEADER, keepNoahConnectMenu, type NoahConnectMenu } from '@/lib/noah-connect-menu';
import { withNoahCapacityRetry } from '@/lib/noah-capacity';
import NoahCapacityWait from './noah-capacity-wait';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahPlanView } from '@/lib/noah-connect-source';
import {
  NOAH_READY_TEXT, noahConnectButtonView, noahConnectionPreparing, noahReadyEsimHref, noahReadyDetailHref,
  takeNoahConnectHandoff, writeNoahConnectHandoff, type NoahReadyConnection,
} from '@/lib/noah-ready-view';
import styles from './noah-ready.module.css';
import NoahLoading from './noah-loading';
import { noahHaptic } from '@/lib/noah-haptics';
import { prepareNoahConnectionSound, type NoahConnectionSound } from '@/lib/noah-connection-sound';
import type { NoahPass } from '@/lib/noah-pass';
import overview from './noah-detail-overview.module.css';

type Reply = Partial<NoahPlanView> & { toolMenu?: NoahConnectMenu; ownerScope?: string | null; id?: string; state?: string; revision?: number; error?: string; retry?: unknown; retryAfterSeconds?: unknown; connection?: NoahReadyConnection; pass?: NoahPass };
const validPass = (value: unknown): value is NoahPass => !!value && typeof value === 'object' && Number.isSafeInteger((value as NoahPass).holders) && ((value as NoahPass).number === null || Number.isSafeInteger((value as NoahPass).number));
const asConnection = (body: Reply): NoahReadyConnection | null =>
  typeof body.id === 'string' && typeof body.state === 'string' && typeof body.revision === 'number' ? { id: body.id, state: body.state, revision: body.revision, error: body.error ?? null, ...(validPass(body.pass) ? { pass: body.pass } : {}) } : null;

/**
 * 同じ画面に、同じ Agent の接続のボタンを 2 つ置く時に、2 つが分け合う状態（詳細の一番上と一番下。R-noah-detail-08）。
 * 待ち・理由の文・知らせの文と、進んでいる操作の錠を 1 つにする。2 つを同時に押しても、つなぐ操作は 1 回分で、2 つの表示は同じになる。
 * 作るのは、2 つのボタンの親（useNoahConnectShare）。渡さない時は、ボタンが自分の中に 1 つ持つ（今までの動き）。
 */
export type NoahConnectShare = {
  busy: boolean; setBusy: (busy: boolean) => void; error: string; setError: (error: string) => void; notice: string; setNotice: (notice: string) => void;
  capacityAt: number | null; setCapacityAt: (at: number | null) => void;
  retryWaitRef: { current: AbortController | null };
  /** 進んでいる操作があるか。押した時に、その場で立てる（描き直しを待たない）。 */
  lockRef: { current: boolean };
  /** 応答が届かなかった「接続」の操作 ID。もう片方のボタンで押し直しても、同じ ID で送る。 */
  operationRef: { current: string | null };
  /** 開いている確かめの箱（「接続を確認」）。2 つのボタンで 1 つだけ。second は、2 つ目のボタンの箱か。example は、「この例を使う」から開いたか。 */
  confirmation: { second: boolean; example: boolean } | null; setConfirmation: (confirmation: { second: boolean; example: boolean } | null) => void;
};
export function useNoahConnectShare(): NoahConnectShare {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<NoahConnectShare['confirmation']>(null);
  const lockRef = useRef(false), operationRef = useRef<string | null>(null);
  const [capacityAt, setCapacityAt] = useState<number | null>(null), retryWaitRef = useRef<AbortController | null>(null);
  return { busy, setBusy, error, setError, notice, setNotice, lockRef, operationRef, confirmation, setConfirmation, capacityAt, setCapacityAt, retryWaitRef };
}

export default function NoahConnectButton({ agentId, listed, signedIn, ownerScope, connection, onChange, resume = false, askAs = 'link', packageId = null, initialTool = null, referral = null, onboarding, inline, connectLabel, share, second = false }: {
  /** 系列の ID。 */
  agentId: string;
  /** 棚のカードから来た時、そのカードの ID（つなげる数を、カードで数えるため）。 */
  packageId?: string | null;
  /** サインイン後も、選んでいた仕事の入力へ戻す。入力値はURLへ入れない。 */
  initialTool?: string | null;
  /** 紹介リンクで来た番号（作業票 402）。サインインの戻り先の住所に残して運ぶ（Cookie を付けない国のため）。 */
  referral?: string | null;
  /** 一覧に載せているか。載せていない物は、つなげない。 */
  listed: boolean;
  signedIn: boolean;
  ownerScope: string | null;
  /** その本人の、切っていない接続。無ければ null。 */
  connection: NoahReadyConnection | null;
  onChange: (connection: NoahReadyConnection) => void;
  /** 詳細の画面だけ: サインインから戻った時に、置いてあった続きを行う。 */
  resume?: boolean;
  /** つながった後の主ボタン。一覧では「頼む」（詳細へ移る）。詳細では出さない（すぐ下に、道具の一覧が出る）。 */
  askAs?: 'link' | 'none';
  onboarding?: { formId?: string; host: string | null; beforeConnect: (example: boolean) => void };
  inline?: {
    button: RefObject<HTMLButtonElement | null>; host: string;
    onBusy: (busy: boolean) => void; onReview: () => void;
  };
  /** つなぐ前の主ボタンの字（詳細の見本 c「箱」の「開ける」。作業票 297）。押した時の動きは「接続」と同じ。渡さない時は「接続」。 */
  connectLabel?: string;
  /** 同じ画面の、もう 1 つの接続のボタンと分け合う状態（R-noah-detail-08）。2 つとも、同じ物を渡す。 */
  share?: NoahConnectShare;
  /** 2 つ目のボタン（詳細の一番下）。待ちの読み直し・全画面の「接続しています…」・読み上げの知らせは、1 つ目が受け持つ。 */
  second?: boolean;
}) {
  const {t}=useNoahLocale();

  const own = useNoahConnectShare();
  const { busy, setBusy, error, setError, notice, setNotice, lockRef, operationRef, confirmation: opened, setConfirmation, capacityAt, setCapacityAt, retryWaitRef } = share ?? own;
  // このボタンの下に出す確かめの箱。もう片方で開くと、こちらは閉じる。
  const confirmation = opened?.second === second ? opened.example : null;
  const confirmationId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => { if (confirmation !== null) cancel.current?.focus(); }, [confirmation]);
  // 応答が届かなかった「接続」は、押し直した時に、同じ操作 ID で送る（行と握手が増えない）。応答が届いたら、次は新しい ID。
  const started = useRef(false), activeAttempt = useRef<AbortController | null>(null);
  useEffect(() => () => activeAttempt.current?.abort(), [agentId, ownerScope]);
  const sound = useRef<NoahConnectionSound | null>(null), feedbackPending = useRef(false), inFlight = useRef(false);
  const detail = noahReadyDetailHref(agentId, { tool: initialTool, from: packageId });
  const base = noahConnectButtonView({ connection, busy, listed });
  const view = connectLabel && base.action === 'connect' ? { ...base, label: connectLabel } : base;
  function clearFeedback() { feedbackPending.current = false; sound.current?.dispose(); sound.current = null; }
  function connectedFeedback() {
    if (!feedbackPending.current) return;
    feedbackPending.current = false;
    noahHaptic('success'); sound.current?.play(); sound.current = null;
  }
  useEffect(() => () => clearFeedback(), []);

  async function call(path: string, body?: unknown, signal?: AbortSignal): Promise<{ status: number; body: Reply }> {
    const response = await fetch(path, {
      cache: 'no-store', method: body ? 'POST' : 'GET', signal,
      headers: body ? { 'Content-Type': 'application/json', [NOAH_CONNECT_MENU_HEADER]: '1', ...(ownerScope ? { [OWNER_SCOPE_HEADER]: ownerScope } : {}) } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() as Reply };
  }
  function openEsimGuide(id: string) {
    try { writeNoahConnectHandoff(window.sessionStorage, { agentId, id, at: Date.now() }); } catch { /* 保存できないブラウザでも、元の詳細に戻れる。 */ }
    window.location.assign(noahReadyEsimHref(referral ? `${detail}&${new URLSearchParams({ r: referral })}` : detail));
  }
  /** 応答を、画面へ映す。つながった時は、動く所を 3 秒だけ出す。 */
  function settle(reply: { status: number; body: Reply }, id: string | null) {
    operationRef.current = null;
    if (reply.body.ownerScope && reply.body.ownerScope !== ownerScope) {
      clearFeedback(); setError(NOAH_READY_TEXT.offline); return;
    }
    const next = asConnection(reply.body) ?? reply.body.connection ?? null;
    if (next?.state === 'connected' && reply.status === 200 && reply.body.ownerScope === ownerScope && reply.body.toolMenu) {
      keepNoahConnectMenu(next.id, ownerScope, reply.body.toolMenu);
    }
    if (next) onChange(next);
    if (reply.status === 401 && id) { clearFeedback(); openEsimGuide(id); return; }
    if (reply.status !== 200) { clearFeedback(); setError(reply.body.error ?? NOAH_READY_TEXT.offline); return; }
    if (next?.state === 'connected') { setNotice(`${reply.body.placeLabel ?? '相手のサーバー'}につなぎました`); connectedFeedback(); }
    // つなぐ途中で止まって、後始末が切った接続: 理由を出す（ボタンは「接続」に戻る。押すと、新しい操作として、つなぎ直す）。
    else if (!next || !noahConnectionPreparing(next.state)) { clearFeedback(); if (next?.error) setError(next.error); }
  }
  async function run(action: (controller: AbortController) => Promise<void>) {
    if (inFlight.current || lockRef.current) return;
    inFlight.current = true; lockRef.current = true; feedbackPending.current = true;
    const controller = new AbortController();
    activeAttempt.current = controller;
    inline?.onBusy(true);
    setBusy(true); setError(''); setNotice(''); setConfirmation(null);
    try { await action(controller); } catch {
      clearFeedback();
      if (!controller.signal.aborted) setError(NOAH_READY_TEXT.offline);
    } finally {
      activeAttempt.current = null;
      retryWaitRef.current = null;
      setCapacityAt(null);
      inFlight.current = false; lockRef.current = false;
      setBusy(false);
      inline?.onBusy(false);
    }
  }
  function sendConnection(
    initial: () => Promise<{ status: number; body: Reply }>, controller: AbortController, operationId: string | null,
  ) {
    let activeConnection: NoahReadyConnection | null = null;
    const remember = (reply: { status: number; body: Reply }) => {
      if (reply.body.ownerScope === ownerScope) activeConnection = asConnection(reply.body) ?? reply.body.connection ?? null;
      return reply;
    };
    return withNoahCapacityRetry<{ status: number; body: Reply }>((previous) => {
      if (!previous) return initial().then(remember);
      const next = asConnection(previous.body) ?? previous.body.connection;
      if (!next) throw new Error('Missing connection revision');
      return call(`/api/noah/connect/${next.id}`, { action: 'retry', revision: next.revision }, controller.signal).then(remember);
    }, {
      ownerScope, signal: controller.signal, connection: true, onWait: (until) => {
        const waiting = until === null ? null : controller;
        retryWaitRef.current = waiting;
        setCapacityAt(until);
        if (waiting) {
          operationRef.current = null;
          const pending = activeConnection;
          if (pending) onChange(pending);
        }
      },
    }).then((reply) => settle(reply, operationId));
  }
  const connect = (id: string) => run(async (controller) => {
    operationRef.current = id;
    const plan = await call(`/api/noah/connect-plan?${new URLSearchParams({ agent: agentId }).toString()}`, undefined, controller.signal);
    controller.signal.throwIfAborted();
    if (plan.status !== 200 || typeof plan.body.planSha256 !== 'string') { clearFeedback(); setError(plan.body.error ?? NOAH_READY_TEXT.offline); return; }
    if (inline) {
      const { agentId: plannedAgent, ownerScope: plannedOwner, badge, cost, place, price, sendsTo } = plan.body;
      if (plannedAgent !== agentId || plannedOwner !== ownerScope || badge !== 'one_click' ||
        cost?.taps !== 0 || cost?.typed !== 0 || place !== 'provider' ||
        price?.model !== 'free' || sendsTo?.host !== inline.host) {
        clearFeedback();
        inline.onReview();
        return;
      }
    }
    await sendConnection(() => call('/api/noah/connect', { id, agentId, planSha256: plan.body.planSha256, ...(packageId ? { packageId } : {}) }, controller.signal), controller, id);
  });
  const retry = (current: NoahReadyConnection) => run(async (controller) => {
    await sendConnection(() => call(`/api/noah/connect/${current.id}`, { action: 'retry', revision: current.revision }, controller.signal), controller, null);
  });
  function press(useExample = false, confirmed = false) {
    if (view.disabled || inFlight.current || lockRef.current) return;
    if (view.action === 'connect' && onboarding?.formId && !confirmed) {
      setConfirmation({ second, example: useExample });
      return;
    }
    if (signedIn && (view.action === 'connect' || view.action === 'retry')) {
      sound.current?.dispose(); sound.current = prepareNoahConnectionSound();
    }
    if (view.action === 'connect') {
      onboarding?.beforeConnect(useExample);
      const id = operationRef.current ?? crypto.randomUUID();
      if (!signedIn) openEsimGuide(id); else void connect(id);
    } else if (view.action === 'retry' && connection) void retry(connection);
  }

  // サインインから戻った時: 10 分以内の続きがあれば、同じ操作 ID で、計画の読み直しから続ける。
  useEffect(() => {
    if (!resume || !signedIn || started.current) return;
    started.current = true;
    const handoff = takeNoahConnectHandoff(window.sessionStorage, agentId, Date.now());
    if (handoff && (!connection || connection.state === 'disconnected')) void connect(handoff.id);
    // 1 回だけ（サインインの状態が分かった時）。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, signedIn]);
  // つながったら、開いたままの確かめの箱を閉じる（別の要求がつないだ時も。「切る」の後に、押していない箱が出ない）。
  const connected = connection?.state === 'connected';
  useEffect(() => {
    if (connected) setConfirmation(null);
    // setConfirmation は useState の setter（親と分け合う時も同じ物）で、変わらない。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);
  // 「つなぎました」は 3 秒で消す。
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
    // setNotice は useState の setter（親と分け合う時も同じ物）で、変わらない。知らせの文が変わった時だけ、数え直す。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);
  // 別の要求が進めている途中の接続（同時に 2 回押した時など）は、少し待って読み直す。
  const pendingId = !second && connection && noahConnectionPreparing(connection.state) && !busy ? connection.id : null;
  useEffect(() => {
    if (!pendingId) return;
    let stopped = false, tries = 0;
    const timer = setInterval(() => {
      if (++tries > 20) { clearInterval(timer); if (!stopped) { clearFeedback(); setError(NOAH_READY_TEXT.slow); } return; }
      void call(`/api/noah/connect/${pendingId}`).then((reply) => {
        const next = asConnection(reply.body);
        if (stopped || reply.status !== 200 || !next) return;
        onChange(next);
        if (next.state === 'connected') connectedFeedback();
        else if (!noahConnectionPreparing(next.state)) clearFeedback();
        // 待っている間に、後始末が切った: 理由を出す（ボタンは「接続」に戻る）。
        if (next.state === 'disconnected' && next.error) setError(next.error);
      }).catch(() => undefined);
    }, 1500);
    return () => { stopped = true; clearInterval(timer); };
    // 読み直すのは、その接続の ID が変わった時だけ。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingId]);

  const note = capacityAt ? '' : error || view.note;
  const waiting = !capacityAt && (busy || (!!pendingId && !error));
  function dismissConfirmation() {
    setConfirmation(null);
    trigger.current?.focus();
  }
  const main = view.label === null || (inline && view.action === 'retry') ? null : view.action === 'ask'
    ? (askAs === 'link' ? <Link className={styles.primary} href={detail}>{t(view.label)}</Link> : null)
    : onboarding?.formId && view.action === 'connect' ? <form id={onboarding.formId} onSubmit={(event) => {
      event.preventDefault();
      trigger.current = (event.nativeEvent as SubmitEvent).submitter;
      press(trigger.current?.getAttribute('value') === 'example');
    }}>
      <button type="submit" className={styles.primary} disabled={view.disabled} aria-expanded={confirmation !== null} aria-controls={confirmation !== null ? confirmationId : undefined}>{t(view.label)}</button>
    </form> : <button ref={inline?.button} type="button" className={styles.primary} disabled={view.disabled} aria-busy={busy || undefined} onClick={() => press()}>{capacityAt ? t('空きを待っています…') : busy ? <NoahLoading compact label={t(view.label)} /> : t(view.label)}</button>;
  // 出す物が無い時（詳細の画面で、つながった後）は、区切りの線も出さない。
  if (!main && !notice && !note) return null;
  return <div data-eye-lock="connect" className={styles.connect} data-noah-inline-connect={inline ? '' : undefined}>
    {waiting && !second && (inline ? <output>{t('接続しています…')}</output> :
      <div className={styles.connectionOverlay} data-noah-connection-loading="true"><NoahLoading variant="connection" label={t('接続しています…')} /></div>)}
    {main}
    {capacityAt && !second && <NoahCapacityWait until={capacityAt} onCancel={() => retryWaitRef.current?.abort()} />}
    {onboarding && confirmation !== null && <fieldset id={confirmationId} className={overview.confirmation} data-noah-connect-confirmation data-eye-lock="confirm">
      <legend>{t('接続を確認')}</legend>
      {onboarding.host && <p data-eye-lock="destination">{t('送信先: {host}', { host: onboarding.host })}</p>}
      <p data-eye-lock="destination">{t('依頼に入力した内容は、依頼を送るときに提供元へ送信されます。')}</p>
      {!signedIn && <p data-eye-lock="signin">{t('接続にはNoahへのログインが必要です。')}</p>}
      <div className={overview.confirmationActions}>
        <button ref={cancel} type="button" className={styles.secondary} onClick={dismissConfirmation} onKeyDown={(event) => { if (event.key === 'Escape') dismissConfirmation(); }}>{t('戻る')}</button>
        <button type="button" className={styles.primary} onClick={() => {
          setConfirmation(null);
          press(confirmation, true);
        }} onKeyDown={(event) => { if (event.key === 'Escape') dismissConfirmation(); }}>{t('接続')}</button>
      </div>
    </fieldset>}
    {notice && (second ? <p className={styles.notice}>{t(notice)}</p> : <output className={styles.notice}>{t(notice)}</output>)}
    {note && <p className={styles.reason} role={error && !second ? 'alert' : undefined}>{note}</p>}
  </div>;
}
