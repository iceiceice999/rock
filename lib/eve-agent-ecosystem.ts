/**
 * エージェントエンジニアリングの決まり（docs/services/agent-engineering-rules.md）を、決まった式にした物。
 *
 * 選択器（lib/sky-recipe-planner.ts）の上に乗る。選択器は「持ち物と欲しい成果を渡すと、工程の並びを返す」。
 * ここは、その前後の決まりを持つ:
 *  - 負の大きさと、MVP の判定（負より安く負を消せたか）
 *  - 会話で、どの欄を聞くか（答えで選ぶ道が変わる欄だけ）
 *  - 差し替え損（その工程を次に良い物に替えた時に、どれだけ悪くなるか）
 *  - 作者の分の分け方（見つけた分・働きの分・存在の分）
 *  - 系統（形の指紋・親の記録・工程ごとの最初の作者）
 *  - 新しさの判定と、権利が生まれる時
 *  - 生む決まり（解決した後に本人に残った手間）
 *  - 負の台帳（同じ成果の型で消えるなら同じ負。人は載せない）
 *
 * 通信・保存・LLM は使わない。同じ入力なら同じ結果を返す。
 *
 * lib/eve-agent-engineering.ts（2026-12-03 の Agent Engineering）との違い:
 *  あちらは、1 つの Agent の仕事・入出力・評価例（eve-agent-rules/1）から、既存の LLM で担当を作る。部品を作る側。
 *  こちらは、できた部品を選ぶ・つなぐ・測る・分ける時の決まり。部品の中身は作らない。
 *
 * ここの関数は数を出すだけで、Tool の実行・課金・送金・公開を許可しない（実行は Broker・Wallet・Jev の門を通す）。
 */

import {
  RECIPE_SWITCH_MARGIN,
  planRecipes,
  validateRecipeGoal,
  type RecipeCandidate,
  type RecipeCapability,
  type RecipeGoal,
  type RecipeObservation,
} from './sky-recipe-planner.ts';

export class EveRuleError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
function requireRule(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new EveRuleError(code, message);
}
const wholeYen = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const minuteCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000;
const round2 = (value: number) => Math.round(value * 100) / 100;

// ---------------------------------------------------------------------------
// 1. 負の大きさと MVP
// ---------------------------------------------------------------------------

/** 負の大きさ ＝ 自分でやった時の 1 回の費用（本人の分数 × 本人の 1 分の値段）。 */
export function evePainMinor(goal: Pick<RecipeGoal, 'ownerMinuteValueMinor'>, selfMinutes: number): number {
  requireRule(minuteCount(selfMinutes), 'PAIN_MINUTES', '自分でやった時の分数が不正です。');
  requireRule(wholeYen(goal.ownerMinuteValueMinor), 'PAIN_MINUTE_VALUE', '本人の1分の値段が不正です。');
  return selfMinutes * goal.ownerMinuteValueMinor;
}

export type EveMvpVerdict = {
  mvp: boolean;
  /** money: 円で比べた / minutes: 1 分の値段が未定（0）なので分で比べた。 */
  basis: 'money' | 'minutes';
  painMinor: number;
  expectedMinor: number;
  selfMinutes: number;
  unwantedOwnerMinutes: number;
  reason: string;
};

/**
 * MVP ＝ 証拠が 1 回出て、負より安く負を消せた物。
 * 本人の 1 分の値段が未定（0）の間は、円に直さず分で比べる（実費がかかる道は、値段が決まるまで MVP にしない）。
 */
