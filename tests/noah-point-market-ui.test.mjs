import assert from 'node:assert/strict';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';

const base = {
  closesAt: Date.UTC(2027, 0, 1), resolvesAt: Date.UTC(2027, 1, 1),
  outcome: null, pausedUntil: null, open: true, yes: 50, no: 0, revision: 2, heldYes: 3, heldNo: 0, threshold: 20,
  history: [{ day: '2026-12-01', probability: 0.52 }, { day: '2026-12-10', probability: 0.62 }],
};

void test('the selected month drives both the chart and order panel, and a paused market has no new order controls', async () => {
  const ui = screen({ fetch: async () => ({ body: { ownerScope: 'verified', canTrade: true, availableMilli: 1000000,
    markets: [{ ...base, month: '2027-01' }, { ...base, month: '2026-12', open: false, pausedUntil: Date.UTC(2026, 11, 12), history: [] }],
  } }) });
  const page = ui.mount('components/noah-point-market.tsx', { agentRef: 'market-first' });
  page.find('details')[0].props.onToggle({ currentTarget: { open: true } });
  page.render();
  await page.flush();
  assert.match(page.text(), /2027-01にこのAgent/);
  assert.equal(page.find('polyline').length, 2);
  await page.click('1週間');
  assert.equal(page.find('polyline')[0].props.points.split(' ').length, 1);
  await page.click('全期間');
  assert.equal(page.find('polyline')[0].props.points.split(' ').length, 2);
  await page.click('いいえ');
  assert.equal(page.find('button', 'いいえ')[0].props['aria-pressed'], true);
  assert.equal(page.find('button', '購入を確定')[0].props.disabled, false);
  await page.change(page.find('select')[0], '2026-12');
  assert.match(page.text(), /2026-12にこのAgent/);
  assert.match(page.text(), /注文受付を一時停止中/);
  assert.equal(page.find('button', '購入を確定').length, 0);
  assert.equal(ui.calls.filter(({ method }) => method === 'POST').length, 0);
});
