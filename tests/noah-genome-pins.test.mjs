// 組み合わせの記録の控え（作業票 201 の 3.6）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_GENOME_PINS, noahGenomePinDiff, noahGenomePins } from '../scripts/noah-genome-pins.mjs';

void test('今作った組み合わせと Eve の部品の記録が、控えと同じ', () => {
  const held = JSON.parse(readFileSync(NOAH_GENOME_PINS, 'utf8')), { changed, missing } = noahGenomePinDiff(held, noahGenomePins());
  assert.equal(new Set(held.map((pin) => pin.ref)).size, held.length);
  assert.deepEqual(changed, [], '組み合わせのファイルか、記録を作る式が変わっています。わざと変える時は、記録の型の名前を上げてください。');
  assert.deepEqual(missing, [], 'node --experimental-strip-types scripts/noah-genome-pins.mjs を回して、足してください。');
});

void test('控えと違う hash・無くなった記録・新しい記録を見分ける', () => {
  const now = [{ ref: 'a@1', hash: '1' }, { ref: 'b@1', hash: '2' }];
  assert.deepEqual(noahGenomePinDiff([{ ref: 'a@1', hash: 'x' }, { ref: 'c@1', hash: '3' }], now), { changed: ['a@1', 'c@1'], missing: [now[1]] });
});
