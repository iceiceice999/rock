// eSIM の案内の「会社に残る物」（docs/precedents/rulings/esim-design.md の W-esim-design-8、R-06）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_LOCALES, NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const catalog = read('components/esim-catalog.tsx');
const section = catalog.match(/<section[^>]*aria-labelledby="esim-company-keeps-title">[\s\S]*?<\/section>/u)?.[0] ?? '';

void test('the eSIM guide, which the storefront links to, shows the three lines', () => {
  assert.match(read('components/noah-storefront.tsx'), /href="\/noah\/esim#conditions"/u);
  const lines = [...section.matchAll(/<dt>\{t\('([^']+)'\)\}<\/dt><dd>\{t\('([^']+)'\)\}<\/dd>/gu)].map(([, title, text]) => `${title} ${text}`);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^会社に残る物 .*注文・請求・利用権.*ほかに、保存した登録情報・Memory・成果も残ります。.*公開の鍵.*ハッシュ.*eSIMを追加するための情報/u);
  assert.match(lines[1], /^通信の会社に残る物 .*契約の情報/u);
  assert.match(lines[2], /^会社に置かない物 .*秘密の鍵/u);
  // 会社が置く物は、「会社に置かない物」の見出しの下に書かない。
  assert.doesNotMatch(lines[2], /公開の鍵|ハッシュ|預かり/u);
});

void test('every sentence of the section is translated in every language', () => {
  const keys = [...section.matchAll(/t\('([^']+)'\)/gu)].map(([, key]) => key);
  assert.equal(keys.length, 7);
  for (const key of keys) for (const [index, locale] of NOAH_LOCALES.slice(1).entries()) assert.ok(NOAH_MESSAGES[key]?.[index], `${locale}: ${key}`);
});

void test('no safety promise, lock-in or unlimited wording; unreadable is not claimed for the eSIM records', () => {
  for (const file of ['components/esim-catalog.tsx', 'components/noah-storefront.tsx', 'lib/noah-storefront.ts', 'lib/noah-i18n.ts', 'lib/noah-i18n-esim.ts', 'lib/noah-i18n-storefront.ts']) {
    assert.doesNotMatch(read(file), /抜かれない|漏れない|ハッキングされない|解約しにくい|データ無制限/u, file);
  }
  // Memory と成果を会社が読めない形にする仕組み（作業票 104）は、まだ動いていない。
  assert.doesNotMatch(section, /読めない|読めません/u);
});
