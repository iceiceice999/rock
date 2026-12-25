/**
 * Eve のモデルの棚の台帳（task 249。設計: docs/noah/model-shelf-wiring-20261211.md の 2 章）。
 *
 * - 棚の中身は、月ごとに 1 ファイル（data/eve-model-shelf/YYYY-MM.json）に固定する。本番の D1 の表は使わない。
 * - ここは、通信も保存もしない純関数だけ。時刻も乱数も読まない（日付は引数で受け取る）。
 * - 読み取りの検査（設計書 2.7）に 1 つでも落ちたファイルは、丸ごと使わない。一部だけ使う事はしない。
 * - 制限の少ないモデルは、棚に載せない（isNoahUnfilteredModelName）。
 * - 台帳・例題の組・測定の記録の hash は、全部 shelfDigest で出す（空白や鍵の順で hash が変わらないように）。
 * - 数字は全部候補（AGENTS.md §3）。変えるのは本人。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { EVE_STEP_PRICE_RULES, eveStepInt, type StepBucket } from './eve-step-price.ts';
import type { ShelfCandidate } from './eve-model-shelf.ts';
import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';

export const EVE_SHELF_LEDGER_SCHEMA = 'eve-shelf-ledger/1' as const;
export type ShelfPlace = 'cloud' | 'device';
export type ShelfLedgerStep = { stepRef: string; nameJa: string; examSet: string; examSetSha256: string };
export type ShelfLedgerExam = {
  examSet: string; examSetSha256: string; recordSha256: string; measuredOn: string;
  passed: number; total: number; medianMs: number; costMilliYen: number | null;
};
export type ShelfLedgerRow = {
  stepRef: string; modelRef: string; place: ShelfPlace; ownerKind: 'own' | 'provider' | 'user'; providerRef: string;
  exam: ShelfLedgerExam | null;
  accepted30d: number; attempts30d: number; costMilliYen30d: number; medianMs30d: number;
};
/** 掲載の契約 1 件（1 つの提供元が 1 月に持てる枠は 1 つ）。endsOn は、効かなくなる最初の日。receiptRef は入金の記録の番号で、照合できていない間は null（段 0 として扱う）。 */
export type ShelfLedgerSponsor = { providerRef: string; tier: 30 | 50 | 100; startsOn: string; endsOn: string; receiptRef: string | null };
export type ShelfLedgerPrice = {
  stepRef: string; bucket: StepBucket; baselineModelRef: string;
  baselineMilliYen: number; accepted: number; attempts: number; markupBps: number; priceMilliYen: number;
};
export type ShelfLedger = {
  schema: typeof EVE_SHELF_LEDGER_SCHEMA; month: string;
  steps: ShelfLedgerStep[]; rows: ShelfLedgerRow[]; sponsors: ShelfLedgerSponsor[]; prices: ShelfLedgerPrice[];
};

/** 自社の提供元の名前。 */
export const EVE_SHELF_OWN_PROVIDER = 'avokado';
/** 1 件の時間の上限（1 時間）。 */
export const EVE_SHELF_MAX_MS = 3_600_000;
export const SHELF_REF = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SHELF_SHA256 = /^[a-f0-9]{64}$/;
export const SHELF_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_START = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PLACES = ['cloud', 'device'] as const;
const OWNER_KINDS = ['own', 'provider', 'user'] as const;
const BUCKETS = ['S', 'M', 'L'] as const;
const TIERS = [30, 50, 100] as const;

function fail(message: string): never { throw new NoahAgentError(message); }

