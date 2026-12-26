/** アキラ決済の帳簿の計算。保存・通信を行わない。 */
import { NoahAgentError } from './noah-agent-upload.ts';
import type { OperatorRevenueKind } from './noah-fee-policy.ts';
import {
  AKIRA_BPS_DENOMINATOR, AKIRA_LINEAGE_GENERATIONS, AKIRA_MAX_AMOUNT_MINOR, isAkiraBrokerTiers,
  type AkiraBrokerTier, type AkiraPayoutBearer, type AkiraPspBearer,
} from './noah-akira-config.ts';

export const AKIRA_REALMS = ['test', 'live'] as const;
export const AKIRA_LINE_KINDS = ['purchase', 'agent_usage', 'cloud_usage', 'plan', 'broker_fee'] as const;
export const AKIRA_ENTRY_KINDS = [
  'statement_hold', 'statement_paid', 'statement_void', 'refund',
  'payout_hold', 'payout_paid', 'payout_failed',
  'dispute_open', 'dispute_won', 'dispute_lost', 'title_done', 'title_cancel', 'credit', 'adjust',
] as const;
export const AKIRA_MOVE_KINDS = [
  'card_in', 'offset_hold', 'offset_apply', 'offset_release',
  'sale', 'market_take', 'plan', 'cloud_usage', 'broker_fee', 'psp_share', 'psp_fee',
  'refund_sale', 'refund_take', 'refund_out',
  'payout_hold', 'payout_out', 'payout_share', 'payout_release', 'payout_fee',
  'dispute_hold', 'dispute_release', 'dispute_out', 'dispute_fee', 'title_release', 'credit', 'adjust',
] as const;
export const AKIRA_STATEMENT_CAUSES = ['instant', 'threshold', 'month'] as const;
export const AKIRA_RAILS = ['akira_test', 'stripe_card', 'stripe_bank', 'stripe_connect', 'bank_manual'] as const;

export type AkiraRealm = (typeof AKIRA_REALMS)[number];
export type AkiraLineKind = (typeof AKIRA_LINE_KINDS)[number];
export type AkiraEntryKind = (typeof AKIRA_ENTRY_KINDS)[number];
export type AkiraMoveKind = (typeof AKIRA_MOVE_KINDS)[number];
export type AkiraStatementCause = (typeof AKIRA_STATEMENT_CAUSES)[number];
export type AkiraRail = (typeof AKIRA_RAILS)[number];
/**
 * 行の種類ごとの、会社が受け取る名目（R-noah-fees-02）。null は、会社が受け取ってはいけない種類。
 * - purchase: 作者のいない行（会社の製品）だけが、会社の代金になる。作者のいる行の会社の取り分は 0（R-noah-fees-01）。
 * - plan: eSIM の月額（docs/noah/akira-payment-design.md の 4.2「月額は eSIM」と 16 章の問 13）。DB の種類の名前は plan のまま。
 * - agent_usage: 使った人から、作った人へ渡る代金。会社の取り分は 0 なので、作者のいる行だけを入口で受ける（R-noah-fees-01）。
 * - cloud_usage: 会社へのクラウド代。2026-12-21 の決定で請求しない。前に書いた行と、計算の関数・試験は残す。
 */
export const AKIRA_LINE_REVENUE = Object.freeze({
  purchase: 'product_price',
  plan: 'esim_fee',
  broker_fee: 'title_sale_fee',
  agent_usage: null,
  cloud_usage: null,
} as const satisfies Record<AkiraLineKind, OperatorRevenueKind | null>);

export const AKIRA_CHARGE_CLOSED = 'この請求は、2026-12-21 の決定で使わない事になりました。会社は、日常の利用に月額も従量も請求しません。';

/** 入口で使う。会社に入る行なのに、受け取ってよい名目が無い種類を断る（作者のいる agent_usage は、会社の取り分が 0 なので通す）。運営の操作も断る。 */
export function akiraAssertChargeable(kind: AkiraLineKind, creatorOwnerId: unknown): void {
  if (kind === 'agent_usage' && typeof creatorOwnerId === 'string' && creatorOwnerId.trim()) return;
  if (AKIRA_LINE_REVENUE[kind] === null) throw new NoahAgentError(AKIRA_CHARGE_CLOSED, 409);
}

type AkiraCollectionRail = 'akira_test' | 'stripe_card' | 'stripe_bank';
type AkiraPayoutRail = 'akira_test' | 'stripe_connect' | 'bank_manual';

const PSP_ACCOUNTS = {
  akira_test: 'psp:akira_test',
  stripe_card: 'psp:stripe',
  stripe_bank: 'psp:stripe',
  stripe_connect: 'psp:stripe',
  bank_manual: 'bank:manual',
} as const satisfies Record<AkiraRail, string>;