export function eveMvpVerdict(input: {
  goal: Pick<RecipeGoal, 'ownerMinuteValueMinor'>;
  /** 自分でやった時の 1 回の分数。 */
  selfMinutes: number;
  candidate: Pick<RecipeCandidate, 'expectedMinor' | 'unwantedOwnerMinutes' | 'costMinor'>;
  /** 試運転か本番で、証拠が 1 回以上出たか。 */
  evidenceSeen: boolean;
}): EveMvpVerdict {
  const { goal, selfMinutes, candidate, evidenceSeen } = input;
  const painMinor = evePainMinor(goal, selfMinutes);
  const base = { painMinor, expectedMinor: candidate.expectedMinor, selfMinutes, unwantedOwnerMinutes: candidate.unwantedOwnerMinutes };
  if (!evidenceSeen) return { ...base, mvp: false, basis: goal.ownerMinuteValueMinor ? 'money' : 'minutes', reason: '証拠が、まだ1回も出ていません。' };
  if (goal.ownerMinuteValueMinor === 0) {
    if (candidate.costMinor > 0)
      return { ...base, mvp: false, basis: 'minutes', reason: '実費がかかる道です。本人の1分の値段が決まるまで、得かどうかを判定しません。' };
    const mvp = candidate.unwantedOwnerMinutes < selfMinutes;
    return {
      ...base, mvp, basis: 'minutes',
      reason: mvp
        ? `本人の手間が${round2(selfMinutes)}分から${round2(candidate.unwantedOwnerMinutes)}分に減ります。`
        : '本人の手間が減っていません。',
    };
  }
  const mvp = candidate.expectedMinor < painMinor;
  return {
    ...base, mvp, basis: 'money',
    reason: mvp ? '自分でやるより、期待総額が小さくなります。' : '自分でやる方が、期待総額が小さいです。',
  };
}

// ---------------------------------------------------------------------------
// 2. 会話で、どの欄を聞くか
// ---------------------------------------------------------------------------

export type EveOpenFieldName = 'have' | 'want' | 'keepForSelf' | 'ownerMinuteValueMinor' | 'expectedRepeats' | 'budgetMinor' | 'deadlineMinutes';
export type EveOpenField = {
  field: EveOpenFieldName;
  /** ありそうな答え。先頭が既定（聞かなかった時に置く値）。 */
  options: readonly { label: string; patch: Partial<RecipeGoal> }[];
};
export type EveQuestionChoice = {
  /** 聞く欄。null は「聞かなくてよい」。 */
  ask: EveOpenField | null;
  /** 道が変わる欄の数（ask を含む）。 */
  pending: number;
  /** 聞かずに既定を置いた欄。置いた事を本人に言う。 */
  defaulted: { field: EveOpenFieldName; label: string }[];
  /** 既定を全部置いた時の目標と、その 1 位の道。 */
  goal: RecipeGoal;
  top: RecipeCandidate | null;
};
export const EVE_MAX_OPEN_FIELDS = 8;
export const EVE_MAX_FIELD_OPTIONS = 6;

/**
 * 空いている欄のうち、次に聞く欄を 1 つ決める。
 * 欄ごとに、ありそうな答えで選択器を回す。どの答えでも 1 位の道が同じ欄は聞かず、既定を置く。
 * 1 位が変わる欄のうち、期待総額の開きが一番大きい欄を聞く（道が無くなる答えがある欄は、最優先）。
 * 質問は本人の時間を使う。本人の時間は費用なので、道が変わらない質問はしない。
 */
