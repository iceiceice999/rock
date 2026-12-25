/**
 * Web の設計案の手順 1 つずつに、仕事の種類・モデル・理由を付ける（W-eve-engine-router-4・7。R-eve-engine-router-01・07）。
 *
 * 計算だけ。通信も保存もしない。時刻も乱数も読まない。同じ入力なら、必ず同じ答え。
 * モデルの名前は、ここに書かない。候補は、呼ぶ側が表（lib/eve-build-model-select.ts など）から渡す。
 *
 * どのモデルを選ぶかは、ここでは決めない。正本は lib/eve-engine-router.ts の chooseEngineWithReason（選ぶ順と守りは、そこに書いてある）。
 * ここに置くのは 3 つだけ: 手順の見分け・手順をまとめて動かす時の候補の作り方・画面の文。
 */
import { eveChatWorkload, eveChatWorkloads } from './eve-chat.ts';
import { CREW_WORK_LABEL, OPERATION_WORK, type CrewWork, type EveWebRole } from './eve-crew.ts';
import { engineReasonLine, type EngineReasonLine } from './eve-engine-reason.ts';
import { chooseEngineWithReason, engineRows, passedExam, type EngineCandidate, type EngineChoice, type EngineExam, type EngineShelfPick } from './eve-engine-router.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { isNoahPersonalModel, noahCloudNeurons } from './noah-cloud-contract.ts';

/** Web の設計案の用途（lib/eve-chat.ts の 4 つ）。どれも操作の名前で、正本の仕事の種類に対応する。 */
export type EveStepOperation = typeof eveChatWorkloads[number];

export type EveStepCandidate = EngineCandidate;
export type EveStepEngine = EngineChoice;

const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;

/** 候補から 1 つ選ぶ。候補は、決めた順に並べて渡す。決めるのは正本（chooseEngineWithReason）で、ここは呼ぶだけ。 */
export const chooseStepEngine = (input: Parameters<typeof chooseEngineWithReason>[0]): EveStepEngine => chooseEngineWithReason(input);

/** 手順 1 つの用途。設計案の用途と同じ見分け方（lib/eve-chat.ts の eveChatWorkload）を、その手順の文に当てる。 */
export function evePlanStepOperation(step: { role?: unknown; output?: unknown } | null | undefined): EveStepOperation {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return eveChatWorkload({ summary: text(step?.role), outcome: text(step?.output), steps: [] });
}

// 用途の 4 つに無い仕事（コードや道具を作る・調べ物）の言葉と、何を作るかで種類が変わる言葉（提案: 返信文の提案は、文章の仕事）。あれば、4 つのどれかに決めない。
const OTHER_WORK = /コード|プログラム|スクリプト|開発|実装|ツール|アプリ|データベース|検索|調べ|調査|提案|\b(?:cod(?:e|es|ing)|scripts?|program(?:s|ming)?|develop\w*|implement\w*|tools?|apps?|databases?|html|css|sql|search(?:es|ing)?|research\w*|propos\w*)\b/iu;
// eveChatWorkload は、どの言葉にも当たらない文も extract にする。本当に抜き出し・整形の言葉がある時だけ、そう言う。
const EXTRACT_WORK = /抽出|抜き出|取り出|整形|\bextract\w*\b/iu;
// eveChatWorkload は、先に当たった用途 1 つだけを返す。違う種類の言葉も一緒にある時は、決めきれない（見分け方の言葉は lib/eve-chat.ts と同じ）。
const CHORES_WORK = /分類|\bclassif\w+\b/iu, WRITE_WORK = /統合|比較|矛盾|\b(?:synthesi[sz]e|compar\w+)\b/iu;
/** 手順 1 つの仕事の種類。言葉から見分けられない時は null（間違った札を出さない）。 */
export function evePlanStepWork(step: Parameters<typeof evePlanStepOperation>[0]): CrewWork | null {
  const words = [step?.role, step?.output].filter(value => typeof value === 'string').join(' ');
  const operation = evePlanStepOperation(step);
  const work = OPERATION_WORK[operation], chores = EXTRACT_WORK.test(words) || CHORES_WORK.test(words);
  if (OTHER_WORK.test(words) || (operation === 'extract' && !EXTRACT_WORK.test(words))) return null;
  // 2 つの種類の言葉がある手順は、どちらとも言わない。
  if ((work !== 'chores' && chores) || (work === 'design' && WRITE_WORK.test(words))) return null;
  return work;
}

