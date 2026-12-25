// アイコンの図の 1 つ目の案（R-misc-09・R-misc-11・W-misc-8）の試験。甲羅が四角い 3×3、部品が前の絵より少ない、1 色、今あるアイコンを変えない事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// 注釈は、消した後に新しい注釈ができる事があるので、変わらなくなるまで消す。
const withoutComments = text => { let before; do { before = text; text = text.replace(/<!--[\s\S]*?--!?>/g, ''); } while (text !== before); return text; };
const read = path => readFileSync(new URL('../' + path, import.meta.url));
const raw = read('docs/brand/avokado/luoshu-turtle-icon.svg').toString('utf8');
const svg = withoutComments(raw);
const count = tag => [...svg.matchAll(new RegExp(`<${tag}[\\s>/]`, 'g'))].length;
/** 前の絵（cf4f3086）の部品の数: 頭 1・足 4・甲羅 1・丸 1。 */
const BEFORE = 7;

/** 甲羅の線（M・H・V・Z だけ）を、角の並びに直す。 */
function outlines(d) {
  assert.match(d, /^[MHVZ\d. ]+$/, '縦と横の線だけ');
  const all = []; let x = 0, y = 0;
  for (const [, op, args] of d.matchAll(/([MHVZ])([^MHVZ]*)/g)) {
    const n = args.trim().split(/\s+/).map(Number);
    if (op === 'Z') continue;
    if (op === 'M') { [x, y] = n; all.push([]); } else if (op === 'H') [x] = n; else [y] = n;
    all.at(-1).push([x, y]);
  }
  return all;
}
const shell = outlines(svg.match(/<path id="shell" fill-rule="evenodd" d="([^"]+)"/)?.[1] ?? '');
const [square] = shell;
const xs = square.map(p => p[0]), ys = square.map(p => p[1]);
const left = Math.min(...xs), top = Math.min(...ys), size = Math.max(...xs) - left;
/** その点が塗られているか（evenodd）。 */
const filled = (px, py) => shell.reduce((inside, points) => points.reduce((now, [x1, y1], i) => {
  const [x2, y2] = points[(i + 1) % points.length];
  return (y1 > py) !== (y2 > py) && px < x1 + (x2 - x1) * (py - y1) / (y2 - y1) ? !now : now;
}, inside), false);
/** 1 本の線の上で、塗られた所の長さを順に返す。 */
function runs(at) {
  const step = size / 960, found = []; let run = 0;
  for (let i = 0; i < 960; i++) {
    if (at((i + 0.5) * step)) run += step; else if (run) { found.push(run); run = 0; }
  }
  return run ? [...found, run] : found;
}

void test('甲羅は正方形で、縦 3 つ・横 3 つの 9 つの升に見える', () => {
  assert.equal(square.length, 4);
  assert.equal(Math.max(...ys) - top, size);
  for (const part of [1 / 8, 1 / 2, 7 / 8]) {
    for (const line of [runs(v => filled(left + v, top + size * part)), runs(v => filled(left + size * part, top + v))]) {
      assert.equal(line.length, 3, JSON.stringify(line));
      assert.ok(Math.max(...line) / Math.min(...line) < 1.25, '升の大きさがほぼ同じ: ' + JSON.stringify(line));
    }
  }
});

void test('16 px でも、升は 3 px 以上、溝は 1 px 以上', () => {
  const px = 16 / 64, line = runs(v => filled(left + v, top + size / 2));
  assert.ok(Math.min(...line) * px >= 3, JSON.stringify(line));
  assert.ok((size - line.reduce((sum, run) => sum + run, 0)) / 2 * px >= 1);
});

void test('部品は、頭 1・足 4・甲羅 1 だけ。前の絵より少なく、石板・目・しっぽ・ほかの飾りが無い', () => {
  assert.deepEqual([...svg.matchAll(/<(?:path|g)\s+id="([^"]+)"/g)].map(match => match[1]), ['head', 'legs', 'shell']);
  assert.equal([...(svg.match(/<g id="legs"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '').matchAll(/<path\s/g)].length, 4);
  const others = ['rect', 'polygon', 'polyline', 'line', 'circle', 'ellipse', 'image', 'text', 'use'].reduce((sum, tag) => sum + count(tag), 0);
  assert.equal(others, 0);
  assert.equal(count('path'), 6);
  assert.ok(count('path') + others < BEFORE);
});

void test('1 色だけで、viewBox が正方形。外の物を読まない', () => {
  const colors = [...svg.matchAll(/(?:fill|stroke|stop-color|color)="([^"]+)"/g)].map(match => match[1]).filter(value => value !== 'none');
  assert.deepEqual([...new Set(colors)], ['currentColor']);
  assert.doesNotMatch(svg, /style|opacity|Gradient|filter|href|<script/i);
  assert.match(svg, /viewBox="0 0 64 64"/);
});

void test('選ぶ前なので、Noah のアイコンはそのまま', () => {
  const layout = read('app/noah/layout.tsx').toString('utf8');
  assert.ok(layout.includes("icons: { icon: { url: '/brand/noah-icon-v2.png', type: 'image/png' }, apple: '/brand/noah-icon-v2.png' }"));
  assert.doesNotMatch(layout, /luoshu|turtle/);
  assert.equal(createHash('sha256').update(read('public/brand/noah-icon-v2.png')).digest('hex'), 'e1ccbc03fd9a6ba369a439b36d16d2d28c1c57c0efd30ba643d32b7c3d497fda');
});
