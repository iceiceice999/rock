import probes from '../data/noah-tool-probe-inputs.json' with { type: 'json' };
import parts from '../data/noah-part-cards.json' with { type: 'json' };
import type { NoahStep, NoahStepExample } from './noah-steps.ts';
import { noahPlainInputLabel } from './noah-pain-words.ts';

/**
 * 「頼むとこう返る」の見本（仕様書 251 の 3.2）。通信しない。サーバーだけで 2 つの表を読む。
 * - data/noah-tool-probe-inputs.json: 運営が本番で 1 回ずつ動かして確かめた入力（id・tool・input・expect）。
 * - data/noah-part-cards.json: 動いて成果が返った道具（server・tool・ranAt・evidence）。
 * 返った成果の全文は、どこにも残していない。ですから、入れた物と「成果に何があったか」だけを出す。作った例は返さない。
 */
type Probe = { id: string; tool: string; input: Record<string, unknown>; expect: string };
type Part = { server: string; tool: string; ranAt?: string | null; evidence?: string | null };

const key = (series: string, tool: string) => `${series}\u0000${tool}`;
const PROBES = new Map<string, Probe>();
for (const probe of (probes as unknown as { entries: Probe[] }).entries) {
  if (typeof probe?.id === 'string' && typeof probe.tool === 'string' && probe.input && typeof probe.input === 'object' && typeof probe.expect === 'string' && !PROBES.has(key(probe.id, probe.tool))) PROBES.set(key(probe.id, probe.tool), probe);
}
const PARTS = new Map<string, Part>();
for (const part of (parts as unknown as { cards: Part[] }).cards) {
  if (typeof part?.server === 'string' && typeof part.tool === 'string' && !PARTS.has(key(part.server, part.tool))) PARTS.set(key(part.server, part.tool), part);
}

/** 入れた値を、人が読める形にする。文字はそのまま、並びは「、」でつなぐ。 */
function valueText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(valueText).join('、');
  return value === null || value === undefined ? '' : JSON.stringify(value);
}

/** 入力を 1 行にする。欄が 1 つなら、その値。複数なら「欄の人の言葉: 値」を「、」でつなぐ。 */
export function noahDetailExampleInputText(input: Readonly<Record<string, unknown>>): string {
  const entries = Object.entries(input);
  if (entries.length === 1) return valueText(entries[0][1]);
  return entries.map(([field, value]) => `${noahPlainInputLabel(field, 'ja')}: ${valueText(value)}`).join('、');
}

/** ただの語（文字・数字と、間の空白・ハイフン・アポストロフィ・£）。正規表現の記号（\\ . [ ] ( ) * + ? など）を含まない。 */
const WORD = /^[\p{L}\p{N}£](?:[\p{L}\p{N}£ '’-]*[\p{L}\p{N}£])?$/u;

/**
 * 表の expect（成果に入っているはずの語の正規表現。例 milk・SPF|DMARC|MX・\d）を、人が読める語の並びにする。
 * 「|」で分けたどの選択肢も、ただの語の時だけ返す（画面が「SPF」か「DMARC」か「MX」の形で出す）。それ以外は null。
 */
export function noahDetailExpectWords(expect: string): string[] | null {
  const words = expect.split('|');
  return words.every((word) => WORD.test(word)) ? words : null;
}

/** 表に、その系列と道具の行がある時だけ、見本を返す。無い時は null。 */
export function noahDetailExample(seriesId: string, tool: string): NoahStepExample | null {
  const probe = PROBES.get(key(seriesId, tool));
  if (!probe) return null;
  const part = PARTS.get(key(seriesId, tool));
  return {
    input: structuredClone(probe.input),
    inputText: noahDetailExampleInputText(probe.input),
    expect: probe.expect,
    expectWords: noahDetailExpectWords(probe.expect),
    ranAt: typeof part?.ranAt === 'string' && part.ranAt ? part.ranAt : null,
    evidence: typeof part?.evidence === 'string' && part.evidence ? part.evidence : null,
  };
}

/** 道具の工程に、見本（example）を載せる。系列の鍵は、前から順に試す（候補の ID と、系列の ID）。補えない時は、同じ物を返す。 */
export function noahWithToolExamples<T extends { steps: readonly NoahStep[] }>(explanation: T, seriesIds: readonly string[]): T {
  let changed = false;
  const steps = explanation.steps.map((step) => {
    if (!step.id.startsWith('tool:') || step.example) return step;
    const example = seriesIds.map((series) => noahDetailExample(series, step.label)).find(Boolean);
    if (!example) return step;
    changed = true;
    return { ...step, example };
  });
  return changed ? { ...explanation, steps } : explanation;
}