/** 鍵がちょうど names の物だけの object か確かめる。 */
export function shelfExactObject(value: unknown, names: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label}は object にしてください。`);
  const keys = Object.keys(value as object);
  const unknown = keys.find((key) => !names.includes(key));
  if (unknown !== undefined) fail(`${label}に、知らない欄「${unknown.slice(0, 40)}」があります。`);
  const missing = names.find((name) => !keys.includes(name));
  if (missing !== undefined) fail(`${label}に、欄「${missing}」がありません。`);
  return value as Record<string, unknown>;
}
/** 件数が min〜max の配列か確かめる。 */
export function shelfArray(value: unknown, label: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label}は ${min}〜${max} 件の配列にしてください。`);
  return value as unknown[];
}
/** 制御文字（0x20 未満と 0x7f）が無いか。 */
export const shelfNoControl = (text: string) => !Array.from(text).some((c) => { const n = c.charCodeAt(0); return n < 32 || n === 127; });
export function shelfRef(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SHELF_REF.test(value)) fail(`${label}は、小文字の英数字とハイフン（64 文字まで）にしてください。`);
  return value as string;
}
export function shelfSha(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SHELF_SHA256.test(value)) fail(`${label}は、小文字の 16 進 64 文字にしてください。`);
  return value as string;
}
/** モデルの名前: 1〜200 文字、制御文字無し、制限の少ないモデルでない。 */
export function shelfModelRef(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 200 || !shelfNoControl(value)) fail(`${label}は、制御文字の無い 1〜200 文字にしてください。`);
  if (isNoahUnfilteredModelName(value)) fail(`${label}「${(value as string).slice(0, 80)}」は、制限の少ないモデルです。棚に載せません。`);
  return value as string;
}
/** 実在する日付（YYYY-MM-DD）か。 */
export function shelfRealDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !DATE.test(value)) fail(`${label}は YYYY-MM-DD にしてください。`);
  const [y, m, d] = (value as string).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) fail(`${label}「${value}」は、ない日付です。`);
  return value as string;
}
function intRange(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) fail(`${label}は ${min}〜${max} の整数にしてください。`);
  return value as number;
}
function oneOf<T>(value: unknown, list: readonly T[], label: string): T {
  if (!list.includes(value as T)) fail(`${label}は ${list.join('・')} のどれかにしてください。`);
  return value as T;
}

function readExam(value: unknown, label: string): ShelfLedgerExam | null {
  if (value === null) return null;
  const e = shelfExactObject(value, ['examSet', 'examSetSha256', 'recordSha256', 'measuredOn', 'passed', 'total', 'medianMs', 'costMilliYen'], label);
  const total = intRange(e.total, `${label}の total`, 1, 100);
  const passed = intRange(e.passed, `${label}の passed`, 0, 100);
  if (passed > total) fail(`${label}の passed が total を超えています。`);
  return {
    examSet: shelfRef(e.examSet, `${label}の examSet`),
    examSetSha256: shelfSha(e.examSetSha256, `${label}の examSetSha256`),
    recordSha256: shelfSha(e.recordSha256, `${label}の recordSha256`),
    measuredOn: shelfRealDate(e.measuredOn, `${label}の measuredOn`),
    passed, total,
    medianMs: intRange(e.medianMs, `${label}の medianMs`, 0, EVE_SHELF_MAX_MS),
    costMilliYen: e.costMilliYen === null ? null : eveStepInt(e.costMilliYen, `${label}の costMilliYen`),
  };
}

