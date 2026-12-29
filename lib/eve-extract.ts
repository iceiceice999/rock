// 文章から、頼まれた項目を抜き出す。項目は、使う人がその場で決める（例: 品物・個数・値段）。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルは、文章にある言葉をそのまま写すだけ。写した言葉が文章に無ければ、コードが捨てる。根拠の行は、コードが見つける。
export type ExtractAsk = { find: string; fields: string[] };
export type ExtractRow = { values: string[]; line: string };
export const EXTRACT_SYSTEM = 'Fill in the fields from the text. Copy words exactly from the text. Write one list per item, in the order of the fields. Write "" when the text does not say. If a value was corrected, use the corrected one. Leave out what was cancelled. If there is nothing, answer [].';
export const EXTRACT_MAX = 12;

export const extractText = (raw: string) => raw.replace(/\r\n?/gu, '\n').replace(/[^\P{Cc}\n]/gu, ' ').replace(/[ \t]+/gu, ' ').trim();
const word = (raw: string) => extractText(raw).replace(/\s+/gu, ' ').replace(/<\|/gu, '< |');
/** モデルへ渡す文。学習の時と1文字も変えない。 */
export function extractPrompt(ask: ExtractAsk, raw: string): string {
  if (!ask.fields.length || ask.fields.length > 6 || ask.fields.some(field => !word(field))) throw Error('抜き出す項目を、1〜6個で入れてください。');
  return `<|im_start|>system\n${EXTRACT_SYSTEM}<|im_end|>\n<|im_start|>user\nFind: ${word(ask.find)}\nFields: ${ask.fields.map(word).join(' | ')}\nText:\n${extractText(raw).replace(/<\|/gu, '< |')}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}
/** 項目の数と同じ数の言葉しか書けない（GBNF）。 */
export const extractGrammar = (ask: ExtractAsk) => [
  `root ::= "[" (row ("," row){0,${EXTRACT_MAX - 1}})? "]"`,
  `row ::= "[" ${ask.fields.map(() => 'text').join(' "," ')} "]"`,
  'text ::= "\\"" char{0,120} "\\""',
  'char ::= [^"\\\\\\x00-\\x1F]',
].join('\n');
export const extractAnswer = (rows: string[][]) => JSON.stringify(rows);

/** 答えを読む。文章に無い言葉は空にし、missing に数える。全部が空の行と、同じ行は捨てる。 */
export function readExtract(ask: ExtractAsk, raw: string, answer: string): { rows: ExtractRow[]; missing: number } {
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw Error('抜き出しを読めませんでした。'); }
  if (!Array.isArray(value) || value.length > EXTRACT_MAX) throw Error('抜き出しを読めませんでした。');
  const text = extractText(raw), lines = text.split('\n'), rows: ExtractRow[] = [], seen = new Set<string>();
  let missing = 0;
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== ask.fields.length || !row.every(part => typeof part === 'string')) throw Error('抜き出しを読めませんでした。');
    const values = (row as string[]).map(part => { const clean = part.trim(); if (!clean || text.includes(clean)) return clean; missing++; return ''; });
    const key = JSON.stringify(values), first = values.find(Boolean);
    if (!first || seen.has(key)) continue;
    seen.add(key);
    // 一番多くの言葉が入っている行を、根拠として見せる。
    const best = lines.reduce((top, line) => { const hit = values.filter(part => part && line.includes(part)).length; return hit > top.hit ? { hit, line } : top; }, { hit: 0, line: '' });
    rows.push({ values, line: best.line.trim() });
  }
  return { rows, missing };
}
