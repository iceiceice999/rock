/** 市場の答えの線（その月に仕事を完了した利用者の人数）と、最初に受け取るポイント（ミリ）。入口と画面のルールの文が同じ値を使う（task 276 の 5.4）。 */
export const POINT_MARKET_MIN_PEOPLE = 20;
export const POINT_MARKET_GRANT_MILLI = 1_000_000;

const LIQUIDITY = 100;

function logCost(yes: number, no: number) {
  const high = Math.max(yes, no);
  return high + LIQUIDITY * Math.log1p(Math.exp(-Math.abs(yes - no) / LIQUIDITY));
}

export function pointMarketQuote(yes: number, no: number, side: 'yes' | 'no', quantity: number) {
  const after = side === 'yes' ? logCost(yes + quantity, no) : logCost(yes, no + quantity);
  // Cost is positive for purchases and negative for sales. Round in the same direction for both.
  return Math.ceil(1000 * (after - logCost(yes, no)));
}

export function pointMarketProbability(yes: number, no: number) {
  return 1 / (1 + Math.exp((no - yes) / LIQUIDITY));
}

export type PointMarketSide = 'yes' | 'no';
export type PointMarketLine = { side: PointMarketSide; quantity: number; placedAt: number };
export type PointMarketPoint = { t: number; p: number };

/**
 * 1 口の値段（ミリポイント）。購入は今 1 口買う時に払う額、売却は今 1 口売る時に戻る額（task 276 の 5.1）。
 */
export function pointMarketUnitPrice(yes: number, no: number, side: PointMarketSide, action: 'buy' | 'sell' = 'buy') {
  return action === 'buy' ? pointMarketQuote(yes, no, side, 1) : -pointMarketQuote(yes, no, side, -1);
}

/**
 * 「はい」の確率の履歴（task 276 の 5.1）。最初の点は開いた時の 0.5。注文ごとに 1 点。最後に endAt で同じ確率の点。
 * orders は古い順に並べて渡す。点が limit を超える時は、時間で等間隔の区切りごとに最後の点だけ残す（最初と最後の点は必ず残す）。
 */
export function pointMarketHistory(opensAt: number, orders: readonly PointMarketLine[], endAt: number, limit = 400): PointMarketPoint[] {
  let yes = 0, no = 0;
  const points: PointMarketPoint[] = [{ t: opensAt, p: 0.5 }];
  for (const order of orders) {
    if (order.side === 'yes') yes += order.quantity; else no += order.quantity;
    points.push({ t: order.placedAt, p: pointMarketProbability(yes, no) });
  }
  const last = points[points.length - 1];
  points.push({ t: Math.max(endAt, last.t), p: last.p });
  return thinPointMarketHistory(points, limit);
}

function thinPointMarketHistory(points: PointMarketPoint[], limit: number) {
  const size = Math.max(3, Math.floor(limit));
  if (points.length <= size) return points;
  const first = points[0], last = points[points.length - 1], buckets = size - 2, span = last.t - first.t;
  const kept = new Map<number, PointMarketPoint>();
  for (const point of points.slice(1, -1)) {
    const index = span > 0 ? Math.min(buckets - 1, Math.max(0, Math.floor(((point.t - first.t) / span) * buckets))) : buckets - 1;
    kept.set(index, point);
  }
  return [first, ...[...kept.entries()].sort((a, b) => a[0] - b[0]).map(([, point]) => point), last];
}

/** 持ち主ごとの口数の合計（0 より大きい物）を、多い順に limit 個まで。持ち主の印は返さない（task 276 の 5.1）。 */
export function pointMarketHolders(orders: readonly (PointMarketLine & { owner: string })[], limit = 10) {
  const totals = { yes: new Map<string, number>(), no: new Map<string, number>() };
  for (const order of orders) totals[order.side].set(order.owner, (totals[order.side].get(order.owner) ?? 0) + order.quantity);
  const top = (held: Map<string, number>) => [...held.values()].filter((n) => n > 0).sort((a, b) => b - a).slice(0, limit);
  return { yes: top(totals.yes), no: top(totals.no) };
}

// Full order stream, before the chart's 400-point reduction. Do not infer inactive days.
export function marketDaily(orders: readonly PointMarketLine[]) {
  const days = new Map<string, { date: string; percent: number; units: number }>();
  let yes = 0, no = 0;
  for (const order of orders) {
    if (order.side === 'yes') yes += order.quantity;
    else no += order.quantity;
    const date = new Date(order.placedAt + 9 * 3600000).toISOString().slice(0, 10);
    days.set(date, { date, percent: 100 * pointMarketProbability(yes, no),
      units: (days.get(date)?.units ?? 0) + Math.abs(order.quantity) });
  }
  return [...days.values()];
}