export function eveNextQuestion(
  known: RecipeGoal,
  open: readonly EveOpenField[],
  capabilities: readonly RecipeCapability[],
  observations: readonly RecipeObservation[] = [],
): EveQuestionChoice {
  requireRule(open.length <= EVE_MAX_OPEN_FIELDS, 'OPEN_FIELDS', `空いている欄は${EVE_MAX_OPEN_FIELDS}個までです。`);
  const seen = new Set<string>();
  for (const item of open) {
    requireRule(!seen.has(item.field), 'OPEN_FIELD_DUPLICATE', '同じ欄が重複しています。');
    seen.add(item.field);
    requireRule(
      item.options.length >= 1 && item.options.length <= EVE_MAX_FIELD_OPTIONS &&
        item.options.every((option) => typeof option.label === 'string' && option.label.trim() && option.label.length <= 80),
      'OPEN_FIELD_OPTIONS', `答えの候補は1〜${EVE_MAX_FIELD_OPTIONS}個で、短い名前を付けてください。`,
    );
  }
  const base: RecipeGoal = validateRecipeGoal(open.reduce<RecipeGoal>((goal, item) => ({ ...goal, ...item.options[0].patch }), { ...known }));
  const topOf = (goal: RecipeGoal) => planRecipes(goal, capabilities, observations).candidates[0] ?? null;
  const top = topOf(base);
  const defaulted: EveQuestionChoice['defaulted'] = [];
  let ask: EveOpenField | null = null;
  let widest = -1;
  let pending = 0;
  for (const item of open) {
    const tops = item.options.map((option) => topOf(validateRecipeGoal({ ...base, ...option.patch })));
    const keys = new Set(tops.map((candidate) => candidate?.key ?? ''));
    if (keys.size === 1) {
      defaulted.push({ field: item.field, label: item.options[0].label });
      continue;
    }
    pending += 1;
    const costs = tops.map((candidate) => candidate?.expectedMinor ?? Number.POSITIVE_INFINITY);
    const spread = Math.max(...costs) - Math.min(...costs);
    // Infinity − 有限 は Infinity。全部の答えで道が無い欄は keys.size === 1 なので、ここには来ない。
    if (spread > widest) {
      widest = spread;
      ask = item;
    }
  }
  return { ask, pending, defaulted, goal: base, top };
}

// ---------------------------------------------------------------------------
// 3. 差し替え損
// ---------------------------------------------------------------------------

export type EveReplacementLoss = {
  capabilityId: string;
  /** 次に良い道との、期待総額の差。null は「替えが無い」（それが無いと、証拠まで届かない）。 */
  lossMinor: number | null;
  /** 替えた時に選ばれる道。 */
  replacedBy: string | null;
};

/**
 * 差し替え損 ＝ その工程を使えなくした時の 1 位の期待総額 − 今の期待総額。
 * 人の祖先は抜いて試せないが、工程は抜いて試せる。貢献の大きさを、人や LLM の判定ではなく、この差で測る。
 * 数えるのは自動の工程（tool）だけ。本人の工程・人の確認は、作者の貢献ではない。
 */
export function eveReplacementLosses(
  goal: RecipeGoal,
  capabilities: readonly RecipeCapability[],
  observations: readonly RecipeObservation[],
  candidate: Pick<RecipeCandidate, 'steps' | 'expectedMinor'>,
): EveReplacementLoss[] {
  const ids = [...new Set(candidate.steps.filter((step) => step.kind === 'tool').map((step) => step.capabilityId))];
  return ids.map((capabilityId) => {
    const without = capabilities.map((capability) => (capability.id === capabilityId ? { ...capability, available: false } : capability));
    const next = planRecipes(goal, without, observations).candidates[0];
    if (!next) return { capabilityId, lossMinor: null, replacedBy: null };
    return { capabilityId, lossMinor: Math.max(0, round2(next.expectedMinor - candidate.expectedMinor)), replacedBy: next.key };
  });
}

// ---------------------------------------------------------------------------
// 4. 作者の分の分け方
// ---------------------------------------------------------------------------

/** 受け取る人。'person:<id>' か、みんなの物（定期便の元）。 */
export type EvePayee = string;
/** Eve が生んだ物の親は、みんなが出した部品と履歴。その分は定期便の元へ入れる（2026-12-04 の決定）。 */
export const EVE_COMMONS: EvePayee = 'commons';
export function evePayee(author: { kind: 'eve' } | { kind: 'person'; id: string }): EvePayee {
  if (author.kind === 'eve') return EVE_COMMONS;
  requireRule(typeof author.id === 'string' && /^[A-Za-z0-9:._-]{1,64}$/u.test(author.id), 'PAYEE', '作者の id が不正です。');
  return `person:${author.id}`;
}

