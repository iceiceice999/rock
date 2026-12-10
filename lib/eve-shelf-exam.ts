/**
 * Eve のモデルの棚の例題と測定（task 247。設計: docs/noah/model-shelf-wiring-20261211.md の 3 章）。
 *
 * - 例題の組（data/eve-shelf-exams/<名前>.json）: 1 つの工程に、見本の設計 2 つ × 入力 5 件 = 10 問。
 * - 本番と同じ形で問う。利用者の文は personalWorkPrompt（lib/noah-personal-agents.ts）で作る。自分で書き直さない。
 * - 1 問に通るのは、finish が stop で、includes が全部入り、excludes が 1 つも入っていない時だけ。
 * - 1 問は 1 回だけ呼ぶ。呼び直さない。失敗した問いは「通らなかった」と数えて続ける。
 * - 測定の記録に、答えの本文は残さない。
 * - ここは純関数だけ。通信と時計は、runShelfExam が引数で受け取る。
 * - 例題に通ったかを決めるのは Jev。ここは結果を数えるだけ（AGENTS.md §7）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_CLOUD_MODEL } from './noah-cloud-contract.ts';
import { eveBuildInstructions, evePersonalPlan, type PersonalPlan } from './eve-personal-build.ts';
import { personalWorkPrompt } from './noah-personal-agents.ts';
import { eveStepInt } from './eve-step-price.ts';
import {
  EVE_SHELF_MAX_MS, shelfArray, shelfCanonicalJson, shelfExactObject, shelfModelRef, shelfNoControl, shelfRealDate, shelfRef, shelfSha,
  type ShelfPlace,
} from './eve-shelf-ledger.ts';

export const EVE_SHELF_EXAM_SET_SCHEMA = 'eve-shelf-exam-set/1' as const;
export const EVE_SHELF_EXAM_SCHEMA = 'eve-shelf-exam/1' as const;
export const EVE_SHELF_EXAM_RULES = Object.freeze({ designs: 2, itemsPerDesign: 5, minFixedItems: 2, inputChars: 600, termChars: 100, maxIncludes: 12, maxExcludes: 12, maxOutputTokens: 1024 });

export type ShelfExamItem = { id: string; input: string; includes: string[]; excludes: string[] };
export type ShelfExamDesign = { id: string; plan: PersonalPlan & { workload: string }; instructions: string; fixedPhrases: string[]; items: ShelfExamItem[] };
export type ShelfExamSet = { schema: typeof EVE_SHELF_EXAM_SET_SCHEMA; id: string; stepRef: string; system: string; designs: ShelfExamDesign[] };
export type ShelfExamAnswer = { id: string; content: string | null; finish: string; ms: number; inputTokens: number | null; outputTokens: number | null };
export type ShelfExamRecordItem = { id: string; passed: boolean; finish: string; ms: number; inputTokens: number | null; outputTokens: number | null };
export type ShelfExamRecord = {
  schema: typeof EVE_SHELF_EXAM_SCHEMA; examSet: string; examSetSha256: string; modelRef: string; place: ShelfPlace; measuredOn: string;
  items: ShelfExamRecordItem[]; passed: number; total: number; medianMs: number; costMilliYen: number | null;
};
export type ShelfExamMessage = { role: 'system' | 'user'; content: string };
export type ShelfExamInfer = (messages: ShelfExamMessage[]) => Promise<{ content: string; finish: string; inputTokens: number | null; outputTokens: number | null }>;

const DESIGN_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const PLACES = ['cloud', 'device'] as const;

function fail(message: string): never { throw new NoahAgentError(message); }
const chars = (text: string) => Array.from(text).length;

function term(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || chars(value) > EVE_SHELF_EXAM_RULES.termChars || !shelfNoControl(value)) fail(`${label}は、制御文字の無い 1〜${EVE_SHELF_EXAM_RULES.termChars} 文字にしてください。`);
  return value as string;
}
function terms(value: unknown, label: string, min: number, max: number): string[] {
  return shelfArray(value, label, min, max).map((v, i) => term(v, `${label} ${i + 1}`));
}

function readItem(value: unknown, label: string, fixedPhrases: string[]): ShelfExamItem {
  const o = shelfExactObject(value, ['id', 'input', 'includes', 'excludes'], label);
  if (typeof o.id !== 'string' || !DESIGN_ID.test(o.id)) fail(`${label}の id は、小文字の英数字とハイフン（32 文字まで）にしてください。`);
  if (typeof o.input !== 'string' || !o.input.trim() || chars(o.input) > EVE_SHELF_EXAM_RULES.inputChars) fail(`${label}の入力は 1〜${EVE_SHELF_EXAM_RULES.inputChars} 文字にしてください（R5）。`);
  const input = o.input as string;
  const includes = terms(o.includes, `${label}の includes`, 1, EVE_SHELF_EXAM_RULES.maxIncludes);
  const excludes = terms(o.excludes, `${label}の excludes`, 0, EVE_SHELF_EXAM_RULES.maxExcludes);
  for (const word of includes) {
    // R2: includes の語は、入力にそのまま書いてある語か、設計の決まり文句だけ。
    if (!input.includes(word) && !fixedPhrases.includes(word)) fail(`${label}: includes の「${word}」は、入力にも決まり文句にもありません（R2）。`);
  }
  for (const word of excludes) {
    // R3: excludes の語は、入力に無い語。
    if (input.includes(word)) fail(`${label}: excludes の「${word}」が、入力にあります（R3）。`);
    // R4: includes の語を含む語を、excludes に入れない。
    const inner = includes.find((inc) => word.includes(inc));
    if (inner !== undefined) fail(`${label}: excludes の「${word}」が、includes の「${inner}」を含んでいます（R4）。`);
  }
  return { id: o.id as string, input, includes, excludes };
}

function readDesign(value: unknown, label: string, stepRef: string): ShelfExamDesign {
  const o = shelfExactObject(value, ['id', 'plan', 'instructions', 'fixedPhrases', 'items'], label);
  if (typeof o.id !== 'string' || !DESIGN_ID.test(o.id)) fail(`${label}の id は、小文字の英数字とハイフン（32 文字まで）にしてください。`);
  const plan = evePersonalPlan(o.plan);
  if (!plan || shelfCanonicalJson(plan) !== shelfCanonicalJson(o.plan)) fail(`${label}の設計案（plan）が、Eve の設計案の形に合いません。余分な欄や、長すぎる値が無いかを確かめてください。`);
  if (plan.workload !== stepRef) fail(`${label}の plan.workload が、工程「${stepRef}」と違います。`);
  if (eveBuildInstructions(o.instructions) === null) fail(`${label}の実行手順（instructions）は、空でない 900 文字までにしてください。`);
  const fixedPhrases = shelfArray(o.fixedPhrases, `${label}の決まり文句`, 1, 6).map((v, i) => {
    if (typeof v !== 'string' || !v.trim() || chars(v) > 20 || !shelfNoControl(v)) fail(`${label}の決まり文句 ${i + 1} は 1〜20 文字にしてください。`);
    return v as string;
  });
  const items = shelfArray(o.items, `${label}の問い`, EVE_SHELF_EXAM_RULES.itemsPerDesign, EVE_SHELF_EXAM_RULES.itemsPerDesign)
    .map((v, i) => readItem(v, `${label}の問い ${i + 1}`, fixedPhrases));
  // R6: 設計ごとに、決まり文句で答えるのが正しい問いが minFixedItems 以上。
  const fixedItems = items.filter((item) => item.includes.some((word) => fixedPhrases.includes(word))).length;
  if (fixedItems < EVE_SHELF_EXAM_RULES.minFixedItems) fail(`${label}: 決まり文句で答える問いが ${fixedItems} つです。${EVE_SHELF_EXAM_RULES.minFixedItems} つ以上にしてください（R6）。`);
  return { id: o.id as string, plan: plan as PersonalPlan & { workload: string }, instructions: o.instructions as string, fixedPhrases, items };
}

/** 例題の組を読む（設計書 3.1 の R2〜R6 と、形の検査）。落ちたら NoahAgentError。 */
export function readShelfExamSet(value: unknown): ShelfExamSet {
  const o = shelfExactObject(value, ['schema', 'id', 'stepRef', 'system', 'designs'], '例題の組');
  if (o.schema !== EVE_SHELF_EXAM_SET_SCHEMA) fail(`例題の組の schema は ${EVE_SHELF_EXAM_SET_SCHEMA} にしてください。`);
  const id = shelfRef(o.id, '例題の組の id'), stepRef = shelfRef(o.stepRef, '例題の組の stepRef');
  if (typeof o.system !== 'string' || !o.system.trim() || o.system.length > 2000) fail('例題の組の system は 1〜2000 文字にしてください。');
  const designs = shelfArray(o.designs, '見本の設計', EVE_SHELF_EXAM_RULES.designs, EVE_SHELF_EXAM_RULES.designs)
    .map((v, i) => readDesign(v, `見本の設計 ${i + 1}`, stepRef));
  const ids = designs.flatMap((d) => d.items.map((item) => item.id));
  if (new Set(ids).size !== ids.length) fail('例題の組の中で、問いの id が重なっています。');
  return { schema: EVE_SHELF_EXAM_SET_SCHEMA, id, stepRef, system: o.system as string, designs };
}

