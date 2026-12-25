import {
  TITLE_SALE_FEE_BPS, TITLE_SALE_FEE_MIN_MINOR, TITLE_SALE_FEE_PAYER, USAGE_TAKE_BPS,
} from './noah-fee-policy.ts';

export type AkiraPspBearer = 'company' | 'creator';
export type AkiraPayoutBearer = 'payee' | 'company';

type AkiraRuleValues = {
  takeBps: number;
  pspBearer: AkiraPspBearer;
  thresholdMinor: number;
  minChargeMinor: number;
  offsetDefault: boolean;
  capDefaultMinor: number;
  capMaxMinor: number;
  graceDays: number;
  retryDays: readonly number[];
  payoutOpen: boolean;
  payoutMinMinor: number;
  payoutBearer: AkiraPayoutBearer;
  payoutStripeMonthlyMinor: number;
  payoutStripePerPayoutMinor: number;
  payoutStripeBps: number;
  payoutBankFeeMinor: number;
  payoutTerms: string;
  brokerFeeBps: number;
  brokerFeeTiers: readonly AkiraBrokerTier[];
  brokerFeePayer: 'seller' | 'buyer';
  brokerFeeMinMinor: number;
  bankFromMinor: number | null;
  testFeeBps: number;
  payerTerms: string;
  instantRail: 'akira_test' | 'stripe_card';
  creditOpen: boolean;
  titleOpen: boolean;
  portDayOnly: boolean;
  pspBearerZeroTake: AkiraPspBearer;
  brokerLineageShareBps: number;
};

export type AkiraRules = Readonly<AkiraRuleValues & { invalid: boolean }>;

/**
 * 遺伝子の作者へさかのぼる代の数（1 代前から 5 代前まで）。候補。第 2 段階を開ける前に本人が決める（R-noah-gene-08）。
 * 作者へ渡す割合は、下の brokerLineageShareBps（同じく候補）。この 2 つは、この file だけで決める（割合は docs/contracts/noah-akira-v1.rules.json に写しがある）。
 */
export const AKIRA_LINEAGE_GENERATIONS = 5;