export type EveShareRates = { finderBps: number; existenceBps: number; maxGenerations: number };
/** 見つけた分 20%・存在の分 10%・残り 70% が働きの分。存在の分は 4 世代まで（2026-12-04 の決定。変えるのは本人）。 */
export const EVE_SHARE_RATES: Readonly<EveShareRates> = Object.freeze({ finderBps: 2_000, existenceBps: 1_000, maxGenerations: 4 });

export type EveShareLine = { payee: EvePayee; yen: number; finderYen: number; workingYen: number; existenceYen: number };

/** 重みで、円を余り無く分ける（最大剰余法。同点は先の物が先）。 */
function splitByWeight(totalYen: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (totalYen * weight) / sum);
  const parts = exact.map((value) => Math.floor(value));
  let rest = totalYen - parts.reduce((a, b) => a + b, 0);
  const order = exact.map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let i = 0; rest > 0 && i < order.length; i += 1, rest -= 1) parts[order[i].index] += 1;
  return parts;
}

/**
 * 作者の分（lib/eve-combination-score.ts の eveAuthorShare が出した円）を、3 つに分ける。
 *  - 見つけた分: その負と証拠を、最初に通した人へ。
 *  - 働きの分: 今動いている自動の工程を最初に作った人へ。差し替え損の大きさで分ける。
 *      数字がそろうまでは等分。替えが無い工程の重みは、他の工程の差し替え損の合計と同じ（1 工程で半分まで）。
 *  - 存在の分: 親、その親、と世代をさかのぼる。世代ごとに半分。余りは作った人へ戻る。
 * 合計は、必ず元の円と同じになる。この関数は計算だけで、払わない（払うのは Wallet）。
 */
export function eveSplitAuthorShare(input: {
  shareYen: number;
  /** この組み合わせを作った人。 */
  maker: EvePayee;
  /** この負と証拠を最初に通した人。分からなければ null（作った人に入る）。 */
  finder: EvePayee | null;
  /** 今動いている自動の工程と、その工程を最初に作った人。 */
  working: readonly { capabilityId: string; author: EvePayee; lossMinor?: number | null }[];
  /** [親たち, 祖父母たち, …]。 */
  lineage: readonly (readonly EvePayee[])[];
  rates?: EveShareRates;
}): EveShareLine[] {
  const rates = input.rates ?? EVE_SHARE_RATES;
  requireRule(wholeYen(input.shareYen), 'SHARE_YEN', '作者の分は0以上の整数の円です。');
  requireRule(
    wholeYen(rates.finderBps) && wholeYen(rates.existenceBps) && rates.finderBps + rates.existenceBps <= 10_000 &&
      Number.isSafeInteger(rates.maxGenerations) && rates.maxGenerations >= 0 && rates.maxGenerations <= 16,
    'SHARE_RATES', '分け方の割合が不正です。',
  );
  const payee = (value: unknown): value is EvePayee => typeof value === 'string' && value.length > 0 && value.length <= 80;
  requireRule(payee(input.maker) && (input.finder === null || payee(input.finder)), 'SHARE_PAYEE', '受け取る人が不正です。');
  requireRule(input.working.length <= 40 && input.working.every((step) => payee(step.author)), 'SHARE_WORKING', '働いている工程が不正です。');
  requireRule(
    input.working.every((step) => step.lossMinor === undefined || step.lossMinor === null || (Number.isFinite(step.lossMinor) && step.lossMinor >= 0)),
    'SHARE_LOSS', '差し替え損が不正です。',
  );
  requireRule(input.lineage.every((generation) => generation.length <= 40 && generation.every(payee)), 'SHARE_LINEAGE', '系統が不正です。');

  const lines = new Map<EvePayee, EveShareLine>();
  const add = (to: EvePayee, part: 'finderYen' | 'workingYen' | 'existenceYen', yen: number) => {
    if (yen <= 0) return;
    const line = lines.get(to) ?? { payee: to, yen: 0, finderYen: 0, workingYen: 0, existenceYen: 0 };
    line[part] += yen;
    line.yen += yen;
    lines.set(to, line);
  };

  const finderYen = Math.floor((input.shareYen * rates.finderBps) / 10_000);
  const existencePool = Math.floor((input.shareYen * rates.existenceBps) / 10_000);
  const workingPool = input.shareYen - finderYen - existencePool;
  add(input.finder ?? input.maker, 'finderYen', finderYen);

  let existenceLeft = existencePool;
  input.lineage.slice(0, rates.maxGenerations).forEach((generation, index) => {
    if (!generation.length) return;
    const each = Math.floor(Math.floor(existencePool / 2 ** (index + 1)) / generation.length);
    for (const ancestor of generation) {
      add(ancestor, 'existenceYen', each);
      existenceLeft -= each;
    }
  });
  add(input.maker, 'existenceYen', existenceLeft);

  if (!input.working.length) add(input.maker, 'workingYen', workingPool);
  else {
    const measured = input.working.every((step) => step.lossMinor !== undefined);
    const finite = input.working.reduce((sum, step) => sum + (typeof step.lossMinor === 'number' ? step.lossMinor : 0), 0);
    const cap = Math.max(finite, 1);
    let weights = measured ? input.working.map((step) => (step.lossMinor === null ? cap : (step.lossMinor as number))) : input.working.map(() => 1);
    if (weights.reduce((a, b) => a + b, 0) <= 0) weights = input.working.map(() => 1);
    splitByWeight(workingPool, weights).forEach((yen, index) => add(input.working[index].author, 'workingYen', yen));
  }

  const result = [...lines.values()].sort((a, b) => b.yen - a.yen || a.payee.localeCompare(b.payee));
  const total = result.reduce((sum, line) => sum + line.yen, 0);
  requireRule(total === input.shareYen, 'SHARE_SUM', '分けた合計が、元の円と合いません。');
  return result;
}

