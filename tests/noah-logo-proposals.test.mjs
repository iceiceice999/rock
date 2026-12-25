import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const dir = new URL('design/noah-logo-proposals/', root);
const read = (name) => readFileSync(new URL(name, dir), 'utf8');
const { proposals } = JSON.parse(read('proposals.json'));
const PHI = (1 + Math.sqrt(5)) / 2;

void test('ロゴの案は 3 つあり、型が全部違う', () => {
  assert.equal(proposals.length, 3);
  assert.equal(new Set(proposals.map(({ type }) => type)).size, 3);
  const readme = read('README.md');
  for (const { name, type } of proposals) assert.ok(readme.includes(`| ${name} | ${type} |`), name);
});

void test('どの案にも 16px 版と黄金比の図があり、SVG は外の物を使わない', () => {
  for (const { id } of proposals) {
    for (const suffix of ['', '-16', '-construction']) {
      const file = `${id}${suffix}.svg`;
      const svg = read(file);
      assert.match(svg, /<svg[^>]*\sviewBox="[-\d. ]+"/, file);
      // 名前空間の宣言だけは http で始まる決まりの文字なので、除いて調べる。
      const body = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
      assert.doesNotMatch(body, /<script|<image|<foreignObject|https?:|@import|@font-face|\son\w+=/i, file);
      assert.doesNotMatch(body, /NaN|undefined|Infinity/, file);
    }
    assert.match(read(`${id}-16.svg`), /viewBox="0 0 16 16"/, id);
  }
});

void test('長さの列は隣どうしが 1.618 の比で、図と README に数字がある', () => {
  const readme = read('README.md');
  for (const { id, golden } of proposals) {
    const figure = read(`${id}-construction.svg`);
    golden.forEach((value, index) => {
      if (index) assert.ok(Math.abs(golden[index - 1] / value - PHI) < 0.002, `${id}: ${value}`);
      assert.ok(figure.includes(value.toFixed(2)), `${id} の図: ${value}`);
      assert.ok(readme.includes(String(value)), `README: ${value}`);
    });
  }
});

void test('B の円の半径と C の弧の半径は、黄金比の列の数をそのまま使う', () => {
  const [, b, c] = proposals;
  const circle = read(`${b.id}.svg`);
  for (const radius of b.golden.slice(0, 5)) assert.ok(circle.includes(`r="${radius}"`), `B: ${radius}`);
  const line = read(`${c.id}.svg`);
  for (const radius of [c.golden[3], c.golden[4]]) assert.ok(line.includes(`A${radius} ${radius} `), `C: ${radius}`);
});

void test('README は、元の画像・今のロゴ・洛書と亀のアイコンとの違いを書く', () => {
  const readme = read('README.md');
  assert.match(readme, /元に貼られた画像はリポジトリに無い。手に入るまでは、自社の白虎の絵から作った物/);
  assert.match(readme, /リポジトリの中だけを探した。公開ページは未確認/);
  assert.match(readme, /今のロゴは替えていない。本人が選ぶまで替えない/);
  assert.match(readme, /12\/24 の洛書と亀のアイコンとは別の物/);
});

// 決まり R-noah-character-11。目の色は、元の絵（12-geometry.svg）の値。
void test('どの案も、本体と 16px 版の両方に、額の三本線・オレンジの目・白黒の縞がある', () => {
  const eyeColor = '#f47b20';
  assert.ok(readFileSync(new URL('design/noah-mascot/byakko/12-geometry.svg', root), 'utf8').includes(`fill="${eyeColor}"`));
  const shapes = /<(?:path|polygon|rect|circle|ellipse|line|polyline)\b[^>]*>/g;
  for (const { id } of proposals) {
    for (const file of [`${id}.svg`, `${id}-16.svg`]) {
      const svg = read(file);
      const mark = (name) => {
        const groups = [...svg.matchAll(new RegExp(`<g data-mark="${name}"([^>]*)>([\\s\\S]*?)</g>`, 'g'))];
        assert.equal(groups.length, 1, `${file}: ${name}`);
        const [, attributes, body] = groups[0];
        return { attributes, body, items: body.match(shapes) ?? [] };
      };
      const forehead = mark('forehead-stripes');
      assert.equal(forehead.items.length, 3, `${file}: 額の線の数`);
      for (const item of forehead.items) assert.match(`${forehead.attributes} ${item}`, /(?:fill|stroke)="#131313"/, file);
      const eyes = mark('eye').items.filter((item) => item.includes(`fill="${eyeColor}"`));
      assert.equal(eyes.length, 2, `${file}: オレンジの目`);
      const stripes = mark('stripes').items;
      assert.ok(stripes.filter((item) => /(?:fill|stroke)="#131313"/.test(item)).length >= 2, `${file}: 黒い縞`);
      assert.ok(stripes.some((item) => /(?:fill|stroke)="#fff(?:fff)?"/.test(item)), `${file}: 白い縞`);
    }
  }
});

void test('黄金比の図は、本体と同じ絵の上に線を重ねる', () => {
  for (const { id } of proposals) {
    const body = read(`${id}.svg`).split('</desc>')[1].replace('</svg>', '').trim();
    assert.ok(read(`${id}-construction.svg`).includes(body), id);
  }
});

// 本人が新しいロゴを選んだ時だけ、この値を直す（R-noah-character-11）。
void test('今のロゴは変わっていない', () => {
  const current = {
    'public/brand/noah-icon-v2.png': 'e1ccbc03fd9a6ba369a439b36d16d2d28c1c57c0efd30ba643d32b7c3d497fda',
    'public/brand/noah-orange-icon.png': 'e1ccbc03fd9a6ba369a439b36d16d2d28c1c57c0efd30ba643d32b7c3d497fda',
    'public/brand/noah-icon-transparent.svg': 'efd9470b4388b6697ee00cd1c85ccc90076e159c64dbbbaa428bda95d7459117',
    'public/favicon.svg': '69d1e9818f6d05026ea1743e9ed7a9d95f342503fc47be7437298f5bd371ac55',
  };
  for (const [file, expected] of Object.entries(current)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(file, root))).digest('hex'), expected, file);
  }
  for (const file of ['app/layout.tsx', 'components/noah-shell.tsx']) {
    assert.ok(readFileSync(new URL(file, root), 'utf8').includes('/brand/noah-icon-v2.png'), file);
  }
});
