/**
 * 仕事の記録（work_jobs の payload）の 1 つの欄 eveLearning に、学習の入口の判定に要る印を書く（W-eve-own-llm-data-1）。
 *
 * - 工程の種類（stepRef）と検収の結果（jev.accepted が acceptedByJev、jev.evaluationVersion が evaluationVersion の元）の欄は、この 1 組だけ（R-eve-own-llm-data-01）。
 *   学習の判定と、モデルの棚の影の計算は、payload.eveLearning の同じ欄を読む。別の欄を作らない。
 * - 通信も保存もしない、純粋な関数。元の仕事は書き換えず、新しい object を返す。保存は呼ぶ側がする。
 * - 形の違う値は書かない。前の印があれば、その欄を消す（古い印を、新しい値の代わりに残さない）。
 * - 読む所は lib/eve-learning-record.ts の learningRecordFromWork。印が無い欄は、そこで「読めない」になる。
 */
import { eveChatWorkloads } from './eve-chat.ts';
import { EVE_LEARNING_STEPS } from './eve-learning-contract.ts';
import { EVE_LEARNING_LIMITS, type LearningRecord } from './eve-learning-gate.ts';
import { jevTrialVerdict } from './jev-trial.ts';

/** 検収の式の版（evaluationVersion）。lib/jev-trial.ts の読み方を変えたら、版も変える。 */
export const EVE_LEARNING_JEV_VERSION = 'jev-trial/1';
/** 合格条件の写しの長さの上限（候補）。設計の側の上限は 300 字（lib/eve-chat.ts）。超えた物は写さない（未検収になる）。 */
const ACCEPTANCE_MAX = 2_000;

/** 覚える操作の番号の数の上限（候補）。超えたら数えるのをやめ、数を「読めない」に倒す（少ない数を正しい数として残さない）。 */
export const EVE_LEARNING_OPERATION_LIMIT = 100;

/** 操作の番号の一覧。回数は operations の長さ。lost がある時は、数え切れていない（読む時は「読めない」）。 */
export type LearningCounter = { operations: string[]; lost?: true };
export type EveLearningMarks = {
  /** Eve の設計が持つ工程の種類。学習の対象でない工程（統合・計画）も書く。 */
  stepRef?: string;
  /** 頼んだ時の合格条件の写し。後から設計を直しても、前の仕事の検収は変わらない。 */
  acceptance?: string;
  shelf?: LearningRecord['shelf'];
  kind?: string;
  modelId?: string;
  /** Jev の検収の結果。2 つの欄は必ず一緒に書く。無ければ未検収。 */
  jev?: { accepted: boolean; evaluationVersion: string };
  fixes?: LearningCounter;
  reRequests?: LearningCounter;
};
export type WithLearningMarks<T> = T & { eveLearning?: EveLearningMarks };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const SHELVES: readonly LearningRecord['shelf'][] = ['earn', 'education', 'living'];
const KIND = /^[a-z0-9][a-z0-9-]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 文字は 32（空白）以上で、127 を除く。制御文字を入れない（lib/eve-learning-gate.ts の読み取りと同じ）。
function hasControl(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}
const plain = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max && !hasControl(value);

const STEP_REFS: readonly string[] = [...new Set<string>([...eveChatWorkloads, ...EVE_LEARNING_STEPS.map(step => step.ref)])];
const stepRefOf = (value: unknown) => STEP_REFS.find(ref => ref === value);
const acceptanceOf = (value: unknown) => typeof value === 'string' && value.trim() && value.length <= ACCEPTANCE_MAX ? value : undefined;
const shelfOf = (value: unknown) => SHELVES.find(shelf => shelf === value);
const kindOf = (value: unknown) => typeof value === 'string' && KIND.test(value) ? value : undefined;
const modelOf = (value: unknown) => plain(value, 200) ? value : undefined;
function jevOf(value: unknown): EveLearningMarks['jev'] {
  return object(value) && typeof value.accepted === 'boolean' && plain(value.evaluationVersion, EVE_LEARNING_LIMITS.evaluationVersion)
    ? { accepted: value.accepted, evaluationVersion: value.evaluationVersion } : undefined;
}
function counterOf(value: unknown): LearningCounter | undefined {
  if (!object(value) || !Array.isArray(value.operations) || value.operations.length > EVE_LEARNING_OPERATION_LIMIT) return undefined;
  const operations: unknown[] = value.operations;
  if (!operations.every((id): id is string => typeof id === 'string' && UUID.test(id)) || new Set(operations).size !== operations.length) return undefined;
  return { operations: [...operations], ...(value.lost === undefined ? {} : { lost: true as const }) };
}

/** 仕事に書いてある印を読む。形の違う印は、無い物として扱う。 */
export function readLearningMarks(job: unknown): EveLearningMarks {
  const raw: Record<string, unknown> = object(job) && object(job.eveLearning) ? job.eveLearning : {};
  return compact({
    stepRef: stepRefOf(raw.stepRef), acceptance: acceptanceOf(raw.acceptance), shelf: shelfOf(raw.shelf), kind: kindOf(raw.kind), modelId: modelOf(raw.modelId),
    jev: jevOf(raw.jev), fixes: counterOf(raw.fixes), reRequests: counterOf(raw.reRequests),
  });
}
function compact(marks: EveLearningMarks): EveLearningMarks {
  return Object.fromEntries(Object.entries(marks).filter(([, value]) => value !== undefined)) as EveLearningMarks;
}
function mark<T extends object>(job: T, change: EveLearningMarks): WithLearningMarks<T> {
  const before: EveLearningMarks | undefined = (job as { eveLearning?: EveLearningMarks }).eveLearning;
  const eveLearning = compact({ ...(object(before) ? before : {}), ...change });
  // 書く印が 1 つも無い仕事には、欄を足さない。
  return before === undefined && !Object.keys(eveLearning).length ? job as WithLearningMarks<T> : { ...job, eveLearning };
}

