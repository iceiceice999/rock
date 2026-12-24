import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestedRoles } from '../lib/eye/needs.ts';
import { prioritize } from '../lib/eve-revenue-roles.ts';
const now = Date.now();
const events = [
  { source: 'eve-talk', text: 'Pythonで自動化を手伝って', at: now },
  { source: 'noah-search', text: '翻訳', at: now },
  { source: 'eve-talk', text: '病気の治療のための動画編集', at: now },
  { source: 'wish', text: 'Web制作', at: now - 365 * 86400000 },
  { source: 'mail', text: '資料作成', at: now },
];
void test('only consented non-sensitive current device categories leave the selector', () => {
  assert.deepEqual(suggestedRoles({ events, consent: {} }, now), []);
  assert.deepEqual(
    suggestedRoles(
      { events, consent: { 'eve-talk': true, wish: true, mail: true } },
      now,
    ),
    [{ id: 'code', label: '開発' }],
  );
  assert.throws(() =>
    suggestedRoles(
      {
        events: [{ source: 'ambient-mic', text: '翻訳', at: now }],
        consent: {},
      },
      now,
    ),
  );
});
void test('local priority reorders existing public listings without changing the board', () => {
  const cards = ['動画制作', 'Python', '翻訳'].map((title) => ({
    title,
    category: '',
  }));
  assert.deepEqual(prioritize(cards, 'code'), [cards[1], cards[0], cards[2]]);
  assert.equal(prioritize(cards, 'unknown'), cards);
});
