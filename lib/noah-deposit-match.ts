/**
 * 入金の照合（作業票 417 の 3.7）。売り場の売上の書き出しと、銀行の入出金の書き出しを、端末の中だけで照らす。
 * 通信しない。保存しない。お金を動かさない。銀行や売り場へログインしない。
 *
 * 決まり:
 * - 列は、見出しの名前から当てて、本人が画面で直せる。当てられない時は、空のままにして選んでもらう。
 * - 読めない行を 0 円にしない。行の番号と一緒に「読めなかった行」に出す。
 * - 「合った」と言うのは、額が同じで、振込の日から決めた日数の中にあり、相手が 1 つに決まる時だけ。決まらない物は、数えずに出す。
 * - 額が違う物は、合った事にしない。近い入金が 1 つだけある時は、差を出す（振込の手数料の事が多いが、決めつけない）。
 */
import { eveParseCsv } from './eve-part-results.ts';

export const NOAH_DEPOSIT_LIMITS = { bytes: 2_000_000, files: 12, header: 30, windowDays: 7, feeYen: 1_000 } as const;

export type NoahDepositTable = { header: string[]; rows: { line: number; cells: string[] }[] };
export type NoahDepositRole = 'date' | 'amount' | 'text' | 'id';
/** 列の番号。text と id は、無くてもよい（null）。 */
export type NoahDepositColumns = Record<NoahDepositRole, number | null>;
export type NoahDepositRow = { key: string; file: string; line: number; date: string; amountYen: number; text: string; id: string };
export type NoahDepositRead = { rows: NoahDepositRow[]; /** お金が入っていない行（出金・空・0 円）。 */ skipped: number; repeated: number; unreadable: { file: string; line: number; reason: 'date' | 'amount' | 'id' }[] };
export type NoahDepositKind = 'sales' | 'bank';

/** 日本の銀行と売り場の書き出しは、UTF-8 か Shift_JIS。どちらでも読めない時は、文字化けのまま進めない。 */
export function noahDepositText(bytes: Uint8Array): string {
  if (bytes.byteLength > NOAH_DEPOSIT_LIMITS.bytes) throw Error('ファイルが大きすぎます（2 MB まで）。');
  for (const label of ['utf-8', 'shift_jis']) {
    try { return new TextDecoder(label, { fatal: true }).decode(bytes); } catch { /* 次の文字の決まりで読む */ }
  }
  throw Error('文字を読めません。CSV の形で書き出し直してください。');
}

const clean = (value: string | undefined) => (value ?? '').normalize('NFKC').trim();
/** 見出しの名前（括弧の中の単位と空白は外して比べる）。前にある名前を先に使う。 */
const NAMES: Record<NoahDepositKind, Record<NoahDepositRole, readonly string[]>> = {
  bank: {
    date: ['取引日', '日付', '年月日', '取引日時', '入金日', '計算日'],
    amount: ['入金金額', '入金額', 'お預入れ', 'お預かり金額', 'お預り金額', '預かり金額', '預り金額', '入金', '受取金額', '入出金', '取引金額'],
    text: ['内容', '摘要内容', '入出金内容', 'お取り扱い内容', '取引内容', '摘要', '備考', 'メモ'],
    id: ['取引番号', '照会番号', '明細番号'],
  },
  sales: {
    date: ['振込日', '入金日', '支払日', '振込予定日', '支払予定日', '入金予定日', '日付', '取引日'],
    amount: ['振込金額', '振込額', '入金額', '支払額', '支払金額', '受取金額', '受取額', '手取り', '報酬額', '金額'],
    text: ['売り場', 'サービス名', '商品名', '案件名', 'プログラム名', '内容', 'タイトル'],
    id: ['振込番号', '支払番号', '取引番号', '注文番号', '売上番号', '番号', 'ID'],
  },
};
const heading = (value: string) => clean(value).replace(/\([^)]*\)/gu, '').replace(/\s/gu, '');

/** 見出しから列を当てる。同じ列を 2 つの役に使わない。 */
export function noahDepositColumns(header: readonly string[], kind: NoahDepositKind): NoahDepositColumns {
  const names = header.map(heading), used = new Set<number>();
  const pick = (role: NoahDepositRole) => {
    for (const name of NAMES[kind][role]) {
      const at = names.findIndex((value, index) => !used.has(index) && value.toLowerCase() === name.toLowerCase());
      if (at >= 0) { used.add(at); return at; }
    }
    return null;
  };
  return { date: pick('date'), amount: pick('amount'), text: pick('text'), id: pick('id') };
}

