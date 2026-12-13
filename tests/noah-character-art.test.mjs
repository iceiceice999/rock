// たまごとパズルの絵（白虎の 20 の絵柄）。データの image の道が全部 public/ にあり、元の絵と番号で合い、Web で出す大きさである事。
// パズルの 3 × 3 の切り出しの位置が、絵の正しい場所になる事。
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';
import * as view from '../components/noah-character-view.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const catalog = JSON.parse(read('data/noah-characters.json').toString('utf8'));

/** WebP の頭から、幅と高さを読む（VP8・VP8L・VP8X の 3 つの形）。 */
function webpSize(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  throw new Error(`unknown WebP chunk ${chunk}`);
}

void test('every character image in the data is a WebP file under public/, small enough for the web', () => {
  assert.equal(catalog.characters.length, 20);
  let total = 0;
  for (const character of catalog.characters) {
    assert.match(character.image, /^\/noah\/characters\/[a-z0-9-]+\.webp$/u, character.id);
    assert.equal(character.image, `/noah/characters/${character.id}.webp`, character.id);
    const file = new URL(`public${character.image}`, root);
    assert.ok(existsSync(file), `${character.id}: public${character.image} is missing`);
    const bytes = readFileSync(file);
    total += bytes.length;
    assert.ok(bytes.length <= 80 * 1024, `${character.id}: ${bytes.length} bytes`);
    const [width, height] = webpSize(bytes);
    assert.equal(width, height, `${character.id} is square`);
    // 20（文字の絵）だけは、細い線と網目を崩さないため、元の 768 × 768 のまま（可逆）。ほかは 512 × 512。
    assert.equal(width, character.id === 'byakko-20-text' ? 768 : 512, character.id);
  }
  assert.ok(total <= 2 * 1024 * 1024, `${total} bytes in all`);
  // public/noah/characters/ に、データに無い絵を置かない。
  const listed = new Set(catalog.characters.map((character) => character.image.split('/').pop()));
  assert.deepEqual(readdirSync(new URL('public/noah/characters/', root)).filter((name) => !listed.has(name)), []);
});

void test('each of the 20 characters matches the source picture with the same number in design/noah-mascot/byakko/', () => {
  const sources = readdirSync(new URL('design/noah-mascot/byakko/', root)).filter((name) => name.endsWith('.png'));
  assert.equal(sources.length, 20);
  catalog.characters.forEach((character, index) => {
    const number = String(index + 1).padStart(2, '0');
    assert.ok(character.id.startsWith(`byakko-${number}-`), character.id);
    const source = sources.filter((name) => name.startsWith(`${number}-`));
    assert.equal(source.length, 1, `${number}: one source picture`);
    assert.ok(statSync(new URL(`design/noah-mascot/byakko/${source[0]}`, root)).size > 0);
  });
});

void test('puzzle slices: with background-size 300%, piece n shows the matching third of the picture', () => {
  const css = read('components/noah-profile.module.css').toString('utf8');
  const tileRule = css.slice(css.indexOf('.puzzleGrid li {')).split('}')[0];
  assert.match(tileRule, /background-size: 300% 300%/);
  const tiles = view.noahPuzzleTiles(0b111111111);
  for (const tile of tiles) {
    const column = (tile.number - 1) % 3;
    const row = Math.floor((tile.number - 1) / 3);
    // 位置 p% は、箱の幅 w に対して、絵（幅 3w）を (3w - w) × p / 100 だけずらす。その量が column × w なら、正しい 1/3 が出る。
    const [x, y] = tile.position.split(' ').map((value) => Number.parseFloat(value));
    assert.equal((3 - 1) * x / 100, column, `piece ${tile.number} x`);
    assert.equal((3 - 1) * y / 100, row, `piece ${tile.number} y`);
  }
  assert.equal(tiles[0].position, '0% 0%', 'piece 1 is the top left of the picture');
  assert.equal(tiles[2].position, '100% 0%', 'piece 3 is the top right');
  assert.equal(tiles[6].position, '0% 100%', 'piece 7 is the bottom left');
});

void test('the whole picture appears only when all nine pieces are held (or the API says completed)', () => {
  assert.equal(view.noahPuzzleWhole(0b111111111), true);
  assert.equal(view.noahPuzzleWhole(0b011111111), false);
  assert.equal(view.noahPuzzleWhole(0), false);
  assert.equal(view.noahPuzzleWhole(0, true), true);
  assert.equal(view.noahPuzzleWhole(0b1111111111), true, 'bits above the ninth are ignored');
});

void test('the page names every picture, and falls back to the painted boxes when a picture cannot load', () => {
  const closet = read('components/noah-character-closet.tsx').toString('utf8');
  assert.match(closet, /<img src=\{character\.image\} alt=\{t\(character\.name\)\}[^>]*onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(closet, /className=\{styles\.puzzleWhole\} src=\{character\.image\} alt=\{t\(character\.name\)\}/);
  assert.match(closet, /onError=\{\(\) => setPicture\('bad'\)\}/);
  // 切り出しを使うのは、持っているピースで、絵が読めた時だけ。
  assert.match(closet, /style=\{tile\.held && ready \? \{ backgroundImage: `url\(\$\{character\.image\}\)`, backgroundPosition: tile\.position \} : undefined\}/);
});