/** 試験用の帳簿から出す振込の表の、どの行にも付ける文。文字の決まりが違う表計算の道具でも読めるように、英字も入れる。 */
export const AKIRA_TEST_CSV = 'TEST ONLY - DO NOT PAY（試験用。振り込まない）';
export const akiraAccounts = {
  person: (ownerId: string) => `person:${ownerId}`,
  company: 'company',
  psp: (rail: AkiraRail) => PSP_ACCOUNTS[rail],
  holdStatement: (id: string) => `hold:statement:${id}`,
  holdPayout: (id: string) => `hold:payout:${id}`,
  holdDispute: (statementId: string) => `hold:dispute:${statementId}`,
  holdTitle: (tradeId: string) => `hold:title:${tradeId}`,
} as const;

export function akiraAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > AKIRA_MAX_AMOUNT_MINOR) {
    throw new NoahAgentError('金額を確かめてください。', 400);
  }
  return value;
}

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const JST_OFFSET_MS = 9 * 3_600_000;

export function akiraMonth(value: unknown): string {
  if (typeof value !== 'string' || value.length !== 7 || !MONTH.test(value)) {
    throw new NoahAgentError('月を確かめてください。', 400);
  }
  return value;
}

function checkedText(value: unknown, min: number, max: number, message: string): string {
  if (typeof value !== 'string') throw new NoahAgentError(message, 400);
  const text = value.trim();
  const length = Array.from(text).length;
  if (length < min || length > max) throw new NoahAgentError(message, 400);
  return text;
}

export function akiraReference(value: unknown): string {
  return checkedText(value, 3, 200, '参照番号を確かめてください。');
}

export function akiraLabel(value: unknown): string {
  return checkedText(value, 1, 120, '請求の名前を確かめてください。');
}

const VERSIONED_REF = /^(.+)@(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;

/**
 * 帳簿と名義が使う Agent の番号（引き継ぎ書の判断 1）。公開した包みの tool_id（版を含まない）。
 * 包みの番号（tool_id@版。lib/sky-tool-package.ts の skyToolPackageKey）が来たら、版を外す。同じ Agent の版の違う行が、別の名義にならない。
 */
export function akiraAgentRef<T extends string | null>(value: T): T {
  if (value === null) return value;
  const match = VERSIONED_REF.exec(value);
  return (match ? match[1] : value) as T;
}

export function akiraMonthOf(ms: number): string {
  const date = new Date(ms + JST_OFFSET_MS);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return akiraMonth(`${year}-${month}`);
}

export function akiraMonthStart(month: string): number {
  return Date.parse(`${akiraMonth(month)}-01T00:00:00+09:00`);
}

function integer(value: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError('Invalid Akira integer');
  return value;
}

const BPS_DENOMINATOR = BigInt(AKIRA_BPS_DENOMINATOR);

function bpsProduct(amountMinor: number, bps: number): bigint {
  return BigInt(integer(amountMinor)) * BigInt(integer(bps, 0, AKIRA_BPS_DENOMINATOR));
}

function floorBps(amountMinor: number, bps: number): number {
  return Number(bpsProduct(amountMinor, bps) / BPS_DENOMINATOR);
}

export function akiraAllocate(total: number, weights: readonly number[]): number[] {
  integer(total);
  const weightSum = weights.reduce((sum, weight) => sum + BigInt(integer(weight)), BigInt(0));
  if (total === 0) return weights.map(() => 0);
  if (weightSum === BigInt(0)) throw new RangeError('Akira allocation requires positive weight');

  const shares = weights.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight);
    return { index, base: Number(product / weightSum), remainder: product % weightSum };
  });
  const result = shares.map(share => share.base);
  const remaining = total - result.reduce((sum, base) => sum + base, 0);
  shares.sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (const { index } of shares.slice(0, remaining)) result[index]++;
  return result;
}

/** 重みの割合で分ける。ただし、1 つに付き caps まで。上限で余った分は、まだ余裕のある物で分け直す（合計が caps の足し算を超えない時、合計は 1 円も違わない）。 */
export function akiraAllocateWithin(total: number, weights: readonly number[], caps: readonly number[]): number[] {
  const result = weights.map(() => 0);
  let left = integer(total);
  let open = weights.flatMap((weight, i) => integer(weight) > 0 && integer(caps[i]) > 0 ? [i] : []);
  // 1 周ごとに、余りが 0 になるか、上限に届いた物が 1 つ以上抜ける。
  while (left > 0 && open.length) {
    const parts = akiraAllocate(left, open.map(i => weights[i]));
    open.forEach((i, k) => {
      const given = Math.min(parts[k], caps[i] - result[i]);
      result[i] += given;
      left -= given;
    });
    open = open.filter(i => result[i] < caps[i]);
  }
  return result;
}

