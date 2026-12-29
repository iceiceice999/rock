// 抜き出した結果を、欄の名前・画面の表・コピー・CSV の形にする。通信も保存もしない。

/** 「品物、個数、値段」のように区切った欄の名前（1〜6個）。多い時は、黙って捨てずに断る。 */
export function parseExtractFields(input: string): string[] {
  const fields = input.split(/[、,，،]/u).map(field => field.trim()).filter(Boolean);
  if (!fields.length || fields.length > 6) throw Error('抜き出す項目を、1〜6個で入れてください。');
  return fields;
}

/** 見出しの行と中身。最後の列は、根拠の行。 */
export const extractTable = (fields: string[], rows: { values: string[]; line: string }[], lineHead: string): string[][] =>
  [[...fields, lineHead], ...rows.map(row => [...row.values, row.line])];

// 表計算ソフトが式として動かす始まりには、先に ' を付ける。
const inert = (cell: string) => /^[=+\-@\t\r]/u.test(cell) ? "'" + cell : cell;
const quoted = (cell: string) => `"${cell.replace(/"/gu, '""')}"`;

/** 保存する CSV。Excel が日本語を読めるように、BOM を付ける。 */
export const extractCsv = (table: string[][]) => '\uFEFF' + table.map(row => row.map(cell => quoted(inert(cell))).join(',') + '\r\n').join('');

/** コピーして表に貼る、タブ区切り。 */
export const extractTsv = (table: string[][]) => table.map(row => row.map(cell => {
  const one = inert(cell).replace(/[\t\r\n]+/gu, ' ');
  return one.startsWith('"') ? quoted(one) : one;
}).join('\t')).join('\n');
