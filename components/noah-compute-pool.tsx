'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import {
  browserConditions,
  browserEligible,
  loadBrowserPrograms,
  makeBrowserPoolApi,
  releaseBrowserPrograms,
  runBrowserLot,
} from '@/lib/noah-compute-pool-browser';
import { workLoop } from '@/public/noah-shared-compute/pool-loop.mjs';
import common from './noah-unified.module.css';
import base from './noah-shared-compute.module.css';
import styles from './noah-compute-pool.module.css';

const endpoint = '/api/noah/shared-compute/pool';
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
const day = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' });
const n = (value: number) => value.toLocaleString('ja-JP');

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
  jobs: { id: string; requestId: string; title: string; status: string; lots: number; verifiedLots: number; cost: number; refunded: number; createdAt: number }[];
  results: { seq: number; status: string; result: { text?: string } | null }[] | null;
  pool: { devices: number; people: number; waitingLots: number; verifiedLastHour: number };
};
type Session = { deviceId: string; line: string };
type SavedDevice = { id: string; token: string };

// A browser that took part before keeps its device, and with it its record of correct work.
const DEVICE_KEY = 'noah.pool.browser-device.v1';
function savedDevice(owner: string): SavedDevice | null {
  try {
    const value = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null') as (SavedDevice & { owner: string }) | null;
    return value && value.owner === owner && typeof value.id === 'string' && typeof value.token === 'string' ? { id: value.id, token: value.token } : null;
  } catch {
    return null;
  }
}
function saveDevice(owner: string, device: SavedDevice | null) {
  try {
    if (device) localStorage.setItem(DEVICE_KEY, JSON.stringify({ owner, ...device }));
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    // Storage is unavailable (private mode): this browser registers again next time.
  }
}