export function akiraPlanStatement({ totalMinor, balanceMinor, offsetAllowed, minChargeMinor }: {
  totalMinor: number;
  balanceMinor: number;
  offsetAllowed: boolean;
  minChargeMinor: number;
}) {
  integer(totalMinor);
  integer(balanceMinor, Number.MIN_SAFE_INTEGER);
  integer(minChargeMinor, 1);

  const available = offsetAllowed ? Math.max(0, balanceMinor) : 0;
  if (available >= totalMinor) return { action: 'offset_only', offsetMinor: totalMinor, collectMinor: 0 } as const;
  if (totalMinor - available >= minChargeMinor) {
    return { action: 'collect', offsetMinor: available, collectMinor: totalMinor - available } as const;
  }
  if (totalMinor >= minChargeMinor) {
    return { action: 'collect', offsetMinor: totalMinor - minChargeMinor, collectMinor: minChargeMinor } as const;
  }
  return { action: 'carry', offsetMinor: 0, collectMinor: 0 } as const;
}

export type AkiraSplitLine = {
  id: string;
  kind: AkiraLineKind;
  amountMinor: number;
  creatorOwnerId: string | null;
  takeBps: number;
  pspBearer: AkiraPspBearer;
  /**
   * 応援の上乗せの印（W-noah-fees-5）。base は、決済の実費の上乗せを選んだ応援の行。fee は、その上乗せの行。
   * 上乗せの行（fee）が無い明細の分け方は、印が無い時と同じ。
   * 上乗せの行がある明細では、印の無い行も、カードの分は動かないが、決済の実費が、印が無い時の分け方から 1 円か 2 円動く事がある（合計で −1〜+2 円。
   * 受け取り残高と一部だけ相殺した明細では、行の額の 0.033% までの、額に比例したずれも出る）。分け方は、下の akiraSurchargeParts。
   */
  surcharge?: 'base' | 'fee';
};

/**
 * 応援の上乗せがある明細の、カードの分と決済の実費の置き直し（W-noah-fees-5。R-noah-fees-06）。
 * 印のある行（base と fee）を 1 つの組として扱う。上乗せの行が無い明細では、何もしない。
 * - 組が持つ実費 = floor(実費の合計 × 組のカードの分 ÷ カードの分の合計)。端数は組に寄せない。組の行だけの明細では、実費の全部。
 * - 残りの実費（端数を含む）は、印の無い行で、カードの分の割合で分ける。実費の合計は 1 円も違わない。
 * - カードの分は、組に当たった合計を変えずに、先に上乗せの行（fee）へ置く。残りを、応援の行（base）へ額の割合で置く。
 * - 組が持つ実費は、先に上乗せの行で受ける。だから、実費の率が上乗せの率と同じ時、応援の行の作った人の受け取りは、応援の額と同じになる。
 * - 実費の率が上乗せの率より高い時、足りない分は、応援の行へ置く（受け取る側が持つ。会社は払わない。R-noah-payments-03）。
 *   帳簿では、応援の行の番号が付いた psp_share の動きが、その足りない分。足りている時は、この動きが無い。
 */
function akiraSurchargeParts(lines: readonly AkiraSplitLine[], amounts: readonly number[], cardParts: number[], feeParts: number[]) {
  const fee = lines.flatMap((line, i) => line.surcharge === 'fee' ? [i] : []);
  if (!fee.length) return;
  const base = lines.flatMap((line, i) => line.surcharge === 'base' ? [i] : []);
  const others = lines.flatMap((line, i) => line.surcharge ? [] : [i]);
  const sum = (parts: readonly number[], at: readonly number[]) => at.reduce((total, i) => total + parts[i], 0);
  const cardMinor = sum(cardParts, fee) + sum(cardParts, base);
  const collectMinor = cardMinor + sum(cardParts, others);
  const totalFeeMinor = feeParts.reduce((total, part) => total + part, 0);
  const feeMinor = collectMinor === 0 ? 0 : Number(BigInt(totalFeeMinor) * BigInt(cardMinor) / BigInt(collectMinor));
  const feeOthers = akiraAllocate(totalFeeMinor - feeMinor, others.map(i => cardParts[i]));
  const cardOnFee = Math.min(cardMinor, sum(amounts, fee));
  const cardFee = akiraAllocate(cardOnFee, fee.map(i => amounts[i]));
  const cardBase = akiraAllocate(cardMinor - cardOnFee, base.map(i => amounts[i]));
  const feeOnFee = Math.min(feeMinor, cardOnFee);
  const feeFee = akiraAllocate(feeOnFee, cardFee);
  const feeBase = akiraAllocate(feeMinor - feeOnFee, cardBase);
  others.forEach((i, k) => { feeParts[i] = feeOthers[k]; });
  fee.forEach((i, k) => { cardParts[i] = cardFee[k]; feeParts[i] = feeFee[k]; });
  base.forEach((i, k) => { cardParts[i] = cardBase[k]; feeParts[i] = feeBase[k]; });
}

export type AkiraSplitRow = {
  id: string;
  amountMinor: number;
  cardPartMinor: number;
  feePartMinor: number;
  takeMinor: number;
  feeShareMinor: number;
  creatorNetMinor: number;
};

