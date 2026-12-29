// Eve 1. Programs describe admissible evidence and available skills, never executable JS.
export type EveSkill = {
  name: string;
  via: 'agent' | 'resolve';
  cost: number;
  needs: string[];
  gives: string[];
};

export type EveProgram = {
  schema: 'eve-language/1';
  name: string;
  goal: string;
  key: string;
  fields: { name: string; optional: boolean }[];
  budget: number;
  skills: EveSkill[];
};

type Token = { text: string; line: number; column: number };
const keywords = new Set([
  'eve', 'agent', 'goal', 'prove', 'budget', 'skill', 'via', 'resolve', 'cost', 'needs', 'gives',
  '__proto__', 'prototype', 'constructor',
]);

function fail(at: Token, message: string): never {
  throw new SyntaxError(at.line + '行' + at.column + '列　' + message);
}

export function lexEve(source: string) {
  if (source.length > 32_768) throw new RangeError('ソースは32768文字までです。');
  const tokens: Token[] = [];
  const lines = source.split(/\r\n?|\n/u);
  const part = /\s+|#[^\n]*|"(?:[^"\\]|\\.)*"|->|[{}(),?=]|[0-9]+|[\p{L}_][\p{L}\p{M}\p{N}_]*/uy;
  for (const [i, line] of lines.entries()) {
    let column = 1;
    for (let offset = 0; offset < line.length;) {
      part.lastIndex = offset;
      const at = { text: '', line: i + 1, column };
      const token = part.exec(line)?.[0];
      if (!token) fail(at, '使用できない文字、または閉じていない文字列です。');
      if (!/^[\s#]/u.test(token)) tokens.push({ ...at, text: token });
      offset += token.length;
      column += Array.from(token).length;
    }
  }
  tokens.push({ text: '', line: lines.length, column: Array.from(lines.at(-1) ?? '').length + 1 });
  return tokens;
}

// Bit i denotes a proven field. Every transition adds a bit, so numeric order is
// topological. On equal costs keep the shorter path, then declaration order.
export function planEve(program: EveProgram, known: string[] = [], excluded: string[] = []) {
  const mask = (names: string[]) => names.reduce((m, name) => {
    const index = program.fields.findIndex(f => f.name === name);
    if (index < 0) throw new Error('未定義の項目です。');
    return m | (1 << index);
  }, 0);
  const actions = program.skills.map((s, i) => ({
    index: i, need: mask(s.needs), add: mask(s.gives), cost: s.cost,
  })).filter(a => !excluded.includes(program.skills[a.index].name));
  const target = (1 << program.fields.length) - 1;
  const paths: Array<{ cost: number; ids: number[] } | undefined> = [];
  const start = mask(known);
  paths[start] = { cost: 0, ids: [] };
  for (let state = start; state < target; state++) {
    const path = paths[state];
    if (!path) continue;
    for (const a of actions) {
      const next = state | a.add;
      if ((state & a.need) !== a.need || next === state) continue;
      const current = paths[next];
      const cost = path.cost + a.cost;
      if (current && cost > current.cost) continue;
      const ids = [...path.ids, a.index];
      if (current && cost === current.cost) {
        if (ids.length > current.ids.length) continue;
        const first = ids.findIndex((id, i) => id !== current.ids[i]);
        if (ids.length === current.ids.length && (first < 0 || ids[first] > current.ids[first])) continue;
      }
      paths[next] = { cost, ids };
    }
  }
  const best = paths[target];
  return best ? { cost: best.cost, steps: best.ids.map(id => program.skills[id].name) } : null;
}

export function compileEve(source: string): EveProgram {
  const tokens = lexEve(source);
  let pos = 0;
  const peek = () => tokens[pos];
  function accept(word: string) {
    if (peek().text !== word) return false;
    pos++;
    return true;
  }
  function expect(word: string) {
    if (!accept(word)) fail(peek(), '「' + word + '」が必要です。');
  }
  function identifier() {
    const at = peek();
    if (!/^[\p{L}_]/u.test(at.text) || at.text.length > 64 || keywords.has(at.text))
      fail(at, '予約語以外の識別子を64文字以内で指定してください。');
    pos++;
    return at.text;
  }
  function amount() {
    const t = peek();
    if (!/^[1-9][0-9]{0,5}$/u.test(t.text)) fail(t, '1〜999999の整数が必要です。');
    pos++;
    return Number(t.text);
  }
  expect('eve');
  expect('1');
  expect('agent');
  const name = identifier();
  expect('{');
  const goal = identifier();
  const goalToken = peek();
  let goalString: string;
  try {
    goalString = JSON.parse(goalToken.text);
  } catch {
    fail(goalToken, '目標を半角の二重引用符で囲んでください。');
  }
  if (typeof goalString !== 'string' || !goalString.trim() || goalString.length > 400 || /[\p{Cc}]/u.test(goalString))
    fail(goalToken, '目標は制御文字を含まない1〜400文字の文で指定してください。');
  pos++;
  expect('prove');
  const key = identifier();
  expect('->');
  const fields: EveProgram['fields'] = [];
  do {
    const at = peek();
    const field = identifier();
    if (field === key || fields.some(f => f.name === field)) fail(at, '項目が重複しています。');
    if (fields.length >= 10) fail(at, '項目は10個までです。');
    fields.push({ name: field, optional: accept('?') });
  } while (accept(','));
  expect('budget');
  const budgetAt = peek();
  const budget = amount();
  const skills: EveSkill[] = [];
  function list() {
    const names: string[] = [];
    do {
      const at = peek();
      const field = identifier();
      if (!fields.some(f => f.name === field)) fail(at, 'prove にない項目です。');
      if (names.includes(field)) fail(at, '項目の重複です。');
      names.push(field);
    } while (accept(','));
    return names;
  }
  while (accept('skill')) {
    const at = peek();
    const skill = identifier();
    if (skills.length >= 32) fail(at, '担当は32件までです。');
    if (skills.some(s => s.name === skill)) fail(at, '担当名の重複です。');
    expect('via');
    const via = peek().text;
    if (via !== 'agent' && via !== 'resolve') fail(peek(), 'agent または resolve が必要です。');
    pos++;
    expect('cost');
    const cost = amount();
    const needs = accept('needs') ? list() : [];
    expect('gives');
    const gives = list();
    if (gives.some(f => needs.includes(f))) fail(at, '同じ項目は前提と成果にできません。');
    skills.push({ name: skill, via, cost, needs, gives });
  }
  const end = peek();
  expect('}');
  if (peek().text) fail(peek(), 'ひとつのファイルに書けるAgentは1件です。');
  const program: EveProgram = { schema: 'eve-language/1', name, goal, key, fields, budget, skills };
  const plan = planEve(program);
  if (!plan) fail(end, '前提の循環か担当不足で、目標までの経路がありません。');
  if (plan.cost > budget) fail(budgetAt, '最小の試行費用 ' + plan.cost + ' が budget を超えています。');
  return program;
}
