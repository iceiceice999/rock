'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import { browserConditions, browserEligible, makeBrowserPoolApi } from '@/lib/noah-compute-pool-browser';
import { readPoolPair, type PoolPair } from '@/lib/noah-compute-pool-pair';
import { allowPoolRejoin, callBrowserPool as call, clearPoolBrowserDevice, readPoolBrowserDevice as savedDevice, runPoolBrowser } from '@/lib/noah-compute-pool-embed';
import common from './noah-unified.module.css';
import base from './noah-shared-compute.module.css';
import styles from './noah-compute-pool.module.css';

const CSV_AGENT = 'market:tool:rockstar-csv-cleanup';
const sourceNames: Record<string, string> = {
  base: '月の基本枠', starter: 'はじめの枠', earned: '提供でためた枠', gift: 'もらった枠', tank: 'タンクから出した枠', refund: '戻ってきた枠',
};
const opNames: Record<string, string> = {
  grant: '付与', mint: 'テストに合格', spend: '仕事を依頼', earn: '計算を提供', refund: '戻り', gift: 'おすそわけを作成', redeem: 'おすそわけを受け取り',
  gift_return: 'おすそわけの取り消し', tank_in: 'タンクに入れた', tank_out: 'タンクから出した', expire: '期限切れ', fee: '端数',
};
const jobStates: Record<string, string> = { open: '参加端末で計算中', done: '検収済み', failed: '検収できませんでした', cancelled: '取り消し済み', expired: '期限切れ（枠は戻りました）' };
const giftStates = { open: '受け取り待ち', redeemed: '受け取り済み', returned: '戻りました' };

