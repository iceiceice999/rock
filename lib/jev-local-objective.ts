/** Closed input grammars only. No model-proposed evidence, action or permission. */
type Row = Record<string, unknown>;
type Objective =
  | { kind: 'versioned-public'; expected: Map<string, number>; ascending: boolean }
  | { kind: 'final-state'; targetKey: string; operationKey: string; target: string; operation: string };
export type LocalObjectiveResult = { kind: Objective['kind']; passed: boolean; reason: string };

const invalid = Symbol('invalid');
const object = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Row, keys: string[]) => Object.keys(value).length === keys.length &&
  keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
const label = (value: unknown): value is string => typeof value === 'string' && value.length > 0 &&
  value.length <= 256 && value.trim() === value && ![...value].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
const version = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);

/** JSON.parse collapses duplicate keys. Each unquoted colon must survive as an own key,
 * including escaped spellings. Only integer tokens are meaningful in these two grammars. */
function strictJson(text: string): unknown {
  if (typeof text !== 'string' || text.length > 32000) return invalid;
  try {
    let keys = 0;
    const parsed: unknown = JSON.parse(text, (_, value: unknown) => {
      if (object(value)) keys += Object.keys(value).length;
      return value;
    });
    const syntax = text.replace(/"(?:[^"\\]|\\.)*"/gu, '');
    if (/[0-9][.eE]/u.test(syntax) || keys !== syntax.split(':').length - 1) return invalid;
    return parsed;
  } catch { return invalid; }
}

function latest(records: unknown[], ascending: boolean): Objective | null {
  if (!records.length) return null;
  const seen = new Map<string, Set<number>>();
  const winners = new Map<string, { version: number; state: string }>();
  for (const row of records) {
    if (!object(row) || !exact(row, ['id', 'version', 'state']) || !label(row.id) || !version(row.version) ||
        (row.state !== 'public' && row.state !== 'draft')) return null;
    const versions = seen.get(row.id) ?? new Set<number>();
    if (versions.has(row.version)) return null;
    versions.add(row.version);
    seen.set(row.id, versions);
    const prior = winners.get(row.id);
    if (!prior || row.version > prior.version) winners.set(row.id, { version: row.version, state: row.state });
  }
  const expected = new Map<string, number>();
  for (const [id, row] of winners) if (row.state === 'public') expected.set(id, row.version);
  return { kind: 'versioned-public', expected, ascending };
}

const operations = new Set(['cancel', '取り消す', '取消す', '取り消し', '取消', 'keep', 'maintain',
  '取り消さない', '取消しない', '取り消しなし', '維持', '維持する', '取消撤回', '取り消しを撤回']);

/** Never extract a convenient fragment from a longer prompt. Unknown clauses invalidate the match. */
function objective(input: string): Objective | null {
  if (typeof input !== 'string' || input.length > 12000) return null;
  const text = input.trim();
  const documents = /^文書\(ID,版,状態\):([^。]+)。IDごとに最大版だけを残し、その中で状態=公開だけ。ID昇順のJSON配列、要素は id,version。$/u.exec(text);
  if (documents) {
    const records = [];
    for (const item of documents[1].split(';')) {
      const record = /^([A-Za-z0-9_-]{1,64}),(0|[1-9][0-9]*),(公開|下書き)$/u.exec(item);
      if (!record) return null;
      records.push({ id: record[1], version: Number(record[2]), state: record[3] === '公開' ? 'public' : 'draft' });
    }
    return latest(records, true);
  }
  const changed = /^指示:「([\p{L}\p{N}_-]{1,64})を(?:取り消す|取り消さない)」。その後「やっぱり\1を(取り消さないで|取り消して)」と変更。最後の指示を採用し、JSONで対象と操作を返す。キーは 対象,操作。$/u.exec(text);
  if (changed) return { kind: 'final-state', targetKey: '対象', operationKey: '操作',
    target: changed[1], operation: changed[2] === '取り消さないで' ? '取り消さない' : '取り消す' };
  if (!text.startsWith('{')) return null;
  const data = strictJson(input);
  if (!object(data)) return null;
  if (data.kind === 'versioned_public' && exact(data, ['kind', 'order', 'records']) &&
      data.order === 'latest_then_public' && Array.isArray(data.records)) return latest(data.records, false);
  if (data.kind !== 'final_state' || !exact(data, ['kind', 'targetKey', 'operationKey', 'target', 'operations']) ||
      !label(data.targetKey) || !label(data.operationKey) || data.operationKey === data.targetKey || !label(data.target) ||
      !Array.isArray(data.operations) || !data.operations.length ||
      !data.operations.every(op => typeof op === 'string' && operations.has(op))) return null;
  return { kind: 'final-state', targetKey: data.targetKey, operationKey: data.operationKey,
    target: data.target, operation: data.operations[data.operations.length - 1] };
}

export function localObjectiveCriterion(input: string): string | null {
  const goal = objective(input);
  if (!goal) return null;
  if (!input.trim().startsWith('{')) return goal.kind === 'final-state'
    ? '最後の指示の対象と操作だけをJSONで返す。'
    : 'IDごとに最大版を選び、公開だけを残し、idとversionをID昇順のJSON配列で返す。';
  if (goal.kind === 'final-state') return 'Return exactly the requested target and final operation as JSON.';
  return goal.ascending
    ? 'Keep the latest version per ID, then only public records. Return id and version in a JSON array sorted by ID.'
    : 'Keep the latest version per ID, then only public records. Return id and version in a JSON array.';
}

export function checkLocalObjective(input: string, output: string): LocalObjectiveResult | null {
  const goal = objective(input);
  if (!goal) return null;
  const result = (reason: string) => ({ kind: goal.kind, passed: reason === 'passed', reason });
  const actual = strictJson(output);
  if (actual === invalid) return result('output_parse_invalid');
  if (goal.kind === 'final-state') {
    if (!object(actual) || !exact(actual, [goal.targetKey, goal.operationKey])) return result('output_schema_invalid');
    return result(actual[goal.targetKey] === goal.target && actual[goal.operationKey] === goal.operation
      ? 'passed' : 'output_mismatch');
  }
  if (!Array.isArray(actual)) return result('output_schema_invalid');
  const seen = new Set<string>();
  let prior: string | undefined;
  for (const row of actual) {
    if (!object(row) || !exact(row, ['id', 'version']) || !label(row.id) || !version(row.version))
      return result('output_schema_invalid');
    if (seen.has(row.id)) return result('duplicate_output');
    if (goal.ascending && prior !== undefined && prior > row.id) return result('output_order_invalid');
    if (goal.expected.get(row.id) !== row.version) return result('output_mismatch');
    seen.add(row.id);
    prior = row.id;
  }
  return result(seen.size === goal.expected.size ? 'passed' : 'output_mismatch');
}
