'use client';
/**
 * 運営の画面「アキラ決済の帳簿」（審査者だけ。task 215。設計: docs/noah/akira-payment-design.md の 10 章・12 章）。日本語だけ。
 * 上から: 監査 → 月の締め → 集金 → 返金 → 払い出し・突き合わせ（task 214） → 名義の売り買い（task 217 の手順 13） → 売り場の見張り（task 222） → 帳簿 → 直し。
 * 危ない操作（締め・取り消し・返金・直し）は「下書きを見る → 実行」の 2 段。ブラウザの確認の小窓は使わない。送った後は、入力を消す。
 * 審査者でない人には、入口が 404 を返すので「見つかりません。」だけを出す。
 */
import { useCallback, useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-akira-operator.module.css';

type Audit = Record<string, number | null>;
type StatementRow = { id: string; ownerId: string; cause: string; month: string | null; totalMinor: number; offsetMinor: number; collectMinor: number; state: string; dueAt: number | null };
type Move = { cursor: string; kind: string; from_account: string; to_account: string; amount_minor: number; entry_kind: string; reference: string; state: string };
type PayoutRow = { id: string; ownerRef: string; rail: string; state: string; attempt: number; amountMinor: number; costShareMinor: number; netMinor: number; actualFeeMinor: number | null };
type PreviewRow = { ownerRef: string; action: string; amountMinor: number; costShareMinor: number; netMinor: number; rail: string | null; reason: string | null };
type TradeRow = { id: string; agentRef: string; priceMinor: number; feeMinor: number; feePayer: string; state: string; frozenFrom: string | null };
type MarketWatch = {
  drops: { tradeId: string; agentRef: string; sheetMonthlyMinor: number; afterMonthlyMinor: number; afterMonths: number }[];
  shifts: { agentRef: string; before: number; atListing: number }[];
  overlaps: { tradeId: string; soldRef: string; laterRef: string; overlap: number }[];
};
type Draft = { title: string; body: Record<string, unknown>; lines: string[] };

const AUDIT_NAMES: Record<string, string> = {
  J1: '全部の口の残高の合計', J2: '入金で、払う人から出た額が明細の合計と違う数', J3: '行の分け方の合計が、行の額と違う数',
  J4: '成功した集金の無い入金の明細', J5: '集金の額が明細と違う数', J6: '同じ番号の行・取引', J7: 'test と live が混ざった取引',
  J8: '終わった明細・払い出し・売り買いの預かりの残り', J9: '残高が負の人への払い出し', J10: '同じ月に 2 回の払い出し',
  J11: '書きかけのまま 10 分を過ぎた取引', J12: '決済会社の記録と合わない数', J13: '円を足す・人へ送る・計算枠と換える入口',
  J14: '参加アプリの値段・買う・払うの押す所', J15: '設定が無い時に変わった数', J16: '試験の買い切りの注文と帳簿のずれ',
  J17: '定期便の取り込みのずれ', J18: '払い出しの分担を戻していない数',
};
const yen = (value: number) => new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);
const thisMonth = () => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Tokyo' }).format(new Date()).slice(0, 7);

