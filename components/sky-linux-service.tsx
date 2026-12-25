'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { operationRequest, OperationRequestError } from '@/lib/operations-client';
import { SkyNotice } from './sky-feedback';
import WorkspaceShell from './workspace-shell';
import NoahContractResults from './noah-contract-results';
import { useNoahLocale } from '@/components/noah-locale';
import type {
  linuxMonthUsage,
  LinuxWorkspace,
  LinuxListing,
  LinuxTerms,
} from '@/lib/sky-linux-service';
import styles from './sky-linux-service.module.css';
type View = {
  eligibleOrders: { orderId: string; deviceRef: string; expiresAt: number }[];
  enabled: boolean;
  terms: LinuxTerms | null;
  termsDigest: string | null;
  catalog: LinuxListing[];
  workspace: { revision: number; payload: LinuxWorkspace } | null;
  access: { canRead: boolean; canExport: boolean; canExecute: boolean; reason: string | null } | null;
  currentMonthMaximumMinor: number | null;
  currentMonthUsage?: ReturnType<typeof linuxMonthUsage> | null;
  creatorEarnings: {
    period: string;
    state: string;
    grossMinor: number;
    commissionMinor: number;
    payableMinor: number;
    transferRef: string | null;
    recoveryRequired: boolean;
  }[];
};
type OwnerContext = { ownerId: string; workspaceId: string; orderId: string; deviceRef: string };
type Confirmation = {
  action: string; requestId?: string; owner?: OwnerContext; orderId?: string; deviceRef?: string;
  saved: boolean; revision: number | null;
};
type ReadState = 'loading' | 'ready' | 'pending' | 'unavailable' | 'signin' | 'changed';
const dollars = (minor: number) =>
  new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'USD' }).format(
    minor / 100,
  );
/** 会社の側で集金を保留している請求書か（lib/sky-linux-service.ts の linuxInvoiceHeld と同じ決まり）。払う口を出さない。 */
const invoiceHeld = (i: LinuxWorkspace['invoices'][number]) =>
  i.collectionHold !== undefined || i.allocations.some((a) => (a.zeroTakeMinor ?? 0) !== 0);
