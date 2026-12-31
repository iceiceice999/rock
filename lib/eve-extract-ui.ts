import type { ExtractAsk, ExtractRow } from './eve-extract.ts';
import { extractText } from './eve-extract.ts';

export function checkedExtractInput(ask: ExtractAsk, raw: string): {ask: ExtractAsk; raw: string} {
  const text = extractText(raw);
  const find = extractText(ask.find);
  const fields = ask.fields.map(field => extractText(field));
  if (!text || !find) throw Error('文章と、何を探すかを入力してください。');
  if (fields.length < 1 || fields.length > 6 || fields.some(field => !field || /[|\n]/u.test(field))) {
    throw Error('項目名を1〜6個、区切り記号「|」や改行を含めずに入力してください。');
  }
  if (new Set(fields.map(field => field.normalize('NFKC').toLowerCase())).size !== fields.length) {
    throw Error('重複している項目名を確認してください。');
  }
  if (text.length > 12000 || find.length > 200 || fields.some(field => field.length > 80)) {
    throw Error('文章や項目が長すぎます。短く分けてください。');
  }
  return {ask: {find, fields}, raw: text};
}

/** Excel等が入力文や見出しを数式として実行しないようにする。元の表示は変えない。 */
function csvCell(value: string) {
  const safe = /^[\s\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function extractCsv(fields: string[], rows: ExtractRow[]): string {
  return [[...fields, '根拠の行'], ...rows.map(row => [...row.values, row.line])]
    .map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
