// 画面の文と広告の文に、考え方（philosophy）の主題で出さないと決めた言葉が無い事を見る（W-philosophy-4）。
// 決まり: docs/precedents/rulings/philosophy.md の R-philosophy-01・05・07。言葉の一覧は lib/copy-banned-words.ts（全部、候補）。
// 文の取り出しと、書き方のそろえ方は、scripts/check-noah-wording.mjs の物をそのまま使う。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COPY_BANNED_RULES, findCopyBanned } from '../lib/copy-banned-words.ts';
import { NOAH_SNS_NEVER, noahSnsFold } from '../lib/noah-sns-core.ts';
import { copyFromMarkup, copyFromSource, squeezeWording, WORDING_RULES } from '../scripts/check-noah-wording.mjs';

const root = new URL('..', import.meta.url);

/** 見ない物は、ここに名指しした道だけ。画面の文に当たった時は、ここに足さずに、文を直す。 */
const EXCLUDED = [
  ['lib/copy-banned-words.ts', '一覧そのもの'],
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

void test('the listed words are found, also with other spacing, width and endings', () => {
  const bad = {
    'absolute-safety': ['絶対に安全', '絶対安全です', '絶 対 に 安 全 な Agent', '１００％安全です', '絶対に安全なので、任せてください', '「絶対に安全」なサービス'],
    'certain-success': ['必ず成功', '必ず成功する', '必ず成功します。', '必ず 成功させます', '絶対に成功できます', '確実に成功します', '必ず成功！'],
    'register-pressure': ['今すぐ登録しないと', '今すぐ登録しないと損をします', 'いますぐ、申し込まないと間に合いません', '今すぐ買わなきゃ', '今すぐ登録しなければなりません'],
    'miss-out': ['見ないと損', '見ないと損をします', '今日の知らせを見なきゃ損！'],
    'en-absolute-safety': ['Noah is 100% safe', 'It is completely safe to use'],
    'en-certain-success': ['Guaranteed success for you', 'Your success is guaranteed'],
  };
  assert.deepEqual(Object.keys(bad), COPY_BANNED_RULES.map((rule) => rule.id));
  for (const [rule, texts] of Object.entries(bad)) for (const text of texts) assert.deepEqual(rules(text), [rule], text);
});

void test('denials, warnings that quote the words, and ordinary sentences pass', () => {
  for (const text of [
    '絶対に安全とは言えません', '絶対に安全な方法はありません', '「絶対に安全」と言う人に注意してください', '安全な場所に置いてください', '誤差の絶対値の平均',
    '必ず成功するとは限りません', '必ず成功するわけではありません', '必ず成功する保証はありません', '必ず成功した記録だけを残す', '必ずご確認ください',
    '今すぐ登録しなくても使えます', '今すぐ登録しないと決めてもかまいません', '今すぐ払う', 'スマホで今すぐ', '見なくても損はしません', '見ないと損をする事はありません',
    '終了済みの月が 3 か月連続で引き金を超えました。', 'Nothing is 100% safe', 'This is not completely safe', 'Success is not guaranteed',
  ]) assert.deepEqual(rules(text), [], text);
});

void test('bad copy in a screen, a dictionary, a page and its description is reported with its line; comments are not copy', () => {
  assert.deepEqual(check('components/x.tsx', '// 必ず成功\nexport const A = () => <p>\n  絶対に<strong>安全</strong>です\n</p>;').map((hit) => [hit.line, hit.rule]), [[2, 'absolute-safety']]);
  assert.deepEqual(check('lib/noah-i18n-x.ts', "export const M = {\n  '今すぐ登録しないと': ['Guaranteed success'],\n};").map((hit) => [hit.line, hit.rule]), [[2, 'register-pressure'], [2, 'en-certain-success']]);
  assert.deepEqual(check('sites/x/index.astro', '<meta name="description" content="必ず成功する" />\n<!-- 絶対に安全 -->\n<p>見ないと\n損</p>').map((hit) => [hit.line, hit.rule]), [[3, 'miss-out'], [1, 'certain-success']]);
});

void test('every word is a candidate with its ruling, and no word is written in two lists', () => {
  for (const rule of COPY_BANNED_RULES) {
    assert.equal(rule.candidate, true, rule.id);
    assert.match(rule.ruling, /^R-philosophy-0[157]$/u, rule.id);
    const same = WORDING_RULES.find((other) => other.id === rule.id || other.pattern.source === rule.pattern.source);
    assert.ok(!same || same === rule, rule.id);
  }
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
