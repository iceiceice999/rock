/** 端末内の試運転を照合する。担当の作成、採用、外部操作の権限は持たない。 */
import { actionBytes, actionDelimited, type ActionInput, type ActionTable } from './eve-action-input.ts';
import { eveGlueTestsPass, runEveGlue, type EveGlueSpec } from './eve-glue.ts';

/** 作り手が用意した固定例だけに頼らず、列ごとに異なる値を入れ替えて確認する。 */
export function jevActionAdapter(spec: EveGlueSpec, width: number, columns: readonly number[]): boolean {
  if (spec.ops.length !== 1 || spec.ops[0].op !== 'map' || !eveGlueTestsPass(spec)) return false;
  const values = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: width }, (_, k) => i === 1 && k % 2 ? '' : '検査,' + i + '/' + k));
  const rows = values.map(row => Object.fromEntries(row.map((s,k) => ['c' + k,s])));
  const out = runEveGlue(spec, { rows }).selected;
  return Array.isArray(out) && out.length === rows.length && out.every((record, i) =>
    record && Object.keys(record).length === columns.length && columns.every((k,j) => record['f' + j] === values[i][k]));
}

export function actionPrice(s: string): { amount: number; unit: string } | null {
  const m = /^\s*([¥$€]|CNY|JPY|RMB|USD)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?\s*(円|元|ドル|CNY|JPY|RMB|USD)?\s*$/iu.exec(s.normalize('NFKC'));
  if (!m || (m[1] && m[4])) return null;
  const amount = Number(m[2].replaceAll(',', '') + (m[3] ?? '').padEnd(4, '0'));
  const unit = (m[1] || m[4] || '').toUpperCase();
  return Number.isSafeInteger(amount) ? { amount, unit: ({ 円: 'JPY', 元: 'CNY', RMB: 'CNY', ドル: 'USD', '$': 'USD' } as Record<string,string>)[unit] ?? unit } : null;
}
export const spreadsheetValue = (s: string) => /^[\s\p{Cc}]*[=+@\-＝＋＠－]/u.test(s) || /^[\t\r\n]/u.test(s) ? "'" + s : s;
export const tableValue = (s: string) => s.replaceAll('\\','\\\\').replaceAll('|','\\|').replace(/\r\n|\r|\n/gu,'<br>');

function outputMatches(input: ActionInput, t: ActionTable, output: string): boolean {
  if (input.format === 'csv') {
    const back = actionDelimited(output, ',');
    return JSON.stringify(back) === JSON.stringify([t.columns, ...t.rows].map(row => row.map(spreadsheetValue)));
  }
  if (input.format === 'json') {
    const records: unknown = JSON.parse(output);
    return Array.isArray(records) && records.length === t.rows.length && records.every((row, i) =>
      row && Object.keys(row).length === t.columns.length && t.columns.every((k,j) => Object.hasOwn(row,k) && row[k] === t.rows[i][j]));
  }
  if (input.format === 'list') return output === t.rows.map(row => row[0]).join('\n');
  const lines = output.split('\n');
  return lines.length === t.rows.length + 2 && lines[1] === '| ' + t.columns.map(() => '---').join(' | ') + ' |'
    && [t.columns, ...t.rows].every((row,i) => lines[i ? i+1 : 0] === '| ' + row.map(tableValue).join(' | ') + ' |');
}

/** 元の表から独立に多重集合と不一致を作る。順番だけ正しい、行が消えた、価格が変わった場合も落とす。 */
export function jevActionResult(input: ActionInput, result: ActionTable, output: string): boolean {
  try {
    if (!output.trim() || actionBytes(output) > 65536 || result.rows.length === 0) return false;
    const labels = input.conflicts ? [...input.labels,'確認票'] : input.labels;
    if (JSON.stringify(result.columns) !== JSON.stringify(labels)) return false;
    const expected = new Map<string, number>(), prices = new Map<string, Set<number>>(), units = new Set<string>();
    const position = new Map<string, number[]>();
    for (const [index, row] of input.table.rows.entries()) {
      const fields = input.selection.map(n => row[n]);
      const key = JSON.stringify(fields);
      if (!position.has(key)) position.set(key, []);
      if (!input.distinct || !expected.has(key)) position.get(key)!.push(index);
      expected.set(key, input.distinct ? 1 : (expected.get(key) ?? 0) + 1);
      if (input.order || input.conflicts) {
        const p = actionPrice(fields[input.price]);
        if (!p) return false;
        units.add(p.unit);
        const name = fields[input.item];
        if (input.conflicts && !name?.trim()) return false;
        if (!prices.has(name)) prices.set(name, new Set());
        prices.get(name)!.add(p.amount);
      }
    }
    if (units.size > 1) return false;
    let last: number | undefined;
    let lastIndex = -1;
    for (const row of result.rows) {
      if (row.length !== labels.length) return false;
      const key = JSON.stringify(row.slice(0, input.selection.length)), remaining = expected.get(key) ?? 0;
      if (remaining === 0) return false;
      const index = position.get(key)?.shift();
      if (index === undefined || ((!input.order || actionPrice(row[input.price])?.amount === last) && index <= lastIndex)) return false;
      lastIndex = index;
      expected.set(key, remaining - 1);
      if (input.conflicts && row.at(-1) !== ((prices.get(row[input.item])?.size ?? 0) > 1 ? '価格が不一致' : '')) return false;
      if (input.order) {
        const next = actionPrice(row[input.price])!.amount;
        if (last !== undefined && (input.order === 'asc' ? next < last : next > last)) return false;
        last = next;
      }
    }
    return [...expected.values()].every(n => n === 0) && outputMatches(input, result, output);
  } catch { return false; }
}
