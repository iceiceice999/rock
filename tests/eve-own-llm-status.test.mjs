// 自社の LLM の今の状態の書き方（W-eve-own-llm-data-5、R-eve-own-llm-data-04・06・07）。
// 測った数（作業票 182 の結果の文書）が無い間は「まだ」と書く。測った後に「動く」と書く文には、その結果へのリンクを付ける。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { EVE_LEARNING_STEPS } from '../lib/eve-learning-contract.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const RESULTS = 'compute-pool-llm-lot-results.md';
const measured = existsSync(join(root, 'docs/noah', RESULTS));

/** 「みんなの計算で動く自社の LLM は…」と言い切る文のうち、「まだ」も、測った結果へのリンクも無い物。 */
function unproved(text, hasResults) {
  return text.split(/[。\n]/u).filter((sentence) => /みんなの計算.{0,60}自社の ?LLM ?[はがを]|自社の ?LLM ?[はがを].{0,30}みんなの計算で.{0,10}動/u.test(sentence))
    .filter((sentence) => !/まだ|目指/u.test(sentence) && !(hasResults && sentence.includes(RESULTS)));
}

void test('書き方の見張り: 測った結果の無い「動く」だけを見つける', () => {
  assert.equal(unproved('みんなの計算で動く自社の LLM は、まだできていない。', false).length, 0);
  assert.equal(unproved('自社の LLM は、みんなの計算で動きます。', false).length, 1);
  assert.equal(unproved('みんなの計算で動く自社の LLM が使えます。', true).length, 1);
  assert.equal(unproved(`みんなの計算で動く自社の LLM が使えます（[測った数](${RESULTS})）。`, false).length, 1);
  assert.equal(unproved(`みんなの計算で動く自社の LLM が使えます（[測った数](${RESULTS})）。`, true).length, 0);
});

void test('文書と画面: 測った数の無い所に「みんなの計算で自社の LLM が動く」と書いていない', () => {
  const files = [['docs/services', /\.md$/], ['docs/products', /\.md$/], ['docs/noah', /\.md$/], ['components', /\.tsx$/], ['lib', /^noah-i18n.*\.ts$/]]
    .flatMap(([dir, name]) => readdirSync(join(root, dir)).filter((file) => name.test(file)).map((file) => join(dir, file)));
  assert.ok(files.length > 100);
  const found = files.flatMap((file) => unproved(readFileSync(join(root, file), 'utf8'), measured).map((sentence) => `${file}: ${sentence.trim()}`));
  assert.deepEqual(found, []);
  // 測る前は、「まだできていない」と出る。
  if (!measured) assert.match(readFileSync(join(root, 'docs/services/eve-learning-gate.md'), 'utf8'), /みんなの計算で動く自社の LLM は、まだできていない/);
});

void test('最初に出す工程は 3 つ全部。棚の台帳で自社の物に替えた行には、例題の結果が付いている', () => {
  assert.deepEqual(EVE_LEARNING_STEPS.map((step) => step.ref), ['extract', 'classify', 'reformat']);
  const months = readdirSync(join(root, 'data/eve-model-shelf')).filter((file) => /^\d{4}-\d{2}\.json$/.test(file));
  assert.ok(months.length > 0);
  for (const month of months) {
    const { rows } = JSON.parse(readFileSync(join(root, 'data/eve-model-shelf', month), 'utf8'));
    for (const row of rows.filter((item) => item.ownerKind === 'own')) assert.ok(row.exam, `${month}: ${row.stepRef} ${row.modelRef}`);
  }
});
