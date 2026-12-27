// 名義を売りに出せるかの判定と、働く単位の重なり（codex/tasks/222 の 2.2・2.9・3 章の表の 2 行目。設計は docs/noah/agent-market.md の 5.2・5.3）。
import assert from 'node:assert/strict';
import test from 'node:test';

import { NOAH_TITLE_RULES, noahTitleEligible, noahUnitOverlap } from '../lib/noah-title-eligible.ts';
import { noahGenomeBook, noahGenomeFuse, noahGenomeRoot } from '../lib/noah-genome.ts';

const passing = { inside: true, months: 12, buyers: 10, genomeVerified: true, onShelf: true, openDisputes: 0, frozenTrades: 0, valueMidYen: 3_000_000, sellerVerified: true, companyRun: false };
const KEYS = ['inside', 'months', 'buyers', 'verified', 'clean', 'value', 'people', 'company'];

void test('8 つの条件が全部届くと、売りに出せる。数は候補（12 か月・10 人）。評価額の下限は無い', () => {
  assert.deepEqual(NOAH_TITLE_RULES, { months: 12, buyers: 10, minValueYen: 0 });
  const result = noahTitleEligible(passing);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.map((check) => check.key), KEYS);
  assert.ok(result.checks.every((check) => check.ok && check.text.endsWith('。')));
});

void test('条件を 1 つずつ落とすと、その鍵だけが偽になる。文に、あとどれだけ足りないかが入る', () => {
  const drops = {
    inside: [{ inside: false }, 'この Agent は、Noah の外のアカウントで入金を受けています。今は、売りに出せません。'],
    months: [{ months: 8 }, '記録が、あと 4 か月要ります（今 8 か月）。'],
    buyers: [{ buyers: 7 }, '買い手が、あと 3 人要ります（今 7 人）。'],
    verified: [{ genomeVerified: false }, '記録の検査に通っていません。'],
    clean: [{ openDisputes: 1 }, '確かめ中の請求があります。'],
    people: [{ sellerVerified: false }, '本人の確認を、済ませてください。'],
    company: [{ companyRun: true }, '会社が運営する Agent は、売りに出せません。'],
  };
  for (const [key, [change, text]] of Object.entries(drops)) {
    const result = noahTitleEligible({ ...passing, ...change });
    assert.equal(result.ok, false, key);
    assert.deepEqual(result.checks.filter((check) => !check.ok).map((check) => check.key), [key], key);
    assert.equal(result.checks.find((check) => check.key === key).text, text, key);
  }
  // 棚に載っていない・止められた売り買いがある時も、その鍵だけが偽。
  assert.equal(noahTitleEligible({ ...passing, onShelf: false }).checks.find((check) => check.key === 'verified').text, '棚に載っていません。');
  assert.equal(noahTitleEligible({ ...passing, frozenTrades: 1 }).checks.find((check) => check.key === 'clean').text, '止められた売り買いがあります。');
});

void test('評価額が低い時も、出せない時も、ほかの条件がそろえば売りに出せる。値段は、売る人が決める', () => {
  for (const valueMidYen of [null, 0, 1, 2_999_999, 54_000_000]) {
    const result = noahTitleEligible({ ...passing, valueMidYen });
    assert.equal(result.ok, true, String(valueMidYen));
    assert.deepEqual(result.checks.map((check) => check.key), KEYS);
    assert.equal(result.checks.find((check) => check.key === 'value').text, '値段は、売る人が決めます。');
  }
  // 下限を渡した時だけ、届いているかを見る（式は残っている）。
  const rules = { ...NOAH_TITLE_RULES, minValueYen: 3_000_000 };
  for (const [valueMidYen, ok] of [[null, false], [2_999_999, false], [3_000_000, true]]) assert.equal(noahTitleEligible({ ...passing, valueMidYen }, rules).ok, ok);
});

void test('「value」の文に、額を書かない（届いた時も、届いていない時も）', () => {
  for (const valueMidYen of [null, 0, 2_999_999, 3_000_000, 54_000_000]) {
    const text = noahTitleEligible({ ...passing, valueMidYen }).checks.find((check) => check.key === 'value').text;
    assert.ok(!/[0-9０-９]|円|万/u.test(text), text);
  }
});

void test('働く単位の重なり: 同じ記録は 1、重なりなしは 0、4 つのうち 2 つは 0.5（小さい方の単位の数で割る）', () => {
  const book = noahGenomeBook();
  const parts = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => book.add(noahGenomeRoot({ ref: `${name}@1`, born: '2026-12-11', maker: 'm', topic: 'money' })));
  const fuse = (ref, list) => book.add(noahGenomeFuse({ ref, born: '2026-12-11', maker: 'seller', topic: 'money', units: list.map((index) => ({ key: `u${index}`, by: parts[index] })) }));
  const sold = fuse('sold@1', [0, 1, 2, 3]);
  assert.equal(noahUnitOverlap(sold, sold), 1);
  assert.equal(noahUnitOverlap(sold, fuse('other@1', [4, 5])), 0);
  assert.equal(noahUnitOverlap(sold, fuse('half@1', [0, 1, 4, 5])), 0.5);
  // 小さい方で割る: 2 つの単位が、両方とも売った Agent にある → 1。
  assert.equal(noahUnitOverlap(sold, fuse('small@1', [2, 3])), 1);
  assert.equal(noahUnitOverlap(fuse('small2@1', [2, 3]), sold), 1);
});
