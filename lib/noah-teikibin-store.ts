/**
 * 定期便の台帳の読み書き（task 124。仕様: docs/noah/spec-124-teikibin-ledger.md の 4 章・7 章）。
 *
 * 誰が操作してよいか（審査者か・本人か）は、入口（lib/noah-teikibin-api.ts）が決める。ここは、規則（R2〜R13・R18・R19）を守って読み書きするだけ。
 * 締めは、途中で止まっても、同じ操作をもう一度送れば、保存した結果から続ける（7.2 章の 6）。違う中身の送り直しは断る（R18）。
 * 有料の差し引きは、その締めの値段に同意した人からだけ（同意の行に、同意した金額・適用する月・文面の版・同意と撤回の時刻を残す。R7）。
 * 締めた月の記録は変えず、直しは、元の記録・元の月・理由・承認した人を結んで、後の開いている月に入れる（R19）。
 * 生の口座番号・回線番号は、ここに来ない（入口で HMAC にしてから渡す）。身元の鍵は、画面へ返さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahArkCounted, noahArkMonthStart, type NoahArkState } from './noah-ark.ts';
import type { NoahPlanSource } from './noah-plan.ts';
import { noahTrialPayoutNeedsStart, noahTrialPayoutProblem } from './noah-trial-reach.ts';
import {
  TEIKIBIN_ARK_CHILDREN_MAX,
  TEIKIBIN_CLAIM_TABLES,
  TEIKIBIN_CLAIMS_PER_RUN,
  TEIKIBIN_LEDGER_TABLES,
  TEIKIBIN_LIMITS,
  TEIKIBIN_PLAN_TERMS_LEGACY,
  TEIKIBIN_PLAN_TERMS_VERSION,
  TEIKIBIN_SENT_TABLES,
  TEIKIBIN_TABLES,
  TeikibinClaimed,
  emptyTeikibinSums,
  teikibinCanonicalInput,
  teikibinClose,
  teikibinCoverage,
  teikibinCursorText,
  teikibinDigest,
  teikibinMonthOf,
  teikibinNewCode,
  teikibinNextMonth,
  teikibinPayoutCsv,
  teikibinPreviousMonth,
  type NoahTeikibinFlags,
  type TeikibinCloseInput,
  type TeikibinContributionKind,
  type TeikibinCursor,
  type TeikibinEntryKind,
  type TeikibinForm,
  type TeikibinGoodsState,
  type TeikibinLine,
  type TeikibinMethod,
  type TeikibinPayoutState,
  type TeikibinOrigin,
  type TeikibinSource,
} from './noah-teikibin.ts';

export type TeikibinDependencies = {
  db: D1Database;
  now: () => number;
  /** 行の ID（試験で差し替える）。 */
  uuid?: () => string;
  /** 受け取り番号の乱数（試験で差し替える）。 */
  random?: (size: number) => Uint8Array;
  /**
   * 300 人の到達を確定した次の月（YYYY-MM。確定していなければ null。lib/noah-trial.ts の noahTrialStartMonth）。
   * 本人の分と有料の差し引きは、この月の締めから（docs/noah/trial-300.md の 11 章）。渡さない台では、開始の月を見ない。
   */
  trialStartMonth?: () => Promise<string | null>;
  /**
   * こどもの Ark を締めの人数に足すか（作業票 286。切り替え NOAH_ARK_CHILDREN が on の時だけ真。既定は閉）。
   * 閉じている時は、こどもの表を読まず、締めの入力・要約・結果は今までと同じ。
   */
  arkChildren?: boolean;
};

type PersonRow = {
  id: string;
  owner_id: string;
  code: string;
  identity_key: string | null;
  method: TeikibinMethod | null;
  verified_by: string | null;
  verified_at: number | null;
  revoked_at: number | null;
  revoked_by: string | null;
  revoke_reason: string | null;
  plan_opt_in: number;
  created_at: number;
  /** 撤回していない有料の同意（PERSON_SELECT の LEFT JOIN。無ければ null）。 */
  consent_id?: string | null;
  consent_price?: number | null;
  consent_from?: string | null;
  consent_terms?: string | null;
  consent_at?: number | null;
  /** 値段が決まる前の同意（consent_price が null）が結び付いた、最初の値段。 */
  consent_first_price?: number | null;
};
type EntryRow = {
  id: string;
  month: string;
  kind: TeikibinEntryKind;
  amount_minor: number;
  source: TeikibinSource;
  reference: string;
  note: string;
  recorded_by: string;
  created_at: number;
  voided_at: number | null;
  voided_by: string | null;
  void_reason: string | null;
  /** この行が訂正の直しなら、元の記録・元の月・理由・承認した人（entrySelect の LEFT JOIN）。 */
  corr_original_id?: string | null;
  corr_original_month?: string | null;
  corr_original_reference?: string | null;
  corr_reason?: string | null;
  corr_approved_by?: string | null;
  corr_approved_at?: number | null;
  /** 入金の元（noah_teikibin_entry_origins）。入金でない行と、0102 の前の入金は null。 */
  origin?: TeikibinOrigin | null;
};
/** 締めた月の記録を、後の月の直しが指している時の、その直し（元の月の画面に出す）。 */
type CorrectedByRow = {
  original_entry_id: string;
  entry_id: string;
  applied_month: string;
  kind: TeikibinEntryKind;
  amount_minor: number;
  reason: string;
  voided_at: number | null;
};
type ContributionRow = {
  id: string;
  month: string;
  person_id: string;
  kind: TeikibinContributionKind;
  accepted_units: number;
  unit_rate_minor: number;
  reference: string;
  recorded_by: string;
  created_at: number;
  voided_at: number | null;
  voided_by: string | null;
  void_reason: string | null;
  code?: string;
};
type MonthRow = {
  month: string;
  state: 'closing' | 'closed';
  form: TeikibinForm;
  reserve_bps: number;
  dividend_bps: number;
  plan_price_minor: number | null;
  people: number;
  lines: number;
  net_cash_minor: number;
  fees_minor: number;
  reserve_minor: number;
  surplus_minor: number;
  pool_minor: number;
  company_minor: number;
  shortfall_minor: number;
  settlement?: string;
  /** 前の月から足した端数と、次の月へ回す端数（MONTH_CARRY。0102 より前の締めは null）。 */
  carry_in_minor?: number | null;
  carry_out_minor?: number | null;
  digest: string;
  closed_by: string;
  started_at: number;
  closed_at: number | null;
};
type LineRow = {
  month: string;
  person_id: string;
  fee_minor: number;
  dividend_minor: number;
  deduction_minor: number;
  cash_minor: number;
  goods_minor: number;
  paid_plan: number;
  payout_state: TeikibinPayoutState;
  payout_ref: string | null;
  paid_by: string | null;
  paid_at: number | null;
  goods_state: TeikibinGoodsState;
  goods_ref: string | null;
  assigned_by: string | null;
  assigned_at: number | null;
  code?: string;
  form?: TeikibinForm;
  month_state?: 'closing' | 'closed';
};

/** 締めた結果の、保存の形（1 人 1 行の配列。並びは settleCompanyOrder の並び＝受け取る人の ID の順）。 */
type SavedLine = [string, number, number, number, number, number, 0 | 1, 'none' | 'pending', 'none' | 'pending'];

export type TeikibinCloseParams = {
  form: TeikibinForm;
  reserveBps: number;
  dividendBps: number;
  planPriceMinor: number | null;
};

const CLOSED_MONTH = '締めた月は変えられません。次の月に調整の行を入れてください。';
const LATER_CLOSED = '後の月が締めてあります。';
const MONTH_RUNNING = '月が終わってから締めてください。';
const TOO_MANY = 'この月の数が上限を超えています。';
const DUPLICATE_REFERENCE = '同じ番号の記録が、違う内容であります。';
const ALREADY_CLOSED = 'この月はもう締めてあります。';
const DIFFERENT_CLOSE = 'この月は、違う中身（渡し方・率・値段）で締めてあります。違う中身の送り直しは受けません。直す時は、訂正を後の月に入れてください。';
const PRICE_CHANGED = '有料の値段が変わりました。画面を読み直して、今の値段を確かめてから選んでください。';
const TERMS_CHANGED = '有料の説明が新しくなりました。画面を読み直してから選んでください。';
const NOT_PRICED = '今は有料を選べません。値段が決まった後に、もう一度選んでください。';

/** 受け取る人と、その人の撤回していない有料の同意（1 人に 1 つまで）。値段が決まる前の同意は、その後に初めて決めた値段に結び付く。 */
const PERSON_SELECT = `SELECT p.*, c.id AS consent_id, c.price_minor AS consent_price, c.from_month AS consent_from, c.terms_version AS consent_terms,
       c.consented_at AS consent_at,
       (SELECT m.plan_price_minor FROM noah_teikibin_months m
         WHERE c.price_minor IS NULL AND m.month >= c.from_month AND m.plan_price_minor IS NOT NULL ORDER BY m.month LIMIT 1) AS consent_first_price
  FROM noah_teikibin_people p LEFT JOIN noah_teikibin_plan_consents c ON c.person_id=p.id AND c.withdrawn_at IS NULL`;
/** 入金と費用の記録と、それが訂正の直しなら、元の記録・元の月・理由・承認した人。 */
const entrySelect = (origins: boolean) => `SELECT e.*, c.original_entry_id AS corr_original_id, c.original_month AS corr_original_month, o.reference AS corr_original_reference,
       c.reason AS corr_reason, c.approved_by AS corr_approved_by, c.approved_at AS corr_approved_at, ${origins ? 'g.origin' : 'NULL AS origin'}
  FROM noah_teikibin_entries e LEFT JOIN noah_teikibin_corrections c ON c.entry_id=e.id LEFT JOIN noah_teikibin_entries o ON o.id=c.original_entry_id
       ${origins ? 'LEFT JOIN noah_teikibin_entry_origins g ON g.entry_id=e.id' : ''}`;
const ORIGINS_TABLE = 'noah_teikibin_entry_origins';
const ORIGINS_MISSING = 'drizzle/0102_noah_income_evidence.sql を本番の DB に当てるまで、新しい入金の記録と締めはできません。';

// ---------------------------------------------------------------------------
// 「送った」の印と、戻ってきた振込（W-noah-distribution-5。表は drizzle/0144_noah_teikibin_sent.sql）
// ---------------------------------------------------------------------------

const SENT_MISSING = 'drizzle/0144_noah_teikibin_sent.sql を DB に当てるまで、戻ってきた振込の記録はできません。振込済みの記録は、今までどおり書けます。';
const NOT_PENDING = 'この行は、振込待ちではありません。';
const REF_USED = 'この振込の番号は、もう使われています。';
/** 印が断られた時の文の終わり。振り込んだ後に断られた人へ、もう一度送る元にしない（W-noah-distribution-5）。 */
const DO_NOT_RESEND = 'もう振り込んだ時は、送り直さないでください。';
const SENT_OVER = `この印を付けると、この月の締めで配ると決まった額を超えます。印は付けていません。台帳を確かめてください。${DO_NOT_RESEND}`;
const SENT_TWICE = `この人には、この月の「送った」の印が、もうあります。印は付けていません。台帳を確かめてください。${DO_NOT_RESEND}`;
/** 別の番号の印が、もうある（別の運営が先に印を付けた・印の表が入る前に振込済みにした）。お金が 2 回出た手がかりなので、ほかの断りと分ける。 */
const SENT_BY_OTHER = '別の振込の番号で、もう印があります。あなたも振り込んだ時は、2 重の振込です。運営の中で確かめてください。';
/** 受け取り残高へ、もう入れてある（行の番号が akira: で始まる）。その人にあるのは振込の番号ではないので、上の文と分ける。 */
const SENT_TO_BALANCE = '受け取り残高へ、もう入れてあります。あなたも振り込んだ時は、2 重です。運営の中で確かめてください。';
const RETURN_REF_SAME = '戻ってきた入金の番号には、送った時の振込の番号ではなく、銀行の明細にある、戻りの入金の番号を入力してください。';
const RETURN_REF_USED = 'この戻ってきた入金の番号は、もう使われています。銀行の明細を確かめてください。';
const RETURNED_BY_OTHER = 'この振込は、別の入金の番号で、もう戻してあります。変わりませんでした。銀行の明細を確かめてください。';
/** 戻っていない印（戻った記録が無い印）だけを選ぶ条件。alias は、印の表の別名。 */
const liveMark = (alias: string) => `NOT EXISTS (SELECT 1 FROM noah_teikibin_sent_returns r WHERE r.mark_id=${alias}.id)`;
/**
 * その月の締めで、現金で配ると決まった額（円）。月の締めの行だけから出す（人ごとの行は数えない）。
 * 現金の月: 作業料 + 等分（等分に回した額 + 前の月から足した端数 − 次の月へ回す端数）− 有料の差し引き。定期便（物）の月: 作業料だけ。
 * 締めた月の行は変わらないので、この額も変わらない。
 */
