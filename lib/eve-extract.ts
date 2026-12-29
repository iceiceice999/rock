// メモから、やる事・担当・期限を抜き出す。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルは、メモにある言葉をそのまま写すだけ。写した言葉がメモに無ければ、コードが捨てる。根拠の行は、コードが見つける。
export type ExtractItem = { task: string; who: string; due: string };
export type ExtractFound = ExtractItem & { line: string };
export const EXTRACT_SYSTEM = 'List the tasks still to be done in the memo as JSON. Copy words exactly from the memo. task: what to do. who: the person in charge, or "". due: the deadline, or "". Skip finished or cancelled things. If there is no task, answer [].';
export const EXTRACT_MAX = 8;

export const extractMemo = (raw: string) => raw.replace(/\r\n?/gu, '\n').replace(/[^\P{Cc}\n]/gu, ' ').replace(/[ \t]+/gu, ' ').trim();
/** モデルへ渡す文。学習の時と1文字も変えない。 */
export const extractPrompt = (raw: string) =>
  `<|im_start|>system\n${EXTRACT_SYSTEM}<|im_end|>\n<|im_start|>user\n${extractMemo(raw).replace(/<\|/gu, '< |')}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
export const extractGrammar = () => [
  `root ::= "[" (item ("," item){0,${EXTRACT_MAX - 1}})? "]"`,
  'item ::= "{\\"task\\":" full ",\\"who\\":" text ",\\"due\\":" text "}"',
  'full ::= "\\"" char{1,120} "\\""',
  'text ::= "\\"" char{0,60} "\\""',
  'char ::= [^"\\\\\\x00-\\x1F]',
].join('\n');
export const extractAnswer = (items: ExtractItem[]) => JSON.stringify(items.map(({ task, who, due }) => ({ task, who, due })));

/** 答えを読む。メモに無い言葉で書かれた物は、dropped に数えて捨てる。担当と期限だけが無い時は、空にする。 */
export function readExtract(raw: string, answer: string): { items: ExtractFound[]; dropped: number } {
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw Error('抜き出しを読めませんでした。'); }
  if (!Array.isArray(value) || value.length > EXTRACT_MAX) throw Error('抜き出しを読めませんでした。');
  const memo = extractMemo(raw), lines = memo.split('\n'), items: ExtractFound[] = [], seen = new Set<string>();
  let dropped = 0;
  for (const row of value as Partial<ExtractItem>[]) {
    if (!row || typeof row.task !== 'string' || typeof row.who !== 'string' || typeof row.due !== 'string') throw Error('抜き出しを読めませんでした。');
    const task = row.task.trim(), who = memo.includes(row.who.trim()) ? row.who.trim() : '', due = memo.includes(row.due.trim()) ? row.due.trim() : '';
    const key = JSON.stringify([task, who, due]);
    if (!task || !memo.includes(task) || seen.has(key)) { dropped++; continue; }
    seen.add(key);
    items.push({ task, who, due, line: lines.find(line => line.includes(task))?.trim() ?? '' });
  }
  return { items, dropped };
}
