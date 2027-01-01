import assert from 'node:assert/strict';
import test from 'node:test';
import { eveArticleReview, eveArticleSheet, eveArticleSteps } from '../lib/eve-article.ts';
import { eveCaseFrom, eveCasePasted } from '../lib/eve-case.ts';
import { screen } from './fixtures/noah/screen.mjs';

const brief = '記事数 1記事\nAIツール使用OK（個人情報・機密情報は渡さない）\n「図書館」を含む。5文字以上、2行以内。';
const sample = '① 本の絵を押す　｜　「図書館」\n② 施設を選ぶ　｜　開館日';

void test('本文だけを測る。見出しにしかない言葉は未達。概数を下限に変えない', () => {
  const item = eveCaseFrom(eveCasePasted(brief), null, 0);
  assert.equal(item.rules.ai, 'allowed');
  const r = eveArticleReview(item, '# 図書館\n\n一　二 三\n四🟢');
  assert.deepEqual([r.chars, r.lines, r.checks.map(c => c.ok)], [5, 2, [true, true, false]]);
  assert.equal(eveArticleReview(item, sample).checks.every(c => c.ok), true);
  assert.deepEqual(eveCaseFrom(eveCasePasted('記事執筆\n約1,500文字〜'), null, 0).wanted.size, []);
});
void test('手順だけを抜き出す。空欄の見本は取り込まず、本文を印刷物に混ぜない', () => {
  const article = '載せない部分\n' + sample + '\n①（　）を押す｜（　）が見える';
  assert.equal(eveArticleSteps(article).steps.length, 2);
  const sheet = eveArticleSheet('使い方', article);
  assert.doesNotMatch(sheet, /載せない|https?:|<script/iu);
  assert.match(sheet, /「図書館」/u);
  assert.equal(sheet.match(/<section>/gu).length, 2);
});
void test('題、操作、結果はデータとして扱う。空・欠落・過長・番号飛び・行超過を拒む', () => {
  const sheet = eveArticleSheet('</title>', '<script>｜<img onerror=alert(1)>');
  assert.doesNotMatch(sheet, /<script|<img/iu);
  assert.match(sheet, /&lt;script&gt;/u);
  for (const source of ['', '左｜', '左｜右｜右', '左｜（　）', '左｜' + '右'.repeat(27), '② 次｜結果', '左｜右\n'.repeat(7)]) {
    assert.equal(eveArticleSheet('題', source), null);
  }
  assert.equal(eveArticleSheet(' ', sample), null);
});
void test('許可された記事だけで試作。募集を変えたら原稿を持ち越さず、外部へ送らない', async () => {
  const stage = screen({}), page = stage.mount('components/eve-case.tsx', { onUse: () => assert.fail() });
  await page.click('案件の担当を決める');
  for (const body of [brief, '記事 1記事\n校正のみAI利用可', '記事 1記事\nAI禁止です。']) {
    await page.change(page.find('textarea')[0], body);
    await page.click('この案件を読む');
    if (body === brief) {
      await page.click('例で試す');
      assert.match(page.text(), /手順書と記入用紙を保存/u);
      assert.match(page.text(), /文章写作/u);
      assert.equal(page.find('button', '手順書と記入用紙を保存')[0].props.disabled, false);
    } else assert.equal(page.find('textarea').length, 1);
  }
  assert.equal(stage.calls.length, 0);
});
