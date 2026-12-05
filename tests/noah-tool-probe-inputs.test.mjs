// 入力の要る、読み取りだけの道具を確かめる表（data/noah-tool-probe-inputs.json）と、それを使う関数（scripts/noah-prod-unverified.mjs）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahProbeExpected, noahProbeFormInput, noahProbeInputTable, noahProbeTableTool, noahUnverifiedKind, noahUnverifiedTargets } from '../scripts/noah-prod-unverified.mjs';

const json = JSON.parse(readFileSync(new URL('../data/noah-tool-probe-inputs.json', import.meta.url), 'utf8'));

void test('表の行は、ID・道具・入力・根拠を持ち、同じ相手は 1 行だけ', () => {
  assert.equal(json.schema, 'noah-tool-probe-inputs/1');
  const ids = json.entries.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length, '同じ Agent が 2 行ある');
  for (const entry of json.entries) {
    assert.match(entry.id, /^mcp-registry:[a-z0-9.-]+\/[A-Za-z0-9._-]+$/u, entry.id);
    assert.ok(entry.tool && typeof entry.tool === 'string', entry.id);
    assert.ok(entry.input && typeof entry.input === 'object' && !Array.isArray(entry.input), entry.id);
    assert.ok(entry.basis && entry.basis.length > 3, `${entry.id} に根拠が無い`);
    if (entry.expect) assert.doesNotThrow(() => new RegExp(entry.expect, 'iu'), entry.id);
  }
  assert.equal(noahProbeInputTable(json).size, json.entries.length);
});

void test('表の入力に、本人の情報らしい物（メール・電話・カード・鍵）を入れない', () => {
  const text = JSON.stringify(json.entries.map((entry) => entry.input));
  assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/u, 'メールアドレス');
  // 商品のバーコード（gtin の欄。8〜14 桁）は、カードではない。それ以外の欄に 13〜19 桁の数字を入れない。
  const notBarcode = JSON.stringify(json.entries.map((entry) => Object.fromEntries(Object.entries(entry.input).filter(([key]) => key !== 'gtin'))));
  assert.doesNotMatch(notBarcode, /\b(?:\d[ -]?){13,19}\b/u, 'カード番号らしい数字');
  assert.doesNotMatch(text, /\b(?:sk|pk|api|key|token)[-_][A-Za-z0-9]{8,}/iu, '鍵らしい文字');
  assert.doesNotMatch(text, /\+?\d{2,4}[ -]\d{3,4}[ -]\d{3,4}/u, '電話番号らしい数字');
});

void test('形の違う行は表に入らない', () => {
  const table = noahProbeInputTable({ entries: [
    { id: 'a', tool: 't', input: { q: 'x' } },
    { id: 'b', tool: 't', input: ['x'] },
    { id: 'c', input: { q: 'x' } },
    null,
  ] });
  assert.deepEqual([...table.keys()], ['a']);
});

void test('入力欄に合わせる: 欄に無い項目は送らず、必須の欄が埋まらなければ呼ばない', () => {
  const form = { usable: true, fields: [{ name: 'q', required: true }, { name: 'limit', required: false }] };
  assert.deepEqual(noahProbeFormInput(form, { q: 'milk', extra: 1 }), { q: 'milk' });
  assert.deepEqual(noahProbeFormInput(form, { q: 'milk', limit: 3 }), { q: 'milk', limit: 3 });
  assert.equal(noahProbeFormInput(form, { limit: 3 }), null);
  assert.equal(noahProbeFormInput({ usable: false, reason: 'complex_input' }, { q: 'milk' }), null);
  assert.equal(noahProbeFormInput(null, { q: 'milk' }), null);
});

void test('表の道具を選ぶ: 読み取りだけ・入力欄にできる・確かめの要らない物だけ。選べない理由を返す', () => {
  const form = { usable: true, fields: [{ name: 'q', required: true }] };
  const list = [
    { name: 'search', readOnly: true, usable: true, needsConfirm: false, sha256: 'a', form },
    { name: 'write', readOnly: false, usable: true, needsConfirm: true, sha256: 'b', form },
    { name: 'nested', readOnly: true, usable: false, reason: 'complex_input', needsConfirm: false, sha256: 'c', form: { usable: false } },
  ];
  assert.equal(noahProbeTableTool(list, { tool: 'search', input: { q: 'x' } }).tool.name, 'search');
  assert.match(noahProbeTableTool(list, { tool: 'write', input: { q: 'x' } }).reason, /読み取りだけ/);
  assert.match(noahProbeTableTool(list, { tool: 'nested', input: { q: 'x' } }).reason, /complex_input/);
  assert.match(noahProbeTableTool(list, { tool: 'missing', input: { q: 'x' } }).reason, /一覧に無い/);
  assert.match(noahProbeTableTool(list, { tool: 'search', input: {} }).reason, /必須の欄/);
});

void test('成果の語: 表の語が無い成果は、動いたと数えない', () => {
  assert.equal(noahProbeExpected('Texas requires a sales tax permit', 'Texas|permit'), true);
  assert.equal(noahProbeExpected('Nothing found', 'Texas|permit'), false);
  assert.equal(noahProbeExpected('anything', null), true);
  assert.equal(noahProbeExpected('   ', null), false);
  assert.equal(noahUnverifiedKind({ result: 'unexpected' }), 'unexpected');
  assert.equal(noahUnverifiedKind({ result: 'input-tool-missing' }), 'form-unusable');
});

void test('表を渡した時は、表にある物だけを確かめる（札にかかわらず）。--ids が先', () => {
  const families = [{ id: 'a', connect: { badge: 'unverified' } }, { id: 'b', connect: { badge: 'taps' } }, { id: 'c', connect: { badge: 'unverified' } }];
  const inputs = new Map([['b', {}], ['c', {}]]);
  assert.deepEqual(noahUnverifiedTargets(families, { inputs }).map((one) => one.id), ['b', 'c']);
  assert.deepEqual(noahUnverifiedTargets(families, { inputs, ids: ['a'] }).map((one) => one.id), ['a']);
});
