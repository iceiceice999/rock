// 会社の説明の文は 1 か所の定数から出る（docs/precedents/rulings/company-role.md の W-company-role-1、R-01）。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_COMPANY_ROLE } from '../lib/noah-storefront.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const LINE = 'Eve は Agent をビルドする道具。Noah は Agent の名義と取引を記録する場';
const count = (text, part) => text.split(part).length - 1;

void test('the constant is the decided sentence, and every language has it', () => {
  assert.equal(NOAH_COMPANY_ROLE, LINE);
  assert.equal(noahTranslate('ja', NOAH_COMPANY_ROLE), LINE);
  for (const [index, locale] of NOAH_LOCALES.slice(1).entries()) {
    assert.ok(NOAH_MESSAGES[LINE]?.[index], locale);
    assert.match(noahTranslate(locale, LINE), /Eve.+Noah/u, locale);
  }
});

void test('the storefront reads the constant once, as its very last line', () => {
  const source = read('components/noah-storefront.tsx');
  assert.equal(count(source, '{t(NOAH_COMPANY_ROLE)}'), 1);
  assert.equal(count(source, '<CompanyRole/>'), 1);
  assert.match(source, /<CompanyRole\/>\s*<\/div>;\s*\}\s*$/u);
  for (const file of ['components/noah-storefront.tsx', 'lib/noah-i18n-storefront.ts']) {
    assert.doesNotMatch(read(file), /をビルドする道具|名義と取引を記録する場/u, file);
  }
});

void test('the business document has the same sentence once, and README has no other version of it', () => {
  assert.equal(count(read('docs/structure/05-business.md'), LINE), 1);
  // README には、まとめ役が後から足す。まだ無い時は落とさない。
  const readme = read('README.md').split('\n').filter((line) => /ビルドする道具|名義と取引を記録する場/u.test(line));
  for (const line of readme) assert.ok(line.includes(LINE), line);
});

/** 会社の立場を、決まった文とは別の言葉で説明する文。 */
const OTHER_ROLE = /ビルドするだけの?会社|(?:avokado|当社|弊社|私たち|わたしたち|この会社|会社の(?:立場|役割))(?:は|とは)、?[^。\n]{0,60}(?:会社(?:です|だ|。|$)|(?:道具|場|仲介|代理店|代理人|プラットフォーム)(?:です|だ|。|$))/mu;

void test('the screens and README have no other explanation of what the company is', () => {
  assert.match('avokado は、Agent をビルドするだけの会社です。', OTHER_ROLE);
  assert.match('私たちは、仕事を仲介する会社です。', OTHER_ROLE);
  assert.doesNotMatch(LINE, OTHER_ROLE);
  const tree = (dir, wanted) => readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })
    .map((name) => `${dir}/${String(name)}`).filter((name) => wanted.test(name));
  const screens = [...tree('components', /\.tsx?$/u), ...tree('app', /\.tsx?$/u), ...tree('lib', /\/noah-(?:i18n|storefront)[^/]*\.ts$/u)];
  assert.ok(screens.length > 100);
  for (const file of ['README.md', ...screens]) {
    const text = read(file);
    assert.doesNotMatch(text, OTHER_ROLE, file);
    // 文の一部だけを変えた写しも、画面には置かない。
    if (file === 'lib/noah-storefront.ts') continue;
    assert.doesNotMatch(text.split(LINE).join(''), /をビルドする道具|名義と取引を記録する場/u, file);
  }
});
