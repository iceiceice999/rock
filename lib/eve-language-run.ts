import { compileEve, planEve, type EveProgram } from './eve-language.ts';

type Row = Record<string, string | null>;
type Group = { id: string; indices: number[]; expected: Row };
type Issue = { reason: string; row?: number; field?: string };
export type EveRequest = {
  skill: string;
  goal: string;
  key: string;
  gives: string[];
  source: Row[];
  known: Row[];
};
export type EveProposer = (request: EveRequest) => Promise<unknown>;

// JSON.parse accepts repeated names and keeps only the last value. Once the grammar
// is validated, walk string tokens in the original text before using that result.
export function parseEveJson(text: string): unknown {
  let result: unknown;
  try { result = JSON.parse(text); } catch { throw new SyntaxError('JSONの形式を確認してください。'); }
  const objects: Set<string>[] = [];
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/gu)) {
    if (token[0] === '{') objects.push(new Set());
    else if (token[0] === '}') objects.pop();
    else if (token[1]) {
      const key: string = JSON.parse(token[0].slice(0, -token[1].length));
      const keys = objects.at(-1)!;
      if (keys.has(key)) throw new SyntaxError('JSONの同じ行に重複した項目があります。');
      keys.add(key);
    }
  }
  return result;
}

function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x) &&
    (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
}
function validText(x: unknown): x is string {
  return typeof x === 'string' && x.length <= 512 && !!x.trim() && x === x.trim() && !/\p{Cc}/u.test(x);
}

function prepare(p: EveProgram, data: unknown) {
  if (!Array.isArray(data) || !data.length || data.length > 256)
    throw new Error('資料は1〜256行のJSON配列で指定してください。');
  const columns = [p.key, ...p.fields.map(f => f.name)];
  const byKey = new Map<string, Group>();
  const rows: Row[] = [];
  for (const [i, row] of data.entries()) {
    if (!record(row) || Object.keys(row).some(f => !columns.includes(f)))
      throw new Error('資料の' + (i + 1) + '行目に宣言外の項目があるか行が不正です。');
    const id = row[p.key];
    if (!Object.hasOwn(row, p.key) || !validText(id)) throw new Error('資料の' + (i + 1) + '行目のキーが不正です。');
    const copy: Row = { [p.key]: id };
    for (const { name } of p.fields) {
      const v = Object.hasOwn(row, name) ? row[name] : null;
      if (v !== null && !validText(v)) throw new Error('資料の' + (i + 1) + '行目の ' + name + ' が不正です。');
      copy[name] = v;
    }
    rows.push(copy);
    const group = byKey.get(id) ?? { id, indices: [], expected: { [p.key]: id } };
    group.indices.push(i);
    byKey.set(id, group);
  }
  const groups = [...byKey.values()];
  const doubts: Array<{ key: string; field: string; reason: 'missing' | 'conflict'; required: boolean }> = [];
  const evidence = groups.map(g => {
    for (const f of p.fields) {
      const observed = new Set(g.indices.map(i => rows[i][f.name]).filter(x => x !== null));
      g.expected[f.name] = observed.size === 1 ? [...observed][0] : null;
      if (observed.size !== 1) doubts.push({ key: g.id, field: f.name, required: !f.optional,
        reason: observed.size ? 'conflict' : 'missing' });
    }
    return { key: g.id, rows: g.indices.map(i => i + 1) };
  });
  return { rows, groups, evidence, doubts };
}

function project(row: Row, keys: string[]): Row {
  return Object.fromEntries(keys.map(k => [k, row[k]]));
}

// Check one atomic batch by key, never by word presence or array order.
function checkRows(key: string, fields: string[], groups: Group[], candidate: unknown): Issue | null {
  if (!Array.isArray(candidate) || candidate.length !== groups.length) return { reason: 'row_count' };
  const expected = new Map(groups.map(g => [g.id, g.expected]));
  for (const [i, row] of candidate.entries()) {
    const at = i + 1;
    if (!record(row) || Object.keys(row).length !== fields.length + 1 || !Object.hasOwn(row, key))
      return { reason: 'shape', row: at };
    const id = row[key];
    if (typeof id !== 'string' || !expected.has(id)) return { reason: 'unknown_or_duplicate_key', row: at };
    const ref = expected.get(id)!;
    for (const f of fields) {
      if (!Object.hasOwn(row, f) || row[f] !== ref[f]) return { reason: 'mismatch', row: at, field: f };
    }
    expected.delete(id);
  }
  return null;
}

// Recalculate against the original source, without consulting any prior run or calling a provider.
export function checkEveAnswer(source: string, data: unknown, answer: unknown) {
  const p = compileEve(source);
  const { groups, evidence, doubts } = prepare(p, data);
  const issue = checkRows(p.key, p.fields.map(f => f.name), groups, answer);
  const matched = !issue && !doubts.some(d => d.required);
  return { matched, issue, evidence, doubts, evaluated: false };
}

export async function runEve(source: string, data: unknown, propose?: EveProposer,
  { deferFirstRepair = false }: { deferFirstRepair?: boolean } = {}) {
  const p = compileEve(source);
  const { rows, groups, evidence, doubts } = prepare(p, data);
  const trace: Array<{ path: string[]; skill: string; cost: number; issue: Issue | null }> = [];
  const excluded = p.skills.filter(s => s.via === 'agent' && !propose).map(s => s.name);
  const known: string[] = [];
  let spent = 0;
  const report = (status: 'matched' | 'review' | 'blocked', reason: string | null, output: Row[] | null) =>
    ({ schema: 'eve-trial/1', agent: p.name, status, reason, spent, trace, evidence, doubts, output, evaluated: false });
  if (doubts.some(d => d.required)) return report('blocked', 'source', null);

  while (known.length < p.fields.length) {
    const path = planEve(p, known, excluded);
    if (!path) return report('blocked', 'no_path', null);
    if (spent + path.cost > p.budget) return report('blocked', 'budget', null);
    const skill = p.skills.find(s => s.name === path.steps[0])!;
    spent += skill.cost;
    excluded.push(skill.name);
    let issue: Issue | null;
    try {
      const columns = [p.key, ...skill.gives];
      const candidate = skill.via === 'resolve'
        ? groups.map(g => project(g.expected, columns))
        : await propose!({
          skill: skill.name, goal: p.goal, key: p.key, gives: [...skill.gives],
          source: rows.map(r => project(r, columns)),
          known: groups.map(g => project(g.expected, [p.key, ...skill.needs])),
        });
      issue = checkRows(p.key, skill.gives, groups, candidate);
    } catch {
      issue = { reason: 'provider_error' };
    }
    trace.push({ path: path.steps, skill: skill.name, cost: skill.cost, issue });
    // AMC can review the failed batch before starting a separately recorded repair.
    if (issue && deferFirstRepair && trace.length === 1 && path.steps.length === 1)
      return report('blocked', 'replan', null);
    // A verified column equals its canonical source projection. Never forward the provider's object.
    if (!issue) for (const f of skill.gives) if (!known.includes(f)) known.push(f);
  }
  const output = groups.map(g => project(g.expected, [p.key, ...p.fields.map(f => f.name)]));
  return report(doubts.length ? 'review' : 'matched', null, output);
}