/** 棚の台帳を読む（設計書 2.7 の検査の全部）。1 つでも落ちたら NoahAgentError。 */
export function readShelfLedger(value: unknown): ShelfLedger {
  const top = shelfExactObject(value, ['schema', 'month', 'steps', 'rows', 'sponsors', 'prices'], '棚の台帳');
  if (top.schema !== EVE_SHELF_LEDGER_SCHEMA) fail(`棚の台帳の schema は ${EVE_SHELF_LEDGER_SCHEMA} にしてください。`);
  if (typeof top.month !== 'string' || !SHELF_MONTH.test(top.month)) fail('棚の台帳の month は YYYY-MM にしてください。');

  const steps = shelfArray(top.steps, '工程（steps）', 1, 64).map((raw, i): ShelfLedgerStep => {
    const label = `工程 ${i + 1}`;
    const s = shelfExactObject(raw, ['stepRef', 'nameJa', 'examSet', 'examSetSha256'], label);
    if (typeof s.nameJa !== 'string' || Array.from(s.nameJa).length < 1 || Array.from(s.nameJa).length > 40) fail(`${label}の nameJa は 1〜40 文字にしてください。`);
    return { stepRef: shelfRef(s.stepRef, `${label}の stepRef`), nameJa: s.nameJa as string, examSet: shelfRef(s.examSet, `${label}の examSet`), examSetSha256: shelfSha(s.examSetSha256, `${label}の examSetSha256`) };
  });
  const stepRefs = new Set(steps.map((s) => s.stepRef));
  if (stepRefs.size !== steps.length) fail('同じ工程の名前が 2 回あります。');

  const rowKeys = new Set<string>();
  const rows = shelfArray(top.rows, '候補の行（rows）', 0, 2000).map((raw, i): ShelfLedgerRow => {
    const label = `行 ${i + 1}`;
    const r = shelfExactObject(raw, ['stepRef', 'modelRef', 'place', 'ownerKind', 'providerRef', 'exam', 'accepted30d', 'attempts30d', 'costMilliYen30d', 'medianMs30d'], label);
    const stepRef = shelfRef(r.stepRef, `${label}の stepRef`);
    if (!stepRefs.has(stepRef)) fail(`${label}の工程「${stepRef}」が steps にありません。`);
    const modelRef = shelfModelRef(r.modelRef, `${label}の modelRef`);
    const place = oneOf(r.place, PLACES, `${label}の place`);
    const ownerKind = oneOf(r.ownerKind, OWNER_KINDS, `${label}の ownerKind`);
    const providerRef = shelfRef(r.providerRef, `${label}の providerRef`);
    if (ownerKind === 'own' && providerRef !== EVE_SHELF_OWN_PROVIDER) fail(`${label}: 自社の行の providerRef は ${EVE_SHELF_OWN_PROVIDER} だけです。`);
    if (ownerKind !== 'own' && providerRef === EVE_SHELF_OWN_PROVIDER) fail(`${label}: 自社でない行に ${EVE_SHELF_OWN_PROVIDER} は使えません。`);
    const key = JSON.stringify([stepRef, modelRef, place]);
    if (rowKeys.has(key)) fail(`${label}: 同じ工程・モデル・場所の行が 2 つあります。`);
    rowKeys.add(key);
    const accepted30d = eveStepInt(r.accepted30d, `${label}の accepted30d`);
    const attempts30d = eveStepInt(r.attempts30d, `${label}の attempts30d`);
    if (accepted30d > attempts30d) fail(`${label}: 検収に通った件数が、試行の数を超えています。`);
    return {
      stepRef, modelRef, place, ownerKind, providerRef,
      exam: readExam(r.exam, `${label}の exam`),
      accepted30d, attempts30d,
      costMilliYen30d: eveStepInt(r.costMilliYen30d, `${label}の costMilliYen30d`),
      medianMs30d: intRange(r.medianMs30d, `${label}の medianMs30d`, 0, EVE_SHELF_MAX_MS),
    };
  });

  const contracts = shelfArray(top.sponsors, '掲載の契約（sponsors）', 0, 200).map((raw, i): ShelfLedgerSponsor => {
    const label = `掲載の契約 ${i + 1}`;
    const s = shelfExactObject(raw, ['providerRef', 'tier', 'startsOn', 'endsOn', 'receiptRef'], label);
    const providerRef = shelfRef(s.providerRef, `${label}の providerRef`);
    const tier = oneOf(s.tier, TIERS, `${label}の段（tier）`);
    if (typeof s.startsOn !== 'string' || !MONTH_START.test(s.startsOn)) fail(`${label}の startsOn は、月の 1 日（YYYY-MM-01）にしてください。`);
    // 月の途中で終わった枠も書ける（終わりの日から段 0）。
    const endsOn = shelfRealDate(s.endsOn, `${label}の endsOn`);
    if (!(endsOn > (s.startsOn as string))) fail(`${label}: 終わりが、始まり以前です。`);
    if (s.receiptRef !== null && (typeof s.receiptRef !== 'string' || !shelfNoControl(s.receiptRef) || s.receiptRef.trim().length < 1 || s.receiptRef.trim().length > 120)) fail(`${label}の receiptRef（入金の記録の番号）は、制御文字の無い 1〜120 文字か、入金を照合できていない間は null にしてください。`);
    if (!rows.some((r) => r.ownerKind === 'provider' && r.providerRef === providerRef)) fail(`${label}: 提供元「${providerRef}」の他社の行がありません。`);
    if (rows.some((r) => r.ownerKind !== 'provider' && r.providerRef === providerRef)) fail(`${label}: 提供元「${providerRef}」は、自社か利用者の行に使われています。`);
    return { providerRef, tier, startsOn: s.startsOn as string, endsOn, receiptRef: s.receiptRef as string | null };
  });
  // 同じ契約を 2 回（または、2 人が同時に）入れても 1 行。1 つでも違う所があれば、下の重なりの検査で止める。
  const seen = new Set<string>();
  const sponsors = contracts.filter((s) => {
    const key = JSON.stringify([s.providerRef, s.tier, s.startsOn, s.endsOn, s.receiptRef]);
    return !seen.has(key) && Boolean(seen.add(key));
  });
  for (let i = 0; i < sponsors.length; i++) {
    for (let j = i + 1; j < sponsors.length; j++) {
      const a = sponsors[i], b = sponsors[j];
      if (a.providerRef === b.providerRef && a.startsOn < b.endsOn && b.startsOn < a.endsOn) fail(`掲載の契約 ${i + 1} と ${j + 1}: 同じ提供元の期間が重なっています。1 つの提供元が 1 月に持てる枠は 1 つです。`);
    }
  }

  const priceKeys = new Set<string>();
  const prices = shelfArray(top.prices, '値段（prices）', 0, 256).map((raw, i): ShelfLedgerPrice => {
    const label = `値段 ${i + 1}`;
    const p = shelfExactObject(raw, ['stepRef', 'bucket', 'baselineModelRef', 'baselineMilliYen', 'accepted', 'attempts', 'markupBps', 'priceMilliYen'], label);
    const markupBps = intRange(p.markupBps, `${label}の上乗せの率（markupBps）`, 0, 10000);
    const stepRef = shelfRef(p.stepRef, `${label}の stepRef`);
    if (!stepRefs.has(stepRef)) fail(`${label}の工程「${stepRef}」が steps にありません。`);
    const bucket = oneOf(p.bucket, BUCKETS, `${label}の段（bucket）`);
    const key = JSON.stringify([stepRef, bucket]);
    if (priceKeys.has(key)) fail(`${label}: 同じ工程・段の値段が 2 つあります。`);
    priceKeys.add(key);
    const priceMilliYen = eveStepInt(p.priceMilliYen, `${label}の priceMilliYen`);
    if (priceMilliYen < 1 || priceMilliYen % EVE_STEP_PRICE_RULES.priceUnitMilliYen !== 0) fail(`${label}の値段は、${EVE_STEP_PRICE_RULES.priceUnitMilliYen}（0.1 円）の倍数で 1 以上にしてください。`);
    const accepted = eveStepInt(p.accepted, `${label}の accepted`), attempts = eveStepInt(p.attempts, `${label}の attempts`);
    if (accepted < EVE_STEP_PRICE_RULES.minAccepted) fail(`${label}: 検収に通った件数が ${EVE_STEP_PRICE_RULES.minAccepted} 件に足りません。`);
    if (accepted > attempts) fail(`${label}: 検収に通った件数が、試行の数を超えています。`);
    const baselineModelRef = shelfModelRef(p.baselineModelRef, `${label}の baselineModelRef`);
    if (!rows.some((r) => r.stepRef === stepRef && r.place === 'cloud' && r.ownerKind === 'provider' && r.modelRef === baselineModelRef)) fail(`${label}: 基準のモデルが、同じ工程のクラウドの他社の行にありません。`);
    return { stepRef, bucket, baselineModelRef, baselineMilliYen: eveStepInt(p.baselineMilliYen, `${label}の baselineMilliYen`), accepted, attempts, markupBps, priceMilliYen };
  });

  return { schema: EVE_SHELF_LEDGER_SCHEMA, month: top.month as string, steps, rows, sponsors, prices };
}