async function call<T>(owner: string | null, body: object | null, signal?: AbortSignal, query = ''): Promise<T> {
  const response = await fetch(endpoint + query, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    ...(body ? { headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner ?? '' }, body: JSON.stringify(body) } : {}),
  });
  // A reply whose body could not be read (for example, cut off by a page change) is a failure,
  // never an empty success.
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : '操作を完了できませんでした。もう一度お試しください。');
  return data as T;
}
function Check({ value, change, disabled, children }: { value: boolean; change: (value: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return <label className={base.consent}><input type="checkbox" disabled={disabled} checked={value} onChange={event => change(event.target.checked)} />{children}</label>;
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
  const android = useAndroidSharing();
  const [board, setBoard] = useState<Board | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [giftAmount, setGiftAmount] = useState('100'), [redeem, setRedeem] = useState(''), [tankAmount, setTankAmount] = useState('50');
  const [issued, setIssued] = useState<{ code: string; amount: number; until: number } | null>(null);
  const [hostOk, setHostOk] = useState(false), [onPower, setOnPower] = useState(false), [onWifi, setOnWifi] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [nodeKey, setNodeKey] = useState<{ id: string; token: string } | null>(null);
  const [csv, setCsv] = useState(''), [jobOk, setJobOk] = useState(false);
  const [shown, setShown] = useState<{ requestId: string; text: string } | null>(null);
  const stopper = useRef<AbortController | null>(null);
  const focusedPoolTitle = useRef(false);
  const scrolledToAndroidControls = useRef(false);
  const hasAndroidControls = android.state !== null && board?.open === true;

  useEffect(() => {
    if (!hasAndroidControls || scrolledToAndroidControls.current || location.hash !== '#pool-join') return;
    scrolledToAndroidControls.current = true;
    document.getElementById('pool-join')?.scrollIntoView();
  }, [hasAndroidControls]);

  useEffect(() => {
    if (!board?.open) {
      focusedPoolTitle.current = false;
      return;
    }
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
      // While work is under way, look again every few seconds.
      if (data.open && (data.jobs.some(job => job.status === 'open') || session)) timer = window.setTimeout(() => setRefresh(value => value + 1), 5_000);
    }).catch(() => { /* Signed out or offline: the page above already explains how to sign in. */ });
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [refresh, session]);
  useEffect(() => () => stopper.current?.abort(), []);

  if (!board?.open) return null;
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
    let programs: Awaited<ReturnType<typeof loadBrowserPrograms>> = {};
    try {
      let device = savedDevice(owner);
      if (device && !board!.devices.some(entry => entry.id === device!.id && entry.active)) device = null;
      if (!device) {
        const id = crypto.randomUUID();
        const { deviceToken } = await call<{ deviceToken: string }>(owner, { action: 'enroll', deviceId: id, kind: 'browser', consentVersion: board!.hostConsentVersion, acceptThirdParty: true });
        device = { id, token: deviceToken };
        saveDevice(owner, device);
      }
      setSession({ deviceId: device.id, line: 'プログラムを確かめています…' });
      programs = await loadBrowserPrograms(controller.signal);
      const totals = await workLoop({
        api: makeBrowserPoolApi(endpoint, device.id, device.token), programs, signal: controller.signal, parallel: 2, compute: runBrowserLot,
        isEligible: async () => browserEligible(await browserConditions(), { power: onPower, network: onWifi }),
        log: (line: string) => setSession(current => current && { ...current, line }),
      });
      setNotice(`参加を終えました。ロット ${totals.lots} 件のうち ${totals.accepted} 件が合格しました。`);
    } catch (failure) {
      if (controller.signal.aborted) setNotice('参加をやめました。登録は残るので、次に参加する時も同じ記録で続けられます。');
      else setError(failure instanceof Error ? failure.message : '参加を続けられませんでした。');
    } finally {
      releaseBrowserPrograms(programs);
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
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const canTake = board.points.total < board.tank.needBelow && board.tank.stock >= board.tank.min && board.tank.withdrawnThisMonth < board.tank.monthlyCap;

  return <section className={styles.pool} aria-labelledby="pool-title">
    <h2 id="pool-title" tabIndex={-1}>みんなの計算</h2>
    <p>使っていない端末の計算を持ち寄って、Agentの仕事に使う仕組みです。使わなかった計算枠は、人に送れます。</p>
    <div className={styles.balance}>
      <p className={styles.total}><span>計算枠の残り</span><strong>{n(board.points.total)}</strong></p>
      <dl className={styles.facts}>
        <div><dt>今月ためた分</dt><dd>{n(board.earnedThisMonth)}</dd></div>
        <div><dt>人に送れる分</dt><dd>{n(board.points.giftable)}</dd></div>
        <div><dt>今月末で消える分</dt><dd>{n(board.points.expiringThisMonth)}</dd></div>
      </dl>
    </div>
    {!!board.points.lots.length && <details className={styles.detail}><summary>内訳と期限</summary>
      <ul className={base.list}>{board.points.lots.map((lot, i) => <li key={i}><strong>{sourceNames[lot.source] ?? lot.source}　{n(lot.amount)}</strong><span>{day.format(lot.expiresAt - 1)} まで{lot.giftable ? '' : '・自分で使う分'}</span></li>)}</ul>
    </details>}
    {!board.accepting && <output className={base.note}>いまは新しい依頼と端末の参加を止めています。開いている依頼は期限で終わり、残りの計算枠は自動で戻ります。おすそわけとタンクは使えます。</output>}
    <p className={base.note}>いま参加している端末 {n(board.pool.devices)} 台（{n(board.pool.people)} 人）・順番を待つロット {n(board.pool.waitingLots)}・この1時間に合格したロット {n(board.pool.verifiedLastHour)}</p>
    {!!(error || notice) && <div className={base.feedback}>{error ? <p role="alert">{error}</p> : <output>{notice}</output>}</div>}

    <section className={base.section} aria-labelledby="pool-gift">
      <h3 id="pool-gift">おすそわけ</h3>
      <p>余った計算枠を、コードで人に送れます。コードは3日以内（月末まで）に使ってもらってください。受け取った枠は翌月末まで使えます。</p>
      <label className={base.field}>送る量（{board.limits.giftMin}〜{n(board.limits.giftMaxPerGift)}）
        <input inputMode="numeric" value={giftAmount} onChange={event => setGiftAmount(event.target.value)} disabled={busy} /></label>
      <button type="button" className={common.secondary} disabled={busy || !(amount(giftAmount) >= board.limits.giftMin)} onClick={() => void act(
        { action: 'giftCreate', requestId: crypto.randomUUID(), amount: amount(giftAmount) },
        data => { if (typeof data.code === 'string') setIssued({ code: data.code, amount: data.amount as number, until: data.codeExpiresAt as number }); })}>おすそわけコードを作る</button>
      {issued && <div className={base.setup}>
        <p>{n(issued.amount)} のおすそわけコードです。送りたい相手に伝えてください。この画面を閉じると、もう表示できません。</p>
        <code className={styles.code}>{issued.code}</code>
        <p className={base.note}>{day.format(issued.until - 1)} までに使われなければ、自動で元の枠に戻ります。</p>
      </div>}
      <label className={base.field}>受け取ったコード
        <input value={redeem} onChange={event => setRedeem(event.target.value)} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
      <button type="button" className={common.secondary} disabled={busy || redeem.replace(/[\s-]/g, '').length !== 16} onClick={() => void act(
        { action: 'giftRedeem', code: redeem }, data => { setRedeem(''); return `${n(data.amount as number)} を受け取りました。`; })}>受け取る</button>
      {!!board.gifts.length && <ul className={base.list} aria-label="送ったおすそわけ">{board.gifts.map(gift => <li key={gift.id}>
        <strong>{n(gift.amount)}</strong><span>{gift.status === 'open' ? `${giftStates.open}・${day.format(gift.codeExpiresAt)}まで（過ぎたら戻ります）` : `${giftStates[gift.status]}・${day.format(gift.createdAt)}に作成`}</span>
        {gift.status === 'open' && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'giftCancel', giftId: gift.id }, () => 'おすそわけを取り消しました。元の枠に戻りました。')}>取り消す</button>}
      </li>)}</ul>}
    </section>

    <section className={base.section} aria-labelledby="pool-tank">
      <h3 id="pool-tank">みんなのタンク</h3>
      <p>余った計算枠を入れておく、みんなの置き場です。残りが {n(board.tank.needBelow)} より少ない人が、月 {n(board.tank.monthlyCap)} まで出せます。</p>
      <p><strong className={base.price}>{n(board.tank.stock)}</strong> がタンクにあります。今月あなたが出した量は {n(board.tank.withdrawnThisMonth)} です。</p>
      <label className={base.field}>量
        <input inputMode="numeric" value={tankAmount} onChange={event => setTankAmount(event.target.value)} disabled={busy} /></label>
      <div className={styles.row}>
        <button type="button" className={common.secondary} disabled={busy || !(amount(tankAmount) >= board.tank.min)} onClick={() => void act(
          { action: 'tankDeposit', requestId: crypto.randomUUID(), amount: amount(tankAmount) }, () => 'タンクに入れました。ありがとうございます。')}>タンクに入れる</button>
        <button type="button" className={common.secondary} disabled={busy || !canTake || !(amount(tankAmount) >= board.tank.min)} onClick={() => void act(
          { action: 'tankWithdraw', requestId: crypto.randomUUID(), amount: amount(tankAmount) }, () => 'タンクから出しました。翌月末まで使えます。')}>タンクから出す</button>
      </div>
    </section>

    <section className={base.section} aria-labelledby="pool-join-title" id="pool-join">
      <h3 id="pool-join-title">端末で参加する</h3>
      <p>この端末の計算を、他の人の仕事に貸します。合格した分だけ計算枠がたまります。渡されるのは、依頼した人が送信に同意した公開の入力だけです。あなたのファイルや画面は使いません。</p>
      {android.state && <div className={base.setup}>
        <p>共有をオンにして画面を消すと、条件がそろった時に3分後から仕事を受け取ります。</p>
        <output>{android.state.status}　合格 {n(android.state.passed)} 件・今月 {n(android.state.earned)} 枠</output>
        <div className={styles.row}>
          <button type="button" className={common.primary} disabled={!android.state.enabled && !board.accepting}
            onClick={() => android.bridge.current?.setEnabled(!android.state!.enabled)}>
            {android.state.enabled ? 'この端末の共有を止める' : 'この端末の共有を始める'}
          </button>
          <button type="button" className={common.secondary} onClick={() => android.bridge.current?.batterySettings()}>電池の最適化設定</button>
        </div>
      </div>}
      {!android.state && <>
      <Check value={hostOk} change={setHostOk} disabled={!!session}>他の人の仕事を、この端末の電力と通信で計算することに同意します。いつでも止められます。</Check>
      <Check value={onPower} change={setOnPower} disabled={!!session}>充電器・電源につないでいます。</Check>
      <Check value={onWifi} change={setOnWifi} disabled={!!session}>Wi-Fiなど、使い放題の回線です。</Check>
      {session
        ? <div className={base.setup} aria-live="polite"><p><strong>このブラウザーで参加中です。</strong>画面を閉じる・隠すと止まります。</p><p>{session.line}</p>
            <button type="button" className={common.secondary} onClick={() => stopper.current?.abort()}>参加をやめる</button></div>
        : <button type="button" className={common.primary} disabled={busy || !board.accepting || !hostOk || !onPower || !onWifi} onClick={() => void joinHere()}>このブラウザーで参加する</button>}
      </>}
      <details className={styles.detail}><summary>Mac・Linuxで、画面を閉じても参加する</summary>
        <p>Node.js 22以降が必要です。端末ごとに、下のボタンで端末IDとトークンを作ります。</p>
        <button type="button" className={common.secondary} disabled={busy || !board.accepting || !hostOk} onClick={() => { const id = crypto.randomUUID(); void act(
          { action: 'enroll', deviceId: id, kind: 'node', consentVersion: board.hostConsentVersion, acceptThirdParty: true },
          data => { setNodeKey({ id, token: data.deviceToken as string }); }); }}>端末IDとトークンを作る</button>
        {nodeKey && <div className={base.setup}>
          <p>ターミナルで次を実行し、聞かれたらトークンを貼り付けます。トークンはこの画面にだけ表示します。</p>
          <pre className={styles.command}><code>{`mkdir -p noah-pool && cd noah-pool
for f in pool-runner.mjs pool-loop.mjs pool-programs.mjs eve-agents.mjs; do curl -fsSLO ${origin}/noah-shared-compute/$f; done
node pool-runner.mjs --device ${nodeKey.id}`}</code></pre>
          <p>トークン　<code className={styles.code}>{nodeKey.token}</code></p>
          <p className={base.note}>電源・温度・回線を測れない機械では、参加プログラムが必要な申告（--on-ac など）を案内します。</p>
        </div>}
      </details>
      {!!board.devices.length && <ul className={base.list} aria-label="登録した端末">{board.devices.map(device => <li key={device.id}>
        <strong>{device.kind === 'browser' ? 'ブラウザー' : device.kind === 'node' ? 'Mac・Linux' : 'Android'}{device.id === savedDevice(owner)?.id ? '（このブラウザー）' : ''}　{device.active ? '登録中' : '停止済み'}</strong>
        <span>合格 {n(device.validTotal)} 件{device.invalidTotal ? `・不一致 ${n(device.invalidTotal)} 件` : ''}{device.trusted ? '・実績あり' : device.proven ? '' : '・テスト中'}{device.quarantinedUntil ? `・${day.format(device.quarantinedUntil)} まで休み` : ''}</span>
        {device.active && device.id !== session?.deviceId && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'revoke', deviceId: device.id }, () => {
          if (device.id === savedDevice(owner)?.id) saveDevice(owner, null);
          return '端末の提供を停止しました。';
        })}>提供を停止</button>}
      </li>)}</ul>}
    </section>

    <section className={base.section} aria-labelledby="pool-job">
      <h3 id="pool-job">仕事を頼む（CSVを整える・10）</h3>
      <p>公開してよいCSVを、参加端末が整えます（前後の空白を取り、重複した行をまとめます）。別々の人の端末2台の結果が一致したら合格です。</p>
      <label className={base.field}>公開してよいCSV（4,000文字まで）
        <textarea rows={4} maxLength={4000} value={csv} onChange={event => { setCsv(event.target.value); setJobOk(false); }} disabled={busy} spellCheck={false} placeholder={'name,qty\nitem , 1\nitem , 1'} /></label>
      <Check value={jobOk} change={setJobOk} disabled={busy || !csv.trim()}>このCSVを、Noahと他の利用者の参加端末に送ることに同意します。端末の持ち主は内容を読めます。</Check>
      <button type="button" className={common.secondary} disabled={busy || !board.accepting || !jobOk || board.points.total < 10} onClick={() => void act(
        { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [{ agents: [CSV_AGENT], source: csv }], consentVersion: board.jobConsentVersion, acceptThirdParty: true },
        () => { setCsv(''); setJobOk(false); return '依頼を受け付けました。参加端末を待っています。'; })}>参加端末に依頼</button>
      {board.points.total < 10 && <p className={base.note}>計算枠が足りません。端末で参加してためるか、おすそわけ・タンクを使えます。</p>}
      {waiting && <output className={base.note}>計算中の依頼があります。数秒ごとに確認しています。</output>}
      {!!board.jobs.length && <ul className={base.list} aria-label="自分の依頼">{board.jobs.map(job => <li key={job.id}>
        <strong>{job.title}</strong><span>{jobStates[job.status] ?? job.status}・{job.verifiedLots}/{job.lots} ロット・使った枠 {n(job.cost - job.refunded)}{job.refunded ? `（戻り ${n(job.refunded)}）` : ''}</span>
        {job.status === 'open' && <button type="button" className={common.secondary} disabled={busy} onClick={() => void act({ action: 'cancel', jobId: job.id }, () => '依頼を取り消しました。未完了の分の枠は戻りました。')}>取り消す</button>}
        {job.status === 'done' && <button type="button" className={common.secondary} onClick={() => void showResult(job.requestId)}>成果を見る</button>}
        {shown?.requestId === job.requestId && <pre className={base.chainResult}>{shown.text}</pre>}
      </li>)}</ul>}
    </section>

    {!!board.history.length && <details className={styles.detail}><summary>計算枠の記録</summary>
      <ul className={base.list}>{board.history.map((op, i) => <li key={i}><strong>{opNames[op.kind] ?? op.kind}　{n(op.amount)}</strong><span>{day.format(op.at)}</span></li>)}</ul>
    </details>}
  </section>;
}
