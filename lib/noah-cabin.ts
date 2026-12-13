/**
 * Cabin（数に限りのある席。作業票 285。設計: docs/noah/pass-cabin-ark-20261213.md の 6.2・7 章）の決まり（純関数だけ）。
 *
 * - Cabin は、その Agent を広い範囲で使える席。お金は全部ニューロン（計算枠の台帳）。円で買えない。円に替えられない。
 * - Agent の入金の分け前は付かない（この file にも、台帳にも、分け前を数える道は無い）。
 * - 取り分: 転売は、作った人 = 値段の 10% の切り捨て、遺伝子の作者 = 値段の 5% の切り捨て、売り手 = 残り。
 *   最初の売りは、作った人 = 値段 − 5% の切り捨て（作った人の 10% は自分に戻るので取らない）。合計は、いつも値段とぴったり同じ。
 * - 遺伝子の作者の 5% は、代ごとに半分ずつ（lib/noah-akira.ts の akiraLineageShares をそのまま使う。円の代わりにニューロンの整数）。
 *   作者のいない代・作者の owner が無い親の分・端数は、タンク。
 */
import { akiraLineageShares } from './noah-akira.ts';

export const NOAH_CABIN_SUPPLY_MIN = 100;
export const NOAH_CABIN_SUPPLY_MAX = 10_000;
export const NOAH_CABIN_PRICE_MAX = 1_000_000_000;
/** 買ってから 30 日は、売りに出せない。 */
export const NOAH_CABIN_HOLD_MS = 30 * 86_400_000;
export const NOAH_CABIN_CREATOR_BPS = 1000;
export const NOAH_CABIN_LINEAGE_BPS = 500;
/**
 * 1 回の売り買いで、遺伝子の作者として受け取れる人の数の上限。1 回の売り買いは D1 の 1 つの batch で、文の数を 50 より少なく保つため
 * （1 人につき 5 文）。多い順に 4 人まで。受け取れなかった人の分はタンク。
 */
export const NOAH_CABIN_LINEAGE_OWNERS_MAX = 4;
/** 1 日の回数の物差しの上限（作った人が決める数の上限）。 */
export const NOAH_CABIN_DAILY_RUNS_MAX = 1000;

export type NoahCabinPerks = { dailyRuns: number | null; priority: boolean; heavyModel: boolean; commercial: boolean };
export type NoahLineageGenerations = readonly (readonly { ownerId: string; weight: number }[])[];

const PERK_KEYS = ['commercial', 'dailyRuns', 'heavyModel', 'priority'];

/** 作った人が決める 4 つの物差し。形が違う時は null（足りない鍵・余分な鍵も、違う形）。 */
export function noahCabinPerks(value: unknown): NoahCabinPerks | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
  if (keys.length !== PERK_KEYS.length || keys.some((key, i) => key !== PERK_KEYS[i])) return null;
  const { dailyRuns, priority, heavyModel, commercial } = record;
  if (dailyRuns !== null && (!Number.isSafeInteger(dailyRuns) || (dailyRuns as number) < 1 || (dailyRuns as number) > NOAH_CABIN_DAILY_RUNS_MAX)) return null;
  if (typeof priority !== 'boolean' || typeof heavyModel !== 'boolean' || typeof commercial !== 'boolean') return null;
  return { dailyRuns: dailyRuns as number | null, priority, heavyModel, commercial };
}

/** 値段は 1 以上、10 億以下の整数。違う時は null。 */
export const noahCabinPrice = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= NOAH_CABIN_PRICE_MAX ? value as number : null;

/** 数は 100〜10,000 の整数。違う時は null。 */
export const noahCabinSupply = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= NOAH_CABIN_SUPPLY_MIN && (value as number) <= NOAH_CABIN_SUPPLY_MAX ? value as number : null;

const floorBps = (amount: number, bps: number) => Math.floor((amount * bps) / 10_000);
/** 代の中で作者がいない分を受ける印（本物の owner の id にならない形）。 */
const TANK = '\u0000tank';

/**
 * 1 回の売り買いの取り分。payouts は受け取る人ごとにまとめた額（同じ人が売り手と作った人と遺伝子の作者を兼ねても 1 行）。
 * sum(payouts) + tank = price が、いつも成り立つ。
 */
