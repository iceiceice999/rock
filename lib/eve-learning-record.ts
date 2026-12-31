/**
 * 仕事の記録（work_jobs の payload）から、学習の入口の記録（LearningRecord）を組み立てる（task 248・W-eve-own-llm-data-1）。
 *
 * - 通信も保存もしない、純粋な関数。
 * - 仕事の記録に元が無い欄は、勝手に 0・false・true を入れない。「読めない」として、足りない欄の名前を返す。
 *   読めない記録は decideLearning に渡さない（設計書 3.3「分からない時は、通さない」）。
 * - 欄ごとの元（どこから読むか、読めない理由）は EVE_LEARNING_FIELD_SOURCES に 1 か所でまとめる。
 * - 印（payload.eveLearning）を書く関数は lib/eve-learning-work.ts。
 * - 今のコードでは、どの仕事も記録にならない。次の食い違いがあるため（2026-12-25 にコードで確かめた）:
 *   ① 工程の印を書くのは、クラウドの仕事（noahRemote）だけ。完了の時刻と本文を読むのは、端末の実行（noahExecution）だけ。両方がそろう仕事が無い。
 *   ② 端末の実行の仕事は、結果が返ると status が review になり、completed にする所が無い（ここで not-finished になる）。
 *   ③ クラウドのモデルは lib/noah-model-catalog.mjs の一覧に無いので、modelUnfiltered が読めない。
 */
import { EVE_LEARNING_STEPS } from './eve-learning-contract.ts';
import { readLearningRecord, type LearningRecord } from './eve-learning-gate.ts';
import { learningCount, readLearningMarks } from './eve-learning-work.ts';
import { noahModel } from './noah-model-catalog.mjs';

export type LearningField = keyof LearningRecord;

/** Spider の、氏名・連絡先などを消す検査の結果。textSha256 は消した後の本文の hash（検査が途中で止まった時は null）。 */
export type LearningInspection = { spiderFindings: number; spiderComplete: boolean; textSha256: string | null };

/**
 * 欄ごとの元。
 * source: 印が無くても、終わった仕事の記録そのものから読める元。null の欄は、印か検査の結果が無い限り読めない。
 * reason: 読めない理由・今の限界。
 * from: source が null の欄を読む所（印 payload.eveLearning か、learningRecordFromWork の 3 つ目の引数）。
 */
export const EVE_LEARNING_FIELD_SOURCES: Readonly<Record<LearningField, { source: string | null; from?: string; reason?: string }>> = Object.freeze({
  workId: { source: 'work_jobs.id（UUID の 36 文字の時だけ）' },
  ownerScope: { source: 'work_jobs.user_id から ownerScopeFor で作る' },
  completedAt: { source: 'payload.noahExecution.completedAt（state=returned、ミリ秒の整数の時だけ）', reason: '端末の実行（noahExecution）だけが持つ。クラウドの仕事（noahRemote）からは読まない。端末の実行の仕事は、結果が返ると status が review で止まり、completed にならないので、今は記録にならない' },
  stepRef: { source: null, from: 'payload.eveLearning.stepRef', reason: '印は、自分の Agent のクラウドの仕事を作る時に、Eve の設計の workload を写す（lib/noah-cloud-api.ts）。学習の対象の 3 つの工程のほかは、読めない。その仕事は noahRemote で、completedAt と本文の元の noahExecution を持たない。ほかの仕事は、工程の種類を持たない' },
  shelf: { source: null, from: 'payload.eveLearning.shelf', reason: '印を書く所がまだ無い。Eve の設計が、棚（稼ぐ・学ぶ・暮らし）を持たない' },
  kind: { source: null, from: 'payload.eveLearning.kind', reason: '印を書く所がまだ無い。Eve の設計が、仕事の種類（健康の記録・顧客対応など）を持たない。templateId は種類の代わりにならない' },
  acceptedByJev: { source: null, from: 'payload.eveLearning.jev.accepted', reason: '印は、自分の Agent のクラウドの仕事が終わった時に、頼んだ時の合格条件を Jev の式（lib/jev-trial.ts）で読めた時だけ書く（lib/noah-cloud-api.ts）。読めない条件は未検収のまま。noahExecution の仕事には付かない（verification は host_observed_unverified のまま。amcGoal の受入は Jev の検収ではない）。noahPackageRun.inspection は、評価の版が無く、複数の工程の束の照合なので写さない' },
  evaluationVersion: { source: null, from: 'payload.eveLearning.jev.evaluationVersion', reason: 'acceptedByJev と必ず一緒に書く。片方だけの印は、両方とも読めない' },
  fixCount: { source: null, from: 'payload.eveLearning.fixes（操作の番号の数）', reason: '数える所がまだ無い。本人の手直しの操作が、この仕事に無い（eveTool.repairCount は自動の直しの回数で、手直しとは別）' },
  reRequestCount: { source: null, from: 'payload.eveLearning.reRequests（操作の番号の数）', reason: '数える所がまだ無い。頼み直しは別の仕事になり、元の仕事の番号を持たない' },
  spiderFindings: { source: null, from: '引数 inspection.spiderFindings', reason: '検査の結果を渡された時だけ読める' },
  spiderComplete: { source: null, from: '引数 inspection.spiderComplete', reason: '検査の結果を渡された時だけ読める' },
  modelUnfiltered: { source: null, from: 'payload.eveLearning.modelId を lib/noah-model-catalog.mjs と照らす', reason: '印は、モデルを呼んで結果が返った実行にだけ書く（lib/noah-execution.ts・lib/noah-cloud-api.ts）。一覧に無いモデルは読めない。クラウドのモデル（@cf/…）は一覧に無いので、クラウドの仕事では今は読めない' },
  textSha256: { source: null, from: '引数 inspection.textSha256', reason: '検査が最後まで終わった時だけ読める（消す前の本文の hash では代わりにならない）' },
});

