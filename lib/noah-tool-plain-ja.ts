import catalog from '../data/noah-tool-plain-ja.json' with { type: 'json' };
import type { NoahStep } from './noah-steps.ts';
import { noahPlainInputLabel } from './noah-pain-words.ts';

/**
 * 道具の、使う人に向けた言葉（同梱の写し。data/noah-tool-plain-ja.json。仕様書 251 の 3.1）。
 *
 * Claude（Opus）が、提供者の説明と入力の定義だけを読んで書き、決まった規則の確かめ（lib/noah-tool-plain-rules.ts）に通った物。
 * 今の道具の説明（提供者の文の最初の 1 文）と 1 字でも違えば使わない（提供者が説明を変えたら、古い言葉を出さない）。
 * 提供者の元の文は、工程の note のまま残す（spec-74）。lib/noah-tool-summary-ja.ts と同じ作り。サーバーだけで読む。
 */
export type NoahToolPlainJa = { name: string; line: string; inputs: Record<string, string> };
type Entry = NoahToolPlainJa & { summary: string };
const SERIES = (catalog as unknown as { schema: string; series: Record<string, Record<string, Entry[]>> }).series;

export function noahBundledToolPlainJa(seriesId: string, tool: string, summary: string): NoahToolPlainJa | null {
  const tools = Object.hasOwn(SERIES, seriesId) ? SERIES[seriesId] : null;
  const entries = tools && Object.hasOwn(tools, tool) ? tools[tool] : null;
  const found = Array.isArray(entries) ? entries.find((entry) => entry.summary === summary) : undefined;
  return found ? { name: found.name, line: found.line, inputs: { ...found.inputs } } : null;
}

/** 工程の「受け取る物」（「query（文字）」「limit（数・任意）」）から、欄の名前だけを取り出す。 */
const fieldOf = (input: string) => /^(.*?)（[^）]*）$/u.exec(input)?.[1] ?? input;

/**
 * 道具の工程（id が tool: で始まり、label が道具の名前、note が提供者の説明）に、
 * labelJa（道具の名前）・plainJa（1 行）・inputsJa（入れる物の名前 → 人の言葉）を足す。形はそのまま。補えない時は、同じ物を返す。
 * 言葉の無い道具でも、inputsJa には、欄の名前を noahPlainInputLabel で人の言葉にした物を入れる（query →「探したい言葉」。仕様書 251 の 3.1）。
 * 言葉のある道具は、書いた言葉が勝つ。日本語以外の画面は、inputsJa を使わない。
 */
export function noahWithToolPlainJa<T extends { steps: readonly NoahStep[] }>(explanation: T, seriesId: string): T {
  let changed = false;
  const steps = explanation.steps.map((step) => {
    if (!step.id.startsWith('tool:') || step.labelJa || step.inputsJa) return step;
    const labels = Object.fromEntries((step.flow?.inputs ?? []).map(fieldOf).map((field) => [field, noahPlainInputLabel(field, 'ja')]));
    const plain = step.note ? noahBundledToolPlainJa(seriesId, step.label, step.note) : null;
    if (!plain && Object.keys(labels).length === 0) return step;
    changed = true;
    return plain ? { ...step, labelJa: plain.name, plainJa: plain.line, inputsJa: { ...labels, ...plain.inputs } } : { ...step, inputsJa: labels };
  });
  return changed ? { ...explanation, steps } : explanation;
}
