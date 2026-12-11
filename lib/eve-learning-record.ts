/**
 * 仕事の記録（work_jobs の payload）から、学習の入口の記録（LearningRecord）を組み立てる（task 248）。
 *
 * - 通信も保存もしない、純粋な関数。
 * - 今の仕事の記録に元が無い欄は、勝手に 0・false・true を入れない。「読めない」として、足りない欄の名前を返す。
 *   読めない記録は decideLearning に渡さない（設計書 3.3「分からない時は、通さない」）。
 * - 欄ごとの元（どこから読むか、読めない理由）は EVE_LEARNING_FIELD_SOURCES に 1 か所でまとめる。
 *   後の段で元ができたら、その欄の読み方だけを足す。
 */
import { readLearningRecord, type LearningRecord } from './eve-learning-gate.ts';

export type LearningField = keyof LearningRecord;

/** 欄ごとの元。source が null の欄は、今の仕事の記録から取れない（reason に理由）。 */
export const EVE_LEARNING_FIELD_SOURCES: Readonly<Record<LearningField, { source: string | null; reason?: string }>> = Object.freeze({
  workId: { source: 'work_jobs.id（UUID の 36 文字の時だけ）' },
  ownerScope: { source: 'work_jobs.user_id から ownerScopeFor で作る' },
  completedAt: { source: 'payload.noahExecution.completedAt（state=returned、ミリ秒の整数の時だけ）' },
  stepRef: { source: null, reason: '仕事の記録に、工程（抽出・分類・形を整える）の印が無い' },
  shelf: { source: null, reason: '仕事の記録に、棚（稼ぐ・学ぶ・暮らし）の印が無い' },
  kind: { source: null, reason: '仕事の記録に、仕事の種類（健康の記録・顧客対応など）の印が無い。templateId は種類の代わりにならない' },
  acceptedByJev: { source: null, reason: 'Jev の検収の結果が仕事の記録に残らない（noahExecution.verification は host_observed_unverified のまま。amcGoal の受入は Jev の検収ではない）' },
  evaluationVersion: { source: null, reason: 'Jev の評価の版が仕事の記録に残らない' },
  fixCount: { source: null, reason: '本人の手直しの回数を数える所が無い（eveTool.repairCount は自動の直しの回数で、手直しとは別）' },
  reRequestCount: { source: null, reason: '同じ依頼の再依頼を数える所が無い' },
  spiderFindings: { source: null, reason: 'Spider の、氏名・連絡先などを消す検査がまだ無い' },
  spiderComplete: { source: null, reason: 'Spider の、氏名・連絡先などを消す検査がまだ無い' },
  modelUnfiltered: { source: null, reason: '実行したモデルが無検閲かどうかの記録が無い' },
  textSha256: { source: null, reason: '消した後の本文が無いので、その hash も無い（消す前の本文の hash では代わりにならない）' },
});

export type LearningRecordFromWork =
  | { state: 'record'; record: LearningRecord }
  | { state: 'unreadable'; missing: LearningField[] }
  | { state: 'not-finished' };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const FIELDS = Object.keys(EVE_LEARNING_FIELD_SOURCES) as LearningField[];

/**
 * 仕事の記録を読む。検収が終わっていない（status が completed でない）仕事は not-finished。
 * 欄が 1 つでも取れなければ unreadable（足りない欄を全部並べる）。全部取れた時だけ、readLearningRecord で形を確かめて返す。
 */
export function learningRecordFromWork(job: unknown, ownerScope: string): LearningRecordFromWork {
  if (!object(job) || job.status !== 'completed') return { state: 'not-finished' };
  const execution = object(job.noahExecution) ? job.noahExecution : null;
  const values: Partial<Record<LearningField, unknown>> = {
    workId: typeof job.id === 'string' && job.id.length === 36 ? job.id : undefined,
    ownerScope,
    completedAt: execution && execution.state === 'returned' && Number.isSafeInteger(execution.completedAt) && Number(execution.completedAt) >= 0
      ? execution.completedAt : undefined,
  };
  // 元の無い欄（EVE_LEARNING_FIELD_SOURCES の source が null）は、ここで値を作らない。
  const missing = FIELDS.filter(field => values[field] === undefined);
  if (missing.length) return { state: 'unreadable', missing };
  const record = readLearningRecord(values);
  return record ? { state: 'record', record } : { state: 'unreadable', missing: [] };
}
