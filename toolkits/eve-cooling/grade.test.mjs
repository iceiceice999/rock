import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeChunk, wilson } from './grade.mjs';

const TEXT = '第1条 会員は、登録の時に正しい情報を届け出るものとします。\n第2条 会員は、虚偽の申告をしてはならないものとします。';
const item = (quote, kind = '登録の条件') => ({ kind, item: '言い換え', quote });
const A = '登録の時に正しい情報を届け出るものとします', B = '虚偽の申告をしてはならないものとします';

test('引用が文に入っている返事で kept が増える', () => {
  assert.deepEqual(gradeChunk(JSON.stringify([item(A)]), TEXT), { jsonOk: true, kept: 1, dropped: 0, pass: true });
  assert.equal(gradeChunk(JSON.stringify([item(A), item(B, '禁止')]), TEXT).kept, 2);
});

test('引用を 1 文字変えた返事で kept が 0', () => {
  assert.deepEqual(gradeChunk(JSON.stringify([item(A.replace('正', '新'))]), TEXT), { jsonOk: true, kept: 0, dropped: 1, pass: false });
});

test('JSON でない返事で jsonOk が false', () => {
  assert.equal(gradeChunk('登録の条件は次のとおりです。', TEXT).jsonOk, false);
  assert.equal(gradeChunk('[{"kind":]', TEXT).jsonOk, false);
});

test('Wilson の区間が 0/10・10/10・5/10 で正しい', () => {
  const near = (got, low, high) => { assert.ok(Math.abs(got.low - low) < 5e-5, `${got.low}`); assert.ok(Math.abs(got.high - high) < 5e-5, `${got.high}`); };
  near(wilson(0, 10), 0, 0.2775);
  near(wilson(10, 10), 0.7225, 1);
  near(wilson(5, 10), 0.2366, 0.7634);
  assert.equal(wilson(0, 0), null);
});
