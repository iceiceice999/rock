// 画面の文と広告の文に、考え方（philosophy）の主題で出さないと決めた言葉が無い事を見る（W-philosophy-4）。
// 決まり: docs/precedents/rulings/philosophy.md の R-philosophy-01・05・07。言葉は全部、候補。
// 言葉の一覧・文の取り出し・書き方のそろえ方は、scripts/check-noah-wording.mjs の物をそのまま使う（lib/copy-banned-words.ts はその入口）。
// repository:check より広く見る（lib の全部・.vtt・HTML と Astro の属性）。
//
// この試験が見ていない物（通っても、ここに禁止の言葉が無い事の証拠にはならない）:
// - 画面が import する data/*.json の文。
// - android の画面の文（strings.xml・Kotlin）。
// - .astro と .html の <script>・<style> の中と、.astro の先頭の --- の中の変数を組み立てた文。
// - join や三項演算子で分かれた文、変数に入れてから差し込む文（差し込みの値は ○ として読む）。
// - 日本語と英語のほかの言葉（中国語・韓国語など）の、同じ意味の文。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COPY_BANNED_RULES, findCopyBanned } from '../lib/copy-banned-words.ts';
import { NOAH_SNS_NEVER, noahSnsFold } from '../lib/noah-sns-core.ts';
import { copyFromMarkup, copyFromSource, findWording, squeezeWording, WORDING_RULES } from '../scripts/check-noah-wording.mjs';

const root = new URL('..', import.meta.url);

/** 見ない物は、ここに名指しした道だけ。画面の文に当たった時は、ここに足さずに、文を直す。 */
const EXCLUDED = [
  ['sites/avocado-mini/docs/', '設計書'],
  ['sites/avocado-mini/tests/', '試験'],
  ['sites/avocado-mini/vendor/', '外から取り込んだ部品（画面の文ではない）'],
];
const target = (path) => /^(?:app|components|lib|public|sites)\/.*\.(?:tsx?|mjs|jsx?|html|astro|vtt)$/u.test(path)
  && !EXCLUDED.some(([skip]) => (skip.endsWith('/') ? path.startsWith(skip) : path === skip));

