/** 端末で使う部品。入出力の対応が無いときだけ、列名を位置に変えて eve-glue の部品を作る。 */
import { actionPrice, jevActionAdapter, spreadsheetValue, tableValue } from './jev-action-result.ts';
import { runEveGlue, type EveGlueSpec } from './eve-glue.ts';
import { ActionInputError, type ActionInput, type ActionTable } from './eve-action-input.ts';
import type { EveActionPart } from './eve-action-route.ts';

export type ActionTool = EveActionPart & {
  label: string;
  run: (data: ActionTable) => ActionTable;
};
export type ActionBinding = Pick<EveActionPart, 'id' | 'version' | 'consumes' | 'produces'>;
export type Adapter = { indices: number[]; width: number; batched: boolean };
export const binding = ({ id, version, consumes, produces }: EveActionPart): ActionBinding =>
  ({ id, version, consumes: [...consumes], produces });

function tool(name: string, before: string, after: string, label: string, run: ActionTool['run'], cost = 1): ActionTool {
  return { id: 'local-' + name, version: 'v1', tool: name, capability: 'local.' + name, consumes: [before], produces: after, verified: true, cost, label, run };
}

export function makeFieldAdapter(adapter: Adapter, input: ActionInput): ActionTool {
  const { indices, width } = adapter;
  if (width !== input.table.columns.length || !indices.length || indices.length > 24 ||
      JSON.stringify(indices) !== JSON.stringify(input.selection) || indices.some(n => !Number.isInteger(n) || n < 0 || n >= width)) {
    throw new ActionInputError('保存した変換と新しい表の列が一致しません。');
  }
  const fields = Object.fromEntries(indices.map((from, i) => ['f' + i,'c' + from]));
  const sample = Array.from({ length: width }, (_, i) => '例' + i);
  const record = (row: string[]) => Object.fromEntries(row.map((s,i) => ['c' + i,s]));
  const spec: EveGlueSpec = {
    schema: 'eve-glue/1', ops: [{ op: 'map', from: 'rows', as: 'selected', fields }],
    tests: [
      { input: { rows: [] }, expected: { selected: [] } },
      { input: { rows: [record(sample)] }, expected: { selected: [Object.fromEntries(indices.map((j,i) => ['f' + i,sample[j]]))] } },
    ],
  };
  if (!jevActionAdapter(spec,width,indices)) throw new ActionInputError('列の変換が検査に通りませんでした。');
  const part = tool(adapter.batched ? 'map-batches' : 'map-fields', 'rows', 'fields',
    adapter.batched ? '分割して必要な列に組み替える' : '必要な列に組み替える', table => {
    const result: Record<string,string>[] = [];
    const size = adapter.batched ? 12 : Math.max(1,table.rows.length);
    for (let start = 0; start < table.rows.length; start += size) {
      const rows = table.rows.slice(start,start + size).map(record);
      result.push(...(runEveGlue(spec, { rows }).selected as Record<string,string>[]));
    }
    return { columns: input.labels, rows: result.map(row => indices.map((_,i) => row['f' + i])) };
  });
  part.version = [adapter.batched ? 'v2' : 'v1',width,...indices].join('-');
  return part;
}

function prices(table: ActionTable, input: ActionInput) {
  let unit: string | undefined;
  return table.rows.map(row => {
    const p = actionPrice(row[input.price]);
    if (!p) throw new ActionInputError('価格を数値として読めない行があります。見込みの金額で補わずに止めました。');
    if (unit !== undefined && unit !== p.unit) throw new ActionInputError('通貨・単位が異なる行があります。同じ単位にそろえてください。');
    unit = p.unit;
    return { row, value: p.amount };
  });
}

const unique = (table: ActionTable) => {
  const seen = new Set<string>();
  const rows = table.rows.filter(row => {
    const key = JSON.stringify(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...table, rows };
};

export function actionTools(input: ActionInput): ActionTool[] {
  const names = { csv: 'CSVを読む', tsv: 'タブ区切りの表を読む', json: 'JSONを読む', url: '本文からURLを抽出', lines: '一行ずつ読む' };
  const tools = [
    tool('read-' + input.source, 'input', 'rows', names[input.source], () => input.table),
    tool('distinct', 'fields', 'unique', '同じ内容の行を一つにまとめる', unique),
  ];
  // 列の選択・並び替えが要らない場合だけそのまま受け渡せる。
  if (input.selection.length === input.table.columns.length && input.selection.every((n,i) => n === i && input.labels[i] === input.table.columns[i])) {
    tools.push(tool('identity', 'rows', 'fields', '見出しと列数を確認する', t => t));
  }
  let from = input.distinct ? 'unique' : 'fields';
  if (input.order) {
    const asc = input.order === 'asc';
    tools.push(tool('sort-' + input.order, from, 'ordered', asc ? '価格の安い順に並べる' : '価格の高い順に並べる', t => {
      const sorted = prices(t,input).sort((a,b) => asc ? a.value - b.value : b.value - a.value);
      return { ...t, rows: sorted.map(s => s.row) };
    }));
    from = 'ordered';
  }
  if (input.conflicts) {
    tools.push(tool('conflicts', from, 'reviewed', '同じ商品の価格の食い違いを明示する', t => {
      const first = new Map<string,number>(), conflict = new Set<string>();
      for (const { row, value } of prices(t, input)) {
        const name = row[input.item];
        if (!name.trim() || t.columns.includes('確認票')) throw new ActionInputError('商品名の空欄か、確認票と同名の列があります。');
        if (first.has(name) && first.get(name) !== value) conflict.add(name);
        first.set(name,value);
      }
      return { columns: [...t.columns,'確認票'], rows: t.rows.map(row => [...row, conflict.has(row[input.item]) ? '価格が不一致' : '']) };
    }));
    from = 'reviewed';
  }
  const formats = { csv: 'CSV', json: 'JSON', table: '比較表', list: '一覧' };
  tools.push(tool('render-' + input.format, from, 'result', formats[input.format] + 'にする', t => t));
  return tools;
}

/** 生成物は画面上のテキストだけ。HTMLや数式として実行しない。 */
export function renderAction(input: ActionInput, result: ActionTable): string {
  const { columns, rows } = result;
  if (input.format === 'list') return rows.map(r => r[0]).join('\n');
  if (input.format === 'json') return JSON.stringify(rows.map(row => Object.fromEntries(columns.map((k,i) => [k,row[i]]))), null, 2);
  if (input.format === 'csv') return [columns,...rows].map(row => row.map(s => {
    const safe = spreadsheetValue(s);
    return /[",\r\n]/u.test(safe) ? '"' + safe.replaceAll('"','""') + '"' : safe;
  }).join(',')).join('\r\n');
  return [columns,columns.map(() => '---'),...rows].map(row => '| ' + row.map(tableValue).join(' | ') + ' |').join('\n');
}
