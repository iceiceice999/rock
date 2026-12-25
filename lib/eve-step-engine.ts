/**
 * Web の設計案の手順 1 つずつに、仕事の種類・モデル・理由を付ける（W-eve-engine-router-4・7。R-eve-engine-router-01・07）。
 *
 * 計算だけ。通信も保存もしない。時刻も乱数も読まない。同じ入力なら、必ず同じ答え。
 * モデルの名前は、ここに書かない。候補は、呼ぶ側が表（lib/eve-build-model-select.ts など）から渡す。
 *
 * 選ぶ順:
 * 1. 本人がモデルを選んでいれば、それを使う（理由は「本人が選んだ」）。
 * 2. モデルの棚が選んだ結果があれば、それを使う。掲載枠で先にした時は、理由に「掲載枠」と必ず出す（R-eve-model-shelf-04）。
 *    棚の選ぶ順と柵（lib/eve-model-shelf.ts）は、ここで作り直さない。結果を受け取るだけ。
 * 3. 例題に通ったモデルがあれば、その中で、使う計算が一番少ない物（同じ量なら、決めた順で先の物）。
 * 4. 測った数字が無いモデルしか無ければ、決めた順で先の物（理由は「決めた順」）。
 * 例題に通らなかったモデルは、どの段でも選ばない（測っていない物として選び直さない）。
 */
import { eveChatWorkload, eveChatWorkloads } from './eve-chat.ts';
import { CREW_WORK_LABEL, OPERATION_WORK, type CrewWork, type EveWebRole } from './eve-crew.ts';
import { engineReasonLine, type EngineReasonLine } from './eve-engine-reason.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { isNoahPersonalModel, noahCloudNeurons } from './noah-cloud-contract.ts';

/** Web の設計案の用途（lib/eve-chat.ts の 4 つ）。どれも操作の名前で、正本の仕事の種類に対応する。 */
export type EveStepOperation = typeof eveChatWorkloads[number];

/** 1 回の選択で見る候補の数の上限（候補）。超えた分は見ない。 */
export const EVE_STEP_CANDIDATES_MAX = 32;

export type EveStepExam = { passed: number; total: number; /** 例題で使った計算（測った数）。全部の候補にある時だけ、比べるのに使う。 */ compute?: number };
export type EveStepCandidate = {
  model: string;
  /** 使う計算の物差し（同じ字の数を入れて出した時の量。小さいほど少ない）。 */
  compute: number;
  /** 例題の結果。無い時は「測っていない」。 */
  exam?: EveStepExam | null;
};
export type EveStepEngine = {
  /** 選んだモデル。選べなかった時は null。 */
  model: string | null;
  reason: EngineReasonLine;
  /** 掲載枠で先にしたか。true の時は、理由の行に「掲載枠」の言葉が必ず入っている。 */
  sponsored: boolean;
  /** 見た候補の数。 */
  considered: number;
};

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;

type Row = { model: string; compute: number; exam: EveStepExam | null; order: number };
/** 形の合う候補だけを、決めた順のまま残す。同じ名前は、先の 1 つだけ。形の合わない例題の結果は「測っていない」にしない（その候補を外す）。 */
function rowsOf(candidates: unknown): Row[] {
  if (!Array.isArray(candidates)) return [];
  const seen = new Set<string>(), rows: Row[] = [];
  for (const value of candidates.slice(0, EVE_STEP_CANDIDATES_MAX)) {
    const c = value as Partial<EveStepCandidate> | null;
    if (!c || typeof c !== 'object' || !isName(c.model) || !isAmount(c.compute) || seen.has(c.model)) continue;
    seen.add(c.model);
    let exam: EveStepExam | null = null;
    if (c.exam !== undefined && c.exam !== null) {
      const { passed, total, compute } = c.exam;
      if (!isCount(passed) || !isCount(total) || total < 1 || passed > total || (compute !== undefined && !isAmount(compute))) continue;
      exam = { passed, total, ...(compute !== undefined ? { compute } : {}) };
    }
    rows.push({ model: c.model, compute: c.compute, exam, order: rows.length });
  }
  return rows;
}
const passedExam = (row: Row) => row.exam !== null && row.exam.passed === row.exam.total;