export function noahCabinSplit(input: {
  price: number; firstSale: boolean; sellerId: string; creatorId: string; generations?: NoahLineageGenerations;
}) {
  const price = noahCabinPrice(input.price);
  if (price === null) throw new RangeError('Invalid cabin price');
  const lineage = floorBps(price, NOAH_CABIN_LINEAGE_BPS);
  const creator = input.firstSale ? price - lineage : floorBps(price, NOAH_CABIN_CREATOR_BPS);
  const seller = price - creator - lineage;
  // 代の重みの合計が 1 に足りない分（作者の owner が無い親）は、タンクの印で受ける（lib/noah-akira-title.ts の task 290 と同じ）。
  const generations = (input.generations ?? []).map((members) => {
    const rest = 1 - members.reduce((sum, member) => sum + member.weight, 0);
    return rest * 1_000_000 >= 0.5 ? [...members, { ownerId: TANK, weight: rest }] : [...members];
  });
  const shares = akiraLineageShares({ feeMinor: lineage, shareBps: 10_000, generations });
  const ranked = shares.toOwners.filter((row) => row.ownerId !== TANK)
    .sort((a, b) => b.minor - a.minor || (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0))
    .slice(0, NOAH_CABIN_LINEAGE_OWNERS_MAX);
  const lineagePaid = ranked.reduce((sum, row) => sum + row.minor, 0);
  const payouts = new Map<string, number>();
  const add = (ownerId: string, amount: number) => { if (amount > 0) payouts.set(ownerId, (payouts.get(ownerId) ?? 0) + amount); };
  add(input.sellerId, seller);
  add(input.creatorId, creator);
  for (const row of ranked) add(row.ownerId, row.minor);
  return {
    price, creatorNeurons: creator, lineageNeurons: lineage, sellerNeurons: seller,
    lineageOwners: ranked.map((row) => ({ ownerId: row.ownerId, neurons: row.minor })),
    tankNeurons: lineage - lineagePaid,
    payouts: [...payouts].map(([ownerId, neurons]) => ({ ownerId, neurons })).sort((a, b) => (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0)),
  };
}

export type NoahAgentRange = {
  /** none: つないでいない。pass: 基本の範囲（今の動き）。cabin: 広い範囲。 */
  tier: 'none' | 'pass' | 'cabin';
  /** 1 日の回数。null は「今の決まりのまま」（せまくしない）。 */
  dailyRuns: number | null;
  priority: boolean;
  heavyModel: boolean;
  commercial: boolean;
};

/**
 * その人の使える範囲（設計 6.2 の 4 つの物差し）。Pass だけの人・つないでいない人は、基本の範囲（今の動き。何も足さない）。
 * Cabin を持つ人だけ、作った人が決めた物差しを足す。supportMinor（応援した額）は、作った人が応援した人に広げる物差しを、
 * まだ決めていないので、今は範囲を変えない（docs/services/noah-cabin.md の「まだ決まっていない事」）。
 */
export function noahAgentRange(input: { hasPass: boolean; hasCabin: boolean; supportMinor?: number; perks: NoahCabinPerks | null }): NoahAgentRange {
  const base = { dailyRuns: null, priority: false, heavyModel: false, commercial: false };
  if (input.hasCabin && input.perks) return { tier: 'cabin', ...input.perks };
  return { tier: input.hasCabin ? 'cabin' : input.hasPass ? 'pass' : 'none', ...base };
}

/**
 * 画面の文で使わない言葉（6 つの言葉ごと）。証券・投資の話に見える言葉を、Cabin の文に入れない（設計 7.2 の Stoner Cats の例）。
 * 試験（tests/noah-cabin.test.mjs）が、Cabin の文の全部を、この表で引く。
 */
export const NOAH_CABIN_FORBIDDEN_WORDS: Readonly<Record<'ja' | 'en' | 'zh-CN' | 'ko' | 'es' | 'ar', readonly string[]>> = {
  ja: ['投資', '配当', '値上がり', 'もうか', '儲か', '資産', '利回り', '利益', 'リターン'],
  en: ['invest', 'dividend', 'profit', 'return', 'yield', 'asset', 'apprecia', 'gain'],
  'zh-CN': ['投资', '分红', '股息', '升值', '涨价', '赚钱', '资产', '收益', '回报', '利润'],
  ko: ['투자', '배당', '가격 상승', '오르', '돈을 벌', '자산', '수익', '이익'],
  es: ['invers', 'invert', 'dividend', 'revaloriz', 'ganancia', 'beneficio', 'activo', 'rendimiento', 'rentab', 'retorno'],
  ar: ['استثمار', 'أرباح', 'ربح', 'عائد', 'أصول', 'ارتفاع السعر', 'توزيعات'],
};
