/**
 * 掲載中の Agent の詳細を、予測市場の詳細の並びで出す時の、通信しない式（task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 5.2）。
 * 入口 GET /api/noah/point-market の返事から、画面の形（月の札・行・凡例・軸・24 時間の差・値段の字・口数から支払いと受け取り・取引のボタンの状態）を作る。
 */
import { pointMarketProbability, pointMarketQuote, pointMarketUnitPrice, type PointMarketPoint, type PointMarketSide } from './noah-point-market.ts';

export type MarketSide = PointMarketSide;
export type MarketAction = 'buy' | 'sell';
export type MarketOutcome = 'yes' | 'no' | 'void' | null;
export type MarketActivity = { side: MarketSide; quantity: number; costMilli: number; placedAt: number };
export type MarketItem = {
  month: string; closesAt: number; resolvesAt: number; outcome: MarketOutcome; open: boolean;
  yes: number; no: number; revision: number; heldYes: number; heldNo: number; threshold: number;
  opensAt?: number; orders?: number; volumeMilli?: number; history?: PointMarketPoint[];
  holders?: { yes: number[]; no: number[] }; activity?: MarketActivity[];
};
export type MarketRelated = { agentRef: string; name: string; yes: number; no: number };
/** 予測の賞の 1 行（作業票 287）。設定 NOAH_FORECAST_PRIZES が閉じている時、入口は返さない。 */
export type MarketPrizeLine = { month: string; provisional: boolean; rank: number | null; first: { neurons: number; eggTickets: number } };
/** 予測の賞の上位（GET ?prizes=YYYY-MM の top。持ち主の印は無い）。 */
export type MarketPrizeTop = { rank: number; gainMilli: number; neurons: number; eggTickets: number };
export type MarketView = { ownerScope: string | null; canTrade: boolean; availableMilli: number | null; markets: MarketItem[]; related?: MarketRelated[]; prizes?: MarketPrizeLine; /** 試算の評価額を出してよい時だけ true（作業票 274 の 1.3）。 */ worth?: true };

/** 1 口は、当たると 1,000 ミリポイント（lib/noah-point-market-api.ts の balance の式）。注文は 1 回に 100 口まで（parseTrade）。 */
export const MARKET_UNIT_MILLI = 1000;
export const MARKET_MAX_UNITS = 100;
/** 線の色（設計書 2.4。上から順）。 */
export const MARKET_LINE_COLORS = ['#87bfff', '#4378ff', '#fdc503', '#ff7f0e'] as const;
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** 期間のタブ（設計書 2.4）。390 px の時は 6h を出さず、「全て」を「最大」と呼ぶ（画面の側）。 */
export const MARKET_RANGES = [
  { id: '1h', label: '1時間', ms: HOUR },
  { id: '6h', label: '6時間', ms: 6 * HOUR },
  { id: '1d', label: '1日', ms: DAY },
  { id: '1w', label: '1週', ms: 7 * DAY },
  { id: '1m', label: '1ヶ月', ms: 30 * DAY },
  { id: 'all', label: '全て', ms: Infinity },
] as const;
export type MarketRange = (typeof MARKET_RANGES)[number]['id'];

/** ポイントの字。ミリポイントを、小数 3 桁まで（末尾の 0 は消す）で「0.767 pt」。 */
export function marketPointsText(milli: number) {
  const fixed = (Math.abs(milli) / MARKET_UNIT_MILLI).toFixed(3).replace(/\.?0+$/u, '');
  return `${milli < 0 ? '-' : ''}${fixed} pt`;
}

/** 量の字の元（ポイント。小数 3 桁まで）。 */
export function marketPointsNumber(milli: number) {
  return Number((milli / MARKET_UNIT_MILLI).toFixed(3));
}

/** 「はい」の確率（0〜1）。 */
export function marketProbability(market: Pick<MarketItem, 'yes' | 'no'>) {
  return pointMarketProbability(market.yes, market.no);
}

/** 確率の % の字（整数）。 */
export function marketPercent(p: number) {
  return Math.round(Math.min(1, Math.max(0, p)) * 100);
}

/** 1 口の値段（ミリポイント）。購入は今 1 口買う時に払う額、売却は今 1 口売る時に戻る額。 */
export function marketUnitPrice(market: Pick<MarketItem, 'yes' | 'no'>, side: MarketSide, action: MarketAction = 'buy') {
  return pointMarketUnitPrice(market.yes, market.no, side, action);
}

