'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 運営の画面「定期便の台帳」の中の、送る人の表（審査者だけ。W-noah-distribution-5。仕様: docs/noah/spec-124-teikibin-ledger.md の 7.3 章）。日本語だけ。
 * この画面は、お金を送らない。運営が自分で振り込んだ後に、「送った」の印を、振込の番号と一緒に付ける。
 * - 人の行（だれにいくら）は、寄港日の間だけ出る。外では「寄港日に出す」と出す（人の行は、入口が返さない）。
 * - 送る前に「送る予定」を置く（claims がある時）。人の行は、この運営の予定の人だけ。予定がある間は、別の運営の予定と、受け取り残高への取り込みに入らない。
 * - 印を付けた人は表から消える。途中で止まっても、残った人から続けられる。
 * - 戻ってきた振込は「送れていない」に戻す。元の印と戻った記録は残る。
 * 振込の番号は、URL に入れない（書き込みは、親の画面の post が本文で送る）。
 */
import { useEffect, useRef, useState } from 'react';
import styles from './noah-teikibin-operator.module.css';

type Sum = { count: number; cashMinor: number };
type SendRow = { code: string; cashMinor: number };
type SendTable = {
  month: string;
  ready: boolean;
  notReady?: string;
  decidedMinor: number;
  sent: Sum;
  left: Sum;
  held: Sum;
  rows: SendRow[];
  next: string | null;
  returned: { code: string; payoutRef: string; returnRef: string; amountMinor: number; attempt: number; markedAt: number; returnedAt: number }[];
  returnedCount: number;
  /** 送る予定。2 段の形を使わない時（予定の表が無い・設定が閉じている）は無い。 */
  claims?: { mine: number; others: number; free: number; list: { code: string; mine: boolean; claimedAt: number }[] };
  portDay: { open: boolean; message: string };
};
type Props = {
  month: string;
  /** 親の画面が操作を送るたびに増える数。増えたら読み直す（断られた時も。別の運営が先に付けた印が見えるように）。 */
  revision: number;
  busy: boolean;
  /** 親の画面の、最後の操作の結果。表は頁の下の方にあるので、ここにも出す。 */
  notice: string;
  post: (body: Record<string, unknown>, done?: () => void) => Promise<void>;
  /** 表を読むたびに、寄港日の中か（入口の答え）を親の画面へ知らせる。親は、下の「人ごとの結果」の言葉を変える。 */
  onPortDay: (open: boolean) => void;
};

