/**
 * 届いた成果の文を、文章と表に分ける（作業票 417 の 3.2）。Markdown の表だけを読み、値は変えない・補わない。
 * HTML は作らない。画面は、返した文字をそのまま文字として出す。表の形が崩れている時は、文章のまま返す。
 */
export type NoahResultBlock =
  | { kind: 'text'; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] };

/** 1 つの表として描く上限。超える表は、画面が固まらないように、文章のまま出す（中身は省かない）。 */
export const NOAH_RESULT_TABLE_LIMITS = { columns: 12, rows: 200 } as const;

/** `| a | b |` を欄に分ける。`\|` は欄の区切りではなく、文字の `|`。 */
function cells(line: string): string[] | null {
  const row = line.trim();
  if (!row.includes('|')) return null;
  const parts: string[] = [];
  let cell = '';
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '\\' && row[i + 1] === '|') { cell += '|'; i++; }
    else if (row[i] === '|') { parts.push(cell); cell = ''; }
    else cell += row[i];
  }
  parts.push(cell);
  if (row.startsWith('|')) parts.shift();
  if (row.endsWith('|') && !row.endsWith('\\|')) parts.pop();
  return parts.map((part) => part.trim());
}
const ruler = (row: string[] | null) => !!row?.length && row.every((cell) => /^:?-{1,}:?$/u.test(cell));
/** 欄の中の飾りのうち、意味が変わらない物だけを外す（太字の印と、改行の印）。 */
const plain = (cell: string) => cell.replace(/<br\s*\/?>/giu, '\n').replace(/\*\*([^*]+)\*\*/gu, '$1');

export function noahResultBlocks(source: string): NoahResultBlock[] {
  const lines = source.replace(/\r\n?/gu, '\n').split('\n');
  const blocks: NoahResultBlock[] = [];
  let text: string[] = [];
  const flush = () => {
    const joined = text.join('\n').replace(/^\n+|\s+$/gu, '');
    if (joined) blocks.push({ kind: 'text', text: joined });
    text = [];
  };
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/u.test(lines[i])) fenced = !fenced;
    const head = fenced ? null : cells(lines[i]);
    const width = head?.length ?? 0;
    if (head && width >= 2 && width <= NOAH_RESULT_TABLE_LIMITS.columns && ruler(cells(lines[i + 1] ?? '')) && cells(lines[i + 1])!.length === width) {
      const rows: string[][] = [];
      let at = i + 2, whole = true;
      for (; at < lines.length && lines[at].trim(); at++) {
        const row = cells(lines[at]);
        if (!row) break;
        // 欄が多い行は、どの列の値か決められない。少ない行の足りない欄は、空のまま出す。
        if (row.length > width) { whole = false; break; }
        rows.push([...row, ...Array<string>(width - row.length).fill('')].map(plain));
      }
      if (whole && rows.length && rows.length <= NOAH_RESULT_TABLE_LIMITS.rows) {
        flush();
        blocks.push({ kind: 'table', head: head.map(plain), rows });
        i = at - 1;
        continue;
      }
    }
    text.push(lines[i]);
  }
  flush();
  return blocks;
}
