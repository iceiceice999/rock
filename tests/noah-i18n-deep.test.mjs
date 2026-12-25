// 奥の入口の画面の文の、6 つの言語（R-noah-deep-07、作業票 261 の 3）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_LOCALES, NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_DEEP_MESSAGES } from '../lib/noah-i18n-deep.ts';
import { NOAH_DEEP_KIND_LABEL, NOAH_DEEP_LADDER, NOAH_DEEP_OWN_REASON, NOAH_DEEP_PLACES } from '../lib/noah-deep-places.ts';
import { NOAH_DEEP_OWN_FULL, NOAH_DEEP_OWN_SAME } from '../lib/noah-deep-own.ts';

const JA = /[ぁ-んァ-ヶ一-龠]/u;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** コードの中の、日本語を含む文字列（注釈は除く）。 */
const literals = (source) => [...source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '').matchAll(/'([^'\n]*)'|"([^"\n]*)"/gu)]
  .map((match) => match[1] ?? match[2]).filter((text) => JA.test(text));

/** Eve に写す文は、Eve の相談の欄に貼る日本語の文なので、訳さない。 */
const KEEP = new Set(['「（場所の名前）」から「（探したい物）」を探す接続口がほしい。']);

function screenTexts() {
  const texts = [
    ...literals(read('components/noah-deep-bridge.tsx')),
    ...literals(read('components/eve-sourced-draft.tsx')),
    ...literals(read('lib/noah-deep-view.ts')),
    ...Object.values(NOAH_DEEP_KIND_LABEL), ...Object.values(NOAH_DEEP_OWN_REASON), NOAH_DEEP_OWN_FULL, NOAH_DEEP_OWN_SAME,
    ...NOAH_DEEP_LADDER.flatMap((step) => [step.name, step.note]),
    ...NOAH_DEEP_PLACES.flatMap((place) => [place.holds, place.why, place.next, place.maker].filter(Boolean)),
  ];
  return [...new Set(texts)].filter((text) => !KEEP.has(text));
}
const slots = (text) => [...text.matchAll(/\{\w+\}/gu)].map((match) => match[0]).sort((a, b) => a.localeCompare(b));

void test('画面に出る日本語の文の全部に、ほかの 5 つの言語の文がある', () => {
  const texts = screenTexts();
  assert.ok(texts.length > 100, String(texts.length));
  const missing = texts.filter((text) => !NOAH_MESSAGES[text] || [0, 1, 2, 3, 4].some((index) => !NOAH_MESSAGES[text][index]?.trim()));
  assert.deepEqual(missing, []);
});

void test('奥の入口の辞書: 日本語の文の数と、ほかの 5 つの言語の文の数が同じ。差し込みの印も同じ', () => {
  const rows = Object.entries(NOAH_DEEP_MESSAGES);
  assert.equal(NOAH_LOCALES.length - 1, 5);
  for (let index = 0; index < 5; index += 1) assert.equal(rows.filter(([, values]) => values[index]?.trim()).length, rows.length, NOAH_LOCALES[index + 1]);
  for (const [source, values] of rows) {
    assert.equal(values.length, 5, source);
    for (const value of values) assert.deepEqual(slots(value), slots(source), `${source} → ${value}`);
  }
});

void test('場所の名前は訳さない（辞書に、場所の名前だけの行が無い。種類の呼び名と同じ「官報」は、種類として訳す）', () => {
  const kinds = Object.values(NOAH_DEEP_KIND_LABEL);
  for (const place of NOAH_DEEP_PLACES.filter((item) => !kinds.includes(item.name))) assert.equal(Object.hasOwn(NOAH_DEEP_MESSAGES, place.name), false, place.name);
  // 画面は、場所の名前と相手の文を t() に通さない。
  const screen = read('components/noah-deep-bridge.tsx');
  assert.doesNotMatch(screen, /[^a-zA-Z]t\((?:row\.)?place\.(?:name|holder)\)|[^a-zA-Z]t\(record\./u);
});
