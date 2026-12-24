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