/** 見出しの行を探す。銀行の書き出しは、口座や期間の行が先にある事がある。 */
export function noahDepositTable(text: string, kind: NoahDepositKind): NoahDepositTable {
  const rows = eveParseCsv(text);
  const top = rows.slice(0, NOAH_DEPOSIT_LIMITS.header);
  const found = top.findIndex((row) => { const at = noahDepositColumns(row, kind); return at.date !== null && at.amount !== null; });
  // 名前で決められない時は、一番列の多い行の最初の物を見出しとして出し、列は本人に選んでもらう。
  const width = Math.max(0, ...top.map((row) => row.filter((cell) => cell.trim()).length));
  const at = found >= 0 ? found : top.findIndex((row) => row.filter((cell) => cell.trim()).length === width);
  if (at < 0 || width < 2) throw Error('表として読めません。CSV の形で書き出し直してください。');
  return { header: rows[at].map((cell) => cell.trim()), rows: rows.slice(at + 1).map((cells, index) => ({ line: at + index + 2, cells })) };
}

function day(value: string | undefined): string | null {
  const text = clean(value);
  const m = /^(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})日?(?:\D|$)/u.exec(text) ?? /^(\d{4})(\d{2})(\d{2})$/u.exec(text);
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const at = Date.parse(iso);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === iso ? iso : null;
}
/** 空は null（入金ではない）。数として読めない物は undefined（0 円にしない）。 */
function yen(value: string | undefined): number | null | undefined {
  const text = clean(value).replace(/[¥\\,円\s"]/gu, '');
  if (text === '' || /^[-−ー―*]+$/u.test(text)) return null;
  const m = /^([+\-−△▲]?)(\d+)(?:\.0+)?$/u.exec(text);
  if (!m) return undefined;
  const amount = Number(m[2]);
  return Number.isSafeInteger(amount) ? (m[1] && m[1] !== '+' ? -amount : amount) : undefined;
}

/**
 * 選んだ列で行を読む。同じ行を 2 回数えない:
 * - 番号がある行は、番号で 1 つ。同じ番号で中身が違えば、どちらが正しいか決められないので、読めない行にする。
 * - 番号の無い行は、行の全部の中身が同じ物が、1 つのファイルの中に何回あるかの一番多い数まで（月の重なる書き出しを足しても増えない）。
 */
export function noahDepositRows(files: readonly { name: string; table: NoahDepositTable }[], columns: NoahDepositColumns): NoahDepositRead {
  if (columns.date === null || columns.amount === null) throw Error('日付と金額の列を選んでください。');
  const { date: dateAt, amount: amountAt, text: textAt, id: idAt } = columns;
  const out: NoahDepositRead = { rows: [], skipped: 0, repeated: 0, unreadable: [] };
  const ids = new Map<string, NoahDepositRow>(), most = new Map<string, number>(), bad = new Set<string>();
  for (const [index, { name, table }] of files.entries()) {
    const here = new Map<string, number>();
    for (const { line, cells } of table.rows) {
      const amount = yen(cells[amountAt]), date = day(cells[dateAt]);
      // 合計や注意書きの行（日付も金額も無い）は、取引ではない。
      if (date === null && amount === null) { out.skipped++; continue; }
      if (amount === undefined) { out.unreadable.push({ file: name, line, reason: 'amount' }); continue; }
      if (amount === null || amount <= 0) { out.skipped++; continue; }
      if (date === null) { out.unreadable.push({ file: name, line, reason: 'date' }); continue; }
      const id = idAt === null ? '' : clean(cells[idAt]);
      const row: NoahDepositRow = { key: `${index}:${line}`, file: name, line, date, amountYen: amount, text: textAt === null ? '' : clean(cells[textAt]), id };
      if (id) {
        const same = ids.get(id);
        if (!same) { ids.set(id, row); out.rows.push(row); }
        else if (same.date === date && same.amountYen === amount) out.repeated++;
        else { bad.add(id); out.unreadable.push({ file: name, line, reason: 'id' }); }
        continue;
      }
      const print = JSON.stringify(cells.map(clean)), count = (here.get(print) ?? 0) + 1;
      here.set(print, count);
      if (count > (most.get(print) ?? 0)) { most.set(print, count); out.rows.push(row); } else out.repeated++;
    }
  }
  if (bad.size) {
    for (const row of out.rows) if (bad.has(row.id)) out.unreadable.push({ file: row.file, line: row.line, reason: 'id' });
    out.rows = out.rows.filter((row) => !bad.has(row.id));
  }
  return out;
}

export type NoahDepositMatch = {
  matched: { sale: NoahDepositRow; deposit: NoahDepositRow }[];
  /** 同じ額の入金がいくつもあり、どれか決められない。 */
  unclear: NoahDepositRow[];
  /** 額が少しだけ違う入金が 1 つある。differenceYen = 売上 − 入金。 */
  different: { sale: NoahDepositRow; deposit: NoahDepositRow; differenceYen: number }[];
  /** まだ入金が見つからない。 */
  missing: NoahDepositRow[];
  /** 売上の書き出しに無い入金。 */
  others: NoahDepositRow[];
  matchedYen: number;
};

export function noahDepositMatch(sales: readonly NoahDepositRow[], deposits: readonly NoahDepositRow[]): NoahDepositMatch {
  const { windowDays, feeYen } = NOAH_DEPOSIT_LIMITS;
  const near = (sale: NoahDepositRow, deposit: NoahDepositRow) => {
    const days = (Date.parse(deposit.date) - Date.parse(sale.date)) / 86_400_000;
    return days >= 0 && days <= windowDays;
  };
  const byAmount = new Map<number, NoahDepositRow[]>();
  for (const deposit of deposits) byAmount.set(deposit.amountYen, [...byAmount.get(deposit.amountYen) ?? [], deposit]);
  const left = new Map(sales.map((sale) => [sale, new Set((byAmount.get(sale.amountYen) ?? []).filter((deposit) => near(sale, deposit)))]));
  const matched: NoahDepositMatch['matched'] = [];
  // 相手が 1 つしか無い売上から決める。同じ入金だけを待つ売上が 2 つある時は、決めない。
  for (let moved = true; moved;) {
    moved = false;
    const only = new Map<NoahDepositRow, NoahDepositRow[]>();
    for (const [sale, set] of left) if (set.size === 1) { const [deposit] = set; only.set(deposit, [...only.get(deposit) ?? [], sale]); }
    for (const [deposit, waiting] of only) {
      if (waiting.length !== 1) continue;
      matched.push({ sale: waiting[0], deposit });
      left.delete(waiting[0]);
      for (const set of left.values()) set.delete(deposit);
      moved = true;
    }
  }
  const unclear = [...left].filter(([, set]) => set.size > 0).map(([sale]) => sale);
  const taken = new Set([...matched.map((pair) => pair.deposit), ...[...left.values()].flatMap((set) => [...set])]);
  const free = deposits.filter((deposit) => !taken.has(deposit));
  const waiting = [...left].filter(([, set]) => set.size === 0).map(([sale]) => sale);
  const close = new Map(waiting.map((sale) => [sale, free.filter((deposit) => near(sale, deposit) && deposit.amountYen !== sale.amountYen && Math.abs(sale.amountYen - deposit.amountYen) <= Math.min(feeYen, sale.amountYen / 2))]));
  const different: NoahDepositMatch['different'] = [], missing: NoahDepositRow[] = [];
  for (const [sale, list] of close) {
    // その入金を待つ売上が、ほかに無い時だけ。
    if (list.length === 1 && [...close.values()].filter((other) => other.includes(list[0])).length === 1) different.push({ sale, deposit: list[0], differenceYen: sale.amountYen - list[0].amountYen });
    else missing.push(sale);
  }
  const shown = new Set(different.map((pair) => pair.deposit));
  matched.sort((a, b) => a.sale.date.localeCompare(b.sale.date));
  return { matched, unclear, different, missing, others: deposits.filter((deposit) => !taken.has(deposit) && !shown.has(deposit)), matchedYen: matched.reduce((sum, pair) => sum + pair.sale.amountYen, 0) };
}
