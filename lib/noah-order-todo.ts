/**
 * 注文を届ける時の「する事」の一覧（作業票 417 の 3.4）。売り場から本人が書き出した注文の CSV を、端末の中だけで読む。
 * 通信しない。保存しない。発送も、売り場の操作もしない。
 *
 * 決まり:
 * - 「届ける」に入れるのは、お金が払われ、まだ送っていないと、CSV の言葉で分かる注文だけ。知らない言葉・空・一部だけの物は「確かめる」に出す。
 * - 同じ注文番号の行は 1 件にまとめる。別のファイルに同じ注文があり、様子が違う時は、どちらが新しいか決めずに「確かめる」に出す。
 * - 名前・住所・電話・メールの列は読まない。見せるのは、番号・日付・品物・数・様子だけ。
 */
import { eveParseCsv } from './eve-part-results.ts';

export const NOAH_ORDER_LIMITS = { files: 12, header: 30 } as const;
export type NoahOrderRole = 'id' | 'date' | 'item' | 'count' | 'pay' | 'send' | 'cancel';
export type NoahOrderColumns = Record<NoahOrderRole, number | null>;
export type NoahOrderTable = { header: string[]; rows: { line: number; cells: string[] }[] };
/** ship: 届ける。wait: 支払いを待つ。check: 売り場で確かめる。done: 済んだ。cancelled: 取り消し。 */
export type NoahOrderState = 'ship' | 'wait' | 'check' | 'done' | 'cancelled';
export type NoahOrder = { id: string; date: string | null; items: { name: string; count: number | null }[]; state: NoahOrderState; words: string[] };
export type NoahOrderRead = { orders: NoahOrder[]; unreadable: { file: string; line: number }[] };

const clean = (value: string | undefined) => (value ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();
const NAMES: Record<NoahOrderRole, readonly string[]> = {
  id: ['注文番号', '注文ID', '注文No', '注文No.', '受注番号', 'Name', 'Order', 'Order ID', 'Order Number'],
  date: ['注文日時', '注文日', '受注日', '購入日時', 'Created at', 'Order Date', 'Paid at'],
  item: ['商品名', '品名', 'Lineitem name', 'Item Name', 'Product'],
  count: ['数量', '個数', '注文数', 'Lineitem quantity', 'Quantity'],
  pay: ['支払い状況', '支払状況', '入金状況', '入金ステータス', '決済状況', 'Financial Status', 'Payment Status'],
  send: ['発送状況', '発送ステータス', '配送状況', '注文状況', 'ステータス', '状況', 'Fulfillment Status', 'Status'],
  cancel: ['キャンセル日', 'キャンセル日時', '取消日', 'Cancelled at'],
};
/** 見出しから列を当てる。同じ列を 2 つの役に使わない。 */
export function noahOrderColumns(header: readonly string[]): NoahOrderColumns {
  const names = header.map((name) => clean(name).toLowerCase()), used = new Set<number>();
  const pick = (role: NoahOrderRole) => {
    for (const name of NAMES[role]) {
      const at = names.findIndex((value, index) => !used.has(index) && value === name.toLowerCase());
      if (at >= 0) { used.add(at); return at; }
    }
    return null;
  };
  return { id: pick('id'), date: pick('date'), item: pick('item'), count: pick('count'), pay: pick('pay'), send: pick('send'), cancel: pick('cancel') };
}

export function noahOrderTable(text: string): NoahOrderTable {
  const rows = eveParseCsv(text), top = rows.slice(0, NOAH_ORDER_LIMITS.header);
  const found = top.findIndex((row) => { const at = noahOrderColumns(row); return at.id !== null && (at.item !== null || at.pay !== null || at.send !== null); });
  // 名前で決められない時は、一番列の多い行を見出しとして出し、列は本人に選んでもらう。
  const width = Math.max(0, ...top.map((row) => row.filter((cell) => cell.trim()).length));
  const at = found >= 0 ? found : top.findIndex((row) => row.filter((cell) => cell.trim()).length === width);
  if (at < 0 || width < 2) throw Error('表として読めません。CSV の形で書き出し直してください。');
  return { header: rows[at].map((cell) => cell.trim()), rows: rows.slice(at + 1).map((cells, index) => ({ line: at + index + 2, cells })) };
}

type Meaning = 'paid' | 'unpaid' | 'unsent' | 'sent' | 'cancelled';
/** 様子の言葉。全部が同じ時だけ読む。「一部」や知らない言葉は、読まずに確かめてもらう。 */
const WORDS: Readonly<Record<Meaning, readonly string[]>> = {
  paid: ['paid', '支払い済み', '支払済み', '支払済', '入金済み', '入金済', '決済完了', '決済済み'],
  unpaid: ['pending', 'unpaid', 'authorized', '未払い', '未入金', '入金待ち', '支払い待ち', '支払待ち'],
  unsent: ['unfulfilled', '未発送', '発送待ち', '発送準備中', '未対応'],
  sent: ['fulfilled', 'shipped', 'delivered', 'dispatched', '発送済み', '発送済', '配送中', '対応済み', '対応済', '取引完了'],
  cancelled: ['cancelled', 'canceled', 'refunded', 'voided', 'キャンセル', 'キャンセル済み', 'キャンセル済', '返金済み', '返金済'],
};
const MEANING = new Map((Object.entries(WORDS) as [Meaning, readonly string[]][]).flatMap(([meaning, words]) => words.map((word) => [word, meaning] as const)));

function stateOf(words: readonly string[], cancelled: boolean, payColumn: boolean): NoahOrderState {
  const read = words.map((word) => MEANING.get(word.toLowerCase()) ?? 'unknown');
  const has = (meaning: Meaning) => read.includes(meaning);
  if (cancelled || has('cancelled')) return 'cancelled';
  if (read.includes('unknown') || has('sent') && has('unsent') || has('paid') && has('unpaid')) return 'check';
  if (has('sent')) return 'done';
  if (has('unpaid')) return 'wait';
  // 支払いの列があるのに空の時は、払われたと言わない。列が 1 つの売り場の「未対応・発送待ち」は、支払いの後の言葉。
  return has('unsent') && (has('paid') || !payColumn) ? 'ship' : 'check';
}
function day(value: string): string | null {
  const m = /^(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})/u.exec(value);
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, at = Date.parse(iso);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === iso ? iso : null;
}

