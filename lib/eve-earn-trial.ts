/**
 * 束2の試行台帳と継続判断。
 *
 * ここは保存や通信をせず、同じ設計図の回の記録だけを集計する純粋関数。
 * 成果は CSV の実測値、公開数は本人が返した publish:* の URL だけを使う。
 * クリックや実費が分からない時は 0 と推測せず、null を返して待つ。
 */

import { eveParseCsv, eveReadResults, eveResultsFormat, type EveResults } from './eve-part-results.ts';
import type { EveCombination } from './eve-combination.ts';
import type { EveRun } from './eve-combination-run.ts';
import { noahBusinessAllowance, noahTrialDecision, NOAH_TRIAL } from './noah-business.ts';

export type EveEarnTrialHistoryItem = { combination: EveCombination; run: EveRun };

export type EveEarnTrialResult = {
  decision: 'stop' | 'continue' | 'scale' | 'wait';
  approved: number | null;
  approvedYen: number | null;
  costYen: number | null;
  clicks: number | null;
  outputs: number;
  allowanceYen: number;
  reason: string;
};

type Format = 'daily' | 'rentracks';
type LedgerRecord = {
  key: string;
  format: Format;
  day: string | null;
  clicks: number | null;
  approved: number;
  approvedYen: number;
};
type CsvLedger = { format: Format; records: LedgerRecord[] };
type AggregateLedger = {
  format: Format;
  clicks: number | null;
  approved: number;
  approvedYen: number;
  from: string | null;
  to: string | null;
  rows: number;
};
type Observation =
  | { kind: 'csv'; ledger: CsvLedger }
  | { kind: 'aggregate'; ledger: AggregateLedger; signature: string };

const isSafeNonNegative = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function timestamp(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function day(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/u.exec(value.normalize('NFKC').trim());
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]), date = Number(m[3]);
  const at = Date.UTC(year, month - 1, date);
  const d = new Date(at);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== date) return null;
  return d.toISOString().slice(0, 10);
}

function integer(value: unknown): number | null {
  const text = (typeof value === 'string' ? value : '').normalize('NFKC').replace(/[¥,円\s]/gu, '');
  if (text === '' || text === '-' || text === '−' || text === 'ー') return null;
  if (!/^-?\d+$/u.test(text)) return null;
  const result = Number(text);
  return isSafeNonNegative(result) ? result : null;
}

function canonicalCsv(csv: string): CsvLedger | null {
  try {
    // 先に既存 parser で上限・見出し・状態・金額の検査を通す。
    const checked = eveReadResults({ csv });
    const rows = eveParseCsv(csv);
    const header = rows[0];
    const body = rows.slice(1);
    const format = eveResultsFormat(header ?? []);
    if (!format) return null;
    const col = (name: string) => header.findIndex((value) => value.normalize('NFKC').trim() === name);
    const records: LedgerRecord[] = [];
    if (format === 'daily') {
      const iDay = col('日付'), iClicks = col('クリック'), iOccurred = col('発生');
      const iApproved = col('承認'), iApprovedYen = col('承認報酬');
      for (const row of body) {
        const date = day(row[iDay]);
        const clicks = integer(row[iClicks]);
        const occurred = integer(row[iOccurred]);
        const approved = integer(row[iApproved]);
        const approvedYen = integer(row[iApprovedYen]);
        if (!date || clicks === null || occurred === null || approved === null || approvedYen === null || approved > occurred) return null;
        records.push({ key: `daily:${date}`, format, day: date, clicks, approved, approvedYen });
      }
    } else {
      const iDay = col('売上日時'), iId = col('売上番号'), iYen = col('報酬額'), iState = col('状況');
      for (const row of body) {
        const date = day(row[iDay]);
        const id = (row[iId] ?? '').normalize('NFKC').trim();
        const yen = integer(row[iYen]);
        const state = (row[iState] ?? '').normalize('NFKC').trim();
        if (!date || !id || yen === null) return null;
        if (state === '承認') records.push({ key: `rentracks:${id}`, format, day: date, clicks: null, approved: 1, approvedYen: yen });
        else if (state === '未承認' || state === '保留' || state === '発生') records.push({ key: `rentracks:${id}`, format, day: date, clicks: null, approved: 0, approvedYen: 0 });
        else if (state === '拒否' || state === '否認' || state === 'キャンセル') records.push({ key: `rentracks:${id}`, format, day: date, clicks: null, approved: 0, approvedYen: 0 });
        else return null;
      }
    }
    // Keep this reference explicit: an empty, valid CSV is still a measured zero-row result.
    if (checked.format !== format) return null;
    return { format, records };
  } catch {
    return null;
  }
}