/** 本番の依頼と同じ形の 2 つの文（実行器の決まった文と、personalWorkPrompt）。 */
export function shelfExamMessages(set: ShelfExamSet, design: ShelfExamDesign, item: ShelfExamItem): ShelfExamMessage[] {
  return [
    { role: 'system', content: set.system },
    { role: 'user', content: personalWorkPrompt({ ...design.plan, build: { model: NOAH_CLOUD_MODEL, instructions: design.instructions } } as Parameters<typeof personalWorkPrompt>[0], item.input) },
  ];
}

/** 1 問に通ったか。本文が文字列で、stop で終わり、includes が全部入り、excludes が 1 つも入っていない時だけ true。 */
export function scoreShelfExamItem(item: ShelfExamItem, answer: Pick<ShelfExamAnswer, 'content' | 'finish'>): boolean {
  const content = answer.content;
  if (typeof content !== 'string' || answer.finish !== 'stop') return false;
  return item.includes.every((word) => content.includes(word)) && !item.excludes.some((word) => content.includes(word));
}

/** 下側の真ん中（小さい順に並べて floor((n - 1) / 2) 番目）。空なら 0。 */
export function shelfLowerMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function finishText(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 40 || !shelfNoControl(value)) fail(`${label}の finish は、制御文字の無い 1〜40 文字にしてください。`);
  return value as string;
}
function tokens(value: unknown, label: string): number | null {
  return value === null ? null : eveStepInt(value, label);
}
function ms(value: unknown, label: string): number {
  return eveStepInt(value, label, EVE_SHELF_MAX_MS);
}
function place(value: unknown): ShelfPlace {
  if (!PLACES.includes(value as ShelfPlace)) fail('動かす場所は cloud か device にしてください。');
  return value as ShelfPlace;
}

