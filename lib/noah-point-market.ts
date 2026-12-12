export const POINT_MARKET_FIRST_COMPLETIONS = 1;
export const POINT_MARKET_MONTHLY_COMPLETIONS = 20;
export const POINT_MARKET_POSITION_LIMIT = 100;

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