// ---------------------------------------------------------------------------
// 5. 系統（形の指紋・親・工程ごとの最初の作者）
// ---------------------------------------------------------------------------

export type EveShapeStep = { capability?: string; inputs?: readonly string[]; outputs?: readonly string[] };

/**
 * 形の指紋。工程ごとに「能力｜受け取る素材＞作る素材」の札にする。名前や説明の文は見ない。
 * 文章だけ変えても形が同じなら、同じ指紋になる。
 */
export function eveShapeTokens(steps: readonly EveShapeStep[]): string[] {
  return steps
    .filter((step) => typeof step.capability === 'string' && step.capability.trim())
    .map((step) => `${step.capability!.trim()}|${[...(step.inputs ?? [])].sort().join('+')}>${[...(step.outputs ?? [])].sort().join('+')}`);
}
/** 組み合わせファイルの工程から、形の指紋を作る。数えるのは自動の工程だけ。出力が書いていない工程（NoahStepFlow の outputs は省ける）も受ける。 */
export function eveCombinationShape(combination: { steps: readonly { kind: string; capability?: string; flow?: { inputs?: readonly string[]; outputs?: readonly string[] } }[] }): string[] {
  return eveShapeTokens(combination.steps.filter((step) => step.kind === 'auto').map((step) => ({ capability: step.capability, inputs: step.flow?.inputs, outputs: step.flow?.outputs })));
}

/** 子の札のうち、親にもある札の割合（0〜1）。同じ札が複数ある時は、数まで見る。 */
export function eveShapeOverlap(child: readonly string[], parent: readonly string[]): number {
  if (!child.length) return 0;
  const left = new Map<string, number>();
  for (const token of parent) left.set(token, (left.get(token) ?? 0) + 1);
  let shared = 0;
  for (const token of child) {
    const count = left.get(token) ?? 0;
    if (count > 0) {
      shared += 1;
      left.set(token, count - 1);
    }
  }
  return shared / child.length;
}