/** 日本時間の年月日（YYYY-MM-DD）。ミリ秒に 9 時間を足して、UTC の年月日を読む。 */
export function shelfDateJst(atMs: number): string {
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) throw new NoahAgentError('時刻を確かめてください。');
  return new Date(atMs + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** onDate の月以前で、一番新しい月の台帳。無ければ null。 */
export function pickShelfLedger(ledgers: readonly ShelfLedger[], onDate: string): ShelfLedger | null {
  const month = onDate.slice(0, 7);
  let best: ShelfLedger | null = null;
  for (const ledger of ledgers) {
    if (ledger.month <= month && (best === null || ledger.month > best.month)) best = ledger;
  }
  return best;
}

/** その日に有効な掲載の契約の段（startsOn <= onDate < endsOn で、入金を照合できた物）。無ければ 0。 */
export function shelfSponsorTier(ledger: ShelfLedger, providerRef: string, onDate: string): 0 | 30 | 50 | 100 {
  const contract = ledger.sponsors.find((s) => s.providerRef === providerRef && s.startsOn <= onDate && onDate < s.endsOn && s.receiptRef !== null);
  return contract ? contract.tier : 0;
}

/** 台帳の行を、chooseShelfModel の候補に直す（設計書 2.3）。modelRef の辞書順。 */
export function shelfCandidates(ledger: ShelfLedger, stepRef: string, place: ShelfPlace, onDate: string): ShelfCandidate[] {
  const step = ledger.steps.find((s) => s.stepRef === stepRef);
  if (!step) return [];
  return ledger.rows
    .filter((row) => row.stepRef === stepRef && row.place === place)
    .map((row): ShelfCandidate => {
      const exam = row.exam !== null && row.exam.examSetSha256 === step.examSetSha256 ? row.exam : null;
      const ms = row.medianMs30d >= 1 ? row.medianMs30d : exam ? exam.medianMs : 0;
      return {
        modelRef: row.modelRef,
        ownerKind: row.ownerKind,
        examPassed: exam !== null && exam.passed === exam.total,
        accepted30d: row.accepted30d,
        attempts30d: row.attempts30d,
        costMilliYen30d: row.costMilliYen30d,
        examScoreBps: exam ? Math.floor((exam.passed * 10000) / exam.total) : 0,
        medianSeconds: Math.ceil(ms / 1000),
        sponsorTier: row.ownerKind === 'provider' ? shelfSponsorTier(ledger, row.providerRef, onDate) : 0,
      };
    })
    .sort((a, b) => (a.modelRef < b.modelRef ? -1 : a.modelRef > b.modelRef ? 1 : 0));
}

/** その工程・その段の値段の行。無ければ null。 */
export function shelfPriceRow(ledger: ShelfLedger, stepRef: string, bucket: StepBucket | null): ShelfLedgerPrice | null {
  if (bucket === null) return null;
  return ledger.prices.find((p) => p.stepRef === stepRef && p.bucket === bucket) ?? null;
}

/** object の鍵を辞書順に並べ直し、空白無しで JSON にする。配列の順は変えない。 */
export function shelfCanonicalJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v as object).sort()) out[key] = sort((v as Record<string, unknown>)[key]);
      return out;
    }
    return v;
  };
  return JSON.stringify(sort(value));
}

/** SHA-256（小文字の 16 進 64 文字）。 */
export async function shelfSha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
}

/** 台帳・例題の組・測定の記録の hash。必ずこの関数で出す。 */
export function shelfDigest(value: unknown): Promise<string> {
  return shelfSha256(shelfCanonicalJson(value));
}

/**
 * 自社の専門家の行のうち、今の例題の全問に通った記録が無い物（W-eve-model-shelf-7）。
 * 通るまで棚に置かない。scripts/eve-shelf.mjs check と、リポジトリの台帳の試験が、これが空である事を確かめる。
 */
export function shelfOwnProblems(ledger: ShelfLedger): string[] {
  return ledger.rows.filter((row) => row.ownerKind === 'own').flatMap((row) => {
    const step = ledger.steps.find((s) => s.stepRef === row.stepRef);
    const passed = row.exam !== null && row.exam.examSetSha256 === step?.examSetSha256 && row.exam.passed === row.exam.total;
    return passed ? [] : [`自社の行（工程「${row.stepRef}」・モデル「${row.modelRef}」）は、今の例題の全問に通った記録がありません。通るまで棚に置きません。`];
  });
}
