// 画面の時代（作業票 280）。noahEra の 4 つの順と、昭和の CSS が全部 .shell[data-era="showa"] の下にある事。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { noahEra, noahEraFirstPaintScript, NOAH_ERA_STORAGE_KEY } from '../lib/noah-era.ts';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

void test('1. 住所の ?era= が一番強い（保存した値・設定・有料より前）', () => {
  assert.equal(noahEra({ param: 'showa', saved: '2027', splitOpen: false, paid: true }), 'showa');
  assert.equal(noahEra({ param: '2027', saved: 'showa', splitOpen: true, paid: false }), '2027');
});
void test('2. 住所に無ければ、同じタブで前に選んだ値', () => {
  assert.equal(noahEra({ param: null, saved: 'showa', splitOpen: false, paid: true }), 'showa');
  assert.equal(noahEra({ saved: '2027', splitOpen: true, paid: false }), '2027');
});
void test('3. 切り替えが開いていて、有料でない人だけ showa', () => {
  assert.equal(noahEra({ param: null, saved: null, splitOpen: true, paid: false }), 'showa');
  assert.equal(noahEra({ param: null, saved: null, splitOpen: true, paid: true }), '2027');
});
void test('4. 既定（切り替えが閉じている間）は、誰でも 2027', () => {
  assert.equal(noahEra({ param: null, saved: null, splitOpen: false, paid: false }), '2027');
  assert.equal(noahEra({ splitOpen: false, paid: false }), '2027');
});
void test('知らない値（?era=abc）は無視する', () => {
  assert.equal(noahEra({ param: 'abc', saved: null, splitOpen: false, paid: false }), '2027');
  assert.equal(noahEra({ param: 'abc', saved: 'showa', splitOpen: false, paid: false }), 'showa');
  assert.equal(noahEra({ param: 'abc', saved: 'xyz', splitOpen: true, paid: false }), 'showa');
  assert.equal(noahEra({ param: '', saved: '', splitOpen: false, paid: true }), '2027');
});

void test('最初の script: ?era= → sessionStorage → 設定の順に印を付け、保存先が使えなくても落ちない', () => {
  const run = (search, stored, open) => {
    const root = { dataset: {} };
    const storage = stored === 'throw' ? { getItem: () => { throw Error('blocked'); } } : { getItem: (name) => (name === NOAH_ERA_STORAGE_KEY ? stored : null) };
    runInContext(noahEraFirstPaintScript(open), createContext({ URLSearchParams, location: { search }, sessionStorage: storage, document: { documentElement: root } }));
    return root.dataset.noahEra;
  };
  assert.equal(run('?era=showa', '2027', false), 'showa');
  assert.equal(run('?era=abc', 'showa', false), 'showa');
  assert.equal(run('', null, true), 'showa');
  assert.equal(run('', null, false), undefined);
  assert.equal(run('', 'throw', false), undefined);
  assert.equal(run('', '2027', true), '2027');
});
void test('殻・外枠・最初の script が、同じ保存先の鍵を使う', () => {
  assert.equal(NOAH_ERA_STORAGE_KEY, 'noah-era');
  assert.match(source('components/noah-era.tsx'), /NOAH_ERA_STORAGE_KEY/);
  assert.match(source('app/noah/layout.tsx'), /noahEraFirstPaintScript\(/);
});

void test('設定 NOAH_ERA_SPLIT は、値が on の時だけ開く（既定は閉じている）', () => {
  const server = source('lib/noah-era-server.ts');
  assert.match(server, /NOAH_ERA_SPLIT === 'on'/);
  assert.match(server, /catch \{ return false; \}/);
});

// かっこの外のカンマだけで分ける。
function splitTop(selector) {
  const parts = []; let depth = 0; let current = '';
  for (const ch of selector) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; } else current += ch;
  }
  return [...parts, current];
}
void test('昭和の CSS は、全部 .shell[data-era="showa"] か、React より前の印 html[data-noah-era="showa"] の下にある（2027 の画面には何も効かない）', () => {
  const css = source('components/noah-service-shell.module.css');
  const start = css.indexOf('昭和のパソコン（作業票 280');
  assert.ok(start > 0);
  const section = css.slice(css.lastIndexOf('/*', start));
  // 節の中の、{ の前の選択子（@keyframes・@media の入れ物を除く）は、必ず .shell[data-era="showa"] で始まる。
  const withoutComments = section.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...withoutComments.matchAll(/(?:^|[}\n])\s*([^{}@\n][^{}]*)\{/g)].map((m) => m[1].trim()).filter((s) => !/^\d+%$|^(from|to)$/.test(s));
  assert.ok(selectors.length > 20);
  for (const selector of selectors) {
    for (const part of splitTop(selector)) {
      assert.ok(part.trim().startsWith(':is(.shell[data-era="showa"], html[data-noah-era="showa"] .shell)'), `節の外に出る選択子: ${part}`);
    }
  }
  // 節より前に、data-era の決まりが無い。
  assert.equal(css.slice(0, css.lastIndexOf('/*', start)).includes('data-era'), false);
});

void test('昭和の CSS の色は、8 色だけ', () => {
  const css = source('components/noah-service-shell.module.css');
  const section = css.slice(css.lastIndexOf('/*', css.indexOf('昭和のパソコン（作業票 280')));
  const allowed = new Set(['#000000', '#0000FF', '#FF0000', '#FF00FF', '#00FF00', '#00FFFF', '#FFFF00', '#FFFFFF']);
  const colors = new Set([...section.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toUpperCase()));
  assert.ok(colors.size > 0);
  for (const color of colors) assert.ok(allowed.has(color), `8 色の外: ${color}`);
});

void test('見本は、外の物を読み込まない 1 枚の HTML', () => {
  const html = source('design/references/components/noah-era-showa.html');
  assert.doesNotMatch(html, /<script|<link|@import|src=|url\(|https?:\/\//);
});

void test('昭和の 1 行は、6 つの言葉がある', async () => {
  const { NOAH_ERA_MESSAGES } = await import('../lib/noah-i18n-era.ts');
  for (const [key, value] of Object.entries(NOAH_ERA_MESSAGES)) assert.equal(value.length, 5, key);
});

void test('有料かは、作業票 279 の読み方（noahPlanSource）で、切り替えが開いている時だけ読む。分からない時は無料', () => {
  const server = source('lib/noah-era-server.ts');
  assert.match(server, /noahPlanSource\(config\)\(owner\)\) === true/);
  assert.match(server, /catch \{ return false; \}\s*\}\s*$/);
  const layout = source('app/noah/layout.tsx');
  assert.match(layout, /const eraPaid = splitOpen \? await noahEraPaid\(\) : false;/);
  assert.match(layout, /noahEraFirstPaintScript\(splitOpen && !eraPaid\)/);
  assert.match(layout, /<NoahEraProvider splitOpen=\{splitOpen\} paid=\{eraPaid\}>/);
  assert.match(layout, /<NoahEraRoot splitOpen=\{noahEraSplitOpen\(\)\}>/);
});