export function akiraSplit({ lines, offsetMinor, collectMinor, feeMinor }: {
  lines: readonly AkiraSplitLine[];
  offsetMinor: number;
  collectMinor: number;
  feeMinor: number;
}) {
  const amounts = lines.map(line => integer(line.amountMinor, 1, AKIRA_MAX_AMOUNT_MINOR));
  const totalMinor = amounts.reduce((sum, amount) => integer(sum + amount), 0);
  integer(offsetMinor, 0, totalMinor);
  if (collectMinor !== totalMinor - offsetMinor) throw new RangeError('Akira statement amounts do not balance');
  integer(feeMinor, 0, collectMinor);

  // 呼び出し側で作成時刻・id 順に並べる。同率の余りはこの順を使う。
  const cardParts = akiraAllocate(collectMinor, amounts);
  const feeParts = akiraAllocate(feeMinor, cardParts);
  // 応援の上乗せの行がある明細だけ（W-noah-fees-5）。無い明細では、何もしない。
  akiraSurchargeParts(lines, amounts, cardParts, feeParts);
  const rows = lines.map((line, i): AkiraSplitRow => {
    const { id, amountMinor, creatorOwnerId, takeBps, pspBearer } = line;
    const takeMinor = creatorOwnerId === null ? amountMinor : floorBps(amountMinor, takeBps);
    const feePartMinor = feeParts[i];
    const feeShareMinor = creatorOwnerId !== null && pspBearer === 'creator'
      ? Math.min(feePartMinor, amountMinor - takeMinor)
      : 0;
    return {
      id, amountMinor, cardPartMinor: cardParts[i], feePartMinor, takeMinor, feeShareMinor,
      creatorNetMinor: amountMinor - takeMinor - feeShareMinor,
    };
  });
  const takeMinor = rows.reduce((sum, row) => sum + row.takeMinor, 0);
  const feeShareMinor = rows.reduce((sum, row) => sum + row.feeShareMinor, 0);
  const creatorsMinor = rows.reduce((sum, row) => sum + row.creatorNetMinor, 0);
  return {
    totalMinor, offsetMinor, collectMinor, feeMinor, rows, creatorsMinor, takeMinor, feeShareMinor,
    companyNetMinor: takeMinor + feeShareMinor - feeMinor,
  };
}

export type AkiraSplit = ReturnType<typeof akiraSplit>;

export function akiraPayoutPlan({ balanceNowMinor, balanceAtCutoffMinor, minMinor, fixedCostMinor, costBps, bearer }: {
  balanceNowMinor: number;
  balanceAtCutoffMinor: number;
  minMinor: number;
  fixedCostMinor: number;
  costBps: number;
  bearer: AkiraPayoutBearer;
}) {
  const amountMinor = Math.max(0, Math.min(
    integer(balanceNowMinor, Number.MIN_SAFE_INTEGER),
    integer(balanceAtCutoffMinor, Number.MIN_SAFE_INTEGER),
  ));
  const carry = { action: 'carry', amountMinor: 0, costShareMinor: 0, netMinor: 0 } as const;
  if (amountMinor === 0 || amountMinor < integer(minMinor)) return carry;
  const estimatedCostMinor = integer(integer(fixedCostMinor) + floorBps(amountMinor, costBps));
  const costShareMinor = bearer === 'payee' ? estimatedCostMinor : 0;
  const netMinor = amountMinor - costShareMinor;
  if (netMinor <= 0) return carry;
  return { action: 'pay', amountMinor, costShareMinor, netMinor, estimatedCostMinor } as const;
}

/**
 * アキラ決済の買い切りの注文の、会社の取り分（作業票 220 の手順 3。2026-12-11 の本人の決定で、決めた率は 0）。
 * 帳簿の purchasePaid が、行の take_bps で同じ計算をして照らす（切り捨て）。Stripe の道の注文は、これを使わない。
 */
export function akiraCommissionMinor(amountMinor: number, rules: { takeBps: number }): number {
  return floorBps(integer(amountMinor, 0, AKIRA_MAX_AMOUNT_MINOR), rules.takeBps);
}

export function akiraBrokerFee(priceMinor: number, bps: number, minMinor: number): number {
  return Math.max(integer(minMinor), floorBps(priceMinor, bps));
}

/**
 * 名義の仲介の手数料（段つき。task 221 の 3.1）。段ごとに、その段に入る代金の分にだけ、その段の率を掛ける。
 * 各段で切り捨てて足す。最低額より少ない時は、最低額。段の表が正しくない時は RangeError（設定の誤り）。
 * 段が 1 つの表（[{ upToMinor: null, bps }]）は、akiraBrokerFee と同じ答えになる。
 */
