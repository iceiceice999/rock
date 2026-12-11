// Eve が「つなげる LLM」を選んだ理由の表示と訳（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 U1〜U3。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 4.4。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_ENGINEERING_EVE_MESSAGES } from '../lib/noah-i18n-engineering-eve.ts';
import { EVE_SHELF_REASON_TEXTS } from '../lib/eve-shelf-select.ts';

const SOURCES = [EVE_SHELF_REASON_TEXTS.sponsored, EVE_SHELF_REASON_TEXTS.cost, EVE_SHELF_REASON_TEXTS.speed, 'つなげたLLM', '例題 {examSet}・棚 {month}'];
const AD = [/\bad(s|vert\w*)?\b/i, /广告/, /광고/, /publicidad|anunci/i, /إعلان/];

void test('U1: all five texts have five non-empty translations', () => {
  for (const source of SOURCES) {
    const row = NOAH_ENGINEERING_EVE_MESSAGES[source];
    assert.ok(Array.isArray(row), source);
    assert.equal(row.length, 5, source);
    for (const text of row) assert.ok(typeof text === 'string' && text.trim(), source);
  }
});

void test('U2: every translation of the ad-slot text names an ad and keeps {n}; placeholders survive', () => {
  const row = NOAH_ENGINEERING_EVE_MESSAGES[EVE_SHELF_REASON_TEXTS.sponsored];
  row.forEach((text, i) => {
    assert.match(text, AD[i]);
    assert.ok(text.includes('{n}'), text);
  });
  for (const source of [EVE_SHELF_REASON_TEXTS.cost, EVE_SHELF_REASON_TEXTS.speed]) {
    for (const text of NOAH_ENGINEERING_EVE_MESSAGES[source]) assert.ok(text.includes('{n}'), text);
  }
  for (const text of NOAH_ENGINEERING_EVE_MESSAGES['例題 {examSet}・棚 {month}']) assert.ok(text.includes('{examSet}') && text.includes('{month}'), text);
});

void test('U3: the agent detail uses the shared reason text and does not hard-code the ad sentence', () => {
  const body = readFileSync(new URL('../components/noah-personal-agents.tsx', import.meta.url), 'utf8');
  assert.match(body, /eveShelfReasonText/);
  assert.match(body, /readEveShelfChoice/);
  assert.ok(!body.includes(EVE_SHELF_REASON_TEXTS.sponsored));
  assert.ok(!body.includes('広告枠の提供元'));
});
