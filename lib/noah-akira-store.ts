/**
 * アキラ決済の帳簿の保存（task 211）。設計: docs/noah/akira-payment-design.md の 5 章・6 章・7 章・12 章。
 * 表は docs/contracts/noah-akira-v1.sql（下書き。移行には入れていない）。率・額・日数は rules から読む（R7）。
 * ここで数字として持つのは、1 頁の数・1 回の人数などの上限だけ（AKIRA_LIMITS）。
 */
import { AKIRA_LEDGER_CURRENCY } from './noah-akira-provider.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_PARTY_CURRENT_LINE } from './noah-market-related-parties.ts';
import { createNoahPortDay, noahPortDayLatestOpen } from './noah-port-day.ts';
import type { AkiraRules } from './noah-akira-config.ts';
import { SUPPORT_TAKE_BPS } from './noah-fee-policy.ts';
import { NOAH_SUPPORT_FEE_LABEL, NOAH_SUPPORT_FEE_REF, noahSupportFeeBps, noahSupportSurcharge } from './noah-support.ts';
import {
  akiraAllocate, akiraAllocateWithin,
  AKIRA_LINE_KINDS, AKIRA_LINE_REVENUE, akiraAccounts, akiraAmount, akiraCanCharge, akiraDeferredKind, akiraHoldMoves, akiraLabel, akiraMonth, akiraMonthOf,
  akiraAgentRef, akiraDisputeLostMoves, akiraDisputeOpenMoves, akiraDisputeWonMoves, akiraPaidMoves, akiraPlanStatement, akiraReference, akiraReceipt, akiraRefundMoves, akiraSplit, akiraTestFee, akiraVoidMoves,
  type AkiraEntryKind, type AkiraLineKind, type AkiraMove, type AkiraRealm, type AkiraSplit, type AkiraSplitLine,
} from './noah-akira.ts';

/** 決済時点の自社売上の内訳。送金命令ではない。返金・異議は後続仕訳で扱う。 */
export function akiraMerchantRoute(
  realm: AkiraRealm, lines: readonly AkiraSplitLine[], split: AkiraSplit, lineageMinor: number,
) {
  const amounts = { product_price: 0, esim_fee: 0, title_sale_fee: 0 };
  if (lines.length !== split.rows.length) throw new RangeError('Akira route line count');
  lines.forEach((line, i) => {
    const row = split.rows[i];
    if (line.id !== row.id) throw new RangeError('Akira route line order');
    const kind = AKIRA_LINE_REVENUE[line.kind];
    // 作者への支払、応援の実費上乗せ、相殺は銀行への入金原資にしない。
    if (line.creatorOwnerId !== null || line.surcharge || !kind) return;
    amounts[kind] += row.cardPartMinor - row.feePartMinor;
  });
  if (!Number.isSafeInteger(lineageMinor) || lineageMinor < 0) throw new RangeError('Akira route lineage');
  const externalNet = amounts.product_price + amounts.esim_fee + amounts.title_sale_fee - lineageMinor;
  const amountMinor = Math.max(0, Math.min(externalNet, split.companyNetMinor - lineageMinor, split.collectMinor - split.feeMinor));
  if (!amountMinor) return null;
  return {
    v: 1, target: realm === 'live' ? 'avokado_us_bank' : 'test_only',
    currency: AKIRA_LEDGER_CURRENCY, amountMinor,
    // 口座と通貨の組合せを決済先で確認できるまでは、着金にも送金可能額にもしない。
    status: 'unconnected',
  } as const;
}

export const AKIRA_LIMITS = Object.freeze({
  /** 一覧の 1 頁の行の数。 */
  page: 200,
  /** 月の締めの 1 回に扱う人の数。 */
  closePeople: 200,
  /** 1 つの明細に入る行の数（R32）。 */
  statementLines: 1000,
  /** 1 回の batch に入れる動きの数（D1 は 1 回 50 文まで）。 */
  movesPerBatch: 45,
  /** 1 文の IN に入れる番号の数（D1 は 1 文 100 個の値まで）。 */
  idsPerStatement: 90,
  /** 1 日のミリ秒。 */
  dayMs: 86_400_000,
  /** posting のまま、これより古い取引を J11 で数える。 */
  postingStaleMs: 600_000,
  /** 運営の直しの理由の、一番短い字数。 */
  adjustNoteMin: 10,
  /** 書き込みの本文の大きさ（R31）。 */
  body: 4096,
});

export const AKIRA_TABLES = [
  'noah_akira_people', 'noah_akira_lines', 'noah_akira_statements', 'noah_akira_collections',
  'noah_akira_entries', 'noah_akira_moves', 'noah_akira_payouts', 'noah_akira_titles', 'noah_akira_trades',
] as const;

export type AkiraStoreDependencies = {
  db: D1Database;
  now: () => number;
  rules: AkiraRules;
  realm: AkiraRealm;
  uuid?: () => string;
  /** 寄港日の種（環境の秘密の値 NOAH_PORT_DAY_SEED）。無い・短い時は、寄港日が来ない（払い出しと月の請求は閉じたまま）。 */
  portDaySeed?: string | null;
  /** 設定 NOAH_AKIRA が開いているか（既定は真）。閉じている時の読み出しは、寄港日の決まりを足さない（返事を変えない）。 */
  settingOpen?: boolean;
  /** 後払いの上限に届いた時の知らせ（中身の無い合図）。同じ source は 1 回だけ鳴らす口を渡す。失敗しても、行は変わらない。 */
  onCapReached?: ((ownerId: string, source: string) => Promise<unknown>) | null;
  /**
   * 名義の売り買いが終わる時に、名義の記録と同じ処理の中で呼ぶ（task 223 の段 2。運用の権限を買った人へ渡す）。
   * 失敗したら、売り買いを done にしない。もう一度呼べば、続きを書く（呼ばれる側も、2 回書かない形）。
   */
  onTitleDone?: ((trade: AkiraTradeRow) => Promise<unknown>) | null;
};

type PersonRow = {
  owner_id: string; offset_opt: number; monthly_cap_minor: number; payer_ref: string | null; method_ref: string | null;
  method_label: string | null; payer_terms: string | null; payer_agreed_at: number | null; payout_min_minor: number | null;
  manual_payout: number; payout_terms: string | null; payout_agreed_at: number | null;
  restricted_at: number | null; restricted_reason: string | null;
};

export type AkiraLineRow = {
  id: string; realm: AkiraRealm; owner_id: string; kind: AkiraLineKind; amount_minor: number; reference: string;
  label: string; month: string; creator_owner_id: string | null; agent_ref: string | null; title_trade_id: string | null;
  take_bps: number; psp_bearer: 'company' | 'creator'; detail: string; statement_id: string | null;
  state: 'open' | 'billed' | 'paid' | 'refunded' | 'void'; created_at: number; closed_at: number | null; close_reason: string | null;
};

export type AkiraStatementRow = {
  id: string; realm: AkiraRealm; owner_id: string; cause: 'instant' | 'threshold' | 'month'; month: string | null;
  line_count: number; total_minor: number; offset_minor: number; collect_minor: number;
  state: 'open' | 'collecting' | 'paid' | 'past_due' | 'void'; due_at: number; attempts: number; digest: string;
  created_at: number; paid_at: number | null; closed_at: number | null; close_reason: string | null;
};

export type AkiraCollectionRow = {
  id: string; realm: AkiraRealm; statement_id: string; attempt: number; rail: 'akira_test' | 'stripe_card' | 'stripe_bank';
  presence: 'on_session' | 'off_session'; amount_minor: number;
  state: 'requested' | 'authorized' | 'succeeded' | 'failed' | 'canceled' | 'unknown';
  provider_ref: string | null; session_ref: string | null; fee_minor: number | null; failure: string | null;
  requested_at: number; settled_at: number | null;
};

export type AkiraTradeRow = {
  id: string; realm: AkiraRealm; agent_ref: string; seller_owner_id: string; buyer_owner_id: string | null; price_minor: number;
  deposit_minor: number; fee_minor: number; fee_payer: 'seller' | 'buyer'; fee_line_id: string | null; facts_digest: string | null;
  facts: string | null; terms_version: string;
  state: 'offered' | 'agreed' | 'deposit_sent' | 'deposit_received' | 'fee_paid' | 'balance_sent' | 'balance_received' | 'done' | 'cancelled' | 'frozen';
  created_at: number; updated_at: number; closed_at: number | null; close_reason: string | null; frozen_from: string | null;
  /** 売り場（task 222）から作った売り買いで、同意できる 1 人。NULL はだれでも（task 217 のまま）。 */
  invited_owner_id?: string | null;
  /** 引き継ぎの紙（task 222 の 2.3）。 */
  handover?: string | null;
};

/** 仮の名義の間（task 217 の手順 5・task 221 の 3.4）。手付を受け取った後から、終わるか取りやめるまで。 */
export const AKIRA_PROVISIONAL_SQL = `(t.state = 'deposit_received' OR (t.deposit_minor > 0 AND t.state IN ('fee_paid', 'balance_sent', 'balance_received'))
  OR (t.state = 'frozen' AND (t.frozen_from = 'deposit_received' OR (t.deposit_minor > 0 AND t.frozen_from IN ('fee_paid', 'balance_sent', 'balance_received')))))`;

type EntryRow = {
  id: string; realm: AkiraRealm; kind: AkiraEntryKind; reference: string; move_count: number; total_minor: number;
  state: 'posting' | 'posted'; plan: string; note: string; actor: string; created_at: number; posted_at: number | null;
};

export type AkiraLineInput = {
  ownerId: string; kind: AkiraLineKind; amountMinor: number; reference: string; label: string; month: string;
  creatorOwnerId?: string | null; agentRef?: string | null; titleTradeId?: string | null;
  detail?: Record<string, unknown>; instant?: boolean;
};

const DIFFERENT = '同じ番号の記録が、違う内容であります。';
// 後払いの明細の「1 人に進行中は 1 つ」（R8）。その場の買い物の明細（instant）は、後払いの未払いで止めないので数えない。
const ACTIVE_STATEMENT = "state IN ('open', 'collecting', 'past_due') AND cause <> 'instant'";
const NOT_INSTANT = "COALESCE(json_extract(detail, '$.instant'), 0) = 0";
// 契約の日に請求する eSIM の月額（detail.contractDueAt がある行）は、後払いの上限で数えない。
const NOT_CONTRACT = "json_extract(detail, '$.contractDueAt') IS NULL";
/** 支払い方法はあるが、同意の文の版が今の物と違う人（カードへ請求しない人）の行か。version は、今の版を渡す ? の印。 */
const oldTerms = (row: 'l' | 's', version = '?') => `EXISTS (SELECT 1 FROM noah_akira_people p WHERE p.realm=${row}.realm AND p.owner_id=${row}.owner_id
  AND p.method_ref IS NOT NULL AND p.payer_ref IS NOT NULL AND p.payer_terms IS NOT ${version})`;
const USAGE_KINDS = new Set<AkiraLineKind>(['cloud_usage', 'agent_usage']);
const CREATOR_KINDS = new Set<AkiraLineKind>(['purchase', 'agent_usage']);
const OPAQUE_MARK = /^[0-9a-f]{64}$/u;

const BALANCE_SQL = `SELECT COALESCE(SUM(delta), 0) FROM (
  SELECT m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id = m.entry_id
    WHERE e.state = 'posted' AND m.realm = ?1 AND m.to_account = ?2 AND (?3 IS NULL OR e.posted_at < ?3)
  UNION ALL
  SELECT -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id = m.entry_id
    WHERE e.state = 'posted' AND m.realm = ?1 AND m.from_account = ?2 AND (?3 IS NULL OR e.posted_at < ?3)
)`;

function ownerText(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new NoahAgentError(`${label}を確かめてください。`, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > 256) throw new NoahAgentError(`${label}を確かめてください。`, 400);
  return text;
}

function optionalText(value: unknown, min: number, max: number, label: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new NoahAgentError(`${label}を確かめてください。`, 400);
  }
  return value.trim();
}

const ACCOUNT = /^(?:company|psp:stripe|psp:akira_test|bank:manual|person:[\s\S]{1,256}|hold:(?:statement|payout|dispute|title):[^:]{1,200})$/u;