function aggregate(value: unknown): AggregateLedger | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Partial<EveResults>;
  if (input.format !== 'daily' && input.format !== 'rentracks') return null;
  if (!isSafeNonNegative(input.occurred) || !isSafeNonNegative(input.approved) || !isSafeNonNegative(input.approvedYen)) return null;
  if (input.approved > input.occurred) return null;
  if (input.format === 'rentracks' && input.clicks !== null) return null;
  if (input.format === 'daily' && !isSafeNonNegative(input.clicks)) return null;
  const from = input.from === null || input.from === undefined ? null : day(input.from);
  const to = input.to === null || input.to === undefined ? null : day(input.to);
  if (input.from !== null && input.from !== undefined && !from) return null;
  if (input.to !== null && input.to !== undefined && !to) return null;
  if (from && to && from > to) return null;
  const rows = input.rows === undefined ? 0 : input.rows;
  if (!isSafeNonNegative(rows)) return null;
  return { format: input.format, clicks: input.clicks as number | null, approved: input.approved, approvedYen: input.approvedYen, from, to, rows };
}

function csvFromRun(combination: EveCombination, run: EveRun, trackId: string): string | null {
  const track = run.steps[trackId];
  const ids = [
    ...(combination.steps.find((step) => step.id === trackId)?.after ?? []),
    ...combination.steps.filter((step) => step.id.startsWith('export:')).map((step) => step.id),
    ...Object.keys(run.steps).filter((id) => id.startsWith('export:')),
  ];
  for (const id of new Set(ids)) {
    const output = run.steps[id]?.output;
    if (typeof output === 'string') return output;
    if (output && typeof output === 'object' && !Array.isArray(output) && typeof (output as { csv?: unknown }).csv === 'string') {
      return (output as { csv: string }).csv;
    }
  }
  if (track?.output && typeof track.output === 'object' && !Array.isArray(track.output) && typeof (track.output as { csv?: unknown }).csv === 'string') {
    return (track.output as { csv: string }).csv;
  }
  return null;
}

function observation(combination: EveCombination, run: EveRun): Observation | null | 'invalid' {
  const track = combination.steps.find((step) => step.capability === 'tracking.results' || step.id === 'track');
  const trackId = track?.id ?? (run.steps.track ? 'track' : null);
  if (!trackId || run.steps[trackId]?.state !== 'done') return null;
  const csv = csvFromRun(combination, run, trackId);
  if (csv !== null) {
    const ledger = canonicalCsv(csv);
    return ledger ? { kind: 'csv', ledger } : 'invalid';
  }
  const ledger = aggregate(run.steps[trackId]?.output);
  return ledger ? { kind: 'aggregate', ledger, signature: JSON.stringify(ledger) } : 'invalid';
}

