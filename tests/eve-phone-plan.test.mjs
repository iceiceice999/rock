// 端末の中のエヴァの組み分け（lib/eve-phone.ts の buildPhonePlan）。札は手で入れる。モデルは読まない。
// 直した点の元: docs/services/eve-design-architecture-20261229.md §2.2 の再現表。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhonePlan, phoneLang, phonePlanText } from '../lib/eve-phone.ts';
import { eveBrowserDesign } from '../lib/eve-in-browser.ts';

const plan = (text, labels, screen) => buildPhonePlan(text, labels, screen).agents;

void test('調べる→書く→調べる は、順のまま3工程。同じ仕事が続く間は1工程', () => {
  const agents = plan('価格を調べて。比較記事を書いて。その記事の数値を別の資料で調べ直して。', [['search'], ['write'], ['search']]);
  assert.deepEqual(agents.map(a => a.role), ['調べる担当', '文章の担当', '調べる担当（2回目）']);
  assert.deepEqual(agents.map(a => a.needs), ['request', 'previous', 'all']);
  assert.match(agents[2].goal, /その記事の数値を別の資料で調べ直して。/u);
  assert.doesNotMatch(agents[0].goal, /調べ直して/u);
  assert.deepEqual(plan('A社を調べて。B社も調べて。比較を書いて。', [['search'], ['search'], ['write']]).map(a => a.role), ['調べる担当', '文章の担当']);
  // 間の条件や禁止は、仕事を切らない。
  assert.equal(plan('A社を調べて。短く。B社も調べて。', [['search'], 'rule', ['search']]).length, 1);
  // 同じ2つの仕事の文が続く時も、担当は2人のまま。
  assert.equal(plan('A社を調べて表にして。B社も同じに。', [['search', 'chores'], ['search', 'chores']]).length, 2);
  assert.deepEqual(plan('Check it. Write it. Check it again.', [['search'], ['write'], ['search']]).map(a => a.role), ['Researcher', 'Writer', 'Researcher (round 2)']);
  assert.deepEqual(plan('请查价格。请写文章。请查数值。', [['search'], ['write'], ['search']]).map(a => a.role), ['查资料', '写文章', '查资料（第2次）']);
});

void test('上限を超えた分は最後の担当にまとめ、文は1つも落とさない', () => {
  const lines = ['調べて1。', '書いて2。', '調べて3。', '書いて4。', '調べて5。', '書いて6。'];
  const labels = [['search'], ['write'], ['search'], ['write'], ['search'], ['write']];
  const agents = plan(lines.join(''), labels);
  assert.equal(agents.length, 5);
  for (const line of lines) assert.ok(agents.some(a => a.goal.includes(line)), line);
  assert.equal(agents[4].role, '調べる担当（3回目） + 文章の担当（3回目）');
  assert.equal(agents[4].needs, 'all');
  // 画面の設計案は4工程まで。
  const design = eveBrowserDesign(lines.join(''), JSON.stringify(labels));
  assert.equal(design.plan.steps.length, 4);
  for (const line of lines) assert.ok(design.plan.steps.some(step => step.output.includes(line)), line);
  assert.equal(design.plan.acceptance.match(/出どころ/gu).length, 1);
});

void test('「しないで」だけの依頼は、担当を作らずに聞き返す', () => {
  assert.deepEqual(plan('送信しないで。', ['no']), []);
  assert.deepEqual(eveBrowserDesign('送信しないで。', '["no"]'), { reply: '条件は分かりました。何をすればいいか教えてください。', plan: null });
  assert.deepEqual(eveBrowserDesign('Do not send it.', '["no"]'), { reply: 'I understand the condition. What would you like me to do?', plan: null });
  assert.deepEqual(eveBrowserDesign('不要发送。', '["no"]'), { reply: '明白了这个条件。请告诉我要做什么。', plan: null });
  // 条件の文があって仕事が無い時は、今までどおり文章の担当。
  assert.deepEqual(plan('こんにちは。', ['rule']).map(a => a.work), ['write']);
  assert.deepEqual(plan('短く。送信しないで。', ['rule', 'no']).map(a => a.work), ['write']);
});