/** 運営の直しで使える口の名前（akiraAccounts で作れる形だけ）。 */
export function akiraAccountName(value: unknown, realm: AkiraRealm): string {
  if (typeof value !== 'string' || !ACCOUNT.test(value)) throw new NoahAgentError('口の名前を確かめてください。', 400);
  if (realm === 'live' && value === 'psp:akira_test') throw new NoahAgentError('口の名前を確かめてください。', 400);
  return value;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

function lineDetail(row: Pick<AkiraLineRow, 'detail'>): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(row.detail);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/**
 * 応援の上乗せの印（W-noah-fees-5）。fee は上乗せの行（detail.supportFee が、応援の行の番号）。
 * base は、上乗せを選んだ応援の行（detail.surcharge が真）。ほかの行は null（今までと同じ扱い）。
 */
export function akiraSupportFeeRole(row: Pick<AkiraLineRow, 'kind' | 'detail'>): 'base' | 'fee' | null {
  if (row.kind !== 'purchase' || !row.detail.includes('"support"')) return null;
  const detail = lineDetail(row);
  if (detail.support !== true) return null;
  if (typeof detail.supportFee === 'string') return 'fee';
  return detail.surcharge === true ? 'base' : null;
}

/** 上乗せの行が指す、応援の行の番号。上乗せの行でなければ null。 */
function supportFeeBase(row: Pick<AkiraLineRow, 'kind' | 'detail'>): string | null {
  return akiraSupportFeeRole(row) === 'fee' ? String(lineDetail(row).supportFee) : null;
}

/** 応援の行に書いた、押す前に見せた上乗せの額（detail.quote）。無ければ 0。 */
function supportFeeQuote(row: Pick<AkiraLineRow, 'detail'>): number {
  const quote = lineDetail(row).quote;
  return typeof quote === 'number' && Number.isSafeInteger(quote) && quote > 0 ? quote : 0;
}

export function akiraLineView(row: AkiraLineRow, view: 'payer' | 'creator' | 'operator' = 'payer') {
  const detail = lineDetail(row);
  return {
    id: row.id, kind: row.kind, amountMinor: row.amount_minor, label: row.label, month: row.month,
    ...(view === 'creator' ? {} : { reference: row.reference }),
    // 会社が受け取る名目（R-noah-fees-02）。作者のいる行は、会社の代金ではないので null。
    ...(view === 'operator' ? { ownerId: row.owner_id, revenueKind: row.creator_owner_id === null ? AKIRA_LINE_REVENUE[row.kind] : null } : {}),
    creatorOwnerId: view === 'creator' ? undefined : row.creator_owner_id,
    agentRef: row.agent_ref, state: row.state, statementId: row.statement_id,
    instant: detail.instant === true, createdAt: row.created_at,
  };
}

/**
 * 寄港日を待つ明細の、集める前の仮の期限。いちばん遅い寄港日から数える。種を使わないので、この数から寄港日は分からない。
 * 月の明細は、その月を締めた後の寄港日。しきい値の明細は、作った月の寄港日が済んだかを書かずに、次の月の寄港日から数える。
 * 寄港日に集める時に、その寄港日から数えた期限に直す（anchorDue）。
 */
function waitingDue(month: string | null, at: number, rules: Pick<AkiraRules, 'graceDays'>) {
  return Math.max(at, noahPortDayLatestOpen(month ?? new Date(at).toISOString().slice(0, 7))) + rules.graceDays * AKIRA_LIMITS.dayMs;
}

/** dueAt が null の明細は、寄港日を待っている明細（期限は、寄港日から graceDays 日）。 */
export function akiraStatementView(row: AkiraStatementRow, rules: Pick<AkiraRules, 'graceDays' | 'portDayOnly'>) {
  const waiting = rules.portDayOnly && row.cause !== 'instant' && row.due_at === waitingDue(row.month, row.created_at, rules);
  return {
    id: row.id, cause: row.cause, month: row.month, lineCount: row.line_count, totalMinor: row.total_minor,
    offsetMinor: row.offset_minor, collectMinor: row.collect_minor, state: row.state, dueAt: waiting ? null : row.due_at,
    attempts: row.attempts, createdAt: row.created_at, paidAt: row.paid_at,
  };
}

export function createNoahAkiraStore(deps: AkiraStoreDependencies) {
  const { db, rules, realm } = deps;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const portDay = createNoahPortDay({ seed: deps.portDaySeed, db });
  /** 明細を外へ返す時の決まり。設定が閉じている時は、期限を表のまま返す。 */
  const viewRules = { graceDays: rules.graceDays, portDayOnly: rules.portDayOnly && deps.settingOpen !== false };
  const statementView = (row: AkiraStatementRow) => akiraStatementView(row, viewRules);
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);
  const stmt = (query: string, ...args: unknown[]) => db.prepare(query).bind(...args);

  // ---------------------------------------------------------------------------
  // 表と人
  // ---------------------------------------------------------------------------

  async function ready(): Promise<boolean> {
    const rows = await all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${AKIRA_TABLES.map(() => '?').join(', ')})`,
      ...AKIRA_TABLES,
    );
    return rows.length === AKIRA_TABLES.length;
  }

  const personRow = (ownerId: string) => one<PersonRow>('SELECT * FROM noah_akira_people WHERE realm=? AND owner_id=?', realm, ownerId);

  /** 人の設定。行が無ければ既定（相殺は rules.offsetDefault、月の上限は 0。R34）。書かない。 */
  async function person(ownerId: string) {
    const row = await personRow(ownerId);
    return {
      ownerId,
      offset: row ? row.offset_opt === 1 : rules.offsetDefault,
      capMinor: row?.monthly_cap_minor ?? 0,
      hasMethod: !!row?.method_ref,
      methodLabel: row?.method_label ?? null,
      payerRef: row?.payer_ref ?? null,
      payerTerms: row?.payer_terms ?? null,
      methodRef: row?.method_ref ?? null,
      payoutMinMinor: row?.payout_min_minor ?? null,
      manualPayout: row?.manual_payout === 1,
      payoutTerms: row?.payout_terms ?? null,
      payoutAgreedAt: row?.payout_agreed_at ?? null,
      restricted: row?.restricted_at != null,
      restrictedReason: row?.restricted_reason ?? null,
      saved: !!row,
    };
  }

  async function ensurePerson(ownerId: string) {
    const at = now();
    await run(
      'INSERT OR IGNORE INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
      realm, ownerId, rules.offsetDefault ? 1 : 0, at, at,
    );
  }

  async function saveSettings(ownerId: string, input: { offset?: boolean; capMinor?: number; payoutMinMinor?: number | null }) {
    const id = ownerText(ownerId, '利用者');
    if (input.offset !== undefined && typeof input.offset !== 'boolean') throw new NoahAgentError('相殺の設定を確かめてください。', 400);
    if (input.capMinor !== undefined
      && (!Number.isSafeInteger(input.capMinor) || input.capMinor < 0 || input.capMinor > rules.capMaxMinor)) {
      throw new NoahAgentError('月の上限を確かめてください。', 400);
    }
    if (input.payoutMinMinor !== undefined && input.payoutMinMinor !== null
      && (!Number.isSafeInteger(input.payoutMinMinor) || input.payoutMinMinor < rules.payoutMinMinor || input.payoutMinMinor > 99_999_999)) {
      throw new NoahAgentError('払い出しの最低額を確かめてください。', 400);
    }
    await ensurePerson(id);
    const sets: string[] = [];
    const args: unknown[] = [];
    if (input.offset !== undefined) { sets.push('offset_opt=?'); args.push(input.offset ? 1 : 0); }
    if (input.capMinor !== undefined) { sets.push('monthly_cap_minor=?'); args.push(input.capMinor); }
    if (input.payoutMinMinor !== undefined) { sets.push('payout_min_minor=?'); args.push(input.payoutMinMinor); }
    if (sets.length) await run(`UPDATE noah_akira_people SET ${sets.join(', ')}, updated_at=? WHERE realm=? AND owner_id=?`, ...args, now(), realm, id);
    return person(id);
  }

  // ---------------------------------------------------------------------------
  // 数
  // ---------------------------------------------------------------------------

  /** 口の残高（5.7）。before を渡すと、その時刻より前に書き終わった取引だけ。 */
  async function balance(account: string, before?: number): Promise<number> {
    const row = await db.prepare(`SELECT (${BALANCE_SQL}) AS balance_minor`)
      .bind(realm, account, before ?? null).first<{ balance_minor: number }>();
    return Number(row?.balance_minor ?? 0);
  }

  async function unpaid(ownerId: string): Promise<number> {
    const row = await one<{ total: number }>(
      "SELECT COALESCE(SUM(amount_minor), 0) AS total FROM noah_akira_lines WHERE realm=? AND owner_id=? AND state IN ('open', 'billed')",
      realm, ownerId,
    );
    return Number(row?.total ?? 0);
  }

  /** 後払いの上限で数える、まだ払っていない額。契約の日に請求する eSIM の月額は、入れない。 */
  async function capUnpaid(ownerId: string): Promise<number> {
    const row = await one<{ total: number }>(
      `SELECT COALESCE(SUM(amount_minor), 0) AS total FROM noah_akira_lines WHERE realm=? AND owner_id=? AND state IN ('open', 'billed') AND ${NOT_CONTRACT}`,
      realm, ownerId,
    );
    return Number(row?.total ?? 0);
  }

  async function usageOf(ownerId: string, month: string): Promise<number> {
    const row = await one<{ total: number }>(
      `SELECT COALESCE(SUM(amount_minor), 0) AS total FROM noah_akira_lines WHERE realm=? AND owner_id=? AND month=?
        AND kind IN ('cloud_usage', 'agent_usage') AND state IN ('open', 'billed', 'paid') AND ${NOT_INSTANT}`,
      realm, ownerId, akiraMonth(month),
    );
    return Number(row?.total ?? 0);
  }

  // ---------------------------------------------------------------------------
  // 取引（5.6。2 段で書く）
  // ---------------------------------------------------------------------------

  type PostInput = { kind: AkiraEntryKind; reference: string; moves: AkiraMove[]; totalMinor: number; note?: string; actor: string };

  async function post(input: PostInput): Promise<EntryRow> {
    const { kind, reference, moves, totalMinor, actor } = input;
    const note = input.note ?? '';
    if (!moves.length) throw new RangeError('Akira entry requires moves');
    if (moves.reduce((sum, move) => sum + move.amountMinor, 0) !== totalMinor) throw new RangeError('Akira entry total does not match');
    const plan = JSON.stringify(moves);
    let entry = await one<EntryRow>('SELECT * FROM noah_akira_entries WHERE realm=? AND kind=? AND reference=?', realm, kind, reference);
    if (entry && entry.plan !== plan) throw new NoahAgentError(DIFFERENT, 409);
    if (!entry) {
      const id = uuid();
      try {
        await run(
          `INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, note, actor, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'posting', ?, ?, ?, ?)`,
          id, realm, kind, reference, moves.length, totalMinor, plan, note, actor, now(),
        );
      } catch (error) {
        const existing = await one<EntryRow>('SELECT * FROM noah_akira_entries WHERE realm=? AND kind=? AND reference=?', realm, kind, reference);
        if (!existing) throw error;
        if (existing.plan !== plan) throw new NoahAgentError(DIFFERENT, 409);
      }
      entry = await one<EntryRow>('SELECT * FROM noah_akira_entries WHERE realm=? AND kind=? AND reference=?', realm, kind, reference);
      if (!entry) throw new Error('Akira entry was not written');
    }
    if (entry.state === 'posted') return entry;
    return finishEntry(entry);
  }

  /** 保存した plan から、動きの残りと posted を書く（入力を読み直さない）。 */
  async function finishEntry(entry: EntryRow): Promise<EntryRow> {
    const moves = JSON.parse(entry.plan) as AkiraMove[];
    const at = now();
    for (const part of chunks(moves, AKIRA_LIMITS.movesPerBatch)) {
      await db.batch(part.map(move => stmt(
        `INSERT OR IGNORE INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        entry.id, move.seq, realm, move.kind, move.from, move.to, move.amountMinor, move.lineId, at,
      )));
    }
    await run("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=? AND state='posting'", now(), entry.id);
    const done = await one<EntryRow>('SELECT * FROM noah_akira_entries WHERE id=?', entry.id);
    if (!done || done.state !== 'posted') throw new Error('Akira entry was not posted');
    return done;
  }

  // ---------------------------------------------------------------------------
  // 請求の行
  // ---------------------------------------------------------------------------

  const lineByReference = (kind: AkiraLineKind, reference: string) =>
    one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE realm=? AND kind=? AND reference=?', realm, kind, reference);

  function sameLine(row: AkiraLineRow, line: ReturnType<typeof normalizeLine>) {
    // 作者と仮の名義の番号は、名義の記録で決まる（task 217 の手順 4）。送り直しでは、ほかの中身を比べる。
    return row.owner_id === line.ownerId && row.amount_minor === line.amountMinor && row.label === line.label
      && row.month === line.month && (row.creator_owner_id === null) === (line.creatorOwnerId === null) && row.agent_ref === line.agentRef
      && row.detail === line.detail;
  }

  function normalizeLine(input: AkiraLineInput) {
    const ownerId = ownerText(input.ownerId, '払う人');
    if (!AKIRA_LINE_KINDS.includes(input.kind)) throw new NoahAgentError('行の種類を確かめてください。', 400);
    const creatorOwnerId = input.creatorOwnerId == null ? null : ownerText(input.creatorOwnerId, '作者');
    if (creatorOwnerId !== null && !CREATOR_KINDS.has(input.kind)) throw new NoahAgentError('この種類の行に、作者は付けられません。', 400);
    if (creatorOwnerId === ownerId) throw new NoahAgentError('自分の Agent は、自分に請求できません。', 400);
    const titleTradeId = optionalText(input.titleTradeId, 3, 200, '売り買いの番号');
    if (titleTradeId !== null && creatorOwnerId === null) throw new NoahAgentError('売り買いの番号には、作者が要ります。', 400);
    if (input.instant !== undefined && typeof input.instant !== 'boolean') throw new NoahAgentError('その場の買い物かを確かめてください。', 400);
    const raw = input.detail ?? {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new NoahAgentError('行の中身を確かめてください。', 400);
    const detailObject: Record<string, unknown> = { ...raw };
    delete detailObject.instant;
    if (input.instant) detailObject.instant = true;
    const detail = JSON.stringify(detailObject);
    if (detail.length > 2000) throw new NoahAgentError('行の中身が大きすぎます。', 400);
    // 応援の行（作業票 284。detail.support が真の買い切りの行）は、決まりの率にかかわらず、会社の取り分 0。
    const support = input.kind === 'purchase' && detailObject.support === true;
    if (support && creatorOwnerId === null) throw new NoahAgentError('応援の行には、作った人が要ります。', 400);
    const takeBps = creatorOwnerId === null ? 10_000 : support ? SUPPORT_TAKE_BPS : rules.takeBps;
    return {
      ownerId, kind: input.kind, amountMinor: akiraAmount(input.amountMinor), reference: akiraReference(input.reference),
      label: akiraLabel(input.label), month: akiraMonth(input.month), creatorOwnerId,
      agentRef: akiraAgentRef(optionalText(input.agentRef, 3, 300, 'Agent の番号')), titleTradeId, detail, instant: input.instant === true,
      takeBps,
      // 会社の取り分が 0% の行は、決済の実費を受け取る側が持つ（2026-12-13。設計 5.4）。
      pspBearer: creatorOwnerId === null ? 'company' as const : takeBps === 0 ? rules.pspBearerZeroTake : rules.pspBearer,
    };
  }

  /** 後払いの上限に届いているか（寄港日まで請求を待つ間だけの決まり）。 */
  const capReached = (capMinor: number, unpaidMinor: number) => rules.portDayOnly && capMinor > 0 && unpaidMinor >= capMinor;

  /** 上限に届いたら、1 回だけ知らせる。印は、上限の額と、それまでに払い終わった明細の数（払うか、上限を変えると、次の 1 回になる）。日は書かない。 */
  async function tellCapReached(ownerId: string) {
    if (!deps.onCapReached) return;
    try {
      const { capMinor } = await person(ownerId);
      if (!capReached(capMinor, await capUnpaid(ownerId))) return;
      const paid = await one<{ n: number }>("SELECT COUNT(*) AS n FROM noah_akira_statements WHERE realm=? AND owner_id=? AND state='paid' AND cause<>'instant'", realm, ownerId);
      await deps.onCapReached(ownerId, `akira-cap:${realm}:${capMinor}:${Number(paid?.n ?? 0)}`);
    } catch { /* 知らせが出なくても、行はもう書けている。お金の画面には、いつも出る。 */ }
  }

  /** 請求の行を足す（R3・R6・R11）。足せない時は { ok: false, reason } を返し、書かない。 */
  /**
   * with: 行と同じ batch に入れる文（作業票 284 の応援の記録）。行の番号と、名義で決まった作者を受け取る。
   * batch が断られたら、行も、with の文も、どちらも書かれない（半分だけ進まない）。
   */
  async function addLine(input: AkiraLineInput, options: { with?: (lineId: string, line: { creatorOwnerId: string | null }) => ReturnType<typeof stmt>[] } = {}) {
    const line = normalizeLine(input);
    const existing = await lineByReference(line.kind, line.reference);
    if (!existing && line.creatorOwnerId !== null && line.agentRef !== null) {
      // 作者の分の行き先は、名義の記録が勝つ（task 217 の手順 4）。閉で、記録が 1 つも無い時は、今までと同じ。
      const owner = await titleOwner(line.agentRef);
      if (owner === null) {
        if (rules.titleOpen) await titleFirst(line.agentRef, line.creatorOwnerId);
      } else {
        if (owner === line.ownerId) return { ok: false as const, reason: 'self_charge' };
        line.creatorOwnerId = owner;
      }
      const trade = await one<{ id: string }>(
        `SELECT t.id FROM noah_akira_trades t WHERE t.realm=? AND t.agent_ref=? AND ${AKIRA_PROVISIONAL_SQL} LIMIT 1`, realm, line.agentRef,
      );
      if (trade) line.titleTradeId = trade.id;
    }
    if (existing) {
      if (!sameLine(existing, line)) throw new NoahAgentError(DIFFERENT, 409);
      return { ok: true as const, line: existing, duplicate: true, statement: null };
    }
    if (!line.instant) {
      const me = await person(line.ownerId);
      const check = akiraCanCharge({
        open: true, restricted: me.restricted, kind: line.kind, capMinor: me.capMinor,
        usageThisMonthMinor: USAGE_KINDS.has(line.kind) ? await usageOf(line.ownerId, line.month) : 0,
        unpaidMinor: await unpaid(line.ownerId), amountMinor: line.amountMinor, hasMethod: me.hasMethod,
        balanceMinor: await balance(akiraAccounts.person(line.ownerId)), offsetAllowed: me.offset,
        ...(rules.portDayOnly ? { capUnpaidMinor: await capUnpaid(line.ownerId) } : {}),
      });
      if (!check.ok) return { ok: false as const, reason: check.reason };
    }
    // 寄港日まで請求を待つ間、まだ払っていない額が上限を超えないように、数える事と書く事を 1 つの文でする。超える時は額を 0 にして、CHECK で batch ごと断る。
    const capped = !line.instant && rules.portDayOnly && akiraDeferredKind(line.kind);
    const id = uuid();
    const lineInsert = stmt(
      `INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref,
        title_trade_id, take_bps, psp_bearer, detail, state, created_at) VALUES (?1, ?2, ?3, ?4, ${capped ? `CASE WHEN ?5 + (
          SELECT COALESCE(SUM(amount_minor), 0) FROM noah_akira_lines WHERE realm=?2 AND owner_id=?3 AND state IN ('open', 'billed') AND ${NOT_CONTRACT}
        ) <= (SELECT monthly_cap_minor FROM noah_akira_people WHERE realm=?2 AND owner_id=?3) THEN ?5 ELSE 0 END` : '?5'},
        ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'open', ?15)`,
      id, realm, line.ownerId, line.kind, line.amountMinor, line.reference, line.label, line.month, line.creatorOwnerId,
      line.agentRef, line.titleTradeId, line.takeBps, line.pspBearer, line.detail, now(),
    );
    // 0078 がある時は、現在の支払い印の読み取り・行・行時点の写しを 1 batch にする。
    // 表が無い旧環境だけは、従来の行だけの書き込みへ戻す。
    const hasPartyMarks = (await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'"))?.name === 'noah_akira_party_marks';
    const observedAt = now();
    try {
      // Read the current mark in the same D1 transaction as the line write. A
      // separate SELECT here could copy a mark that was deactivated meanwhile.
      const snapshot = hasPartyMarks ? stmt(
        `INSERT OR IGNORE INTO noah_akira_party_marks (realm, owner_id, line_id, kind, mark, active, observed_at)
          SELECT realm, owner_id, ?, 'payment', mark, 1, ?
          FROM noah_akira_party_marks
          WHERE realm=? AND owner_id=? AND line_id=? AND kind='payment' AND active=1
            AND length(mark)=64 AND mark=lower(mark) AND mark NOT GLOB '*[^0-9a-f]*'`,
        id, observedAt, realm, line.ownerId, NOAH_PARTY_CURRENT_LINE,
      ) : null;
      const extra = options.with ? options.with(id, { creatorOwnerId: line.creatorOwnerId }) : [];
      if (snapshot || extra.length) await db.batch([lineInsert, ...(snapshot ? [snapshot] : []), ...extra]);
      else await lineInsert.run();
    } catch (error) {
      const raced = await lineByReference(line.kind, line.reference);
      if (!raced) {
        // 同時に来たほかの後払いが、先に上限まで使った。
        if (capped && error instanceof Error && /CHECK constraint failed/iu.test(error.message)
          && line.amountMinor + await capUnpaid(line.ownerId) > (await person(line.ownerId)).capMinor) return { ok: false as const, reason: 'cap_exceeded' as const };
        throw error;
      }
      if (!sameLine(raced, line)) throw new NoahAgentError(DIFFERENT, 409);
      return { ok: true as const, line: raced, duplicate: true, statement: null };
    }
    const row = await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=?', id);
    if (!row) throw new Error('Akira line was not written');
    let statement: AkiraStatementRow | null = null;
    if (!line.instant) {
      const open = await one<{ total: number }>(
        // 応援の上乗せの行は、しきい値に数えない（上乗せを選んだだけで、明細に入って取り消せなくなる事が無い）。
        `SELECT COALESCE(SUM(amount_minor), 0) AS total FROM noah_akira_lines WHERE realm=? AND owner_id=? AND state='open' AND ${NOT_INSTANT}
          AND json_extract(detail, '$.supportFee') IS NULL`,
        realm, line.ownerId,
      );
      if (Number(open?.total ?? 0) >= rules.thresholdMinor) {
        const formed = await formStatement({ ownerId: line.ownerId, cause: 'threshold' });
        statement = formed.statement ?? null;
      }
      if (capped) await tellCapReached(line.ownerId);
    }
    return { ok: true as const, line: row, duplicate: false, statement };
  }

  // ---------------------------------------------------------------------------
  // 明細
  // ---------------------------------------------------------------------------

  const statementById = (id: string) => one<AkiraStatementRow>('SELECT * FROM noah_akira_statements WHERE id=? AND realm=?', id, realm);
  const activeStatement = (ownerId: string) =>
    one<AkiraStatementRow>(`SELECT * FROM noah_akira_statements WHERE realm=? AND owner_id=? AND ${ACTIVE_STATEMENT}`, realm, ownerId);
  const statementLines = (statementId: string) =>
    all<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE statement_id=? AND realm=? ORDER BY created_at, id', statementId, realm);

  /** offset が false の時は、相殺を使わない（その場の買い物。task 212 の手順 1 の 3。相殺は task 219）。 */
  type FormInput = { ownerId: string; cause: 'instant' | 'threshold' | 'month'; month?: string; lineIds?: string[]; offset?: boolean };
  type FormResult = { statement?: AkiraStatementRow; existing?: boolean; carried?: boolean; empty?: boolean };

  /**
   * 応援の上乗せを、この明細の 1 回の計算に置き換える（W-noah-fees-5。R-noah-fees-06）。印のある行が無ければ null（明細は、今までと同じに作る）。
   * - 押した時に置いた上乗せの行（1 件ごとに見せた額）と、前の明細の上乗せの行は、取り消す。代わりに、この明細の分を 1 回だけ計算して足す。
   * - 式: 上乗せを選んだ応援の、カードで払う分の合計を S として、ceil(S ÷ (1 − 実費の率)) − S。残高だけで払う明細は S が 0 なので、上乗せも 0。
   * - 1 件ごとに見せた額（行の detail.quote）の足し算を超えない。率が後で変わっても、見せた額より多く請求しない。
   * - まとめた上乗せは、応援の額の割合で 1 件ずつに割り当てる（合計は 1 円も違わない）。1 件の割り当ては、その 1 件に見せた額まで。0 円の割り当ての応援には、行を作らない。
   * before は、明細と同じ batch の先頭で流す文。done は、明細を作らずに返す答え。
   */
  async function supportSurcharge(ownerId: string, lines: AkiraLineRow[], offset: boolean) {
    const roles = lines.map(line => akiraSupportFeeRole(line));
    if (roles.every(role => role === null)) return null;
    const old = lines.filter((_, i) => roles[i] === 'fee');
    const normal = lines.filter((_, i) => roles[i] !== 'fee');
    const feeBps = noahSupportFeeBps(rules);
    const me = await person(ownerId);
    const balanceMinor = await balance(akiraAccounts.person(ownerId));
    let picked = normal;
    let adds: { base: AkiraLineRow; amountMinor: number }[] = [];
    while (picked.length) {
      const amounts = picked.map(line => line.amount_minor);
      const plan = akiraPlanStatement({
        totalMinor: amounts.reduce((sum, amount) => sum + amount, 0), balanceMinor, offsetAllowed: me.offset && offset, minChargeMinor: rules.minChargeMinor,
      });
      // 上乗せを入れる前の額で、今までと同じに決める。最小の請求額に届かない時は、何も変えずに次へ回す。
      if (plan.action === 'carry') return { done: { carried: true } as FormResult, lines, before: [], expected: null };
      const on = picked.flatMap((line, i) => akiraSupportFeeRole(line) === 'base' && line.psp_bearer === 'creator' && line.creator_owner_id !== null ? [i] : []);
      adds = [];
      if (on.length && plan.collectMinor > 0 && feeBps > 0) {
        const card = akiraAllocate(plan.collectMinor, amounts);
        const shown = on.map(i => supportFeeQuote(picked[i]));
        const shownMinor = shown.reduce((sum, quote) => sum + quote, 0);
        const feeMinor = Math.min(noahSupportSurcharge(on.reduce((sum, i) => sum + card[i], 0), feeBps), shownMinor);
        const parts = akiraAllocateWithin(feeMinor, on.map(i => amounts[i]), shown);
        adds = on.flatMap((i, k) => parts[k] > 0 ? [{ base: picked[i], amountMinor: parts[k] }] : []);
      }
      // 1 つの明細に入る行の数（R32）を超える時は、後ろの行を次の明細へ回して、計算し直す。
      const over = picked.length + adds.length - AKIRA_LIMITS.statementLines;
      if (over <= 0) break;
      picked = picked.slice(0, picked.length - Math.ceil(over / 2));
    }
    if (!picked.length) adds = [];
    // 取り消す上乗せの行: この明細に入る応援の物と、応援の行がもう請求待ちでない物（取り残し）。応援の行が次へ回った物は、そのまま残す。
    const pickedIds = new Set(picked.map(line => line.id));
    const waitingIds = new Set(normal.map(line => line.id));
    const outside = [...new Set(old.map(line => supportFeeBase(line) as string).filter(id => !waitingIds.has(id)))];
    for (const ids of chunks(outside, AKIRA_LIMITS.idsPerStatement)) {
      for (const row of await all<{ id: string }>(
        `SELECT id FROM noah_akira_lines WHERE realm=? AND state='open' AND id IN (${ids.map(() => '?').join(', ')})`, realm, ...ids,
      )) waitingIds.add(row.id);
    }
    const voidIds = old.filter((line) => {
      const baseId = supportFeeBase(line) as string;
      return pickedIds.has(baseId) || !waitingIds.has(baseId);
    }).map(line => line.id);
    const at = now();
    const fresh = adds.map(({ base, amountMinor }) => {
      const id = uuid();
      const reference = `${NOAH_SUPPORT_FEE_REF}${base.id}:${id}`;
      const row: AkiraLineRow = {
        ...base, id, amount_minor: amountMinor, reference, label: NOAH_SUPPORT_FEE_LABEL,
        detail: JSON.stringify({ support: true, supportFee: base.id }), created_at: at,
      };
      return { row, value: [id, base.id, amountMinor, reference] };
    });
    const before: ReturnType<typeof stmt>[] = [];
    if (voidIds.length) {
      before.push(stmt(
        "UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason='support_fee_replaced' WHERE realm=? AND state='open' AND id IN (SELECT value FROM json_each(?))",
        at, realm, JSON.stringify(voidIds),
      ));
    }
    if (fresh.length) {
      const values = JSON.stringify(fresh.map(item => item.value));
      // 作った人・Agent・仮の名義・率・実費の持ち方・月は、応援の行から写す。応援の行が、もう請求待ちでなければ、行は入らない（明細の行の数が合わず、batch ごと断られる）。
      before.push(stmt(
        `INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref,
          title_trade_id, take_bps, psp_bearer, detail, state, created_at)
          SELECT json_extract(j.value, '$[0]'), b.realm, b.owner_id, b.kind, json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), ?2, b.month,
            b.creator_owner_id, b.agent_ref, b.title_trade_id, b.take_bps, b.psp_bearer, json_object('support', json('true'), 'supportFee', b.id), 'open', ?3
          FROM json_each(?1) j JOIN noah_akira_lines b ON b.id = json_extract(j.value, '$[1]') AND b.realm = ?4 AND b.state = 'open'`,
        values, NOAH_SUPPORT_FEE_LABEL, at, realm,
      ));
      const hasPartyMarks = (await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'"))?.name === 'noah_akira_party_marks';
      // 行の時点の支払い印の写し（0078）は、応援の行の物を、そのまま写す。
      if (hasPartyMarks) {
        before.push(stmt(
          `INSERT OR IGNORE INTO noah_akira_party_marks (realm, owner_id, line_id, kind, mark, active, observed_at)
            SELECT m.realm, m.owner_id, json_extract(j.value, '$[0]'), m.kind, m.mark, m.active, m.observed_at
            FROM json_each(?1) j JOIN noah_akira_party_marks m ON m.realm = ?2 AND m.line_id = json_extract(j.value, '$[1]') AND m.kind = 'payment'`,
          values, realm,
        ));
      }
    }
    if (!picked.length) {
      // 明細にする行が無い（取り残しの上乗せの行だけだった）。取り消しだけを書く。
      if (before.length) await db.batch(before);
      return { done: { empty: true } as FormResult, lines, before: [], expected: null };
    }
    // 明細の側が、同じ残高・同じ設定で計算した事を確かめるための、払い方の控え。
    const expected = akiraPlanStatement({
      totalMinor: picked.reduce((sum, line) => sum + line.amount_minor, 0) + fresh.reduce((sum, item) => sum + item.row.amount_minor, 0),
      balanceMinor, offsetAllowed: me.offset && offset, minChargeMinor: rules.minChargeMinor,
    });
    return { done: null, lines: [...picked, ...fresh.map(item => item.row)], before, expected };
  }

  async function formStatement(input: FormInput, retried = false): Promise<FormResult> {
    const ownerId = ownerText(input.ownerId, '払う人');
    const month = input.cause === 'month' ? akiraMonth(input.month) : null;
    if (input.cause !== 'instant') {
      const active = await activeStatement(ownerId);
      if (active) return { statement: active, existing: true };
    }

    const filters = ['realm=?', 'owner_id=?', "state='open'"];
    const args: unknown[] = [realm, ownerId];
    if (input.cause !== 'instant') filters.push(NOT_INSTANT);
    if (month) { filters.push('month<=?'); args.push(month); }
    let lines = await all<AkiraLineRow>(
      `SELECT * FROM noah_akira_lines WHERE ${filters.join(' AND ')} ORDER BY created_at, id LIMIT ?`,
      ...args, AKIRA_LIMITS.statementLines,
    );
    if (input.lineIds) {
      const wanted = new Set(input.lineIds);
      lines = lines.filter(line => wanted.has(line.id));
    }
    if (!lines.length) return { empty: true };
    // 応援の上乗せ（W-noah-fees-5）。その場の明細には入れない。印のある行が無い時は null で、下は今までと同じ。
    const surcharge = input.cause === 'instant' ? null : await supportSurcharge(ownerId, lines, input.offset !== false);
    if (surcharge?.done) return surcharge.done;
    if (surcharge) lines = surcharge.lines;
    const totalMinor = lines.reduce((sum, line) => sum + line.amount_minor, 0);
    const me = await person(ownerId);
    const payerAccount = akiraAccounts.person(ownerId);
    const plan = akiraPlanStatement({
      totalMinor, balanceMinor: await balance(payerAccount), offsetAllowed: me.offset && input.offset !== false, minChargeMinor: rules.minChargeMinor,
    });
    if (plan.action === 'carry') return { carried: true };
    // 上乗せを計算した後に、残高か相殺の設定が動いた（払い方が変わった）。上乗せを、最初から計算し直す。2 回続いたら、今回は作らない。
    if (surcharge?.expected && (plan.offsetMinor !== surcharge.expected.offsetMinor || plan.collectMinor !== surcharge.expected.collectMinor)) {
      if (!retried) return formStatement(input, true);
      return { carried: true };
    }

    const id = uuid();
    const at = now();
    // 月の明細も、しきい値の明細も、寄港日に初めて集める（portDayOnly）。集める前に期限が過ぎて、1 回の失敗ですぐ止めないため、仮の期限を入れておく。
    const dueAt = input.cause !== 'instant' && rules.portDayOnly ? waitingDue(month, at, rules) : at + rules.graceDays * AKIRA_LIMITS.dayMs;
    const digest = await sha256(JSON.stringify({ realm, ownerId, cause: input.cause, month, lines: lines.map(line => [line.id, line.amount_minor]), offset: plan.offsetMinor, collect: plan.collectMinor }));
    const statements = [
      stmt(
        `INSERT INTO noah_akira_statements (id, realm, owner_id, cause, month, line_count, total_minor, offset_minor, collect_minor,
          state, due_at, attempts, digest, created_at) VALUES (?1, ?2, ?3, ?4, ?5,
            CASE WHEN (SELECT COUNT(*) FROM noah_akira_lines WHERE realm=?2 AND state='open' AND id IN (SELECT value FROM json_each(?13))) = ?6 THEN ?6 ELSE 0 END,
            ?7, ?8, ?9, 'open', ?10, 0, ?11, ?12)`,
        // 読んだ行が、もうほかの明細に入っていたら、行の数を 0 にして CHECK で batch ごと断る（同じ行を 2 枚の明細に入れない）。
        id, realm, ownerId, input.cause, month, lines.length, totalMinor, plan.offsetMinor, plan.collectMinor,
        dueAt, digest, at, JSON.stringify(lines.map(line => line.id)),
      ),
      ...chunks(lines.map(line => line.id), AKIRA_LIMITS.idsPerStatement).map(ids => stmt(
        `UPDATE noah_akira_lines SET state='billed', statement_id=? WHERE realm=? AND state='open' AND id IN (${ids.map(() => '?').join(', ')})`,
        id, realm, ...ids,
      )),
    ];
    if (plan.offsetMinor > 0) {
      const hold = akiraHoldMoves({ realm, payer: ownerId, statementId: id, offsetMinor: plan.offsetMinor });
      const entryId = uuid();
      const move = hold.moves[0];
      statements.push(
        stmt(
          `INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, note, actor, created_at)
            VALUES (?, ?, 'statement_hold', ?, 1, ?, 'posting', ?, '', 'akira', ?)`,
          entryId, realm, `statement:${id}`, hold.totalMinor, JSON.stringify(hold.moves), at,
        ),
        // 今の残高が相殺の額以上の時だけ、預かりの動きが入る。入らなければ、次の posted が DB に断られ、batch 全部が戻る。
        stmt(
          `INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at)
            SELECT ?4, 1, ?1, 'offset_hold', ?2, ?5, ?6, NULL, ?7 WHERE (${BALANCE_SQL.replace('?3 IS NULL OR e.posted_at < ?3', '1')}) >= ?6`,
          realm, payerAccount, null, entryId, move.to, move.amountMinor, at,
        ),
        stmt("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=?", at, entryId),
      );
    }
    // 上乗せの行の置き換えは、明細と同じ batch の先頭でする（明細が断られたら、上乗せの行も元のまま）。
    if (surcharge) statements.unshift(...surcharge.before);
    try {
      await db.batch(statements);
    } catch (error) {
      const raced = input.cause === 'instant' ? null : await activeStatement(ownerId);
      if (raced) return { statement: raced, existing: true };
      if (!retried && error instanceof Error && /CHECK constraint failed/iu.test(error.message)) return formStatement(input, true);
      if (!retried && error instanceof Error && /AKIRA_ENTRY_IMMUTABLE/u.test(error.message)) return formStatement(input, true);
      if (error instanceof Error && /AKIRA_ENTRY_IMMUTABLE/u.test(error.message)) {
        throw new NoahAgentError('前の支払いの確認が終わってから、もう一度お試しください。', 409);
      }
      throw error;
    }
    const statement = await statementById(id);
    if (!statement) throw new Error('Akira statement was not written');
    return { statement };
  }

  function splitLines(lines: readonly AkiraLineRow[]): AkiraSplitLine[] {
    return lines.map((line) => {
      // 応援の上乗せの印（W-noah-fees-5）。印の無い行は、今までと同じ形で渡す。
      const surcharge = akiraSupportFeeRole(line);
      return {
        id: line.id, kind: line.kind, amountMinor: line.amount_minor, creatorOwnerId: line.creator_owner_id,
        takeBps: line.take_bps, pspBearer: line.psp_bearer, ...(surcharge ? { surcharge } : {}),
      };
    });
  }

  /**
   * 名義の手数料の行（broker_fee）に、売りに出した時に決めて書いた「遺伝子の作者の分」（detail.lineage.owners。lib/noah-akira-title.ts）を、
   * 会社の口から作者の口へ渡す動きにする。額は行に書いた物だけを使う（入金の時に祖先を引き直さない。やり直しても同じ取引になる）。
   * 合計は、その行の会社の取り分（手数料の全額）を超えない。形が壊れていたら止める（黙って会社に残さない）。
   */
  function lineageMoves(lines: readonly AkiraLineRow[], seqBefore: number) {
    const moves: AkiraMove[] = [];
    let totalMinor = 0;
    for (const line of lines) {
      if (line.kind !== 'broker_fee') continue;
      const lineage = lineDetail(line).lineage as { owners?: unknown } | undefined;
      const owners = lineage && typeof lineage === 'object' ? lineage.owners : undefined;
      if (owners === undefined) continue;
      if (!Array.isArray(owners) || owners.length === 0) throw new RangeError('Akira lineage owners are malformed');
      let lineMinor = 0;
      for (const entry of owners) {
        const [ownerId, minor] = Array.isArray(entry) ? entry : [];
        if (typeof ownerId !== 'string' || !ownerId || !Number.isSafeInteger(minor) || minor < 1) throw new RangeError('Akira lineage owners are malformed');
        lineMinor += minor;
        moves.push({ seq: seqBefore + moves.length + 1, kind: 'credit', from: akiraAccounts.company, to: akiraAccounts.person(ownerId), amountMinor: minor, lineId: line.id });
      }
      if (lineMinor > line.amount_minor) throw new RangeError('Akira lineage owners exceed the fee');
      totalMinor += lineMinor;
    }
    return { moves, totalMinor };
  }

  /** 入金の取引と、行・明細の paid を書く（集金でも、残高だけでも）。 */
  async function markPaid(statement: AkiraStatementRow, rail: 'akira_test' | 'stripe_card' | 'stripe_bank', feeMinor: number, after: ReturnType<typeof stmt>[]) {
    const lines = await statementLines(statement.id);
    if (lines.length !== statement.line_count) throw new Error('Akira statement lines do not match');
    const allocation = splitLines(lines);
    const split = akiraSplit({ lines: allocation, offsetMinor: statement.offset_minor, collectMinor: statement.collect_minor, feeMinor });
    const moveLines = [];
    for (const line of lines) moveLines.push(await titleDestination(line));
    const paid = akiraPaidMoves({ realm, payer: statement.owner_id, rail, statementId: statement.id, lines: moveLines, split });
    // 名義の手数料の、遺伝子の作者の分（task 290）。手数料が会社に入った同じ取引の中で、会社から作者の口へ渡す（半分だけ書かれる事が無い）。
    const lineage = lineageMoves(lines, paid.moves.length);
    const route = akiraMerchantRoute(realm, allocation, split, lineage.totalMinor);
    await post({
      kind: 'statement_paid', reference: `statement:${statement.id}`, moves: [...paid.moves, ...lineage.moves],
      totalMinor: paid.totalMinor + lineage.totalMinor, actor: 'akira',
      note: route ? JSON.stringify(route) : '',
    });
    const at = now();
    await db.batch([
      ...after,
      ...chunks(lines.map(line => line.id), AKIRA_LIMITS.idsPerStatement).map(ids => stmt(
        `UPDATE noah_akira_lines SET state='paid' WHERE realm=? AND statement_id=? AND state='billed' AND id IN (${ids.map(() => '?').join(', ')})`,
        realm, statement.id, ...ids,
      )),
      stmt("UPDATE noah_akira_statements SET state='paid', paid_at=? WHERE id=? AND state<>'paid'", at, statement.id),
      // 期限を過ぎて止めた人は、入金を確かめたら、すぐ戻す（13 章）。不審請求で止めた人は、戻さない。
      stmt(
        "UPDATE noah_akira_people SET restricted_at=NULL, restricted_reason=NULL, updated_at=? WHERE realm=? AND owner_id=? AND restricted_reason='past_due'",
        at, realm, statement.owner_id,
      ),
    ]);
    for (const line of lines) {
      const tradeId = line.kind === 'broker_fee' ? lineDetail(line).tradeId : null;
      if (typeof tradeId === 'string') await tradeFeePaid(tradeId);
    }
    return { statement: await statementById(statement.id), split };
  }

  async function payByBalance(statementId: string) {
    const statement = await statementById(statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    if (statement.state === 'paid') return { statement, duplicate: true };
    if (statement.collect_minor !== 0 || statement.state !== 'open') throw new NoahAgentError('この明細は、残高だけでは払えません。', 409);
    const result = await markPaid(statement, realm === 'test' ? 'akira_test' : 'stripe_card', 0, []);
    return { statement: result.statement, duplicate: false };
  }

  const collectionById = (id: string) => one<AkiraCollectionRow>('SELECT * FROM noah_akira_collections WHERE id=? AND realm=?', id, realm);

  async function startCollection(statementId: string, input: { rail: 'akira_test' | 'stripe_card' | 'stripe_bank'; presence: 'on_session' | 'off_session' }) {
    const statement = await statementById(statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    if (!['open', 'past_due'].includes(statement.state) || statement.collect_minor === 0) {
      throw new NoahAgentError('この明細は、今は集金できません。', 409);
    }
    if (input.rail === 'akira_test' && realm !== 'test') throw new NoahAgentError('試験用の決済会社は、本物のお金では使えません。', 409);
    const id = uuid();
    const attempt = statement.attempts + 1;
    try {
      await db.batch([
        stmt(
          `INSERT INTO noah_akira_collections (id, realm, statement_id, attempt, rail, presence, amount_minor, state, requested_at)
            SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'requested', ?8
              WHERE EXISTS (SELECT 1 FROM noah_akira_statements WHERE id=?3 AND attempts=?4 - 1 AND state IN ('open', 'past_due'))`,
          id, realm, statement.id, attempt, input.rail, input.presence, statement.collect_minor, now(),
        ),
        stmt(
          "UPDATE noah_akira_statements SET state='collecting', attempts=? WHERE id=? AND attempts=? AND state IN ('open', 'past_due')",
          attempt, statement.id, statement.attempts,
        ),
      ]);
    } catch {
      throw new NoahAgentError('前の支払いの確認が終わってから、もう一度お試しください。', 409);
    }
    const collection = await collectionById(id);
    // 読んだ後に、明細が取り消された（月の明細にまとめ直した）・ほかの集金が始まった。集金の行は書けていない。
    if (!collection) throw new NoahAgentError('明細が変わりました。画面を更新して、もう一度お試しください。', 409);
    return collection;
  }

  type SettleInput = {
    outcome: 'succeeded' | 'failed' | 'canceled' | 'unknown';
    feeMinor?: number; providerRef?: string | null; failure?: string | null; amountMinor?: number;
  };

  async function settleCollection(collectionId: string, input: SettleInput) {
    const collection = await collectionById(collectionId);
    if (!collection) throw new NoahAgentError('見つかりません。', 404);
    const statement = await statementById(collection.statement_id);
    if (!statement) throw new Error('Akira collection has no statement');
    if (input.amountMinor !== undefined && input.amountMinor !== statement.collect_minor) {
      throw new NoahAgentError('集金の額が、明細と合いません。', 409);
    }
    if (collection.amount_minor !== statement.collect_minor) throw new NoahAgentError('集金の額が、明細と合いません。', 409);
    const providerRef = input.providerRef ?? null;
    const failure = input.failure ? String(input.failure).slice(0, 80) : null;
    if (input.outcome === 'succeeded') {
      if (input.feeMinor === undefined || !Number.isSafeInteger(input.feeMinor) || input.feeMinor < 0 || input.feeMinor > collection.amount_minor) {
        throw new NoahAgentError('決済の実費が読めないので、まだ入金にしません。', 409);
      }
      if (collection.state === 'succeeded') {
        if (collection.fee_minor !== input.feeMinor) throw new NoahAgentError(DIFFERENT, 409);
        if (statement.state === 'paid') return { collection, statement, duplicate: true };
      } else if (!['requested', 'authorized', 'unknown'].includes(collection.state)) {
        throw new NoahAgentError('この集金は、もう閉じています。', 409);
      }
      const at = now();
      const result = await markPaid(statement, collection.rail, input.feeMinor, [stmt(
        `UPDATE noah_akira_collections SET state='succeeded', fee_minor=?, provider_ref=COALESCE(provider_ref, ?), settled_at=COALESCE(settled_at, ?)
          WHERE id=? AND state IN ('requested', 'authorized', 'unknown', 'succeeded')`,
        input.feeMinor, providerRef, at, collection.id,
      )]);
      return { collection: await collectionById(collection.id), statement: result.statement, duplicate: false };
    }
    if (collection.state === 'succeeded') throw new NoahAgentError('この集金は、もう入金になっています。', 409);
    if (input.outcome === 'unknown') {
      await run("UPDATE noah_akira_collections SET state='unknown', provider_ref=COALESCE(provider_ref, ?) WHERE id=? AND state IN ('requested', 'authorized')", providerRef, collection.id);
      return { collection: await collectionById(collection.id), statement, duplicate: false };
    }
    if (['failed', 'canceled'].includes(collection.state)) return { collection, statement, duplicate: true };
    const at = now();
    await db.batch([
      stmt(
        'UPDATE noah_akira_collections SET state=?, failure=?, provider_ref=COALESCE(provider_ref, ?), settled_at=? WHERE id=? AND state IN (\'requested\', \'authorized\', \'unknown\')',
        input.outcome, failure, providerRef, at, collection.id,
      ),
      stmt("UPDATE noah_akira_statements SET state='past_due' WHERE id=? AND state='collecting'", statement.id),
    ]);
    return { collection: await collectionById(collection.id), statement: await statementById(statement.id), duplicate: false };
  }

  /** 試験用の決済会社の集金（realm が test の時だけ）。 */
  async function simulateCollection(statementId: string, input: { outcome?: 'succeeded' | 'failed' | 'canceled' } = {}) {
    if (realm !== 'test') throw new NoahAgentError('試験用の決済会社は、本物のお金では使えません。', 409);
    const collection = await startCollection(statementId, { rail: 'akira_test', presence: 'off_session' });
    const outcome = input.outcome ?? 'succeeded';
    return settleCollection(collection.id, {
      outcome, providerRef: `akira_test:${collection.id}`,
      ...(outcome === 'succeeded' ? { feeMinor: akiraTestFee(collection.amount_minor, rules.testFeeBps) } : { failure: 'akira_test_declined' }),
    });
  }

  /**
   * 明細を取り消して、行と、残高からの預かりを戻す。全部を 1 つの batch でする。
   * 先に、読んだ時のままの明細（同じ state・同じ attempts・動いている集金が無い）だけを void にし、void になった時だけ、行と残高を戻す。
   * 読んでから書く間に「今すぐ払う」が入ったら、何も変えずに 409（行だけが請求待ちへ戻る事が無い）。
   */
  async function voidStatement(statementId: string, input: { reason: string; actor: string }) {
    const statement = await statementById(statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    if (statement.state === 'void') return { statement, duplicate: true };
    if (!['open', 'past_due'].includes(statement.state)) throw new NoahAgentError('この明細は、取り消せません。', 409);
    const reason = String(input.reason ?? '').trim().slice(0, 200) || '取り消し';
    const at = now();
    const voided = "EXISTS (SELECT 1 FROM noah_akira_statements WHERE id=? AND state='void')";
    const statements = [
      stmt(
        `UPDATE noah_akira_statements SET state='void', closed_at=?, close_reason=? WHERE id=? AND state=? AND attempts=?
          AND NOT EXISTS (SELECT 1 FROM noah_akira_collections c WHERE c.statement_id=noah_akira_statements.id AND c.state IN ('requested', 'authorized', 'unknown'))`,
        at, reason, statement.id, statement.state, statement.attempts,
      ),
      stmt(
        `UPDATE noah_akira_lines SET state='open', statement_id=NULL WHERE realm=? AND statement_id=? AND state='billed' AND ${voided}`,
        realm, statement.id, statement.id,
      ),
    ];
    if (statement.offset_minor > 0) {
      const back = akiraVoidMoves({ realm, payer: statement.owner_id, statementId: statement.id, offsetMinor: statement.offset_minor });
      const entryId = uuid();
      const written = "EXISTS (SELECT 1 FROM noah_akira_entries WHERE id=? AND state='posting')";
      statements.push(
        stmt(
          `INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, note, actor, created_at)
            SELECT ?, ?, 'statement_void', ?, ?, ?, 'posting', ?, ?, ?, ? WHERE ${voided}`,
          entryId, realm, `statement:${statement.id}`, back.moves.length, back.totalMinor, JSON.stringify(back.moves), reason, input.actor, at, statement.id,
        ),
        ...back.moves.map(move => stmt(
          `INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${written}`,
          entryId, move.seq, realm, move.kind, move.from, move.to, move.amountMinor, move.lineId, at, entryId,
        )),
        stmt("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=? AND state='posting'", at, entryId),
      );
    }
    await db.batch(statements);
    const after = await statementById(statement.id);
    if (after?.state !== 'void') throw new NoahAgentError('集金の確認が終わってから、取り消してください。', 409);
    return { statement: after, duplicate: false };
  }

  async function closeMonth(monthInput: string, input: { actor: string }) {
    const month = akiraMonth(monthInput);
    if (month >= akiraMonthOf(now())) throw new NoahAgentError('月が終わってから締めてください。', 409);
    if (rules.portDayOnly) {
      // しきい値で先に作った明細があり、その後の行も残っている人は、月の明細 1 つにまとめ直す（寄港日の請求を 1 人 1 件にする）。
      // まだ 1 回も請求していない明細だけ。途中で止まっても、行は請求待ちに戻っているので、もう一度締めれば続きから進む。
      const early = await all<{ id: string; owner_id: string }>(
        `SELECT s.id, s.owner_id FROM noah_akira_statements s WHERE s.realm=? AND s.cause='threshold' AND s.state='open' AND s.attempts=0
          AND EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.realm=s.realm AND l.owner_id=s.owner_id AND l.state='open' AND l.month<=? AND ${NOT_INSTANT.replace('detail', 'l.detail')})
          ORDER BY s.owner_id LIMIT ?`,
        realm, month, AKIRA_LIMITS.closePeople,
      );
      for (const statement of early) {
        try {
          await voidStatement(statement.id, { reason: '月の明細にまとめる', actor: input.actor });
        } catch (error) {
          // その間に本人が払い始めた。その人は、まとめ直さない（残りの行は、払い終わった後の締めで明細になる）。
          if (!(error instanceof NoahAgentError && error.status === 409)) throw error;
        }
      }
    }
    const owners = await all<{ owner_id: string }>(
      `SELECT DISTINCT l.owner_id FROM noah_akira_lines l WHERE l.realm=? AND l.state='open' AND l.month<=? AND ${NOT_INSTANT.replace('detail', 'l.detail')}
        AND NOT EXISTS (SELECT 1 FROM noah_akira_statements s WHERE s.realm=l.realm AND s.owner_id=l.owner_id AND s.state IN ('open', 'collecting', 'past_due') AND s.cause <> 'instant')
        AND NOT EXISTS (SELECT 1 FROM noah_akira_statements s WHERE s.realm=l.realm AND s.owner_id=l.owner_id AND s.cause='month' AND s.month=? AND s.state<>'void')
        ORDER BY l.owner_id LIMIT ?`,
      realm, month, month, AKIRA_LIMITS.closePeople + 1,
    );
    const formed: string[] = [];
    const carried: string[] = [];
    for (const { owner_id: ownerId } of owners.slice(0, AKIRA_LIMITS.closePeople)) {
      const result = await formStatement({ ownerId, cause: 'month', month });
      if (result.statement && !result.existing) formed.push(result.statement.id);
      else if (result.carried) carried.push(ownerId);
    }
    return { month, formed: formed.length, carried: carried.length, more: owners.length > AKIRA_LIMITS.closePeople };
  }

  /** 運営の直し（R2。理由を必ず書く）。 */
  async function adjust(input: { from: string; to: string; amountMinor: number; reference: string; note: string; actor: string }) {
    const from = akiraAccountName(input.from, realm);
    const to = akiraAccountName(input.to, realm);
    if (from === to) throw new NoahAgentError('口の名前を確かめてください。', 400);
    const amountMinor = akiraAmount(input.amountMinor);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (Array.from(note).length < AKIRA_LIMITS.adjustNoteMin || Array.from(note).length > 200) {
      throw new NoahAgentError(`理由を ${AKIRA_LIMITS.adjustNoteMin} 字以上で書いてください。`, 400);
    }
    const moves: AkiraMove[] = [{ seq: 1, kind: 'adjust', from, to, amountMinor, lineId: null }];
    return post({ kind: 'adjust', reference: akiraReference(input.reference), moves, totalMinor: amountMinor, note, actor: input.actor });
  }

  // ---------------------------------------------------------------------------
  // 支払い方法・止める・集金の番号・返金・不審請求（task 213）
  // ---------------------------------------------------------------------------

  async function setPayer(ownerId: string, payerRef: string) {
    await ensurePerson(ownerId);
    await run('UPDATE noah_akira_people SET payer_ref=?, updated_at=? WHERE realm=? AND owner_id=? AND (payer_ref IS NULL OR payer_ref=?)', payerRef, now(), realm, ownerId, payerRef);
    return person(ownerId);
  }

  /** 決済会社の記録で確かめた支払い方法だけを保存する（戻りの URL の値では保存しない）。 */
  async function setMethod(ownerId: string, input: { payerRef: string; methodRef: string; paymentMark?: string | null; label: string; terms: string }) {
    const at = now();
    const hasPartyMarks = (await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'"))?.name === 'noah_akira_party_marks';
    const update = stmt(
      `UPDATE noah_akira_people SET method_ref=?, method_label=?, payer_terms=?, payer_agreed_at=?, updated_at=?
        WHERE realm=? AND owner_id=? AND payer_ref=?`,
      input.methodRef, input.label.slice(0, 60), input.terms, at, at, realm, ownerId, input.payerRef,
    );
    if (!hasPartyMarks) return Number((await update.run()).meta?.changes ?? 0) === 1;
    const marks = [stmt(
      "UPDATE noah_akira_party_marks SET active=0 WHERE realm=? AND owner_id=? AND line_id=? AND kind='payment' AND EXISTS (SELECT 1 FROM noah_akira_people WHERE realm=? AND owner_id=? AND payer_ref=?)",
      realm, ownerId, NOAH_PARTY_CURRENT_LINE, realm, ownerId, input.payerRef,
    )];
    if (typeof input.paymentMark === 'string' && OPAQUE_MARK.test(input.paymentMark)) {
      marks.push(stmt(
        `INSERT INTO noah_akira_party_marks (realm, owner_id, line_id, kind, mark, active, observed_at)
          SELECT ?, ?, ?, 'payment', ?, 1, ?
          WHERE EXISTS (SELECT 1 FROM noah_akira_people WHERE realm=? AND owner_id=? AND payer_ref=?)
          ON CONFLICT (realm, owner_id, line_id, kind, mark) DO UPDATE SET active=1, observed_at=excluded.observed_at`,
        realm, ownerId, NOAH_PARTY_CURRENT_LINE, input.paymentMark, at, realm, ownerId, input.payerRef,
      ));
    }
    const results = await db.batch([update, ...marks]);
    return Number(results[0]?.meta?.changes ?? 0) === 1;
  }

  async function clearMethod(ownerId: string) {
    if (await unpaid(ownerId) > 0) throw new NoahAgentError('まだ払っていない利用があります。支払いの後に、もう一度お試しください。', 409);
    const at = now();
    const hasPartyMarks = (await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'"))?.name === 'noah_akira_party_marks';
    const update = stmt(
      'UPDATE noah_akira_people SET method_ref=NULL, method_label=NULL, payer_terms=NULL, payer_agreed_at=NULL, updated_at=? WHERE realm=? AND owner_id=?',
      at, realm, ownerId,
    );
    if (hasPartyMarks) {
      await db.batch([
        update,
        stmt("UPDATE noah_akira_party_marks SET active=0 WHERE realm=? AND owner_id=? AND line_id=? AND kind='payment'", realm, ownerId, NOAH_PARTY_CURRENT_LINE),
      ]);
    } else await update.run();
    return person(ownerId);
  }

  /** 払い出しの実費の分担への同意（R33）。文の版が今の物と同じ時だけ。 */
  /** 支払い方法の同意の文が新しくなった時の、同意し直し（W-noah-port-day-7）。支払い方法が登録してある人だけ。 */
  async function agreePayer(ownerId: string, terms: unknown) {
    if (terms !== rules.payerTerms) throw new NoahAgentError('同意の文が新しくなりました。画面を更新して、もう一度確かめてください。', 409);
    const changed = await run('UPDATE noah_akira_people SET payer_terms=?, payer_agreed_at=?, updated_at=? WHERE realm=? AND owner_id=? AND method_ref IS NOT NULL', rules.payerTerms, now(), now(), realm, ownerId);
    if (changed !== 1) throw new NoahAgentError('先に、支払い方法を登録してください。', 409);
    return person(ownerId);
  }

  async function agreePayout(ownerId: string, terms: unknown) {
    if (terms !== rules.payoutTerms) throw new NoahAgentError('同意の文が新しくなりました。画面を更新して、もう一度確かめてください。', 409);
    await ensurePerson(ownerId);
    await run('UPDATE noah_akira_people SET payout_terms=?, payout_agreed_at=?, updated_at=? WHERE realm=? AND owner_id=?', rules.payoutTerms, now(), now(), realm, ownerId);
    return person(ownerId);
  }

  async function disagreePayout(ownerId: string) {
    await run('UPDATE noah_akira_people SET payout_terms=NULL, payout_agreed_at=NULL, updated_at=? WHERE realm=? AND owner_id=?', now(), realm, ownerId);
    return person(ownerId);
  }

  async function restrict(ownerId: string, reason: 'past_due' | 'dispute_lost') {
    await ensurePerson(ownerId);
    await run(
      'UPDATE noah_akira_people SET restricted_at=?, restricted_reason=?, updated_at=? WHERE realm=? AND owner_id=? AND restricted_at IS NULL',
      now(), reason, now(), realm, ownerId,
    );
  }

  async function setCollectionRefs(collectionId: string, refs: { providerRef?: string; sessionRef?: string }) {
    if (refs.providerRef) await run('UPDATE noah_akira_collections SET provider_ref=? WHERE id=? AND provider_ref IS NULL', refs.providerRef, collectionId);
    if (refs.sessionRef) await run('UPDATE noah_akira_collections SET session_ref=? WHERE id=? AND session_ref IS NULL', refs.sessionRef, collectionId);
    return collectionById(collectionId);
  }

  async function markPastDue(statementId: string) {
    await run("UPDATE noah_akira_statements SET state='past_due' WHERE id=? AND state='open'", statementId);
    return statementById(statementId);
  }

  /** 寄港日に初めて集める明細の期限を、その寄港日から数え直す。まだ集めていない明細だけ。 */
  async function anchorDue(statementId: string, opensAt: number) {
    await run("UPDATE noah_akira_statements SET due_at=? WHERE id=? AND cause<>'instant' AND state='open' AND attempts=0", opensAt + rules.graceDays * AKIRA_LIMITS.dayMs, statementId);
  }

  /** その人のカードへ、since より後に、本人のいない所で請求したか（寄港日の請求を 1 人 1 件にする）。 */
  async function chargedSince(ownerId: string, since: number) {
    return !!(await one<{ hit: number }>(
      `SELECT 1 AS hit FROM noah_akira_collections c JOIN noah_akira_statements s ON s.id=c.statement_id
        WHERE c.realm=? AND s.owner_id=? AND s.cause<>'instant' AND c.presence='off_session' AND c.requested_at>=? LIMIT 1`, realm, ownerId, since,
    ));
  }

  const runningCollection = (statementId: string) => one<AkiraCollectionRow>(
    "SELECT * FROM noah_akira_collections WHERE statement_id=? AND state IN ('requested', 'authorized', 'unknown') LIMIT 1", statementId,
  );

  /**
   * 契約の日（行の detail.contractDueAt）が来た、eSIM の月額。寄港日を待たない（W-noah-port-day-7）。
   * lines は、まだ明細に入っていない行。open は、明細にした後、請求の前に止まった物。
   */
  async function contractWork(limit: number) {
    const lines = await all<{ id: string; owner_id: string }>(
      `SELECT l.id, l.owner_id FROM noah_akira_lines l WHERE l.realm=? AND l.kind='plan' AND l.state='open' AND json_extract(l.detail, '$.contractDueAt')<=?
        AND NOT ${oldTerms('l')} ORDER BY l.created_at, l.id LIMIT ?`,
      realm, now(), rules.payerTerms, limit,
    );
    const open = await all<AkiraStatementRow>(
      `SELECT s.* FROM noah_akira_statements s WHERE s.realm=? AND s.state='open' AND s.cause='instant'
        AND EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.statement_id=s.id AND l.kind='plan' AND json_extract(l.detail, '$.contractDueAt') IS NOT NULL)
        AND (s.collect_minor=0 OR NOT ${oldTerms('s')}) ORDER BY s.created_at LIMIT ?`,
      realm, rules.payerTerms, limit,
    );
    const waiting = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM noah_akira_lines l WHERE l.realm=? AND l.kind='plan' AND l.state IN ('open', 'billed') AND json_extract(l.detail, '$.contractDueAt')<=? AND ${oldTerms('l')}`,
      realm, now(), rules.payerTerms,
    );
    return { lines, open, waitingConsent: Number(waiting?.n ?? 0) };
  }

  /**
   * 期限とやり直しの対象（運営の collect.due。1 回に limit 件まで）。charge は、請求してよい時（寄港日の中か、portDayOnly を切った時）だけ真。
   * since は、今の寄港日が開いた時刻。今する事が無い明細は、SQL の側で除く。先頭に何人たまっていても、後ろの人の番が来る:
   * 同意を待っている人・この寄港日にもう請求した人・やり直す日も止める期限もまだの明細・もう止めてあって、やり直しも残っていない明細。
   */
  async function dueWork(limit: number, input: { charge?: boolean; since?: number | null } = {}) {
    const charge = input.charge !== false;
    const unknown = await all<AkiraCollectionRow>(
      "SELECT * FROM noah_akira_collections WHERE realm=? AND state IN ('unknown', 'requested') AND rail<>'akira_test' ORDER BY requested_at LIMIT ?", realm, limit,
    );
    // charge が偽（寄港日の外）の時は、後払いの新しい請求・やり直し・利用を止める事をしない。
    // 寄港日の決まりの外の明細（その場の物・eSIM の月額。cause が instant）のやり直しは、いつでも。
    const open = charge ? await all<AkiraStatementRow>(
      `SELECT s.* FROM noah_akira_statements s WHERE s.realm=?1 AND s.state='open' AND s.collect_minor>=?2 AND s.cause<>'instant' AND NOT ${oldTerms('s', '?3')}
        AND (?4 IS NULL OR NOT EXISTS (SELECT 1 FROM noah_akira_collections c JOIN noah_akira_statements x ON x.id=c.statement_id
          WHERE c.realm=?1 AND x.owner_id=s.owner_id AND x.cause<>'instant' AND c.presence='off_session' AND c.requested_at>=?4))
        ORDER BY s.created_at LIMIT ?5`,
      realm, rules.minChargeMinor, rules.payerTerms, input.since ?? null, limit,
    ) : [];
    const deferred = charge ? '' : " AND s.cause='instant'";
    const retryDays = `CASE off_session ${rules.retryDays.map((days, index) => `WHEN ${index + 1} THEN ${Number(days)}`).join(' ')} ELSE NULL END`;
    const pastDue = await all<AkiraStatementRow & { first_failed: number | null; off_session: number }>(
      `SELECT * FROM (SELECT s.*, (SELECT MIN(c.settled_at) FROM noah_akira_collections c WHERE c.statement_id=s.id AND c.state IN ('failed', 'canceled')) AS first_failed,
          (SELECT COUNT(*) FROM noah_akira_collections c WHERE c.statement_id=s.id AND c.presence='off_session') AS off_session,
          (SELECT p.restricted_at FROM noah_akira_people p WHERE p.realm=s.realm AND p.owner_id=s.owner_id) AS restricted_at
        FROM noah_akira_statements s WHERE s.realm=?1 AND s.state='past_due'${deferred} AND NOT ${oldTerms('s', '?2')})
        WHERE (due_at<?3 AND restricted_at IS NULL) OR first_failed + (${rules.retryDays.length ? retryDays : 'NULL'}) * ${AKIRA_LIMITS.dayMs} <= ?3
        ORDER BY created_at LIMIT ?4`,
      realm, rules.payerTerms, now(), limit,
    );
    const waiting = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM noah_akira_statements s WHERE s.realm=? AND s.state IN ('open', 'past_due') AND s.cause<>'instant' AND s.collect_minor>0 AND ${oldTerms('s')}`,
      realm, rules.payerTerms,
    );
    return { unknown, open, pastDue, waitingConsent: charge ? Number(waiting?.n ?? 0) : 0 };
  }

  /** 行を全額返金した取引を書き、行を refunded にする（R20。分け方は入金の時の物。paidRow で、書いた動きと照らす）。 */
  async function refundLine(lineId: string, actor: string) {
    const line = await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=? AND realm=?', lineId, realm);
    if (!line) throw new NoahAgentError('見つかりません。', 404);
    if (line.state === 'refunded') return { line, duplicate: true };
    if (line.state !== 'paid') throw new NoahAgentError('この支払いは返金できません。', 409);
    const paid = await paidRow(line);
    if (!paid) throw new NoahAgentError('この支払いは返金できません。', 409);
    const back = akiraRefundMoves({
      realm, payer: line.owner_id, rail: paid.rail, line: { id: line.id, creatorOwnerId: line.creator_owner_id }, row: paid.row,
      creatorAccount: await refundSource(line, paid.statement.id),
      // 応援の行と、その上乗せの行: 作った人は、受け取った額だけを返す。決済の実費の分は、会社が返す（W-noah-fees-5）。
      companyBearsFee: line.kind === 'purchase' && line.creator_owner_id !== null && lineDetail(line).support === true,
    });
    await post({ kind: 'refund', reference: `line:${line.id}`, moves: back.moves, totalMinor: back.totalMinor, actor });
    await run("UPDATE noah_akira_lines SET state='refunded', closed_at=?, close_reason='refund' WHERE id=? AND state='paid'", now(), line.id);
    return { line: (await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=?', line.id)) ?? line, duplicate: false };
  }

  /** 返金で作者の分を戻す元の口（task 217 の手順 10）。入金の時の行き先。預かり口で、売り買いが終わっていれば、受け取った人の口。 */
  async function refundSource(line: AkiraLineRow, statementId: string): Promise<string | undefined> {
    const sale = await one<{ to_account: string }>(
      `SELECT m.to_account FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
        WHERE e.realm=? AND e.kind='statement_paid' AND e.reference=? AND m.line_id=? AND m.kind='sale' LIMIT 1`,
      realm, `statement:${statementId}`, line.id,
    );
    if (!sale) return undefined;
    const held = /^hold:title:(.+)$/u.exec(sale.to_account);
    if (!held) return sale.to_account;
    const trade = await tradeById(held[1]);
    if (trade?.state === 'done' && trade.buyer_owner_id) return akiraAccounts.person(trade.buyer_owner_id);
    if (trade?.state === 'cancelled') return akiraAccounts.person(trade.seller_owner_id);
    return sale.to_account;
  }

  /** 返金の前に読む、その行の分け方と、集金の番号。 */
  async function refundPlan(lineId: string) {
    const line = await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=? AND realm=?', lineId, realm);
    if (!line) return null;
    const paid = line.state === 'paid' || line.state === 'refunded' ? await paidRow(line) : null;
    const collection = paid ? await one<AkiraCollectionRow>("SELECT * FROM noah_akira_collections WHERE statement_id=? AND state='succeeded'", paid.statement.id) : null;
    return { line, paid, collection };
  }

  async function disputeInput(statement: AkiraStatementRow) {
    const lines = await statementLines(statement.id);
    const split = await statementSplit(statement, lines);
    if (!split) throw new NoahAgentError('この明細は、まだ入金になっていません。', 409);
    const collection = await one<AkiraCollectionRow>("SELECT * FROM noah_akira_collections WHERE statement_id=? AND state='succeeded'", statement.id);
    return {
      realm, payer: statement.owner_id, rail: collection?.rail ?? 'stripe_card' as const, statementId: statement.id, split, lineRows: lines,
      lines: lines.map(line => ({ id: line.id, kind: line.kind, creatorOwnerId: line.creator_owner_id, titleTradeId: line.title_trade_id })),
    };
  }

  async function disputeOpened(input: { statementId: string; disputeRef: string; feeMinor: number | null; actor: string }) {
    const statement = await statementById(input.statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    const base = await disputeInput(statement);
    const moves = akiraDisputeOpenMoves({ ...base, feeMinor: input.feeMinor ?? 0 });
    return post({
      kind: 'dispute_open', reference: `dispute:${input.disputeRef}`, moves: moves.moves, totalMinor: moves.totalMinor, actor: input.actor,
      note: input.feeMinor === null ? 'fee_unconfirmed' : '',
    });
  }

  async function disputeClosed(input: { statementId: string; disputeRef: string; outcome: 'won' | 'lost'; actor: string }) {
    const statement = await statementById(input.statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    const opened = await one<EntryRow>("SELECT * FROM noah_akira_entries WHERE realm=? AND kind='dispute_open' AND reference=? AND state='posted'", realm, `dispute:${input.disputeRef}`);
    if (!opened) throw new NoahAgentError('不審請求の始まりが、まだ書かれていません。', 409);
    const base = await disputeInput(statement);
    if (input.outcome === 'won') {
      const moves = akiraDisputeWonMoves(base);
      return post({ kind: 'dispute_won', reference: `dispute:${input.disputeRef}`, moves: moves.moves, totalMinor: moves.totalMinor, actor: input.actor });
    }
    const moves = akiraDisputeLostMoves(base);
    const entry = moves.moves.length
      ? await post({ kind: 'dispute_lost', reference: `dispute:${input.disputeRef}`, moves: moves.moves, totalMinor: moves.totalMinor, actor: input.actor })
      : null;
    await run("UPDATE noah_akira_lines SET state='refunded', closed_at=?, close_reason='dispute_lost' WHERE statement_id=? AND realm=? AND state='paid'", now(), statement.id, realm);
    await restrict(statement.owner_id, 'dispute_lost');
    return entry;
  }

  // ---------------------------------------------------------------------------
  // 名義の記録と、売り買いの終わり（task 217・221）。通知から入金になった時にも動くよう、保存の中に置く。
  // ---------------------------------------------------------------------------

  async function titleOwner(agentRef: string): Promise<string | null> {
    const row = await one<{ owner_id: string }>(
      'SELECT owner_id FROM noah_akira_titles WHERE realm=? AND agent_ref=? ORDER BY effective_at DESC, created_at DESC LIMIT 1',
      realm, agentRef,
    );
    return row?.owner_id ?? null;
  }

  /** 名義の記録が 1 つも無い時だけ、first の行を足す（2 回呼んでも 1 行）。 */
  async function titleFirst(agentRef: string, ownerId: string) {
    const at = now();
    await run(
      `INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at)
        SELECT ?, ?, ?, ?, 'first', NULL, ?, 'akira', ? WHERE NOT EXISTS (SELECT 1 FROM noah_akira_titles WHERE realm=? AND agent_ref=?)`,
      uuid(), realm, agentRef, ownerId, at, at, realm, agentRef,
    );
  }

  /** 名義の記録の時刻。前の行より必ず後にする（同じ時刻の行は、一意の決まりで書けないため）。 */
  async function titleTime(agentRef: string) {
    const last = await one<{ at: number | null }>('SELECT MAX(effective_at) AS at FROM noah_akira_titles WHERE realm=? AND agent_ref=?', realm, agentRef);
    return Math.max(now(), Number(last?.at ?? 0) + 1);
  }

  async function titleRecord(input: { agentRef: string; ownerId: string; cause: 'operator' | 'claim'; note: string; actor: string }) {
    const note = String(input.note ?? '').trim();
    if (Array.from(note).length < AKIRA_LIMITS.adjustNoteMin) throw new NoahAgentError(`理由を ${AKIRA_LIMITS.adjustNoteMin} 字以上で書いてください。`, 400);
    if (input.cause !== 'operator' && input.cause !== 'claim') throw new NoahAgentError('記録の種類を確かめてください。', 400);
    const at = await titleTime(akiraAgentRef(String(input.agentRef)));
    await run(
      `INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at)
        VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      uuid(), realm, akiraAgentRef(String(input.agentRef)), ownerText(input.ownerId, '持ち主'), input.cause, at, input.actor, at,
    );
    return titleOwner(akiraAgentRef(String(input.agentRef)));
  }

  const tradeById = (id: string) => one<AkiraTradeRow>('SELECT * FROM noah_akira_trades WHERE id=? AND realm=?', id, realm);

  /** 入金の時の作者の分の行き先（task 217 の手順 9）。終わった売り買いの行は、預かり口を使わない。 */
  async function titleDestination(line: AkiraLineRow) {
    const base = { id: line.id, kind: line.kind, creatorOwnerId: line.creator_owner_id, titleTradeId: line.title_trade_id };
    if (!line.title_trade_id) return base;
    const trade = await tradeById(line.title_trade_id);
    if (trade?.state === 'done' && trade.buyer_owner_id) return { ...base, creatorOwnerId: trade.buyer_owner_id, titleTradeId: null };
    if (trade?.state === 'cancelled') return { ...base, creatorOwnerId: trade.seller_owner_id, titleTradeId: null };
    return base;
  }

  /** 手数料の入金（task 221 の 3.4 の 3）。売り手が払う形は fee_paid に、買い手が払う形（217）は終わりへ。2 回呼んでも 1 回ぶん。 */
  async function tradeFeePaid(tradeId: string) {
    const trade = await tradeById(tradeId);
    if (!trade) return;
    if (trade.fee_payer === 'seller') {
      await run(
        "UPDATE noah_akira_trades SET state='fee_paid', updated_at=? WHERE id=? AND (state='deposit_received' OR (state='agreed' AND deposit_minor=0))",
        now(), trade.id,
      );
      return;
    }
    if (trade.state === 'balance_received') await tradeFinish(trade.id);
  }

  async function holdBalance(tradeId: string) {
    return balance(akiraAccounts.holdTitle(tradeId));
  }

  /** 終わり（task 217 の手順 8 の 4）。名義の記録 → 預かり口を買い手へ → done。途中で止まっても、もう一度呼べば続きを書く。 */
  async function tradeFinish(tradeId: string) {
    const trade = await tradeById(tradeId);
    if (!trade || !trade.buyer_owner_id) throw new NoahAgentError('見つかりません。', 404);
    if (trade.state === 'done') return trade;
    const ready = trade.fee_payer === 'seller' ? trade.state === 'balance_sent' : trade.state === 'balance_received';
    if (!ready) throw new NoahAgentError('今の状態では、この操作はできません。', 409);
    if (trade.fee_minor > 0) {
      const fee = trade.fee_line_id ? await one<{ state: string }>('SELECT state FROM noah_akira_lines WHERE id=?', trade.fee_line_id) : null;
      if (fee?.state !== 'paid') throw new NoahAgentError('手数料の入金が、まだ確かめられていません。', 409);
    }
    const at = await titleTime(trade.agent_ref);
    await run(
      `INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at)
        SELECT ?, ?, ?, ?, 'trade', ?, ?, 'akira', ? WHERE NOT EXISTS (SELECT 1 FROM noah_akira_titles WHERE realm=? AND trade_id=?)`,
      uuid(), realm, trade.agent_ref, trade.buyer_owner_id, trade.id, at, at, realm, trade.id,
    );
    if (deps.onTitleDone) await deps.onTitleDone(trade);
    await releaseHold(trade, 'title_done', trade.buyer_owner_id);
    await run("UPDATE noah_akira_trades SET state='done', closed_at=?, updated_at=? WHERE id=? AND state<>'done'", at, at, trade.id);
    return (await tradeById(trade.id)) ?? trade;
  }

  /** 預かり口（hold:title）の残りの全部を、決まった人へ渡す。 */
  async function releaseHold(trade: AkiraTradeRow, kind: 'title_done' | 'title_cancel', to: string) {
    const left = await holdBalance(trade.id);
    if (left <= 0) return;
    const moves: AkiraMove[] = [{ seq: 1, kind: 'title_release', from: akiraAccounts.holdTitle(trade.id), to: akiraAccounts.person(to), amountMinor: left, lineId: null }];
    await post({ kind, reference: `trade:${trade.id}`, moves, totalMinor: left, actor: 'akira' });
  }

  /** 取りやめ（task 217 の手順 8 の 5）。預かりを売り手へ。まだ払っていない手数料の明細を取り消す。 */
  async function tradeCancel(tradeId: string, reason: string, actor: string) {
    const trade = await tradeById(tradeId);
    if (!trade) throw new NoahAgentError('見つかりません。', 404);
    if (trade.state === 'cancelled') return trade;
    await releaseHold(trade, 'title_cancel', trade.seller_owner_id);
    if (trade.fee_line_id) {
      const fee = await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=?', trade.fee_line_id);
      if (fee?.statement_id && fee.state === 'billed') {
        const statement = await statementById(fee.statement_id);
        if (statement && (statement.state === 'open' || statement.state === 'past_due')) await voidStatement(statement.id, { reason: 'trade_cancelled', actor });
      }
      await run("UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason='trade_cancelled' WHERE id=? AND state='open'", now(), trade.fee_line_id);
    }
    const at = now();
    await run(
      "UPDATE noah_akira_trades SET state='cancelled', frozen_from=NULL, closed_at=?, close_reason=?, updated_at=? WHERE id=? AND state NOT IN ('done', 'cancelled')",
      at, reason.slice(0, 200), at, trade.id,
    );
    return (await tradeById(trade.id)) ?? trade;
  }

  // ---------------------------------------------------------------------------
  // その場の買い物（task 212）。注文の結果を、決まった後に書くだけ。
  // ---------------------------------------------------------------------------

  type PurchaseInput = {
    orderId: string; buyer: string; seller: string; amountMinor: number; commissionMinor: number;
    label: string; agentRef: string | null; month: string;
  };

  /** 進行中の試験の集金があれば、その続きから。無ければ始める。 */
  async function collectTest(statement: AkiraStatementRow) {
    const running = await one<AkiraCollectionRow>(
      "SELECT * FROM noah_akira_collections WHERE statement_id=? AND state IN ('requested', 'authorized', 'unknown', 'succeeded') ORDER BY attempt DESC LIMIT 1",
      statement.id,
    );
    if (running) {
      return settleCollection(running.id, {
        outcome: 'succeeded', providerRef: `akira_test:${running.id}`, feeMinor: running.fee_minor ?? akiraTestFee(running.amount_minor, rules.testFeeBps),
      });
    }
    return simulateCollection(statement.id, { outcome: 'succeeded' });
  }

  /** 買い切りの行を足す（同じ注文なら、今ある行を返す）。会社の分が注文と違う時は、行を閉じて断る。 */
  async function purchaseLine(input: PurchaseInput) {
    if (input.buyer === input.seller) return { ok: false as const, reason: 'self_purchase' };
    const reference = `order:${input.orderId}`;
    const added = await addLine({
      ownerId: input.buyer, kind: 'purchase', amountMinor: input.amountMinor, reference, label: input.label,
      month: input.month, creatorOwnerId: input.seller, agentRef: input.agentRef, instant: true,
    });
    if (!added.ok) return { ok: false as const, reason: added.reason };
    const line = added.line;
    if (line.state === 'void') return { ok: false as const, reason: 'commission_mismatch' };
    const takeMinor = Math.floor(line.amount_minor * line.take_bps / 10_000);
    if (takeMinor !== input.commissionMinor) {
      await run("UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason='commission_mismatch' WHERE id=? AND state='open'", now(), line.id);
      return { ok: false as const, reason: 'commission_mismatch' };
    }
    return { ok: true as const, line };
  }

  async function purchasePaid(input: PurchaseInput) {
    const added = await purchaseLine(input);
    if (!added.ok) return added;
    let { line } = added;
    if (line.state === 'paid' || line.state === 'refunded') return { ok: true as const, line, duplicate: true };
    let statement = line.statement_id ? await statementById(line.statement_id) : null;
    if (!statement) {
      const formed = await formStatement({ ownerId: input.buyer, cause: 'instant', lineIds: [line.id], offset: false });
      if (!formed.statement) return { ok: false as const, reason: formed.carried ? 'below_minimum' : 'no_statement' };
      statement = formed.statement;
    }
    if (statement.state !== 'paid') await collectTest(statement);
    line = (await one<AkiraLineRow>('SELECT * FROM noah_akira_lines WHERE id=?', line.id)) ?? line;
    return { ok: line.state === 'paid', line, duplicate: false, ...(line.state === 'paid' ? {} : { reason: 'not_paid' }) };
  }

  /** 払わない事になった買い切りの行を閉じる（明細を取り消した後）。まだ請求していない行だけ。 */
  async function voidLine(lineId: string, reason: string) {
    await run("UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason=? WHERE id=? AND realm=? AND state='open'", now(), reason, lineId, realm);
  }

  /** 仮売上ができた集金の印（task 219）。 */
  async function authorizeCollection(collectionId: string) {
    await run("UPDATE noah_akira_collections SET state='authorized' WHERE id=? AND realm=? AND state IN ('requested', 'unknown')", collectionId, realm);
  }

  /** 途中で止まった試験の買い切りの、注文の番号（task 219 の手順 6）。買う人が戻らなかった物と、返金がまだ帳簿に無い物。 */
  async function stuckPurchases(before: number, limit: number) {
    if (realm !== 'test' || !(await one("SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name='sky_commerce_orders'"))) return [];
    return (await all<{ id: string }>(
      `SELECT o.id FROM noah_akira_lines l JOIN sky_commerce_orders o ON l.reference='order:' || o.id
        WHERE l.realm=? AND l.kind='purchase' AND o.mode='akira_test' AND l.created_at<?
          AND ((l.state IN ('open', 'billed') AND o.status IN ('pending', 'expired', 'failed')) OR (l.state='paid' AND o.status IN ('expired', 'failed', 'refunded')))
        ORDER BY l.created_at, l.id LIMIT ?`, realm, before, limit,
    )).map(row => row.id);
  }

  /** 買う前に見せる、払い方の内訳（読むだけ）。押した時の残高で、もう一度計算する。 */
  async function quote(ownerId: string, amountMinor: number) {
    const me = await person(ownerId);
    const plan = akiraPlanStatement({ totalMinor: amountMinor, balanceMinor: await balance(akiraAccounts.person(ownerId)), offsetAllowed: me.offset, minChargeMinor: rules.minChargeMinor });
    return { offsetMinor: plan.offsetMinor, collectMinor: plan.collectMinor };
  }

  /** 入金の取引に書いた行の分け方を、取引の動きと照らして返す（計算した値が、書いた動きと違えば止める）。 */
  async function paidRow(line: AkiraLineRow) {
    const statement = line.statement_id ? await statementById(line.statement_id) : null;
    if (!statement) return null;
    const lines = await statementLines(statement.id);
    const split = await statementSplit(statement, lines);
    const row = split?.rows.find(item => item.id === line.id);
    if (!row) return null;
    const written = await all<{ kind: string; amount_minor: number }>(
      `SELECT m.kind, m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
        WHERE e.realm=? AND e.kind='statement_paid' AND e.reference=? AND e.state='posted' AND m.line_id=?`,
      realm, `statement:${statement.id}`, line.id,
    );
    const sum = (kinds: string[]) => written.filter(move => kinds.includes(move.kind)).reduce((total, move) => total + move.amount_minor, 0);
    if (sum(['sale']) !== row.creatorNetMinor || sum(['psp_share']) !== row.feeShareMinor
      || sum(['market_take', 'plan', 'cloud_usage', 'broker_fee']) !== row.takeMinor) {
      throw new Error('Akira paid moves do not match the line split');
    }
    const collection = await one<{ rail: 'akira_test' | 'stripe_card' | 'stripe_bank' }>(
      "SELECT rail FROM noah_akira_collections WHERE statement_id=? AND state='succeeded'", statement.id,
    );
    return { statement, row, rail: collection?.rail ?? (realm === 'test' ? 'akira_test' as const : 'stripe_card' as const) };
  }

  async function purchaseRefunded(input: { orderId: string; actor: string }) {
    const line = await lineByReference('purchase', `order:${input.orderId}`);
    if (!line) return { ok: false as const, reason: 'no_line' };
    if (line.state === 'refunded') return { ok: true as const, line, duplicate: true };
    if (line.state !== 'paid') return { ok: false as const, reason: 'not_paid' };
    if (!(await paidRow(line))) return { ok: false as const, reason: 'no_split' };
    const result = await refundLine(line.id, input.actor);
    return { ok: true as const, line: result.line, duplicate: result.duplicate };
  }

  /** その注文の分け前レシート（買った人は payer、作者は creator）。行が無い・入金になっていない時は null。 */
  async function purchaseReceipt(orderId: string, view: 'payer' | 'creator') {
    const line = await lineByReference('purchase', `order:${orderId}`);
    if (!line || (line.state !== 'paid' && line.state !== 'refunded')) return null;
    const paid = await paidRow(line);
    if (!paid) return null;
    return akiraReceipt({
      view, line: { id: line.id, amountMinor: line.amount_minor }, row: paid.row,
      statement: { offsetMinor: paid.statement.offset_minor, collectMinor: paid.statement.collect_minor },
    });
  }

  /** J16: 試験の買い切りの注文と、帳簿の行が合わない数。注文の表が無い時と、live の帳簿では null。 */
  async function purchaseGap(): Promise<number | null> {
    if (realm !== 'test') return null;
    const table = await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='sky_commerce_orders'");
    if (!table) return null;
    return count(
      `SELECT COUNT(*) AS n FROM sky_commerce_orders o WHERE o.mode='akira_test' AND (
        (o.status='paid' AND NOT EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.realm=?1 AND l.kind='purchase' AND l.reference='order:' || o.id AND l.state='paid'))
        OR (o.status='refunded' AND EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.realm=?1 AND l.kind='purchase' AND l.reference='order:' || o.id AND l.state<>'refunded'))
        OR (o.status IN ('expired', 'failed') AND EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.realm=?1 AND l.kind='purchase' AND l.reference='order:' || o.id AND l.state='paid'))
      )`,
      realm,
    );
  }

  // ---------------------------------------------------------------------------
  // 監査（12 章の J1〜J11）
  // ---------------------------------------------------------------------------

  async function count(query: string, ...args: unknown[]) {
    const row = await one<{ n: number }>(query, ...args);
    return Number(row?.n ?? 0);
  }

  async function holdBalances() {
    return all<{ account: string; balance: number }>(
      `SELECT account, SUM(delta) AS balance FROM (
        SELECT m.to_account AS account, m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
          WHERE e.state='posted' AND m.realm=? AND m.to_account LIKE 'hold:%'
        UNION ALL
        SELECT m.from_account, -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
          WHERE e.state='posted' AND m.realm=? AND m.from_account LIKE 'hold:%'
      ) GROUP BY account HAVING SUM(delta) <> 0`,
      realm, realm,
    );
  }

  async function audit() {
    // 全部の口の残高の合計（入った額 − 出た額。posted の取引だけ）。
    const J1 = await count(
      `SELECT COALESCE(SUM(delta), 0) AS n FROM (
        SELECT m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted' AND m.realm=?1
        UNION ALL
        SELECT -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted' AND m.realm=?1
      )`,
      realm,
    );
    const J2 = await count(
      `SELECT COUNT(*) AS n FROM noah_akira_entries e JOIN noah_akira_statements s ON e.reference = 'statement:' || s.id AND s.realm=e.realm
        WHERE e.realm=? AND e.kind='statement_paid' AND e.state='posted' AND s.total_minor <>
          (SELECT COALESCE(SUM(m.amount_minor), 0) FROM noah_akira_moves m WHERE m.entry_id=e.id AND m.from_account = 'person:' || s.owner_id)`,
      realm,
    );
    const J3 = await count(
      `SELECT COUNT(*) AS n FROM noah_akira_lines l WHERE l.realm=? AND l.state='paid' AND l.amount_minor <>
        (SELECT COALESCE(SUM(m.amount_minor), 0) FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
          WHERE m.line_id=l.id AND e.kind='statement_paid' AND e.state='posted'
            AND m.kind IN ('sale', 'market_take', 'plan', 'cloud_usage', 'broker_fee', 'psp_share'))`,
      realm,
    );
    const J4 = await count(
      `SELECT COUNT(*) AS n FROM noah_akira_statements s WHERE s.realm=? AND s.state='paid' AND s.collect_minor > 0
        AND NOT EXISTS (SELECT 1 FROM noah_akira_collections c WHERE c.statement_id=s.id AND c.state='succeeded')`,
      realm,
    );
    const J5 = await count(
      `SELECT COUNT(*) AS n FROM noah_akira_collections c JOIN noah_akira_statements s ON s.id=c.statement_id
        WHERE c.realm=? AND c.state='succeeded' AND c.amount_minor <> s.collect_minor`,
      realm,
    );
    const J6 = await count(
      `SELECT (SELECT COUNT(*) FROM (SELECT 1 FROM noah_akira_lines WHERE realm=?1 GROUP BY realm, kind, reference HAVING COUNT(*) > 1))
        + (SELECT COUNT(*) FROM (SELECT 1 FROM noah_akira_entries WHERE realm=?1 GROUP BY realm, kind, reference HAVING COUNT(*) > 1)) AS n`,
      realm,
    );
    const J7 = await count(
      `SELECT COUNT(DISTINCT e.id) AS n FROM noah_akira_entries e JOIN noah_akira_moves m ON m.entry_id=e.id
        WHERE e.realm=? AND m.realm <> e.realm`,
      realm,
    );
    let J8 = 0;
    for (const { account, balance: left } of await holdBalances()) {
      const [, type, id] = account.split(':');
      if (!left) continue;
      if (type === 'statement') {
        const s = await statementById(id);
        if (s && (s.state === 'paid' || s.state === 'void')) J8++;
      } else if (type === 'payout') {
        const p = await one<{ state: string }>('SELECT state FROM noah_akira_payouts WHERE id=? AND realm=?', id, realm);
        if (p && p.state === 'paid') J8++;
      } else if (type === 'title') {
        const t = await one<{ state: string }>('SELECT state FROM noah_akira_trades WHERE id=? AND realm=?', id, realm);
        if (t && (t.state === 'done' || t.state === 'cancelled')) J8++;
      }
    }
    let J9 = 0;
    for (const payout of await all<{ owner_id: string }>(
      "SELECT owner_id FROM noah_akira_payouts WHERE realm=? AND state IN ('pending', 'requested')", realm,
    )) {
      if (await balance(akiraAccounts.person(payout.owner_id)) < 0) J9++;
    }
    const J10 = await count(
      'SELECT COUNT(*) AS n FROM (SELECT 1 FROM noah_akira_payouts WHERE realm=? GROUP BY realm, owner_id, month HAVING COUNT(*) >= 2)',
      realm,
    );
    const J11 = await count(
      "SELECT COUNT(*) AS n FROM noah_akira_entries WHERE realm=? AND state='posting' AND created_at < ?",
      realm, now() - AKIRA_LIMITS.postingStaleMs,
    );
    return { J1, J2, J3, J4, J5, J6, J7, J8, J9, J10, J11, J12: null, J13: null, J14: null, J15: null, J16: await purchaseGap(), J17: null };
  }

  // ---------------------------------------------------------------------------
  // 一覧（頁に分ける）と、利用者の見え方
  // ---------------------------------------------------------------------------

  function page<T>(rows: T[], key: (row: T) => string) {
    const more = rows.length > AKIRA_LIMITS.page;
    const items = rows.slice(0, AKIRA_LIMITS.page);
    return { items, next: more && items.length ? key(items[items.length - 1]) : null };
  }

  /** 運営の既存明細に決済時の受取予定を添える。未完了の仕訳と旧明細からは推定しない。 */
  async function originalMerchantRoutes(rows: readonly AkiraStatementRow[]) {
    const routes = new Map<string, NonNullable<ReturnType<typeof akiraMerchantRoute>>>();
    for (const refs of chunks(rows.filter(s => s.state === 'paid' && s.realm === realm).map(s => 'statement:' + s.id), AKIRA_LIMITS.idsPerStatement)) {
      const entries = await all<{reference: string; note: string}>(
        `SELECT reference, note FROM noah_akira_entries WHERE realm=? AND kind='statement_paid' AND state='posted'
          AND reference IN (${refs.map(() => '?').join(',')}) AND note<>''`, realm, ...refs,
      );
      for (const entry of entries) {
        let value;
        try { value = JSON.parse(entry.note); } catch { continue; }
        const target = realm === 'live' ? 'avokado_us_bank' : 'test_only';
        if (value?.v !== 1 || value.target !== target || value.status !== 'unconnected' ||
            value.currency !== AKIRA_LEDGER_CURRENCY || !Number.isSafeInteger(value.amountMinor) || value.amountMinor <= 0) continue;
        routes.set(entry.reference.slice('statement:'.length), {
          v: 1, target, currency: AKIRA_LEDGER_CURRENCY, amountMinor: value.amountMinor, status: 'unconnected',
        });
      }
    }
    return routes;
  }

  async function listStatements(input: { ownerId?: string; month?: string; after?: string }) {
    const filters = ['realm=?'];
    const args: unknown[] = [realm];
    if (input.ownerId) { filters.push('owner_id=?'); args.push(input.ownerId); }
    if (input.month) {
      const month = akiraMonth(input.month);
      filters.push("(month=? OR (month IS NULL AND strftime('%Y-%m', (created_at / 1000) + 32400, 'unixepoch')=?))");
      args.push(month, month);
    }
    if (input.after) { filters.push('id>?'); args.push(input.after); }
    const rows = await all<AkiraStatementRow>(
      `SELECT * FROM noah_akira_statements WHERE ${filters.join(' AND ')} ORDER BY id LIMIT ?`, ...args, AKIRA_LIMITS.page + 1,
    );
    return page(rows, row => row.id);
  }

  async function listLines(input: { ownerId?: string; state?: AkiraLineRow['state']; statementId?: string; after?: string }) {
    const filters = ['realm=?'];
    const args: unknown[] = [realm];
    if (input.ownerId) { filters.push('owner_id=?'); args.push(input.ownerId); }
    if (input.state) { filters.push('state=?'); args.push(input.state); }
    if (input.statementId) { filters.push('statement_id=?'); args.push(input.statementId); }
    if (input.after) { filters.push('id>?'); args.push(input.after); }
    const rows = await all<AkiraLineRow>(
      `SELECT * FROM noah_akira_lines WHERE ${filters.join(' AND ')} ORDER BY id LIMIT ?`, ...args, AKIRA_LIMITS.page + 1,
    );
    return page(rows, row => row.id);
  }

  async function listMoves(account: string, after?: string) {
    const name = akiraAccountName(account, realm);
    const rows = await all<{ cursor: string; entry_id: string; seq: number; kind: string; from_account: string; to_account: string; amount_minor: number; line_id: string | null; entry_kind: string; reference: string; state: string; posted_at: number | null }>(
      `SELECT printf('%s:%04d', m.entry_id, m.seq) AS cursor, m.entry_id, m.seq, m.kind, m.from_account, m.to_account, m.amount_minor, m.line_id,
          e.kind AS entry_kind, e.reference, e.state, e.posted_at
        FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
        WHERE m.realm=?1 AND (m.from_account=?2 OR m.to_account=?2) AND printf('%s:%04d', m.entry_id, m.seq) > ?3
        ORDER BY cursor LIMIT ?4`,
      realm, name, after ?? '', AKIRA_LIMITS.page + 1,
    );
    const result = page(rows, row => row.cursor);
    return { account: name, balanceMinor: await balance(name), ...result };
  }

  /** その明細の分け方を、入金の時と同じ入力で読み直す（分け前レシート）。 */
  async function statementSplit(statement: AkiraStatementRow, lines?: AkiraLineRow[]): Promise<AkiraSplit | null> {
    if (statement.state !== 'paid') return null;
    const rows = lines ?? await statementLines(statement.id);
    const collection = await one<{ fee_minor: number }>(
      "SELECT fee_minor FROM noah_akira_collections WHERE statement_id=? AND state='succeeded'", statement.id,
    );
    return akiraSplit({
      lines: splitLines(rows), offsetMinor: statement.offset_minor, collectMinor: statement.collect_minor,
      feeMinor: Number(collection?.fee_minor ?? 0),
    });
  }

  async function userStatement(ownerId: string, statementId: string) {
    const statement = await statementById(statementId);
    if (!statement || statement.owner_id !== ownerId) return null;
    const lines = await statementLines(statement.id);
    const split = await statementSplit(statement, lines);
    return {
      statement: statementView(statement),
      lines: lines.map((line, i) => ({
        ...akiraLineView(line),
        receipt: split ? akiraReceipt({
          view: 'payer', line: { id: line.id, amountMinor: line.amount_minor }, row: split.rows[i],
          statement: { offsetMinor: statement.offset_minor, collectMinor: statement.collect_minor },
        }) : null,
      })),
    };
  }

  /** 自分が作者の、入金になった行（買った人の ID は返さない）。 */
  async function sales(ownerId: string, monthInput: string) {
    const month = akiraMonth(monthInput);
    const lines = await all<AkiraLineRow>(
      `SELECT * FROM noah_akira_lines WHERE realm=? AND creator_owner_id=? AND month=? AND state='paid' ORDER BY created_at, id LIMIT ?`,
      realm, ownerId, month, AKIRA_LIMITS.page,
    );
    const splits = new Map<string, AkiraSplit | null>();
    const result = [];
    for (const line of lines) {
      const statementId = line.statement_id as string;
      if (!splits.has(statementId)) {
        const statement = await statementById(statementId);
        splits.set(statementId, statement ? await statementSplit(statement) : null);
      }
      const split = splits.get(statementId);
      const row = split?.rows.find(item => item.id === line.id);
      if (!row) continue;
      result.push({
        id: line.id, kind: line.kind, label: line.label, month: line.month, agentRef: line.agent_ref, amountMinor: line.amount_minor,
        receipt: akiraReceipt({ view: 'creator', line: { id: line.id, amountMinor: line.amount_minor }, row, statement: { offsetMinor: 0, collectMinor: 0 } }),
      });
    }
    return { month, lines: result };
  }

  async function userView(ownerId: string) {
    const me = await person(ownerId);
    const unpaidMinor = await unpaid(ownerId);
    const openLines = await all<AkiraLineRow>(
      "SELECT * FROM noah_akira_lines WHERE realm=? AND owner_id=? AND state='open' ORDER BY created_at, id LIMIT ?",
      realm, ownerId, AKIRA_LIMITS.page,
    );
    const statements = await all<AkiraStatementRow>(
      'SELECT * FROM noah_akira_statements WHERE realm=? AND owner_id=? ORDER BY created_at DESC, id DESC LIMIT ?',
      realm, ownerId, AKIRA_LIMITS.page,
    );
    return {
      me: {
        balanceMinor: await balance(akiraAccounts.person(ownerId)), offset: me.offset, capMinor: me.capMinor,
        usageThisMonthMinor: await usageOf(ownerId, akiraMonthOf(now())), unpaidMinor,
        method: me.methodLabel ? { label: me.methodLabel } : null, restricted: me.restricted,
        // 上限に届いている間は、新しい後払いを止めている（次の寄港日に請求する）。
        // 登録の時の同意が、今の文の版か。違う間は、カードへ請求しない。
        ...(deps.settingOpen !== false && me.hasMethod ? { payerAgreed: me.payerTerms === rules.payerTerms } : {}),
        ...(viewRules.portDayOnly ? { capReached: capReached(me.capMinor, await capUnpaid(ownerId)) } : {}),
        payoutMinMinor: me.payoutMinMinor,
        payoutAgreed: me.payoutTerms === rules.payoutTerms && me.payoutAgreedAt !== null,
        // 今の残高で払い出した時の額・実費・届く額は、払い出し（task 214）で入れる。それまでは null。
        payoutQuote: null as null | { amountMinor: number; costMinor: number; netMinor: number; rail: string },
      },
      payouts: [] as unknown[],
      openLines: openLines.map(line => akiraLineView(line)),
      statements: await Promise.all(statements.map(async (row) => {
        // 確認中の明細が、銀行振込を待っているかどうか（画面に「振込を待っています」と取り消しを出すため）。
        const running = row.state === 'collecting' ? await runningCollection(row.id) : null;
        return { ...statementView(row), waiting: running ? (running.rail === 'stripe_bank' ? 'bank' as const : 'card' as const) : null };
      })),
    };
  }

  return {
    realm, rules, portDay, settingOpen: deps.settingOpen !== false, statementView,
    ready, person, saveSettings, balance, unpaid, capUnpaid, usageOf, post, addLine, formStatement, payByBalance,
    startCollection, settleCollection, simulateCollection, voidStatement, closeMonth, adjust, audit,
    purchaseLine, voidLine, authorizeCollection, stuckPurchases, quote, purchasePaid, purchaseRefunded, purchaseReceipt,
    setPayer, setMethod, clearMethod, agreePayer, agreePayout, disagreePayout, restrict, setCollectionRefs, markPastDue, anchorDue, chargedSince, runningCollection, dueWork, contractWork,
    refundLine, refundPlan, disputeOpened, disputeClosed,
    titleOwner, titleFirst, titleRecord, tradeById, tradeFeePaid, tradeFinish, tradeCancel, holdBalance, lineByReference,
    originalMerchantRoutes, listStatements, listLines, listMoves, statementById, collectionById, statementLines, statementSplit,
    userStatement, sales, userView,
  };
}

export type NoahAkiraStore = ReturnType<typeof createNoahAkiraStore>;