export default function SkyLinuxService({ resultsOnly = false, embedded = false }: { resultsOnly?: boolean; embedded?: boolean } = {}) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<View | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [orderId, setOrder] = useState(''),
    [deviceRef, setDevice] = useState(''),
    [agreed, setAgreed] = useState(false);
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState(''),
    [input, setInput] = useState(''),
    [max, setMax] = useState('1.00');
  const [listingJson, setListingJson] = useState(''),
    [rights, setRights] = useState(false);
  const [runAgreed, setRunAgreed] = useState(false);
  const [readState, setReadState] = useState<ReadState>('loading');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const live = useRef(true), generation = useRef(0), readVersion = useRef(0), mutationLock = useRef(false);
  const currentView = useRef<View | null>(null), currentState = useRef<ReadState>('loading');
  const owner = useRef<OwnerContext | null>(null), pending = useRef<Confirmation | null>(null);
  const visible = () => typeof document !== 'undefined' && document.visibilityState === 'visible';
  const active = (version: number) => live.current && visible() && version === generation.current;
  function status(value: ReadState) { currentState.current = value; setReadState(value); }
  function show(value: View | null) { currentView.current = value; setView(value); }
  function confirm(value: Confirmation | null) { pending.current = value; setConfirmation(value); }
  function clearPrivate() {
    show(null); setOrder(''); setDevice(''); setAgreed(false); setSelected('');
    setInput(''); setRunAgreed(false); setListingJson(''); setRights(false);
  }
  function restrict(reason: 'signin' | 'changed' | 'unavailable') {
    generation.current++; readVersion.current++; mutationLock.current = false;
    if (reason === 'unavailable') show(null);
    else clearPrivate();
    setBusy(false); setError(''); status(reason);
  }
  const canMutate = () => live.current && visible() && currentState.current === 'ready' &&
    !!view && view === currentView.current && !mutationLock.current && !pending.current;
  function matches(context: OwnerContext, workspace: LinuxWorkspace) {
    return context.ownerId === workspace.ownerId && context.workspaceId === workspace.id &&
      context.orderId === workspace.orderId && context.deviceRef === workspace.deviceRef;
  }
  async function refresh(message = '') {
    if (!live.current || !visible() || mutationLock.current) return;
    const version = generation.current, read = ++readVersion.current;
    show(null); status(pending.current ? 'pending' : 'loading');
    try {
      const data = await operationRequest<View>('/api/sky/linux');
      if (!active(version) || read !== readVersion.current) return;
      if (!data || !Array.isArray(data.catalog) || !Array.isArray(data.eligibleOrders) ||
        !Array.isArray(data.creatorEarnings) || (data.workspace !== null &&
          (!data.workspace || !Number.isSafeInteger(data.workspace.revision) || data.workspace.revision < 0 ||
            !data.workspace.payload || data.access?.canRead !== true))) throw Error('invalid current view');
      const workspace = data.workspace?.payload;
      if (workspace && ![workspace.id, workspace.ownerId, workspace.orderId, workspace.deviceRef]
        .every(value => typeof value === 'string' && value.length > 0)) throw Error('invalid owner context');
      if (workspace && owner.current && !matches(owner.current, workspace)) { restrict('changed'); return; }
      const expected = pending.current;
      if (expected) {
        if (workspace && ((expected.owner && !matches(expected.owner, workspace)) ||
          (!expected.owner && (expected.orderId !== workspace.orderId || expected.deviceRef !== workspace.deviceRef)))) {
          restrict('changed'); return;
        }
        if (!workspace || !expected.saved || expected.revision === null ||
          data.workspace!.revision < expected.revision ||
          (expected.action === 'run' && !workspace.jobs?.some(job => job.id === expected.requestId))) {
          status('pending'); setError(''); return;
        }
        confirm(null);
      } else if (!workspace && owner.current) {
        // A missing private body is not proof the previous contract disappeared.
        status('unavailable'); setError('保存データの現在の表示を確認できません。状態を更新してください。'); return;
      }
      if (workspace) owner.current = { ownerId: workspace.ownerId, workspaceId: workspace.id,
        orderId: workspace.orderId, deviceRef: workspace.deviceRef };
      show(data); status('ready'); setError(message);
    } catch (error) {
      if (!active(version) || read !== readVersion.current) return;
      if (error instanceof OperationRequestError && [401, 403].includes(error.status)) { restrict('signin'); return; }
      show(null); status('unavailable'); setError('現在の表示を確認できません。自動再送せず、状態を更新してください。');
    }
  }
  useEffect(() => {
    live.current = true;
    const liveRef = live, generationRef = generation, readRef = readVersion;
    void refresh();
    // Existing connection-check event and browser lifecycle invalidate old replies.
    // HttpOnly account changes are observable here only at these boundaries or a new server view.
    const hide = () => restrict('unavailable');
    const recheck = () => { restrict('unavailable'); void refresh(); };
    const visibilityChanged = () => {
      if (visible()) recheck();
      else {
        restrict('unavailable');
        clearPrivate();
      }
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('blur', hide);
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    window.addEventListener('sky-execution-access-check', recheck);
    return () => {
      liveRef.current = false; generationRef.current++; readRef.current++;
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', recheck);
      window.removeEventListener('pageshow', recheck);
      window.removeEventListener('sky-execution-access-check', recheck);
    };
  }, []);
  async function act(value: Record<string, unknown>) {
    if (!canMutate()) return;
    const before = currentView.current!, version = generation.current;
    if (value.action === 'accept' && !before.eligibleOrders.some(choice =>
      choice.orderId === value.orderId && choice.deviceRef === value.deviceRef)) return;
    const expected: Confirmation = { action: typeof value.action === 'string' ? value.action : '', saved: false, revision: null,
      ...(owner.current ? { owner: owner.current } : { orderId: typeof value.orderId === 'string' ? value.orderId : '', deviceRef: typeof value.deviceRef === 'string' ? value.deviceRef : '' }),
      ...(typeof value.requestId === 'string' ? { requestId: value.requestId } : {}) };
    mutationLock.current = true; readVersion.current++;
    confirm(expected); show(null); status('pending'); setBusy(true); setError('');
    let readBack = false, validationMessage = '';
    try {
      const data = await operationRequest<{ accepted?: boolean; revision?: number; listing?: unknown }>(
        '/api/sky/linux', 'POST', { ...value, revision: before.workspace?.revision });
      if (!active(version)) return;
      if (value.action === 'register' && data.listing) confirm(null);
      else if (data.accepted === true && Number.isSafeInteger(data.revision) &&
        (data.revision as number) >= (before.workspace?.revision ?? 0))
        confirm({ ...expected, saved: true, revision: data.revision! });
      readBack = true;
    } catch (error) {
      if (!active(version)) return;
      if (error instanceof OperationRequestError && error.status >= 400 && error.status < 500) {
        confirm(null);
        if ([401, 403].includes(error.status)) restrict('signin');
        else if (error.code === 'OWNER_CHANGED') restrict('changed');
        else { validationMessage = error.message; readBack = true; }
      } else {
        status('unavailable'); setError('操作の保存結果が不明です。再送せず、元のアカウントで状態を確認してください。');
      }
    } finally {
      if (active(version)) { mutationLock.current = false; setBusy(false); }
    }
    if (readBack && active(version)) await refresh(validationMessage);
  }
  function download(name: string, value: unknown) {
    if (!canMutate()) return;
    const url = URL.createObjectURL(
      new Blob(
        [typeof value === 'string' ? value : JSON.stringify(value, null, 2)],
        { type: 'text/plain;charset=utf-8' },
      ),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function payment(invoiceId: string, action: 'collect' | 'reconcile') {
    if (!canMutate()) return;
    const version = generation.current;
    mutationLock.current = true; readVersion.current++; setBusy(true); setError('');
    try {
      const data = await operationRequest<{ url?: string }>('/api/sky/linux/payments', 'POST', { invoiceId, action });
      if (!active(version)) return;
      if (data.url) {
        const url = new URL(data.url);
        if (url.protocol !== 'https:' || url.hostname !== 'invoice.stripe.com') throw Error('請求書URLを確認できません。');
        window.location.assign(url.href);
      } else {
        mutationLock.current = false;
        await refresh();
      }
    } catch (error) {
      if (!active(version)) return;
      if (error instanceof OperationRequestError && [401, 403].includes(error.status)) restrict('signin');
      else { show(null); status('unavailable'); setError('支払いの状態を確認できません。再送せず状態を更新してください。'); }
    } finally { if (active(version)) { mutationLock.current = false; setBusy(false); } }
  }
  const workspace = view?.workspace?.payload,
    terms = workspace?.terms ?? view?.terms;
  if (resultsOnly) {
    const readable = readState === 'ready' && visible() && view?.access?.canRead === true;
    return <NoahContractResults
      embedded={embedded}
      state={readState}
      workspace={readable ? workspace : undefined}
      supported={view?.access?.reason !== 'dispatch_schema_unsupported'}
      refresh={() => void refresh()}
    />;
  }
  const catalog =
    view?.catalog.filter((l) =>
      `${l.agent.name} ${l.agent.instructions} ${l.model.name}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    ) ?? [];
  return (
    <WorkspaceShell title={t('Skyの専用Linux')} tone="sky">
      <div className={styles.page}>
        <Link href="/sky/marketplace">{t('← Sky Market')}</Link>
        <header>
          <p>{t('LLM・Agentを選んで、自分の仕事に追加')}</p>
          <h1>{t('Sky Linux 16')}</h1>
          <p className={styles.price}>
            {t('月額 $16')} <span>{t('SI・Linuxの利用枠付き')}</span>
          </p>
          <p>
            {t('含まれる利用枠を超えた分だけ、事前単価と承認した上限で計算します。枠の量と超過単価は準備中です。支払いが止まると新しい実行を制限し、設定と成果を保持します。')}
          </p>
        </header>
        {confirmation && <output>
          {confirmation.saved ? t('操作を保存しました（保存版 {revision}）。現在の表示を再確認しています。', { revision: confirmation.revision ?? '' })
            : t('操作の保存結果を確認中です。自動再送しません。')}
          <p>{t('この表示だけでは、閲覧権限・契約の利用開始・入金・仕事の完了は確認できません。')}</p>
        </output>}
        {readState === 'signin' && <p role="alert">{t('現在の閲覧権限を確認できません。サインインを確認してから状態を更新してください。')}</p>}
        {readState === 'changed' && <p role="alert">{t('アカウントまたは契約の表示先が変わりました。元のアカウントで本人を再確認してください。')}</p>}
        {error && <SkyNotice message={error} className={styles.notice} />}
        {readState !== 'ready' && <p>{t('保存データと現在の費用は再確認待ちです。新しい契約・依頼・請求操作は開始しません。')}</p>}
        <button
          disabled={busy}
          onClick={() => void refresh()}
        >
          {t('状態を更新')}
        </button>
        <section id="monthly-statement" aria-labelledby="monthly-statement-heading">
          <h2 id="monthly-statement-heading">{t('専用クラウドの使用額・請求明細')}</h2>
          <p>{t('契約したRockstar IDで明細を確認できます。基本料は利用期間に応じて計算し、確定した使用料と合わせて月別の請求書に記録します。')}</p>
          {readState === 'ready' && visible() && (workspace ? <>
            {workspace.mode === 'sandbox' && <p>{t('テスト契約の明細です。実際の引き落としはありません。')}</p>}
            {workspace.serviceStartAt === null ? <p>{t('専用クラウドの利用開始待ちです。')}</p> :
              view?.currentMonthUsage ? <>
                <h3>{t('{period} の利用状況（UTC集計・米ドル）', { period: view.currentMonthUsage.period })}</h3>
                <dl>
                  <div><dt>{t('契約の基本月額')}</dt><dd>{dollars(view.currentMonthUsage.baseMinor)}</dd></div>
                  <div><dt>{t('確定した計算使用料')}</dt><dd>{dollars(view.currentMonthUsage.computeMinor)}</dd></div>
                  <div><dt>{t('確定したAgent利用料')}</dt><dd>{dollars(view.currentMonthUsage.authorMinor)}</dd></div>
                  <div><dt>{t('予約中の金額（請求未確定）')}</dt><dd>{dollars(view.currentMonthUsage.reservedMinor)}</dd></div>
                  <div><dt>{t('承認した月間上限')}</dt><dd>{dollars(workspace.terms.monthlyCapMinor)}</dd></div>
                </dl>
              </> : <p>{t('今月の使用額は未確認です。')}</p>}
            {workspace.invoices.length ? <a href="#issued-statements">{t('発行済みの月別明細を見る')}</a> : <p>{t('発行済みの月別明細はありません。')}</p>}
          </> : <p>{t('このアカウントで表示できる専用クラウドの契約明細はありません。')}</p>)}
          <p><Link href="/noah/usage">{t('Agentごとの利用記録')}</Link> · <Link href="/noah/purchases">{t('eSIMの購入履歴・領収書')}</Link></p>
        </section>
        {readState === 'ready' && visible() && <>
        {!view?.enabled && (
          <p className={styles.notice}>
            {t('この環境は契約・実行先・決済の受入準備中です。まだ契約や請求を開始しません。')}
          </p>
        )}
        {terms && (
          <section>
            <h2>{t('料金と契約')}</h2>
            <p>
              {t('基本料金 {base} / 月。CPUの実使用 {seconds} 秒ごとに {unit}。月内の対象使用量を合算して端数を切り上げます。', { base: dollars(terms.baseMinor), seconds: terms.cpuUnitMs / 1000, unit: dollars(terms.cpuUnitMinor) })}
            </p>
            <p>
              {t('月額に含まれるCPU利用枠 {included} 秒。Agent利用料は各商品の表示額です。月間上限 {maximum}。支払期限は翌月開始から {grace} 日。保持期間は契約上 {retention} 日です。', { included: terms.includedCpuMs / 1000, maximum: dollars(terms.monthlyCapMinor), grace: terms.graceDays, retention: terms.retentionDays })}
            </p>
            <a href={terms.termsUrl} target="_blank" rel="noreferrer">
              {t('契約条件を読む')}
            </a>
            {workspace ? (
              <>
                <p>
                  契約ID {workspace.id} / 料金版 {terms.version}
                </p>
                <p>
                  {view?.access?.canExecute
                    ? t('専用LinuxはAdd済みです。')
                    : t('専用LinuxのAddを停止中です。設定と成果を回収できます。')}
                </p>
                <button
                  onClick={() =>
                    download('Skyの電子契約.json', {
                      schema: 'sky.private-agreement-export/1',
                      agreement: {
                        schema: 'sky.linux-agreement/1',
                        id: workspace.id,
                        ownerId: workspace.ownerId,
                        deviceRef: workspace.deviceRef,
                        orderId: workspace.orderId,
                        mode: workspace.mode,
                        terms: workspace.terms,
                        acceptedAt: workspace.acceptedAt,
                      },
                      contractDigest: workspace.contractDigest,
                      proofSalt: workspace.proofSalt,
                      proofCommitment: workspace.proofCommitment,
                      chainStatus: 'not_published',
                    })
                  }
                >
                  {t('電子契約と証明を保存')}
                </button>
                <button onClick={() => download('Skyのデータ.json', workspace)}>
                  {t('設定・仕事・成果を持ち出す')}
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!canMutate()) return;
                  void act({
                    action: 'accept',
                    orderId,
                    deviceRef,
                    termsDigest: view?.termsDigest,
                    accepted: agreed,
                  });
                }}
              >
                <label>
                  {t('確認済みのサービス利用権')}
                  <select
                    required
                    value={orderId}
                    onChange={(e) => {
                      const choice = view?.eligibleOrders.find(
                        (c) => c.orderId === e.target.value,
                      );
                      setOrder(choice?.orderId ?? '');
                      setDevice(choice?.deviceRef ?? '');
                      setAgreed(false);
                    }}
                  >
                    <option value="">{t('選択してください')}</option>
                    {view?.eligibleOrders.map((choice, index) => (
                      <option key={choice.orderId} value={choice.orderId}>
                        {t('購入済みサービス {index} / 導入確認済み', { index: index + 1 })}
                      </option>
                    ))}
                  </select>
                </label>
                {!view?.eligibleOrders.length && (
                  <p>
                    <Link href="/sky/purchases">
                      {t('購入履歴からeSIMの導入を確認してください。')}
                    </Link>
                  </p>
                )}
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                  />
                  {t('月額・従量単価・上限・停止と保持条件に同意します')}
                </label>
                <button disabled={busy || !agreed || !view?.enabled}>
                  {t('eSIMの利用権を確認して契約する')}
                </button>
              </form>
            )}
          </section>
        )}
        <section>
          <h2>{t('モデル・Agentを探す')}</h2>
          <input
            aria-label={t('モデルとAgentを検索')}
            placeholder={t('用途・AI名で検索')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className={styles.cards}>
            {catalog.map((l) => (
              <article key={l.id}>
                <h3>{l.agent.name}</h3>
                <p>{l.agent.instructions}</p>
                <p>
                  {l.model.name} / {l.model.license} / 約
                  {Math.ceil(l.model.bytes / 1024 ** 2)} MB
                </p>
                <p>
                  {t('Agent利用料 {fee} / 成功した実行 ＋ Linuxの使用料', { fee: dollars(l.authorFeeMinor) })}
                </p>
                <a href={l.model.source} target="_blank" rel="noreferrer">
                  {t('モデルの配布元')}
                </a>
                <button
                  disabled={busy || !view?.access?.canExecute}
                  onClick={() => void act({ action: 'add', listingId: l.id })}
                >
                  {workspace?.attachments.includes(l.id)
                    ? t('Add済み')
                    : t('自分のLinuxへAdd')}
                </button>
              </article>
            ))}
          </div>
          {!catalog.length && (
            <p>
              {t('現在利用できる登録はありません。審査済みのPackageと実行先を確認してから掲載します。')}
            </p>
          )}
        </section>
        {workspace && (
          <section>
            <h2>{t('依頼する')}</h2>
            <p>
              {t('今月の基本料金・確定使用分・実行中の予約上限：{amount}', { amount: view?.currentMonthMaximumMinor == null ? t('現在の費用は未確認') : dollars(view.currentMonthMaximumMinor) })}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!canMutate()) return;
                if (!/^\d{1,6}(\.\d{1,2})?$/.test(max)) {
                  setError('今回の上限額をセント単位で入力してください。');
                  return;
                }
                const [whole, fraction = ''] = max.split('.');
                const cents =
                  Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
                void act({
                  action: 'run',
                  listingId: selected,
                  requestId: crypto.randomUUID(),
                  input,
                  maximumMinor: cents,
                  cpuLimitMs: 170000,
                  accepted: runAgreed,
                });
                setRunAgreed(false);
              }}
            >
              <label>
                {t('担当')}
                <select
                  required
                  value={selected}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    setRunAgreed(false);
                  }}
                >
                  <option value="">{t('選択してください')}</option>
                  {view?.catalog
                    .filter((l) => workspace.attachments.includes(l.id))
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.agent.name} / {l.model.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {t('依頼')}
                <textarea
                  required
                  maxLength={4000}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setRunAgreed(false);
                  }}
                />
              </label>
              <label>
                {t('今回の追加料金の上限（米ドル）')}
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={max}
                  onChange={(e) => {
                    setMax(e.target.value);
                    setRunAgreed(false);
                  }}
                />
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={runAgreed}
                  onChange={(e) => setRunAgreed(e.target.checked)}
                />
                {t('料金・保存・実行内容を確認しました')}
              </label>
              <button
                disabled={busy || !view?.access?.canExecute || !runAgreed}
              >
                {t('この担当に依頼する')}
              </button>
            </form>
          </section>
        )}
        {workspace && (
          <section>
            <h2>{t('仕事と成果')}</h2>
            {workspace.jobs.map((j) => (
              <article key={j.id}>
                <h3>{j.listing.agent.name}</h3>
                <p>
                  {j.state === 'review'
                    ? t('下書きの確認待ち')
                    : j.state === 'queued'
                      ? t('実行待ち')
                      : j.state === 'running'
                        ? t('実行中')
                        : j.state === 'cancel_requested'
                          ? t('停止の確認中')
                          : j.state === 'cancelled'
                            ? t('停止済み')
                            : j.state === 'completed'
                              ? t('確認済み')
                              : t('結果を照合中')}
                </p>
                <p>
                  {t('実行予約上限 {reserved} / 確定使用分 {confirmed}', { reserved: dollars(j.reservedMinor), confirmed: j.receiptId ? dollars(j.computeMinor + j.authorMinor) : t('確定額の記録なし') })}
                </p>
                {j.run.text && (
                  <>
                    <pre>{j.run.text}</pre>
                    <button
                      onClick={() => download('Skyの成果.txt', j.run.text!)}
                    >
                      {t('文章で保存')}
                    </button>
                  </>
                )}
                {j.state === 'review' && (
                  <button
                    disabled={busy}
                    onClick={() => void act({ action: 'confirm', jobId: j.id })}
                  >
                    {t('内容を確認した')}
                  </button>
                )}
                {['queued', 'running', 'cancel_requested'].includes(
                  j.state,
                ) && (
                  <button
                    disabled={busy}
                    onClick={() => void act({ action: 'cancel', jobId: j.id })}
                  >
                    {t('仕事を停止する')}
                  </button>
                )}
              </article>
            ))}
          </section>
        )}
        {workspace && (
          <section>
            <h2 id="issued-statements">{t('月ごとの請求と作者への配分')}</h2>
            {workspace.invoices.map((i) => (
              <article key={i.id}>
                <h3>
                  {i.period}：{dollars(i.amountMinor)}
                </h3>
                <p>
                  {t('基本 {base} / Linux {linux} / Agent {agent} / {state}', { base: dollars(i.baseMinor), linux: dollars(i.computeMinor), agent: dollars(i.authorMinor), state:
                  i.state === 'paid'
                    ? t('入金確認済み')
                    : i.state === 'reversed'
                      ? t('返金・異議の照合中')
                      : invoiceHeld(i) ? t('集金を保留中') : t('未入金') })}
                </p>
                <p>
                  {t('作者への精算対象 {amount}。実際の送金は入金と提供元の記録を照合して確定します。', { amount: dollars(i.allocations.reduce((s, a) => s + a.payableMinor, 0)) })}
                </p>
                {i.state === 'open' && invoiceHeld(i) && <p>{t('この請求は、会社の側で保留しています。今は、支払いは要りません。')}</p>}
                {i.state === 'open' && !invoiceHeld(i) && (
                  <button
                    disabled={busy}
                    onClick={() => void payment(i.id, 'collect')}
                  >
                    {t('{amount}の支払い手続きに進む', { amount: dollars(i.amountMinor) })}
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => void payment(i.id, 'reconcile')}
                >
                  {t('入金状態を確認')}
                </button>
              </article>
            ))}
          </section>
        )}
        {!!view?.creatorEarnings.length && (
          <section>
            <h2>{t('自分のAgentの収益')}</h2>
            {view.creatorEarnings.map((e, index) => (
              <article key={index}>
                <p>
                  {t('{period} / 利用料 {gross} / Sky手数料 {commission} / 作者分 {payable}', { period: e.period, gross: dollars(e.grossMinor), commission: dollars(e.commissionMinor), payable: dollars(e.payableMinor) })}
                </p>
                <p>
                  {e.recoveryRequired
                    ? t('返金に伴う送金の取消確認中')
                    : e.transferRef
                      ? t('送金確認済み')
                      : e.state === 'paid'
                        ? t('入金済み・精算待ち')
                        : t('利用料の入金待ち')}
                </p>
              </article>
            ))}
          </section>
        )}
        <details>
          <summary>{t('作者としてLLM・Agentを登録する')}</summary>
          <p>
            <Link href="/studio">Studio</Link>
            {t('の審査済みPackageに、対応モデル・担当設定・Agent利用料を結びます。既存版は上書きしません。')}
          </p>
          <label>
            {t('登録定義JSON')}
            <textarea
              aria-label={t('登録定義JSON')}
              value={listingJson}
              onChange={(e) => setListingJson(e.target.value)}
              placeholder={t('Package ID、版のhash、対応AIと担当の設定')}
            />
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={rights}
              onChange={(e) => setRights(e.target.checked)}
            />
            {t('配布と商用利用の権利・利用料を確認しました')}
          </label>
          <button
            disabled={busy || !rights}
            onClick={() => {
              try {
                void act({
                  action: 'register',
                  listing: JSON.parse(listingJson),
                  rightsAccepted: rights,
                });
              } catch {
                setError('登録定義のJSON形式を確認してください。');
              }
            }}
          >
            {t('登録する')}
          </button>
        </details>
        </>}
      </div>
    </WorkspaceShell>
  );
}