/** 形がこの割合以上重なったら、名乗らなくても親と記録する（2026-12-04 の決定。変えるのは本人）。 */
export const EVE_PARENT_OVERLAP = 0.6;
export type EveParentLink = { id: string; overlap: number; declared: boolean };

/**
 * 親を決める。名乗った親は必ず記録する。名乗らなくても、先に登録された物と形が重なれば記録する。
 * earlier には、子より先に登録された物だけを渡す。
 */
export function eveDetectParents(
  child: { id: string; tokens: readonly string[] },
  earlier: readonly { id: string; tokens: readonly string[] }[],
  declared: readonly string[] = [],
  threshold = EVE_PARENT_OVERLAP,
): EveParentLink[] {
  requireRule(Number.isFinite(threshold) && threshold > 0 && threshold <= 1, 'PARENT_THRESHOLD', '重なりの割合は0より大きく1以下です。');
  const named = new Set(declared);
  const links: EveParentLink[] = [];
  const done = new Set<string>([child.id]);
  for (const other of earlier) {
    if (done.has(other.id)) continue;
    done.add(other.id);
    const overlap = round2(eveShapeOverlap(child.tokens, other.tokens));
    if (named.has(other.id) || overlap >= threshold) links.push({ id: other.id, overlap, declared: named.has(other.id) });
  }
  return links.sort((a, b) => b.overlap - a.overlap || a.id.localeCompare(b.id));
}

/**
 * 子の工程ごとに、その工程を最初に作った人を決める。
 * 同じ札を持つ祖先のうち、一番古い世代の人。どの祖先にも無い札は、子の作者。
 */
export function eveFirstAuthors(
  childTokens: readonly string[],
  childAuthor: EvePayee,
  ancestors: readonly { author: EvePayee; tokens: readonly string[]; generation: number }[],
): EvePayee[] {
  const oldestFirst = [...ancestors].sort((a, b) => b.generation - a.generation);
  return childTokens.map((token) => oldestFirst.find((ancestor) => ancestor.tokens.includes(token))?.author ?? childAuthor);
}

// ---------------------------------------------------------------------------
// 6. 新しさと、権利が生まれる時
// ---------------------------------------------------------------------------

export type EveNovelty = 'new-pain' | 'better-route' | 'tailoring' | 'none';

/**
 * 新しさは 3 種類だけ。台帳に行が無かった負を消した（new-pain）。今の 1 位より、決めた幅以上に良い道を通した（better-route）。
 * 形が同じで人に合わせただけの物は、仕立て直し（tailoring）で、公開の権利は生まれない。
 * 「決めた幅」は、選択器が固定済みの工程を置き換える時と同じ（RECIPE_SWITCH_MARGIN）。
 */
export function eveNovelty(input: {
  evidenceSeen: boolean;
  /** 台帳の行の、今の 1 位の期待総額。行が無い・通った道が無い時は null。 */
  incumbentExpectedMinor: number | null;
  candidateExpectedMinor: number;
  /** 今の 1 位との、形の重なり（0〜1）。 */
  overlapWithIncumbent: number;
}): EveNovelty {
  if (!input.evidenceSeen) return 'none';
  if (input.incumbentExpectedMinor === null) return 'new-pain';
  if (input.candidateExpectedMinor <= input.incumbentExpectedMinor * (1 - RECIPE_SWITCH_MARGIN)) return 'better-route';
  return input.overlapWithIncumbent >= 1 ? 'tailoring' : 'none';
}

/** 権利が生まれるのは、証拠が出て、作者以外の別々の人にこの人数使われた時（2026-12-04 の決定。変えるのは本人）。 */
export const EVE_RIGHT_MIN_USERS = 5;
export function eveRightBorn(input: { novelty: EveNovelty; distinctOtherUsers: number }): boolean {
  requireRule(Number.isSafeInteger(input.distinctOtherUsers) && input.distinctOtherUsers >= 0, 'RIGHT_USERS', '使った人数が不正です。');
  return (input.novelty === 'new-pain' || input.novelty === 'better-route') && input.distinctOtherUsers >= EVE_RIGHT_MIN_USERS;
}