const yen = (value: number) => `${value.toLocaleString('ja-JP')} 円`;
const people = (sum: Sum) => `${sum.count} 人・${yen(sum.cashMinor)}`;
const when = (ms: number) => new Date(ms).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
const field = (form: HTMLFormElement, name: string) => {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const FAILED = '送る人の表を読み込めませんでした。';

async function readPage(month: string, after: string | null): Promise<SendTable> {
  const response = await fetch(`/api/noah/teikibin?send=${month}${after ? `&after=${encodeURIComponent(after)}` : ''}`, { cache: 'no-store' });
  const body = (await response.json()) as SendTable & { error?: string };
  if (!response.ok) throw Error(body.error ?? FAILED);
  return body;
}

export default function NoahTeikibinSend({ month, revision, busy, notice, post, onPortDay }: Props) {
  const [table, setTable] = useState<SendTable | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  /** 読んだ頁の数。印を付けた後も、同じ数まで読み直す。月ごとに新しく作る部品なので、月が変われば 1 に戻る。 */
  const pages = useRef(1);

  useEffect(() => {
    let stopped = false;
    const read = async () => {
      try {
        let result = await readPage(month, null);
        for (let page = 1; page < pages.current && result.next; page++) {
          const more = await readPage(month, result.next);
          result = { ...more, rows: [...result.rows, ...more.rows] };
        }
        if (stopped) return;
        setTable(result);
        setError('');
      } catch {
        // 読み直せない時は、古い表を消す（もう送った人を、送る人として見せない）。
        if (stopped) return;
        setTable(null);
        setError(FAILED);
      }
    };
    void read();
    return () => {
      stopped = true;
    };
  }, [month, revision]);

  // 読めた時だけ知らせる（読めない時は、前の答えのまま）。
  useEffect(() => {
    if (table) onPortDay(table.portDay.open);
  }, [table, onPortDay]);

  async function more() {
    const after = table?.next;
    if (!after) return;
    setReading(true);
    try {
      const page = await readPage(month, after);
      pages.current += 1;
      setTable((current) => (current && current.next === after ? { ...page, rows: [...current.rows, ...page.rows] } : current));
      setError('');
    } catch {
      setError(FAILED);
    } finally {
      setReading(false);
    }
  }

  if (!table) return <p className={error ? styles.warn : styles.help}>{error || <NoahText text={"読み込んでいます…"} />}</p>;
  return (
    <div className={styles.send}>
      <h3>送る人の表</h3>
      <p className={styles.help}>
        お金は、運営が自分で送ります。この画面からは送られません。1 人送るごとに、振込の番号と一緒に印を付けてください。印を付けた人は、この表から消えます。口座の番号や名前は書きません。
      </p>
      <dl className={styles.facts} aria-label="送る額の合計">
        <div><dt>この月に配ると決まった額</dt><dd>{yen(table.decidedMinor)}</dd></div>
        <div><dt>送った・残高へ入れた</dt><dd>{people(table.sent)}</dd></div>
        <div><dt>まだ送っていない</dt><dd>{people(table.left)}</dd></div>
        <div><dt><NoahText text={"保留"} /></dt><dd>{people(table.held)}</dd></div>
      </dl>
      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.warn}>{error}</p>}
      {!table.portDay.open && <p className={styles.warn}><strong>寄港日に出す</strong>　{table.portDay.message}</p>}
      {table.claims && (
        <>
          <p className={styles.help}>銀行で送る前に、「送る予定」を置いてください。予定を置いた人だけが、下の表と振込の CSV に出ます。予定がある間は、別の運営の表と、受け取り残高への取り込みに、その人は入りません。予定の無い人へは、送らないでください。</p>
          <p className={styles.help}>あなたの送る予定 {table.claims.mine} 人・別の運営が送っています {table.claims.others} 人・まだ予定の無い人 {table.claims.free} 人</p>
          {table.portDay.open && table.claims.free > 0 && (
            <>
              <p><button type="button" disabled={busy} onClick={() => void post({ action: 'claim', month })}>次の 100 人までを、送る予定にする</button></p>
              <form
                className={styles.inline}
                aria-label="選んだ人を、送る予定にする"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  void post({ action: 'claim', month, codes: [field(form, 'code')] }, () => form.reset());
                }}
              >
                <input name="code" required placeholder="K7QM-2XPA" aria-label="送る予定にする人の受け取り番号" autoComplete="off" />
                <button type="submit" disabled={busy}>この人を、送る予定にする</button>
              </form>
            </>
          )}
          {table.claims.list.length > 0 && (
            <details>
              <summary>送る予定の一覧</summary>
              <table className={styles.table}>
                <thead><tr><th>番号・置いた時刻</th><th>予定</th></tr></thead>
                <tbody>
                  {table.claims.list.map((row) => (
                    <tr key={row.code}>
                      <td>{row.code}<br />{when(row.claimedAt)}</td>
                      <td>{row.mine
                        ? <button type="button" disabled={busy} aria-label={`${row.code} の送る予定を終わらせる`} onClick={() => void post({ action: 'unclaim', month, code: row.code })}>送らなかった</button>
                        : '別の運営が送っています'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={styles.help}>「送らなかった」は、銀行でまだ送っていない時だけ押してください。もう送った時は、表で「送った」の印を付けます。</p>
            </details>
          )}
        </>
      )}
      {table.portDay.open && table.rows.length === 0 && <p className={styles.help}>{table.claims?.free ? 'あなたの送る予定の人は、いません。' : '送る人は、もういません。'}</p>}
      {/* 頁を読む間に寄港日が終わった時は、前に読んだ行も出さない（最後に読んだ頁の答えに合わせる）。 */}
      {table.portDay.open && table.rows.length > 0 && (
        <table className={styles.table}>
          <thead><tr><th>番号・送る額</th><th>印</th></tr></thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.code}>
                <td>{row.code}<br /><strong>{yen(row.cashMinor)}</strong></td>
                <td>
                  <form
                    className={styles.inline}
                    aria-label={`${row.code} に「送った」の印を付ける`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void post({ action: 'paid', month, code: row.code, payoutRef: field(event.currentTarget, 'ref') });
                    }}
                  >
                    <input name="ref" placeholder="振込の番号" aria-label={`${row.code} の振込の番号`} required minLength={3} maxLength={64} autoComplete="off" />
                    <button type="submit" disabled={busy}>送った</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {table.portDay.open && table.next && <p><button type="button" disabled={busy || reading} onClick={() => void more()}>送る人の続きを読む</button></p>}

      <h3>戻ってきた振込</h3>
      {table.ready ? (
        <>
          <p className={styles.help}>銀行の明細で、戻ってきた入金を確かめてから戻します。送った時の振込の番号と、戻ってきた入金の番号（銀行の明細の番号）を入れると、その人を「送れていない」に戻します。口座の番号や名前は書きません。元の印と、戻った記録は残ります。送り直しは、次に表が出た時に、もう一度します。</p>
          <p className={styles.help}>戻ってきた入金の番号は、全部の月・全部の人で 1 回しか使えません。銀行の明細の番号が、日や月でくり返す時は、入金の日と行の番号を合わせた形で入れてください。</p>
          <form
            className={styles.grid}
            aria-label="戻ってきた振込を「送れていない」に戻す"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              void post({ action: 'returned', month, code: field(form, 'code'), payoutRef: field(form, 'ref'), returnRef: field(form, 'back') }, () => form.reset());
            }}
          >
            <label><NoahText text={"受け取り番号"} /><input name="code" required placeholder="K7QM-2XPA" autoComplete="off" /></label>
            <label>送った時の振込の番号<input name="ref" required minLength={3} maxLength={120} autoComplete="off" /></label>
            <label>戻ってきた入金の番号<input name="back" required minLength={3} maxLength={64} autoComplete="off" /></label>
            <button type="submit" disabled={busy}>送れていないに戻す</button>
          </form>
        </>
      ) : (
        <p className={styles.warn}>{table.notReady}</p>
      )}
      {table.returned.length > 0 && (
        <>
          <table className={styles.table}>
            <thead><tr><th>番号</th><th>金額</th><th>振込の番号</th><th>何回目</th><th>送った印</th><th>戻った記録</th><th>戻ってきた入金の番号</th></tr></thead>
            <tbody>
              {table.returned.map((row) => (
                <tr key={row.payoutRef}>
                  <td>{row.code}</td>
                  <td>{yen(row.amountMinor)}</td>
                  <td>{row.payoutRef}</td>
                  <td>{row.attempt}</td>
                  <td>{when(row.markedAt)}</td>
                  <td>{when(row.returnedAt)}</td>
                  <td>{row.returnRef}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.help}>{table.returned.length} 件を表示（全 {table.returnedCount} 件・日本時間）</p>
        </>
      )}
    </div>
  );
}
