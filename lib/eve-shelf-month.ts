/**
 * Eve のモデルの棚の月の締め（task 249。設計: docs/noah/model-shelf-wiring-20261211.md の 6 章）。
 *
 * 前の月の棚の台帳から、次の月の棚の台帳を作る純関数。時刻も乱数も読まない。同じ入力なら同じ台帳。
 * - 工程はそのまま。例題の組の hash は、今の例題の組から計算し直した物を受け取る。
 * - 行の exam は、今の例題の組の hash と合う測定の記録のうち、一番新しい物の写し。無ければ null。
 * - 行の 30 日の数は、task 247（PR #268）の表 eve_step_shadow から書き出した行で数え直す。
 *   検収の結果がある件（accepted が true か false）だけを数える。結果が無い件は、試行にも実費にも入れない（品質と実費の分子と分母をそろえるため）。
 * - 値段は、例題に通った他社のモデルのうち、stepBaseline が出せる物の、基準の実費が一番小さい物から出す。
 * - 掲載の契約は、次の月の 1 日より後に終わる物だけ残す。上乗せの率は EVE_STEP_SHADOW_MARKUP_BPS（PR #268 の定数）を使い、値段の行に写す。
 * - 最後に readShelfLedger に通す。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { stepBaseline, stepPrice, stepPriceNextMonth, type StepBucket } from './eve-step-price.ts';
import { EVE_SHELF_MAX_MS, SHELF_MONTH, readShelfLedger, shelfCandidates, shelfDateJst, type ShelfLedger, type ShelfLedgerExam, type ShelfLedgerPrice, type ShelfLedgerRow } from './eve-shelf-ledger.ts';
import type { ShelfExamRecord } from './eve-shelf-exam.ts';
import { EVE_STEP_SHADOW_MARKUP_BPS } from './eve-step-shadow.ts';

const DAY_MS = 86_400_000;
const BUCKETS: readonly StepBucket[] = ['S', 'M', 'L'];
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 月の締めが数える 1 件。PR #268 の表 eve_step_shadow の 1 行から作る。 */
export type ShelfMonthSample = { stepRef: string; modelRef: string; bucket: StepBucket | null; costMilliYen: number; accepted: boolean | null; finishedOn: string; durationMs?: number };

const text = (value: unknown, max: number) => (typeof value === 'string' && value.length >= 1 && value.length <= max ? value : null);
/** 表 eve_step_shadow から書き出した 1 行を読む。step_ref・model_ref・cost_milli_yen のどれかが無い行と、形の合わない行は null（投げない）。 */
export function shelfMonthSample(row: unknown): ShelfMonthSample | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  const stepRef = text(r.step_ref, 64), modelRef = text(r.model_ref, 200);
  const cost = r.cost_milli_yen, created = r.created_at;
  if (!stepRef || !modelRef || typeof cost !== 'number' || !Number.isSafeInteger(cost) || cost < 0) return null;
  if (typeof created !== 'number' || !Number.isFinite(created) || created < 0) return null;
  const bucket = r.bucket === null || r.bucket === undefined ? null : r.bucket;
  if (bucket !== null && !BUCKETS.includes(bucket as StepBucket)) return null;
  const accepted = r.accepted === 1 || r.accepted === true ? true : r.accepted === 0 || r.accepted === false ? false : r.accepted === null || r.accepted === undefined ? null : undefined;
  if (accepted === undefined) return null;
  return { stepRef, modelRef, bucket: bucket as StepBucket | null, costMilliYen: cost, accepted, finishedOn: shelfDateJst(created) };
}

/**
 * 表 eve_build_results から書き出した 1 行（drizzle/0103）を読む。工程か実費の無い行・端末の行・形の合わない行は null（投げない）。
 * 段（bucket）は入力の量で決まり、この表に無いので null。品質・実費・時間の数には入り、値段の計算には入らない。
 */
export function shelfBuildSample(row: unknown): ShelfMonthSample | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  if (r.place !== 'cloud' || (r.passed !== 0 && r.passed !== 1)) return null;
  const sample = shelfMonthSample({ step_ref: r.step_ref, model_ref: r.model_ref, cost_milli_yen: r.cost_milli_yen, accepted: r.passed, created_at: r.recorded_at });
  const duration = r.duration_ms;
  return sample && typeof duration === 'number' && Number.isSafeInteger(duration) && duration >= 0 && duration <= EVE_SHELF_MAX_MS ? { ...sample, durationMs: duration } : sample;
}

/** まん中の値（偶数の時は、低い方と高い方の平均の切り捨て）。1 件も無ければ 0。 */
function medianMs(samples: readonly ShelfMonthSample[]): number {
  const values = samples.flatMap((s) => (s.durationMs === undefined ? [] : [s.durationMs])).sort((a, b) => a - b);
  if (!values.length) return 0;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : Math.floor((values[middle - 1] + values[middle]) / 2);
}

/** 30 日の窓（toMonth の 1 日の 30 日前から、前の日まで）。UTC の日付で数える。 */
export function shelfMonthWindow(toMonth: string): { from: string; to: string } {
  const [y, m] = toMonth.split('-').map(Number);
  const first = Date.UTC(y, m - 1, 1);
  return { from: utcDate(first - 30 * DAY_MS), to: utcDate(first - DAY_MS) };
}

