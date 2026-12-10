// 道具の、使う人に向けた言葉（data/noah-tool-plain-ja.json・lib/noah-tool-plain-ja.ts・lib/noah-tool-plain-rules.ts）。仕様書 251 の 3.1。
// 決めた事（2026-12-11）: Claude（Opus）が、提供者の説明と入力の定義だけを読んで書く。決まった規則の確かめに通った物だけを出す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahBundledToolPlainJa, noahWithToolPlainJa } from '../lib/noah-tool-plain-ja.ts';
import { noahToolPlainProblem } from '../lib/noah-tool-plain-rules.ts';
import { noahPlainUses } from '../lib/noah-detail-plain.ts';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const plain = read('../data/noah-tool-plain-ja.json');
const summaries = read('../data/noah-tool-summary-ja.json');
const catalog = read('../data/noah-tool-catalog.json');
const rows = Object.entries(plain.series).flatMap(([id, byTool]) =>
  Object.entries(byTool).flatMap(([tool, entries]) => entries.map((entry) => ({ id, tool, entry }))));
const copiesOf = (id) => {
  const value = Object.hasOwn(catalog.series, id) ? catalog.series[id] : null;
  return value ? (Array.isArray(value) ? value : [value]) : [];
};

// 規則の見本（仕様書 251 の 4 章の見本と同じ形）。
const fonts = { inputs: [{ field: 'query', required: true }, { field: 'limit', required: false }] };
const good = { name: 'フォントを探す', line: '雰囲気や使い道を言うと、合うフォントを出します。', inputs: { query: '探したい雰囲気（例: やさしい手書き風）' } };
const problem = (over, tool = fonts) => noahToolPlainProblem({ ...good, ...over }, tool);

void test('読む式: 提供者の説明と 1 字でも違えば出さない。prototype の鍵は読まない', () => {
  const { id, tool, entry } = rows[0];
  assert.deepEqual(noahBundledToolPlainJa(id, tool, entry.summary), { name: entry.name, line: entry.line, inputs: entry.inputs });
  assert.equal(noahBundledToolPlainJa(id, tool, `${entry.summary} `), null, '説明が変わった');
  assert.equal(noahBundledToolPlainJa(id, 'unknown_tool', entry.summary), null, '写しの無い道具');
  assert.equal(noahBundledToolPlainJa('mcp-registry:unknown/agent', tool, entry.summary), null, '写しの無い系列');
  assert.equal(noahBundledToolPlainJa('constructor', 'constructor', ''), null);
  assert.equal(noahBundledToolPlainJa(id, 'constructor', ''), null);
  assert.equal(noahBundledToolPlainJa(id, '__proto__', ''), null);
});

void test('工程に足す: 道具の工程にだけ、名前・1 行・入れる物の言葉を足す。提供者の文（label・note）は残す', () => {
  const { id, tool, entry } = rows.find((row) => Object.keys(row.entry.inputs).length > 0);
  const field = Object.keys(entry.inputs)[0];
  const explanation = { consumes: [], produces: [], steps: [
    { id: 'connect:open', kind: 'tap', label: '接続', after: [], note: 'x' },
    { id: 'tool:0', kind: 'auto', label: tool, after: ['connect:open'], note: entry.summary, flow: { inputs: [`${field}（文字）`, 'limit（数・任意）'] } },
    { id: 'tool:1', kind: 'auto', label: 'other_tool', after: ['connect:open'], note: 'Other.', flow: { inputs: ['query（文字）'] } },
    { id: 'tool:2', kind: 'auto', label: 'bare_tool', after: ['connect:open'], note: 'Bare.' },
  ] };
  const result = noahWithToolPlainJa(explanation, id);
  const [connect, written, other, bare] = result.steps;
  assert.equal(connect, explanation.steps[0], '道具でない工程はそのまま');
  assert.equal(written.labelJa, entry.name);
  assert.equal(written.plainJa, entry.line);
  assert.equal(written.inputsJa[field], entry.inputs[field], '書いた言葉が勝つ');
  assert.equal(written.inputsJa.limit, entry.inputs.limit ?? '件数', '書いていない欄は、人の言葉の表で');
  assert.equal(written.label, tool, '道具の名前は残す');
  assert.equal(written.note, entry.summary, '提供者の文は残す');
  // 言葉の無い道具: 名前と 1 行は足さない。要る情報の欄の名前だけ、人の言葉にする（query →「探したい言葉」）。
  assert.equal(other.labelJa, undefined);
  assert.equal(other.plainJa, undefined);
  assert.deepEqual(other.inputsJa, { query: '探したい言葉' });
  assert.equal(bare, explanation.steps[3], '入れる物も言葉も無い道具はそのまま');
  const nothing = { consumes: [], produces: [], steps: [explanation.steps[0], explanation.steps[3]] };
  assert.equal(noahWithToolPlainJa(nothing, id), nothing, '補えない時は、同じ物を返す');
  // 画面の式に渡る形。
  const uses = noahPlainUses(result.steps);
  assert.equal(uses[0].nameJa, entry.name);
  assert.equal(uses[0].tool, tool);
  assert.deepEqual(uses[1].needsJa, ['探したい言葉']);
  assert.equal(uses[1].nameJa, undefined);
});

