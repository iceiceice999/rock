import { pointMarketProbability } from './noah-point-market.ts';

export const POINT_MARKET_BURST_MS = 120_000;
export const POINT_MARKET_PAUSE_MS = 15 * 60_000;

type Flow = { yes: number; no: number };
export type RecentPointFlow = Flow & { scope: string; volume: number };

export function detectPointMarketBurst(position: Flow, recent: readonly RecentPointFlow[], candidate: RecentPointFlow) {
  const before = recent.reduce((total, row) => ({ yes: total.yes - row.yes, no: total.no - row.no }), position);
  const movement = pointMarketProbability(position.yes + candidate.yes, position.no + candidate.no)
    - pointMarketProbability(before.yes, before.no);
  const movementBps = Math.round(Math.abs(movement) * 10000);
  const direction = Math.sign(candidate.yes - candidate.no);
  if (movementBps < 2000 || Math.sign(movement) !== direction) return null;

  const flows = new Map<string, number>();
  for (const order of [...recent, candidate]) {
    flows.set(order.scope, (flows.get(order.scope) ?? 0) + direction * (order.yes - order.no));
  }
  const alignedAccounts = [...flows.values()].filter((flow) => flow >= 10).length;
  const volume = recent.reduce((sum, row) => sum + row.volume, candidate.volume);
  const net = [...flows.values()].reduce((sum, flow) => sum + flow, 0);
  return alignedAccounts >= 3 && net * 5 >= volume * 4 ? { movementBps, alignedAccounts } : null;
}