const DECIDED_CASH = `CASE WHEN form='cash'
    THEN fees_minor + pool_minor + COALESCE(json_extract(settlement, '$.settlement.carryInMinor'), 0)
       - COALESCE(json_extract(settlement, '$.settlement.carryOutMinor'), 0) - COALESCE(json_extract(settlement, '$.deductionsMinor'), 0)
    ELSE fees_minor END`;
const decidedCash = (month: string) => `(SELECT ${DECIDED_CASH} FROM noah_teikibin_months WHERE month=${month} AND state='closed')`;
/** その人・その月の、何回目の送りか（戻った記録の数 + 1）。line は、人ごとの行の別名。 */
const nextAttempt = (line: string) =>
  `(SELECT COUNT(*) FROM noah_teikibin_sent_returns r JOIN noah_teikibin_sent_marks k ON k.id=r.mark_id WHERE k.month=${line}.month AND k.person_id=${line}.person_id) + 1`;
/**
 * 合計の上限（1 か月に送る額の合計は、その月の締めで配ると決まった額まで）。印を足す文の中で確かめる（読んでから書く間に、別の印が入っても超えない）。
 * 2 つの数え方の両方で見る: 戻っていない印の額の合計と、振込済みの行（印の表が無い時に書いた行・受け取り残高へ入れた行を含む）の額の合計。
 */
const roomFor = (line: string) => `(SELECT COALESCE(SUM(k.amount_minor), 0) FROM noah_teikibin_sent_marks k WHERE k.month=${line}.month AND ${liveMark('k')}) + ${line}.cash_minor <= ${decidedCash(`${line}.month`)}
           AND (SELECT COALESCE(SUM(p.cash_minor), 0) FROM noah_teikibin_lines p WHERE p.month=${line}.month AND p.payout_state='paid') + ${line}.cash_minor <= ${decidedCash(`${line}.month`)}`;

// ---------------------------------------------------------------------------
// 銀行で送る前に置く「送る予定」（4.10 章。表は drizzle/0145_noah_teikibin_send_claims.sql）
// ---------------------------------------------------------------------------

const CLAIMS_MISSING = 'drizzle/0145_noah_teikibin_send_claims.sql を DB に当てるまで、送る予定は置けません。';
const CLAIM_FIRST = 'あなたの送る予定が、まだありません。先に「送る予定」を置いてから、振込の表を出してください。';
const CLAIM_OF_OTHER = 'この人は、別の運営の送る予定に入っています。終わらせられるのは、予定を置いた運営だけです。';
const CLAIM_HOLD = '送る予定がある人は、保留にできません。まだ送っていない時は、先に予定を終わらせてください。';
/** 終わっていない予定（生きた予定）だけを選ぶ条件。alias は、予定の表の別名。 */
const liveClaim = (alias: string) => `NOT EXISTS (SELECT 1 FROM noah_teikibin_send_claim_ends z WHERE z.claim_id=${alias}.id)`;
/** その行（人・月）に、生きた予定がある。line は、人ごとの行の別名。by が真の時は、予定を置いた運営も比べる（? が 1 つ増える）。 */
const lineClaimed = (line: string, by = false) => `EXISTS (SELECT 1 FROM noah_teikibin_send_claims c WHERE ${by ? 'c.claimed_by=? AND ' : ''}c.month=${line}.month AND c.person_id=${line}.person_id AND ${liveClaim('c')})`;
/** 送る人の表に出す、だれが送る予定かの一覧の数の上限（受け取り番号の順）。 */
const CLAIMS_SHOWN = 500;

/** 送る人の表に出す、戻った記録の数の上限（新しい順）。 */
const SENT_RETURNS_SHOWN = 200;

/** 同意した金額（値段が決まる前の同意は、その後に初めて決めた値段。まだ決まっていなければ null）。 */
const agreedPrice = (row: PersonRow) => row.consent_price ?? row.consent_first_price ?? null;
const planConsentView = (row: PersonRow) =>
  row.consent_id
    ? { priceMinor: agreedPrice(row), fromMonth: row.consent_from ?? null, termsVersion: row.consent_terms ?? null, consentedAt: row.consent_at ?? null }
    : null;

/** 受け取る人を、運営の画面へ返す形（身元の鍵は返さない）。 */
export function teikibinPersonView(row: PersonRow) {
  return {
    code: row.code,
    verified: row.verified_at !== null,
    method: row.method,
    verifiedAt: row.verified_at,
    revoked: row.revoked_at !== null,
    revokedAt: row.revoked_at,
    revokeReason: row.revoke_reason,
    planOptIn: row.consent_id ? true : row.consent_id === undefined && row.plan_opt_in === 1,
    planConsent: planConsentView(row),
    createdAt: row.created_at,
  };
}
const entryView = (row: EntryRow, correctedBy: readonly CorrectedByRow[] = []) => ({
  id: row.id,
  month: row.month,
  kind: row.kind,
  amountMinor: row.amount_minor,
  source: row.source,
  origin: row.origin ?? null,
  reference: row.reference,
  note: row.note,
  createdAt: row.created_at,
  voided: row.voided_at !== null,
  voidedAt: row.voided_at,
  voidReason: row.void_reason,
  /** この行が、締めた月の記録の直しなら、その結び付き（元の記録・元の月・理由・承認した人。反映する月は、この行の月）。 */
  correction: row.corr_original_id
    ? {
        originalId: row.corr_original_id,
        originalMonth: row.corr_original_month ?? null,
        originalReference: row.corr_original_reference ?? null,
        reason: row.corr_reason ?? null,
        approvedBy: row.corr_approved_by ?? null,
        approvedAt: row.corr_approved_at ?? null,
      }
    : null,
  /** この行を、後の月で直した行（元の月の画面に出す）。 */
  correctedBy: correctedBy.map((item) => ({
    entryId: item.entry_id,
    month: item.applied_month,
    kind: item.kind,
    amountMinor: item.amount_minor,
    reason: item.reason,
    voided: item.voided_at !== null,
  })),
});
const contributionView = (row: ContributionRow) => ({
  id: row.id,
  month: row.month,
  code: row.code ?? null,
  kind: row.kind,
  units: row.accepted_units,
  rateMinor: row.unit_rate_minor,
  feeMinor: row.accepted_units * row.unit_rate_minor,
  reference: row.reference,
  createdAt: row.created_at,
  voided: row.voided_at !== null,
  voidReason: row.void_reason,
});
/** 締めの結果（JSON）から、端数だけを読む列。 */
const MONTH_CARRY = "json_extract(settlement, '$.settlement.carryInMinor') AS carry_in_minor, json_extract(settlement, '$.settlement.carryOutMinor') AS carry_out_minor";
const monthView = (row: MonthRow) => ({
  month: row.month,
  state: row.state,
  form: row.form,
  reserveBps: row.reserve_bps,
  dividendBps: row.dividend_bps,
  planPriceMinor: row.plan_price_minor,
  people: row.people,
  lines: row.lines,
  netCashMinor: row.net_cash_minor,
  feesMinor: row.fees_minor,
  reserveMinor: row.reserve_minor,
  surplusMinor: row.surplus_minor,
  poolMinor: row.pool_minor,
  // 配った合計 = poolMinor + carryInMinor − carryOutMinor（割り切れない端数は次の月へ回す）。
  carryInMinor: row.carry_in_minor ?? 0,
  carryOutMinor: row.carry_out_minor ?? 0,
  companyMinor: row.company_minor,
  shortfallMinor: row.shortfall_minor,
  closedAt: row.closed_at,
});
const lineView = (row: LineRow) => ({
  month: row.month,
  code: row.code ?? null,
  form: row.form ?? null,
  feeMinor: row.fee_minor,
  dividendMinor: row.dividend_minor,
  deductionMinor: row.deduction_minor,
  cashMinor: row.cash_minor,
  goodsMinor: row.goods_minor,
  paidPlan: row.paid_plan === 1,
  payoutState: row.payout_state,
  payoutRef: row.payout_ref,
  paidAt: row.paid_at,
  goodsState: row.goods_state,
  goodsRef: row.goods_ref,
  assignedAt: row.assigned_at,
});
/** 利用者に返す形（振込の番号・割当の ID・運営の名は返さない）。 */
const userLineView = (row: LineRow) => ({
  month: row.month,
  form: row.form ?? 'cash',
  feeMinor: row.fee_minor,
  dividendMinor: row.dividend_minor,
  deductionMinor: row.deduction_minor,
  cashMinor: row.cash_minor,
  goodsMinor: row.goods_minor,
  paidPlan: row.paid_plan === 1,
  payoutState: row.payout_state,
  goodsState: row.goods_state,
  paidAt: row.paid_at,
  // 払い済みの行が、アキラ決済の受け取り残高へ入れた物か、銀行振込か（task 216 の手順 7。番号そのものは返さない）。
  payoutVia: row.payout_state === 'paid' ? (row.payout_ref?.startsWith('akira:') ? 'balance' as const : 'bank' as const) : null,
});

const isUnique = (error: unknown) => /UNIQUE/iu.test(String(error instanceof Error ? error.message : error));

/** 要る表が全部あると確かめた D1（表は消さないので、あると分かった後は、もう読まない）。無い間は、毎回確かめる。 */
const READY_DATABASES = new WeakSet<object>();
/** 印の表（TEIKIBIN_SENT_TABLES）があると確かめた D1。無い間は、毎回確かめる。 */
const SENT_DATABASES = new WeakSet<object>();
/** 「送る予定」の表（0145）と印の表（0144）の 4 つがあると、一度確かめた DB。 */
const CLAIM_DATABASES = new WeakSet<object>();

/** 締めの率と値段が、保存した締めと同じか（R18。違う中身の送り直しを断る）。 */
const sameCloseParams = (row: MonthRow, params: TeikibinCloseParams) =>
  row.form === params.form && row.reserve_bps === params.reserveBps && row.dividend_bps === params.dividendBps && (row.plan_price_minor ?? null) === params.planPriceMinor;