/** ある時刻の確率（その時刻より前の最後の点。点が無ければ 0.5）。 */
export function marketProbabilityAt(history: readonly PointMarketPoint[], at: number) {
  let p = history[0]?.p ?? 0.5;
  for (const point of history) { if (point.t > at) break; p = point.p; }
  return p;
}

/**
 * 24 時間前の確率との差（% の整数）。注文が無い市場・差が 0 の時は null（設計書 2.5「変わりが無い時は出さない」）。
 */
export function marketChange24h(market: Pick<MarketItem, 'yes' | 'no' | 'orders' | 'history'>, now: number): { direction: 'up' | 'down'; points: number } | null {
  if (!market.orders || !market.history?.length) return null;
  const diff = marketPercent(marketProbability(market)) - marketPercent(marketProbabilityAt(market.history, now - DAY));
  if (diff === 0) return null;
  return { direction: diff > 0 ? 'up' : 'down', points: Math.abs(diff) };
}

/** 期間で履歴を切る。切った所の確率の点を先頭に足し、線が左端から始まるようにする。 */
export function marketSliceHistory(history: readonly PointMarketPoint[], range: MarketRange, now: number): PointMarketPoint[] {
  const span = MARKET_RANGES.find((item) => item.id === range)?.ms ?? Infinity;
  if (!Number.isFinite(span) || history.length === 0) return [...history];
  const end = Math.max(now, history[history.length - 1].t), from = end - span;
  if (history[0].t >= from) return [...history];
  const inside = history.filter((point) => point.t > from);
  return [{ t: from, p: marketProbabilityAt(history, from) }, ...inside, ...(inside.length ? [] : [{ t: end, p: history[history.length - 1].p }])];
}

/** 縦の軸の目盛り（0〜1）。20% ごと。上の端は、データの最大より 1 段上（最低でも 80%、最大で 100%）。 */
export function marketAxisTicks(maxP: number) {
  const top = Math.min(1, Math.max(0.8, (Math.floor(Math.max(0, maxP) / 0.2 + 1e-9) + 1) * 0.2));
  const ticks: number[] = [];
  for (let n = 0; n * 0.2 <= top + 1e-9; n++) ticks.push(Math.round(n * 20) / 100);
  return ticks;
}

/** 横の軸の目盛り（時刻）。等間隔に count 個（両端を含まない内側）。 */
export function marketTimeTicks(start: number, end: number, count = 4) {
  if (!(end > start)) return [];
  return Array.from({ length: count }, (_, n) => Math.round(start + ((n + 0.5) * (end - start)) / count));
}