/** 答えの組から、測定の記録を作る。組の 10 問の全部が、ちょうど 1 回ずつ要る。答えの本文は入れない。 */
export function buildShelfExamRecord(input: {
  set: ShelfExamSet; setSha256: string; modelRef: string; place: ShelfPlace; measuredOn: string;
  answers: ShelfExamAnswer[]; costMilliYen: number | null;
}): ShelfExamRecord {
  const { set } = input;
  const modelRef = shelfModelRef(input.modelRef, 'モデルの名前');
  const examSetSha256 = shelfSha(input.setSha256, '例題の組の hash');
  const measuredOn = shelfRealDate(input.measuredOn, '測った日');
  const order = set.designs.flatMap((d) => d.items);
  const answers = shelfArray(input.answers, '答え', order.length, order.length) as ShelfExamAnswer[];
  const byId = new Map<string, ShelfExamAnswer>();
  for (const answer of answers) {
    if (!answer || typeof answer !== 'object' || typeof answer.id !== 'string') fail('答えの形を確かめてください。');
    if (byId.has(answer.id)) fail(`問い「${answer.id.slice(0, 40)}」の答えが 2 つあります。`);
    if (!order.some((item) => item.id === answer.id)) fail(`問い「${answer.id.slice(0, 40)}」は、この例題の組にありません。`);
    byId.set(answer.id, answer);
  }
  const items = order.map((item): ShelfExamRecordItem => {
    const answer = byId.get(item.id);
    if (!answer) fail(`問い「${item.id}」の答えがありません。`);
    return {
      id: item.id,
      passed: scoreShelfExamItem(item, answer),
      finish: finishText(answer.finish, `問い「${item.id}」`),
      ms: ms(answer.ms, `問い「${item.id}」の時間`),
      inputTokens: tokens(answer.inputTokens, `問い「${item.id}」の入力のトークン数`),
      outputTokens: tokens(answer.outputTokens, `問い「${item.id}」の出力のトークン数`),
    };
  });
  return {
    schema: EVE_SHELF_EXAM_SCHEMA, examSet: set.id, examSetSha256, modelRef, place: place(input.place), measuredOn,
    items, passed: items.filter((item) => item.passed).length, total: items.length,
    medianMs: shelfLowerMedian(items.map((item) => item.ms)),
    costMilliYen: input.costMilliYen === null ? null : eveStepInt(input.costMilliYen, '例題の実費'),
  };
}

