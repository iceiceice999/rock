// 要素を減らした亀の図（R-misc-09・W-misc-8）の試験。石板と 9 つの丸が無い事、丸が 1 つ、1 色、正方形を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../docs/brand/avokado/luoshu-turtle-icon.svg', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const count = tag => [...svg.matchAll(new RegExp(`<${tag}[\\s>/]`, 'g'))].length;

void test('亀の図: 甲羅・丸 1 つ・頭・4 本の足だけ。石板・9 つの丸・ほかの部品が無い', () => {
  assert.equal(count('rect') + count('polygon') + count('image') + count('text') + count('use'), 0);
  assert.equal(count('circle') + count('ellipse'), 1);
  const ids = [...svg.matchAll(/<(?:path|g|circle)\s+id="([^"]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(ids, ['dot', 'head', 'legs', 'shell']);
  const legs = svg.match(/<g id="legs"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '';
  assert.equal([...legs.matchAll(/<path\s/g)].length, 4);
  assert.equal(count('path'), 6, '頭 1・甲羅 1・足 4');
});

void test('亀の図: 1 色だけで、viewBox が正方形。外の物を読まない', () => {
  const colors = [...svg.matchAll(/(?:fill|stroke|stop-color|color)="([^"]+)"/g)].map(match => match[1]).filter(value => value !== 'none');
  assert.deepEqual([...new Set(colors)], ['currentColor']);
  assert.doesNotMatch(svg, /style|opacity|Gradient|filter|href|<script/i);
  const [x, y, width, height] = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? '').split(/\s+/).map(Number);
  assert.deepEqual([x, y], [0, 0]);
  assert.ok(width > 0);
  assert.equal(width, height);
});