// ---------------------------------------------------------------------------
// 7. 生む決まり（解決した後に本人に残った手間）
// ---------------------------------------------------------------------------

export type EveLeftoverRecord = {
  /** 本人がやった工程が作った素材の型。 */
  material: string;
  /** 1 回あたり本人が使った分数。 */
  ownerMinutes: number;
  /** その期間に起きた回数。 */
  repeats: number;
  /** 本人が「自分でやりたい」と言った工程か。ここからは生まない。 */
  keepForSelf: boolean;
  /** 数えるための本人の印。結果には出さない。 */
  person: string;
};
export type EveBirthCandidate = { material: string; totalMinutes: number; people: number };
/** 断られた候補を、次に出すまでの日数（2026-12-04 の決定。変えるのは本人）。 */
export const EVE_BIRTH_QUIET_DAYS = 30;

/**
 * 次に生むエージェントの候補。解決した後にも本人に残っている分数が、次の負。
 * 素材の型ごとに、分数 × 回数を足し、大きい順に並べる。本人がやりたい工程と、断られて間もない候補は出さない。
 * 結果に人は載せない（人数だけ）。Eve は、この候補を試運転まで進めてよい。使い始めるのは本人が「うん」と言った後。
 */
export function eveBirthCandidates(
  records: readonly EveLeftoverRecord[],
  declined: readonly { material: string; at: number }[] = [],
  now = Date.now(),
): EveBirthCandidate[] {
  const quiet = new Set(declined.filter((item) => now - item.at < EVE_BIRTH_QUIET_DAYS * 86_400_000).map((item) => item.material));
  const rows = new Map<string, { totalMinutes: number; people: Set<string> }>();
  for (const record of records) {
    requireRule(minuteCount(record.ownerMinutes) && Number.isSafeInteger(record.repeats) && record.repeats >= 0, 'LEFTOVER', '残った手間の記録が不正です。');
    if (record.keepForSelf || quiet.has(record.material) || record.ownerMinutes * record.repeats <= 0) continue;
    const row = rows.get(record.material) ?? { totalMinutes: 0, people: new Set<string>() };
    row.totalMinutes += record.ownerMinutes * record.repeats;
    row.people.add(record.person);
    rows.set(record.material, row);
  }
  return [...rows.entries()]
    .map(([material, row]) => ({ material, totalMinutes: round2(row.totalMinutes), people: row.people.size }))
    .sort((a, b) => b.totalMinutes - a.totalMinutes || b.people - a.people || a.material.localeCompare(b.material));
}

/** 選ばれた道のうち、本人に残る工程（本人がやりたい工程を除く）を、生む決まりの記録の形にする。 */
export function eveLeftoverFromCandidate(
  candidate: Pick<RecipeCandidate, 'steps'>,
  capabilities: readonly RecipeCapability[],
  goal: Pick<RecipeGoal, 'keepForSelf' | 'expectedRepeats'>,
  person: string,
): EveLeftoverRecord[] {
  const byId = new Map(capabilities.map((capability) => [capability.id, capability]));
  return candidate.steps
    .filter((step) => step.kind === 'owner')
    .map((step) => ({
      material: step.produces,
      ownerMinutes: byId.get(step.capabilityId)?.ownerMinutes ?? 0,
      repeats: goal.expectedRepeats,
      keepForSelf: goal.keepForSelf.includes(step.produces),
      person,
    }));
}

// ---------------------------------------------------------------------------
// 8. 負の台帳
// ---------------------------------------------------------------------------