void test('説明の元が、同じ鍵（候補の ID）で、訳の次に人の言葉を足す', () => {
  const source = readFileSync(new URL('../lib/noah-explanation-source.ts', import.meta.url), 'utf8');
  assert.match(source, /noahWithToolNotesJa\(tooled, subject\.candidateId\)/);
  assert.match(source, /noahWithToolPlainJa\(translated, subject\.candidateId\)/);
  assert.ok(source.indexOf('noahWithToolNotesJa(tooled') < source.indexOf('noahWithToolPlainJa(translated'));
});

void test('規則 1: 名前は 1〜20 字で、ひらがな・カタカナ・漢字を含む', () => {
  assert.equal(problem({}), null, '見本は通る');
  assert.equal(problem({ name: 'あ'.repeat(20) }), null, '20 字まで');
  assert.match(problem({ name: '' }), /name/);
  assert.match(problem({ name: 'あ'.repeat(21) }), /name/);
  assert.match(problem({ name: 'Search fonts' }), /name/);
  assert.match(problem({ name: undefined }), /name/);
  // 字数は文字で数える（4 バイトの字も 1 字）。
  assert.equal(problem({ name: `${'𠮷'.repeat(19)}す` }), null);
});

void test('規則 2: 1 行は 1〜70 字で、「。」で終わる', () => {
  assert.equal(problem({ line: `${'あ'.repeat(69)}。` }), null);
  assert.match(problem({ line: `${'あ'.repeat(70)}。` }), /line/);
  assert.match(problem({ line: '' }), /line/);
  assert.match(problem({ line: '合うフォントを出します' }), /line/);
});

void test('規則 3: AI に向けた言い方を、名前にも 1 行にも入れない', () => {
  for (const word of ['いつも使', '必ず使', '記憶から', '前に必ず', '呼び出し', 'あなたは', 'アシスタント', 'LLM', 'このツール', 'ツールを使', 'エージェントは']) {
    assert.match(problem({ line: `${word}ます。` }), /AI に向けた言い方/, word);
  }
  assert.match(problem({ name: 'このツールで探す' }), /AI に向けた言い方/);
});

void test('規則 4: 1 行に、お金や成果の約束を入れない', () => {
  for (const word of ['必ず', '絶対', '保証', '稼げ', '儲か']) assert.match(problem({ line: `${word}る物を出します。` }), /約束の言葉/, word);
  assert.equal(problem({ name: '絶対の位置を出す' }), null, '名前は、約束の言葉の確かめの外（check.py と同じ）');
});

void test('規則 5: 入れる物の言葉は、定義にある欄だけ。必須の欄は全部。30 字まで', () => {
  assert.equal(problem({ inputs: { query: '雰囲気', limit: '出す数' } }), null);
  assert.match(problem({ inputs: { query: '雰囲気', style: '形' } }), /道具に無い欄 style/);
  assert.match(problem({ inputs: { limit: '出す数' } }), /必須の欄 query/);
  assert.match(problem({ inputs: { query: 'あ'.repeat(31) } }), /30 字超/);
  assert.match(problem({ inputs: { query: '' } }), /30 字超/);
  assert.match(problem({ inputs: undefined }), /inputs が無い/);
  assert.equal(problem({ inputs: {} }, { inputs: [] }), null, '入れる物が無い道具は {}');
});

void test('規則 6: 欄の名前（3 字以上の英字）を、そのまま言葉に入れない。（例: …）の中は調べない', () => {
  assert.match(problem({ line: 'query を入れると、合うフォントを出します。' }), /欄の名前 query/);
  assert.match(problem({ inputs: { query: 'query の言葉' } }), /欄の名前 query/);
  assert.match(problem({ name: 'limit を決める' }), /欄の名前 limit/);
  assert.equal(problem({ inputs: { query: '探したい言葉（例: query builder）' } }), null, '例の中は除く');
  assert.equal(problem({ inputs: { query: '探したい言葉（例：query）' } }), null, '全角のコロンも例');
  assert.equal(problem({ line: 'queryset を入れると、合うフォントを出します。' }), null, '英数字に続く所は、別の語');
  const shortField = { inputs: [{ field: 'q', required: true }] };
  assert.equal(noahToolPlainProblem({ ...good, line: 'q を入れると、合うフォントを出します。', inputs: { q: '探したい言葉' } }, shortField), null, '2 字以下の名前は調べない');
});

void test('同梱の全部の行が、道具の定義に対して規則を通る。summary は、訳の写しの同じ系列・同じ道具の summary のどれか', () => {
  assert.equal(plain.schema, 'noah-tool-plain-ja/1');
  for (const { id, tool, entry } of rows) {
    const where = `${id} ${tool}`;
    assert.deepEqual(Object.keys(entry).sort(), ['inputs', 'line', 'name', 'summary'], where);
    const summaryRows = Object.hasOwn(summaries.series, id) && Object.hasOwn(summaries.series[id], tool) ? summaries.series[id][tool] : [];
    assert.ok(summaryRows.some((row) => row.summary === entry.summary), `${where}: 訳の写しにある summary`);
    const definitions = copiesOf(id).flatMap((copy) => copy.tools.filter((item) => item.name === tool && item.summary === entry.summary));
    assert.ok(definitions.length > 0, `${where}: 道具の定義の写しがある`);
    for (const definition of definitions) assert.equal(noahToolPlainProblem(entry, { inputs: definition.inputs }), null, where);
  }
});
