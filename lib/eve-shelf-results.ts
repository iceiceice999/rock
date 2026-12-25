/**
 * Eve のモデルの棚: 例題で確かめた結果を、モデルごとに並べる（W-eve-model-shelf-6、R-eve-model-shelf-07）。
 *
 * - 通信も保存もしない純関数。時刻も読まない（日付は引数で受け取る）。
 * - 並びは、合格の数（多い順）→ 例題 1 問あたりの費用（安い順。分からない物は後ろ）→ 名前。
 *   掲載の段は、並べる時に見ない（お金で順位は変えない）。掲載枠の札を付けるだけ。
 * - 例題の組が今の物と違う古い記録は、shelfCandidates と同じく、測っていない物として扱う。
 * - 今の例題で測ったモデルが 1 つも無い間は、画面へ何も渡さない（eveShelfMeasuredResults。W-eve-model-shelf-2 の数字が入るまで、一覧を出さない）。
 * - 費用・掲載の段・入金の記録の番号は、返さない（この結果は、利用者の画面へ渡す）。
 */
import { shelfSponsorTier, type ShelfLedger, type ShelfLedgerExam, type ShelfPlace } from './eve-shelf-ledger.ts';

/** exam が null の工程は、まだ測っていない。 */
export type EveShelfResultStep = { stepRef: string; nameJa: string; exam: { passed: number; total: number; measuredOn: string } | null };
export type EveShelfResult = {
  modelRef: string; place: ShelfPlace;
  /** その日に有効な掲載の契約が、提供元にある。 */
  sponsored: boolean;
  /** 今の例題で測った工程が 1 つ以上ある。 */
  measured: boolean;
  passed: number; total: number;
  /** 棚に行がある工程だけ。順は、台帳の steps の順。 */
  steps: EveShelfResultStep[];
};

/** 例題 1 問あたりの費用。1 つでも費用の分からない工程があれば null。 */
function costPerQuestion(exams: readonly ShelfLedgerExam[]): number | null {
  let cost = 0, total = 0;
  for (const exam of exams) {
    if (exam.costMilliYen === null) return null;
    cost += exam.costMilliYen;
    total += exam.total;
  }
  return total > 0 ? cost / total : null;
}
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function eveShelfResults(ledger: ShelfLedger, onDate: string): EveShelfResult[] {
  const models = new Map<string, { modelRef: string; place: ShelfPlace }>();
  for (const { modelRef, place } of ledger.rows) models.set(JSON.stringify([modelRef, place]), { modelRef, place });
  return [...models.values()].map(({ modelRef, place }) => {
    const rows = ledger.rows.filter((row) => row.modelRef === modelRef && row.place === place);
    const exams: ShelfLedgerExam[] = [];
    const steps = ledger.steps.flatMap((step): EveShelfResultStep[] => {
      const row = rows.find((r) => r.stepRef === step.stepRef);
      if (!row) return [];
      const exam = row.exam !== null && row.exam.examSetSha256 === step.examSetSha256 ? row.exam : null;
      if (exam) exams.push(exam);
      return [{ stepRef: step.stepRef, nameJa: step.nameJa, exam: exam && { passed: exam.passed, total: exam.total, measuredOn: exam.measuredOn } }];
    });
    const result: EveShelfResult = {
      modelRef, place,
      sponsored: rows.some((row) => row.ownerKind === 'provider' && shelfSponsorTier(ledger, row.providerRef, onDate) > 0),
      measured: exams.length > 0,
      passed: exams.reduce((sum, exam) => sum + exam.passed, 0),
      total: exams.reduce((sum, exam) => sum + exam.total, 0),
      steps,
    };
    return { result, cost: costPerQuestion(exams) };
  }).sort((a, b) => {
    if (a.result.measured !== b.result.measured) return a.result.measured ? -1 : 1;
    if (a.result.passed !== b.result.passed) return b.result.passed - a.result.passed;
    if (a.cost !== b.cost) return a.cost === null ? 1 : b.cost === null ? -1 : a.cost - b.cost;
    return byText(a.result.modelRef, b.result.modelRef) || byText(a.result.place, b.result.place);
  }).map(({ result }) => result);
}

/** 画面へ渡す結果。測ったモデルが 1 つも無い間は undefined（一覧そのものを出さない）。1 つでもあれば、測っていないモデルも並べる。 */
export function eveShelfMeasuredResults(ledger: ShelfLedger, onDate: string): EveShelfResult[] | undefined {
  const results = eveShelfResults(ledger, onDate);
  return results.some((result) => result.measured) ? results : undefined;
}
