// 引く仕組みの受入（R-noah-character-04）。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const catalog = JSON.parse(readFileSync(new URL('../data/noah-characters.json', import.meta.url), 'utf8'));

void test('there are 20 looks of our own white tiger, each with its own name and picture', () => {
  const tigers = catalog.characters.filter((character) => character.holder === 'avokado' && character.id.startsWith('byakko-'));
  assert.equal(tigers.length, 20);
  for (const key of ['id', 'name', 'image']) assert.equal(new Set(tigers.map((character) => character[key])).size, 20, key);
  for (const { image } of tigers) assert.ok(existsSync(new URL(`../public${image}`, import.meta.url)), image);
});
