import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as benefit from '../lib/noah-benefit-finder.ts';
import { screen } from './fixtures/noah/screen.mjs';

const catalogData = JSON.parse(readFileSync(new URL('../data/noah-benefits/jp-national.json', import.meta.url), 'utf8'));
const catalog = benefit.parseBenefitCatalog(catalogData);
const pageFile = 'app/noah/benefits/page.tsx';
const componentFile = 'components/noah-benefit-finder.tsx';
const forbidden = /もらえます|受け取れます|必ず|確実/u;

function browser(flag) {
  const stored = new Map();
  const ui = screen({
    now: Date.UTC(2026, 11, 24),
    modules: {
      '@/lib/noah-benefit-finder': benefit,
      '@/components/noah-benefit-finder': { default: () => 'benefits open' },
      'cloudflare:workers': { env: { NOAH_BENEFIT_FINDER: flag } },
      'next/navigation': { notFound() { throw Error('404'); } },
      '@/data/noah-benefits/jp-national.json': { default: catalogData },
      '@/data/noah-benefits/jp-local-pilot.json': { default: { ...catalogData, items: [] } },
    },
    localStorage: {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: key => stored.delete(key),
    },
  });
  return { ui, stored };
}

void test('325: closed route returns notFound and only the exact on flag opens it', () => {
  for (const flag of [undefined, '', 'off', 'ON', 'true']) {
    assert.throws(() => browser(flag).ui.mount(pageFile), /404/u);
  }
  assert.match(browser('on').ui.mount(pageFile).text(), /benefits open/u);
});

void test('325: unknown for all nine, browser-only matches, receipt/memo and complete deletion', async () => {
  const { ui, stored } = browser('on');
  const page = ui.mount(componentFile, { catalog });
  assert.doesNotMatch(page.text(), forbidden);
  const click = label => page.press(page.find('button', label).find(node => page.text(node) === label));
  await click('はじめる');
  for (const question of benefit.BENEFIT_QUESTIONS) {
    assert.equal(page.nodes().find(node => node.props['data-benefit-question'])?.props['data-benefit-question'], question.key);
    assert.doesNotMatch(page.text(), forbidden);
    await click('わからない');
    await click('つぎへ');
  }
  assert.match(page.text(), /相談の候補/u);
  assert.doesNotMatch(page.text(), forbidden);
  assert.equal(page.nodes().filter(node => node.props['data-benefit-match'] === 'likely').length, 0);
  await click('受け取った');
  await click('本人の記録に入れる');
  assert.equal(JSON.parse(stored.get('noah.benefit.received.v1')).length, 1);
  await click('窓口に持って行くメモ');
  assert.match(page.text(), /窓口に持って行くメモ/u);
  assert.doesNotMatch(page.text(), forbidden);
  assert.equal(ui.calls.length, 0);
  assert.ok(stored.has('noah.benefit.answers.v1'));
  await click('答えを消す');
  assert.equal(stored.size, 0);
  assert.match(page.text(), /はじめる/u);
  const code = readFileSync(new URL('../' + componentFile, import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|<form\b/u);
});