export type EvePlanStepEngine = {
  index: number;
  operation: EveStepOperation;
  /** 仕事の種類（正本は lib/eve-crew.ts の CREW_WORK）。見分けられない時は null で、札を出さない。 */
  work: CrewWork | null;
  workLabel: string | null;
  /** Web でこの手順を動かす役。作った Agent の手順は、どの種類でも「実行」の役が動かす。 */
  role: EveWebRole;
  /** 候補の Agent が付いた手順。候補は、まだつながっていない。試運転もビルドも、この手順を実行のモデルに渡す（lib/eve-personal-build.ts の evePersonalPlan）。 */
  candidate: boolean;
  engine: EveStepEngine;
};
/** 候補の Agent が付いた手順に、モデルと理由の後に足す文。「参加端末で実行」では候補の Agent そのものが動くので、自分用 Agent の話だと言う。 */
export const EVE_STEP_CANDIDATE_TEXT = '自分用Agentでは、候補のAgentは、まだつながっていません。今は「実行」のモデルが、この手順も動かします。';
/** 今の Web の動かし方を言う文（手順ごとに別のモデルで動かしてはいない事を、隠さない）。 */
export const EVE_STEP_TOGETHER_TEXT = '作ったAgentの手順は、今は「実行」のモデル1つがまとめて動かします。';

/** まとめて動かす時の候補。全部の用途の候補にあるモデルだけを残し、例題は「全部に通った時だけ通った」にする。 */
function together(lists: readonly EngineCandidate[][]): EveStepCandidate[] {
  const [first, ...rest] = lists;
  if (!first) return [];
  return first.flatMap(row => {
    const same = [row, ...rest.map(list => list.find(other => other.model === row.model))];
    if (same.some(other => !other)) return [];
    const all = same as EngineCandidate[];
    const compute = Math.max(...all.map(other => other.compute));
    // 1 つでも通らなかった用途があれば、通らなかった物。1 つでも測っていない用途があれば、測っていない物。
    const failed = all.find(other => other.exam && !passedExam(other));
    if (failed) return [{ ...row, compute, exam: failed.exam }];
    if (all.some(other => !other.exam)) return [{ ...row, compute, exam: null }];
    const exams = all.map(other => other.exam!);
    const sum = (read: (exam: EngineExam) => number) => exams.reduce((total, exam) => total + read(exam), 0);
    const used = exams.every(exam => exam.compute !== undefined) ? { compute: sum(exam => exam.compute!) } : {};
    return [{ ...row, compute, exam: { passed: sum(exam => exam.passed), total: sum(exam => exam.total), ...used } }];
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
  shelf?: EngineShelfPick | null;
  separate?: boolean;
}): EvePlanStepEngine[] {
  const steps = Array.isArray(plan?.steps) ? plan.steps.slice(0, 4) as { agentId?: unknown; role?: unknown; output?: unknown }[] : [];
  const kinds = steps.map(step => {
    const operation = evePlanStepOperation(step), work = evePlanStepWork(step);
    return { operation, work, candidate: typeof step?.agentId === 'string' && step.agentId.length > 0 };
  });
  const choose = (candidates: readonly EveStepCandidate[]) => chooseStepEngine({ candidates, owner: context.owner, shelf: context.shelf });
  // 種類を見分けられない手順には、抜き出しの例題の結果を当てない（別の仕事の結果で「測った」と言わない）。通った物は、測っていない物として扱う。
  const rows = (kind: typeof kinds[number]) => engineRows(context.candidates(kind.operation))
    .map(row => (kind.work || !passedExam(row) ? row : { ...row, exam: null }));
  const shared = context.separate || kinds.length === 0 ? null : choose(together(kinds.map(rows)));
  return kinds.map((kind, index) => ({
    index, operation: kind.operation, work: kind.work, workLabel: kind.work && CREW_WORK_LABEL[kind.work], role: 'run' as const, candidate: kind.candidate,
    engine: shared ?? choose(rows(kind)),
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
