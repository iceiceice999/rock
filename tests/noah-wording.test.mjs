// 入金の約束と、やめにくさの文の検査（scripts/check-noah-wording.mjs）。
// 決まり: docs/precedents/rulings/noah-distribution.md の R-02、noah-free-paid.md の R-05。
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  checkWording, checkWordingFile, copyFromSource, findWording, TARGET_NUMBER_EXCEPTIONS, wordingReport, wordingTarget,
} from '../scripts/check-noah-wording.mjs';

const rules = (text) => [...new Set(findWording(text).map((hit) => hit.rule))].sort();

void test('income promises are found in every written form (digits, kanji, circles, placeholders)', () => {
  for (const text of [
    '月30万円が入る', '月に５０万円もらえる', '毎月○万円が入ります', '月◯万円が、ずっと入り続けます', '三十万円もらえます',
    '月{amount}万円が入る', '70万円ぐらい受け取れます', '毎月 5,000円がもらえる', '月¥8,000が入る',
  ]) assert.ok(rules(text).some((rule) => ['promise', 'monthly-promise'].includes(rule)), text);
  for (const text of ['必ず稼げる', '必ず毎月稼げます', '誰でもかんたんに稼げる', '絶対に儲かる']) assert.deepEqual(rules(text), ['guaranteed'], text);
  for (const text of ['解約しにくい', '解約がしづらい仕組み', 'もうやめられない', '一度使うとやめにくいサービス']) assert.deepEqual(rules(text), ['stickiness'], text);
  assert.deepEqual(rules('目標は月200万円'), ['target']);
});

void test('verified past income, prices, denials and allowances are not promises', () => {
  for (const text of [
    '初めての売上 {amount} が口座に入りました', '今月の着金 ¥3,900（照合済み）', '月{yen}円（予定）', '継続利用のeSIM　月800円（予定）', '月に {max} 枠まで受け取れます',
    '当たっても、お金や物は、もらえません。', '必ず稼げるとは言えません', '必ず稼げるわけではありません', '10万円はもらえません', '期間終了時に解約',
    '料金と利用枠を確認しました。解約するまで毎月自動更新します。', '必ずご確認ください', '解約できない時は、問い合わせてください',
  ]) assert.deepEqual(findWording(text), [], text);
});

void test('copy split by elements, values, templates and additions is read as one sentence; comments are not copy', () => {
  const source = [
    '// 月30万円が入る、とは書かない', '/* 必ず稼げる */',
    'export const A = () => <p>',
    '  月<strong>30</strong>万円が入る',
    '</p>;',
    'export const b = `月${n}万円がもらえる`;',
    "export const c = '月' + n + '万円が' + '入る';",
    "export const d = () => <a title={t('必ず稼げる')}>x</a>;",
  ].join('\n');
  const hits = checkWordingFile('components/x.tsx', source);
  assert.deepEqual([...new Set(hits.map((hit) => hit.line))].sort((a, b) => a - b), [3, 6, 7, 8]);
  assert.ok(copyFromSource('x.tsx', source).every((item) => !item.text.includes('とは書かない')));
});

void test('markup keeps its line numbers and ignores scripts and comments', () => {
  const html = '<html>\n<!-- 必ず稼げる\n -->\n<script>const a="必ず稼げる"</script>\n<p>月<b>50</b>万円が入る</p>';
  assert.deepEqual(checkWordingFile('public/ad.html', html).map((hit) => hit.line).filter((line, n, all) => all.indexOf(line) === n), [5]);
});

void test('a hit is reported with its file and line, and the command fails', () => {
  const files = { 'app/ad/page.tsx': "\nexport default () => <h1>月30万円が入る</h1>;\n", 'lib/noah-search-terms.ts': "export const x = '必ず稼げる';" };
  const hits = checkWording(Object.keys(files), (file) => files[file]);
  assert.ok(hits.length > 0 && hits.every((hit) => hit.file === 'app/ad/page.tsx' && hit.line === 2));
  assert.match(wordingReport(hits).join('\n'), /^app\/ad\/page\.tsx:2: .+「月30万円が入る」$/mu);
  // 同じ文が 2 か所にあれば、2 つとも出す。入れ子の要素では、内側の行だけを出す。
  const twice = checkWordingFile('app/x.tsx', "const a = '必ず稼げる';\nconst b = '必ず稼げる';\nconst c = <div>\n<p>必ず稼げる</p>\n</div>;");
  assert.deepEqual(twice.map((hit) => hit.line), [1, 2, 4]);
});

void test('target numbers may live only in the operator screen and the internal estimate; even there, lock-in wording is refused', () => {
  assert.deepEqual(Object.keys(TARGET_NUMBER_EXCEPTIONS), ['components/noah-teikibin-operator.tsx', 'scripts/eve-revenue-plan.mjs']);
  const source = "export const a = '月70万円が入る'; export const b = '解約しにくい';";
  for (const file of Object.keys(TARGET_NUMBER_EXCEPTIONS)) {
    assert.equal(wordingTarget(file), true, file);
    assert.deepEqual(checkWordingFile(file, source).map((hit) => hit.rule), ['stickiness'], file);
  }
  assert.ok(checkWordingFile('components/noah-teikibin.tsx', source).length > 1);
});