/** 証拠の種類。強い順。本人の採否だけの物は、1 人では権利の元にしない。 */
export const EVE_EVIDENCE_KINDS = ['external-record', 'machine-check', 'owner-accept'] as const;
export type EveEvidenceKind = (typeof EVE_EVIDENCE_KINDS)[number];

export type EvePainRecord = {
  /** 欲しい成果の型。同じ成果の型で消えるなら、同じ負。 */
  want: string;
  /** 通った道（工程の並びの鍵）。 */
  routeKey: string;
  evidence: EveEvidenceKind;
  /** 証拠が出たか。 */
  accepted: boolean;
  expectedMinor: number;
  /** 数えるための本人の印。台帳には出さない。 */
  person: string;
};
export type EvePainRoute = { key: string; runs: number; accepted: number; evidence: EveEvidenceKind; expectedMinor: number };
export type EvePainRow = { want: string; people: number; routes: EvePainRoute[] };

/**
 * 負の台帳を作る。行は欲しい成果の型ごと。行の中に、試した道が成績の順で並ぶ。
 * 載せるのは負の種類・証拠・道だけ。誰の負かは載せない（人数だけ）。
 * 並びは、合格の見込み（Laplace 平滑化。選択器と同じ式）の高い順、同じなら期待総額の小さい順。
 */
export function evePainLedger(records: readonly EvePainRecord[]): EvePainRow[] {
  const rows = new Map<string, { people: Set<string>; routes: Map<string, EvePainRoute> }>();
  const strength = (kind: EveEvidenceKind) => EVE_EVIDENCE_KINDS.indexOf(kind);
  for (const record of records) {
    requireRule(/^[a-z][a-z0-9-]{0,47}$/u.test(record.want), 'PAIN_WANT', '欲しい成果の型が不正です。');
    requireRule(typeof record.routeKey === 'string' && record.routeKey.length > 0 && record.routeKey.length <= 2_000, 'PAIN_ROUTE', '道の鍵が不正です。');
    requireRule(strength(record.evidence) >= 0, 'PAIN_EVIDENCE', '証拠の種類が不正です。');
    requireRule(Number.isFinite(record.expectedMinor) && record.expectedMinor >= 0, 'PAIN_EXPECTED', '期待総額が不正です。');
    const row = rows.get(record.want) ?? { people: new Set<string>(), routes: new Map<string, EvePainRoute>() };
    row.people.add(record.person);
    const route = row.routes.get(record.routeKey) ?? { key: record.routeKey, runs: 0, accepted: 0, evidence: record.evidence, expectedMinor: record.expectedMinor };
    route.runs += 1;
    if (record.accepted) route.accepted += 1;
    if (strength(record.evidence) < strength(route.evidence)) route.evidence = record.evidence;
    route.expectedMinor = Math.min(route.expectedMinor, record.expectedMinor);
    row.routes.set(record.routeKey, route);
    rows.set(record.want, row);
  }
  const rate = (route: EvePainRoute) => (route.accepted + 1) / (route.runs + 2);
  return [...rows.entries()]
    .map(([want, row]) => ({
      want,
      people: row.people.size,
      routes: [...row.routes.values()].sort((a, b) => rate(b) - rate(a) || a.expectedMinor - b.expectedMinor || a.key.localeCompare(b.key)),
    }))
    .sort((a, b) => b.people - a.people || a.want.localeCompare(b.want));
}

/**
 * 作る前に、負の台帳を引く。行があり、証拠の出た道があれば、それを使う（reuse）。
 * 行が無いか、通った道が無ければ、新しく作る（build）。79,733 件のカタログを毎回探さない。
 */
export function evePainLookup(ledger: readonly EvePainRow[], want: string): { action: 'reuse'; route: EvePainRoute } | { action: 'build'; row: EvePainRow | null } {
  const row = ledger.find((item) => item.want === want) ?? null;
  const route = row?.routes.find((item) => item.accepted > 0);
  return route ? { action: 'reuse', route } : { action: 'build', row };
}
