// W-noah-job-create-6: 公式の決まりの 5 つの行と、工程の門。頁と読んだ日の無い行の工程は、自動で動かない。
// 下の頁・日・引用は、形を試すための偽の値（example.com）。本物の決まりではない。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_CREATE_OFFICIAL_QUOTE_MAX, NOAH_CREATE_OFFICIAL_RULES, checkNoahCreateOfficialRules, noahCreateOfficialGate, noahCreateOfficialMustReplace,
} from '../lib/noah-create-official-rules.ts';

const topics = ['auto-post', 'auto-reply', 'ai-label', 'account-count', 'account-create'];
const read = (topic, over = {}) => ({ topic, verdict: 'allowed', page: 'https://example.com/rules', readOn: '2026-01-02', quote: 'sample', ...over });
const table = (changed = {}) => topics.map((topic) => read(topic, changed[topic]));

void test('today: five instagram rows, all unknown, so no step is automatic; the three rows that were read keep their page', () => {
  const rules = NOAH_CREATE_OFFICIAL_RULES.instagram;
  assert.deepEqual(rules.map(({ topic }) => topic), topics);
  assert.deepEqual(rules.map(({ verdict }) => verdict), topics.map(() => 'unknown'));
  assert.deepEqual(topics.map((topic) => noahCreateOfficialGate(rules, topic)), topics.map(() => 'owner'));
  assert.deepEqual(checkNoahCreateOfficialRules(rules), []);
  assert.equal(noahCreateOfficialMustReplace(rules), false);
  // 読んだ行は、頁・読んだ日・引用の 3 つがそろう。読めなかった行は、3 つとも空。
  for (const { topic, page, readOn, quote } of rules) {
    const read = ['auto-post', 'auto-reply', 'ai-label'].includes(topic);
    assert.equal(page !== null && readOn !== null && quote !== null, read, topic);
    assert.equal(page === null && readOn === null && quote === null, !read, topic);
    if (read) assert.equal(new URL(page).protocol, 'https:', topic);
  }
});

void test('allowed is automatic only with both a page and a read date', () => {
  for (const topic of topics) {
    assert.equal(noahCreateOfficialGate(table(), topic), 'auto');
    for (const over of [{ page: null }, { readOn: null }, { page: '' }, { page: 'http://example.com' }, { page: 'rules' }, { readOn: '' }, { readOn: '2026-02-30' }, { readOn: '2026/01/02' }, { verdict: 'unknown' }]) {
      assert.equal(noahCreateOfficialGate(table({ [topic]: over }), topic), 'owner', JSON.stringify(over));
    }
  }
  assert.equal(noahCreateOfficialGate([], 'auto-post'), 'owner', 'no row');
});

void test('forbidden is never, even without a page; two rows for one topic are never automatic', () => {
  assert.equal(noahCreateOfficialGate(table({ 'auto-reply': { verdict: 'forbidden' } }), 'auto-reply'), 'never');
  assert.equal(noahCreateOfficialGate([read('auto-reply', { verdict: 'forbidden', page: null, readOn: null })], 'auto-reply'), 'never');
  assert.equal(noahCreateOfficialGate([read('auto-post'), read('auto-post')], 'auto-post'), 'owner');
  assert.equal(noahCreateOfficialGate([read('auto-post'), read('auto-post', { verdict: 'forbidden' })], 'auto-post'), 'never');
});

void test('the shape check finds missing, repeated and unproven rows', () => {
  const problems = (rules) => checkNoahCreateOfficialRules(rules).map(({ topic, problem }) => `${topic}:${problem}`);
  assert.deepEqual(problems(table()), []);
  assert.deepEqual(problems(table().slice(1)), ['auto-post:missing']);
  assert.deepEqual(problems([...table(), read('ai-label')]), ['ai-label:duplicate']);
  assert.deepEqual(problems([...table(), read('other')]), ['other:unknown-topic']);
  assert.deepEqual(problems(table({ 'ai-label': { verdict: 'maybe' } })), ['ai-label:verdict']);
  for (const verdict of ['allowed', 'forbidden']) {
    assert.deepEqual(problems(table({ 'auto-post': { verdict, page: null, readOn: null, quote: null } })), ['auto-post:page', 'auto-post:read-on', 'auto-post:quote']);
  }
  assert.deepEqual(problems(table({ 'auto-post': { quote: ' ' } })), ['auto-post:quote']);
  assert.deepEqual(problems(table({ 'auto-post': { quote: 'あ'.repeat(NOAH_CREATE_OFFICIAL_QUOTE_MAX) } })), []);
  assert.deepEqual(problems(table({ 'auto-post': { quote: 'あ'.repeat(NOAH_CREATE_OFFICIAL_QUOTE_MAX + 1) } })), ['auto-post:quote']);
  assert.deepEqual(problems(table({ 'auto-post': { verdict: 'unknown', page: 'http://example.com', readOn: null, quote: null } })), ['auto-post:page']);
});

void test('the kind is replaced only when posting or creating the account is forbidden', () => {
  assert.equal(noahCreateOfficialMustReplace(table()), false);
  for (const topic of topics) {
    assert.equal(noahCreateOfficialMustReplace(table({ [topic]: { verdict: 'forbidden' } })), ['auto-post', 'account-create'].includes(topic), topic);
  }
});