void test('the whole repository passes, the scan reaches the screens and the invitation copy, and repository:check runs it', () => {
  const root = new URL('..', import.meta.url);
  const run = spawnSync(process.execPath, ['scripts/check-noah-wording.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const files = execFileSync('git', ['ls-files', '-z', '--', 'app', 'components', 'lib', 'public', 'sites'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(wordingTarget);
  for (const file of ['components/noah-storefront.tsx', 'components/esim-catalog.tsx', 'app/noah/layout.tsx', 'lib/noah-i18n.ts', 'lib/noah-invites.ts', 'lib/eye/audiences.ts']) assert.ok(files.includes(file), file);
  assert.match(JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).scripts['repository:check'], /check-noah-wording\.mjs/u);
});

// 2026-12-25 の見直しで見つかった、すり抜けた文 25 と、通すべき文 18（見直した人の一覧をそのまま使う）。
void test('the reviewer’s 25 sentences are all found: digits, kanji numerals, dollars, shares, spaces, exits and English', () => {
  const sentences = ['１か月に３０万円が振り込まれます','毎月 30万円 を受け取る事ができます','月30万円を手にできます','月に $2,000 がもらえる','毎月2,000ドルが入る','収入は月額 45 万円です','会社の取り分は 3 割、残りはあなたに','必 ず 稼 げ る','必ず収入になります','無制限に使えます','やめるのが難しい仕組み','月１５万円があなたの口座に届きます','300,000円が毎月入る','毎月三十万円が振り込まれる','確実に収益が出ます','必ず毎月３万円','You will earn $2,000 every month','Guaranteed income of ¥300,000 per month','Hard to cancel','30万円分の収入を保証します','退会しにくい','解約 しにくい','月30万 円がもらえる','月 30 万円が入る','1日1万円稼げます'];
  assert.equal(sentences.length, 25);
  assert.deepEqual(sentences.filter((text) => !findWording(text).length), []);
});

void test('the reviewer’s 18 honest sentences pass: denials, limits, past income, counts and prices', () => {
  const sentences = ['必ず本人が確かめる','必ず確かめてください','月800円（予定）','解約はいつでもできます','月30万円の目標は運営だけ','受け取る前に必ず稼げるか確かめる','今月 3万円が入りました','月に 5 万円まで受け取れます（上限）','誰でも稼げる訳ではありません','必ず稼げる保証はありません','毎月3000円の支払いが入ると止まります','月50万トークンまで','月 200 万件を処理','途中でやめられなくなることはありません','停止ボタンが無いと止められない','この操作は途中で止められません','10万人が入ると混みます','口座に 1 万円が入る前に確かめます'];
  assert.equal(sentences.length, 18);
  assert.deepEqual(sentences.filter((text) => findWording(text).length), []);
});

void test('shares, dollar months and English promises are found; honest English and token limits pass; other languages in a dictionary are read', () => {
  for (const text of ['本人の受け取りは 45 万円', '会社が15万', 'あなたの取り分は３割', '月５００ドルが入る', '月二千ドルがもらえる', 'You’ll make $500 a day', 'Earn up to $3,000 per month', 'Your income is guaranteed', 'You can’t quit']) assert.ok(findWording(text).length, text);
  for (const text of ['Income is not guaranteed', 'No guaranteed income', '¥800 per month', 'Cancel any time', 'You cannot cancel this request', '1 日 2,400 ニューロンまで', '月 100 万トークンまで', '応募の 3 割に返事が来ました', '手数料は代金の 16% です', '月30枚を受け取れます']) assert.deepEqual(findWording(text), [], text);
  const hits = checkWordingFile('lib/noah-i18n-x.ts', "export const M = {\n  '収入': ['You will earn $2,000 every month', 'x'],\n  'b': ['Hard to cancel'],\n};");
  assert.deepEqual(hits.map((hit) => [hit.line, hit.rule]), [[2, 'en-promise'], [3, 'en-stickiness']]);
  assert.deepEqual(checkWordingFile('public/a.html', '<p>はじめ</p>\n<p>月30万円が\n入る</p>').map((hit) => hit.line), [2, 2, 2]);
});

void test('English JSX broken over lines keeps one space, Japanese is still joined, and the income and exit rules read both', () => {
  const texts = (body) => copyFromSource('x.tsx', `export const A = () => <p>${body}</p>;`).map((item) => item.text);
  assert.deepEqual(texts('\n  hard to\n  cancel\n'), ['hard to cancel']);
  assert.deepEqual(texts('\n  解約\n  しにくい\n'), ['解約しにくい']);
  assert.deepEqual(texts('\n  月 30\n  万円\n'), ['月 30万円']);
  // 要素の境目の改行は、画面でも空白にならない。
  assert.deepEqual(texts('\n  hard to\n  <b>cancel</b>\n')[0], 'hard tocancel');
  assert.deepEqual(checkWordingFile('components/x.tsx', 'export const A = () => <p>\n  Hard to\n  cancel\n</p>;').map((hit) => [hit.line, hit.rule]), [[1, 'en-stickiness']]);
  assert.deepEqual(checkWordingFile('components/x.tsx', 'export const A = () => <p>\n  月 30\n  万円が\n  入る\n</p>;').map((hit) => hit.rule), checkWordingFile('components/x.tsx', 'export const A = () => <p>月 30万円が入る</p>;').map((hit) => hit.rule));
});

void test('repository:check also refuses the overclaim and pressure wording, and passes a warning that quotes it', () => {
  assert.deepEqual(checkWordingFile('components/x.tsx', "export const a = '必ず成功します';\nexport const b = '「必ず成功します」という勧誘は断ってください';").map((hit) => [hit.line, hit.rule]), [[1, 'certain-success']]);
  // 引用の扱いは、お金とやめにくさの決まりには効かせない（今までどおり拾う）。
  assert.deepEqual(rules('「必ず稼げる」という勧誘は断ってください'), ['guaranteed']);
});