/** 単調な 3 次の曲線（線が点の間で行き過ぎない形）を、SVG の path の d にする。 */
export function marketLinePath(points: readonly { x: number; y: number }[]) {
  const n = points.length;
  if (n === 0) return '';
  const r = (value: number) => Math.round(value * 100) / 100;
  if (n === 1) return `M${r(points[0].x)},${r(points[0].y)}`;
  const slopes: number[] = [], tangents: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    slopes.push(dx === 0 ? 0 : (points[i + 1].y - points[i].y) / dx);
  }
  tangents.push(slopes[0]);
  for (let i = 1; i < n - 1; i++) tangents.push(slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2);
  tangents.push(slopes[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) { tangents[i] = 0; tangents[i + 1] = 0; continue; }
    const a = tangents[i] / slopes[i], b = tangents[i + 1] / slopes[i], h = a * a + b * b;
    if (h > 9) { const s = 3 / Math.sqrt(h); tangents[i] = s * a * slopes[i]; tangents[i + 1] = s * b * slopes[i]; }
  }
  let d = `M${r(points[0].x)},${r(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i], q = points[i + 1], dx = (q.x - p.x) / 3;
    d += `C${r(p.x + dx)},${r(p.y + dx * tangents[i])},${r(q.x - dx)},${r(q.y - dx * tangents[i + 1])},${r(q.x)},${r(q.y)}`;
  }
  return d;
}

/** 月の札の列: 受付中と答え合わせ待ちの月（新しい順）と、結果の出た月（「過去 ▾」の中）。 */
export function marketChips(markets: readonly MarketItem[]) {
  const sorted = [...markets].sort((a, b) => b.month.localeCompare(a.month));
  return { current: sorted.filter((market) => !market.outcome), past: sorted.filter((market) => !!market.outcome) };
}

/** 最初に選ぶ月: 受付中の一番近い月、無ければ答え合わせ待ち、無ければ一番新しい月。 */
export function marketDefaultMonth(markets: readonly MarketItem[]) {
  const sorted = [...markets].sort((a, b) => a.month.localeCompare(b.month));
  return (sorted.find((market) => market.open) ?? [...sorted].reverse().find((market) => !market.outcome) ?? sorted[sorted.length - 1])?.month ?? null;
}

/** 口数から、支払い（購入）か受け取りの見込み（売却）と、当たった時の受け取り。 */
export function marketTicketAmounts(market: Pick<MarketItem, 'yes' | 'no'>, side: MarketSide, action: MarketAction, units: number) {
  if (!Number.isInteger(units) || units < 1 || units > MARKET_MAX_UNITS) return null;
  const costMilli = pointMarketQuote(market.yes, market.no, side, action === 'buy' ? units : -units);
  return { costMilli, payMilli: action === 'buy' ? costMilli : 0, receiveMilli: action === 'sell' ? -costMilli : 0, payoutMilli: action === 'buy' ? units * MARKET_UNIT_MILLI : 0 };
}

/** 「最大」の口数。購入は 100 口と使えるポイントで買える口数の小さい方、売却は持っている口数（100 まで）。 */
export function marketMaxUnits(market: Pick<MarketItem, 'yes' | 'no' | 'heldYes' | 'heldNo'>, side: MarketSide, action: MarketAction, availableMilli: number | null) {
  if (action === 'sell') return Math.max(0, Math.min(MARKET_MAX_UNITS, side === 'yes' ? market.heldYes : market.heldNo));
  if (availableMilli === null) return MARKET_MAX_UNITS;
  let low = 0, high = MARKET_MAX_UNITS;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (pointMarketQuote(market.yes, market.no, side, mid) <= availableMilli) low = mid; else high = mid - 1;
  }
  return low;
}

export type MarketTicketState =
  | { kind: 'loading'; label: '読み込み中…'; enabled: false }
  | { kind: 'empty'; label: 'まだ市場がありません'; enabled: false }
  | { kind: 'retry'; label: '同じ注文の結果を確認'; enabled: true }
  | { kind: 'closed'; outcome: MarketOutcome; label: '結果: はい' | '結果: いいえ' | '無効・精算済み' | '答え合わせを待っています'; enabled: false }
  | { kind: 'signin'; label: '取引'; enabled: false }
  | { kind: 'related'; label: '取引'; enabled: false }
  | { kind: 'units'; label: '取引'; enabled: false }
  | { kind: 'points'; label: 'ポイントが足りません'; enabled: false }
  | { kind: 'held'; label: '持っている口数より多いです'; enabled: false }
  | { kind: 'ready'; label: '取引'; enabled: true };

/**
 * 取引のボタンの字と押せるか（設計書 5.3 の表）。上から順に当てはめる。
 * 送った後に返事が届かなかった注文（retry）は、市場の今の状態より先に見る（同じ注文の ID で、結果を確かめるため）。
 */
export function marketTicketState(input: {
  loading: boolean; view: MarketView | null; market: MarketItem | null; side: MarketSide; action: MarketAction; units: number; retry: boolean;
}): MarketTicketState {
  const { loading, view, market, side, action, units, retry } = input;
  if (loading && !view) return { kind: 'loading', label: '読み込み中…', enabled: false };
  if (!view || view.markets.length === 0 || !market) return { kind: 'empty', label: 'まだ市場がありません', enabled: false };
  if (retry) return { kind: 'retry', label: '同じ注文の結果を確認', enabled: true };
  if (!market.open) {
    const label = market.outcome === 'yes' ? '結果: はい' : market.outcome === 'no' ? '結果: いいえ' : market.outcome === 'void' ? '無効・精算済み' : '答え合わせを待っています';
    return { kind: 'closed', outcome: market.outcome, label, enabled: false };
  }
  if (!view.ownerScope) return { kind: 'signin', label: '取引', enabled: false };
  if (!view.canTrade) return { kind: 'related', label: '取引', enabled: false };
  const amounts = marketTicketAmounts(market, side, action, units);
  if (!amounts) return { kind: 'units', label: '取引', enabled: false };
  if (action === 'sell' && units > (side === 'yes' ? market.heldYes : market.heldNo)) return { kind: 'held', label: '持っている口数より多いです', enabled: false };
  if (action === 'buy' && amounts.payMilli > (view.availableMilli ?? 0)) return { kind: 'points', label: 'ポイントが足りません', enabled: false };
  return { kind: 'ready', label: '取引', enabled: true };
}

/** 結果の出た月の字（「はい」「いいえ」「無効」）。 */
export function marketOutcomeLabel(outcome: MarketOutcome) {
  return outcome === 'yes' ? 'はい' : outcome === 'no' ? 'いいえ' : outcome === 'void' ? '無効' : null;
}
