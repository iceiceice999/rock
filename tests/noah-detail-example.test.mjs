// 「頼むとこう返る」の見本（lib/noah-detail-example.ts）。仕様書 251 の 3.2。
// 出すのは、運営が本番で 1 回ずつ動かして確かめた入力の表（data/noah-tool-probe-inputs.json）にある道具だけ。作った例は出さない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahDetailExample, noahDetailExampleInputText, noahDetailExpectWords, noahWithToolExamples } from '../lib/noah-detail-example.ts';
import { noahPlainExampleField, noahPlainUses } from '../lib/noah-detail-plain.ts';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const probes = read('../data/noah-tool-probe-inputs.json').entries;
const parts = read('../data/noah-part-cards.json').cards;

void test('表にある道具で、見本が返る。入力は表のまま、動いた日と確かめ方は動いた道具の表から', () => {
  assert.deepEqual(noahDetailExample('mcp-registry:ae.brainy/grocery-prices', 'grocery_compare_list'), {
    input: { items: ['milk'] }, inputText: 'milk', expect: 'milk', expectWords: ['milk'],
    ranAt: '2026-12-04', evidence: '店ごとの小計（AED）が返り、店のサイトの値段と照らせる',
  });
  // 動いた道具の表に無い道具: 日と確かめ方は無い。
  const unrun = noahDetailExample('mcp-registry:ai.foura/mcp', 'foura_single');
  assert.deepEqual([unrun.inputText, unrun.ranAt, unrun.evidence], ['https://example.com', null, null]);
  // 全部の行: 入力は表と同じ。返す物は、表の値だけから作る。
  for (const probe of probes) {
    const example = noahDetailExample(probe.id, probe.tool);
    assert.deepEqual(example.input, probe.input, probe.tool);
    assert.equal(example.expect, probe.expect);
    const part = parts.find((card) => card.server === probe.id && card.tool === probe.tool);
    assert.equal(example.ranAt, part?.ranAt ?? null);
    assert.equal(example.evidence, part?.evidence ?? null);
  }
});

void test('表に無い道具と系列は null（作った例は返さない）', () => {
  assert.equal(noahDetailExample('mcp-registry:ae.brainy/grocery-prices', 'unknown_tool'), null);
  assert.equal(noahDetailExample('mcp-registry:unknown/agent', 'grocery_compare_list'), null);
  assert.equal(noahDetailExample('constructor', 'constructor'), null);
});

void test('入れた物の 1 行: 欄が 1 つなら値、複数なら「欄の人の言葉: 値」を「、」でつなぐ', () => {
  assert.equal(noahDetailExampleInputText({ query: 'やさしい手書き風' }), 'やさしい手書き風');
  assert.equal(noahDetailExampleInputText({ items: ['milk', 'eggs'] }), 'milk、eggs');
  assert.equal(noahDetailExampleInputText({ year: 2000 }), '2000');
  assert.equal(noahDetailExampleInputText({ country: 'kenya', company: 'Safaricom' }), '国: kenya、会社の名前: Safaricom');
  assert.equal(noahDetailExampleInputText({ brand: 'Uniqlo', item: 'Oxford Shirt' }), 'brand: Uniqlo、item: Oxford Shirt', '表に無い欄は名前のまま');
  assert.equal(noahDetailExample('mcp-registry:ai.fitcard/fitcard', 'shirt_measurements').inputText, 'brand: Uniqlo、item: Oxford Shirt');
});

void test('成果にあった語: 正規表現の選択肢が、どれもただの語の時だけ、人が読める形にする', () => {
  assert.deepEqual(noahDetailExpectWords('milk'), ['milk']);
  assert.deepEqual(noahDetailExpectWords('SPF|DMARC|MX'), ['SPF', 'DMARC', 'MX']);
  assert.deepEqual(noahDetailExpectWords('Post Office|USPS|Locker'), ['Post Office', 'USPS', 'Locker']);
  assert.deepEqual(noahDetailExpectWords('£|bed'), ['£', 'bed']);
  for (const pattern of ['\\d', '\\w{4}', 'v\\d', '[甲乙丙丁戊己庚辛壬癸]|pillar', 'a.b', '', 'a|']) assert.equal(noahDetailExpectWords(pattern), null, pattern);
});

void test('工程に見本を載せる: 鍵は前から順に試す。道具でない工程と、表に無い道具は、そのまま', () => {
  const explanation = { consumes: [], produces: [], steps: [
    { id: 'connect:open', kind: 'tap', label: '接続', after: [] },
    { id: 'tool:0', kind: 'auto', label: 'grocery_compare_list', after: ['connect:open'], note: 'Cheapest store for a list.' },
    { id: 'tool:1', kind: 'auto', label: 'other_tool', after: ['connect:open'] },
  ] };
  const result = noahWithToolExamples(explanation, ['mcp-registry:unknown/candidate', 'mcp-registry:ae.brainy/grocery-prices']);
  assert.equal(result.steps[0], explanation.steps[0]);
  assert.equal(result.steps[1].example.inputText, 'milk');
  assert.equal(result.steps[1].note, 'Cheapest store for a list.');
  assert.equal(result.steps[2], explanation.steps[2]);
  assert.equal(noahWithToolExamples(explanation, ['mcp-registry:unknown/agent']), explanation, '補えない時は、同じ物を返す');
  // 画面の式: 道具の名前と見本が渡る。「この例で試す」で入れられるのは、文字の欄 1 つの見本だけ（今の入力欄の口）。
  const [use] = noahPlainUses(result.steps);
  assert.equal(use.tool, 'grocery_compare_list');
  assert.equal(noahPlainExampleField(use.example), null, '並びの値は、入力欄に入れられない');
  assert.deepEqual(noahPlainExampleField(noahDetailExample('mcp-registry:ai.foura/mcp', 'foura_single')), { field: 'url', input: 'https://example.com' });
  assert.equal(noahPlainExampleField(noahDetailExample('mcp-registry:ai.fitcard/fitcard', 'shirt_measurements')), null, '欄が 2 つ');
  assert.equal(noahPlainExampleField(undefined), null);
});

void test('説明の元が、工程に見本を載せる（候補の ID と、系列の ID の順）', () => {
  const source = readFileSync(new URL('../lib/noah-explanation-source.ts', import.meta.url), 'utf8');
  assert.match(source, /noahWithToolExamples\(shown, \[subject\.candidateId, id\]\)/);
});