export function akiraBrokerFeeTiered(priceMinor: number, tiers: readonly AkiraBrokerTier[], minMinor: number): number {
  integer(priceMinor);
  if (!isAkiraBrokerTiers(tiers)) throw new RangeError('Invalid Akira broker fee tiers');
  let fee = 0;
  let lower = 0;
  for (const { upToMinor, bps } of tiers) {
    const upper = upToMinor === null ? priceMinor : Math.min(priceMinor, upToMinor);
    if (upper > lower) fee = integer(fee + floorBps(upper - lower, bps));
    if (upToMinor === null || priceMinor <= upToMinor) break;
    lower = upToMinor;
  }
  return Math.max(integer(minMinor), fee);
}

/** 遺伝子の作者へ渡す代の数。値は、割合と同じ所（lib/noah-akira-config.ts）で決める。 */
export { AKIRA_LINEAGE_GENERATIONS };
const LINEAGE_WEIGHT_SCALE = 1_000_000;

/**
 * 名義を売った時の 16% の内訳（task 278 の 1.4。設計: docs/noah/pass-cabin-ark-20261213.md の 5.5）。
 * 16% のうち shareBps の分（既定は半分）を、遺伝子の作者へ渡す元にする。1 代前に 1/2、2 代前に 1/4、と半分ずつ。
 * 同じ代の作者は、血の割合（weight）で分ける。作者がいない代・端数・6 代目より前の分は、タンクへ。残りは会社。
 * toOwners の合計 + tankMinor + companyMinor は、いつも feeMinor と等しい。
 */
export function akiraLineageShares(input: {
  feeMinor: number;
  shareBps: number;
  generations: readonly (readonly { ownerId: string; weight: number }[])[];
}): { toOwners: { ownerId: string; minor: number }[]; tankMinor: number; companyMinor: number } {
  const feeMinor = integer(input.feeMinor);
  const shareBps = integer(input.shareBps, 0, AKIRA_BPS_DENOMINATOR);
  const pool = floorBps(feeMinor, shareBps);
  const owners = new Map<string, number>();
  let given = 0;
  for (let g = 0; g < Math.min(input.generations.length, AKIRA_LINEAGE_GENERATIONS); g += 1) {
    const members = input.generations[g];
    const generationMinor = Math.floor(pool / 2 ** (g + 1));
    if (members.length === 0 || generationMinor === 0) continue;
    const weights = members.map(({ weight }) => {
      if (!Number.isFinite(weight) || weight <= 0) throw new RangeError('Akira lineage weight must be positive');
      return Math.max(1, Math.round(weight * LINEAGE_WEIGHT_SCALE));
    });
    const parts = akiraAllocate(generationMinor, weights);
    members.forEach(({ ownerId }, i) => {
      owners.set(ownerId, (owners.get(ownerId) ?? 0) + parts[i]);
      given += parts[i];
    });
  }
  return {
    toOwners: [...owners].map(([ownerId, minor]) => ({ ownerId, minor })).filter(row => row.minor > 0),
    tankMinor: pool - given,
    companyMinor: feeMinor - pool,
  };
}

/** 代の中で作者がいない分を受ける印（本物の owner の id にならない形。行には書かない）。 */
const LINEAGE_TANK = '\u0000tank';

/**
 * 遺伝子の作者の分の分け方（名義の 16% の中の分・Cabin の 5%。task 290・285 で共通）。
 * - 代ごとの重みの合計が 1 に足りない分（作者の owner が無い親）は、タンクの印で受ける（その分はタンク）。
 * - akiraLineageShares で、代ごとに半分ずつ分ける。作者は多い順に maxOwners 人まで（同じ額は owner の id の順）。それより後ろの人の分はタンク。
 * - owners の合計 + tankMinor + companyMinor は、いつも feeMinor と等しい。
 */
export function akiraLineageSplit(input: {
  feeMinor: number;
  shareBps: number;
  generations: readonly (readonly { ownerId: string; weight: number }[])[];
  maxOwners: number;
}) {
  const generations = input.generations.map((members) => {
    const rest = 1 - members.reduce((sum, member) => sum + member.weight, 0);
    return rest * 1_000_000 >= 0.5 ? [...members, { ownerId: LINEAGE_TANK, weight: rest }] : [...members];
  });
  const shares = akiraLineageShares({ feeMinor: input.feeMinor, shareBps: input.shareBps, generations });
  const ranked = shares.toOwners.filter((row) => row.ownerId !== LINEAGE_TANK)
    .sort((a, b) => b.minor - a.minor || (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0));
  const owners = ranked.slice(0, Math.max(0, input.maxOwners));
  const ownersMinor = owners.reduce((sum, row) => sum + row.minor, 0);
  return {
    owners, ownersMinor, companyMinor: shares.companyMinor,
    tankMinor: integer(input.feeMinor) - shares.companyMinor - ownersMinor,
    cut: ranked.length - owners.length,
  };
}

/** 後払いの上限で止める種類（使った分・応援など）。 */
export const akiraDeferredKind = (kind: AkiraLineKind) => kind === 'cloud_usage' || kind === 'agent_usage' || kind === 'purchase';