/** 候補から 1 つ選ぶ。候補は、決めた順に並べて渡す。 */
export function chooseStepEngine(input: {
  candidates: readonly EveStepCandidate[];
  /** 本人が選んだモデル。 */
  owner?: string | null;
  /** モデルの棚が選んだ結果（つながっている時だけ）。 */
  shelf?: { model: string; sponsored: boolean } | null;
}): EveStepEngine {
  const rows = rowsOf(input?.candidates);
  const pick = (model: string | null, reason: EngineReasonLine, sponsored = false): EveStepEngine => ({ model, reason, sponsored, considered: rows.length });
  if (isName(input?.owner)) return pick(input.owner, engineReasonLine('owner'));
  const shelf = input?.shelf;
  if (shelf && isName(shelf.model)) {
    // 掲載枠で先にした事は、true の時だけ言う。形の合わない値は、掲載枠として扱わない（お金で先にした事にしない）。
    const sponsored = shelf.sponsored === true;
    return pick(shelf.model, engineReasonLine(sponsored ? 'sponsored' : 'shelf'), sponsored);
  }
  const passed = rows.filter(passedExam);
  if (passed.length > 0) {
    // 例題で使った計算は、通った候補の全部にある時だけ比べる。1 つでも無ければ、表の物差しで比べる（測った数と表の数を混ぜない）。
    const measured = passed.every(row => row.exam!.compute !== undefined);
    const amount = (row: Row) => measured ? row.exam!.compute! : row.compute;
    const best = passed.reduce((a, b) => (amount(b) < amount(a) || (amount(b) === amount(a) && b.order < a.order) ? b : a));
    return pick(best.model, engineReasonLine('least', passed.length));
  }
  const unmeasured = rows.find(row => row.exam === null);
  if (unmeasured) return pick(unmeasured.model, engineReasonLine('preference'));
  return pick(null, engineReasonLine('none'));
}

/** 手順 1 つの用途。設計案の用途と同じ見分け方（lib/eve-chat.ts の eveChatWorkload）を、その手順の文に当てる。 */
export function evePlanStepOperation(step: { role?: unknown; output?: unknown } | null | undefined): EveStepOperation {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return eveChatWorkload({ summary: text(step?.role), outcome: text(step?.output), steps: [] });
}

export type EvePlanStepEngine = {
  index: number;
  operation: EveStepOperation;
  /** 仕事の種類（正本は lib/eve-crew.ts の CREW_WORK）。 */
  work: CrewWork;
  workLabel: string;
  /** Web でこの手順を動かす役。作った Agent の手順は、どの種類でも「実行」の役が動かす。 */
  role: EveWebRole;
  /** 候補の Agent が付いた手順。候補は、まだつながっていない。試運転もビルドも、この手順を実行のモデルに渡す（lib/eve-personal-build.ts の evePersonalPlan）。 */
  candidate: boolean;
  engine: EveStepEngine;
};
/** 候補の Agent が付いた手順に、モデルと理由の後に足す文。候補の Agent が動くとは言わない。 */
export const EVE_STEP_CANDIDATE_TEXT = '候補のAgentは、まだつながっていません。今は「実行」のモデルが、この手順も動かします。';
/** 今の Web の動かし方を言う文（手順ごとに別のモデルで動かしてはいない事を、隠さない）。 */
export const EVE_STEP_TOGETHER_TEXT = '作ったAgentの手順は、今は「実行」のモデル1つがまとめて動かします。';

