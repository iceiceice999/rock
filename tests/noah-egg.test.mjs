import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { noahEggDraw, noahEggOdds, noahEggPool, NOAH_EGG_PITY_AT } from '../lib/noah-egg.ts';

const data = JSON.parse(readFileSync(new URL('../data/noah-characters.json', import.meta.url), 'utf8'));
const characters = data.characters;
const banner = data.banners[0];
const sum = (values) => values.reduce((a, b) => a + b, 0);

void test('the data has 20 characters, 4 puzzle ones and 16 egg ones, and the egg never holds a puzzle character', () => {
  assert.equal(characters.length, 20);
  assert.deepEqual(characters.filter((c) => c.track === 'puzzle').map((c) => c.id), data.puzzles.order);
  assert.equal(data.puzzles.order.length, 4);
  assert.equal(characters.filter((c) => c.track === 'egg').length, 16);
  assert.deepEqual(banner.characters.filter((id) => data.puzzles.order.includes(id)), []);
  // 星の割り当て: ★3 は 10・15・17・19、★2 は 2・3・5・6・8・11、★1 は 7・9・13・14・16・18。
  const stars = (rarity) => characters.filter((c) => c.track === 'egg' && c.rarity === rarity).map((c) => Number(c.id.slice(7, 9)));
  assert.deepEqual(stars(3), [10, 15, 17, 19]);
  assert.deepEqual(stars(2), [2, 3, 5, 6, 8, 11]);
  assert.deepEqual(stars(1), [7, 9, 13, 14, 16, 18]);
  assert.equal(new Set(characters.map((c) => c.id)).size, 20);
  assert.ok(characters.every((c) => /^byakko-\d\d-[a-z-]+$/.test(c.id) && c.holder === 'avokado'));
});

void test('odds add up to 1 and match 5 / 25 / 70 percent', () => {
  const odds = noahEggOdds(banner, characters);
  assert.ok(Math.abs(sum(odds.rarities.map((r) => r.rate)) - 1) < 1e-12);
  assert.ok(Math.abs(sum(odds.characters.map((c) => c.rate)) - 1) < 1e-12);
  assert.deepEqual(odds.rarities.map((r) => [r.rarity, Math.round(r.rate * 100)]), [[3, 5], [2, 25], [1, 70]]);
  assert.equal(odds.characters.length, 16);
  assert.equal(odds.pityAt, 30);
});

void test('a star with no character gives its share to the others at the current ratio', () => {
  const noStar3 = characters.filter((c) => c.rarity !== 3);
  const odds = noahEggOdds(banner, noStar3);
  assert.equal(odds.rarities[0].rate, 0);
  assert.ok(Math.abs(odds.rarities[1].rate - 25 / 95) < 1e-12);
  assert.ok(Math.abs(odds.rarities[2].rate - 70 / 95) < 1e-12);
  assert.ok(Math.abs(sum(odds.characters.map((c) => c.rate)) - 1) < 1e-12);
  // ★3 が無ければ、天井でも ★3 は出せないので、普通に引く。
  const draw = noahEggDraw({ banner, characters: noStar3, owned: [], misses: 99, rand: 0 });
  assert.equal(draw.rarity, 2);
});

void test('rand boundaries pick the right star and character', () => {
  const draw = (rand, misses = 0, owned = []) => noahEggDraw({ banner, characters, owned, misses, rand });
  assert.equal(draw(0).rarity, 3);
  assert.equal(draw(0).characterId, 'byakko-10-synth-record');
  assert.equal(draw(0.04999).rarity, 3);
  assert.equal(draw(0.04999).characterId, 'byakko-19-art-deco');
  assert.equal(draw(0.05).rarity, 2);
  assert.equal(draw(0.05).characterId, 'byakko-02-woodblock');
  assert.equal(draw(0.29999).rarity, 2);
  assert.equal(draw(0.3).rarity, 1);
  assert.equal(draw(0.3).characterId, 'byakko-07-lowpoly');
  assert.equal(draw(0.999999999).rarity, 1);
  assert.equal(draw(0.999999999).characterId, 'byakko-18-picture-book');
  for (const bad of [-0.1, 1, 2, Number.NaN, Infinity]) assert.throws(() => draw(bad), RangeError);
  assert.throws(() => draw(0.5, -1), RangeError);
});

void test('misses 29 always gives a star 3, and a star 3 resets the count', () => {
  for (let i = 0; i < 100; i++) {
    const draw = noahEggDraw({ banner, characters, owned: [], misses: NOAH_EGG_PITY_AT, rand: i / 100 });
    assert.equal(draw.rarity, 3);
    assert.equal(draw.nextMisses, 0);
  }
  assert.equal(noahEggDraw({ banner, characters, owned: [], misses: 28, rand: 0.9 }).nextMisses, 29);
  assert.equal(noahEggDraw({ banner, characters, owned: [], misses: 28, rand: 0.9 }).rarity, 1);
  assert.equal(noahEggDraw({ banner, characters, owned: [], misses: 5, rand: 0.01 }).nextMisses, 0);
  // 30 回続けて出なければ、次は必ず ★3: 29 回はずれた後の引きが、必ず ★3。
  let misses = 0, count = 0;
  while (true) {
    const draw = noahEggDraw({ banner, characters, owned: [], misses, rand: 0.99 });
    count++; misses = draw.nextMisses;
    if (draw.rarity === 3) break;
  }
  assert.equal(count, 30);
});

void test('duplicates are detected from the owned set', () => {
  assert.equal(noahEggDraw({ banner, characters, owned: ['byakko-02-woodblock'], misses: 0, rand: 0.05 }).duplicate, true);
  assert.equal(noahEggDraw({ banner, characters, owned: new Set(['byakko-03-inkwash']), misses: 0, rand: 0.05 }).duplicate, false);
});

void test('100000 evenly spaced numbers give the star counts of the odds, and never a puzzle character', () => {
  const N = 100_000, count = { 1: 0, 2: 0, 3: 0 }, seen = new Map();
  for (let i = 0; i < N; i++) {
    const draw = noahEggDraw({ banner, characters, owned: [], misses: 0, rand: i / N });
    count[draw.rarity]++;
    seen.set(draw.characterId, (seen.get(draw.characterId) ?? 0) + 1);
  }
  assert.deepEqual(count, { 1: 70_000, 2: 25_000, 3: 5_000 });
  assert.equal(seen.size, 16);
  const pool = new Set(noahEggPool(banner, characters).map((c) => c.id));
  for (const id of seen.keys()) assert.ok(pool.has(id));
  for (const id of data.puzzles.order) assert.ok(!seen.has(id), id);
  for (const [id, n] of seen) {
    const rate = noahEggOdds(banner, characters).characters.find((c) => c.characterId === id).rate;
    assert.ok(Math.abs(n / N - rate) < 0.0005, id);
  }
});

void test('a banner that lists a puzzle character still never hatches it', () => {
  const wide = { id: 'x', name: 'x', characters: characters.map((c) => c.id) };
  for (let i = 0; i < 1000; i++) {
    const draw = noahEggDraw({ banner: wide, characters, owned: [], misses: 0, rand: i / 1000 });
    assert.ok(!data.puzzles.order.includes(draw.characterId));
  }
});

void test('no randomness source is used inside the pure files', () => {
  for (const file of ['noah-egg.ts', 'noah-puzzle.ts']) {
    assert.doesNotMatch(readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /Math\.random|getRandomValues/, file);
  }
});
