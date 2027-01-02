/**
 * Eve's local cash book for one work edition.
 *
 * This is a declaration ledger, not a payment connector.  `actual` means that
 * the person recorded the amount as received or paid; it does not mean that
 * Eve verified a bank, marketplace, or tax record.  `pending` rows are kept as
 * context and are deliberately excluded from every total.
 */

import type { EveResults } from './eve-part-results.ts';

export const CREATOR_CASH_SCHEMA = 'eve.creator-cash/1' as const;

export type CashBucket = 'direct' | 'company' | 'distributed';
export type CashEntryKind = 'receipt' | 'correction' | 'refund' | 'expense';
export type CashEntryStatus = 'actual' | 'pending';

export type CreatorCashEntry = {
  id: string;
  bucket: CashBucket;
  kind: CashEntryKind;
  status: CashEntryStatus;
  amountYen: number;
  proofRef: string;
  /** Required for a correction/refund; points to a receipt in this edition. */
  againstProofRef?: string;
};

/** The latest parsed affiliate CSV.  The CSV itself is never retained. */
export type CreatorAffiliateSnapshot = {
  proofRef: string;
  bucket: 'direct' | 'company';
  results: EveResults;
  importedAt?: string;
};

export type CreatorCash = {
  schema: typeof CREATOR_CASH_SCHEMA;
  /** A caller-owned, stable key for the edition. It is not inferred here. */
  editionId: string;
  entries: readonly CreatorCashEntry[];
  /** Replaced as a whole when a new local affiliate CSV is imported. */
  affiliate?: CreatorAffiliateSnapshot;
};

const MAX_ENTRIES = 500;
const MAX_AMOUNT_YEN = 1_000_000_000;
const MAX_TEXT = 160;
const KINDS: readonly CashEntryKind[] = ['receipt', 'correction', 'refund', 'expense'];
const BUCKETS: readonly CashBucket[] = ['direct', 'company', 'distributed'];
const STATUSES: readonly CashEntryStatus[] = ['actual', 'pending'];

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as RecordValue
    : null;
}

function exact(value: RecordValue, required: readonly string[], optional: readonly string[] = []): boolean {
  const allowed = new Set([...required, ...optional]);
  return required.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => allowed.has(key));
}

function text(value: unknown, max = MAX_TEXT): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max && !/\p{Cc}/u.test(value);
}

function integer(value: unknown, min = 0, max = MAX_AMOUNT_YEN): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function fail(message: string): never {
  throw new Error(message);
}

function validResult(value: unknown): value is EveResults {
  const r = record(value);
  if (!r || !exact(r, [
    'format', 'clicks', 'occurred', 'approved', 'pending', 'rejected',
    'approvedYen', 'pendingYen', 'currency', 'rows', 'from', 'to',
  ])) return false;
  if (r.format !== 'daily' && r.format !== 'rentracks') return false;
  if (r.currency !== 'JPY') return false;
  if (r.clicks !== null && !integer(r.clicks, 0, MAX_AMOUNT_YEN)) return false;
  if (!integer(r.occurred, 0, MAX_ENTRIES * 100) || !integer(r.approved, 0, MAX_ENTRIES * 100)
    || !integer(r.pending, 0, MAX_ENTRIES * 100) || !integer(r.rejected, 0, MAX_ENTRIES * 100)
    || !integer(r.approvedYen) || !integer(r.pendingYen) || !integer(r.rows, 0, 50_000)) return false;
  if (r.approved + r.pending + r.rejected !== r.occurred || r.approved > r.occurred) return false;
  if ((r.from !== null && !text(r.from, 10)) || (r.to !== null && !text(r.to, 10))) return false;
  return true;
}

function canonicalResult(value: unknown): EveResults {
  if (!validResult(value)) fail('成果CSVの集計を確認できません。');
  return {
    format: value.format,
    clicks: value.clicks,
    occurred: value.occurred,
    approved: value.approved,
    pending: value.pending,
    rejected: value.rejected,
    approvedYen: value.approvedYen,
    pendingYen: value.pendingYen,
    currency: 'JPY',
    rows: value.rows,
    from: value.from,
    to: value.to,
  };
}

function canonicalEntry(value: unknown): CreatorCashEntry {
  const r = record(value);
  if (!r || !exact(r, ['id', 'bucket', 'kind', 'status', 'amountYen', 'proofRef'], ['againstProofRef'])
    || !text(r.id, 120) || !BUCKETS.includes(r.bucket as CashBucket)
    || !KINDS.includes(r.kind as CashEntryKind) || !STATUSES.includes(r.status as CashEntryStatus)
    || !integer(r.amountYen) || !text(r.proofRef, MAX_TEXT)
    || (r.againstProofRef !== undefined && !text(r.againstProofRef, MAX_TEXT))) {
    fail('収支の行を確認してください。');
  }
  if ((r.kind === 'correction' || r.kind === 'refund') && !text(r.againstProofRef, MAX_TEXT)) {
    fail('訂正・返金には元の受取の証拠参照が必要です。');
  }
  return {
    id: r.id.trim(),
    bucket: r.bucket as CashBucket,
    kind: r.kind as CashEntryKind,
    status: r.status as CashEntryStatus,
    amountYen: r.amountYen,
    proofRef: r.proofRef.trim(),
    ...(r.againstProofRef === undefined ? {} : { againstProofRef: r.againstProofRef.trim() }),
  };
}

