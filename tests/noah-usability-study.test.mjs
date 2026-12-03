// 外で広く使われているエージェント 100 個の調べ（task 149。scripts/noah-usability-study.mjs と data/noah-agent-usability-study.json）。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_STUDY_FIELDS, NOAH_STUDY_GROUPS, noahStudyCount, noahStudyDedupe, noahStudyExcluded, noahStudyFields, noahStudySummary } from '../scripts/noah-usability-study.mjs';

const study = JSON.parse(readFileSync(new URL('../data/noah-agent-usability-study.json', import.meta.url), 'utf8'));
const HOSTS = { 'github-stars': /^https:\/\/github\.com\/[^/]+\/[^/]+$/u, 'hf-likes': /^https:\/\/huggingface\.co\/spaces\/[^/]+\/[^/]+$/u, 'npm-weekly': /^https:\/\/www\.npmjs\.com\/package\/(?:@[^/]+\/)?[^/]+$/u };

void test('100 個の全部に、出典の URL・確かめた日・数字がある（出典の無い数字は 0）', () => {
  assert.equal(study.items.length, 100);
  for (const group of NOAH_STUDY_GROUPS) assert.equal(study.items.filter((item) => item.group === group.id).length, group.size, group.id);
  for (const item of study.items) {
    assert.match(item.source, HOSTS[item.group], `${item.name} の出典`);
    assert.match(item.checkedAt, /^\d{4}-\d{2}-\d{2}$/u, `${item.name} の日`);
    assert.ok(Number.isSafeInteger(item.value) && item.value >= 0, `${item.name} の数字`);
    assert.equal(item.metric, { 'github-stars': 'stars', 'hf-likes': 'likes', 'npm-weekly': 'weekly-downloads' }[item.group]);
    assert.equal(typeof item.description, 'string');
  }
});

void test('数字の種類ごとに別の組で、組の中は数字の多い順。同じ物は 2 度入らない', () => {
  for (const group of NOAH_STUDY_GROUPS) {
    const values = study.items.filter((item) => item.group === group.id).map((item) => item.value);
    assert.deepEqual(values, [...values].sort((a, b) => b - a), group.id);
  }
  const names = study.items.map((item) => item.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(noahStudyDedupe(study.items).map((item) => item.name), study.items.map((item) => item.name), '重なりを外しても、同じ 100 個');
  assert.ok(study.items.every((item) => !noahStudyExcluded(item.name, item.description)), '枠組み・SDK・一覧などは入っていない');
});

void test('欄の判定と数え上げは、表を当て直すと同じ（題だけの物は、全部「書かれていない」）', () => {
  for (const item of study.items) {
    assert.deepEqual(item.fields, noahStudyFields(item.titleOnly ? '' : item.description), item.name);
    if (item.titleOnly) assert.ok(NOAH_STUDY_FIELDS.every((field) => item.fields[field] === false));
  }
  assert.deepEqual(study.summary, noahStudySummary(study.items));
  for (const side of ['noahShelf', 'partCards']) {
    assert.equal(typeof study.comparisons[side].count, 'number');
    assert.deepEqual(Object.keys(study.comparisons[side].written), NOAH_STUDY_FIELDS);
  }
});

void test('語の表: 「open-source」は証拠にしない。出典・検証・点数は証拠。題だけは読まない', () => {
  assert.equal(noahStudyFields('An open-source resume builder').evidence, false);
  assert.equal(noahStudyFields('Answers with sources and citations').evidence, true);
  assert.equal(noahStudyFields('出典の付いたページを返す').evidence, true);
  assert.equal(noahStudyFields('').pain, false);
  assert.deepEqual(noahStudyCount(['Search the web', 'Stop doing it manually']).written.pain, 1);
  assert.ok(noahStudyExcluded('x/agent-framework', 'A framework for building agents'));
});

void test('手の読み 20 件: 一致の数は、残した読みから数え直せる', () => {
  const check = study.handCheck;
  assert.equal(check.items.length, 20);
  let same = 0;
  for (const row of check.items) {
    const item = study.items[row.index];
    assert.equal(item.name, row.name);
    assert.deepEqual(Object.keys(row.hand), NOAH_STUDY_FIELDS);
    assert.ok(row.note.trim().length > 0, `${row.name} の読みの理由`);
    same += NOAH_STUDY_FIELDS.filter((field) => row.hand[field] === item.fields[field]).length;
  }
  assert.equal(check.agreement.cells, 160);
  assert.equal(check.agreement.same, same);
  for (const field of NOAH_STUDY_FIELDS) {
    assert.equal(check.agreement.byField[field].same, check.items.filter((row) => row.hand[field] === study.items[row.index].fields[field]).length, field);
  }
});

void test('作り直し 10 件: 全部に出典と結果があり、道が出なかった物に証拠は無い', () => {
  const rows = study.rebuild.rows;
  assert.equal(rows.length, 10);
  for (const row of rows) {
    assert.ok(study.items.some((item) => item.name === row.name && item.source === row.source), `${row.name} は 100 個の中の物`);
    assert.ok(['chosen', 'asked', 'none'].includes(row.outcome));
    if (row.outcome !== 'chosen') assert.equal(row.chosen, null);
    if (row.outcome === 'none') assert.deepEqual(row.candidates, []);
    assert.ok(row.said.trim() && row.original.trim() && row.sameEvidence.trim());
  }
});
