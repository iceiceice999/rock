// 予測リーグの画面（codex/tasks/224 の 4.2 と 5 章の段 2）。390 px・1280 px で開く確かめは、ブラウザのある所で行う（この台は CSS を見ない）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const league = read('components/noah-forecast-league.tsx');
const review = read('components/noah-league-review.tsx');
const modules = { '@/lib/owner-intent': ownerIntent };
const Q = (p50) => ({ p10Yen: p50 - 10_000, p50Yen: p50, p90Yen: p50 + 10_000 });
const VIEW = {
  notice: 'これは、お金を賭けない予測です。当たっても、お金や物は、もらえません。', ownerScope: 'scope-a', rank: { score: 0, count: 0, tier: 0 }, forecasts: [],
  agents: [{ agentRef: 'noah.a', name: '見本', months: [{ month: '2026-11', titleMinor: 110_000 }], month: '2027-01', deadline: Date.UTC(2026, 11, 31, 14, 59, 59), picks: { up: Q(115_000), flat: Q(100_000), down: Q(85_000) } }],
};

void test('the league screen says no money is at stake, shows no crowd or head counts, and every text is translated', () => {
  assert.match(league, /これは、お金を賭けない予測です。当たっても、お金や物は、もらえません。/u);
  for (const word of ['みんな', '人数', '割合', '賭け金', '景品', '換金', '評価額']) assert.equal(league.includes(word), false, word);
  const texts = [...league.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)].map((m) => m[1]);
  for (const text of texts) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  assert.match(read('app/noah/league/page.tsx'), /robots: \{ index: false, follow: false \}/u);
  // 審査者の箱は、開いた時には読まない（押した時だけ）。
  assert.equal(review.includes('useEffect'), false);
});

void test('closed: only says the league is not open', async () => {
  const ui = screen({ modules, fetch: async () => ({ status: 404, body: { error: '見つかりません。' } }) });
  const page = ui.mount('components/noah-forecast-league.tsx', {});
  await page.flush();
  assert.match(page.text(), /予測リーグは、まだ開いていません。/u);
  assert.equal(page.find('button').length, 0);
});

void test('open: three choices with their middle numbers, the deadline, and pressing one records it', async () => {
  const ui = screen({ modules, fetch: async (request) => (request.method === 'POST'
    ? { body: { forecasts: [{ id: 'f1', agentRef: 'noah.a', month: '2027-01', choice: 'up', ...Q(115_000), counted: true, state: 'open', actualYen: null, hit: null, skill: null }], rank: { score: 0, count: 0, tier: 0 } } }
    : { body: VIEW }) });
  const page = ui.mount('components/noah-forecast-league.tsx', {});
  await page.flush();
  const text = page.text();
  assert.match(text, /当てる月: 2027-01/u);
  assert.match(text, /締め切り:/u);
  for (const label of ['上がる', '同じくらい', '下がる']) assert.equal(page.find('button', label).length, 1, label);
  await page.click('上がる');
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'forecast', agentRef: 'noah.a', choice: 'up' });
  assert.match(page.text(), /この月の予測は、もう出しました。/u);
  assert.match(page.text(), /答え合わせを待っています/u);
});