/** docs/contracts/noah-akira-v1.rules.json の rules と sources。 */
export const AKIRA_DECIDED: Readonly<AkiraRuleValues> = Object.freeze({
  // 2026-12-11 17:59・18:17（本人「ゼロでいい。こっちは」。07 の 2026-12-11 の行。2026-12-13 18:54 の行でも同じ）: 利用者が作った Agent の使用（agent_usage）と買い切り（purchase）の会社の取り分は 0%。
  // 作者のいる行だけに効く（作者のいない行・会社が回す Agent は 10000 のまま）。決済の実費は pspBearerZeroTake（受け取る側）。率は lib/noah-fee-policy.ts から読む（R-noah-fees-01）。
  takeBps: USAGE_TAKE_BPS,
  // 今の決まり（決済の実費は Noah の手数料から持つ）。問 1 の確かめ待ち
  pspBearer: 'company',
  // 2026-10-10 の決定（初期しきい値 1,000 円）
  thresholdMinor: 1_000,
  // 決済会社の決まり（円の最小の請求額は 50 円）
  minChargeMinor: 50,
  // 問 4（2026-12-06）。本人が設定で止められる
  offsetDefault: true,
  // 問 5（2026-12-06）。画面で最初に見せる値。本人が保存するまで、その人の上限は 0
  capDefaultMinor: 3_000,
  // 問 5（2026-12-06）
  capMaxMinor: 30_000,
  // 問 6（2026-12-06）
  graceDays: 14,
  // 問 6（2026-12-06）
  retryDays: Object.freeze([3, 7]),
  // 2026-12-11 K: 関係者印を加えた後、払い出しを開ける。market/care は別設定で閉じたまま。
  payoutOpen: true,
  // 問 3（2026-12-06）
  payoutMinMinor: 3_000,
  // 問 3（2026-12-06）。受け取る人が持つのは、外の実費だけ。Noah の払い出しの手数料は 0（product-baseline の RQ15）
  payoutBearer: 'payee',
  // Stripe Connect の公表の料金（2026-12-05 確認）。払い出しのあった月に、受取先 1 つにつき 200 円
  payoutStripeMonthlyMinor: 200,
  // Stripe Connect の公表の料金（2026-12-05 確認）。払い出し 1 回に 250 円
  payoutStripePerPayoutMinor: 250,
  // Stripe Connect の公表の料金（2026-12-05 確認）。払い出しの額の 0.25%
  payoutStripeBps: 25,
  // 本人の銀行の振込手数料の実額。まだ聞いていない。0 の間は、会社が持つ
  payoutBankFeeMinor: 0,
  // 払い出しの実費の分担への、同意の文の版
  payoutTerms: 'akira-payout-1',
  // 問 10（2026-12-06）は 3%。2026-12-11 に 16% に置き換わった（本人 2026-12-08「いや16%」。07 の 2026-12-11 02:30 の行。task 221 の 3.2）
  // 率・払う人・最低額は lib/noah-fee-policy.ts から読む（R-noah-fees-03）
  brokerFeeBps: TITLE_SALE_FEE_BPS,
  // 段の表（task 221 の 3.1）。今は段が 1 つ。段を足すのは本人
  brokerFeeTiers: Object.freeze([Object.freeze({ upToMinor: null, bps: TITLE_SALE_FEE_BPS })]),
  // 手数料を払う人（本人 2026-12-09「売り手」。task 221 の 3.2）
  brokerFeePayer: TITLE_SALE_FEE_PAYER,
  // 2026-12-11 の決定「手数料の最低 5,000 円を外す」（問 10 の最低額は取り下げ）。2026-12-13 作業票 278
  brokerFeeMinMinor: TITLE_SALE_FEE_MIN_MINOR,
  // 問 11（2026-12-06）
  bankFromMinor: 50_000,
  // 試験用の決済会社の、見本の実費（Stripe の料金 3.6%）。本物のお金では使わない。
  // 応援の上乗せの率は、ここから読まない（lib/noah-fee-policy.ts の SUPPORT_SURCHARGE_BPS）
  testFeeBps: 360,
  // 支払い方法の保存の、同意の文の版
  payerTerms: 'akira-payer-2',
  // 2026-12-05 の決定（まずテスト台帳で）。stripe_card にするのは task 219 と、本番の前の紙の後
  instantRail: 'akira_test',
  // 2026-12-11 K: 取り込みの入口を開ける。集金の道は akira_test のまま。
  creditOpen: true,
  // 2026-12-11 K: 名義の売り買いを開ける。買い手本人確認は未実装のため市場は別に閉じる。
  titleOpen: true,
  // 2026-12-13（本人）: お金が実際に動くのは寄港日（月に 1 回。日は毎月、種から決める）だけ。設計: docs/noah/pass-cabin-ark-20261213.md の 5.1
  portDayOnly: true,
  // 2026-12-13（Claude の決め）: 会社の取り分が 0% の行は、決済の実費を受け取る側が持つ。同 5.4
  pspBearerZeroTake: 'creator',
  // 2026-12-13（Claude の決め）: 名義を売った時の 16% のうち、遺伝子の作者へ渡す割合（5000 = 半分 = 8%）。同 5.5
  // 16% の中で作者へ渡す割合（今は半分）は候補。第 2 段階を開ける前に本人が決める（R-noah-fees-03・R-noah-gene-08）
  brokerLineageShareBps: 5_000,
});