export function akiraCanCharge(input: {
  open: boolean;
  restricted: boolean;
  kind: AkiraLineKind;
  capMinor: number;
  usageThisMonthMinor: number;
  unpaidMinor: number;
  amountMinor: number;
  hasMethod: boolean;
  balanceMinor: number;
  offsetAllowed: boolean;
  /** 請求が寄港日まで待つ時だけ渡す（W-noah-port-day-7）。上限で数える、まだ払っていない額（eSIM の月額を除く）。今回の額と合わせて、本人が決めた月の上限までにする。 */
  capUnpaidMinor?: number;
}) {
  if (!input.open) return { ok: false, reason: 'closed' } as const;
  if (input.restricted) return { ok: false, reason: 'payment_required' } as const;
  const amountMinor = integer(input.amountMinor, 1, AKIRA_MAX_AMOUNT_MINOR);
  if (input.kind === 'cloud_usage' || input.kind === 'agent_usage') {
    const cap = integer(input.capMinor);
    if (cap === 0) return { ok: false, reason: 'cap_required' } as const;
    if (amountMinor > cap - integer(input.usageThisMonthMinor)) return { ok: false, reason: 'cap_exceeded' } as const;
  }
  // 月額（plan）は、契約で決まった額なので、上限で止めない（今の決まりのまま）。
  if (input.capUnpaidMinor !== undefined && akiraDeferredKind(input.kind)) {
    if (input.capMinor === 0) return { ok: false, reason: 'cap_required' } as const;
    if (amountMinor > input.capMinor - integer(input.capUnpaidMinor)) return { ok: false, reason: 'cap_exceeded' } as const;
  }
  if (!input.hasMethod) {
    const available = input.offsetAllowed ? Math.max(0, integer(input.balanceMinor, Number.MIN_SAFE_INTEGER)) : 0;
    if (amountMinor > available - integer(input.unpaidMinor)) return { ok: false, reason: 'method_required' } as const;
  }
  return { ok: true } as const;
}

/** 試験用の決済会社の見本の実費。非負なので半分を足して切り捨てる。 */
export function akiraTestFee(collectMinor: number, bps: number): number {
  return Number((bpsProduct(collectMinor, bps) + BPS_DENOMINATOR / BigInt(2)) / BPS_DENOMINATOR);
}

export type AkiraMove = {
  seq: number;
  kind: AkiraMoveKind;
  from: string;
  to: string;
  amountMinor: number;
  lineId: string | null;
};

function buildMoves(realm: AkiraRealm, write: (add: (
  kind: AkiraMoveKind, from: string, to: string, amountMinor: number, lineId?: string,
) => void) => void): { moves: AkiraMove[]; totalMinor: number } {
  const moves: AkiraMove[] = [];
  let totalMinor = 0;
  write((kind, from, to, amountMinor, lineId) => {
    if (integer(amountMinor) === 0) return;
    if (from === to) throw new RangeError('Akira move accounts must differ');
    if (realm === 'live' && (from === PSP_ACCOUNTS.akira_test || to === PSP_ACCOUNTS.akira_test)) {
      throw new RangeError('Akira test account is only available in test');
    }
    totalMinor = integer(totalMinor + amountMinor);
    moves.push({ seq: moves.length + 1, kind, from, to, amountMinor, lineId: lineId ?? null });
  });
  return { moves, totalMinor };
}

type AkiraStatementOffset = {
  realm: AkiraRealm;
  payer: string;
  statementId: string;
  offsetMinor: number;
};

export function akiraHoldMoves({ realm, payer, statementId, offsetMinor }: AkiraStatementOffset) {
  return buildMoves(realm, add => add(
    'offset_hold', akiraAccounts.person(payer), akiraAccounts.holdStatement(statementId), offsetMinor,
  ));
}

export function akiraVoidMoves({ realm, payer, statementId, offsetMinor }: AkiraStatementOffset) {
  return buildMoves(realm, add => add(
    'offset_release', akiraAccounts.holdStatement(statementId), akiraAccounts.person(payer), offsetMinor,
  ));
}

type AkiraMoveLine = {
  id: string;
  kind: AkiraLineKind;
  creatorOwnerId: string | null;
  titleTradeId?: string | null;
};

const COMPANY_MOVE_KINDS = {
  purchase: 'market_take',
  agent_usage: 'market_take',
  cloud_usage: 'cloud_usage',
  plan: 'plan',
  broker_fee: 'broker_fee',
} as const satisfies Record<AkiraLineKind, AkiraMoveKind>;

function creatorAccount(creatorOwnerId: string | null) {
  if (!creatorOwnerId) throw new RangeError('Akira move requires a creator');
  return akiraAccounts.person(creatorOwnerId);
}

function checkSplitRow(row: AkiraSplitRow, lineId: string) {
  const amount = integer(row.amountMinor, 1, AKIRA_MAX_AMOUNT_MINOR);
  integer(row.cardPartMinor, 0, amount);
  integer(row.feePartMinor, 0, row.cardPartMinor);
  integer(row.feeShareMinor, 0, row.feePartMinor);
  integer(row.takeMinor, 0, amount - row.feeShareMinor);
  if (row.id !== lineId || row.creatorNetMinor !== amount - row.takeMinor - row.feeShareMinor) {
    throw new RangeError('Akira split row does not match its line');
  }
}

