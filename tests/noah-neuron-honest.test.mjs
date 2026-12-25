// ニューロンの呼び名と、うその無いメニュー（docs/precedents/rulings/noah-neuron.md の W-noah-neuron-2・3。R-noah-neuron-01）。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { copyFromSource } from '../scripts/check-noah-wording.mjs';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';

// {neurons} のような差し込みの名前は、画面に出ない。
const word = (text) => /neuron/iu.test(text.replace(/\{[^}]*\}/gu, ''));
const now = Date.UTC(2026, 11, 25, 3);
const cloud = (used) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt: Date.UTC(2026, 11, 26), reserve: 1200 });
const menu = (surface, locale) => screen({ locale, modules: { '@/components/noah-surface-context': { useNoahSurface: () => surface } }, fetch: async () => ({ body: {} }) })
  .mount('components/noah-account-menu.tsx#NoahAccountMenu', { profileHref: '/aries', pathname: '/noah', children: null });
const ready = { allowances: { status: 'ready', allowances: [cloud(600)], checkedAt: now, partial: false } };

void test('Japanese copy says ニューロン everywhere; the English screen keeps "neuron"', () => {
  const root = new URL('..', import.meta.url);
  // 辞書の日本語の元の文（鍵）。
  assert.deepEqual(Object.keys(NOAH_MESSAGES).filter((key) => word(key)), []);
  // 部品と頁に直に書いた日本語の文。
  const files = execFileSync('git', ['ls-files', '-z', '--', 'app/**/*.tsx', 'components/*.tsx', 'components/*.ts'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  assert.ok(files.length > 200);
  const mixed = files.flatMap((file) => copyFromSource(file, readFileSync(new URL(file, root), 'utf8'))
    .filter(({ text }) => word(text)).map(({ text, line }) => `${file}:${line}: ${text.slice(0, 80)}`));
  assert.deepEqual(mixed, []);
  assert.equal(noahTranslate('en', '{remaining} / {limit} ニューロン', { remaining: 1, limit: 2 }), '1 / 2 neurons');
  assert.match(menu(ready).text(), /1,800 \/ 2,400 ニューロン/u);
  const english = menu(ready, 'en').text();
  assert.match(english, /1,800 \/ 2,400 neurons/u);
  assert.doesNotMatch(english, /ニューロン/u);
});

void test('the menu does not offer an increase that does not exist yet, and the legend lists only colors that are computed', () => {
  for (const surface of [ready, { allowances: { status: 'error' } }, null]) {
    const page = menu(surface);
    const [esim] = page.find('a').filter((link) => link.props['data-action'] === 'esim');
    assert.equal(esim.props.href, '/noah/esim', '入口は消さない');
    assert.match(page.text(esim), /eSIM で月の枠が付きます（準備中）/u);
    assert.doesNotMatch(page.text(), /増やす|永久|緑/u);
    const legend = page.find('li').filter((item) => item.props['data-neuron-dot'] === undefined);
    assert.deepEqual(legend.map((item) => page.text(item)), ['期限付きニューロン = オレンジ']);
    // 凡例にある色だけが、丸に出る。
    const states = new Set(page.find('li').filter((item) => item.props['data-neuron-dot'] === true).map((item) => item.props['data-state']));
    for (const state of states) assert.ok(['expiring', 'neutral'].includes(state), state);
  }
  assert.match(menu(ready, 'en').text(), /in preparation/u);
});
