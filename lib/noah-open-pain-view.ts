/**
 * 「需要の地図」の頁に出す「みんなの困りごと」の中身（noah-data-commons の W-4・W-7）。
 * 部品のカード（約 130KB）を読むので、サーバーの側だけで使う。画面の部品には、名前に直した結果だけを渡す。
 */
import {
  noahDataUses, noahOpenDatasets, noahOpenRouteName, noahOpenWantName,
  type NoahDataUse, type NoahOpenDataset, type NoahOpenRow,
} from './noah-open-data.ts';
import { createNoahPainLedgerApi, noahOpenDataEnabled, noahOpenPainShared, noahPainDay, type NoahOpenPainCache, type NoahPainDatabase } from './noah-pain-ledger.ts';
import type { NoahPartCard } from './noah-part-cards.ts';

/** 入口 GET /api/noah/pain-ledger?view=open の応答のうち、画面で使う物。 */
export type NoahOpenPainAnswer = {
  rows: NoahOpenRow[]; period: { from: number | null; to: number | null }; terms: string; generatedAt: number; stale?: true; next?: string;
};
/** 画面の文。text は辞書の鍵になる型の文、values はそこに入れる名前と数。 */
export type NoahOpenPainText = { text: string; values: Record<string, string | number> };
/** route が null の行は、消えた道がまだ無い。tried は accepted の元になる人数。 */
export type NoahOpenPainLine = { want: string; name: string; people: number; route: string | null; tried: number; accepted: number; percent: number };
export type NoahOpenPainView = {
  /** null は、今は表を開けない（集計が止まっている・表がまだ無い）。 */
  table: null | {
    uses: NoahOpenPainText[]; lines: NoahOpenPainLine[]; terms: string;
    period: { from: string; to: string } | null; madeAt: string; stale: boolean; more: boolean;
  };
  datasets: NoahOpenDataset[];
};

export const NOAH_OPEN_PAIN_URL = '/api/noah/pain-ledger?view=open';
const JST_MS = 9 * 3_600_000;
const jstMinute = (at: number) => new Date(at + JST_MS).toISOString().slice(0, 16).replace('T', ' ');

/** 1 人でも残っていれば 100%、1 人でも消えていれば 0% と出さない。 */
function percentOf(accepted: number, tried: number): number {
  if (accepted <= 0 || tried <= 0) return 0;
  return accepted >= tried ? 100 : Math.min(99, Math.max(1, Math.round((accepted / tried) * 100)));
}

/** 表の 1 行。routes[0] が一番消えた道。どの道でも消えていない時は、道を出さず、困っている人の全部を元の人数にする。 */
export function noahOpenPainLine(row: NoahOpenRow, cards?: readonly NoahPartCard[]): NoahOpenPainLine {
  const best = row.routes[0], solved = best !== undefined && best.accepted > 0;
  const tried = solved ? best.people : row.people, accepted = solved ? best.accepted : 0;
  return { want: row.want, name: noahOpenWantName(row.want, cards), people: row.people, route: solved ? noahOpenRouteName(best.routeKey, cards) : null, tried, accepted, percent: percentOf(accepted, tried) };
}

/** noahDataUses の文を、ほかの言葉でも出せるように、型の文と値に分ける。日本語で組み立てると、元の文と同じになる（試験で見張る）。 */
export function noahOpenPainUseText(use: NoahDataUse, rows: readonly NoahOpenRow[], cards?: readonly NoahPartCard[]): NoahOpenPainText {
  const row = rows.find((item) => item.want === use.want);
  if (!row) return { text: use.text, values: {} };
  const want = noahOpenWantName(use.want, cards), routes = use.routeKeys.map((key) => noahOpenRouteName(key, cards));
  if (use.kind === 'compare') return { text: '「{a}」と「{b}」は、同じ困りごとで試されています。比べられます。', values: { a: routes[0], b: routes[1] } };
  if (use.kind === 'unsolved') return { text: '「{want}」の困りごと: {people} 人が困っていますが、消えた道がまだありません。作ると使われるかもしれません。', values: { want, people: row.people } };
  const accepted = row.routes.find((route) => route.routeKey === use.routeKeys[0])?.accepted ?? 0;
  return routes[0] === want
    ? { text: '「{want}」の困りごと: この困りごとは、{people} 人のうち {accepted} 人が、この道で消えました。', values: { want, people: row.people, accepted } }
    : { text: '「{want}」の困りごと: この困りごとは、{people} 人のうち {accepted} 人が、この道（「{route}」）で消えました。', values: { want, people: row.people, accepted, route: routes[0] } };
}

/** 案内の「どの型に使うか」が型の印で書いてあれば、名前に直す。 */
const datasetView = (dataset: NoahOpenDataset, cards?: readonly NoahPartCard[]): NoahOpenDataset =>
  /^out-[a-z0-9-]+$/u.test(dataset.for) ? { ...dataset, for: noahOpenWantName(dataset.for, cards) } : dataset;

export function noahOpenPainView(answer: NoahOpenPainAnswer | null, datasets: readonly NoahOpenDataset[] = noahOpenDatasets(), cards?: readonly NoahPartCard[]): NoahOpenPainView {
  return {
    datasets: datasets.map((dataset) => datasetView(dataset, cards)),
    table: answer && {
      uses: noahDataUses(answer.rows, cards).map((use) => noahOpenPainUseText(use, answer.rows, cards)),
      lines: answer.rows.map((row) => noahOpenPainLine(row, cards)),
      terms: answer.terms,
      period: answer.period.from === null || answer.period.to === null ? null : { from: noahPainDay(answer.period.from), to: noahPainDay(answer.period.to) },
      madeAt: jstMinute(answer.generatedAt), stale: answer.stale === true, more: Boolean(answer.next),
    },
  };
}

/**
 * 頁のために、入口と同じ関数を 1 回呼ぶ。設定が閉じている間は null（枠ごと出さない）。
 * cache の既定は、入口と同じ置き場所。頁と入口を何人が開いても、DB を引くのは 10 分（候補）に 1 回。
 */
export async function loadNoahOpenPain(env: { DB?: NoahPainDatabase; NOAH_OPEN_DATA?: string }, cache: NoahOpenPainCache = noahOpenPainShared, now: () => number = Date.now): Promise<NoahOpenPainView | null> {
  if (!noahOpenDataEnabled(env)) return null;
  const read = createNoahPainLedgerApi({ authenticate: () => Promise.reject(new Error('UNAUTHORIZED')), bucket: null, db: env.DB, openData: true, openCache: cache, now });
  // 相手は同じ関数で、通信はしない。住所は、入口が読む形にそろえるためだけの物。
  const response = await read(new Request(new URL(NOAH_OPEN_PAIN_URL, 'https://noah.internal')));
  return noahOpenPainView(response.ok ? await response.json() as NoahOpenPainAnswer : null);
}
