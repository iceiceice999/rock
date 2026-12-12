import assert from 'node:assert/strict';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { evaluateMarketLens, marketLensPresets, readMarketLensRules } from '../lib/noah-market-lens.ts';

const months = [20, 20, 20, 30, 60, 90].map((amount, i) => ({ month: `2026-0${i+1}`, amount: amount * 1000 }));
const growth = marketLensPresets.find(({ key }) => key === 'growth').rules;
const downside = marketLensPresets.find(({ key }) => key === 'downside').rules;

void test('different views apply their own conditions to the same records', () => {
  const gained = evaluateMarketLens(months, '2026-06', growth);
  const fell = evaluateMarketLens(months, '2026-06', downside);
  assert.deepEqual(gained.rows.map(({ value }) => value), [60000, 200, 6, 0]);
  assert.deepEqual(fell.rows.map(({ value }) => value), [60000, 200, 6, 0]);
  assert.deepEqual([gained.met, gained.total], [3, 3]);
  assert.deepEqual([fell.met, fell.total], [0, 4]);
  const custom = { ...growth, growth: { target: 300, direction: 'min', weight: 2 } };
  assert.deepEqual(readMarketLensRules(JSON.stringify(custom)), custom);
  assert.equal(evaluateMarketLens(months, '2026-06', custom).met, 1);
});

void test('missing months stay unknown and zero is a measured result', () => {
  assert.deepEqual(evaluateMarketLens(months, '2026-07', growth).rows.map(({ value }) => value), [null, null, null, null]);
  assert.deepEqual(evaluateMarketLens(months.filter(({ month }) => month !== '2026-02'), '2026-06', growth).rows.map(({ value }) => value), [60000, null, null, null]);
  const zeros = months.map((row) => ({ ...row, amount: 0 }));
  assert.deepEqual(evaluateMarketLens(zeros, '2026-06', growth).rows.map(({ value }) => value), [0, null, 0, null]);
  assert.equal(readMarketLensRules('{"income":{}}'), null);
});

void test('changing views applies locally and the browser restores the selected view', async () => {
  const stored = new Map();
  const localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const open = async (ui) => {
    const page = ui.mount('components/noah-market-lens.tsx', { months, lastClosedMonth: '2026-06' });
    await page.flush();
    page.find('details')[0].props.onToggle({ currentTarget: { open: true } });
    page.render();
    await page.flush();
    return page;
  };
  const ui = screen({ localStorage });
  const page = await open(ui);
  await page.change(page.find('select')[0], 'downside');
  assert.match(page.text(), /条件との一致 0 \/ 4/u);
  await page.change(page.find('select').find((node) => node.props['aria-label'] === '確定入金の伸びの条件方向'), 'min');
  assert.match(page.text(), /条件との一致 2 \/ 4/u);
  assert.deepEqual(ui.calls, []);
  const restored = await open(screen({ localStorage }));
  assert.equal(restored.find('select')[0].props.value, 'custom');
  assert.match(restored.text(), /条件との一致 2 \/ 4/u);
});
