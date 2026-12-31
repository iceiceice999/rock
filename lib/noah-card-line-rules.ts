/**
 * カードの「書いた言葉」（data/noah-card-lines.json の 1 行）の、決まった規則の確かめ（作業票 401。設計は docs/noah/agent-card-and-referral-20261225.md の 5.4）。
 * 通信しない。モデルに聞かない。字数は、文字（コードポイント）で数える。言い過ぎていないか・元の文と合うかは、人が見る。
 */
import { noahPinNumbers } from './noah-pin-writing.ts';
import { NOAH_TOOL_PLAIN_AI_WORDS, NOAH_TOOL_PLAIN_PROMISE_WORDS } from './noah-tool-plain-rules.ts';
import type { NoahPinTopic } from './noah-pins.ts';

export type NoahCardLineEntry = { summary?: unknown; pain?: unknown; give?: unknown; get?: unknown; tool?: unknown };
export type NoahCardLineSource = {
  name: string; summary: string; summaryJa: string | null; topic: NoahPinTopic; pain: string | null;
  tools: readonly { label: string; name: string | null; line: string | null; description: string }[];
};

/** 約束と、いちばんを名乗る言葉。 */
export const NOAH_CARD_LINE_PROMISE_WORDS = [...NOAH_TOOL_PLAIN_PROMISE_WORDS, '最強', '最高', '日本一', '世界一', '業界初', 'No.1', 'ナンバーワン', '唯一', '完全', '100%', '誰でも', '簡単に'] as const;
/** あおる言葉。「損」は、「破損」「損益」のような別の語では当てない。 */
export const NOAH_CARD_LINE_PUSH_WORDS = ['今すぐ', '急いで', '急げ', '損する', '損を', '損しない', '危険', '手遅れ', '後悔', '知らないと', 'やばい'] as const;
export const NOAH_CARD_LINE_RESULT_WORDS = ['治る', '治り', '痩せ', '受かる', '合格でき', '勝てる', '増やせる'] as const;
/** 人が 1 件ずつ見るまで書かない分野（お金・健康・法律）。 */
const SENSITIVE = /健康|医療|医薬|薬|サプリ|診断|治療|患者|病院|血液|病気|症状|法律|法令|条文|税金|売上税|オプション取引|弁護|訴訟|裁判|投資|保険|ローン|株価|\b(?:health\w*|medic\w*|clinic\w*|drugs?|pharma\w*|supplements?|diagnos\w*|patients?|blood|diseases?|symptoms?|laws?|statut\w*|tax\w*|legal|lawyers?|attorneys?|litigation|courts?|invest\w*|insurance|loans?|mortgages?|stocks?|trading)\b/iu;
export const noahCardLineSensitive = (source: Pick<NoahCardLineSource, 'name' | 'summary' | 'summaryJa' | 'topic'>) =>
  source.topic === 'money' || SENSITIVE.test([source.name, source.summary, source.summaryJa ?? ''].join('\n'));

const JAPANESE = /[぀-ヿ一-鿿]/u;
const length = (text: string) => Array.from(text).length;
const latin = (text: string) => text.normalize('NFKC').match(/[A-Za-z]{3,}/gu)?.map((word) => word.toLowerCase()) ?? [];

/** 規則に当たれば、理由の文を返す。通れば null。 */
export function noahCardLineProblem(entry: NoahCardLineEntry, source: NoahCardLineSource): string | null {
  const { pain, give, get, tool, summary } = entry;
  if (summary !== source.summary) return '提供者の説明が、書いた時と違う';
  const about = source.tools.find((one) => one.label === tool);
  if (!about) return `道具「${String(tool)}」が、今の一覧に無い`;
  if (typeof pain !== 'string' || length(pain) < 8 || length(pain) > 26 || !pain.endsWith('。') || !JAPANESE.test(pain)) return `pain が 8〜26 字の「。」で終わる日本語でない（${typeof pain === 'string' ? length(pain) : 0} 字）`;
  const things = { give, get };
  for (const [key, value] of Object.entries(things)) {
    if (typeof value !== 'string' || length(value) < 2 || length(value) > 12 || /[。、]$/u.test(value)) return `${key} が 2〜12 字の物の名前でない（${typeof value === 'string' ? length(value) : 0} 字）`;
  }
  const all = [pain, give as string, get as string].join('\n');
  for (const [why, words] of [['AI に向けた言い方', NOAH_TOOL_PLAIN_AI_WORDS], ['約束の言葉', NOAH_CARD_LINE_PROMISE_WORDS], ['あおる言葉', NOAH_CARD_LINE_PUSH_WORDS], ['結果を言い切る言葉', NOAH_CARD_LINE_RESULT_WORDS]] as const) {
    const hit = words.find((word) => all.toLowerCase().includes(word.toLowerCase()));
    if (hit) return `${why}「${hit}」`;
  }
  if (/\p{Extended_Pictographic}|[#＃@＠！!？?]|https?/iu.test(all)) return '絵文字・記号・URL が入っている';
  const original = [source.name, source.summary, source.summaryJa ?? '', source.pain ?? '', ...source.tools.flatMap((one) => [one.label, one.name ?? '', one.line ?? '', one.description])];
  const numbers = new Set(original.flatMap(noahPinNumbers)), number = noahPinNumbers(all).find((value) => !numbers.has(value));
  if (number) return `元の文に無い数「${number}」`;
  const words = new Set(original.flatMap(latin)), word = latin(all).find((value) => !words.has(value));
  if (word) return `元の文に無い英字の語「${word}」`;
  for (const [key, value] of Object.entries(things)) if (!JAPANESE.test(value as string) && !/^[A-Za-z0-9 .-]+$/u.test(value as string)) return `${key} が日本語でも英単語でもない`;
  return null;
}
