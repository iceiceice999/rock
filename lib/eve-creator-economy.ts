/**
 * Pure, presentation-ready arithmetic for the Eve creator-economy proposal.
 *
 * Inputs and outputs are whole JPY (or PAPER) amounts.  The functions do not
 * read a clock, persist anything, move money, or call a provider.  BigInt is
 * used only while calculating so that an unsafe intermediate cannot silently
 * turn into an unsafe Number result.
 */

export type Jpy = number;

export type ShareComparisonInput = {
  income: Jpy;
  offer: Jpy;
  rateBps: number;
  cap: Jpy | null;
  cost: Jpy;
};

export type ShareComparison = {
  key: string;
  name: string;
  creator: Jpy;
  gap: Jpy;
  fee: Jpy;
  net: Jpy;
};

export type PoolAllocationInput = {
  ec: Jpy;
  affiliate: Jpy;
  esim: Jpy;
  refunds: Jpy;
  production: Jpy;
  lines: Jpy;
  compute: Jpy;
  common: Jpy;
  reserve: Jpy;
  people: number;
  target: Jpy;
};

export type PoolAllocation = {
  total: Jpy;
  net: Jpy;
  available: Jpy;
  perPerson: Jpy;
  distributed: Jpy;
  remainder: Jpy;
  shortfall: Jpy;
};

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const ZERO = BigInt(0);
const BPS = BigInt(10_000);

function nonNegativeInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(`${field} must be a non-negative safe integer`);
  return value;
}

function safeNumber(value: bigint, field: string): number {
  if (value > MAX_SAFE || value < -MAX_SAFE)
    throw new RangeError(`${field} is outside the safe integer range`);
  return Number(value);
}

function safeDifference(left: number, right: number, field: string): number {
  return safeNumber(BigInt(left) - BigInt(right), field);
}

function safeSum(left: number, right: number, field: string): number {
  return safeNumber(BigInt(left) + BigInt(right), field);
}

function feeFor(amount: Jpy, rateBps: number, cap: Jpy | null): Jpy {
  let fee = (BigInt(amount) * BigInt(rateBps)) / BPS;
  fee = fee > BigInt(amount) ? BigInt(amount) : fee;
  if (cap !== null && fee > BigInt(cap)) fee = BigInt(cap);
  return safeNumber(fee, 'fee');
}

function checkedShareInput(input: ShareComparisonInput): void {
  nonNegativeInteger(input.income, 'income');
  nonNegativeInteger(input.offer, 'offer');
  nonNegativeInteger(input.rateBps, 'rateBps');
  if (input.rateBps > 10000) throw new RangeError('Rate exceeds 100%');
  if (input.cap !== null) nonNegativeInteger(input.cap, 'cap');
  nonNegativeInteger(input.cost, 'cost');
}

/**
 * Compare the five proposal rows in a stable order:
 * ordinary/support, optional agency, fixed subcontract, combined, license.
 *
 * `gap` is the signed income-minus-offer gap for fixed-price rows.  It is
 * intentionally allowed to be negative: a fixed offer can be made before a
 * sale exists, so the comparison must expose that risk.  `net` is the
 * company-side amount after the supplied cost and may also be negative.
 */
export function compareShares(input: ShareComparisonInput): ShareComparison[] {
  checkedShareInput(input);

  const { income, offer, rateBps, cap, cost } = input;
  const agencyFee = feeFor(income, rateBps, cap);
  const combinedFee = feeFor(offer, rateBps, cap);
  const gap = income - offer;

  return [
    {
      key: 'ordinary-support',
      name: 'ordinary/support',
      creator: income,
      gap: 0,
      fee: 0,
      net: cost === 0 ? 0 : -cost,
    },
    {
      key: 'agency',
      name: 'agency',
      creator: income - agencyFee,
      gap: 0,
      fee: agencyFee,
      net: safeDifference(agencyFee, cost, 'agency net'),
    },
    {
      key: 'fixed',
      name: 'fixed subcontract',
      creator: offer,
      gap,
      fee: 0,
      net: safeDifference(gap, cost, 'fixed net'),
    },
    {
      key: 'combined',
      name: 'combined comparison',
      creator: Math.max(0, offer - combinedFee),
      gap,
      fee: combinedFee,
      net: safeDifference(safeSum(gap, combinedFee, 'combined gross'), cost, 'combined net'),
    },
    {
      key: 'license',
      name: '100% licensed fee',
      creator: income,
      gap: 0,
      fee: 0,
      net: cost === 0 ? 0 : -cost,
    },
  ];
}

function checkedPoolInput(input: PoolAllocationInput): void {
  for (const field of [
    'ec',
    'affiliate',
    'esim',
    'refunds',
    'production',
    'lines',
    'compute',
    'common',
    'reserve',
    'target',
  ] as const)
    nonNegativeInteger(input[field], field);
  nonNegativeInteger(input.people, 'people');
}

/**
 * Pool only company-side EC, affiliate, and eSIM income.  Costs and refunds
 * are deducted before allocation.  A negative `net` is retained for evidence,
 * while `available` floors at zero so this function can never overcommit a
 * payout.  A non-divisible remainder stays in the pool; it is not assigned to
 * a person.
 */
export function allocatePool(input: PoolAllocationInput): PoolAllocation {
  checkedPoolInput(input);

  const totalBig = BigInt(input.ec) + BigInt(input.affiliate) + BigInt(input.esim);
  const netBig =
    totalBig -
    BigInt(input.refunds) -
    BigInt(input.production) -
    BigInt(input.lines) -
    BigInt(input.compute) -
    BigInt(input.common) -
    BigInt(input.reserve);
  const availableBig = netBig > ZERO ? netBig : ZERO;
  const total = safeNumber(totalBig, 'total');
  const net = safeNumber(netBig, 'net');
  const available = safeNumber(availableBig, 'available');

  if (input.people === 0)
    return {
      total,
      net,
      available,
      perPerson: 0,
      distributed: 0,
      remainder: available,
      shortfall: 0,
    };

  const peopleBig = BigInt(input.people);
  const targetBig = BigInt(input.target);
  const targetTotalBig = targetBig * peopleBig;
  const perPersonBig =
    targetBig < availableBig / peopleBig ? targetBig : availableBig / peopleBig;
  const distributedBig = perPersonBig * peopleBig;
  const remainderBig = availableBig - distributedBig;
  // Shortfall describes the amount by which the available pool misses the
  // desired total.  Remainder is kept separate because it is available money
  // that cannot be assigned without breaking the equal-per-person rule.
  const shortfallBig =
    targetTotalBig > availableBig ? targetTotalBig - availableBig : ZERO;

  return {
    total,
    net,
    available,
    perPerson: safeNumber(perPersonBig, 'perPerson'),
    distributed: safeNumber(distributedBig, 'distributed'),
    remainder: safeNumber(remainderBig, 'remainder'),
    shortfall: safeNumber(shortfallBig, 'shortfall'),
  };
}
