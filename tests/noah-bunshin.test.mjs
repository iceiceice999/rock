import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinApplyRelation, bunshinFreshness, bunshinLag, bunshinOverlap, bunshinParseLines, bunshinQuoteAllowed } from '../lib/noah-bunshin.ts';

void test('speaker markers precede retention and a timestamp is not a name', () => {
  const body = '私: 見出しは短い方でいい\nB: それでいこう\n値段は後で決める';
  assert.deepEqual(bunshinParseLines(body, false), { dropped: 1, lines: [
    { n: 1, speaker: 'owner', text: '見出しは短い方でいい' }, { n: 2, speaker: 'unknown', text: '値段は後で決める' },
  ] });
  const own = bunshinParseLines(body, true);
  assert.equal(own.dropped, 0);
  assert.deepEqual(own.lines.map(({ speaker }) => speaker), ['owner', 'owner', 'owner']);
  assert.deepEqual(bunshinParseLines('10:30 に会う', false).lines, [{ n: 1, speaker: 'unknown', text: '10:30 に会う' }]);
});

void test('comparison uses bigrams and filters identifiers in quotes', () => {
  assert.equal(bunshinOverlap('見出しは短い方', '見出しは短い方'), 1);
  assert.equal(bunshinOverlap('あ', 'あ'), 0);
  for (const quote of ['a@example.com に送る', '番号は 123-456 です', '短い', 'https://example.com を読む']) assert.equal(bunshinQuoteAllowed(quote), false);
  assert.equal(bunshinQuoteAllowed('見出しは短い方でいい'), true);
});

void test('freshness, relation precedence, median and p95 have inclusive boundaries', () => {
  const day = 86_400_000;
  assert.equal(bunshinFreshness('decision', 0, null, 30 * day), 'fresh');
  assert.equal(bunshinFreshness('decision', 0, null, 30 * day + 1), 'aging');
  assert.equal(bunshinFreshness('decision', 0, null, 90 * day + 1), 'stale');
  const input = { relation: 'differs', newKind: 'preference', oldKind: 'decision', newSaidAt: 3, oldSaidAt: 2, sameSource: false };
  assert.equal(bunshinApplyRelation(input), 'hold');
  assert.equal(bunshinApplyRelation({ ...input, newSaidAt: 1 }), 'old-wins');
  assert.deepEqual(bunshinLag([1, 2, 3, 4].map((value) => ({ receivedAt: 0, processedAt: value * 60_000 }))), { count: 4, medianMs: 120_000, p95Ms: 240_000 });
});