/** 測定の記録を読む。数の辻褄（passed・total・medianMs）も確かめる。落ちたら NoahAgentError。 */
export function readShelfExamRecord(value: unknown): ShelfExamRecord {
  const o = shelfExactObject(value, ['schema', 'examSet', 'examSetSha256', 'modelRef', 'place', 'measuredOn', 'items', 'passed', 'total', 'medianMs', 'costMilliYen'], '測定の記録');
  if (o.schema !== EVE_SHELF_EXAM_SCHEMA) fail(`測定の記録の schema は ${EVE_SHELF_EXAM_SCHEMA} にしてください。`);
  const items = shelfArray(o.items, '測定の記録の問い', 1, 100).map((v, i): ShelfExamRecordItem => {
    const label = `測定の記録の問い ${i + 1}`;
    const item = shelfExactObject(v, ['id', 'passed', 'finish', 'ms', 'inputTokens', 'outputTokens'], label);
    if (typeof item.id !== 'string' || !DESIGN_ID.test(item.id)) fail(`${label}の id を確かめてください。`);
    if (typeof item.passed !== 'boolean') fail(`${label}の passed は true か false にしてください。`);
    return {
      id: item.id as string, passed: item.passed as boolean, finish: finishText(item.finish, label), ms: ms(item.ms, `${label}の時間`),
      inputTokens: tokens(item.inputTokens, `${label}の入力のトークン数`), outputTokens: tokens(item.outputTokens, `${label}の出力のトークン数`),
    };
  });
  if (new Set(items.map((item) => item.id)).size !== items.length) fail('測定の記録の中で、問いの id が重なっています。');
  const passed = eveStepInt(o.passed, '測定の記録の passed'), total = eveStepInt(o.total, '測定の記録の total');
  if (passed !== items.filter((item) => item.passed).length) fail('測定の記録の passed が、通った問いの数と合いません。');
  if (total !== items.length) fail('測定の記録の total が、問いの数と合いません。');
  const medianMs = ms(o.medianMs, '測定の記録の medianMs');
  if (medianMs !== shelfLowerMedian(items.map((item) => item.ms))) fail('測定の記録の medianMs が、問いの時間の真ん中と合いません。');
  return {
    schema: EVE_SHELF_EXAM_SCHEMA,
    examSet: shelfRef(o.examSet, '測定の記録の examSet'),
    examSetSha256: shelfSha(o.examSetSha256, '測定の記録の examSetSha256'),
    modelRef: shelfModelRef(o.modelRef, '測定の記録の modelRef'),
    place: place(o.place),
    measuredOn: shelfRealDate(o.measuredOn, '測定の記録の measuredOn'),
    items, passed, total, medianMs,
    costMilliYen: o.costMilliYen === null ? null : eveStepInt(o.costMilliYen, '測定の記録の costMilliYen'),
  };
}

/**
 * 例題の組を 1 回解かせる。設計の順・問いの順に、1 問ずつ infer を 1 回だけ呼ぶ（呼び直さない）。
 * infer が投げた問いは { content: null, finish: 'error' } として続ける。時間は now() の差。
 */
export async function runShelfExam(input: {
  set: ShelfExamSet; setSha256: string; modelRef: string; place: ShelfPlace; measuredOn: string;
  infer: ShelfExamInfer; now: () => number; costOf: (answers: ShelfExamAnswer[]) => number | null;
}): Promise<ShelfExamRecord> {
  // 制限の少ないモデルは、1 問も呼ばずに止める。
  shelfModelRef(input.modelRef, 'モデルの名前');
  const answers: ShelfExamAnswer[] = [];
  for (const design of input.set.designs) {
    for (const item of design.items) {
      const started = input.now();
      const elapsed = () => Math.max(0, Math.round(input.now() - started));
      try {
        const reply = await input.infer(shelfExamMessages(input.set, design, item));
        // 形のおかしい答えでも、測定は止めない（本文が文字列でなければ失敗、終わり方が読めなければ unknown、数が読めなければ null）。
        const finish = typeof reply?.finish === 'string' && reply.finish.length >= 1 && reply.finish.length <= 40 && shelfNoControl(reply.finish) ? reply.finish : 'unknown';
        const count = (n: unknown) => (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null);
        answers.push({ id: item.id, content: typeof reply?.content === 'string' ? reply.content : null, finish, ms: elapsed(), inputTokens: count(reply?.inputTokens), outputTokens: count(reply?.outputTokens) });
      } catch {
        answers.push({ id: item.id, content: null, finish: 'error', ms: elapsed(), inputTokens: null, outputTokens: null });
      }
    }
  }
  return buildShelfExamRecord({
    set: input.set, setSha256: input.setSha256, modelRef: input.modelRef, place: input.place, measuredOn: input.measuredOn,
    answers, costMilliYen: input.costOf(answers),
  });
}