export const AKIRA_CLOSED: Readonly<AkiraRuleValues> = Object.freeze({
  ...AKIRA_DECIDED,
  capDefaultMinor: 0,
  capMaxMinor: 0,
  retryDays: Object.freeze([]),
  payoutOpen: false,
  payoutMinMinor: 99_999_999,
  brokerFeeBps: 0,
  brokerFeeTiers: Object.freeze([Object.freeze({ upToMinor: null, bps: 0 })]),
  brokerFeeMinMinor: 0,
  bankFromMinor: null,
  instantRail: 'akira_test',
  creditOpen: false,
  titleOpen: false,
  portDayOnly: true,
  pspBearerZeroTake: 'company',
  brokerLineageShareBps: 0,
});

export const AKIRA_MAX_AMOUNT_MINOR = AKIRA_CLOSED.payoutMinMinor;
export const AKIRA_BPS_DENOMINATOR = 10_000;

/**
 * 名義の仲介の手数料の段（task 221 の 3.1。設計は docs/noah/agent-market.md の 4.5）。
 * upToMinor は、その段が当てはまる代金の上の端（その額まで）。最後の段だけ null。bps は、その段の率（1 万分率）。
 */
export type AkiraBrokerTier = { upToMinor: number | null; bps: number };
/** 段の表の数の上限（task 221 の 3.1）。 */
export const AKIRA_BROKER_TIERS_MAX = 6;

/**
 * 段の表が正しいか。段は upToMinor の小さい順。最後の段だけ null。bps は 0〜10000。段は 1〜6 個。
 * 正しくない表は、設定の誤り（設定の読み方の決まりに合わせ、全部を安全な側に倒す）。
 */
export function isAkiraBrokerTiers(value: unknown): value is readonly AkiraBrokerTier[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > AKIRA_BROKER_TIERS_MAX) return false;
  let previous = 0;
  return value.every((tier: unknown, index) => {
    if (tier === null || typeof tier !== 'object' || Array.isArray(tier)) return false;
    const keys = Object.keys(tier);
    if (keys.length !== 2 || !keys.includes('upToMinor') || !keys.includes('bps')) return false;
    const { upToMinor, bps } = tier as Record<string, unknown>;
    if (!integerIn(bps, 0, AKIRA_BPS_DENOMINATOR)) return false;
    const last = index === value.length - 1;
    if (last) return upToMinor === null;
    if (!integerIn(upToMinor, previous + 1, Number.MAX_SAFE_INTEGER)) return false;
    previous = upToMinor;
    return true;
  });
}

function integerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isAmount(value: unknown) {
  return integerIn(value, 0, AKIRA_MAX_AMOUNT_MINOR);
}

function isChargeAmount(value: unknown) {
  return integerIn(value, AKIRA_DECIDED.minChargeMinor, AKIRA_MAX_AMOUNT_MINOR);
}

function isBps(value: unknown) {
  return integerIn(value, 0, AKIRA_BPS_DENOMINATOR);
}

function isDays(value: unknown): value is number {
  return integerIn(value, 1, 60);
}

function isBoolean(value: unknown) {
  return typeof value === 'boolean';
}

function isTerms(value: unknown) {
  if (typeof value !== 'string') return false;
  const length = Array.from(value).length;
  return length >= 1 && length <= 80;
}

const RULE_CHECKS = {
  takeBps: isBps,
  pspBearer: value => value === 'company' || value === 'creator',
  thresholdMinor: isAmount,
  minChargeMinor: isChargeAmount,
  offsetDefault: isBoolean,
  capDefaultMinor: isAmount,
  capMaxMinor: isAmount,
  graceDays: isDays,
  retryDays: value => Array.isArray(value) && value.length <= 5
    && value.every((day, i) => isDays(day) && (i === 0 || day > value[i - 1])),
  payoutOpen: isBoolean,
  payoutMinMinor: isAmount,
  payoutBearer: value => value === 'payee' || value === 'company',
  payoutStripeMonthlyMinor: isAmount,
  payoutStripePerPayoutMinor: isAmount,
  payoutStripeBps: isBps,
  payoutBankFeeMinor: isAmount,
  payoutTerms: isTerms,
  brokerFeeBps: isBps,
  brokerFeeTiers: isAkiraBrokerTiers,
  brokerFeePayer: value => value === 'seller' || value === 'buyer',
  brokerFeeMinMinor: isAmount,
  bankFromMinor: value => value === null || isChargeAmount(value),
  testFeeBps: isBps,
  payerTerms: isTerms,
  instantRail: value => value === 'akira_test' || value === 'stripe_card',
  creditOpen: isBoolean,
  titleOpen: isBoolean,
  portDayOnly: isBoolean,
  pspBearerZeroTake: value => value === 'company' || value === 'creator',
  brokerLineageShareBps: isBps,
} satisfies Record<keyof AkiraRuleValues, (value: unknown) => boolean>;