void test('独立とはっきり書いてある工程だけ、依頼だけを材料にする', () => {
  const needs = text => plan(text, [['search'], ['image']]).map(a => a.needs);
  assert.deepEqual(needs('A社の価格を調べて。独立してロゴの絵を描いて。'), ['request', 'request']);
  assert.deepEqual(needs('A社の価格を調べて。それとは別にロゴの絵を描いて。'), ['request', 'request']);
  assert.deepEqual(needs('A社の価格を調べて。別にロゴの絵を描いて。'), ['request', 'request']);
  assert.deepEqual(needs('A社の価格を調べて。ロゴの絵を描いて。'), ['request', 'previous']);
  assert.deepEqual(needs('A社の価格を調べて。地域別にロゴの絵を描いて。'), ['request', 'previous']);
  assert.deepEqual(needs('A社の価格を調べて。タイプ別にロゴの絵を描いて。'), ['request', 'previous']);
  assert.deepEqual(needs('Research the price. Separately, draw a logo.'), ['request', 'request']);
  assert.deepEqual(needs('Research the price. Draw a logo independently.'), ['request', 'request']);
  assert.deepEqual(needs('请查价格。另外单独画一个标志。'), ['request', 'request']);
  assert.deepEqual(needs('请查价格。另外 ， 请 单独画一个标志。'), ['request', 'request']);
  assert.deepEqual(needs('请查价格。请 ' + '也 '.repeat(100) + '画一个标志。'), ['request', 'previous']);
  assert.deepEqual(needs('请查价格。请画独立游戏的标志。'), ['request', 'previous']);
  // 同じ言葉が文の中身として出る時は、数えない。
  assert.deepEqual(needs('市場を調べて。会社から独立して働く人向けの絵を描いて。'), ['request', 'previous']);
  assert.deepEqual(needs('Research it. Draw a charger that is sold separately.'), ['request', 'previous']);
  assert.deepEqual(needs('请查价格。画一张关于经济独立的图。'), ['request', 'previous']);
  // 同じ文の2つ目の仕事は、1つ目の結果を使う。
  assert.deepEqual(plan('独立して調べて絵を描いて。', [['search', 'image']]).map(a => a.needs), ['request', 'previous']);
  // 担当の文の一部だけに書いてある時は、前の結果を渡す。
  assert.deepEqual(plan('調べて。別に絵を描いて。その結果の図も描いて。', [['search'], ['image'], ['image']]).map(a => a.needs), ['request', 'previous']);
});

void test('仕事の文の中の、はっきりした禁止の一句は、全部の担当の「禁止」にも入る', () => {
  const agents = plan('依頼文を要約して、外には絶対送らないで。表紙の絵を描いて。', [['write'], ['image']]);
  for (const agent of agents) assert.match(agent.goal, /禁止: 外には絶対送らないで。/u);
  assert.match(agents[0].goal, /依頼文を要約して、外には絶対送らないで。/u);
  assert.match(plan('要約して、転載は禁止。', [['write']])[0].goal, /禁止: 転載は禁止。/u);
  assert.doesNotMatch(plan('辞書を見ないで済むように、やさしく書いて。', [['write']])[0].goal, /禁止/u);
  assert.doesNotMatch(plan('数が少ないで、まとめて書いて。', [['write']])[0].goal, /禁止/u);
  assert.match(plan('Summarize the request, but do not send it anywhere.', [['write']])[0].goal, /Not allowed: but do not send it anywhere\./u);
  assert.match(plan('Summarize it, without sharing the names.', [['write']])[0].goal, /Not allowed: without sharing the names\./u);
  assert.doesNotMatch(plan('Without a budget, how do I market this?', [['write']])[0].goal, /Not allowed/u);
  assert.match(plan('请总结请求内容，千万不要发到外面。', [['write']])[0].goal, /禁止：千万不要发到外面。/u);
  assert.doesNotMatch(plan('请调查价格，别的公司也查一下。', [['search']])[0].goal, /禁止/u);
  // 忘れないで・気にしないで・様子の話は、禁止ではない。
  for (const [text, lang] of [['価格も忘れないで、まとめて。', 'ja'], ['長さは気にしないで、詳しく書いて。', 'ja'], ['客が来ないで、困っている店の宣伝文を書いて。', 'ja'],
    ["Don't worry about length, just write it.", 'en'], ['Do not forget the price, and summarize.', 'en'], ['请写文章，别忘了价格。', 'zh']]) {
    assert.doesNotMatch(plan(text, [['write']], lang)[0].goal, /禁止|Not allowed/u, text);
  }
});

void test('かなの無い漢字の依頼は、日本語だけの字と画面の言葉で決める', () => {
  assert.equal(phoneLang('料金比較表作成。'), 'zh');
  assert.equal(phoneLang('料金比較表作成。', 'ja'), 'ja');
  assert.equal(phoneLang('料金比較表作成。', 'en'), 'zh');
  assert.equal(phoneLang('価格調査。'), 'ja');
  assert.equal(phoneLang('请查价格。', 'ja'), 'zh');
  assert.equal(phoneLang('Make a table.', 'ja'), 'en');
  assert.equal(phoneLang('料金表を作って。', 'zh-CN'), 'ja');
  assert.equal(eveBrowserDesign('料金比較表作成。', '[["write"]]', 'ja').plan.steps[0].role, '文章の担当');
  assert.equal(eveBrowserDesign('料金比較表作成。', '[["write"]]').plan.steps[0].role, '写文章');
  assert.match(phonePlanText('料金比較表作成。', buildPhonePlan('料金比較表作成。', [['write']], 'ja'), 'ja'), /^依頼: /u);
});

