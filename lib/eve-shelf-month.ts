/**
 * Eve のモデルの棚の月の締め（task 247。設計: docs/noah/model-shelf-wiring-20261211.md の 6 章）。
 *
 * 前の月の棚の台帳から、次の月の棚の台帳を作る純関数。時刻も乱数も読まない。同じ入力なら同じ台帳。
 * - 工程はそのまま。例題の組の hash は、今の例題の組から計算し直した物を受け取る。
 * - 行の exam は、今の例題の組の hash と合う測定の記録のうち、一番新しい物の写し。無ければ null。
 * - 行の 30 日の数は、仕事の記録（影の計算の 1 件）から数え直す。検収に通った件数は accepted === true の件だけ。
 * - 値段は、例題に通った他社のモデルのうち、stepBaseline が出せる物の、基準の実費が一番小さい物から出す。
 * - 掲載の契約は、次の月の 1 日より後に終わる物だけ残す。上乗せの率とドルの円は、前の月のまま（変えるのは本人）。
 * - 最後に readShelfLedger に通す。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { stepBaseline, stepPrice, stepPriceNextMonth, type StepBucket } from './eve-step-price.ts';
import { EVE_SHELF_MAX_MS, SHELF_MONTH, readShelfLedger, shelfCandidates, type ShelfLedger, type ShelfLedgerExam, type ShelfLedgerPrice, type ShelfLedgerRow } from './eve-shelf-ledger.ts';
import { shelfLowerMedian, type ShelfExamRecord } from './eve-shelf-exam.ts';
import type { ShelfJobSample } from './eve-shelf-shadow.ts';

const DAY_MS = 86_400_000;
const BUCKETS: readonly StepBucket[] = ['S', 'M', 'L'];
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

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
  samples: ShelfJobSample[];
}): ShelfLedger {
  const { previous, toMonth } = input;
  if (typeof toMonth !== 'string' || !SHELF_MONTH.test(toMonth)) throw new NoahAgentError('締める先の月は YYYY-MM にしてください。');
  if (!(toMonth > previous.month)) throw new NoahAgentError(`締める先の月（${toMonth}）は、前の台帳の月（${previous.month}）より後にしてください。`);
  const firstDay = `${toMonth}-01`;
  const window = shelfMonthWindow(toMonth);
  const inWindow = input.samples.filter((s) => s.finishedOn >= window.from && s.finishedOn <= window.to);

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
    const times = mine.flatMap((s) => (s.activeMs === null ? [] : [s.activeMs]));
    return {
      ...row, exam,
      attempts30d: mine.length,
      accepted30d: mine.filter((s) => s.accepted === true).length,
      costMilliYen30d: mine.reduce((sum, s) => sum + s.costMilliYen, 0),
      // クラウドの 1 件は 240 秒までなので、上限（1 時間）に当たる事は無い。念のため上限に収める。
      medianMs30d: Math.min(EVE_SHELF_MAX_MS, shelfLowerMedian(times)),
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
        priceMilliYen: stepPriceNextMonth(before ? before.priceMilliYen : null, stepPrice(best.baselineMilliYen, previous.markupBps)),
      });
    }
  }

  // 5. 掲載の契約。次の月の 1 日より後に終わる物だけ。
  const sponsors = previous.sponsors.filter((s) => s.endsOn > firstDay);
  return readShelfLedger({ ...draft, sponsors, prices });
}
