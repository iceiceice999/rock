// 理由の言葉（W-noah-letting-go-8・R-noah-letting-go-08・R-noah-letting-go-12）。
// 既定は「ふつう」の言葉で 1 文。言葉の組を替えても、見分ける結果は変わらない。
import assert from 'node:assert/strict';
import test from 'node:test';
import * as record from '../toolkits/noah-letting-go/record.mjs';

const { BASES, classify, farewellLines, questionFor, reasonFor, verdictOf } = record;
const BUDDHIST_WORDS = /縁|筏|川|渡り|役目|送ります|選ばなかった道|生きた跡|つなが|果たし/u;
const SIGNALS = { protectWords: ['契約書', '確定申告'], duplicateOf: 'docs/a.txt' };

/** Every input of the split that can change its result. */
function* splits() {
  const flags = ['orders', 'malformed', 'noWords', 'openedUnknown', 'reobtainableType'];
  const answers = [null];
  for (const q1 of ['yes', 'no', 'unknown'])
    for (const q2 of ['lived', 'not-taken', 'neither'])
      for (const q3 of ['yes', 'no', 'unknown'])
        for (const q4 of ['yes', 'no'])
          for (const q5 of ['yes', 'no'])
            for (const q6 of ['yes', 'no'])
              for (const q8 of ['keep', 'discard', 'unknown']) answers.push({ q1, q2, q3, q4, q5, q6, q8 });
  for (const answer of answers)
    for (const readable of [true, false])
      for (const duplicateOf of [null, 'docs/a.txt'])
        for (const flag of [null, ...flags]) yield { answers: answer, readable, duplicateOf, ...(flag ? { [flag]: true } : {}) };
  yield { protectWords: ['契約書'] };
  for (const guard of ['secret-file', 'app-part', 'other-owner', 'shared-drive', 'recent']) yield { guard };
}

void test('every basis has one plain sentence by default (R-08), without the words of the second stage (W-8)', () => {
  assert.ok(BASES.length >= 27);
  for (const basis of [...BASES, 'a-basis-nobody-knows', 'toString', undefined]) {
    for (const what of ['サークルのパンフレット', '', 'チラシ。2 枚目。']) {
      const reason = reasonFor({ basis, what, signals: SIGNALS });
      assert.equal(reason.split('。').length - 1, 1, `${basis}: ${reason}`);
      assert.ok(reason.endsWith('。'), `${basis}: ${reason}`);
      assert.doesNotMatch(reason, BUDDHIST_WORDS, String(basis));
    }
    assert.doesNotMatch(questionFor({ basis, answers: null }), BUDDHIST_WORDS, String(basis));
    assert.doesNotMatch(farewellLines([{ basis }]).join(''), BUDDHIST_WORDS, String(basis));
  }
});

void test('the reasons say why, in plain words', () => {
  const reason = (basis) => reasonFor({ basis, what: 'チラシ' });
  assert.equal(reason('not-taken'), '「チラシ」は、参加しなかった催しや、選ばなかった進路などの資料です。');
  assert.equal(reason('expired'), '「チラシ」は、もう過ぎた日のための物です。');
  assert.equal(reason('reobtainable'), '「チラシ」は、今している事に使わず、必要になればまた手に入る物です。');
  assert.equal(questionFor({ basis: 'conflict-keep-vs-discard', answers: null }), 'これは、もう使い終えた物ですか。');
});

void test('the words of the second stage are kept, and only the exact value chooses them', () => {
  const item = { basis: 'not-taken', what: 'チラシ' };
  assert.match(reasonFor(item, 'buddhist'), /縁が尽きています/);
  assert.match(questionFor({ basis: 'conflict-keep-vs-discard' }, 'buddhist'), /筏/);
  assert.equal(farewellLines([item], 'buddhist').at(-1), '役目を終えた物を、送ります。');
  for (const words of [undefined, null, '', '1', 'plain', 'Buddhist', 0, true]) {
    assert.equal(reasonFor(item, words), reasonFor(item), String(words));
    assert.equal(questionFor({ basis: 'conflict-keep-vs-discard' }, words), 'これは、もう使い終えた物ですか。', String(words));
    assert.deepEqual(farewellLines([item], words), farewellLines([item]), String(words));
  }
});

void test('the words never change the verdict, the category or the basis (R-12)', () => {
  const met = new Set();
  let differs = 0;
  for (const input of splits()) {
    const split = classify(input);
    assert.ok(BASES.includes(split.basis), split.basis);
    met.add(split.basis);
    const results = [undefined, 'buddhist'].map((words) => {
      const item = { ...split, what: 'チラシ', signals: SIGNALS, evidence: '部員募集', answers: input.answers };
      item.reason = reasonFor(item, words);
      item.question = questionFor(item, words);
      const { verdict, quote } = verdictOf(item);
      return { reason: item.reason, result: { category: item.category, basis: item.basis, verdict, quote } };
    });
    assert.deepEqual(results[1].result, results[0].result);
    assert.deepEqual(results[0].result, { ...split, verdict: record.VERDICTS[split.category], quote: '部員募集' });
    if (results[0].reason !== results[1].reason) differs += 1;
  }
  assert.ok(differs > 0, 'the two sets really have different words');
  // These three are not made by the split: the model gave no answer, or the person decided.
  assert.deepEqual(BASES.filter((basis) => !met.has(basis)), ['model-failed', 'person-keep', 'person-let-go']);
});