/**
 * 工程・棚・仕事の種類。Eve の設計が持つ値だけを渡す（文から推し量った値を渡さない）。
 * 設計に無い欄は渡さない（その欄は「読めない」のまま）。学習の対象の 3 つに絞るのは、読む側（lib/eve-learning-record.ts）。
 */
export function stampLearningStep<T extends object>(job: T, step: { stepRef?: unknown; acceptance?: unknown; shelf?: unknown; kind?: unknown }): WithLearningMarks<T> {
  return mark(job, { stepRef: stepRefOf(step.stepRef), acceptance: acceptanceOf(step.acceptance), shelf: shelfOf(step.shelf), kind: kindOf(step.kind) });
}
/** 実行したモデルの番号をそのまま書く。無検閲かどうかは、読む時に lib/noah-model-catalog.mjs と照らす。 */
export function stampLearningModel<T extends object>(job: T, modelId: unknown): WithLearningMarks<T> {
  return mark(job, { modelId: modelOf(modelId) });
}
/** Jev の検収の結果だけ。自動の検査・AMC の受入・本人の「受け取った」を渡さない（AGENTS.md §7）。 */
export function stampLearningJevVerdict<T extends object>(job: T, verdict: { accepted: unknown; evaluationVersion: unknown }): WithLearningMarks<T> {
  return mark(job, { jev: jevOf(verdict) });
}
/**
 * 終わった仕事を Jev の式（lib/jev-trial.ts）で検収して、結果を書く。呼ぶのは、仕事が終わった時の 1 回だけ。
 * - 合格条件は、頼んだ時の写し（acceptance）だけを使う。returned は成果の文を、failed は「何も届かなかった」として空の文を当てる。
 * - 写しが無い・機械で読めない条件がある・止めた・結果が分からない時は、欄を書かない（未検収）。「返った」だけの件を合格にしない。
 */
export function judgeLearningWork<T extends object>(job: T, outcome: { state: string; text?: string }): WithLearningMarks<T> {
  const { acceptance } = readLearningMarks(job);
  if (acceptance === undefined || !['returned', 'failed'].includes(outcome.state)) return job as WithLearningMarks<T>;
  const { verdict } = jevTrialVerdict(acceptance, outcome.state === 'returned' ? outcome.text ?? '' : '');
  return verdict === 'unknown' ? job as WithLearningMarks<T>
    : stampLearningJevVerdict(job, { accepted: verdict === 'pass', evaluationVersion: EVE_LEARNING_JEV_VERSION });
}

/**
 * 手直しと再依頼を数え始める（どちらも 0 回から）。仕事を作る時に 1 回だけ、手直しと再依頼の両方を必ず数える道筋で呼ぶ。
 * 数え始めていない仕事は、起きなかったのか数えていないのかが分からないので「読めない」。0 回と言えるのは、ここを通した仕事だけ。
 */
export function startLearningCounts<T extends object>(job: T): WithLearningMarks<T> {
  const raw = (job as { eveLearning?: EveLearningMarks }).eveLearning;
  return mark(job, { fixes: raw?.fixes ?? { operations: [] }, reRequests: raw?.reRequests ?? { operations: [] } });
}
/** 本人の手直し 1 回。operationId は操作の番号（UUID）。同じ番号の再送では増えない。 */
export function countLearningFix<T extends object>(job: T, operationId: unknown): WithLearningMarks<T> {
  return count(job, 'fixes', operationId);
}
/** 同じ依頼の再依頼 1 回。数え方は手直しと同じ。 */
export function countLearningReRequest<T extends object>(job: T, operationId: unknown): WithLearningMarks<T> {
  return count(job, 'reRequests', operationId);
}
function count<T extends object>(job: T, field: 'fixes' | 'reRequests', operationId: unknown): WithLearningMarks<T> {
  const counter = readLearningMarks(job)[field];
  const write = (value: LearningCounter) => mark(job, field === 'fixes' ? { fixes: value } : { reRequests: value });
  const id = typeof operationId === 'string' ? operationId.toLowerCase() : '';
  if (counter && UUID.test(id)) {
    if (counter.lost || counter.operations.includes(id)) return job as WithLearningMarks<T>;
    if (counter.operations.length < EVE_LEARNING_OPERATION_LIMIT) return write({ operations: [...counter.operations, id] });
  }
  // 数え始めていない・番号の形が違う・上限を超えた: 正しい回数が分からないので、数え切れていない印を残す。
  return write({ operations: counter?.operations ?? [], lost: true });
}
/** 数えた回数。数え始めていない・数え切れていない時は undefined（読めない）。 */
export function learningCount(counter: LearningCounter | undefined): number | undefined {
  return counter && !counter.lost ? counter.operations.length : undefined;
}
