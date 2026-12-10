'use client';
/**
 * 運営の画面「アキラ決済の帳簿」（審査者だけ。task 215。設計: docs/noah/akira-payment-design.md の 10 章・12 章）。日本語だけ。
 * 上から: 監査 → 月の締め → 集金 → 返金 → 帳簿 → 直し。払い出しと突き合わせの箱は、払い出し（task 214）と一緒に足す。
 * 危ない操作（締め・取り消し・返金・直し）は「下書きを見る → 実行」の 2 段。ブラウザの確認の小窓は使わない。送った後は、入力を消す。
 * 審査者でない人には、入口が 404 を返すので「見つかりません。」だけを出す。
 */
import { useCallback, useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-akira-operator.module.css';

type Audit = Record<string, number | null>;
type StatementRow = { id: string; ownerId: string; cause: string; month: string | null; totalMinor: number; offsetMinor: number; collectMinor: number; state: string; dueAt: number };
type Move = { cursor: string; kind: string; from_account: string; to_account: string; amount_minor: number; entry_kind: string; reference: string; state: string };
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
        await readAudit();
        await readStatements(month);
      }
    } finally {
      setBusy(false);
    }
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