export default function NoahAkiraOperator() {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [month, setMonth] = useState(thisMonth());
  const [statements, setStatements] = useState<StatementRow[]>([]);
  const [refundLine, setRefundLine] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [account, setAccount] = useState('company');
  const [moves, setMoves] = useState<{ items: Move[]; next: string | null; balanceMinor: number } | null>(null);
  const [adjust, setAdjust] = useState({ from: 'company', to: '', amount: '', reference: '', note: '' });
  const [payouts, setPayouts] = useState<PayoutRow[] | null>(null);
  const [preview, setPreview] = useState<{ people: PreviewRow[]; payCount: number; carryCount: number; totalMinor: number } | null>(null);
  const [bankRecord, setBankRecord] = useState({ ref: '', fee: '' });
  const [failReason, setFailReason] = useState('');
  const [manualOwner, setManualOwner] = useState('');
  const [connectFee, setConnectFee] = useState({ month: thisMonth(), actual: '', note: '' });
  const [reconciled, setReconciled] = useState<{ checked: number; mismatched: { kind: string; ref: string; field: string }[] } | null>(null);
  const [share, setShare] = useState({ owner: '', entry: '', note: '' });
  const [trades, setTrades] = useState<{ items: TradeRow[]; next: string | null } | null>(null);
  const [watch, setWatch] = useState<MarketWatch | null>(null);
  const [tradeReason, setTradeReason] = useState('');
  const [refundFee, setRefundFee] = useState(true);
  const [record, setRecord] = useState({ agentRef: '', ownerId: '', cause: 'operator', note: '' });

  const [publicMark, setPublicMark] = useState({ agentRef: '', reason: '' });

  const readAudit = useCallback(async () => {
    const response = await fetch('/api/noah/akira?audit=1', { cache: 'no-store' });
    if (response.status === 404) { setMissing(true); return; }
    const body = (await response.json()) as { audit?: Audit; ownerScope?: string };
    setAudit(body.audit ?? null);
    if (body.ownerScope) setScope(body.ownerScope);
  }, []);

  const readStatements = useCallback(async (value: string) => {
    if (!/^\d{4}-\d{2}$/u.test(value)) return;
    const response = await fetch(`/api/noah/akira?statements=${encodeURIComponent(value)}`, { cache: 'no-store' });
    if (response.ok) setStatements(((await response.json()) as { statements?: StatementRow[] }).statements ?? []);
  }, []);

  useEffect(() => {
    let live = true;
    fetch('/api/noah/akira?audit=1', { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        if (response.status === 404) { setMissing(true); return; }
        const body = (await response.json()) as { audit?: Audit; ownerScope?: string };
        if (!live) return;
        setAudit(body.audit ?? null);
        if (body.ownerScope) setScope(body.ownerScope);
      })
      .catch(() => { if (live) setNotice('読み込めませんでした。'); });
    if (/^\d{4}-\d{2}$/u.test(month)) {
      fetch(`/api/noah/akira?statements=${encodeURIComponent(month)}`, { cache: 'no-store' })
        .then(async (response) => { if (response.ok && live) setStatements(((await response.json()) as { statements?: StatementRow[] }).statements ?? []); })
        .catch(() => undefined);
    }
    return () => { live = false; };
  }, [month]);

  async function run(body: Record<string, unknown>) {
    if (!scope) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body),
      });
      const reply = (await response.json()) as Record<string, unknown>;
      const reason = typeof reply.error === 'string' ? reply.error : typeof reply.reason === 'string' ? reply.reason : '失敗しました。';
      setNotice(response.ok ? `済みました: ${JSON.stringify(reply).slice(0, 300)}` : reason);
      if (response.ok) {
        setDraft(null);
        setRefundLine(''); setRefundReason(''); setVoidReason('');
        setAdjust({ from: 'company', to: '', amount: '', reference: '', note: '' });
        setPublicMark({ agentRef: '', reason: '' });
        setTradeReason(''); setRefundFee(true); setRecord({ agentRef: '', ownerId: '', cause: 'operator', note: '' });
        if (trades) await readTrades();
        setBankRecord({ ref: '', fee: '' }); setFailReason(''); setManualOwner(''); setShare({ owner: '', entry: '', note: '' });
        if (payouts) await readPayouts();
        await readAudit();
        await readStatements(month);
      }
    } finally {
      setBusy(false);
    }
  }

  /** 銀行振込の表（CSV）を受け取る。寄港日の外・準備中で断られた時は、理由を画面に出す（JSON の頁へ移らない）。 */
  async function downloadBankTable() {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/u.test(month)) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/noah/akira?export=${encodeURIComponent(month)}`, { cache: 'no-store' });
      if (!response.ok) {
        const refused = (await response.json().catch(() => null)) as { error?: string } | null;
        setNotice(refused?.error ?? '表を受け取れませんでした。');
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `akira-bank-${month}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice('通信できませんでした。もう一度試してください。');
    } finally {
      setBusy(false);
    }
  }

  async function readPayouts() {
    if (!/^\d{4}-\d{2}$/u.test(month)) return;
    const response = await fetch(`/api/noah/akira?payouts=${encodeURIComponent(month)}`, { cache: 'no-store' });
    if (response.ok) setPayouts(((await response.json()) as { payouts: PayoutRow[] }).payouts);
  }

  async function ask(body: Record<string, unknown>) {
    if (!scope) return null;
    const response = await fetch('/api/noah/akira', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body) });
    const reply = (await response.json()) as Record<string, unknown>;
    if (!response.ok) { setNotice(typeof reply.error === 'string' ? reply.error : '失敗しました。'); return null; }
    return reply;
  }

  /** 売り場の見張り（task 222 の 2.8・2.9）。 */
  async function readWatch() {
    const response = await fetch('/api/noah/akira?marketWatch=1', { cache: 'no-store' });
    if (!response.ok) { setNotice('読み込めませんでした。'); return; }
    setWatch((await response.json()) as MarketWatch);
  }

  async function readTrades(after?: string) {
    const response = await fetch(`/api/noah/akira?trades=1${after ? `&after=${encodeURIComponent(after)}` : ''}`, { cache: 'no-store' });
    if (!response.ok) { setNotice('読み込めませんでした。'); return; }
    const body = (await response.json()) as { trades: TradeRow[]; next: string | null };
    setTrades(after && trades ? { items: [...trades.items, ...body.trades], next: body.next } : { items: body.trades, next: body.next });
  }

  async function readLedger(after?: string) {
    const query = new URLSearchParams({ ledger: account, ...(after ? { after } : {}) });
    const response = await fetch(`/api/noah/akira?${query}`, { cache: 'no-store' });
    if (!response.ok) { setNotice('口の名前を確かめてください。'); return; }
    const body = (await response.json()) as { items: Move[]; next: string | null; balanceMinor: number };
    setMoves(after && moves ? { ...body, items: [...moves.items, ...body.items] } : body);
  }

  if (missing) return <main className={styles.page}><p>見つかりません。</p></main>;
  const working = statements.filter((s) => s.state === 'collecting' || s.state === 'past_due');

  return (
    <main className={styles.page}>
      <h1>アキラ決済の帳簿</h1>
      {notice && <output className={styles.notice}>{notice}</output>}
      {draft && (
        <section className={styles.draft} aria-label="下書き">
          <h2>下書き: {draft.title}</h2>
          <ul>{draft.lines.map((line) => <li key={line}>{line}</li>)}</ul>
          <div className={styles.row}>
            <button type="button" className={styles.danger} disabled={busy} onClick={() => void run(draft.body)}>実行</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setDraft(null)}>やめる</button>
          </div>
        </section>
      )}

      <section className={styles.box}>
        <h2>監査</h2>
        <table className={styles.table}>
          <thead><tr><th>#</th><th>条件</th><th>数</th><th>合格の値</th><th>合否</th></tr></thead>
          <tbody>
            {Object.keys(AUDIT_NAMES).map((key) => {
              const value = audit?.[key];
              return <tr key={key}><td>{key}</td><td>{AUDIT_NAMES[key]}</td><td>{value ?? '未測定'}</td><td>0</td><td>{value === null || value === undefined ? '—' : value === 0 ? '合格' : '不合格'}</td></tr>;
            })}
          </tbody>
        </table>
        <button type="button" className={styles.secondary} onClick={() => void readAudit()}>読み直す</button>
      </section>

      <section className={styles.box}>
        <h2>月の締め</h2>
        <label className={styles.field}><span>月</span><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
        <p>この月の明細: {statements.length} 枚</p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => setDraft({ title: 'この月を締める', body: { action: 'close', month }, lines: [`${month} の、まだ明細にしていない行を、人ごとに 1 枚の明細にします。`, '1 回に 200 人まで。続きがある時は、もう一度押します。'] })}>この月を締める</button>
      </section>

      <section className={styles.box}>
        <h2>集金</h2>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run({ action: 'collect.due' })}>期限の分を進める</button>
        <label className={styles.field}><span>取り消しの理由</span><input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} /></label>
        <ul className={styles.list}>
          {working.map((s) => (
            <li key={s.id}>
              <span>{s.id.slice(0, 8)} · {s.ownerId.slice(0, 12)}</span><span>{s.state}</span><strong>{yen(s.totalMinor)}</strong>
              <button type="button" className={styles.secondary} disabled={busy || !voidReason.trim()}
                onClick={() => setDraft({ title: '明細を取り消す', body: { action: 'statement.void', statement: s.id, reason: voidReason }, lines: [`明細 ${s.id} を取り消し、行を支払い待ちに戻します。`, `相殺で預かった ${yen(s.offsetMinor)} を戻します。`, `理由: ${voidReason}`] })}>取り消す</button>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.box}>
        <h2>返金</h2>
        <label className={styles.field}><span>行の番号</span><input value={refundLine} onChange={(event) => setRefundLine(event.target.value.trim())} /></label>
        <label className={styles.field}><span>理由（10 字以上）</span><input value={refundReason} onChange={(event) => setRefundReason(event.target.value)} /></label>
        <button type="button" className={styles.secondary} disabled={busy || !refundLine || Array.from(refundReason.trim()).length < 10}
          onClick={() => setDraft({ title: '返金する', body: { action: 'refund', line: refundLine, reason: refundReason }, lines: [`行 ${refundLine} を全額返金します。カードで払った分はカードへ、残高で払った分は残高へ戻します。`, `理由: ${refundReason}`] })}>返金する</button>
      </section>

      <section className={styles.box}>
        <h2>払い出し</h2>
        <p>月（上の「月の締め」と同じ）: {month}。Noah の払い出しの手数料は 0 円です。分担は外の実費だけで、実費より多い分は戻します。</p>
        <div className={styles.row}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={async () => { const reply = await ask({ action: 'payout.preview', month }); if (reply) setPreview(reply as typeof preview); }}>下書きを見る</button>
          <button type="button" className={styles.secondary} disabled={busy}
            onClick={() => setDraft({ title: 'この月の払い出しを作る', body: { action: 'payout.run', month }, lines: [`${month} の終わりまでに入った残高を、払う人ごとに預かり口へ移します。`, '1 回に 200 人まで。続きがある時は、もう一度押します。']})}>払い出しを作る</button>
          <button type="button" className={styles.secondary} onClick={() => void readPayouts()}>一覧を読む</button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void downloadBankTable()}>銀行振込の CSV</button>
        </div>
        {preview && <>
          <p>払う {preview.payCount} 人・繰り越す {preview.carryCount} 人・合計 {yen(preview.totalMinor)}</p>
          <ul className={styles.list}>{preview.people.map((row) => <li key={row.ownerRef}><span>{row.ownerRef}</span><span>{row.action === 'pay' ? `${row.rail} で払う` : `繰り越す（${row.reason}）`}</span><span>分担 {yen(row.costShareMinor)}</span><strong>{yen(row.netMinor)}</strong></li>)}</ul>
        </>}
        <label className={styles.field}><span>振込の番号（銀行振込の記録）</span><input value={bankRecord.ref} onChange={(event) => setBankRecord({ ...bankRecord, ref: event.target.value })} /></label>
        <label className={styles.field}><span>銀行に払った振込手数料の実額（円）</span><input inputMode="numeric" value={bankRecord.fee} onChange={(event) => setBankRecord({ ...bankRecord, fee: event.target.value.trim() })} /></label>
        <label className={styles.field}><span>失敗にする理由</span><input value={failReason} onChange={(event) => setFailReason(event.target.value)} /></label>
        {payouts && (payouts.length === 0 ? <p>この月の払い出しはありません。</p> : (
          <ul className={styles.list}>
            {payouts.map((row) => (
              <li key={row.id}>
                <span>{row.id.slice(0, 8)} · {row.ownerRef} · {row.rail}</span><span>{row.state}（{row.attempt} 回目）</span>
                <span>分担 {yen(row.costShareMinor)}{row.actualFeeMinor !== null ? `・実額 ${yen(row.actualFeeMinor)}` : ''}</span><strong>{yen(row.netMinor)}</strong>
                <div className={styles.row}>
                  {row.state === 'pending' && row.rail !== 'bank_manual' && <button type="button" className={styles.secondary} disabled={busy}
                    onClick={() => setDraft({ title: '送金する', body: { action: 'payout.send', payout: row.id }, lines: [`${row.ownerRef} の受取先へ ${yen(row.netMinor)} を送ります。`] })}>送金する</button>}
                  {(row.state === 'unknown' || row.state === 'requested') && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run({ action: 'payout.check', payout: row.id })}>決済会社で確かめる</button>}
                  {row.state === 'pending' && row.rail === 'bank_manual' && <button type="button" className={styles.secondary} disabled={busy || bankRecord.ref.trim().length < 3 || !/^\d+$/u.test(bankRecord.fee)}
                    onClick={() => setDraft({ title: '振り込んだ記録を書く', body: { action: 'payout.paid', payout: row.id, ref: bankRecord.ref.trim(), feeMinor: Number(bankRecord.fee) }, lines: [`${row.ownerRef} へ ${yen(row.netMinor)} を振り込んだ記録を書きます。`, `振込の番号: ${bankRecord.ref.trim()}・手数料の実額: ${yen(Number(bankRecord.fee) || 0)}`, '分担が実額より多い時は、差を受け取る人へ戻します。'] })}>振り込んだ記録を書く</button>}
                  {['pending', 'requested', 'unknown'].includes(row.state) && <button type="button" className={styles.secondary} disabled={busy || !failReason.trim()}
                    onClick={() => setDraft({ title: '失敗にする', body: { action: 'payout.fail', payout: row.id, reason: failReason }, lines: [`預かった ${yen(row.amountMinor)} を、受け取る人の残高へ戻します。`, `理由: ${failReason}`] })}>失敗にする</button>}
                  {row.state === 'failed' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run({ action: 'payout.retry', payout: row.id })}>やり直す</button>}
                  {row.state === 'pending' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run({ action: 'payout.hold', payout: row.id })}>止める</button>}
                  {row.state === 'held' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run({ action: 'payout.unhold', payout: row.id })}>戻す</button>}
                </div>
              </li>
            ))}
          </ul>
        ))}
        <h3>銀行振込で払う人</h3>
        <label className={styles.field}><span>本人の番号</span><input value={manualOwner} onChange={(event) => setManualOwner(event.target.value.trim())} /></label>
        <div className={styles.row}>
          <button type="button" className={styles.secondary} disabled={busy || !manualOwner} onClick={() => void run({ action: 'payout.manual', ownerId: manualOwner, manual: true })}>銀行振込にする</button>
          <button type="button" className={styles.secondary} disabled={busy || !manualOwner} onClick={() => void run({ action: 'payout.manual', ownerId: manualOwner, manual: false })}>銀行振込をやめる</button>
        </div>
        <h3>送金の実費（決済会社の請求から写す）</h3>
        <label className={styles.field}><span>送金した月</span><input type="month" value={connectFee.month} onChange={(event) => setConnectFee({ ...connectFee, month: event.target.value })} /></label>
        <label className={styles.field}><span>請求の実額（円）</span><input inputMode="numeric" value={connectFee.actual} onChange={(event) => setConnectFee({ ...connectFee, actual: event.target.value.trim() })} /></label>
        <label className={styles.field}><span>理由（10 字以上）</span><input value={connectFee.note} onChange={(event) => setConnectFee({ ...connectFee, note: event.target.value })} /></label>
        <button type="button" className={styles.secondary} disabled={busy || !/^\d+$/u.test(connectFee.actual) || Array.from(connectFee.note.trim()).length < 10}
          onClick={() => setDraft({ title: '送金の実費を書く', body: { action: 'payout.fee', month: connectFee.month, actualMinor: Number(connectFee.actual), note: connectFee.note }, lines: [`${connectFee.month} の送金の実費 ${yen(Number(connectFee.actual) || 0)} を書きます。`, '分担の合計が実費より多い時は、差を分担の大きさで分けて戻します。'] })}>送金の実費を書く</button>
        <h3>受け取り残高への取り込み（定期便）</h3>
        <p>定期便の現金と、作った人の分を、受け取り残高に入れます。設定（creditOpen）が開いている時だけ使えます。</p>
        <button type="button" className={styles.secondary} disabled={busy}
          onClick={() => setDraft({ title: '定期便の現金を取り込む', body: { action: 'credit.teikibin', month }, lines: [`${month} の定期便の、振込待ちの現金を、受け取り残高に入れます。`, '先に定期便の行を払い済みにしてから、帳簿に書きます。銀行振込で払った行と、保留の行は入れません。'] })}>定期便の現金を取り込む（{month}）</button>
        {(['owner', 'entry', 'note'] as const).map((key) => (
          <label key={key} className={styles.field}>
            <span>{{ owner: '受け取る人の本人の番号', entry: '定期便の記録の番号（作った人の分）', note: '理由（10 字以上）' }[key]}</span>
            <input value={share[key]} onChange={(event) => setShare({ ...share, [key]: event.target.value })} />
          </label>
        ))}
        <button type="button" className={styles.secondary} disabled={busy || !share.owner.trim() || !share.entry.trim() || Array.from(share.note.trim()).length < 10}
          onClick={() => setDraft({ title: '作った人の分を入れる', body: { action: 'credit', ownerId: share.owner.trim(), entryId: share.entry.trim(), note: share.note }, lines: [`定期便の記録 ${share.entry.trim()} の額を、${share.owner.trim()} の受け取り残高に入れます。額は記録から読みます。`, `理由: ${share.note}`] })}>作った人の分を入れる</button>
      </section>

      <section className={styles.box}>
        <h2>突き合わせ</h2>
        <p>月（上の「月の締め」と同じ）の、成功した集金と送金を、決済会社の記録と比べます。読むだけで、何も書きません。</p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={async () => { const reply = await ask({ action: 'reconcile', month }); if (reply) setReconciled(reply as typeof reconciled); }}>突き合わせる</button>
        {reconciled && <>
          <p>比べた数 {reconciled.checked}・合わない数 {reconciled.mismatched.length}</p>
          <ul className={styles.list}>{reconciled.mismatched.map((row) => <li key={`${row.kind}-${row.ref}-${row.field}`}><span>{row.kind}</span><span>{row.ref}</span><strong>{row.field}</strong></li>)}</ul>
        </>}
      </section>

      <section className={styles.box}>
        <h2>名義の売り買い</h2>
        <p>代金は、2 人の間で銀行振込で払います。Noah は代金を預かりません。ここで動かすのは、止める・決める・名義の記録だけです。</p>
        <button type="button" className={styles.secondary} onClick={() => void readTrades()}>進行中の売り買いを読む</button>
        <label className={styles.field}><span>決める理由（10 字以上）</span><input value={tradeReason} onChange={(event) => setTradeReason(event.target.value)} /></label>
        <label className={styles.row}><input type="checkbox" checked={refundFee} onChange={(event) => setRefundFee(event.target.checked)} /><span>取りやめる時に、払った手数料を返す</span></label>
        {trades && (trades.items.length === 0 ? <p>進行中の売り買いはありません。</p> : (
          <ul className={styles.list}>
            {trades.items.map((trade) => (
              <li key={trade.id}>
                <span>{trade.id.slice(0, 8)} · {trade.agentRef}</span>
                <span>{trade.state}{trade.frozenFrom ? `（止める前: ${trade.frozenFrom}）` : ''}</span>
                <span>手数料 {yen(trade.feeMinor)}（{trade.feePayer === 'seller' ? '売り手' : '買い手'}）</span>
                <strong>{yen(trade.priceMinor)}</strong>
                {trade.state === 'frozen' ? (
                  <div className={styles.row}>
                    <button type="button" className={styles.secondary} disabled={busy || Array.from(tradeReason.trim()).length < 10}
                      onClick={() => setDraft({ title: '売り買いを元に戻す', body: { action: 'title.resolve', trade: trade.id, to: 'restore', reason: tradeReason }, lines: [`売り買い ${trade.id} を、止める前の状態（${trade.frozenFrom ?? '—'}）に戻します。`, `理由: ${tradeReason}`] })}>元に戻す</button>
                    <button type="button" className={styles.secondary} disabled={busy || Array.from(tradeReason.trim()).length < 10}
                      onClick={() => setDraft({ title: '売り買いを取りやめる', body: { action: 'title.resolve', trade: trade.id, to: 'cancelled', refundFee, reason: tradeReason }, lines: [`売り買い ${trade.id} を取りやめます。仮の名義の間の作者の分は、売り手へ戻します。`, refundFee ? `払った手数料 ${yen(trade.feeMinor)} を、全額返します（決済の実費は会社が持ちます）。` : '払った手数料は、返しません。', `理由: ${tradeReason}`] })}>取りやめる</button>
                  </div>
                ) : ['agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'balance_received'].includes(trade.state) && (
                  <button type="button" className={styles.secondary} disabled={busy}
                    onClick={() => setDraft({ title: '売り買いを止める', body: { action: 'title.freeze', trade: trade.id }, lines: [`売り買い ${trade.id} を止めます。2 人は、次の操作を押せなくなります。`] })}>止める</button>
                )}
              </li>
            ))}
          </ul>
        ))}
        {trades?.next && <button type="button" className={styles.secondary} onClick={() => void readTrades(trades.next ?? undefined)}>続きを読む</button>}
        <h3>名義の記録を足す</h3>
        {(['agentRef', 'ownerId', 'note'] as const).map((key) => (
          <label key={key} className={styles.field}>
            <span>{{ agentRef: 'Agent の番号（版を含まない）', ownerId: '新しい持ち主の本人の番号', note: '理由（10 字以上）' }[key]}</span>
            <input value={record[key]} onChange={(event) => setRecord({ ...record, [key]: event.target.value })} />
          </label>
        ))}
        <label className={styles.field}><span>理由の種類</span>
          <select value={record.cause} onChange={(event) => setRecord({ ...record, cause: event.target.value })}>
            <option value="operator">運営の判断</option>
            <option value="claim">本人からの申し出</option>
          </select>
        </label>
        <button type="button" className={styles.secondary} disabled={busy || !record.agentRef.trim() || !record.ownerId.trim() || Array.from(record.note.trim()).length < 10}
          onClick={() => setDraft({ title: '名義の記録を足す', body: { action: 'title.record', agentRef: record.agentRef.trim(), ownerId: record.ownerId.trim(), cause: record.cause, note: record.note }, lines: [`Agent ${record.agentRef.trim()} の名義を、${record.ownerId.trim()} にします。前の記録は消しません。`, `理由: ${record.note}`] })}>名義の記録を足す</button>
      </section>

      <section className={styles.box}>
        <h2>公益の Agent の印</h2>
        <p>印を付けた Agent では、応援する人が決済の実費も払い、応援の額を全部、作った人の残高に入れる形を選べます。会社の取り分は 0 円のままです。印は、税の扱いを表しません。</p>
        <label className={styles.field}><span>Agent の番号（版を含まない）</span><input value={publicMark.agentRef} onChange={(event) => setPublicMark({ ...publicMark, agentRef: event.target.value })} /></label>
        <label className={styles.field}><span>理由（10 字以上）</span><input value={publicMark.reason} onChange={(event) => setPublicMark({ ...publicMark, reason: event.target.value })} /></label>
        {([['public.mark', '公益の印を付ける'], ['public.unmark', '公益の印を外す']] as const).map(([action, title]) => <button key={action} type="button" className={styles.secondary}
          disabled={busy || !publicMark.agentRef.trim() || Array.from(publicMark.reason.trim()).length < 10}
          onClick={() => setDraft({ title, body: { action, agentRef: publicMark.agentRef.trim(), reason: publicMark.reason.trim() }, lines: [`Agent ${publicMark.agentRef.trim()}`, `理由: ${publicMark.reason.trim()}`, '前の印の記録は消しません。'] })}>{title}</button>)}
      </section>

      <section className={styles.box}>
        <h2>売り場の見張り</h2>
        <p>読むだけです。自動では止めません。売った後に入金が大きく下がった売り買い、売りに出す前に買い手の偏りが大きく変わった売り出し、売った人が後から載せた、よく似た Agent を出します。</p>
        <button type="button" className={styles.secondary} onClick={() => void readWatch()}>見張りを読む</button>
        {watch && <>
          <h3>売った後に、名義に入る額が下がった（紙の 3 割より下）</h3>
          {watch.drops.length === 0 ? <p>ありません。</p> : <ul className={styles.list}>{watch.drops.map((row) => <li key={row.tradeId}>
            <span>{row.tradeId.slice(0, 8)} · {row.agentRef}</span><span>紙の月あたり {yen(row.sheetMonthlyMinor)}</span><strong>売った後の月あたり {yen(row.afterMonthlyMinor)}（{row.afterMonths} か月）</strong>
          </li>)}</ul>}
          <h3>売りに出す前の 90 日に、一番大きい買い手の割合が 0.3 以上変わった</h3>
          {watch.shifts.length === 0 ? <p>ありません。</p> : <ul className={styles.list}>{watch.shifts.map((row) => <li key={row.agentRef}>
            <span>{row.agentRef}</span><strong>{row.before} → {row.atListing}</strong>
          </li>)}</ul>}
          <h3>売った人が、売ってから 12 か月の間に載せた、働く単位が半分以上重なる Agent</h3>
          {watch.overlaps.length === 0 ? <p>ありません。</p> : <ul className={styles.list}>{watch.overlaps.map((row) => <li key={`${row.tradeId}-${row.laterRef}`}>
            <span>{row.soldRef} → {row.laterRef}</span><strong>重なり {row.overlap}</strong>
          </li>)}</ul>}
        </>}
      </section>

      <section className={styles.box}>
        <h2>帳簿</h2>
        <label className={styles.field}><span>口の名前</span><input value={account} onChange={(event) => setAccount(event.target.value.trim())} /></label>
        <button type="button" className={styles.secondary} onClick={() => void readLedger()}>動きを読む</button>
        {moves && <>
          <p>残高: {yen(moves.balanceMinor)}</p>
          <ul className={styles.list}>{moves.items.map((move) => <li key={move.cursor}><span>{move.entry_kind} · {move.kind}</span><span>{move.from_account} → {move.to_account}</span><strong>{yen(move.amount_minor)}</strong></li>)}</ul>
          {moves.next && <button type="button" className={styles.secondary} onClick={() => void readLedger(moves.next ?? undefined)}>続きを読む</button>}
        </>}
      </section>

      <section className={styles.box}>
        <h2>直し</h2>
        {(['from', 'to', 'amount', 'reference', 'note'] as const).map((key) => (
          <label key={key} className={styles.field}>
            <span>{{ from: '出す口', to: '入れる口', amount: '額（円）', reference: '番号', note: '理由（10 字以上）' }[key]}</span>
            <input value={adjust[key]} onChange={(event) => setAdjust({ ...adjust, [key]: event.target.value })} />
          </label>
        ))}
        <button type="button" className={styles.secondary}
          disabled={busy || !adjust.to || !/^\d+$/u.test(adjust.amount) || !adjust.reference || Array.from(adjust.note.trim()).length < 10}
          onClick={() => setDraft({ title: '直しを書く', body: { action: 'adjust', from: adjust.from, to: adjust.to, amountMinor: Number(adjust.amount), reference: adjust.reference, note: adjust.note }, lines: [`${adjust.from} → ${adjust.to}: ${yen(Number(adjust.amount))}`, `番号: ${adjust.reference}`, `理由: ${adjust.note}`] })}>直しを書く</button>
      </section>
    </main>
  );
}