function canonicalAffiliate(value: unknown): CreatorAffiliateSnapshot {
  const r = record(value);
  let importedAt: string | undefined;
  if (!r || !exact(r, ['proofRef', 'bucket', 'results'], ['importedAt'])
    || !text(r.proofRef, MAX_TEXT) || (r.bucket !== 'direct' && r.bucket !== 'company')
    || (r.importedAt !== undefined && (!text(r.importedAt, 80) || !Number.isFinite(Date.parse(r.importedAt))))) {
    fail('成果CSVのスナップショットを確認してください。');
  }
  if (r.importedAt !== undefined) importedAt = r.importedAt;
  return {
    proofRef: r.proofRef.trim(),
    bucket: r.bucket,
    results: canonicalResult(r.results),
    ...(importedAt === undefined ? {} : { importedAt }),
  };
}

function parsed(input: unknown): RecordValue {
  if (typeof input === 'string') {
    if (input.length > 1_000_000) fail('収支ファイルが大きすぎます。');
    try {
      return record(JSON.parse(input)) ?? fail('収支ファイルの形式を確認してください。');
    } catch {
      fail('収支ファイルの形式を確認してください。');
    }
  }
  return record(input) ?? fail('収支の形式を確認してください。');
}

/** Validate and clone a local cash book or its JSON export. */
export function readCash(input: unknown): CreatorCash {
  const r = parsed(input);
  if (!exact(r, ['schema', 'editionId', 'entries'], ['affiliate']) || r.schema !== CREATOR_CASH_SCHEMA
    || !text(r.editionId, 120) || !Array.isArray(r.entries) || r.entries.length > MAX_ENTRIES) {
    fail('Eveの収支ファイルではありません。');
  }
  const ids = new Set<string>();
  const refs = new Set<string>();
  const entries = r.entries.map(raw => {
    const entry = canonicalEntry(raw);
    if (ids.has(entry.id)) fail('収支の行番号が重複しています。');
    if (refs.has(entry.proofRef)) fail('同じ証拠参照を二度記録できません。');
    ids.add(entry.id);
    refs.add(entry.proofRef);
    return entry;
  });
  const receipts = new Map<string, CreatorCashEntry>();
  for (const entry of entries) {
    if (entry.kind === 'receipt') receipts.set(entry.proofRef, entry);
  }
  const reductions = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== 'correction' && entry.kind !== 'refund') continue;
    const against = entry.againstProofRef;
    const receipt = against ? receipts.get(against) : undefined;
    if (!against || !receipt || receipt.bucket !== entry.bucket || receipt.status !== 'actual') fail('訂正・返金の元の受取を確認できません。');
    if (entry.kind === 'refund' && entry.amountYen > receipt.amountYen) fail('返金額は元の受取額を超えられません。');
    const total = (reductions.get(against) ?? 0) + entry.amountYen;
    if (total > receipt.amountYen) fail('訂正・返金の合計が元の受取額を超えています。');
    reductions.set(against, total);
  }
  const affiliate = r.affiliate === undefined ? undefined : canonicalAffiliate(r.affiliate);
  if (affiliate && refs.has(affiliate.proofRef)) fail('同じ証拠参照を二度記録できません。');
  if (affiliate) refs.add(affiliate.proofRef);
  return {
    schema: CREATOR_CASH_SCHEMA,
    editionId: r.editionId.trim(),
    entries,
    ...(affiliate ? { affiliate } : {}),
  };
}

/**
 * Check all editions before a book is saved. Proof references are global: a
 * pending row cannot reuse a reference that belongs to another edition.
 */
export function validateCashBook(cashes: (CreatorCash | undefined)[]): void {
  if (!Array.isArray(cashes)) fail('収支の一覧を確認してください。');
  const refs = new Set<string>();
  const editions = new Set<string>();
  for (const cash of cashes) {
    if (cash === undefined) continue;
    const checked = readCash(cash);
    if (editions.has(checked.editionId)) fail('作品版の記号が重複しています。');
    editions.add(checked.editionId);
    for (const entry of checked.entries) {
      if (refs.has(entry.proofRef)) fail('版をまたいで同じ証拠参照を使えません。');
      refs.add(entry.proofRef);
    }
    if (checked.affiliate) {
      if (refs.has(checked.affiliate.proofRef)) fail('版をまたいで同じ証拠参照を使えません。');
      refs.add(checked.affiliate.proofRef);
    }
  }
}

function signed(entry: CreatorCashEntry): number {
  return entry.kind === 'receipt' ? entry.amountYen : -entry.amountYen;
}

/**
 * Return local totals only. Pending rows are excluded. `net` is the person's
 * direct receipts plus distributions; `company` is the company's own bucket
 * after its recorded corrections, refunds, and expenses, before distribution.
 */
export function cashTotals(cash?: CreatorCash): { direct: number; distributed: number; net: number; company: number } {
  if (cash === undefined) return { direct: 0, distributed: 0, net: 0, company: 0 };
  const checked = readCash(cash);
  const totals = { direct: 0, distributed: 0, company: 0 };
  for (const entry of checked.entries) {
    if (entry.status !== 'actual') continue;
    totals[entry.bucket] += signed(entry);
  }
  return { ...totals, net: totals.direct + totals.distributed };
}

export function emptyCash(editionId?: string): CreatorCash {
  const generated = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `edition-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { schema: CREATOR_CASH_SCHEMA, editionId: editionId?.trim() || generated, entries: [] };
}
