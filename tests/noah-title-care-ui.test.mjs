// 手入れの選び方の箱と、買った後のつなぎ先の知らせ（codex/tasks/223 の段 2）。390 px・1280 px で開く確かめは、ブラウザのある所で行う。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const care = read('components/noah-title-care.tsx');
const modules = { '@/lib/owner-intent': ownerIntent };
const VIEW = { agentRef: 'tool-a', mode: 'self', capMinor: 3000, capMaxMinor: 30000, usedMinor: 0, careOpen: true, reconnect: true, log: [
  { kind: 'charge', mode: null, capMinor: null, amountMinor: 2000, note: '答えの見本を直した', at: Date.UTC(2026, 11, 3), byEve: true },
] };

void test('the care box is shown only when careOpen comes back, every text is translated, and no share-of-income fee is written', () => {
  assert.match(read('components/noah-akira-money.tsx'), /view\.titleOpen && view\.careOpen && !tradeId && view\.ownerScope && <NoahTitleCare/u);
  const texts = [...care.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)].map((m) => m[1]);
  for (const text of texts) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  for (const word of ['%', '利回り', '評価額', '見込み', '3,000', '30,000']) assert.equal(texts.some((text) => text.includes(word)), false, word);
});

void test('the owner picks self or eve without a limit field while charging is closed, sees what Eve did, and the buyer sees the reconnect notice', async () => {
  const ui = screen({ modules, fetch: async (request) => (request.method === 'POST' ? { body: { care: { ...VIEW, mode: 'eve' } } } : { body: VIEW }) });
  const page = ui.mount('components/noah-title-care.tsx', { titles: ['tool-a'], ownerScope: 'scope-a' });
  await page.flush();
  const text = page.text();
  assert.match(text, /前の持ち主のつなぎ先（外の道具との接続）は、引き継いでいません。/u);
  assert.match(text, /Eve が手入れをしました/u);
  assert.match(text, /答えの見本を直した/u);
  const [, eve] = page.nodes().filter((node) => node.type === 'input' && node.props.type === 'radio');
  eve.props.onChange();
  page.render();
  // 請求の入口は閉じている（R-noah-fees-02）ので、上限の入力は出さず、保存してある上限をそのまま送る。
  assert.equal(page.nodes().some((node) => node.type === 'input' && node.props.inputMode === 'numeric'), false);
  assert.match(page.text(), /今は、お金はかかりません/u);
  await page.click('手入れの仕方を保存する');
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'title.care', agentRef: 'tool-a', mode: 'eve', capMinor: 3000 });
  assert.match(page.text(), /保存しました。/u);
});

void test('when Eve is not open yet, the eve choice cannot be picked', async () => {
  const ui = screen({ modules, fetch: async () => ({ body: { ...VIEW, careOpen: false, reconnect: false, log: [] } }) });
  const page = ui.mount('components/noah-title-care.tsx', { titles: ['tool-a'], ownerScope: 'scope-a' });
  await page.flush();
  const [, eve] = page.nodes().filter((node) => node.type === 'input' && node.props.type === 'radio');
  assert.equal(eve.props.disabled, true);
  assert.doesNotMatch(page.text(), /引き継いでいません/u);
});