/** まとめて動かす時の候補。全部の用途の候補にあるモデルだけを残し、例題は「全部に通った時だけ通った」にする。 */
function together(lists: readonly Row[][]): EveStepCandidate[] {
  const [first, ...rest] = lists;
  if (!first) return [];
  return first.flatMap(row => {
    const same = [row, ...rest.map(list => list.find(other => other.model === row.model))];
    if (same.some(other => !other)) return [];
    const all = same as Row[];
    const compute = Math.max(...all.map(other => other.compute));
    // 1 つでも通らなかった用途があれば、通らなかった物。1 つでも測っていない用途があれば、測っていない物。
    const failed = all.find(other => other.exam !== null && !passedExam(other));
    if (failed) return [{ model: row.model, compute, exam: failed.exam }];
    if (all.some(other => other.exam === null)) return [{ model: row.model, compute }];
    const exams = all.map(other => other.exam!);
    const sum = (read: (exam: EveStepExam) => number) => exams.reduce((total, exam) => total + read(exam), 0);
    const used = exams.every(exam => exam.compute !== undefined) ? { compute: sum(exam => exam.compute!) } : {};
    return [{ model: row.model, compute, exam: { passed: sum(exam => exam.passed), total: sum(exam => exam.total), ...used } }];
  });
}

/**
 * 設計案の手順（最大 4 つ）の 1 つずつに、仕事の種類・モデル・理由を付ける。
 * separate が false（今の Web）: 作った Agent は、全部の手順を 1 回で動かす。だから、モデルは 1 つで、どの手順にも同じ物が付く。
 * separate が true（手順ごとに動かせる実行器）: 手順ごとに、その用途の候補から選ぶ。
 */
export function evePlanStepEngines(plan: { steps?: unknown } | null | undefined, context: {
  /** 用途ごとの候補（決めた順）。 */
  candidates: (operation: EveStepOperation) => readonly EveStepCandidate[];
  owner?: string | null;
  shelf?: { model: string; sponsored: boolean } | null;
  separate?: boolean;
}): EvePlanStepEngine[] {
  const steps = Array.isArray(plan?.steps) ? plan.steps.slice(0, 4) as { agentId?: unknown; role?: unknown; output?: unknown }[] : [];
  const kinds = steps.map(step => {
    const operation = evePlanStepOperation(step), work = OPERATION_WORK[operation];
    return { operation, work, candidate: typeof step?.agentId === 'string' && step.agentId.length > 0 };
  });
  const choose = (candidates: readonly EveStepCandidate[]) => chooseStepEngine({ candidates, owner: context.owner, shelf: context.shelf });
  const shared = context.separate || kinds.length === 0 ? null
    : choose(together([...new Set(kinds.map(kind => kind.operation))].map(operation => rowsOf(context.candidates(operation)))));
  return kinds.map((kind, index) => ({
    index, operation: kind.operation, work: kind.work, workLabel: CREW_WORK_LABEL[kind.work], role: 'run' as const, candidate: kind.candidate,
    engine: shared ?? choose(context.candidates(kind.operation)),
  }));
}

/** 表にあるクラウドのモデルの、使う計算の物差し（100 万字を入れて 100 万字を出した時のニューロン）。表に無いモデルは、一番大きい数。 */
export function eveModelCompute(model: string): number {
  return isNoahPersonalModel(model) ? noahCloudNeurons(1e6, 1e6, model) : Number.MAX_SAFE_INTEGER;
}
/** Web の自動の候補（決めた順 = 使う計算が少ない順）。名前は、ビルドの候補の表（lib/eve-build-model-select.ts）から読む。 */
export function eveWebStepCandidates(operation: EveStepOperation): EveStepCandidate[] {
  return orderEveBuildCandidates({ workload: operation, place: 'cloud', smallestFirst: true }).map(model => ({ model, compute: eveModelCompute(model) }));
}
/** Web の役（設計・手順づくり・実行）ごとの、理由の行。手順づくりの自動は、ビルドの時に例題で測って選ぶ。 */
export function eveWebRoleReason(role: EveWebRole, owner?: string | null): EngineReasonLine {
  if (isName(owner)) return engineReasonLine('owner');
  return engineReasonLine(role === 'build' ? 'atBuild' : 'preference');
}
