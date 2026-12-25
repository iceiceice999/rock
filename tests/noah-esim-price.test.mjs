// eSIM の月額（候補）は 1 か所の定数から出る（docs/precedents/rulings/noah-free-paid.md の W-noah-free-paid-5、R-04）。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_ESIM_MONTHLY_YEN_CANDIDATE, noahEsimMonthlyYenText } from '../lib/noah-esim-price.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';

const root = new URL('..', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

void test('every screen that shows the price reads the one candidate constant', () => {
  assert.equal(NOAH_ESIM_MONTHLY_YEN_CANDIDATE, 800);
  assert.match(read('lib/noah-esim-price.ts'), /候補/u);
  for (const file of ['components/noah-storefront.tsx', 'components/esim-catalog.tsx', 'components/noah-reward-preview.tsx']) {
    assert.match(read(file), /noahEsimMonthlyYenText\(locale\)/u, file);
  }
  const files = execFileSync('git', ['ls-files', '-z', '--', 'app/**/*.tsx', 'components/*.tsx', 'lib/*i18n*.ts'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const file of files) assert.doesNotMatch(read(file), /月\s?[¥￥]?800\s?円|¥800/u, file);
});

void test('the shown sentence is unchanged and complete in every language', () => {
  assert.equal(noahTranslate('ja', '継続利用のeSIM　月{yen}円（予定）', { yen: noahEsimMonthlyYenText('ja') }), '継続利用のeSIM　月800円（予定）');
  for (const key of ['月{yen}円', '継続利用のeSIM　月{yen}円（予定）', 'eSIM月{yen}円と定期便の試算']) {
    assert.ok(Object.hasOwn(NOAH_MESSAGES, key), key);
    for (const locale of NOAH_LOCALES) {
      const text = noahTranslate(locale, key, { yen: noahEsimMonthlyYenText(locale) });
      assert.doesNotMatch(text, /[{}]/u, `${locale}: ${text}`);
      assert.ok(text.includes(noahEsimMonthlyYenText(locale)), `${locale}: ${text}`);
    }
  }
});