function canonicalUrl(value: unknown): string | null {
  const raw = typeof value === 'string' ? value : value && typeof value === 'object' && !Array.isArray(value) ? (value as { url?: unknown }).url : null;
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    // Fragment changes do not identify a newly published item.
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function overlaps(a: AggregateLedger, b: AggregateLedger): boolean {
  if (a.format !== b.format || !a.from || !a.to || !b.from || !b.to) return false;
  return a.from <= b.to && b.from <= a.to;
}

function addSafe(left: number, right: number): number | null {
  const result = left + right;
  return isSafeNonNegative(result) ? result : null;
}

function decisionReason(decision: EveEarnTrialResult['decision'], missing: string[], clicks: number | null) {
  if (missing.length && decision === 'wait') return `未測定のため待ちます（${missing.join('、')}）。`;
  if (decision === 'scale') return '承認収益が実費の2倍以上なので増やします。';
  if (decision === 'continue') return clicks === null ? '承認があるため続けます（クリックは未測定のまま扱いました）。' : '承認またはクリック50件以上なので続けます。';
  if (decision === 'stop') return '14日・実際に出した物10件以上で、クリック20未満かつ承認0なので止めます。';
  return '14日・10件などの試行条件に未達なので待ちます。';
}

/** 同じ設計図の全回を、実測だけで帳簿化して試行の次の判断を返す。 */
export function eveEarnTrial(history: readonly EveEarnTrialHistoryItem[], now: number): EveEarnTrialResult {
  const seenRuns = new Set<string>();
  const urls = new Set<string>();
  const observations: Observation[] = [];
  let startedAt: number | null = null;
  let costYen = 0;
  let costKnown = true;
  let invalidLedger = false;

  for (const item of history) {
    if (!item || !item.combination || !item.run) continue;
    const { combination, run } = item;
    const runKey = `${combination.id}\u0000${combination.version}\u0000${run.runId}`;
    if (seenRuns.has(runKey)) continue;
    seenRuns.add(runKey);
    const at = timestamp(run.startedAt);
    if (at !== null && (startedAt === null || at < startedAt)) startedAt = at;
    const nextCost = isSafeNonNegative(run.costYen) ? addSafe(costYen, run.costYen) : null;
    if (nextCost === null) costKnown = false;
    else costYen = nextCost;

    for (const step of combination.steps.filter((candidate) => candidate.id.startsWith('publish:'))) {
      const published = run.steps[step.id];
      if (published?.state !== 'done' || !run.owner.some((owner) => owner.step === step.id)) continue;
      const url = canonicalUrl(published.output);
      if (url) urls.add(url);
    }
    const found = observation(combination, run);
    if (found === 'invalid') invalidLedger = true;
    else if (found) observations.push(found);
  }

  const records = new Map<string, LedgerRecord>();
  const formats = new Set<Format>();
  for (const item of observations) {
    if (item.kind !== 'csv') continue;
    formats.add(item.ledger.format);
    for (const record of item.ledger.records) {
      const current = records.get(record.key);
      // A later approved rentracks row is a useful final state for the same sale;
      // it replaces a prior pending row but is never added a second time.
      if (!current || (record.format === 'rentracks' && record.approved > current.approved)) records.set(record.key, record);
    }
  }

  const summaries: AggregateLedger[] = [];
  const summarySignatures = new Set<string>();
  for (const item of observations) {
    if (item.kind !== 'aggregate') continue;
    const { ledger } = item;
    formats.add(ledger.format);
    if (summarySignatures.has(item.signature)) continue;
    if (summaries.some((current) => overlaps(current, ledger))) continue;
    summarySignatures.add(item.signature);
    summaries.push(ledger);
  }

  let approved: number | null = null;
  let approvedYen: number | null = null;
  let clicks: number | null = null;
  const measured = observations.length > 0 && !invalidLedger;
  if (measured) {
    approved = [...records.values()].reduce((sum, record) => sum + record.approved, 0);
    approvedYen = [...records.values()].reduce((sum, record) => sum + record.approvedYen, 0);
    for (const summary of summaries) {
      approved += summary.approved;
      approvedYen += summary.approvedYen;
    }
    if (formats.size === 1 && formats.has('daily')) {
      clicks = [...records.values()].reduce((sum, record) => sum + (record.clicks ?? 0), 0);
      for (const summary of summaries) clicks += summary.clicks ?? 0;
    }
  }
  const actualCost = costKnown ? costYen : null;
  const allowanceYen = approvedYen !== null && actualCost !== null
    ? noahBusinessAllowance({ seedYen: 0, approvedYen, spentYen: actualCost }) : 0;

  const missing: string[] = [];
  if (approved === null || approvedYen === null) missing.push('承認/承認収益');
  if (clicks === null) missing.push('クリック');
  if (actualCost === null) missing.push('実費');
  const nowAt = timestamp(now);
  if (startedAt === null || nowAt === null) missing.push('開始時刻');

  let decision: EveEarnTrialResult['decision'] = 'wait';
  if (!missing.length) {
    decision = noahTrialDecision({ startedAt: startedAt!, now: nowAt!, outputs: urls.size, clicks: clicks!, approved: approved!, approvedYen: approvedYen!, costYen: actualCost! });
  } else if (approved !== null && approvedYen !== null && actualCost !== null && startedAt !== null && nowAt !== null && clicks === null) {
    // A sale-list CSV has no click column. Evaluate both possible click branches;
    // only return a decision when no click value can change the existing rule.
    const base = { startedAt, now: nowAt, outputs: urls.size, approved, approvedYen, costYen: actualCost };
    const low = noahTrialDecision({ ...base, clicks: 0 });
    const high = noahTrialDecision({ ...base, clicks: NOAH_TRIAL.keepClicks });
    if (low === high) decision = low;
  }

  return {
    decision,
    approved,
    approvedYen,
    costYen: actualCost,
    clicks,
    outputs: urls.size,
    allowanceYen,
    reason: decisionReason(decision, missing, clicks),
  };
}
