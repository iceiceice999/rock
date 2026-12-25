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
  for (const text of ['', '分かりやすい', '担当者がある', '「期限」を含み、分かりやすい', '各行に「期限」を含む', '「期限」を含まない', '「A」を含む、または「B」を含む', '「A」か「B」を含む', '10行以内、1行20文字以内', '「期限」を含む行が3行以上', 'does not include "X"', 'includes "X" or "Y"', '20行以内', '1文字以上', 'at most 5 lines', '「 」を含む'])
    assert.equal(verdict(text, '期限 A B X Y'), 'unknown', text);
  assert.equal(verdict('「期限」を含む', '  \n '), 'fail', '空の結果は合格にしない');
});
void test('長さと語の判定は、工程の合格条件（eveCheckAccept）と同じ', () => {
  for (const output of ['期限は明日', '👨‍👩‍👧期限', '期', '期限'.repeat(6)]) {
    assert.equal(verdict('「期限」を含む。3文字以上。10文字以内', output) === 'pass', eveCheckAccept({ type: 'text', minLength: 3, maxLength: 10, mustInclude: ['期限'] }, output).ok, output);
  }
});
void test('断りの返事は、どの条件の替え方でも合格にならない', () => {
  for (const output of ['申し訳ありませんが、作れません。', '担当者と期限が分からないので、作れませんでした。', 'I cannot make this.'])
    for (const text of ['20行以内', '1行以上', '「作れません」を含む', '「。」を含む', '「担当者」と「期限」を含む。20行以内', 'includes "I"; at most 5 lines', ''])
      assert.notEqual(verdict(text, output), 'pass', text);
});
void test('前に読めた条件は、作り直しの後も残る', () => {
  const before = jevTrialNeeds('「期限」を含む');
  assert.deepEqual(jevTrialVerdict('「一覧」を含む', '一覧です', before), { verdict: 'fail', missing: [{ kind: 'include', word: '期限' }] });
  assert.equal(jevTrialVerdict('「一覧」を含む', '一覧と期限です', before).verdict, 'pass');
  assert.equal(jevTrialVerdict('何でもよい', '一覧と期限です', before).verdict, 'unknown');
});
void test('300 文字の意地悪な条件でも、50 ミリ秒以内に答える', () => {
  jevTrialNeeds('「A」を含む');
  for (const text of ['「A」' + '、  '.repeat(98) + 'x', '「A」' + ' '.repeat(296), '「A」' + '、と'.repeat(148), '「A」と'.repeat(74), '「'.repeat(300), '"'.repeat(299), 'contains ' + '"A" and '.repeat(36), '1'.repeat(300), '全体 '.repeat(100)]) {
    const started = performance.now(); jevTrialNeeds(text.slice(0, 300));
    assert.ok(performance.now() - started < 50, text.slice(0, 20));
  }
});
void test('短い断りは、頼んだ語が入っていても合格にならない（見直しの 4 つの例）', () => {
  for (const [text, output] of [['「期限」を含む', '期限が書かれていないので、一覧にできません。'], ['「期限」を含む', '期限を含む一覧を作ることができません。'], ['「期限」を含む', '期限の一覧は、作成いたしかねます。'], ['includes "deadline"', 'Unable to produce the deadline list.'], ['includes "deadline"', 'I couldn’t find a deadline.']])
    assert.deepEqual(jevTrialVerdict(text, output), { verdict: 'fail', missing: [{ kind: 'refused' }] }, output);
  assert.equal(verdict('「期限」を含む', '期限: 1月10日。' + '担当は佐藤さん。'.repeat(20) + '会場は予約できません。'), 'pass', '長い成果の中の言葉では落とさない');
});