void test('180文字と600文字のどちらでも、複数の禁止は全員に全文を残す', () => {
  for (const [text, bans, marker] of [
    ['表に整理して。' + '🪷'.repeat(330) + 'について書いて。', ['公開しないで。', '名前は載せないで。'], '禁止: '],
    ['Sort this. Write about ' + 'x'.repeat(680) + '. ', ['Do not publish.', 'Do not include names.'], 'Not allowed: '],
    ['整理表格。请写文章' + '甲'.repeat(680) + '。', ['不要发布。', '禁止发送。'], '禁止：'],
  ]) {
    const raw = text + bans.join(' '), labels = [['chores'], ['write'], 'no', 'no'];
    const agents = plan(raw, labels), steps = eveBrowserDesign(raw, JSON.stringify(labels)).plan.steps;
    assert.equal(steps.length, 2);
    for (const [strings, limit] of [[agents.map(a => a.goal), 600], [steps.map(s => s.output), 180]]) {
      for (const output of strings) {
        assert.ok(output.length <= limit && output.isWellFormed());
        assert.ok(output.endsWith(marker + bans.join(' ')), output);
      }
    }
  }
  const raw = '次の内容で文章を書いて。' + '社外秘の項目'.repeat(110) + 'を公開しないで。';
  const held = eveBrowserDesign(raw, '[["write"],"no"]');
  assert.equal(held.plan, null);
  assert.match(held.reply, /禁止事項/u);
  assert.deepEqual(plan(raw, [['write'], 'no']), []);
});

void test('明示的に取り消した担当は合格条件と依存関係にも残らない', () => {
  const raw = '新しい料金を検索して。やっぱり検索しないで。';
  for (const label of ['no', 'rule', ['search']]) {
    const labels = [['search'], label];
    assert.deepEqual(plan(raw, labels), []);
    assert.equal(eveBrowserDesign(raw, JSON.stringify(labels)).plan, null);
  }
  for (const [request, labels] of [
    ['検索して。文章を書いて。検索は取り消して。', [['search'], ['write'], 'no']],
    ['Research it. Write it. Actually, do not search.', [['search'], ['write'], 'no']],
    ['请查资料。请写文章。取消搜索。', [['search'], ['write'], 'no']],
  ]) {
    const agents = plan(request, labels);
    assert.deepEqual(agents.map(a => [a.work, a.needs]), [['write', 'request']]);
    const { plan: result } = eveBrowserDesign(request, JSON.stringify(labels));
    assert.equal(result.steps.length, 1);
    assert.equal(result.acceptance, agents[0].expect);
  }
  assert.equal(eveBrowserDesign('料金を調べて。絵を描いて。やっぱり全部キャンセル。', '[["search"],["image"],"no"]').plan, null);
  assert.deepEqual(plan('調べて。イラストも描いて。最後の作業はやめて。', [['search'], ['image'], 'no']).map(a => a.work), ['search']);
  assert.deepEqual(plan('検索して。短く。検索は中止。', [['search'], 'rule', 'no']), []);
  assert.deepEqual(plan('検索して、やっぱり検索しないで。', [['search']]), []);
});

void test('部分的な禁止と引用を仕事全体の取消と誤認しない。矛盾する再指示は保留', () => {
  assert.deepEqual(plan('紹介文を書いて。住所は書かないで。', [['write'], 'no']).map(a => a.work), ['write']);
  assert.deepEqual(plan('「検索しないで」を検索して。', [['search']]).map(a => a.work), ['search']);
  assert.deepEqual(plan('調べて。個人名では検索しないで。', [['search'], 'no']).map(a => a.work), ['search']);
  const rounds = plan('表を整理して。絵も描いて。日付も抽出して。画像作成だけ取り消して。', [['chores'], ['image'], ['chores'], 'no']);
  assert.deepEqual(rounds.map(a => a.role), ['整理の担当', '整理の担当（2回目）']);
  assert.equal(eveBrowserDesign('検索しないで。検索して。', '["no",["search"]]').plan, null);
});

void test('取り消しは各文の言語で判定し、別の仕事を消さない', () => {
  for (const [work, text] of [['search', 'Cancel looking it up.'], ['image', 'Cancel drawing.'],
    ['image', 'Stop illustrating.'], ['chores', 'Cancel organizing.'], ['search', '不要查找。']]) {
    assert.deepEqual(plan('元の仕事。文章を書いて。' + text, [[work], ['write'], 'no']).map(a => a.work), ['write']);
  }
});