const DECIDED_RULES: AkiraRules = Object.freeze({ ...AKIRA_DECIDED, invalid: false });
const CLOSED_RULES: AkiraRules = Object.freeze({ ...AKIRA_CLOSED, invalid: true });

/** lib/noah-fee-policy.ts の決めた値。設定では変えられない（R-noah-fees-01・03）。違う値は、設定の誤り。 */
function keepsPolicyRates(rules: AkiraRuleValues): boolean {
  return rules.takeBps === USAGE_TAKE_BPS && rules.brokerFeeBps === TITLE_SALE_FEE_BPS
    && rules.brokerFeeTiers.length === 1 && rules.brokerFeeTiers[0].bps === TITLE_SALE_FEE_BPS
    && rules.brokerFeePayer === TITLE_SALE_FEE_PAYER && rules.brokerFeeMinMinor === TITLE_SALE_FEE_MIN_MINOR;
}

export function parseAkiraRules(value: unknown): AkiraRules {
  const rules = readRules(value);
  return rules.invalid || keepsPolicyRates(rules) ? rules : CLOSED_RULES;
}

/** 試験だけの口。昔の率（10%・3%・買い手払い）で作った行の計算を確かめるために、率も変えられる。動く側の file から呼ばない（試験で見張る）。 */
export function akiraRulesForTest(overrides: Partial<AkiraRuleValues>): AkiraRules {
  return readRules(JSON.stringify(overrides));
}

function readRules(value: unknown): AkiraRules {
  if (value === undefined || value === null || value === '') return DECIDED_RULES;
  if (typeof value !== 'string') return CLOSED_RULES;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return CLOSED_RULES;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return CLOSED_RULES;

  for (const [key, entry] of Object.entries(parsed)) {
    if (!Object.hasOwn(RULE_CHECKS, key) || !RULE_CHECKS[key as keyof AkiraRuleValues](entry)) {
      return CLOSED_RULES;
    }
  }

  const override = parsed as Partial<AkiraRuleValues>;
  const rules = { ...AKIRA_DECIDED, ...override };
  // 段の表を渡さず、率だけを渡した時は、その率の 1 段として読む（task 221 の 3.2。前の動きを残す）。
  if (override.brokerFeeBps !== undefined && override.brokerFeeTiers === undefined) {
    rules.brokerFeeTiers = Object.freeze([Object.freeze({ upToMinor: null, bps: override.brokerFeeBps })]);
  }
  if (rules.capDefaultMinor > rules.capMaxMinor) return CLOSED_RULES;
  return Object.freeze({
    ...rules, retryDays: Object.freeze(rules.retryDays),
    brokerFeeTiers: Object.freeze(rules.brokerFeeTiers.map(tier => Object.freeze({ ...tier }))), invalid: false,
  });
}

export function parseAkiraFlags(env: Record<string, string | undefined>) {
  const merchant = env.NOAH_AKIRA_MERCHANT?.trim();
  return {
    open: env.NOAH_AKIRA === 'on',
    realm: env.SKY_PAYMENTS_MODE === 'live' && env.NOAH_AKIRA_LIVE === 'approved' ? 'live' : 'test',
    merchant: merchant && isTerms(merchant) ? merchant : null,
  } as const;
}
