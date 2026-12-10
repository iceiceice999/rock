// 仕様書 250 の 1 章: 表紙（signature）の日本語の題名を、幅 284 に合わせて 3 行まで折り返す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawNoahCardVideoFrame } from '../lib/noah-card-video-paint.ts';

const wide = /[぀-ヿ㐀-鿿＀-￯]/u;
const sizeOf = font => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
const weightOf = font => Number(/^(\d+)\s/.exec(font)?.[1] ?? 400);

/** canvas の 2D の偽物。全角 1 字は「字の大きさ」、半角 1 字は「字の大きさ × 0.55」の幅。 */
function fakeBrush() {
  const drawn = [];
  const ctx = {
    canvas: { width: 320, height: 215 },
    font: '10px sans-serif', fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: 'miter', lineCap: 'butt', textBaseline: 'alphabetic', globalAlpha: 1,
    measureText(s) {
      const size = sizeOf(this.font);
      let width = 0;
      for (const ch of s) width += wide.test(ch) ? size : size * 0.55;
      return { width };
    },
    fillText(value) { drawn.push({ value, size: sizeOf(this.font), weight: weightOf(this.font), width: this.measureText(value).width }); },
    save() {}, restore() {}, setTransform() {}, translate() {}, scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
  };
  return { ctx, drawn };
}

/** 題名の行（太さ 650 で描いた文字）だけを返す。 */
function titleRows(name, seed = 0) {
  const { ctx, drawn } = fakeBrush();
  drawNoahCardVideoFrame(ctx, { scene: 'signature', seed }, 1, name, '');
  return drawn.filter(d => d.weight === 650);
}

for (const seed of [0, 1]) {
  void test(`7 文字の題名は 1〜2 行で、全部の字が出る（seed ${seed}）`, () => {
    const rows = titleRows('収益業務パック', seed);
    assert.ok(rows.length >= 1 && rows.length <= 2, String(rows.length));
    assert.equal(rows.map(r => r.value).join(''), '収益業務パック');
    assert.ok(rows.every(r => !r.value.includes('…')));
    assert.ok(rows.every(r => r.width <= 284));
  });

  void test(`14 文字の題名は 3 行以内で、行の頭が閉じかっこや助詞にならない（seed ${seed}）`, () => {
    const name = '文字整形Agent（購入テスト）';
    const rows = titleRows(name, seed);
    assert.ok(rows.length >= 1 && rows.length <= 3, String(rows.length));
    assert.equal(rows.map(r => r.value).join(''), name);
    assert.ok(rows.every(r => !r.value.includes('…')));
    assert.ok(rows.every(r => !/^[）を]/u.test(r.value)), rows.map(r => r.value).join(' / '));
    assert.ok(rows.every(r => r.width <= 284));
  });

  void test(`25 文字の題名は 3 行以内で、字の大きさは 28（seed ${seed}）`, () => {
    const name = '毎日の献立と買い物の一覧を自動で作ってくれる係';
    const rows = titleRows(name, seed);
    assert.ok(rows.length >= 1 && rows.length <= 3, String(rows.length));
    assert.ok(rows.every(r => r.size === 28));
    assert.equal(rows.map(r => r.value).join(''), name);
    assert.ok(rows.every(r => !r.value.includes('…')));
    // ひらがなだけの語（助詞など）は前の語に付くので、行の頭にひらがなや閉じかっこが来ない。
    assert.ok(rows.every(r => !/^[ぁ-ゟ）]/u.test(r.value)), rows.map(r => r.value).join(' / '));
    assert.ok(rows.every(r => r.width <= 284));
  });

  void test(`英字だけの題名は、今までの折り返しのまま（seed ${seed}）`, () => {
    const rows = titleRows('Pakki Packaging Brand Directory', seed);
    // 今の規則: 語を足して 14 字以内なら同じ行。4 行になるので 35 の大きさで 3 行まで描く。
    assert.deepEqual(rows.map(r => r.value), ['Pakki', 'Packaging', 'Brand']);
    assert.ok(rows.every(r => r.size === 35));
    const short = titleRows('Daily Notes', seed);
    assert.deepEqual(short.map(r => r.value), ['Daily Notes']);
    assert.ok(short.every(r => r.size === 42));
    assert.ok([...rows, ...short].every(r => r.width <= 284));
  });
}

void test('日本語の説明は、幅 270 で 2 行まで出る', () => {
  const { ctx, drawn } = fakeBrush();
  const summary = '毎日の献立を考えて、買い物の一覧まで作ります。冷蔵庫の残りも使います。';
  drawNoahCardVideoFrame(ctx, { scene: 'signature', seed: 0 }, 1, '収益業務パック', summary);
  const lines = drawn.filter(d => d.weight === 450 && d.size === 15);
  assert.ok(lines.length >= 1 && lines.length <= 2, String(lines.length));
  assert.ok(lines.every(r => r.width <= 270));
  assert.equal(lines.length, 2);
});