function checkPaidSplit(lines: readonly AkiraMoveLine[], split: AkiraSplit) {
  if (lines.length !== split.rows.length) throw new RangeError('Akira split must cover each line');

  let totalMinor = 0;
  let collectMinor = 0;
  let feeMinor = 0;
  let creatorsMinor = 0;
  let takeMinor = 0;
  let feeShareMinor = 0;
  lines.forEach((line, i) => {
    const row = split.rows[i];
    checkSplitRow(row, line.id);
    totalMinor = integer(totalMinor + row.amountMinor);
    collectMinor += row.cardPartMinor;
    feeMinor += row.feePartMinor;
    creatorsMinor += row.creatorNetMinor;
    takeMinor += row.takeMinor;
    feeShareMinor += row.feeShareMinor;
  });
  if (split.totalMinor !== totalMinor || split.offsetMinor !== totalMinor - collectMinor
    || split.collectMinor !== collectMinor || split.feeMinor !== feeMinor
    || split.creatorsMinor !== creatorsMinor || split.takeMinor !== takeMinor
    || split.feeShareMinor !== feeShareMinor || split.companyNetMinor !== takeMinor + feeShareMinor - feeMinor) {
    throw new RangeError('Akira payment amounts do not balance');
  }
}

export function akiraPaidMoves({ realm, payer, rail, statementId, lines, split }: {
  realm: AkiraRealm;
  payer: string;
  rail: AkiraCollectionRail;
  statementId: string;
  lines: readonly AkiraMoveLine[];
  split: AkiraSplit;
}) {
  checkPaidSplit(lines, split);
  const payerAccount = akiraAccounts.person(payer);
  const psp = akiraAccounts.psp(rail);
  return buildMoves(realm, add => {
    add('offset_apply', akiraAccounts.holdStatement(statementId), payerAccount, split.offsetMinor);
    add('card_in', psp, payerAccount, split.collectMinor);
    lines.forEach((line, i) => {
      const row = split.rows[i];
      if (row.creatorNetMinor !== 0) {
        const creator = line.titleTradeId
          ? akiraAccounts.holdTitle(line.titleTradeId)
          : creatorAccount(line.creatorOwnerId);
        add('sale', payerAccount, creator, row.creatorNetMinor, line.id);
      }
      add(COMPANY_MOVE_KINDS[line.kind], payerAccount, akiraAccounts.company, row.takeMinor, line.id);
      add('psp_share', payerAccount, akiraAccounts.company, row.feeShareMinor, line.id);
    });
    add('psp_fee', akiraAccounts.company, psp, split.feeMinor);
  });
}

export function akiraRefundMoves({ realm, payer, rail, line, row, creatorAccount: source, companyBearsFee = false }: {
  realm: AkiraRealm;
  payer: string;
  rail: AkiraCollectionRail;
  line: Pick<AkiraMoveLine, 'id' | 'creatorOwnerId'>;
  row: AkiraSplitRow;
  /** 作者の分を戻す元の口（入金の時の行き先。預かり口など。task 217 の手順 10）。無ければ、作者の口。 */
  creatorAccount?: string;
  /**
   * 応援の行と、その上乗せの行の返金（W-noah-fees-5）。真の時、作った人は、受け取った額だけを返す（受け取りがマイナスにならない）。
   * 入金の時に引いた決済の実費の分は、会社が返す（返金にかかる決済の実費は、会社が持つ。R-noah-port-day-03）。既定は偽で、今までと同じ。
   */
  companyBearsFee?: boolean;
}) {
  checkSplitRow(row, line.id);
  const payerAccount = akiraAccounts.person(payer);
  return buildMoves(realm, add => {
    const creatorRefundMinor = companyBearsFee ? row.creatorNetMinor : row.creatorNetMinor + row.feeShareMinor;
    if (creatorRefundMinor !== 0) {
      add('refund_sale', source ?? creatorAccount(line.creatorOwnerId), payerAccount, creatorRefundMinor, line.id);
    }
    add('refund_take', akiraAccounts.company, payerAccount, companyBearsFee ? row.takeMinor + row.feeShareMinor : row.takeMinor, line.id);
    add('refund_out', payerAccount, akiraAccounts.psp(rail), row.cardPartMinor, line.id);
  });
}

type AkiraDisputeInput = {
  realm: AkiraRealm;
  payer: string;
  rail: AkiraCollectionRail;
  statementId: string;
  lines: readonly AkiraMoveLine[];
  split: AkiraSplit;
};

function disputeCreator(line: AkiraMoveLine) {
  return line.titleTradeId ? akiraAccounts.holdTitle(line.titleTradeId) : creatorAccount(line.creatorOwnerId);
}

