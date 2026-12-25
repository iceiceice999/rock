// Jev が、1 回押しで作った Agent の試した結果を判定する式（lib/jev-trial.ts）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { jevTrialNeeds, jevTrialVerdict } from '../lib/jev-trial.ts';
import { eveCheckAccept } from '../lib/eve-combination.ts';

const verdict = (acceptance, output) => jevTrialVerdict(acceptance, output).verdict;
void test('読める条件だけを、機械で判定する', () => {
  assert.deepEqual(jevTrialNeeds('「担当者」と「期限」を含む。20行以内'), [{ kind: 'include', word: '担当者' }, { kind: 'include', word: '期限' }, { kind: 'maxLines', count: 20 }]);
  assert.deepEqual(jevTrialNeeds('出力は「合計」を含み、かつ１００文字以内であること。'), [{ kind: 'include', word: '合計' }, { kind: 'maxChars', count: 100 }]);
  assert.deepEqual(jevTrialNeeds('The output includes "Owner" and "Deadline"; at most 20 lines'), [{ kind: 'include', word: 'Owner' }, { kind: 'include', word: 'Deadline' }, { kind: 'maxLines', count: 20 }]);
  assert.equal(verdict('「期限」を含む。2行以内', '期限\n1月10日'), 'pass');
  assert.deepEqual(jevTrialVerdict('「期限」を含む。2行以内', 'a\nb\nc'), { verdict: 'fail', missing: [{ kind: 'include', word: '期限' }, { kind: 'maxLines', count: 2 }] });
});
void test('1 か所でも読めない条件は、合格にしない', () => {
  for (const text of ['', '分かりやすい', '担当者がある', '「期限」を含み、分かりやすい', '各行に「期限」を含む', '「期限」を含まない', '「A」を含む、または「B」を含む', '「A」か「B」を含む', '10行以内、1行20文字以内', '「期限」を含む行が3行以上', 'does not include "X"', 'includes "X" or "Y"', '「 」を含む'])
    assert.equal(verdict(text, '期限 A B X Y'), 'unknown', text);
  assert.equal(verdict('10行以内', '  \n '), 'fail', '空の結果は合格にしない');
});
void test('長さと語の判定は、工程の合格条件（eveCheckAccept）と同じ', () => {
  for (const output of ['期限は明日', '👨‍👩‍👧期限', '期', '期限'.repeat(6)]) {
    assert.equal(verdict('「期限」を含む。3文字以上。10文字以内', output) === 'pass', eveCheckAccept({ type: 'text', minLength: 3, maxLength: 10, mustInclude: ['期限'] }, output).ok, output);
  }
});