export function closeShelfMonth(input: {
  previous: ShelfLedger; toMonth: string;
  examSets: { id: string; stepRef: string; sha256: string }[];
  records: { record: ShelfExamRecord; sha256: string }[];
  samples: ShelfMonthSample[];
}): ShelfLedger {
  const { previous, toMonth } = input;
  if (typeof toMonth !== 'string' || !SHELF_MONTH.test(toMonth)) throw new NoahAgentError('締める先の月は YYYY-MM にしてください。');
  if (!(toMonth > previous.month)) throw new NoahAgentError(`締める先の月（${toMonth}）は、前の台帳の月（${previous.month}）より後にしてください。`);
  const firstDay = `${toMonth}-01`;
  const window = shelfMonthWindow(toMonth);
  // 検収の結果がある件だけ（決め 5）。
  const inWindow = input.samples.filter((s) => s.accepted !== null && s.finishedOn >= window.from && s.finishedOn <= window.to);

  // 1. 工程。例題の組の hash は、今の例題の組から。
  const steps = previous.steps.map((step) => {
    const set = input.examSets.find((e) => e.id === step.examSet);
    if (!set) throw new NoahAgentError(`工程「${step.stepRef}」の例題の組「${step.examSet}」がありません。`);
    if (set.stepRef !== step.stepRef) throw new NoahAgentError(`例題の組「${set.id}」の工程が「${step.stepRef}」と違います。`);
    return { ...step, examSetSha256: set.sha256 };
  });

  // 2・3. 行の exam と、30 日の数。
  const rows = previous.rows.map((row): ShelfLedgerRow => {
    const step = steps.find((s) => s.stepRef === row.stepRef)!;
    const matching = input.records
      .filter(({ record }) => record.examSet === step.examSet && record.examSetSha256 === step.examSetSha256 && record.modelRef === row.modelRef && record.place === row.place)
      .sort((a, b) => compare(b.record.measuredOn, a.record.measuredOn) || compare(b.sha256, a.sha256));
    const newest = matching[0];
    const exam: ShelfLedgerExam | null = newest ? {
      examSet: newest.record.examSet, examSetSha256: newest.record.examSetSha256, recordSha256: newest.sha256, measuredOn: newest.record.measuredOn,
      passed: newest.record.passed, total: newest.record.total, medianMs: newest.record.medianMs, costMilliYen: newest.record.costMilliYen,
    } : null;
    if (row.place !== 'cloud') return { ...row, exam };
    const mine = inWindow.filter((s) => s.stepRef === row.stepRef && s.modelRef === row.modelRef);
    return {
      ...row, exam,
      attempts30d: mine.length,
      accepted30d: mine.filter((s) => s.accepted === true).length,
      costMilliYen30d: mine.reduce((sum, s) => sum + s.costMilliYen, 0),
      // 時間は、作り終えた成績の行（eve_build_results）だけが持つ。1 件も無ければ 0 で、候補の時間は例題の時間で決まる（shelfCandidates）。
      medianMs30d: medianMs(mine),
    };
  });

  // 4. 値段。
  const draft: ShelfLedger = { ...previous, month: toMonth, steps, rows, sponsors: [], prices: [] };
  const prices: ShelfLedgerPrice[] = [];
  for (const step of steps) {
    const passedProviders = shelfCandidates(draft, step.stepRef, 'cloud', firstDay).filter((c) => c.examPassed && c.ownerKind === 'provider');
    for (const bucket of BUCKETS) {
      let best: { modelRef: string; baselineMilliYen: number; accepted: number; attempts: number } | null = null;
      for (const candidate of passedProviders) {
        const samples = inWindow
          .filter((s) => s.stepRef === step.stepRef && s.bucket === bucket && s.modelRef === candidate.modelRef)
          .map((s) => ({ costMilliYen: s.costMilliYen, accepted: s.accepted === true }));
        const baseline = stepBaseline(samples);
        if (!baseline) continue;
        if (!best || baseline.baselineMilliYen < best.baselineMilliYen || (baseline.baselineMilliYen === best.baselineMilliYen && candidate.modelRef < best.modelRef)) {
          best = { modelRef: candidate.modelRef, ...baseline };
        }
      }
      if (!best) continue;
      const before = previous.prices.find((p) => p.stepRef === step.stepRef && p.bucket === bucket);
      prices.push({
        stepRef: step.stepRef, bucket, baselineModelRef: best.modelRef, baselineMilliYen: best.baselineMilliYen,
        accepted: best.accepted, attempts: best.attempts,
        markupBps: EVE_STEP_SHADOW_MARKUP_BPS,
        priceMilliYen: stepPriceNextMonth(before ? before.priceMilliYen : null, stepPrice(best.baselineMilliYen, EVE_STEP_SHADOW_MARKUP_BPS)),
      });
    }
  }

  // 5. 掲載の契約。次の月の 1 日より後に終わる物だけ。
  const sponsors = previous.sponsors.filter((s) => s.endsOn > firstDay);
  return readShelfLedger({ ...draft, sponsors, prices });
}
