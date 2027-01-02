import type { PoolAllocationInput } from './eve-creator-economy.ts';

export const streams = ['ec', 'affiliate', 'esim'] as const;
export const costs = ['refunds', 'production', 'lines', 'compute'] as const;

type Stream = typeof streams[number];
type Cost = typeof costs[number];

export type Assignments = Partial<Record<Cost, Partial<Record<Stream, number>>>>;

export type BusinessMixRow = {
  key: Stream;
  amount: number;
  shareBps: number | null;
  assigned: number;
  remaining: number;
  marginBps: number | null;
};

export type BusinessMix = {
  rows: Array<BusinessMixRow>;
  unassigned: number;
  byCost: Record<Cost, number>;
};

const MAX_AMOUNT = 999_999_999;
const BPS = BigInt(10_000);
const ZERO = BigInt(0);

const poolFields = [
  'ec',
  'affiliate',
  'esim',
  'refunds',
  'production',
  'lines',
  'compute',
  'common',
  'reserve',
  'people',
  'target',
] as const satisfies ReadonlyArray<keyof PoolAllocationInput>;

function invalid(field: string): never {
  throw new RangeError(`${field} must be an integer from 0 to ${MAX_AMOUNT}`);
}

function checkedAmount(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT)
    return invalid(field);
  return value;
}

function checkedRecord(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new RangeError(`${field} must be an object`);
  return value as Record<string, unknown>;
}

function checkedKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new RangeError(`${field}.${key} is not supported`);
  }
}

function checkedPool(input: PoolAllocationInput): void {
  const record = checkedRecord(input, 'pool');
  checkedKeys(record, poolFields, 'pool');
  for (const field of poolFields) {
    if (!Object.hasOwn(record, field)) throw new RangeError(`pool.${field} is required`);
    checkedAmount(record[field], `pool.${field}`);
  }
}

function checkedAssignments(assign: Assignments): Record<string, unknown> {
  const record = checkedRecord(assign, 'assign');
  checkedKeys(record, costs, 'assign');
  for (const cost of Object.keys(record)) {
    const entry = checkedRecord(record[cost], `assign.${cost}`);
    checkedKeys(entry, streams, `assign.${cost}`);
    for (const stream of Object.keys(entry)) checkedAmount(entry[stream], `assign.${cost}.${stream}`);
  }
  return record;
}

function toSafeNumber(value: bigint, field: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError(`${field} is outside the safe integer range`);
  return number;
}

function roundBps(numerator: number, denominator: number): number {
  const value = BigInt(numerator) * BPS;
  const sign = value < ZERO ? BigInt(-1) : BigInt(1);
  const absolute = value < ZERO ? -value : value;
  const divisor = BigInt(denominator);
  let quotient = absolute / divisor;
  if ((absolute % divisor) * BigInt(2) >= divisor) quotient += BigInt(1);
  return toSafeNumber(sign * quotient, 'basis points');
}

function largestRemainderShares(amounts: readonly number[], total: number): number[] {
  const totalBig = BigInt(total);
  const shares: number[] = [];
  const remainders: Array<{ index: number; value: bigint }> = [];
  let assigned = ZERO;

  amounts.forEach((amount, index) => {
    const product = BigInt(amount) * BPS;
    const share = product / totalBig;
    shares.push(toSafeNumber(share, 'share'));
    assigned += share;
    remainders.push({ index, value: product % totalBig });
  });

  const remaining = Number(BPS - assigned);
  remainders.sort((left, right) => {
    if (left.value === right.value) return left.index - right.index;
    return left.value > right.value ? -1 : 1;
  });
  for (let index = 0; index < remaining; index += 1) shares[remainders[index].index] += 1;
  return shares;
}

export function businessMix(pool: PoolAllocationInput, assign: Assignments): BusinessMix {
  checkedPool(pool);
  const assignmentRecord = checkedAssignments(assign);
  const amounts = streams.map(stream => pool[stream]);
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const shares = total === 0 ? amounts.map(() => null) : largestRemainderShares(amounts, total);
  const assignedByStream = Object.fromEntries(streams.map(stream => [stream, 0])) as Record<Stream, number>;
  const byCost = {} as Record<Cost, number>;
  let unassigned = 0;

  for (const cost of costs) {
    const entry = (assignmentRecord[cost] ?? {}) as Record<string, unknown>;
    let assignedForCost = 0;
    for (const stream of streams) {
      const amount = entry[stream] === undefined ? 0 : checkedAmount(entry[stream], `assign.${cost}.${stream}`);
      assignedForCost += amount;
      assignedByStream[stream] += amount;
    }
    if (assignedForCost > pool[cost]) throw new RangeError(`assign.${cost} exceeds pool.${cost}`);
    const remaining = pool[cost] - assignedForCost;
    byCost[cost] = remaining;
    unassigned += remaining;
  }

  const rows = streams.map((key, index) => {
    const amount = pool[key];
    const assigned = assignedByStream[key];
    const remaining = amount - assigned;
    return {
      key,
      amount,
      shareBps: shares[index],
      assigned,
      remaining,
      marginBps: amount === 0 ? null : roundBps(remaining, amount),
    };
  });

  return { rows, unassigned, byCost };
}

export function renewalBps(due: number, paid: number): number | null {
  checkedAmount(due, 'due');
  checkedAmount(paid, 'paid');
  if (paid > due) throw new RangeError('paid cannot exceed due');
  if (due === 0) return null;
  return roundBps(paid, due);
}

export function perAccepted(accepted: number, cost: number, minutes: number): { yen: number; minutes: number } | null {
  checkedAmount(accepted, 'accepted');
  checkedAmount(cost, 'cost');
  checkedAmount(minutes, 'minutes');
  if (accepted === 0) return null;
  return { yen: cost / accepted, minutes: minutes / accepted };
}