/** 不審請求が来た（5.3）。作者の分と会社の分を預かり、決済会社が引いた額と手数料を書く。 */
export function akiraDisputeOpenMoves({ realm, rail, statementId, lines, split, feeMinor }: AkiraDisputeInput & { feeMinor: number }) {
  checkPaidSplit(lines, split);
  const hold = akiraAccounts.holdDispute(statementId);
  const psp = akiraAccounts.psp(rail);
  return buildMoves(realm, add => {
    lines.forEach((line, i) => {
      const row = split.rows[i];
      if (line.creatorOwnerId) add('dispute_hold', disputeCreator(line), hold, row.creatorNetMinor + row.feeShareMinor, line.id);
      add('dispute_hold', akiraAccounts.company, hold, row.takeMinor, line.id);
    });
    add('dispute_out', hold, psp, split.collectMinor);
    add('dispute_fee', akiraAccounts.company, psp, integer(feeMinor));
  });
}

/** 不審請求に勝った。決済会社から戻り、預かりを元の口へ戻す。 */
export function akiraDisputeWonMoves({ realm, rail, statementId, lines, split }: AkiraDisputeInput) {
  checkPaidSplit(lines, split);
  const hold = akiraAccounts.holdDispute(statementId);
  return buildMoves(realm, add => {
    add('dispute_release', akiraAccounts.psp(rail), hold, split.collectMinor);
    lines.forEach((line, i) => {
      const row = split.rows[i];
      if (line.creatorOwnerId) add('dispute_release', hold, disputeCreator(line), row.creatorNetMinor + row.feeShareMinor, line.id);
      add('dispute_release', hold, akiraAccounts.company, row.takeMinor, line.id);
    });
  });
}

/** 不審請求に負けた。残高で払った分（相殺）を、払った人へ戻す。 */
export function akiraDisputeLostMoves({ realm, payer, statementId, split }: AkiraDisputeInput) {
  return buildMoves(realm, add => add('dispute_release', akiraAccounts.holdDispute(statementId), akiraAccounts.person(payer), split.offsetMinor));
}

type AkiraPayoutHold = {
  realm: AkiraRealm;
  payee: string;
  payoutId: string;
  amountMinor: number;
};

export function akiraPayoutHoldMoves({ realm, payee, payoutId, amountMinor }: AkiraPayoutHold) {
  return buildMoves(realm, add => add(
    'payout_hold', akiraAccounts.person(payee), akiraAccounts.holdPayout(payoutId), amountMinor,
  ));
}

export function akiraPayoutPaidMoves({ realm, payoutId, rail, amountMinor, netMinor, costShareMinor, actualFeeMinor = 0 }: {
  realm: AkiraRealm;
  payoutId: string;
  rail: AkiraPayoutRail;
  amountMinor: number;
  netMinor: number;
  costShareMinor: number;
  actualFeeMinor?: number;
}) {
  integer(amountMinor, 1);
  integer(netMinor, 1, amountMinor);
  if (costShareMinor !== amountMinor - netMinor) {
    throw new RangeError('Akira payout amounts do not balance');
  }
  const hold = akiraAccounts.holdPayout(payoutId);
  const psp = akiraAccounts.psp(rail);
  return buildMoves(realm, add => {
    add('payout_out', hold, psp, netMinor);
    add('payout_share', hold, akiraAccounts.company, costShareMinor);
    if (rail === 'bank_manual') add('payout_fee', akiraAccounts.company, psp, actualFeeMinor);
  });
}

export function akiraPayoutFailedMoves({ realm, payee, payoutId, amountMinor }: AkiraPayoutHold) {
  return buildMoves(realm, add => add(
    'payout_release', akiraAccounts.holdPayout(payoutId), akiraAccounts.person(payee), amountMinor,
  ));
}

export function akiraReceipt({ view, line, row }: {
  view: 'payer' | 'creator';
  line: Pick<AkiraSplitLine, 'id' | 'amountMinor'>;
  row: AkiraSplitRow;
  statement: { offsetMinor: number; collectMinor: number };
}) {
  if (line.id !== row.id || line.amountMinor !== row.amountMinor) {
    throw new RangeError('Akira receipt row does not match its line');
  }
  if (view === 'creator') return [
    { key: 'sold', amountMinor: line.amountMinor },
    { key: 'company', amountMinor: row.takeMinor },
    { key: 'pspShare', amountMinor: row.feeShareMinor },
    { key: 'receive', amountMinor: row.creatorNetMinor },
  ] as const;

  return [
    { key: 'paid', amountMinor: line.amountMinor },
    { key: 'fromBalance', amountMinor: line.amountMinor - row.cardPartMinor },
    { key: 'fromCard', amountMinor: row.cardPartMinor },
    { key: 'toCreator', amountMinor: row.creatorNetMinor },
    { key: 'toCompany', amountMinor: row.takeMinor },
    { key: 'toPsp', amountMinor: row.feePartMinor },
  ] as const;
}