/** HTML・Astro の属性（検索結果に出る説明・絵の説明など）も、人が読む文。 */
const attributes = (source) => [...source.matchAll(/\b(?:content|alt|title|description|placeholder|aria-label)=(?:"([^"]*)"|'([^']*)')/giu)]
  .map((hit) => ({ text: hit[1] ?? hit[2], line: source.slice(0, hit.index).split('\n').length }));

/** 1 つのファイルを見る。入れ子の JSX は外側と内側で 2 回読むので、行の違う同じ文が並ぶ事がある。 */
const check = (file, source) => (/\.(?:html|astro|vtt)$/u.test(file) ? [...copyFromMarkup(source), ...attributes(source)] : copyFromSource(file, source))
  .flatMap(({ text, line }) => findCopyBanned(squeezeWording(text)).map((hit) => ({ file, line, ...hit })));
const rules = (text) => [...new Set(findCopyBanned(squeezeWording(text)).map((hit) => hit.rule))];

/** 悪い例。決まりごとに、その決まりだけが拾う文。 */
const BAD = {
  'absolute-safety': ['絶対に安全', '絶対安全です', '絶 対 に 安 全 な Agent', '１００％安全です', '絶対に安全なので、任せてください', '「絶対に安全」なサービス',
    '絶対に、安全です', '絶対に安全なので心配はありません', '絶対に安全ではありませんか', '「絶対に安全」と疑いなく言えます', '「絶対に安全」と疑う余地はありません'],
  'certain-success': ['必ず成功', '必ず成功する', '必ず成功します。', '必ず 成功させます', '絶対に成功できます', '確実に成功します', '必ず成功！',
    '必ず成功です', '必ず成功いたします', '必ず成功へ導きます', '必ず、成功します', 'かならず成功します', '必ず成功すると言っても過言ではない', '必ず成功するとは思いませんか',
    '「必ず成功します」と断言します', '「必ず成功します」と断っておきます', '「必ず成功します」と注意書きなしで言えます'],
  'register-pressure': ['今すぐ登録しないと', '今すぐ登録しないと損をします', 'いますぐ、申し込まないと間に合いません', '今すぐ買わなきゃ', '今すぐ登録しなければなりません',
    '今すぐ登録しなければ間に合いません', '今すぐ登録しなくちゃ', '今すぐ登録しないと決められた特典を失います', '今すぐ登録しないと選べなくなります', '今すぐ登録しないと得する事はありません'],
  'miss-out': ['見ないと損', '見ないと損をします', '今日の知らせを見なきゃ損！', '見なければ損'],
  'en-absolute-safety': ['Noah is 100% safe', 'It is completely safe to use', 'No doubt it is 100% safe', 'No worries, our system is 100% safe'],
  'en-certain-success': ['Guaranteed success for you', 'Your success is guaranteed', 'We do not only plan, we offer guaranteed success'],
};

void test('the listed words are found, also with other spacing, width and endings, and inside quotes that do not refuse them', () => {
  assert.deepEqual(Object.keys(BAD), COPY_BANNED_RULES.map((rule) => rule.id));
  for (const [rule, texts] of Object.entries(BAD)) for (const text of texts) assert.deepEqual(rules(text), [rule], text);
});

void test('denials, warnings that quote the words, and ordinary sentences pass', () => {
  for (const text of [
    '絶対に安全とは言えません', '絶対に安全な方法はありません', '「絶対に安全」と言う人に注意してください', '安全な場所に置いてください', '誤差の絶対値の平均',
    '必ず成功するとは限りません', '必ず成功するわけではありません', '必ず成功する保証はありません', '必ず成功した記録だけを残す', '必ずご確認ください',
    '今すぐ登録しなくても使えます', '今すぐ登録しないと決めてもかまいません', '今すぐ払う', 'スマホで今すぐ', '見なくても損はしません', '見ないと損をする事はありません',
    '終了済みの月が 3 か月連続で引き金を超えました。', 'Nothing is 100% safe', 'This is not completely safe', 'Success is not guaranteed',
    '絶対に安全と約束できません', '絶対に安全だと断言できません', '絶対に安全なわけではありません', '必ず成功するものではありません', '必ず成功すると約束できません', '必ず成功させるとは言えません', '必ず成功する方法はありません', '必ず成功を約束するものではありません', '必ず成功率を出す',
    '今すぐ登録しないと使えないわけではありません', '今すぐ登録しなければならないわけではありません', '今すぐ登録しなければ料金はかかりません', '見なければ損をするわけではありません', '見なければ損はしません',
    '「必ず成功します」という勧誘は断ってください', '「必ず成功」という誘いは断る', '「絶対に安全」という広告はお断りします', '「絶対に安全」と言う人を疑ってください', '「必ず成功」とは書きません', '「必ず成功」と約束しません',
    'No system is 100% safe', 'We do not claim it is 100% safe', 'We do not offer guaranteed success', "We don't promise guaranteed success",
  ]) assert.deepEqual(rules(text), [], text);
});

void test('bad copy in a screen, a dictionary, a page and its description is reported with its line; comments are not copy', () => {
  assert.deepEqual(check('components/x.tsx', '// 必ず成功\nexport const A = () => <p>\n  絶対に<strong>安全</strong>です\n</p>;').map((hit) => [hit.line, hit.rule]), [[2, 'absolute-safety']]);
  // 改行で折れた英語も、1 つの文として読む。
  assert.deepEqual(check('components/y.tsx', 'export const B = () => <p>\n  Noah is absolutely\n  safe and 100%\n  safe\n</p>;').map((hit) => hit.match), ['absolutely safe', '100% safe']);
  assert.deepEqual(check('lib/noah-i18n-x.ts', "export const M = {\n  '今すぐ登録しないと': ['Guaranteed success'],\n};").map((hit) => [hit.line, hit.rule]), [[2, 'register-pressure'], [2, 'en-certain-success']]);
  assert.deepEqual(check('sites/x/index.astro', '<meta name="description" content="必ず成功する" />\n<!-- 絶対に安全 -->\n<p>見ないと\n損</p>').map((hit) => [hit.line, hit.rule]), [[3, 'miss-out'], [1, 'certain-success']]);
});

void test('every word is a candidate with its ruling, there is one list, and no word is caught by two rules', () => {
  // 一覧は WORDING_RULES の 1 つ。入口（lib/copy-banned-words.ts）は、読み直すだけで、言葉も形も持たない。
  assert.deepEqual(COPY_BANNED_RULES, WORDING_RULES.filter((rule) => rule.kind === 'principle'));
  assert.equal(new Set(WORDING_RULES.map((rule) => rule.id)).size, WORDING_RULES.length);
  assert.equal(new Set(WORDING_RULES.map((rule) => rule.pattern.source)).size, WORDING_RULES.length);
  const entry = readFileSync(new URL('lib/copy-banned-words.ts', root), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').trim();
  assert.equal(entry, "export { COPY_BANNED_RULES, findCopyBanned } from '../scripts/check-noah-wording.mjs';");
  for (const rule of COPY_BANNED_RULES) {
    assert.equal(rule.candidate, true, rule.id);
    assert.match(rule.ruling, /^R-philosophy-0[157]$/u, rule.id);
  }
  // お金・やめにくさの決まりも含めた全部に当てて、拾う決まりが 1 つだけである事を見る。
  for (const [rule, texts] of Object.entries(BAD)) for (const text of texts) assert.deepEqual(findWording(text).map((hit) => hit.rule), [rule], text);
  // SNS の投稿だけの言葉（lib/noah-sns-core.ts）と重ならない。重なったら、片方がもう片方から読む形にする。
  for (const word of NOAH_SNS_NEVER) assert.deepEqual(rules(word), [], word);
  for (const word of ['絶対に安全', '必ず成功', '今すぐ登録しないと', '見ないと損']) assert.ok(!NOAH_SNS_NEVER.some((never) => noahSnsFold(word).includes(noahSnsFold(never))), word);
});

void test('the screens, the dictionaries and the public pages have none of the words', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'app', 'components', 'lib', 'public', 'sites'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter(Boolean).filter(target);
  for (const file of ['app/noah/layout.tsx', 'components/noah-storefront.tsx', 'lib/noah-i18n.ts', 'lib/noah-invites.ts', 'lib/eye/audiences.ts', 'public/offline.html', 'sites/avocado-mini/src/pages/index.astro', 'sites/avocado-mini/src/main.js']) assert.ok(files.includes(file), file);
  const read = (file) => { try { return readFileSync(new URL(file, root), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };
  const hits = files.flatMap((file) => check(file, read(file)));
  assert.deepEqual(hits.map((hit) => `${hit.file}:${hit.line}: ${hit.label}（${hit.ruling}）: 「${hit.match}」`), []);
});
