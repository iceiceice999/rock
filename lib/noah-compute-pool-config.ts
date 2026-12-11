import { readOwnerScope } from './owner-intent.ts';

// Every number here is a candidate. The owner decides the launch values
// (docs/noah/compute-pool-design.md, chapter 8). Code never derives prices from them.
export type PoolConfig = {
  cohort: string;
  /** false while draining: no new requests, devices or leases; open work expires and refunds. */
  accepting: boolean;
  /** Company work is a separate closed-by-default intake and claim lane. */
  companyEnabled: boolean;
  companyMintDaily: number;
  companyBacklogMax: number;
  /** Optional allowlist of owner scopes for staged trials. null = every signed-in account. */
  owners: readonly string[] | null;
  starterPoints: number;
  monthlyPoints: number;
  starterDays: number;
  earnedDays: number;
  giftMin: number;
  giftMaxPerGift: number;
  giftMonthlyCap: number;
  giftCodeMs: number;
  tankMin: number;
  tankMonthlyCap: number;
  tankNeedBelow: number;
  replication: number;
  trustAfter: number;
  auditRate: number;
  spotRate: number;
  canaryRate: number;
  newHostCanaries: number;
  canaryReward: number;
  mintDailyCap: number;
  leaseMs: number;
  maxLeaseMs: number;
  jobTtlMs: number;
  soloRefereeMs: number;
  maxRunsPerLot: number;
  claimMax: number;
  quarantineMs: number;
  resultRetentionMs: number;
  maxLotsPerJob: number;
  maxDevices: number;
  idleDeviceMs: number;
  submitPerMinute: number;
};

const DAY = 24 * 60 * 60_000;
export const POOL_DEFAULTS: Omit<PoolConfig, 'cohort' | 'owners'> =
  Object.freeze({
    accepting: true,
    companyEnabled: false,
    companyMintDaily: 0,
    companyBacklogMax: 0,
    starterPoints: 0,
    monthlyPoints: 0,
    starterDays: 60,
    earnedDays: 180,
    giftMin: 10,
    giftMaxPerGift: 1000,
    giftMonthlyCap: 3000,
    giftCodeMs: 3 * DAY,
    tankMin: 10,
    tankMonthlyCap: 300,
    tankNeedBelow: 100,
    replication: 2,
    trustAfter: 10,
    auditRate: 0.1,
    spotRate: 0.02,
    canaryRate: 0.05,
    newHostCanaries: 2,
    canaryReward: 10,
    mintDailyCap: 20_000,
    leaseMs: 60_000,
    maxLeaseMs: 5 * 60_000,
    jobTtlMs: 30 * 60_000,
    soloRefereeMs: 45_000,
    maxRunsPerLot: 5,
    claimMax: 4,
    quarantineMs: DAY,
    resultRetentionMs: 30 * DAY,
    maxLotsPerJob: 100,
    maxDevices: 8,
    idleDeviceMs: 7 * DAY,
    submitPerMinute: 30,
  });

export const POOL_SYSTEM = Object.freeze({
  company: 'pool:company',
  tank: 'pool:tank',
  escrow: 'pool:escrow',
  treasury: 'pool:treasury',
  canary: 'pool:canary',
});
// Far enough that system lots never expire; inside the safe integer range.
export const POOL_FOREVER = Date.UTC(9999, 0, 1);

function points(value: unknown, max?: number): number | null {
  if (value === undefined) return 0;
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,8})$/.test(value))
    return null;
  const n = Number(value);
  return max === undefined || n <= max ? n : null;
}

/**
 * Closed unless NOAH_COMPUTE_POOL is exactly "on" or "drain". Malformed settings also
 * close it. "drain" keeps the books running (status, cancel, gifts, tank, upkeep and
 * refunds) but takes no new requests, devices or leases.
 */
export function readPoolConfig(
  env: Record<string, unknown>,
  overrides: Partial<PoolConfig> = {},
): PoolConfig | null {
  const mode = env.NOAH_COMPUTE_POOL;
  if (mode !== 'on' && mode !== 'drain') return null;
  const cohort = env.NOAH_COMPUTE_POOL_COHORT ?? 'main';
  if (typeof cohort !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(cohort))
    return null;
  let owners: string[] | null = null;
  const raw = env.NOAH_COMPUTE_POOL_OWNER_SCOPES;
  if (raw !== undefined) {
    if (typeof raw !== 'string') return null;
    owners = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      !owners.length ||
      owners.length > 2000 ||
      !owners.every(readOwnerScope) ||
      new Set(owners).size !== owners.length
    )
      return null;
  }
  const starterPoints = points(env.NOAH_COMPUTE_POOL_STARTER_POINTS, 100_000);
  const monthlyPoints = points(env.NOAH_COMPUTE_POOL_MONTHLY_POINTS, 1_000_000);
  if (starterPoints === null || monthlyPoints === null) return null;
  const companyMintDaily = points(env.NOAH_COMPUTE_POOL_COMPANY_MINT_DAILY),
    companyBacklogMax = points(env.NOAH_COMPUTE_POOL_COMPANY_BACKLOG_MAX),
    companyValuesValid =
      companyMintDaily !== null && companyBacklogMax !== null;
  return {
    ...POOL_DEFAULTS,
    accepting: mode === 'on',
    companyEnabled:
      mode === 'on' &&
      env.NOAH_COMPUTE_POOL_COMPANY === 'on' &&
      companyValuesValid,
    cohort,
    owners,
    starterPoints,
    monthlyPoints,
    companyMintDaily: companyMintDaily ?? 0,
    companyBacklogMax: companyBacklogMax ?? 0,
    ...overrides,
  };
}

export function poolAdmits(config: PoolConfig, owner: string) {
  return !config.owners || config.owners.includes(owner);
}

// The business month is the Japan calendar month (UTC+9, no daylight saving).
const JST = 9 * 60 * 60_000;
export function jstMonthStart(now: number, plusMonths = 0) {
  const local = new Date(now + JST);
  return (
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + plusMonths, 1) - JST
  );
}
/** First instant after the month that is `plusMonths` after the current one. */
export function jstMonthEnd(now: number, plusMonths = 0) {
  return jstMonthStart(now, plusMonths + 1);
}
export function jstDayKey(now: number) {
  return new Date(now + JST).toISOString().slice(0, 10);
}
export function jstMonthKey(now: number) {
  return new Date(now + JST).toISOString().slice(0, 7);
}