/** 注文を読み、届ける物を古い順に並べる。日付が読めない注文は、同じ箱の最後に置く。 */
export function noahOrders(files: readonly { name: string; table: NoahOrderTable }[], columns: NoahOrderColumns): NoahOrderRead {
  if (columns.id === null) throw Error('注文番号の列を選んでください。');
  const at = (cells: readonly string[], role: NoahOrderRole) => columns[role] === null ? '' : clean(cells[columns[role]!]);
  const all = new Map<string, NoahOrder>(), unreadable: NoahOrderRead['unreadable'] = [];
  for (const { name, table } of files) {
    const here = new Map<string, { date: string | null; items: NoahOrder['items']; words: string[]; cancelled: boolean }>();
    for (const { line, cells } of table.rows) {
      const id = at(cells, 'id');
      if (!id) { if (cells.some((cell) => cell.trim())) unreadable.push({ file: name, line }); continue; }
      const order = here.get(id) ?? { date: null, items: [], words: [], cancelled: false };
      here.set(id, order);
      order.date ??= day(at(cells, 'date'));
      order.cancelled ||= !!at(cells, 'cancel');
      for (const word of [at(cells, 'pay'), at(cells, 'send')]) if (word && !order.words.includes(word)) order.words.push(word);
      const item = at(cells, 'item'), count = at(cells, 'count').replace(/,/gu, '');
      if (item) order.items.push({ name: item.slice(0, 200), count: /^\d{1,6}$/u.test(count) && Number(count) > 0 ? Number(count) : null });
    }
    for (const [id, { cancelled, ...order }] of here) {
      const next: NoahOrder = { id, ...order, state: stateOf(order.words, cancelled, columns.pay !== null) }, before = all.get(id);
      if (!before) { all.set(id, next); continue; }
      if (before.state !== next.state) { before.state = 'check'; before.words = [...new Set([...before.words, ...next.words])]; }
    }
  }
  const orders = [...all.values()].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.id.localeCompare(b.id, 'en', { numeric: true }));
  return { orders, unreadable };
}