type Lot = { source: string; giftable: boolean; expiresAt: number; amount: number };
type Board = {
  open: boolean; accepting: boolean; ownerScope: string; hostConsentVersion: string; jobConsentVersion: string;
  points: { total: number; giftable: number; expiringThisMonth: number; lots: Lot[] };
  earnedThisMonth: number;
  tank: { stock: number; withdrawnThisMonth: number; monthlyCap: number; needBelow: number; min: number };
  gifts: { id: string; amount: number; status: keyof typeof giftStates; createdAt: number; codeExpiresAt: number }[];
  history: { kind: string; amount: number; at: number }[];
  limits: { giftMin: number; giftMaxPerGift: number; giftMonthlyCap: number };
  devices: { id: string; kind: string; active: boolean; proven: boolean; trusted: boolean; validTotal: number; invalidTotal: number; quarantinedUntil: number | null; lastClaimAt: number | null }[];
  jobs: { id: string; requestId: string; title: string; status: string; lots: number; verifiedLots: number; cost: number; refunded: number; createdAt: number; speed?: Speed; surcharge?: number }[];
  /** 速い便の切り替えが開いている時だけある（NOAH_COMPUTE_EXPRESS）。 */
  express?: { surchargeBps: number; wideSurchargeBps: number; width: number; wideWidth: number; hedge: number; entitled?: boolean };
  results: { seq: number; status: string; result: { text?: string } | null }[] | null;
  pool: { devices: number; people: number; waitingLots: number; verifiedLastHour: number };
};
type Session = { deviceId: string; line: string };
type Speed = 'normal' | 'express' | 'express-wide';
type Estimate = { lots: number; normal: { total: number }; express?: { total: number }; expressWide?: { total: number } };
const speedNames: Record<Speed, string> = { normal: 'ふつう', express: '速い便', 'express-wide': 'もっと速く' };
function Check({ value, change, disabled, children }: { value: boolean; change: (value: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return <label data-eye-lock="consent" className={base.consent}><input type="checkbox" disabled={disabled} checked={value} onChange={event => change(event.target.checked)} />{children}</label>;
}

/** The shared compute pool: points left, sharing them, taking part, and asking for work. */
type AndroidSharing = {
  state(): string;
  setEnabled(enabled: boolean): void;
  batterySettings(): void;
};
type AndroidSharingState = { enabled: boolean; status: string; passed: number; earned: number };

function useAndroidSharing() {
  const [state, setState] = useState<AndroidSharingState | null>(null);
  const bridge = useRef<AndroidSharing | undefined>(undefined);
  useEffect(() => {
    bridge.current = (window as Window & { NoahAndroidSharing?: AndroidSharing }).NoahAndroidSharing;
    if (!bridge.current) return;
    const read = () => {
      try {
        const result: AndroidSharingState = JSON.parse(bridge.current!.state());
        if (typeof result.enabled === 'boolean' && typeof result.status === 'string') setState(result);
      } catch { /* The Android controls can still be opened from Quick Settings. */ }
    };
    read();
    window.addEventListener('noah-android-sharing', read);
    return () => window.removeEventListener('noah-android-sharing', read);
  }, []);
  return { state, bridge };
}

export default function NoahComputePool() {
  const { t, locale } = useNoahLocale();
  const day = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' });
  const n = (value: number) => value.toLocaleString(locale);
  const android = useAndroidSharing();
  const [board, setBoard] = useState<Board | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [giftAmount, setGiftAmount] = useState('100'), [redeem, setRedeem] = useState(''), [tankAmount, setTankAmount] = useState('50');
  const [issued, setIssued] = useState<{ code: string; amount: number; until: number } | null>(null);
  const [onPower, setOnPower] = useState(false), [onWifi, setOnWifi] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [nodeKey, setNodeKey] = useState<{ id: string; token: string } | null>(null);
  const [csv, setCsv] = useState(''), [jobOk, setJobOk] = useState(false);
  const [shown, setShown] = useState<{ requestId: string; text: string } | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [quote, setQuote] = useState<{ csv: string; data: Estimate } | null>(null);
  const [pair, setPair] = useState<PoolPair | null>(null), [paired, setPaired] = useState(false);
  const stopper = useRef<AbortController | null>(null);
  const focusedPoolTitle = useRef(false);
  const scrolledToAndroidControls = useRef(false);
  const hasAndroidControls = android.state !== null && board?.open === true;

  useEffect(() => {
    if (!hasAndroidControls || scrolledToAndroidControls.current || window.location.hash !== '#pool-join') return;
    scrolledToAndroidControls.current = true;
    document.getElementById('pool-join')?.scrollIntoView();
  }, [hasAndroidControls]);

  useEffect(() => {
    if (window.location.hash !== '#pool-title' || focusedPoolTitle.current) return;
    const frame = requestAnimationFrame(() => {
      const heading = document.getElementById('pool-title');
      if (window.location.hash !== '#pool-title' || !heading || focusedPoolTitle.current) return;
      heading.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
      focusedPoolTitle.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [board?.open]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    call<Board>(null, null, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setBoard(data);
      // While the person's own request is open, look again every few seconds. Taking part alone
      // does not read the account again (task 190): see the device status below.
      if (data.open && data.jobs.some(job => job.status === 'open')) timer = window.setTimeout(() => setRefresh(value => value + 1), 5_000);
    }).catch(() => { /* Signed out or offline: the page above already explains how to sign in. */ });
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [refresh]);
  const sharingId = session?.deviceId ?? null, sharingOwner = board?.ownerScope ?? null;
  useEffect(() => {
    if (!sharingId || !sharingOwner) return;
    const device = savedDevice(sharingOwner);
    if (device?.id !== sharingId) return;
    const controller = new AbortController();
    const read = makeBrowserPoolApi('/api/noah/shared-compute/pool', device.id, device.token);
    // Every minute (候補).
    const timer = setInterval(() => {
      read('status', {}, controller.signal).then(status => {
        if (controller.signal.aborted) return;
        const { validTotal, invalidTotal } = status as { validTotal: number; invalidTotal: number };
        setBoard(current => current && { ...current, devices: current.devices.map(row => row.id === sharingId ? { ...row, validTotal, invalidTotal } : row) });
      }).catch(() => { /* The work loop reports its own failures. */ });
    }, 60_000);
    // The person's points change slowly: read the account every ten minutes (候補).
    const account = setInterval(() => setRefresh(value => value + 1), 600_000);
    return () => { controller.abort(); clearInterval(timer); clearInterval(account); };
  }, [sharingId, sharingOwner]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPair(readPoolPair(window.location.search)));
    return () => cancelAnimationFrame(frame);
  }, []);
  const pairOpen = !!pair && board?.open === true;
  useEffect(() => { if (pairOpen) document.getElementById('pool-pair')?.scrollIntoView({ block: 'start' }); }, [pairOpen]);
  useEffect(() => () => stopper.current?.abort(), []);
  // 速い便の見積もり: 依頼する前に、ふつう n 枠・速い便 最大 m 枠を出す（切り替えが開いている時だけ）。
  const expressOpen = !!board?.express && board.accepting;
  const scope = board?.ownerScope ?? null;
  const estimate = expressOpen && quote?.csv === csv ? quote.data : null;
  useEffect(() => {
    if (!expressOpen || !csv.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      call<Estimate>(scope, { action: 'estimate', workload: 'eve-agent-chain-v1', lots: [{ agents: [CSV_AGENT], source: csv }] }, controller.signal)
        .then(data => { if (!controller.signal.aborted) setQuote({ csv, data }); })
        .catch(() => { /* The estimate is optional; sending still shows the exact amount or the reason. */ });
    }, 400);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [csv, expressOpen, scope]);

  if (!board?.open) return <section className={styles.pool} aria-labelledby="pool-title">
    <h2 id="pool-title" tabIndex={-1}>{t('みんなの計算')}</h2>
    <p>{t('計算枠と提供実績を表示できません。')}</p>
  </section>;
  const owner = board.ownerScope;
  const waiting = board.jobs.some(job => job.status === 'open');
  const reload = () => setRefresh(value => value + 1);
  async function act(body: object, done: (data: Record<string, unknown>) => string | void) {
    setBusy(true); setError(''); setNotice('');
    try {
      const message = done(await call<Record<string, unknown>>(owner, body));
      if (message) setNotice(message);
      reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '接続を確認して、もう一度お試しください。');
    } finally { setBusy(false); }
  }
  const amount = (text: string) => (/^\d{1,6}$/.test(text) ? Number(text) : NaN);

  async function joinHere() {
    const controller = new AbortController();
    stopper.current = controller;
    setError(''); setNotice('');
    allowPoolRejoin('browser');
    try {
      const totals = await runPoolBrowser({
        board: board!, kind: 'browser', workers: 2, signal: controller.signal,
        eligible: async () => browserEligible(await browserConditions(), { power: onPower, network: onWifi }),
        onDevice: deviceId => {
          setSession({ deviceId, line: 'プログラムを確かめています…' });
          // A device registered just now is not in the list yet.
          if (!board!.devices.some(device => device.id === deviceId)) reload();
        },
        log: line => setSession(current => current && { ...current, line }),
      });
      setNotice(t('参加を終えました。ロット {total} 件のうち {passed} 件が合格しました。', { total: n(totals.lots), passed: n(totals.accepted) }));
    } catch (failure) {
      if (controller.signal.aborted) setNotice('参加をやめました。登録は残るので、次に参加する時も同じ記録で続けられます。');
      else setError(failure instanceof Error ? failure.message : '参加を続けられませんでした。');
    } finally {
      // The registration stays, so the next start continues the same record.
      // 「提供を停止」 in the device list ends it.
      stopper.current = null;
      setSession(null);
      reload();
    }
  }
  async function showResult(requestId: string) {
    try {
      const data = await call<Board>(null, null, undefined, '?requestId=' + requestId);
      setShown({ requestId, text: data.results?.map(lot => lot.result?.text ?? '（結果の保存期間が終わりました）').join('\n\n') ?? '' });
    } catch (failure) { setError(failure instanceof Error ? failure.message : '成果を開けませんでした。'); }
  }
  const chosenTotal = speed === 'express' ? estimate?.express?.total : speed === 'express-wide' ? estimate?.expressWide?.total : undefined;
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const canTake = board.points.total < board.tank.needBelow && board.tank.stock >= board.tank.min && board.tank.withdrawnThisMonth < board.tank.monthlyCap;

  const [beforeTerms, afterTerms] = t('参加すると、{terms}に沿って、この端末の計算を貸します。いつでも止められます。').split('{terms}');
  const joinTerms = <p className={base.note}>
    {beforeTerms}<Link className={styles.termsLink} href="/noah/learn?guide=compute-sharing">{t('計算共有の規約')}</Link>{afterTerms}
  </p>;

  return <section className={styles.pool} aria-labelledby="pool-title">
    <h2 id="pool-title" tabIndex={-1}>{t('みんなの計算')}</h2>
    <p>{t('使っていない端末の計算を持ち寄って、Agentの仕事に使う仕組みです。使わなかった計算枠は、人に送れます。')}</p>
    <div className={styles.balance}>
      <p className={styles.total}><span>{t('計算枠の残り')}</span><strong>{n(board.points.total)}</strong></p>
      <dl className={styles.facts}>
        <div><dt>{t('今月ためた分')}</dt><dd>{n(board.earnedThisMonth)}</dd></div>
        <div><dt>{t('人に送れる分')}</dt><dd>{n(board.points.giftable)}</dd></div>
        <div><dt>{t('今月末で消える分')}</dt><dd>{n(board.points.expiringThisMonth)}</dd></div>
      </dl>
    </div>
    {!!board.points.lots.length && <details className={styles.detail}><summary>{t('内訳と期限')}</summary>
      <ul className={base.list}>{board.points.lots.map((lot, i) => <li key={i}><strong>{t(sourceNames[lot.source] ?? lot.source)} · {n(lot.amount)}</strong><span>{t('有効期限 {date}', { date: day.format(lot.expiresAt - 1) })}{lot.giftable ? null : <> · {t('自分で使う分')}</>}</span></li>)}</ul>
    </details>}
    {!board.accepting && <output className={base.note}>{t('いまは新しい依頼と端末の参加を止めています。開いている依頼は期限で終わり、残りの計算枠は自動で戻ります。おすそわけとタンクは使えます。')}</output>}
    <p className={base.note}>{t('参加端末 {devices} 台・参加者 {people} 人・待機 {waiting} ロット・直近1時間の合格 {passed} ロット', {
      devices: n(board.pool.devices), people: n(board.pool.people), waiting: n(board.pool.waitingLots), passed: n(board.pool.verifiedLastHour),
    })}</p>
    {!!(error || notice) && <div className={base.feedback}>{error ? <p role="alert">{t(error)}</p> : <output>{t(notice)}</output>}</div>}

    {pair && <section className={base.section} aria-labelledby="pool-pair">
      <h3 id="pool-pair">{t('パソコンを登録する')}</h3>
      {paired
        ? <output>{t('登録しました。パソコンの画面に戻ってください。')}</output>
        : <>
            <p>{t('パソコンの画面に、同じ番号が出ている事を確かめてください。違う時は、登録しないでください。')}</p>
            <p className={styles.total}><span>{t('確かめの番号')}</span><strong>{pair.code}</strong></p>
            {joinTerms}
            <button type="button" className={common.primary} disabled={busy || !board.accepting} onClick={() => void act(
              { action: 'enroll', deviceId: pair.deviceId, kind: 'node', deviceTokenHash: pair.tokenHash, consentVersion: board.hostConsentVersion, acceptThirdParty: true },
              () => {
                setPaired(true);
                // A reload must not offer the same registration again.
                const url = new URL(window.location.href);
                url.searchParams.delete('pair');
                window.history.replaceState(window.history.state, '', url);
              })}>{t('同意して参加する')}</button>
          </>}
    </section>}

    <section className={base.section} aria-labelledby="pool-gift">
      <h3 id="pool-gift">{t('おすそわけ')}</h3>
      <p>{t('余った計算枠を、コードで人に送れます。コードは3日以内（月末まで）に使ってもらってください。受け取った枠は翌月末まで使えます。')}</p>
      <label className={base.field}>{t('送る量（{min}〜{max}）', { min: n(board.limits.giftMin), max: n(board.limits.giftMaxPerGift) })}
        <input inputMode="numeric" value={giftAmount} onChange={event => setGiftAmount(event.target.value)} disabled={busy} /></label>
      <button type="button" className={common.secondary} disabled={busy || !(amount(giftAmount) >= board.limits.giftMin)} onClick={() => void act(
        { action: 'giftCreate', requestId: crypto.randomUUID(), amount: amount(giftAmount) },
        data => { if (typeof data.code === 'string') setIssued({ code: data.code, amount: data.amount as number, until: data.codeExpiresAt as number }); })}>{t('おすそわけコードを作る')}</button>
      {issued && <div className={base.setup}>
        <p>{t('{amount} 枠のおすそわけコードです。相手に伝えてください。この画面を閉じると、もう表示できません。', { amount: n(issued.amount) })}</p>
        <code className={styles.code}>{issued.code}</code>
        <p className={base.note}>{t('{date} までに使われなければ、自動で元の枠に戻ります。', { date: day.format(issued.until - 1) })}</p>
      </div>}
      <label className={base.field}>{t('受け取ったコード')}
        <input value={redeem} onChange={event => setRedeem(event.target.value)} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
      <button type="button" className={common.secondary} disabled={busy || redeem.replace(/[\s-]/g, '').length !== 16} onClick={() => void act(
        { action: 'giftRedeem', code: redeem }, data => { setRedeem(''); return t('{amount} 枠を受け取りました。', { amount: n(data.amount as number) }); })}>{t('受け取る')}</button>
      {!!board.gifts.length && <ul className={base.list} aria-label={t('送ったおすそわけ')}>{board.gifts.map(gift => <li key={gift.id}>
        <strong>{n(gift.amount)}</strong><span>{t(giftStates[gift.status])} · {gift.status === 'open'
          ? t('{date} まで（過ぎたら戻ります）', { date: day.format(gift.codeExpiresAt) })
          : t('作成日 {date}', { date: day.format(gift.createdAt) })}</span>
        {gift.status === 'open' && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'giftCancel', giftId: gift.id }, () => 'おすそわけを取り消しました。元の枠に戻りました。')}>{t('取り消す')}</button>}
      </li>)}</ul>}
    </section>

    <section className={base.section} aria-labelledby="pool-tank">
      <h3 id="pool-tank">{t('みんなのタンク')}</h3>
      <p>{t('余った計算枠を共有します。残りが {min} 未満の人は月に {max} 枠まで受け取れます。', { min: n(board.tank.needBelow), max: n(board.tank.monthlyCap) })}</p>
      <p><strong className={base.price}>{t('タンクに {count} 枠', { count: n(board.tank.stock) })}</strong> · {t('今月受け取った量は {count} 枠', { count: n(board.tank.withdrawnThisMonth) })}</p>
      <label className={base.field}>{t('量')}
        <input inputMode="numeric" value={tankAmount} onChange={event => setTankAmount(event.target.value)} disabled={busy} /></label>
      <div className={styles.row}>
        <button type="button" className={common.secondary} disabled={busy || !(amount(tankAmount) >= board.tank.min)} onClick={() => void act(
          { action: 'tankDeposit', requestId: crypto.randomUUID(), amount: amount(tankAmount) }, () => 'タンクに入れました。ありがとうございます。')}>{t('タンクに入れる')}</button>
        <button type="button" className={common.secondary} disabled={busy || !canTake || !(amount(tankAmount) >= board.tank.min)} onClick={() => void act(
          { action: 'tankWithdraw', requestId: crypto.randomUUID(), amount: amount(tankAmount) }, () => 'タンクから出しました。翌月末まで使えます。')}>{t('タンクから出す')}</button>
      </div>
    </section>

    <section className={base.section} aria-labelledby="pool-join-title" id="pool-join">
      <h3 id="pool-join-title">{t('端末で参加する')}</h3>
      <p>{t('この端末の計算を、他の人の仕事に貸します。合格した分だけ計算枠がたまります。渡されるのは、依頼した人が送信に同意した公開の入力だけです。あなたのファイルや画面は使いません。')}</p>
      {android.state && <div className={base.setup}>
        <p>{t('共有をオンにして画面を消すと、条件がそろった時に3分後から仕事を受け取ります。')}</p>
        <output>{t(android.state.status)} · {t('合格 {passed} 件・今月 {earned} 枠', { passed: n(android.state.passed), earned: n(android.state.earned) })}</output>
        {!android.state.enabled && joinTerms}
        <div className={styles.row}>
          <button type="button" className={common.primary} disabled={!android.state.enabled && !board.accepting}
            onClick={() => {
              if (!android.state!.enabled) allowPoolRejoin('android');
              android.bridge.current?.setEnabled(!android.state!.enabled);
            }}>
            {android.state.enabled ? t('この端末の共有を止める') : t('同意して参加する')}
          </button>
          <button type="button" className={common.secondary} onClick={() => android.bridge.current?.batterySettings()}>{t('電池の最適化設定')}</button>
        </div>
      </div>}
      {!android.state && <>
      <Check value={onPower} change={setOnPower} disabled={!!session}>{t('充電器・電源につないでいます。')}</Check>
      <Check value={onWifi} change={setOnWifi} disabled={!!session}>{t('Wi-Fiなど、使い放題の回線です。')}</Check>
      {session
        ? <div className={base.setup} aria-live="polite"><p><strong>{t('このブラウザーで参加中です。')}</strong>{t('画面を閉じる・隠すと止まります。')}</p><p>{t(session.line)}</p>
            <button type="button" className={common.secondary} onClick={() => stopper.current?.abort()}>{t('参加をやめる')}</button></div>
        : <>
            {joinTerms}
            <button type="button" className={common.primary} disabled={busy || !board.accepting || !onPower || !onWifi} onClick={() => void joinHere()}>{t('同意して参加する')}</button>
          </>}
      </>}
      <details className={styles.detail}><summary>{t('Mac・Linuxで、画面を閉じても参加する')}</summary>
        <p>{t('Node.js 22以降が必要です。端末ごとに、下のボタンで端末IDとトークンを作ります。')}</p>
        {joinTerms}
        <button type="button" className={common.secondary} disabled={busy || !board.accepting} onClick={() => { const id = crypto.randomUUID(); void act(
          { action: 'enroll', deviceId: id, kind: 'node', consentVersion: board.hostConsentVersion, acceptThirdParty: true },
          data => { setNodeKey({ id, token: data.deviceToken as string }); }); }}>{t('同意して参加する')}</button>
        {nodeKey && <div className={base.setup}>
          <p>{t('ターミナルで次を実行し、聞かれたらトークンを貼り付けます。トークンはこの画面にだけ表示します。')}</p>
          <pre className={styles.command}><code>{`mkdir -p noah-pool && cd noah-pool
for f in pool-runner.mjs pool-loop.mjs pool-programs.mjs eve-agents.mjs; do curl -fsSLO ${origin}/noah-shared-compute/$f; done
node pool-runner.mjs --device ${nodeKey.id}`}</code></pre>
          <p>{t('トークン')}　<code className={styles.code}>{nodeKey.token}</code></p>
          <p className={base.note}>{t('電源・温度・回線を測れない機械では、参加プログラムが必要な申告（--on-ac など）を案内します。')}</p>
        </div>}
      </details>
      {!!board.devices.length && <ul className={base.list} aria-label={t('登録した端末')}>{board.devices.map(device => <li key={device.id}>
        <strong>{t(device.kind === 'browser' ? 'ブラウザー' : device.kind === 'node' ? 'Mac・Linux' : 'Android')}{device.id === savedDevice(owner)?.id ? <> · {t('このブラウザー')}</> : null} · {t(device.active ? '登録中' : '停止済み')}</strong>
        <span>{t('合格 {count} 件', { count: n(device.validTotal) })}{device.invalidTotal ? <> · {t('不一致 {count} 件', { count: n(device.invalidTotal) })}</> : null}{device.trusted ? <> · {t('実績あり')}</> : device.proven ? null : <> · {t('テスト中')}</>}{device.quarantinedUntil ? <> · {t('{date} まで休み', { date: day.format(device.quarantinedUntil) })}</> : null}</span>
        {device.active && device.id !== session?.deviceId && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'revoke', deviceId: device.id }, () => {
          if (device.id === savedDevice(owner)?.id) clearPoolBrowserDevice();
          return '端末の提供を停止しました。';
        })}>{t('提供を停止')}</button>}
      </li>)}</ul>}
    </section>

    <section className={base.section} aria-labelledby="pool-job">
      <h3 id="pool-job">{t('仕事を頼む（CSVを整える・10）')}</h3>
      <p>{t('公開してよいCSVを、参加端末が整えます（前後の空白を取り、重複した行をまとめます）。別々の人の端末2台の結果が一致したら合格です。')}</p>
      <label className={base.field}>{t('公開してよいCSV（4,000文字まで）')}
        <textarea rows={4} maxLength={4000} value={csv} onChange={event => { setCsv(event.target.value); setJobOk(false); }} disabled={busy} spellCheck={false} placeholder={'name,qty\nitem , 1\nitem , 1'} /></label>
      <Check value={jobOk} change={setJobOk} disabled={busy || !csv.trim()}>{t('このCSVを、Noahと他の利用者の参加端末に送ることに同意します。端末の持ち主は内容を読めます。')}</Check>
      {board.express && board.accepting && <fieldset className={styles.speeds} disabled={busy}>
        <legend>{t('速さ')}</legend>
        {(['normal', 'express', 'express-wide'] as const).map(option => {
          const total = option === 'normal' ? estimate?.normal.total : option === 'express' ? estimate?.express?.total : estimate?.expressWide?.total;
          const bps = option === 'express' ? board.express!.surchargeBps : board.express!.wideSurchargeBps;
          const width = option === 'express' ? board.express!.width : board.express!.wideWidth;
          return <label key={option} className={styles.speed}>
            <input type="radio" name="pool-speed" value={option} checked={speed === option} disabled={option !== 'normal' && !board.express!.entitled} onChange={() => setSpeed(option)} />
            <span className={styles.speedName}>{t(speedNames[option])}</span>
            <span className={styles.speedCost}>{total === undefined ? '—' : option === 'normal' ? t('{amount} 枠', { amount: n(total) }) : t('最大 {amount} 枠', { amount: n(total) })}</span>
            <span className={styles.speedNote}>{option === 'normal'
              ? t('今までの順番で配ります。')
              : t('先に配り、{hedge} 台多く重ねます。同時に {width} ロットまで。合格したロットごとに上乗せ {percent}%。使わなかった分は戻ります。', { hedge: n(board.express!.hedge), width: n(width), percent: n(bps / 100) })}</span>
          </label>;
        })}
        {chosenTotal !== undefined && chosenTotal > board.points.total && <div className={base.setup}>
          <output>{t('この速さには、計算枠が足りません（最大 {need} 枠、残り {have} 枠）。', { need: n(chosenTotal), have: n(board.points.total) })}</output>
          {estimate!.normal.total <= board.points.total && <button type="button" className={common.secondary} onClick={() => setSpeed('normal')}>{t('ふつうの速さで進める')}</button>}
        </div>}
        {!board.express.entitled && <p className={base.note}>{t('ふつうの速さは無料のまま使えます。速い便は eSIM の人の物です。')}</p>}
        <p className={base.note}>{t('鍵やログインが要る工程は、ほかの人の端末へ出しません。')}</p>
      </fieldset>}
      <button type="button" className={common.secondary} disabled={busy || !board.accepting || !jobOk || board.points.total < 10} onClick={() => void act(
        { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [{ agents: [CSV_AGENT], source: csv }], consentVersion: board.jobConsentVersion, acceptThirdParty: true,
          ...(board.express?.entitled && speed !== 'normal' ? { speed } : {}) },
        () => { setCsv(''); setJobOk(false); setSpeed('normal'); return '依頼を受け付けました。参加端末を待っています。'; })}>{t('参加端末に依頼')}</button>
      {board.points.total < 10 && <p className={base.note}>{t('計算枠が足りません。端末で参加してためるか、おすそわけ・タンクを使えます。')}</p>}
      {waiting && <output className={base.note}>{t('計算中の依頼があります。数秒ごとに確認しています。')}</output>}
      {!!board.jobs.length && <ul className={base.list} aria-label={t('自分の依頼')}>{board.jobs.map(job => <li key={job.id}>
        <strong>{job.title}{job.speed && job.speed !== 'normal' ? <> · {t(speedNames[job.speed])}</> : null}</strong><span>{t(jobStates[job.status] ?? job.status)} · {t('ロット {verified}/{total}・使った枠 {used}', { verified: n(job.verifiedLots), total: n(job.lots), used: n(job.cost + (job.surcharge ?? 0) - job.refunded) })}{job.refunded ? <> · {t('戻り {amount} 枠', { amount: n(job.refunded) })}</> : null}</span>
        {job.status === 'open' && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'cancel', jobId: job.id }, () => '依頼を取り消しました。未完了の分の枠は戻りました。')}>{t('取り消す')}</button>}
        {job.status === 'done' && <button type="button" className={common.secondary} onClick={() => void showResult(job.requestId)}>{t('成果を見る')}</button>}
        {shown?.requestId === job.requestId && <pre className={base.chainResult}>{shown.text}</pre>}
      </li>)}</ul>}
    </section>

    {!!board.history.length && <details className={styles.detail}><summary>{t('計算枠の記録')}</summary>
      <ul className={base.list}>{board.history.map((op, i) => <li key={i}><strong>{t(opNames[op.kind] ?? op.kind)} · {n(op.amount)}</strong><span>{day.format(op.at)}</span></li>)}</ul>
    </details>}
  </section>;
}