export type LearningRecordFromWork =
  | { state: 'record'; record: LearningRecord }
  | { state: 'unreadable'; missing: LearningField[] }
  | { state: 'not-finished' };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
/** 判定時と本文を置く直前に、表の行と同じ仕事で、検収済みのままかを確かめる。 */
export function matchesCompletedLearningWork(job: unknown, workId: string): boolean {
  return object(job) && job.id === workId && job.status === 'completed';
}

// クラウドの検収と端末の本文を混ぜない。両方を含む仕事も保留する。
export function unsupportedLearningSource(job: unknown): 'cloudOnly' | 'mixedExecutions' | null {
  if (!object(job) || job.noahRemote == null) return null;
  return job.noahExecution == null ? 'cloudOnly' : 'mixedExecutions';
}

const FIELDS = Object.keys(EVE_LEARNING_FIELD_SOURCES) as LearningField[];

/**
 * 仕事の記録を読む。検収が終わっていない（status が completed でない）仕事は not-finished。
 * inspection は Spider の検査の結果。渡されなければ、検査の 3 つの欄は取れない。
 * 欄が 1 つでも取れなければ unreadable（足りない欄を全部並べる）。全部取れた時だけ、readLearningRecord で形を確かめて返す。
 */
export function learningRecordFromWork(job: unknown, ownerScope: string, inspection?: LearningInspection | null): LearningRecordFromWork {
  if (!object(job) || job.status !== 'completed') return { state: 'not-finished' };
  const execution = !unsupportedLearningSource(job) && object(job.noahExecution) ? job.noahExecution : null;
  const marks = readLearningMarks(job);
  const model = marks.modelId === undefined ? undefined : noahModel(marks.modelId);
  const values: Partial<Record<LearningField, unknown>> = {
    workId: typeof job.id === 'string' && job.id.length === 36 ? job.id : undefined,
    ownerScope,
    completedAt: execution && execution.state === 'returned' && Number.isSafeInteger(execution.completedAt) && Number(execution.completedAt) >= 0
      ? execution.completedAt : undefined,
    // 学習の対象の工程だけ。統合・計画の印は、影の計算のための物なので「読めない」。
    stepRef: EVE_LEARNING_STEPS.find(step => step.ref === marks.stepRef)?.ref,
    shelf: marks.shelf,
    kind: marks.kind,
    acceptedByJev: marks.jev?.accepted,
    evaluationVersion: marks.jev?.evaluationVersion,
    fixCount: learningCount(marks.fixes),
    reRequestCount: learningCount(marks.reRequests),
    // 一覧にあるモデルだけ。無検閲のモデルには、一覧に unfiltered: true がある。
    modelUnfiltered: model && 'unfiltered' in model ? model.unfiltered === true : model ? false : undefined,
    spiderFindings: Number.isSafeInteger(inspection?.spiderFindings) && Number(inspection?.spiderFindings) >= 0 ? inspection?.spiderFindings : undefined,
    spiderComplete: typeof inspection?.spiderComplete === 'boolean' ? inspection.spiderComplete : undefined,
    textSha256: typeof inspection?.textSha256 === 'string' && /^[0-9a-f]{64}$/.test(inspection.textSha256) ? inspection.textSha256 : undefined,
  };
  // 取れなかった欄に、ここで仮の値を入れない。
  const missing = FIELDS.filter(field => values[field] === undefined);
  if (missing.length) return { state: 'unreadable', missing };
  const record = readLearningRecord(values);
  return record ? { state: 'record', record } : { state: 'unreadable', missing: [] };
}

/** 学習の本文のつなぎ方: 依頼の見出し・依頼の文・成果の見出し・成果の文の順。並びを変えると、本文の hash も変わる。 */
export const EVE_LEARNING_TEXT_REQUEST = '【依頼】\n';
export const EVE_LEARNING_TEXT_RESULT = '\n\n【成果】\n';

/**
 * 学習の本文にする文（氏名・連絡先などを消す前）。本人の依頼の文は noahExecution.prompt、返った成果の文は noahExecution.result.text。
 * completedAt と同じ実行だけを読む。正常に終わっていない・どちらかの文が無い時は null。成果のファイルの中身は入れない。
 */
export function learningTextFromWork(job: unknown): string | null {
  const execution = object(job) && !unsupportedLearningSource(job) && object(job.noahExecution) ? job.noahExecution : null;
  const result = execution?.state === 'returned' && object(execution.result) && execution.result.exitCode === 0 ? execution.result : null;
  if (!execution || !result || typeof execution.prompt !== 'string' || typeof result.text !== 'string') return null;
  if (!execution.prompt.trim() || !result.text.trim()) return null;
  return EVE_LEARNING_TEXT_REQUEST + execution.prompt + EVE_LEARNING_TEXT_RESULT + result.text;
}