export function createNoahTeikibinStore(deps: TeikibinDependencies) {
  const { db } = deps;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  const personByOwner = (owner: string) => one<PersonRow>(`${PERSON_SELECT} WHERE p.owner_id=?`, owner);
  const personByCode = (code: string) => one<PersonRow>(`${PERSON_SELECT} WHERE p.code=?`, code);
  const monthRow = (month: string) => one<MonthRow>(`SELECT *, ${MONTH_CARRY} FROM noah_teikibin_months WHERE month=?`, month);

  // -------------------------------------------------------------------------
  // 開けられるか（要る D1 の表があるか。切り替えと鍵は lib/noah-teikibin.ts の parseNoahTeikibinFlags）
  // -------------------------------------------------------------------------

  /** 無い表（TEIKIBIN_TABLES のうち、D1 に無い物）。 */
  async function missingTables(): Promise<string[]> {
    if (READY_DATABASES.has(db)) return [];
    const rows = await all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${TEIKIBIN_TABLES.map(() => '?').join(', ')})`,
      ...TEIKIBIN_TABLES,
    );
    const present = new Set(rows.map((row) => row.name));
    const missing = TEIKIBIN_TABLES.filter((name) => !present.has(name));
    if (!missing.length) READY_DATABASES.add(db);
    return missing;
  }
  /** 利用者に開けられるか。入金の元の表（0102）だけが無い時は、利用者の頁と有料の読み方は今までどおり動く（元を使うのは、運営の新しい入金と締めだけ）。 */
  const tablesReady = async () => (await missingTables()).every((name) => name === ORIGINS_TABLE);
  /** 入金の元の表（0102）があるか。無い間は、元を読まずに、運営の画面を今までどおり動かす。 */
  const originsReady = async () => !(await missingTables()).includes(ORIGINS_TABLE);
  const selectEntries = async () => entrySelect(await originsReady());
  /** 「送った」の印の表（0144）が 2 つともあるか。無い間は、振込済みの記録を今までどおりに書き、今ある口の返事を変えない。 */
  async function sentReady(): Promise<boolean> {
    if (SENT_DATABASES.has(db)) return true;
    const rows = await all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${TEIKIBIN_SENT_TABLES.map(() => '?').join(', ')})`,
      ...TEIKIBIN_SENT_TABLES,
    );
    if (rows.length !== TEIKIBIN_SENT_TABLES.length) return false;
    SENT_DATABASES.add(db);
    return true;
  }
  /** 「送る予定」を使えるか（印の表 0144 と、予定の表 0145 が、全部ある）。 */
  async function claimsReady(): Promise<boolean> {
    if (CLAIM_DATABASES.has(db)) return true;
    const names = [...TEIKIBIN_SENT_TABLES, ...TEIKIBIN_CLAIM_TABLES];
    const rows = await all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type='table' AND name IN (${names.map(() => '?').join(', ')})`, ...names);
    if (rows.length !== names.length) return false;
    CLAIM_DATABASES.add(db);
    return true;
  }
  /**
   * 送る人の表と CSV を、2 段の形（予定を置いた人だけを出す）にするか。設定が開いている時か、その月に予定が 1 つでもある時。
   * 設定が閉じていて、だれも予定を置いていない間は、前からの形のまま（返事は 1 文字も変わらない）。
   */
  const claimsUsed = async (month: string, open: boolean) =>
    (await claimsReady()) && (open || (await one<{ used: number }>('SELECT 1 AS used FROM noah_teikibin_send_claims WHERE month=? LIMIT 1', month)) !== null);

  // -------------------------------------------------------------------------
  // 有料の値段と、同意を当てはめる月
  // -------------------------------------------------------------------------

  /** 今の有料の値段（最後に締めた月の値段。無ければ null）。利用者の画面に出す値段と同じ。 */
  async function currentPlanPrice() {
    return (await one<{ price: number | null }>("SELECT plan_price_minor AS price FROM noah_teikibin_months WHERE state='closed' ORDER BY month DESC LIMIT 1"))?.price ?? null;
  }
  /**
   * 今同意すると、差し引ける最初の締めの月。もう締めた（締めの途中の）月の次で、今の月の前の月より前にはしない。
   * 例: 12 月 5 日に、11 月をまだ締めていなければ 11 月分の締めから。11 月を締めた後なら 12 月分の締めから。
   */
  async function planFromMonth() {
    const latest = (await one<{ month: string | null }>('SELECT MAX(month) AS month FROM noah_teikibin_months'))?.month ?? null;
    const candidates = [TEIKIBIN_LIMITS.firstMonth, teikibinPreviousMonth(teikibinMonthOf(now()))];
    if (latest) candidates.push(teikibinNextMonth(latest));
    return candidates.sort().at(-1)!;
  }
  async function refuseClosed(month: string) {
    if (await one<{ state: string }>('SELECT state FROM noah_teikibin_months WHERE month=?', month)) throw new NoahAgentError(CLOSED_MONTH, 409);
  }
  async function sumsOf(month: string) {
    const sums = emptyTeikibinSums();
    const rows = await all<{ kind: TeikibinEntryKind; total: number }>(
      'SELECT kind, SUM(amount_minor) AS total FROM noah_teikibin_entries WHERE month=? AND voided_at IS NULL GROUP BY kind',
      month,
    );
    for (const row of rows) sums[row.kind] = Number(row.total);
    return sums;
  }
  /** 締めた月の行を、受け取り番号つきで読む。締めの途中の月は読まない。 */
  const lineOf = (month: string, code: string) =>
    one<LineRow>(
      `SELECT l.*, p.code, m.form, m.state AS month_state FROM noah_teikibin_lines l
        JOIN noah_teikibin_people p ON p.id=l.person_id JOIN noah_teikibin_months m ON m.month=l.month
       WHERE l.month=? AND p.code=?`,
      month,
      code,
    );
  async function requireLine(month: string, code: string) {
    const line = await lineOf(month, code);
    if (!line) throw new NoahAgentError('その月の、その受け取り番号の行がありません。', 404);
    if (line.month_state !== 'closed') throw new NoahAgentError('締めの途中です。もう一度「締める」を押してください。', 409);
    return line;
  }

  // -------------------------------------------------------------------------
  // 本人
  // -------------------------------------------------------------------------

  /** 受け取りを申し込む。あれば今の行を返す。受け取り番号がぶつかった時だけ、作り直す。 */
  async function join(owner: string) {
    const existing = await personByOwner(owner);
    if (existing) return existing;
    for (let attempt = 0; attempt < 5; attempt++) {
      await run(
        'INSERT OR IGNORE INTO noah_teikibin_people(id, owner_id, code, plan_opt_in, created_at) VALUES (?, ?, ?, 0, ?)',
        uuid(),
        owner,
        teikibinNewCode(deps.random),
        now(),
      );
      const row = await personByOwner(owner);
      if (row) return row;
    }
    throw new NoahAgentError('受け取り番号を作れませんでした。もう一度試してください。', 503);
  }

  /**
   * 有料を本人の分から払うかを選ぶ（R7）。
   * - 選ぶ時は、同意の行を足す: 同意した金額（今の値段）・適用する月・文面の版・同意の時刻。前の同意は撤回の時刻を入れて残す。
   * - 画面が送った値段（shown.priceMinor）か文面の版（shown.termsVersion）が今の物と違えば、断る（読み直してもらう）。
   * - 値段も版も送らない前の送り方は、今の値段（無ければ、値段が決まる前の同意）と前の版で残す。値段を一度決めた後で、今の値段が無い時は断る。
   * - やめる時は、撤回の時刻を入れる（行は残す）。
   */
  async function setPlan(owner: string, optIn: boolean, shown: { priceMinor?: number; termsVersion?: string } = {}) {
    const person = await personByOwner(owner);
    if (!person) throw new NoahAgentError('先に受け取りを申し込んでください。', 409);
    const at = now();
    const withdraw = (id: string) =>
      db.prepare('UPDATE noah_teikibin_plan_consents SET withdrawn_at=MAX(?, consented_at) WHERE id=? AND withdrawn_at IS NULL').bind(at, id);
    if (!optIn) {
      await db.batch([
        ...(person.consent_id ? [withdraw(person.consent_id)] : []),
        db.prepare('UPDATE noah_teikibin_people SET plan_opt_in=0 WHERE id=?').bind(person.id),
      ]);
      return personByOwner(owner);
    }
    const price = await currentPlanPrice();
    if (shown.priceMinor !== undefined && shown.priceMinor !== price) throw new NoahAgentError(PRICE_CHANGED, 409);
    if (shown.termsVersion !== undefined && shown.termsVersion !== TEIKIBIN_PLAN_TERMS_VERSION) throw new NoahAgentError(TERMS_CHANGED, 409);
    if (price === null && (await one<{ ok: number }>('SELECT 1 AS ok FROM noah_teikibin_months WHERE plan_price_minor IS NOT NULL LIMIT 1'))) {
      throw new NoahAgentError(NOT_PRICED, 409);
    }
    const terms = shown.termsVersion ?? TEIKIBIN_PLAN_TERMS_LEGACY;
    // 同じ値段・同じ版の同意が、もうある（送り直し）。
    if (person.consent_id && (person.consent_price ?? null) === price && person.consent_terms === terms) return person;
    const id = uuid();
    try {
      await db.batch([
        ...(person.consent_id ? [withdraw(person.consent_id)] : []),
        db
          .prepare(
            `INSERT INTO noah_teikibin_plan_consents(id, person_id, price_minor, from_month, terms_version, consented_at)
             SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM noah_teikibin_plan_consents WHERE person_id=? AND withdrawn_at IS NULL)`,
          )
          .bind(id, person.id, price, await planFromMonth(), terms, at, person.id),
        db.prepare('UPDATE noah_teikibin_people SET plan_opt_in=1 WHERE id=?').bind(person.id),
      ]);
    } catch (error) {
      // 同じ本人の同意が、同時に入った。入った方を返す。
      if (!isUnique(error)) throw error;
    }
    return personByOwner(owner);
  }

  /** 本人の画面。締めた月の実数だけ（R14）。有料の値段・同意・文面の版・同意を当てはめる月も返す（同意の時に、金額と月を見せるため）。 */
  async function userView(owner: string) {
    const person = await personByOwner(owner);
    const [price, fromMonth] = await Promise.all([currentPlanPrice(), planFromMonth()]);
    const months = person
      ? await all<LineRow>(
          `SELECT l.*, m.form FROM noah_teikibin_lines l JOIN noah_teikibin_months m ON m.month=l.month
            WHERE l.person_id=? AND m.state='closed' ORDER BY l.month DESC LIMIT ?`,
          person.id,
          TEIKIBIN_LIMITS.monthsShown,
        )
      : [];
    return {
      person: person
        ? {
            code: person.code,
            verified: person.verified_at !== null,
            revoked: person.revoked_at !== null,
            planOptIn: !!person.consent_id,
            planConsent: planConsentView(person),
          }
        : null,
      months: months.map(userLineView),
      planPriceMinor: price,
      planTermsVersion: TEIKIBIN_PLAN_TERMS_VERSION,
      planFromMonth: fromMonth,
    };
  }

  /** 有料かどうか（8.4 章）。日本時間で前の月に、締めて差し引いた本人だけが有料。 */
  async function paidPlan(owner: string): Promise<boolean> {
    const previous = teikibinPreviousMonth(teikibinMonthOf(now()));
    const row = await one<{ paid_plan: number }>(
      `SELECT l.paid_plan FROM noah_teikibin_lines l
        JOIN noah_teikibin_people p ON p.id=l.person_id JOIN noah_teikibin_months m ON m.month=l.month
       WHERE p.owner_id=? AND l.month=? AND m.state='closed' AND p.revoked_at IS NULL`,
      owner,
      previous,
    );
    return row?.paid_plan === 1;
  }

  /**
   * 月額を 2 回取らない守り（task 216 の手順 3。読むだけ）。month は月額の行の月（N）。前の月（N−1）の締めを見る。
   * none: 受け取る人でない・取り消し・撤回していない有料の同意が無い。wait: 前の月がまだ締めていない。
   * deducted: 前の月の締めで差し引いた。not_deducted: 締めたが差し引いていない。
   */
  async function planDeductionFor(owner: string, month: string): Promise<'none' | 'wait' | 'deducted' | 'not_deducted'> {
    const person = await personByOwner(owner);
    if (!person || person.revoked_at !== null || !person.consent_id) return 'none';
    const previous = teikibinPreviousMonth(month);
    const closed = await one<{ month: string }>("SELECT month FROM noah_teikibin_months WHERE month=? AND state='closed'", previous);
    if (!closed) return 'wait';
    const line = await one<{ paid_plan: number }>('SELECT paid_plan FROM noah_teikibin_lines WHERE person_id=? AND month=?', person.id, previous);
    return line?.paid_plan === 1 ? 'deducted' : 'not_deducted';
  }

  // -------------------------------------------------------------------------
  // 入金と費用（R2・R3・R17）
  // -------------------------------------------------------------------------

  /** 入金の元の行（入金の時だけ）。記録の行が書けた時だけ書く。confirmed_by は「会社の売上である」と確かめた運営。 */
  const originInsert = (id: string, origin: TeikibinOrigin | null, owner: string, at: number) => origin === null ? [] : [
    db.prepare('INSERT INTO noah_teikibin_entry_origins(entry_id, origin, confirmed_by, recorded_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM noah_teikibin_entries WHERE id=?)')
      .bind(id, origin, owner, at, id),
  ];
  /** 入金の元の表（0102）が無い間は、新しい入金を受けない（元の無い入金の行を増やさない）。費用などは今までどおり書ける。 */
  const requireOrigins = async (origin: TeikibinOrigin | null) => {
    if (origin !== null && !(await originsReady())) throw new NoahAgentError(ORIGINS_MISSING, 409);
  };

  async function addEntry(
    owner: string,
    input: { month: string; kind: TeikibinEntryKind; amount: number; source: TeikibinSource; origin: TeikibinOrigin | null; reference: string; note: string },
  ) {
    const same = async () => one<EntryRow>(`${await selectEntries()} WHERE e.kind=? AND e.reference=? AND e.voided_at IS NULL`, input.kind, input.reference);
    const answerSame = (row: EntryRow) => {
      // 訂正の直しと同じ番号は、ふつうの記録としては受けない（R2・R19）。
      if (!row.corr_original_id && row.month === input.month && row.amount_minor === input.amount && row.source === input.source && (row.origin ?? null) === input.origin && row.note === input.note) {
        return entryView(row);
      }
      throw new NoahAgentError(DUPLICATE_REFERENCE, 409);
    };
    await requireOrigins(input.origin);
    await refuseClosed(input.month);
    const existing = await same();
    if (existing) return answerSame(existing);
    const id = uuid();
    let changes = 0;
    try {
      const at = now();
      // 入金の行と、入金の元は、1 つの batch で書く（元の無い入金の行を作らない）。
      const [entry] = await db.batch([
        db
          .prepare(
            `INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (SELECT 1 FROM noah_teikibin_months WHERE month=?)
                AND (SELECT COUNT(*) FROM noah_teikibin_entries WHERE month=? AND kind=? AND voided_at IS NULL) < ?`,
          )
          .bind(id, input.month, input.kind, input.amount, input.source, input.reference, input.note, owner, at,
            input.month, input.month, input.kind, TEIKIBIN_LIMITS.rows),
        ...originInsert(id, input.origin, owner, at),
      ]);
      changes = Number(entry?.meta?.changes ?? 0);
    } catch (error) {
      if (!isUnique(error)) throw error;
    }
    if (!changes) {
      await refuseClosed(input.month);
      const raced = await same();
      if (raced) return answerSame(raced);
      throw new NoahAgentError(TOO_MANY, 409);
    }
    return entryView((await one<EntryRow>(`${await selectEntries()} WHERE e.id=?`, id))!);
  }

  async function voidEntry(owner: string, id: string, reason: string) {
    const row = await one<EntryRow>(`${await selectEntries()} WHERE e.id=?`, id);
    if (!row) throw new NoahAgentError('記録が見つかりません。', 404);
    if (row.voided_at !== null) return entryView(row);
    await refuseClosed(row.month);
    const changes = await run(
      `UPDATE noah_teikibin_entries SET voided_at=?, voided_by=?, void_reason=?
        WHERE id=? AND voided_at IS NULL AND NOT EXISTS (SELECT 1 FROM noah_teikibin_months m WHERE m.month=noah_teikibin_entries.month)`,
      now(), owner, reason, id,
    );
    if (!changes) await refuseClosed(row.month);
    return entryView((await one<EntryRow>(`${await selectEntries()} WHERE e.id=?`, id))!);
  }

  // -------------------------------------------------------------------------
  // 締めた月の記録の訂正（R19。監査 21 番の既定案）
  // -------------------------------------------------------------------------

  /**
   * 締めた月の記録を直す。元の記録は変えず、直しの行を、元の月より後の開いている月（反映する月）の記録として入れ、
   * 元の記録・元の月・理由・承認した人（この操作をした審査者）を結ぶ。直しは、反映する月の締めで反映される。
   * 同じ種類・同じ番号の送り直しは、同じ中身なら今の行を返し、違えば断る（R2）。
   */
  async function addCorrection(
    owner: string,
    input: { originalId: string; month: string; kind: TeikibinEntryKind; amount: number; source: TeikibinSource; origin: TeikibinOrigin | null; reference: string; note: string; reason: string },
  ) {
    const same = async () => one<EntryRow>(`${await selectEntries()} WHERE e.kind=? AND e.reference=? AND e.voided_at IS NULL`, input.kind, input.reference);
    const answerSame = (row: EntryRow) => {
      if (
        row.corr_original_id === input.originalId && row.corr_reason === input.reason && row.month === input.month &&
        row.amount_minor === input.amount && row.source === input.source && (row.origin ?? null) === input.origin && row.note === input.note
      ) {
        return entryView(row);
      }
      throw new NoahAgentError(DUPLICATE_REFERENCE, 409);
    };
    await requireOrigins(input.origin);
    const existing = await same();
    if (existing) return answerSame(existing);
    const original = await one<EntryRow>('SELECT * FROM noah_teikibin_entries WHERE id=?', input.originalId);
    if (!original) throw new NoahAgentError('元の記録が見つかりません。', 404);
    if (original.voided_at !== null) throw new NoahAgentError('取り消した記録は直せません。', 409);
    const originalClose = await one<{ state: 'closing' | 'closed' }>('SELECT state FROM noah_teikibin_months WHERE month=?', original.month);
    if (!originalClose) throw new NoahAgentError('元の月はまだ締めていません。元の記録を取り消して、入れ直してください。', 409);
    if (originalClose.state !== 'closed') throw new NoahAgentError('元の月は締めの途中です。先に締めを終えてください。', 409);
    if (input.month <= original.month) throw new NoahAgentError('直しは、元の月より後の月に入れてください。', 409);
    await refuseClosed(input.month);
    const later = 'この月より後の月が締めてあります。直しを入れる月を確かめてください。';
    if (await one<{ later: number }>('SELECT 1 AS later FROM noah_teikibin_months WHERE month>? LIMIT 1', input.month)) throw new NoahAgentError(later, 409);
    const id = uuid(), at = now();
    let changes = 0;
    try {
      const [entry] = await db.batch([
        db
          .prepare(
            `INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (SELECT 1 FROM noah_teikibin_months WHERE month>=?)
                AND (SELECT COUNT(*) FROM noah_teikibin_entries WHERE month=? AND kind=? AND voided_at IS NULL) < ?`,
          )
          .bind(id, input.month, input.kind, input.amount, input.source, input.reference, input.note, owner, at, input.month, input.month, input.kind, TEIKIBIN_LIMITS.rows),
        db
          .prepare(
            `INSERT INTO noah_teikibin_corrections(entry_id, original_entry_id, original_month, applied_month, reason, approved_by, approved_at)
             SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM noah_teikibin_entries WHERE id=?)`,
          )
          .bind(id, original.id, original.month, input.month, input.reason, owner, at, id),
        ...originInsert(id, input.origin, owner, at),
      ]);
      changes = Number(entry?.meta?.changes ?? 0);
    } catch (error) {
      if (!isUnique(error)) throw error;
    }
    if (!changes) {
      await refuseClosed(input.month);
      const raced = await same();
      if (raced) return answerSame(raced);
      if (await one<{ later: number }>('SELECT 1 AS later FROM noah_teikibin_months WHERE month>? LIMIT 1', input.month)) throw new NoahAgentError(later, 409);
      throw new NoahAgentError(TOO_MANY, 409);
    }
    return entryView((await one<EntryRow>(`${await selectEntries()} WHERE e.id=?`, id))!);
  }

  // -------------------------------------------------------------------------
  // 寄与（作業料の元）
  // -------------------------------------------------------------------------

  async function addContribution(
    owner: string,
    input: { month: string; code: string; kind: TeikibinContributionKind; units: number; rate: number; reference: string },
  ) {
    await refuseClosed(input.month);
    const person = await personByCode(input.code);
    if (!person) throw new NoahAgentError('受け取り番号が見つかりません。', 404);
    if (person.verified_at === null || person.revoked_at !== null) throw new NoahAgentError('確かめた人にだけ、寄与を記録できます。', 409);
    const same = () => one<ContributionRow>('SELECT * FROM noah_teikibin_contributions WHERE reference=? AND voided_at IS NULL', input.reference);
    const answerSame = (row: ContributionRow) => {
      if (row.month === input.month && row.person_id === person.id && row.kind === input.kind && row.accepted_units === input.units && row.unit_rate_minor === input.rate) {
        return contributionView({ ...row, code: person.code });
      }
      throw new NoahAgentError(DUPLICATE_REFERENCE, 409);
    };
    const existing = await same();
    if (existing) return answerSame(existing);
    const id = uuid();
    let changes = 0;
    try {
      changes = await run(
        `INSERT INTO noah_teikibin_contributions(id, month, person_id, kind, accepted_units, unit_rate_minor, reference, recorded_by, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM noah_teikibin_months WHERE month=?)
            AND (SELECT COUNT(*) FROM noah_teikibin_contributions WHERE month=? AND voided_at IS NULL) < ?`,
        id, input.month, person.id, input.kind, input.units, input.rate, input.reference, owner, now(),
        input.month, input.month, TEIKIBIN_LIMITS.rows,
      );
    } catch (error) {
      if (!isUnique(error)) throw error;
    }
    if (!changes) {
      await refuseClosed(input.month);
      const raced = await same();
      if (raced) return answerSame(raced);
      throw new NoahAgentError(TOO_MANY, 409);
    }
    return contributionView({ ...(await one<ContributionRow>('SELECT * FROM noah_teikibin_contributions WHERE id=?', id))!, code: person.code });
  }

  async function voidContribution(owner: string, id: string, reason: string) {
    const row = await one<ContributionRow>(
      'SELECT c.*, p.code FROM noah_teikibin_contributions c JOIN noah_teikibin_people p ON p.id=c.person_id WHERE c.id=?',
      id,
    );
    if (!row) throw new NoahAgentError('記録が見つかりません。', 404);
    if (row.voided_at !== null) return contributionView(row);
    await refuseClosed(row.month);
    const changes = await run(
      `UPDATE noah_teikibin_contributions SET voided_at=?, voided_by=?, void_reason=?
        WHERE id=? AND voided_at IS NULL AND NOT EXISTS (SELECT 1 FROM noah_teikibin_months m WHERE m.month=noah_teikibin_contributions.month)`,
      now(), owner, reason, id,
    );
    if (!changes) await refuseClosed(row.month);
    return contributionView({ ...row, voided_at: now(), void_reason: reason });
  }

  // -------------------------------------------------------------------------
  // 受け取る人（R8・R9）
  // -------------------------------------------------------------------------

  /** 確かめる。identityKey は入口で作った HMAC（生の値は来ない）。 */
  async function verify(owner: string, code: string, method: TeikibinMethod, identityKey: string) {
    const taken = method === 'esim_line' ? 'この回線は、もう別の受け取り番号で確かめてあります。' : 'この口座は、もう別の受け取り番号で確かめてあります。';
    const person = await personByCode(code);
    if (!person) throw new NoahAgentError('受け取り番号が見つかりません。', 404);
    if (person.revoked_at !== null) throw new NoahAgentError('この受け取り番号は止めてあります。', 409);
    if (person.identity_key !== null) {
      if (person.identity_key === identityKey && person.method === method) return teikibinPersonView(person);
      throw new NoahAgentError('この受け取り番号は、もう確かめてあります。', 409);
    }
    if (await one<{ code: string }>('SELECT code FROM noah_teikibin_people WHERE identity_key=? AND revoked_at IS NULL', identityKey)) {
      throw new NoahAgentError(taken, 409);
    }
    let changes = 0;
    try {
      changes = await run(
        'UPDATE noah_teikibin_people SET identity_key=?, method=?, verified_by=?, verified_at=? WHERE id=? AND identity_key IS NULL AND revoked_at IS NULL',
        identityKey, method, owner, now(), person.id,
      );
    } catch (error) {
      if (isUnique(error)) throw new NoahAgentError(taken, 409);
      throw error;
    }
    if (!changes) throw new NoahAgentError('受け取る人の状態が変わりました。再読込してください。', 409);
    return teikibinPersonView((await personByCode(code))!);
  }

  async function revoke(owner: string, code: string, reason: string) {
    const person = await personByCode(code);
    if (!person) throw new NoahAgentError('受け取り番号が見つかりません。', 404);
    if (person.revoked_at === null) {
      await run('UPDATE noah_teikibin_people SET revoked_at=?, revoked_by=?, revoke_reason=? WHERE id=? AND revoked_at IS NULL', now(), owner, reason, person.id);
    }
    return teikibinPersonView((await personByCode(code))!);
  }

  async function people(after: string) {
    const rows = await all<PersonRow>(`${PERSON_SELECT} WHERE p.code>? ORDER BY p.code LIMIT ?`, after, TEIKIBIN_LIMITS.peoplePage);
    return { people: rows.map(teikibinPersonView), next: rows.length === TEIKIBIN_LIMITS.peoplePage ? rows.at(-1)!.code : null };
  }

  // -------------------------------------------------------------------------
  // 月の記録と締め（R3・R5・R6・R13・R18・7.2 章）
  // -------------------------------------------------------------------------

  /**
   * 入金と費用の記録の 1 頁（新しい順。after は前の頁の続きの印）。最後まで取れるよう、続きがあれば next を返す。
   * 締めた月なら、後の月の直しが指している行に、その直しを添える。
   */
  async function entriesPage(month: string, after: TeikibinCursor | null) {
    const page = TEIKIBIN_LIMITS.detailPage;
    const [rows, corrected] = await Promise.all([
      after
        ? all<EntryRow>(
            `${await selectEntries()} WHERE e.month=? AND (e.created_at<? OR (e.created_at=? AND e.id>?)) ORDER BY e.created_at DESC, e.id LIMIT ?`,
            month, after.at, after.at, after.id, page + 1,
          )
        : all<EntryRow>(`${await selectEntries()} WHERE e.month=? ORDER BY e.created_at DESC, e.id LIMIT ?`, month, page + 1),
      all<CorrectedByRow>(
        `SELECT c.original_entry_id, c.entry_id, c.applied_month, e.kind, e.amount_minor, c.reason, e.voided_at
           FROM noah_teikibin_corrections c JOIN noah_teikibin_entries e ON e.id=c.entry_id
          WHERE c.original_month=? ORDER BY c.approved_at, c.entry_id LIMIT ?`,
        month, TEIKIBIN_LIMITS.rows,
      ),
    ]);
    const shown = rows.slice(0, page);
    const byOriginal = new Map<string, CorrectedByRow[]>();
    for (const item of corrected) byOriginal.set(item.original_entry_id, [...(byOriginal.get(item.original_entry_id) ?? []), item]);
    return {
      entries: shown.map((row) => entryView(row, byOriginal.get(row.id))),
      next: rows.length > page ? teikibinCursorText(shown.at(-1)!) : null,
    };
  }

  /** 寄与の記録の 1 頁（新しい順。after は前の頁の続きの印）。 */
  async function contributionsPage(month: string, after: TeikibinCursor | null) {
    const page = TEIKIBIN_LIMITS.detailPage;
    const select = 'SELECT c.*, p.code FROM noah_teikibin_contributions c JOIN noah_teikibin_people p ON p.id=c.person_id';
    const rows = after
      ? await all<ContributionRow>(
          `${select} WHERE c.month=? AND (c.created_at<? OR (c.created_at=? AND c.id>?)) ORDER BY c.created_at DESC, c.id LIMIT ?`,
          month, after.at, after.at, after.id, page + 1,
        )
      : await all<ContributionRow>(`${select} WHERE c.month=? ORDER BY c.created_at DESC, c.id LIMIT ?`, month, page + 1);
    const shown = rows.slice(0, page);
    return { contributions: shown.map(contributionView), next: rows.length > page ? teikibinCursorText(shown.at(-1)!) : null };
  }

  /** 月の記録の最初の頁と、合計・件数・締めの結果。続きは entriesPage と contributionsPage で取る。 */
  async function monthDetail(month: string) {
    const [entries, contributions, closed, sums, counts] = await Promise.all([
      entriesPage(month, null),
      contributionsPage(month, null),
      monthRow(month),
      sumsOf(month),
      one<{ entries: number; contributions: number }>(
        `SELECT (SELECT COUNT(*) FROM noah_teikibin_entries WHERE month=?) AS entries,
                (SELECT COUNT(*) FROM noah_teikibin_contributions WHERE month=?) AS contributions`,
        month, month,
      ),
    ]);
    return {
      month,
      entries: entries.entries,
      contributions: contributions.contributions,
      sums,
      close: closed ? monthView(closed) : null,
      counts: { entries: Number(counts?.entries ?? 0), contributions: Number(counts?.contributions ?? 0) },
      next: { entries: entries.next, contributions: contributions.next },
    };
  }

  /**
   * 締めの入力。有料を選んでいるか（planOptIn）は、撤回していない同意のうち、この月に当てはまり（適用する月がこの月以前）、
   * 同意した金額がこの締めの値段と同じ人だけ真。値段を変えた（改定した）締めでは、前の値段にしか同意していない人から引かない（R7）。
   * 値段が決まる前の同意は、その後に初めて決めた値段への同意として扱う。stale は、当てはまる同意が、この締めの値段と違う人の数。
   */
  async function closeInput(month: string, params: TeikibinCloseParams): Promise<{ input: TeikibinCloseInput; stale: number; carryFrom: string }> {
    const [sums, carry, contributions, verified] = await Promise.all([
      sumsOf(month),
      carryBefore(month),
      all<ContributionRow>('SELECT * FROM noah_teikibin_contributions WHERE month=? AND voided_at IS NULL ORDER BY id LIMIT ?', month, TEIKIBIN_LIMITS.rows + 1),
      all<{ id: string; consent_id: string | null; consent_price: number | null; first_price: number | null }>(
        `SELECT p.id, c.id AS consent_id, c.price_minor AS consent_price,
                (SELECT m.plan_price_minor FROM noah_teikibin_months m
                  WHERE c.price_minor IS NULL AND m.month >= c.from_month AND m.month < ? AND m.plan_price_minor IS NOT NULL
                  ORDER BY m.month LIMIT 1) AS first_price
           FROM noah_teikibin_people p
           LEFT JOIN noah_teikibin_plan_consents c ON c.person_id=p.id AND c.withdrawn_at IS NULL AND c.from_month <= ?
          WHERE p.verified_at IS NOT NULL AND p.revoked_at IS NULL ORDER BY p.id LIMIT ?`,
        month, month, TEIKIBIN_LIMITS.people + 1,
      ),
    ]);
    const price = params.planPriceMinor;
    let stale = 0;
    const people = verified.map((row) => {
      const agreed = row.consent_id ? (row.consent_price ?? row.first_price ?? price) : null;
      const planOptIn = price !== null && agreed !== null && agreed === price;
      if (price !== null && row.consent_id && !planOptIn) stale += 1;
      return { id: row.id, planOptIn, consentId: planOptIn ? row.consent_id : null };
    });
    return {
      input: {
        month,
        ...params,
        sums,
        carryInMinor: carry.minor,
        contributions: contributions.map((row) => ({ id: row.id, personId: row.person_id, kind: row.kind, units: row.accepted_units, rate: row.unit_rate_minor })),
        people,
        // こどもの Ark は、切り替えが開いている時だけ読む（閉じている時は、キーごと入れない）。
        ...(deps.arkChildren ? { arkChildren: await arkChildrenOf(month, people.map((person) => person.id)) } : {}),
      },
      stale,
      carryFrom: carry.month,
    };
  }

  /** この月より前に締めた、いちばん新しい月と、その月から回す端数（円）。0102 より前の締めには端数が無いので 0。 */
  async function carryBefore(month: string): Promise<{ month: string; minor: number }> {
    const row = await one<{ month: string; carry: number | null }>(
      "SELECT month, json_extract(settlement, '$.settlement.carryOutMinor') AS carry FROM noah_teikibin_months WHERE month<? ORDER BY month DESC LIMIT 1", month,
    );
    return { month: row?.month ?? '', minor: Number(row?.carry ?? 0) };
  }

  /** 入金の元が付いていない入金の記録の数（0102 より前の記録）。残っている間は締めない。 */
  async function missingOriginProblem(month: string): Promise<string | null> {
    if (!(await originsReady())) return ORIGINS_MISSING;
    const row = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM noah_teikibin_entries e LEFT JOIN noah_teikibin_entry_origins g ON g.entry_id=e.id
        WHERE e.month=? AND e.kind='income' AND e.voided_at IS NULL AND g.entry_id IS NULL`, month,
    );
    const count = Number(row?.n ?? 0);
    return count ? `種類がまだ無い入金の記録が ${count} 件あります。会社の売上なら、取り消して、入金の元を選んで入れ直してください。本人の名義の仕事の入金なら、取り消してください。` : null;
  }

  /**
   * その月の締めで数える、親ごとのこどもの数（作業票 286）。親は、確かめてあり止めていない受け取る人（people）。
   * 登録が締めの月の終わりより前で、消していないこどもを読み、数えるかは lib/noah-ark.ts の noahArkCounted が決める
   * （18 歳の誕生月より前・登録から月の終わりまで 30 日以上）。1 回線 6 人まで。
   */
  async function arkChildrenOf(month: string, personIds: readonly string[]) {
    if (!personIds.length) return [];
    const rows = await all<{ person_id: string; id: string; birth_month: string | null; registered_at: number; state: NoahArkState }>(
      `SELECT p.id AS person_id, c.id, c.birth_month, c.registered_at, c.state
         FROM noah_ark_children c JOIN noah_teikibin_people p ON p.owner_id=c.parent_owner_id
        WHERE p.verified_at IS NOT NULL AND p.revoked_at IS NULL AND c.state IN ('active','graduated') AND c.registered_at < ?
        ORDER BY p.id, c.registered_at, c.id`,
      noahArkMonthStart(teikibinNextMonth(month)),
    );
    const people = new Set(personIds);
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (!people.has(row.person_id)) continue;
      if (!noahArkCounted({ id: row.id, birthMonth: row.birth_month, registeredAt: row.registered_at, state: row.state }, month)) continue;
      counts.set(row.person_id, Math.min(TEIKIBIN_ARK_CHILDREN_MAX, (counts.get(row.person_id) ?? 0) + 1));
    }
    return [...counts].map(([personId, count]) => ({ personId, count }));
  }

  /** 本人の分か有料の差し引きを使う締めは、300 人の到達を確定した次の月から（試行の間は、率 0・差し引きなし）。 */
  async function startProblems(month: string, params: TeikibinCloseParams): Promise<string[]> {
    // 率 0・差し引きなしの締めは、試行の間もできる（開始の月を読まない）。
    if (!deps.trialStartMonth || !noahTrialPayoutNeedsStart(params)) return [];
    const problem = noahTrialPayoutProblem(month, await deps.trialStartMonth(), params);
    return problem ? [problem] : [];
  }

  async function problemsOf(month: string) {
    const problems: string[] = [];
    if (month >= teikibinMonthOf(now())) problems.push(MONTH_RUNNING);
    if (await one<{ later: number }>('SELECT 1 AS later FROM noah_teikibin_months WHERE month>? LIMIT 1', month)) problems.push(LATER_CLOSED);
    const existing = await monthRow(month);
    if (existing?.state === 'closed') problems.push(ALREADY_CLOSED);
    const origin = existing ? null : await missingOriginProblem(month);
    if (origin) problems.push(origin);
    if (existing?.state === 'closing') problems.push('締めの途中です。もう一度「締める」を押してください。');
    return problems;
  }

  /** 締めの下書き。書かない（7.2 章の 1）。staleConsents は、前の値段にしか同意していないので、この値段では引かない人の数。 */
  async function preview(month: string, params: TeikibinCloseParams) {
    const { input, stale } = await closeInput(month, params);
    const result = teikibinClose(input);
    const digest = await teikibinDigest(teikibinCanonicalInput(input));
    const sample = result.lines.slice(0, 50);
    const codes = new Map(
      sample.length
        ? (await all<{ id: string; code: string }>(
            `SELECT id, code FROM noah_teikibin_people WHERE id IN (${sample.map(() => '?').join(',')})`,
            ...sample.map((line) => line.personId),
          )).map((row) => [row.id, row.code])
        : [],
    );
    return {
      month,
      digest,
      problems: [...(await problemsOf(month)), ...(await startProblems(month, params))],
      sums: input.sums,
      settlement: result.settlement,
      deductionsMinor: result.deductionsMinor,
      staleConsents: stale,
      people: input.people.length,
      ...(input.arkChildren === undefined ? {} : { arkChildren: input.arkChildren.reduce((sum, item) => sum + item.count, 0) }),
      lines: result.lines.length,
      sample: sample.map((line) => ({ code: codes.get(line.personId) ?? null, ...withoutPerson(line) })),
    };
  }

  /**
   * 締める。途中で止まっていれば、保存した結果から続ける（7.2 章）。
   * 同じ月の締めを、違う中身（渡し方・予備の率・本人の分の率・値段）で送り直したら断る（R18）。同じ中身でも、締め終えた月は 409。
   */
  async function close(owner: string, month: string, params: TeikibinCloseParams, digest: string) {
    let row = await monthRow(month);
    if (row && !sameCloseParams(row, params)) throw new NoahAgentError(DIFFERENT_CLOSE, 409);
    if (row?.state === 'closed') throw new NoahAgentError(ALREADY_CLOSED, 409);
    if (!row) {
      if (month >= teikibinMonthOf(now())) throw new NoahAgentError(MONTH_RUNNING, 409);
      const [start] = await startProblems(month, params);
      if (start) throw new NoahAgentError(start, 409);
      if (await one<{ later: number }>('SELECT 1 AS later FROM noah_teikibin_months WHERE month>? LIMIT 1', month)) throw new NoahAgentError(LATER_CLOSED, 409);
      const origin = await missingOriginProblem(month);
      if (origin) throw new NoahAgentError(origin, 409);
      const { input, carryFrom } = await closeInput(month, params);
      const result = teikibinClose(input);
      if ((await teikibinDigest(teikibinCanonicalInput(input))) !== digest) {
        throw new NoahAgentError('記録が変わりました。もう一度、下書きを見てください。', 409);
      }
      const saved: SavedLine[] = result.lines.map((line) => [
        line.personId, line.feeMinor, line.dividendMinor, line.deductionMinor, line.cashMinor, line.goodsMinor, line.paidPlan, line.payoutState, line.goodsState,
      ]);
      const settlement = JSON.stringify({
        v: 1,
        input: teikibinCanonicalInput(input),
        settlement: result.settlement,
        deductionsMinor: result.deductionsMinor,
        lines: saved,
        // 差し引きの元にした同意の行（受け取る人の ID と、同意の行の ID）。どの同意で引いたかを、後から確かめられるようにする。
        consents: input.people.filter((person) => person.planOptIn).map((person) => [person.id, person.consentId ?? null]),
        // こどもの Ark を数えた締めだけ: 親ごとの [受け取る人の ID, こどもの数, こどもの分の額]（親の分は等分 − こどもの分）。
        ...(input.arkChildren === undefined
          ? {}
          : { ark: result.lines.filter((line) => line.arkChildren).map((line) => [line.personId, line.arkChildren, line.arkMinor]) }),
      });
      const s = result.settlement;
      // 後の月が締めてあれば書かない（R5。下書きを見た後に、別の操作で後の月が締められた時）。
      await run(
        `INSERT OR IGNORE INTO noah_teikibin_months(month, state, form, reserve_bps, dividend_bps, plan_price_minor, people, lines,
           net_cash_minor, fees_minor, reserve_minor, surplus_minor, pool_minor, company_minor, shortfall_minor, settlement, digest, closed_by, started_at)
         SELECT ?, 'closing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM noah_teikibin_months WHERE month>?)
            AND COALESCE((SELECT MAX(month) FROM noah_teikibin_months WHERE month<?), '')=?`,
        month, params.form, params.reserveBps, params.dividendBps, params.planPriceMinor, input.people.length, saved.length,
        s.netCashMinor, s.feesMinor, s.reserveMinor, s.surplusMinor, s.dividendPoolMinor, s.companyMinor, s.companyShortfallMinor,
        settlement, digest, owner, now(), month, month, carryFrom,
      );
      row = await monthRow(month);
      // 前の月が、同じ時に別の操作で締められた時も書かない（前の月の端数を、落としたり 2 回足したりしないため）。
      if (!row) throw new NoahAgentError((await one<{ later: number }>('SELECT 1 AS later FROM noah_teikibin_months WHERE month>? LIMIT 1', month)) ? LATER_CLOSED : '記録が変わりました。もう一度、下書きを見てください。', 409);
      // 同じ時に、別の操作が違う中身で締めを始めていた。
      if (!sameCloseParams(row, params)) throw new NoahAgentError(DIFFERENT_CLOSE, 409);
      if (row.state === 'closed') return monthView(row);
    }
    // 人ごとの結果を書く。INSERT OR IGNORE なので、やり直しても 2 重にならない。
    const lines = (JSON.parse(row.settlement ?? '{"lines":[]}') as { lines: SavedLine[] }).lines;
    const statements: D1PreparedStatement[] = [];
    for (let index = 0; index < lines.length; index += TEIKIBIN_LIMITS.rowsPerStatement) {
      const chunk = lines.slice(index, index + TEIKIBIN_LIMITS.rowsPerStatement);
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO noah_teikibin_lines(month, person_id, fee_minor, dividend_minor, deduction_minor, cash_minor, goods_minor, paid_plan, payout_state, goods_state)
             VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          )
          .bind(...chunk.flatMap((line) => [month, ...line])),
      );
    }
    for (let index = 0; index < statements.length; index += TEIKIBIN_LIMITS.statementsPerBatch) {
      await db.batch(statements.slice(index, index + TEIKIBIN_LIMITS.statementsPerBatch));
    }
    await run(
      `UPDATE noah_teikibin_months SET state='closed', closed_at=?
        WHERE month=? AND state='closing' AND (SELECT COUNT(*) FROM noah_teikibin_lines WHERE month=?)=noah_teikibin_months.lines`,
      now(), month, month,
    );
    const done = (await monthRow(month))!;
    if (done.state !== 'closed') throw new NoahAgentError('締めの行を書けませんでした。もう一度「締める」を押してください。', 503);
    return monthView(done);
  }

  // -------------------------------------------------------------------------
  // 払い出しと定期便（R10・R11・R12）
  // -------------------------------------------------------------------------

  /**
   * その月の人ごとの結果の 1 頁（受け取り番号の順。after は前の頁の最後の番号）。続きがあれば next を返す。
   * totals は、頁に関係なく、その月の全部の行の件数と総額（台帳の締めの結果と照らし合わせる）。
   */
  async function payouts(month: string, after = '') {
    const page = TEIKIBIN_LIMITS.payoutsPage;
    const [rows, totals] = await Promise.all([
      all<LineRow>(
        `SELECT l.*, p.code, m.form FROM noah_teikibin_lines l
          JOIN noah_teikibin_people p ON p.id=l.person_id JOIN noah_teikibin_months m ON m.month=l.month
         WHERE l.month=? AND p.code>? ORDER BY p.code LIMIT ?`,
        month,
        after,
        page + 1,
      ),
      one<Record<string, number | null>>(
        `SELECT COUNT(*) AS lines, SUM(fee_minor) AS fee, SUM(dividend_minor) AS dividend, SUM(deduction_minor) AS deduction,
                SUM(cash_minor) AS cash, SUM(goods_minor) AS goods,
                SUM(payout_state='pending') AS pending, SUM(CASE WHEN payout_state='pending' THEN cash_minor ELSE 0 END) AS pending_cash,
                SUM(payout_state='held') AS held, SUM(CASE WHEN payout_state='held' THEN cash_minor ELSE 0 END) AS held_cash,
                SUM(payout_state='paid') AS paid, SUM(CASE WHEN payout_state='paid' THEN cash_minor ELSE 0 END) AS paid_cash,
                SUM(goods_state='pending') AS goods_pending, SUM(goods_state='assigned') AS goods_assigned
           FROM noah_teikibin_lines WHERE month=?`,
        month,
      ),
    ]);
    const shown = rows.slice(0, page);
    const n = (key: string) => Number(totals?.[key] ?? 0);
    return {
      lines: shown.map(lineView),
      next: rows.length > page ? shown.at(-1)!.code ?? null : null,
      totals: {
        lines: n('lines'),
        feeMinor: n('fee'),
        dividendMinor: n('dividend'),
        deductionMinor: n('deduction'),
        cashMinor: n('cash'),
        goodsMinor: n('goods'),
        payouts: {
          pending: { count: n('pending'), cashMinor: n('pending_cash') },
          held: { count: n('held'), cashMinor: n('held_cash') },
          paid: { count: n('paid'), cashMinor: n('paid_cash') },
        },
        goods: { pending: n('goods_pending'), assigned: n('goods_assigned') },
      },
    };
  }

  /** 振込待ちの CSV。viewer を渡し、2 段の形を使う時は、その運営の生きた予定がある人だけを出す（別の運営が送っている人・残高へ入れる人を混ぜない）。 */
  async function exportCsv(month: string, viewer?: { owner: string; open: boolean }) {
    if (!(await one<{ ok: number }>("SELECT 1 AS ok FROM noah_teikibin_months WHERE month=? AND state='closed'", month))) {
      throw new NoahAgentError('この月はまだ締めていません。', 404);
    }
    const mine = viewer && (await claimsUsed(month, viewer.open)) ? viewer.owner : null;
    const rows = await all<{ code: string; cash_minor: number }>(
      `SELECT p.code, l.cash_minor FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id
        WHERE l.month=? AND l.payout_state='pending'${mine === null ? '' : ` AND ${lineClaimed('l', true)}`} ORDER BY p.code`,
      month, ...(mine === null ? [] : [mine]),
    );
    if (mine !== null && !rows.length) throw new NoahAgentError(CLAIM_FIRST, 409);
    return teikibinPayoutCsv(month, rows.map((row) => ({ code: row.code, cashMinor: row.cash_minor })));
  }

  /**
   * 「送った」の印を付ける（振込済みにする）。お金は送らない。運営が自分で振り込んだ後に、振込の番号と一緒に、結果だけを書く。
   * 印の表（0144）がある時は、印の行と、人ごとの行を、1 つの batch で書く（どちらかだけが残る事は無い）:
   * - 同じ人・同じ月に、戻っていない印は 1 つだけ（一意の鍵 月・人・何回目。2 人の運営が同時に付けても 1 つ）。
   * - 1 か月の印の合計は、その月の締めで配ると決まった額まで（印を足す文の中で確かめる）。
   * - 同じ振込の番号は、戻った印を含めて、2 回使えない。同じ操作の送り直しは、今の行をそのまま返す。
   * 印の表が無い時（migration を当てる前）は、今までどおり、人ごとの行だけを書く。
   * guide は、断る時に「もう振り込んだ時は、どうするか」まで言うか。運営の入口が、設定（NOAH_TEIKIBIN）が開いている時だけ真にする
   * （閉じている時と、印の表が無い時は、前からある 2 つの文を 1 文字も変えない）。
   */
  async function markPaid(owner: string, month: string, code: string, payoutRef: string, guide = false) {
    const refusal = async (text: string, current?: { payout_state: TeikibinPayoutState; payout_ref: string | null }) => {
      if (!guide || !(await sentReady())) return new NoahAgentError(text, 409);
      if (current?.payout_state !== 'paid') return new NoahAgentError(`${text}${DO_NOT_RESEND}`, 409);
      return new NoahAgentError(current.payout_ref?.startsWith('akira:') ? SENT_TO_BALANCE : SENT_BY_OTHER, 409);
    };
    const line = await requireLine(month, code);
    if (line.payout_state === 'paid' && line.payout_ref === payoutRef) return lineView(line);
    if (line.payout_state !== 'pending') throw await refusal(NOT_PENDING, line);
    if (await one<{ used: number }>('SELECT 1 AS used FROM noah_teikibin_lines WHERE payout_ref=?', payoutRef)) throw await refusal(REF_USED);
    if (!(await sentReady())) {
      let changes = 0;
      try {
        changes = await run(
          "UPDATE noah_teikibin_lines SET payout_state='paid', payout_ref=?, paid_by=?, paid_at=? WHERE month=? AND person_id=? AND payout_state='pending'",
          payoutRef, owner, now(), month, line.person_id,
        );
      } catch (error) {
        if (isUnique(error)) throw new NoahAgentError(REF_USED, 409);
        throw error;
      }
      if (!changes) throw new NoahAgentError(NOT_PENDING, 409);
      return lineView((await lineOf(month, code))!);
    }
    const balance = payoutRef.startsWith('akira:'), claims = await claimsReady();
    // 受け取り残高へ入れる印は、銀行で送る予定がある人には付けない（読んでから書く間に予定が入っても、印を足す文が断る）。
    const notClaimed = balance && claims ? `AND NOT ${lineClaimed('l')}` : '';
    const refInMarks = () => one<{ used: number }>('SELECT 1 AS used FROM noah_teikibin_sent_marks WHERE transfer_ref=?', payoutRef);
    if (await refInMarks()) throw await refusal(REF_USED);
    const id = uuid(), at = now();
    let marked = 0;
    try {
      const [mark] = await db.batch([
        db
          .prepare(
            `INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at)
             SELECT ?, l.month, l.person_id, ${nextAttempt('l')}, l.cash_minor, ?, ?, ?
               FROM noah_teikibin_lines l
              WHERE l.month=? AND l.person_id=? AND l.payout_state='pending' AND l.cash_minor >= 1
                AND EXISTS (SELECT 1 FROM noah_teikibin_months m WHERE m.month=l.month AND m.state='closed')
                AND NOT EXISTS (SELECT 1 FROM noah_teikibin_sent_marks k WHERE k.month=l.month AND k.person_id=l.person_id AND ${liveMark('k')})
                ${notClaimed}
                AND ${roomFor('l')}`,
          )
          .bind(id, payoutRef, owner, at, month, line.person_id),
        // 印が書けた時だけ、人ごとの行を振込済みにする（同じ batch の中なので、印だけ・行だけが残る事は無い）。
        db
          .prepare(
            `UPDATE noah_teikibin_lines SET payout_state='paid', payout_ref=?, paid_by=?, paid_at=?
              WHERE month=? AND person_id=? AND payout_state='pending' AND EXISTS (SELECT 1 FROM noah_teikibin_sent_marks WHERE id=?)`,
          )
          .bind(payoutRef, owner, at, month, line.person_id, id),
        // 銀行の印は、その人の生きた予定を、同じ batch で終わらせる。予定の無い印も、別の運営の予定の印も、済んだ振込の記録なので受ける。
        ...(claims
          ? [db
              .prepare(
                `INSERT INTO noah_teikibin_send_claim_ends(claim_id, ended_by, ended_at, reason)
                 SELECT c.id, ?, ?, 'marked' FROM noah_teikibin_send_claims c
                  WHERE c.month=? AND c.person_id=? AND ${liveClaim('c')} AND EXISTS (SELECT 1 FROM noah_teikibin_sent_marks WHERE id=?)`,
              )
              .bind(owner, at, month, line.person_id, id)]
          : []),
      ]);
      marked = Number(mark?.meta?.changes ?? 0);
    } catch (error) {
      // 一意の鍵に当たった（同じ番号・同じ回の印が、同時に入った）。batch は丸ごと戻る。下で、今の行を読んで答える。
      if (!isUnique(error)) throw error;
    }
    const after = (await lineOf(month, code))!;
    if (marked) return lineView(after);
    // 同じ印が同時に入った時は、入った行をそのまま返す（同じ操作を 2 回・同時に送っても、印は 1 つで、答えも同じ）。
    if (after.payout_state === 'paid' && after.payout_ref === payoutRef) return lineView(after);
    if ((await refInMarks()) || (await one<{ used: number }>('SELECT 1 AS used FROM noah_teikibin_lines WHERE payout_ref=?', payoutRef))) throw await refusal(REF_USED);
    if (after.payout_state !== 'pending') throw await refusal(NOT_PENDING, after);
    if (await one<{ live: number }>(`SELECT 1 AS live FROM noah_teikibin_sent_marks k WHERE k.month=? AND k.person_id=? AND ${liveMark('k')}`, month, line.person_id)) {
      throw new NoahAgentError(SENT_TWICE, 409);
    }
    // 残高へ入れる印が書けず、額にはまだ入る余地がある時は、予定に当たった（今は、もう取り消されているかもしれない）。額の誤りとは言わない。
    if (balance && claims && ((await claimOf(month, line.person_id))
      || (await one<{ room: number }>(`SELECT 1 AS room FROM noah_teikibin_lines l WHERE l.month=? AND l.person_id=? AND ${roomFor('l')}`, month, line.person_id)))) throw new TeikibinClaimed();
    throw new NoahAgentError(SENT_OVER, 409);
  }

  // -------------------------------------------------------------------------
  // 送る予定（銀行で送る前に置く。7.3 章）
  // -------------------------------------------------------------------------

  /** その人・その月の、生きた予定。 */
  const claimOf = (month: string, personId: string) =>
    one<{ id: string; claimed_by: string }>(`SELECT c.id, c.claimed_by FROM noah_teikibin_send_claims c WHERE c.month=? AND c.person_id=? AND ${liveClaim('c')}`, month, personId);

  /**
   * 銀行で送る前に、「送る予定」を置く。お金は送らない。置いた人だけを、その運営の送る人の表と CSV に出す。
   * 予定がある間、受け取り残高への取り込みは、その人を飛ばす。別の運営は、その人に予定を置けない。
   * 置けるのは、締めた月の、振込待ちで、生きた印も生きた予定も無い人だけ（1 つの文で確かめて置くので、同時に押しても、1 人に 1 つ）。
   * codes は、選んだ受け取り番号。null の時は、まだ予定の無い人を、受け取り番号の順に TEIKIBIN_CLAIMS_PER_RUN 人まで。
   * 置けなかった人は、理由つきで返す。もう自分の予定がある人は、置けた人として返す（同じ操作の送り直し）。
   */
  async function claim(owner: string, month: string, codes: string[] | null) {
    if (!(await claimsReady())) throw new NoahAgentError(CLAIMS_MISSING, 409);
    if (!(await one<{ ok: number }>("SELECT 1 AS ok FROM noah_teikibin_months WHERE month=? AND state='closed'", month))) throw new NoahAgentError('この月はまだ締めていません。', 404);
    const batch = uuid(), at = now();
    try {
      await run(
        `INSERT INTO noah_teikibin_send_claims(id, month, person_id, attempt, claimed_by, claimed_at)
         SELECT ? || ':' || p.code, l.month, l.person_id,
                (SELECT COUNT(*) FROM noah_teikibin_send_claims b WHERE b.month=l.month AND b.person_id=l.person_id) + 1, ?, ?
           FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id
          WHERE l.month=? AND l.payout_state='pending' AND l.cash_minor >= 1
            AND EXISTS (SELECT 1 FROM noah_teikibin_months m WHERE m.month=l.month AND m.state='closed')
            AND NOT EXISTS (SELECT 1 FROM noah_teikibin_sent_marks k WHERE k.month=l.month AND k.person_id=l.person_id AND ${liveMark('k')})
            AND NOT ${lineClaimed('l')}
            ${codes ? 'AND p.code IN (SELECT value FROM json_each(?))' : ''}
          ORDER BY p.code LIMIT ?`,
        batch, owner, at, month, ...(codes ? [JSON.stringify(codes)] : []), TEIKIBIN_CLAIMS_PER_RUN,
      );
    } catch (error) {
      // 同じ人・同じ回の予定が、同時に入った。この文は丸ごと戻る。下で、今の予定を読んで答える。
      if (!isUnique(error)) throw error;
    }
    if (!codes) {
      const placed = await all<{ code: string }>(
        'SELECT p.code FROM noah_teikibin_send_claims c JOIN noah_teikibin_people p ON p.id=c.person_id WHERE c.month=? AND c.claimed_by=? AND c.id = ? || \':\' || p.code ORDER BY p.code',
        month, owner, batch,
      );
      return { claimed: placed.map((row) => row.code), refused: [] as { code: string; reason: string }[] };
    }
    const rows = await all<{ code: string; payout_state: TeikibinPayoutState; payout_ref: string | null; claimed_by: string | null }>(
      `SELECT p.code, l.payout_state, l.payout_ref,
              (SELECT c.claimed_by FROM noah_teikibin_send_claims c WHERE c.month=l.month AND c.person_id=l.person_id AND ${liveClaim('c')}) AS claimed_by
         FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE l.month=? AND p.code IN (SELECT value FROM json_each(?))`,
      month, JSON.stringify(codes),
    );
    const found = new Map(rows.map((row) => [row.code, row]));
    const reasonOf = (row: (typeof rows)[number] | undefined) => {
      if (!row) return 'その月の、その受け取り番号の行がありません。';
      if (row.claimed_by !== null) return '別の運営が送っています。';
      if (row.payout_state === 'held') return '保留です。';
      if (row.payout_state === 'paid') return row.payout_ref?.startsWith('akira:') ? '受け取り残高へ、もう入れてあります。' : '「送った」の印が、もうあります。';
      return row.payout_state === 'none' ? '現金で渡す分がありません。' : '予定を置けませんでした。読み直してください。';
    };
    const claimed = codes.filter((code) => found.get(code)?.claimed_by === owner);
    return { claimed, refused: codes.filter((code) => found.get(code)?.claimed_by !== owner).map((code) => ({ code, reason: reasonOf(found.get(code)) })) };
  }

  /**
   * 送らなかった人の予定を終わらせる。その人は、だれの予定でもない人に戻る（もう一度予定を置ける。取り込みにも入る）。
   * 終わらせられるのは、予定を置いた運営だけ（送っている途中の予定を、ほかの人が外して、もう一度送る元にしない）。
   * ended は、この操作で終わったか。もう終わっていた時・印が付いた時は false。
   */
  async function unclaim(owner: string, month: string, code: string) {
    if (!(await claimsReady())) throw new NoahAgentError(CLAIMS_MISSING, 409);
    const line = await requireLine(month, code);
    const live = await claimOf(month, line.person_id);
    if (live && live.claimed_by !== owner) throw new NoahAgentError(CLAIM_OF_OTHER, 409);
    let ended = false;
    if (live) {
      try {
        ended = (await run("INSERT INTO noah_teikibin_send_claim_ends(claim_id, ended_by, ended_at, reason) SELECT c.id, ?, ?, 'released' FROM noah_teikibin_send_claims c WHERE c.id=? AND c.claimed_by=?", owner, now(), live.id, owner)) > 0;
      } catch (error) {
        // 同じ予定の終わり（「送った」の印か、もう 1 回の取り消し）が、同時に入った。先に入った方が残る。
        if (!isUnique(error)) throw error;
      }
    }
    return { line: lineView((await lineOf(month, code))!), ended };
  }

  /** その月に、生きた予定がある人の受け取り番号（取り込みが、先に外すため。表が無い時は空）。 */
  async function claimedCodes(month: string): Promise<string[]> {
    if (!(await claimsReady())) return [];
    return (await all<{ code: string }>(`SELECT p.code FROM noah_teikibin_send_claims c JOIN noah_teikibin_people p ON p.id=c.person_id WHERE c.month=? AND ${liveClaim('c')}`, month)).map((row) => row.code);
  }

  /** 印の表が入る前に書いた振込済みの行を、同じ番号でもう一度送られた時の答え（今の行をそのまま返す。違えば null）。 */
  async function paidAs(month: string, code: string, payoutRef: string) {
    const line = await lineOf(month, code);
    return line && line.month_state === 'closed' && line.payout_state === 'paid' && line.payout_ref === payoutRef ? lineView(line) : null;
  }

  /**
   * 戻ってきた振込を「送れていない」（振込待ち）に戻す。元の印は消さず、戻った記録を 1 行足す。送り直しは、運営がもう一度する。
   * payoutRef は、送った時の振込の番号。その行の今の印の番号と同じ時だけ戻す（別の人の行を、まちがって戻さない）。
   * returnRef は、戻ってきた入金の番号（銀行の明細の番号）。1 つの入金で戻せる印は 1 つだけ。送った時の番号は運営の画面に出ているので、
   * 同じ番号を写しただけの戻しは断る（銀行の戻りを見た事にならない）。
   * changed は、この操作で戻ったか。もう戻してあった時は false（画面が「保存しました」と出さないため）。
   * 同じ戻しを 2 回・同時に送っても、戻った記録は 1 行（印 1 つに 1 行まで）。受け取り残高へ入れた行（akira: の番号）は、振込ではないので戻さない。
   */
  async function markReturned(owner: string, month: string, code: string, payoutRef: string, returnRef: string) {
    if (!(await sentReady())) throw new NoahAgentError(SENT_MISSING, 409);
    if (returnRef === payoutRef) throw new NoahAgentError(RETURN_REF_SAME);
    const line = await requireLine(month, code);
    /** この番号の印が、もう戻してあるか。違う入金の番号で戻してあれば断る（1 つの振込が、2 回戻る事は無い）。 */
    const returned = async () => {
      const row = await one<{ ref: string }>(
        `SELECT r.return_ref AS ref FROM noah_teikibin_sent_returns r JOIN noah_teikibin_sent_marks k ON k.id=r.mark_id
          WHERE k.month=? AND k.person_id=? AND k.transfer_ref=?`,
        month, line.person_id, payoutRef,
      );
      if (row && row.ref !== returnRef) throw new NoahAgentError(RETURNED_BY_OTHER, 409);
      return row !== null;
    };
    const returnRefUsed = () => one<{ used: number }>('SELECT 1 AS used FROM noah_teikibin_sent_returns WHERE return_ref=?', returnRef);
    if (line.payout_state !== 'paid' || line.payout_ref !== payoutRef) {
      // もう戻してある（同じ戻しの送り直し）。今の行をそのまま返す。
      if (await returned()) return { line: lineView(line), changed: false };
      throw new NoahAgentError(line.payout_state === 'paid' ? '振込の番号が、この行の印の番号と違います。戻ってきた振込の番号を確かめてください。' : 'この行は、振込済みではありません。', 409);
    }
    if (payoutRef.startsWith('akira:')) throw new NoahAgentError('受け取り残高へ入れた行は、振込ではないので、ここでは戻せません。', 409);
    if (await returnRefUsed()) throw new NoahAgentError(RETURN_REF_USED, 409);
    const id = uuid(), at = now();
    const statements = [
      // 印の表が入る前に書いた振込済みの行には、印の行が無い。人ごとの行の中身（番号・運営・時刻）から印を写してから、戻った記録を足す（元の印を消さない）。
      db
        .prepare(
          `INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at)
           SELECT ?, l.month, l.person_id, ${nextAttempt('l')}, l.cash_minor, l.payout_ref, COALESCE(l.paid_by, 'unknown'), COALESCE(l.paid_at, ?)
             FROM noah_teikibin_lines l
            WHERE l.month=? AND l.person_id=? AND l.payout_state='paid' AND l.payout_ref=? AND l.cash_minor >= 1
              AND NOT EXISTS (SELECT 1 FROM noah_teikibin_sent_marks k WHERE k.month=l.month AND k.person_id=l.person_id AND ${liveMark('k')})
              AND NOT EXISTS (SELECT 1 FROM noah_teikibin_sent_marks k WHERE k.transfer_ref=l.payout_ref)`,
        )
        .bind(id, at, month, line.person_id, payoutRef),
      db
        .prepare(
          `INSERT INTO noah_teikibin_sent_returns(mark_id, returned_by, returned_at, return_ref)
           SELECT k.id, ?, ?, ? FROM noah_teikibin_sent_marks k JOIN noah_teikibin_lines l ON l.month=k.month AND l.person_id=k.person_id
            WHERE k.month=? AND k.person_id=? AND k.transfer_ref=? AND l.payout_state='paid' AND l.payout_ref=k.transfer_ref AND ${liveMark('k')}`,
        )
        .bind(owner, at, returnRef, month, line.person_id, payoutRef),
      // 戻った記録が書けた時だけ、人ごとの行を振込待ちに戻す（同じ batch の中）。行の番号・運営・時刻は、印の行に残っている。
      db
        .prepare(
          `UPDATE noah_teikibin_lines SET payout_state='pending', payout_ref=NULL, paid_by=NULL, paid_at=NULL
            WHERE month=? AND person_id=? AND payout_state='paid' AND payout_ref=?
              AND EXISTS (SELECT 1 FROM noah_teikibin_sent_returns r JOIN noah_teikibin_sent_marks k ON k.id=r.mark_id
                           WHERE k.month=? AND k.person_id=? AND k.transfer_ref=?)`,
        )
        .bind(month, line.person_id, payoutRef, month, line.person_id, payoutRef),
    ];
    let changed = 0;
    try {
      changed = Number((await db.batch(statements))[2]?.meta?.changes ?? 0);
    } catch (error) {
      // 同じ入金の番号・同じ印の戻しが、同時に入った。batch は丸ごと戻る（写した印も残らない）。下で、今の記録を読んで答える。
      if (!isUnique(error)) throw error;
    }
    const after = (await lineOf(month, code))!;
    if (!changed && !(await returned())) {
      throw new NoahAgentError((await returnRefUsed()) ? RETURN_REF_USED : '行の状態が変わりました。読み直してから、もう一度試してください。', 409);
    }
    return { line: lineView(after), changed: changed > 0 };
  }

  /**
   * 送る人の表（だれにいくら。W-noah-distribution-5）。印の無い人（振込待ち）だけを、受け取り番号の順に 1 頁ずつ返す。
   * 印のある人は、この表から消える。途中で止まっても、印の無い人だけが残るので、続きから送れる。
   * rows が false の時（寄港日の外）は、人の行を返さない。合計と、戻った記録（消さない記録）は、いつでも返す。
   */
  async function sendTable(month: string, after: string, rows: boolean, viewer?: { owner: string; open: boolean }) {
    const closed = await one<{ decided: number | null }>(`SELECT ${DECIDED_CASH} AS decided FROM noah_teikibin_months WHERE month=? AND state='closed'`, month);
    if (!closed) throw new NoahAgentError('この月はまだ締めていません。', 404);
    const ready = await sentReady();
    // 2 段の形では、この運営の生きた予定がある人だけを、送る人として出す。
    const mine = viewer && (await claimsUsed(month, viewer.open)) ? viewer.owner : null;
    const page = TEIKIBIN_LIMITS.payoutsPage;
    const [totals, waiting, returns, returnCount, claimSums, claimRows] = await Promise.all([
      one<Record<string, number | null>>(
        `SELECT SUM(payout_state='pending') AS left_count, SUM(CASE WHEN payout_state='pending' THEN cash_minor ELSE 0 END) AS left_cash,
                SUM(payout_state='held') AS held_count, SUM(CASE WHEN payout_state='held' THEN cash_minor ELSE 0 END) AS held_cash,
                SUM(payout_state='paid') AS sent_count, SUM(CASE WHEN payout_state='paid' THEN cash_minor ELSE 0 END) AS sent_cash
           FROM noah_teikibin_lines WHERE month=?`,
        month,
      ),
      rows
        ? all<{ code: string; cash_minor: number }>(
            `SELECT p.code, l.cash_minor FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id
              WHERE l.month=? AND l.payout_state='pending' AND p.code>?${mine === null ? '' : ` AND ${lineClaimed('l', true)}`} ORDER BY p.code LIMIT ?`,
            month, after, ...(mine === null ? [] : [mine]), page + 1,
          )
        : Promise.resolve([]),
      ready
        ? all<{ code: string; transfer_ref: string; return_ref: string; amount_minor: number; attempt: number; marked_at: number; returned_at: number }>(
            `SELECT p.code, k.transfer_ref, r.return_ref, k.amount_minor, k.attempt, k.marked_at, r.returned_at
               FROM noah_teikibin_sent_returns r JOIN noah_teikibin_sent_marks k ON k.id=r.mark_id JOIN noah_teikibin_people p ON p.id=k.person_id
              WHERE k.month=? ORDER BY r.returned_at DESC, p.code, k.attempt DESC LIMIT ?`,
            month, SENT_RETURNS_SHOWN,
          )
        : Promise.resolve([]),
      ready
        ? one<{ n: number }>('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns r JOIN noah_teikibin_sent_marks k ON k.id=r.mark_id WHERE k.month=?', month)
        : Promise.resolve(null),
      mine !== null
        ? one<{ mine: number; others: number }>(`SELECT COALESCE(SUM(c.claimed_by=?), 0) AS mine, COALESCE(SUM(c.claimed_by<>?), 0) AS others FROM noah_teikibin_send_claims c WHERE c.month=? AND ${liveClaim('c')}`, mine, mine, month)
        : Promise.resolve(null),
      mine !== null
        ? all<{ code: string; mine: number; claimed_at: number }>(
            `SELECT p.code, c.claimed_by=? AS mine, c.claimed_at FROM noah_teikibin_send_claims c JOIN noah_teikibin_people p ON p.id=c.person_id WHERE c.month=? AND ${liveClaim('c')} ORDER BY p.code LIMIT ?`,
            mine, month, CLAIMS_SHOWN,
          )
        : Promise.resolve([]),
    ]);
    const n = (key: string) => Number(totals?.[key] ?? 0);
    const shown = waiting.slice(0, page);
    return {
      month,
      /** 印の表（0144）があるか。無い間は、戻ってきた振込を記録できない。 */
      ready,
      ...(ready ? {} : { notReady: SENT_MISSING }),
      /** この月の締めで、現金で配ると決まった額。送った合計は、これを超えない。 */
      decidedMinor: Number(closed.decided ?? 0),
      sent: { count: n('sent_count'), cashMinor: n('sent_cash') },
      left: { count: n('left_count'), cashMinor: n('left_cash') },
      held: { count: n('held_count'), cashMinor: n('held_cash') },
      rows: shown.map((row) => ({ code: row.code, cashMinor: row.cash_minor })),
      next: waiting.length > page ? shown.at(-1)!.code : null,
      /** 戻ってきた振込の記録（新しい順。消さない）。 */
      returned: returns.map((row) => ({ code: row.code, payoutRef: row.transfer_ref, returnRef: row.return_ref, amountMinor: row.amount_minor, attempt: row.attempt, markedAt: row.marked_at, returnedAt: row.returned_at })),
      returnedCount: Number(returnCount?.n ?? 0),
      /** 送る予定（2 段の形の時だけ）。free は、まだだれの予定でもない、振込待ちの人の数。list に額は入れない（寄港日の外でも返すため）。 */
      ...(claimSums
        ? { claims: {
            mine: Number(claimSums.mine), others: Number(claimSums.others), free: Math.max(0, n('left_count') - Number(claimSums.mine) - Number(claimSums.others)),
            list: claimRows.map((row) => ({ code: row.code, mine: row.mine === 1, claimedAt: row.claimed_at })),
          } }
        : {}),
    };
  }

  async function setHold(month: string, code: string, hold: boolean) {
    const line = await requireLine(month, code);
    const from = hold ? 'pending' : 'held', to = hold ? 'held' : 'pending';
    if (line.payout_state === to) return lineView(line);
    // 送る予定がある人は、もう銀行で送っているかもしれない。保留にすると「送った」の印を付けられなくなるので、断る。
    const claims = hold && (await claimsReady());
    const changes = await run(
      `UPDATE noah_teikibin_lines SET payout_state=? WHERE month=? AND person_id=? AND payout_state=?${claims ? ` AND NOT ${lineClaimed('noah_teikibin_lines')}` : ''}`,
      to, month, line.person_id, from,
    );
    if (!changes && claims && (await claimOf(month, line.person_id))) throw new NoahAgentError(CLAIM_HOLD, 409);
    if (!changes) throw new NoahAgentError(hold ? 'この行は、振込待ちではありません。' : 'この行は、保留ではありません。', 409);
    return lineView((await lineOf(month, code))!);
  }

  async function assignGoods(owner: string, month: string, code: string, assignmentRef: string) {
    const line = await requireLine(month, code);
    if (line.goods_state === 'assigned' && line.goods_ref === assignmentRef) return lineView(line);
    if (line.goods_state !== 'pending') throw new NoahAgentError('この行は、定期便の割当待ちではありません。', 409);
    const changes = await run(
      "UPDATE noah_teikibin_lines SET goods_state='assigned', goods_ref=?, assigned_by=?, assigned_at=? WHERE month=? AND person_id=? AND goods_state='pending'",
      assignmentRef, owner, now(), month, line.person_id,
    );
    if (!changes) throw new NoahAgentError('この行は、定期便の割当待ちではありません。', 409);
    return lineView((await lineOf(month, code))!);
  }

  // -------------------------------------------------------------------------
  // 運営の画面の全体（8.3 章）
  // -------------------------------------------------------------------------

  /** 運営の画面の全体。0055 の表が無い時は、数を読まずに空の全体を返す（無い表は、入口が missingTables で知らせる）。 */
  async function overview(targetPerPersonMinor: number) {
    const missing = await missingTables();
    if (missing.some((name) => (TEIKIBIN_LEDGER_TABLES as readonly string[]).includes(name))) {
      return { currentMonth: teikibinMonthOf(now()), months: [], people: { total: 0, verified: 0, revoked: 0 }, coverage: null };
    }
    const [months, counts, pending] = await Promise.all([
      all<MonthRow>(
        `SELECT month, state, form, reserve_bps, dividend_bps, plan_price_minor, people, lines, net_cash_minor, fees_minor, reserve_minor,
                surplus_minor, pool_minor, company_minor, shortfall_minor, digest, closed_by, started_at, closed_at, ${MONTH_CARRY}
           FROM noah_teikibin_months ORDER BY month DESC LIMIT 120`,
      ),
      one<{ total: number; verified: number | null; revoked: number | null }>(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN verified_at IS NOT NULL AND revoked_at IS NULL THEN 1 ELSE 0 END) AS verified,
                SUM(CASE WHEN revoked_at IS NOT NULL THEN 1 ELSE 0 END) AS revoked
           FROM noah_teikibin_people`,
      ),
      all<{ month: string; payouts: number | null; cash: number | null; goods: number | null }>(
        `SELECT month,
                SUM(CASE WHEN payout_state='pending' THEN 1 ELSE 0 END) AS payouts,
                SUM(CASE WHEN payout_state='pending' THEN cash_minor ELSE 0 END) AS cash,
                SUM(CASE WHEN goods_state='pending' THEN 1 ELSE 0 END) AS goods
           FROM noah_teikibin_lines GROUP BY month`,
      ),
    ]);
    const verified = Number(counts?.verified ?? 0);
    const waiting = new Map(pending.map((row) => [row.month, row]));
    return {
      currentMonth: teikibinMonthOf(now()),
      months: months.map((row) => ({
        ...monthView(row),
        pendingPayouts: Number(waiting.get(row.month)?.payouts ?? 0),
        pendingCashMinor: Number(waiting.get(row.month)?.cash ?? 0),
        pendingGoods: Number(waiting.get(row.month)?.goods ?? 0),
      })),
      people: { total: Number(counts?.total ?? 0), verified, revoked: Number(counts?.revoked ?? 0) },
      coverage: teikibinCoverage(months.filter((row) => row.state === 'closed').map((row) => row.pool_minor), verified, targetPerPersonMinor),
    };
  }

  return {
    missingTables,
    tablesReady,
    join,
    setPlan,
    userView,
    paidPlan,
    planDeductionFor,
    addEntry,
    voidEntry,
    addCorrection,
    addContribution,
    voidContribution,
    verify,
    revoke,
    people,
    monthDetail,
    entriesPage,
    contributionsPage,
    preview,
    close,
    payouts,
    exportCsv,
    sentReady,
    claimsReady,
    claim,
    unclaim,
    claimedCodes,
    sendTable,
    markPaid,
    paidAs,
    markReturned,
    setHold,
    assignGoods,
    overview,
  };
}

/**
 * 有料かどうかの読み方（spec-124 の 8.4 章）。台帳が開いている時（切り替えが true・鍵が有効・要る表がある）だけ、台帳から読む。
 * 切り替えか鍵が無ければ null（読み方なし。今までどおり、料金ごとの数を使わない）。
 * 表が無い間は、読むたびに null を返す（読み方なしと同じ。全員を無料に倒さない。lib/noah-plan.ts）。
 */
export function teikibinPlanSource(flags: NoahTeikibinFlags, deps: TeikibinDependencies): NoahPlanSource | null {
  if (!flags.open) return null;
  const store = createNoahTeikibinStore(deps);
  return async (owner) => ((await store.tablesReady()) ? store.paidPlan(owner) : null);
}

function withoutPerson(line: TeikibinLine) {
  const { personId: _personId, ...rest } = line;
  return rest;
}
