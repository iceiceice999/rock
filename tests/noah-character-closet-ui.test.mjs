// キャラクターのたまごと毎日のパズルの画面（作業票 281 の 2.5）。答えの読み方・出る文・閉じた時に何も描かない事・押す所の大きさを確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as view from '../components/noah-character-view.ts';
import { NOAH_CHARACTER_MESSAGES } from '../lib/noah-i18n-characters.ts';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const closet = source('components/noah-character-closet.tsx');
const catalog = JSON.parse(source('data/noah-characters.json'));
const now = Date.UTC(2026, 11, 13, 3);

const answer = (extra = {}) => ({
  open: true,
  characters: catalog.characters.map((character, index) => ({ ...character, holder: 'avokado', owned: index === 1 })),
  worn: { companion: 'byakko-02-woodblock' },
  tickets: 2,
  odds: [{ bannerId: 'byakko-first', name: '白虎のたまご', pityAt: 30,
    rarities: [{ rarity: 3, count: 4, rate: 0.05 }, { rarity: 2, count: 6, rate: 0.25 }, { rarity: 1, count: 6, rate: 0.7 }],
    characters: [{ characterId: 'byakko-10-synth-record', rarity: 3, rate: 0.0125 }] }],
  puzzle: { characterId: 'byakko-01-pixel', pieces: 0b000010001, pieceCount: 9, dayIndex: 13, endsAt: Date.UTC(2027, 0, 1), completed: false, canDrawToday: true },
  ...extra,
});

void test('every new label and every character name has all five translations, and the page only uses known labels', () => {
  for (const [text, translations] of Object.entries(NOAH_CHARACTER_MESSAGES)) {
    assert.equal(translations.length, 5, text);
    assert.ok(translations.every(Boolean), text);
    assert.deepEqual(NOAH_MESSAGES[text], translations, text);
  }
  for (const character of catalog.characters) assert.ok(NOAH_CHARACTER_MESSAGES[character.name], character.name);
  // 画面の文は、日本語の字を含む文字列の全部（コメントを除く。— は空の印）。
  const code = closet.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const used = [...code.matchAll(/'([^'\n]*\P{ASCII}[^'\n]*)'/gu)].map((match) => match[1]).filter((text) => text !== '—');
  const notices = [...source('components/noah-character-view.ts').matchAll(/source: [`']([^`']+)[`']/g)].map((match) => match[1]);
  const expanded = notices.flatMap((text) => text.includes('${kind}') ? ['ピース', 'キャラクター'].map((kind) => text.replace('${kind}', kind)) : [text]);
  assert.ok(used.length >= 25, String(used.length));
  for (const text of [...used, ...expanded]) {
    assert.equal(NOAH_MESSAGES[text]?.filter(Boolean).length, 5, text);
  }
  assert.equal(noahTranslate('en', 'あと{days}日', { days: 19 }), '19 days left');
});

void test('a closed, signed-out or broken answer reads as nothing, so nothing is drawn', () => {
  for (const body of [null, undefined, 'x', [], { open: false }, { open: 'true' }, answer({ tickets: -1 }), answer({ puzzle: { characterId: 'nobody' } })]) {
    assert.equal(view.readNoahCloset(body), null, JSON.stringify(body));
  }
  assert.match(closet, /if \(!closet\) return null;/);
  // 入口を呼ぶのは、最初に 1 回だけ（押した後の読み直しは、開いている時だけ）。
  assert.equal([...closet.matchAll(/useEffect\(/g)].length, 1);
  assert.match(closet, /return \(\) => controller\.abort\(\);\n {2}\}, \[\]\);/);
});

void test('the answer is read item by item: foreign images and unknown worn characters are dropped', () => {
  const read = view.readNoahCloset(answer({
    characters: [
      { id: 'byakko-01-pixel', name: '白虎（ドット絵）', rarity: 1, track: 'puzzle', image: 'https://evil.test/x.webp', owned: false },
      { id: 'byakko-02-woodblock', name: '白虎（木版画）', rarity: 2, track: 'egg', image: '/noah/characters/byakko-02-woodblock.webp', owned: true },
      { id: 'bad', name: 'x', rarity: 4, track: 'egg', image: '', owned: true },
    ],
    worn: { companion: 'byakko-02-woodblock', 'agent:x/y': 'bad' },
  }));
  assert.deepEqual(read.characters.map((c) => [c.id, c.image]), [['byakko-01-pixel', ''], ['byakko-02-woodblock', '/noah/characters/byakko-02-woodblock.webp']]);
  assert.deepEqual(read.worn, { companion: 'byakko-02-woodblock' });
  assert.equal(read.odds[0].characters.length, 0, 'odds rows for characters not in the list are dropped');
  assert.equal(read.tickets, 2);
});

void test('the 3 x 3 puzzle: numbers 1 to 9, held pieces, image slices and days left', () => {
  const tiles = view.noahPuzzleTiles(0b100010001);
  assert.deepEqual(tiles.map((tile) => tile.number), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(tiles.filter((tile) => tile.held).map((tile) => tile.number), [1, 5, 9]);
  assert.deepEqual([tiles[0].position, tiles[4].position, tiles[8].position], ['0% 0%', '50% 50%', '100% 100%']);
  assert.equal(view.noahPuzzleHeld(511), 9);
  assert.equal(view.noahPuzzleDaysLeft(Date.UTC(2027, 0, 1), now), 19);
  assert.equal(view.noahPuzzleDaysLeft(Date.UTC(2027, 0, 1), Date.UTC(2026, 11, 31, 23)), 1);
  assert.equal(view.noahPuzzleDaysLeft(Date.UTC(2027, 0, 1), Date.UTC(2027, 0, 2)), 0);
});

void test('the odds table shows the same numbers the API gives', () => {
  assert.equal(view.noahOddsPercent(0.05, 'en'), '5%');
  assert.equal(view.noahOddsPercent(0.0125, 'en'), '1.25%');
  assert.equal(view.noahOddsPercent(0.7 / 6, 'en'), '11.67%');
  assert.match(closet, /noahOddsPercent\(row\.rate, locale\)/);
  assert.match(closet, /<details className=\{styles\.receipts\}>\s*<summary>\{t\('出る割合'\)\}/);
});

void test('messages after a press never invent neurons', () => {
  const names = new Map([['byakko-01-pixel', '白虎（ドット絵）'], ['byakko-02-woodblock', '白虎（木版画）']]);
  assert.deepEqual(view.noahClosetNotice('puzzle.draw', 200, { piece: 4, duplicate: false, completed: false }, names), { source: 'ピース{number}が出ました。', values: { number: 5 } });
  assert.deepEqual(view.noahClosetNotice('puzzle.draw', 200, { piece: 0, duplicate: true, granted: 24 }, names).values, { granted: 24 });
  assert.equal(view.noahClosetNotice('puzzle.draw', 200, { piece: 0, duplicate: true, granted: 0, capped: true }, names).source, '持っていたピースでした。今月の上限のため、ニューロンは増えませんでした。');
  assert.equal(view.noahClosetNotice('puzzle.draw', 200, { duplicate: true, granted: 'lots' }, names).values, undefined);
  assert.deepEqual(view.noahClosetNotice('puzzle.draw', 200, { completed: true, characterId: 'byakko-01-pixel' }, names).values, { name: '白虎（ドット絵）' });
  assert.equal(view.noahClosetNotice('puzzle.draw', 409, { error: 'already_drawn_today' }, names).source, '今日のピースは引きました。また明日。');
  assert.equal(view.noahClosetNotice('egg.draw', 409, { error: 'no_tickets' }, names).source, 'たまご券がありません。');
  assert.deepEqual(view.noahClosetNotice('egg.draw', 200, { characterId: 'byakko-02-woodblock', duplicate: false }, names).values, { name: '白虎（木版画）' });
  assert.equal(view.noahClosetNotice('egg.draw', 200, { duplicate: true, granted: 0 }, names).source, '持っていたキャラクターでした。今月の上限のため、ニューロンは増えませんでした。');
  assert.equal(view.noahClosetNotice('wear', 200, {}, names), null);
  assert.equal(view.noahClosetNotice('wear', 403, { error: 'not_owned' }, names).source, 'うまくいきませんでした。もう一度試してください。');
});

void test('it sits on the companion page, dresses only the companion slot, and its buttons are at least 44px', () => {
  const companion = source('components/noah-companion-profile.tsx');
  assert.match(companion, /import NoahCharacterCloset from '\.\/noah-character-closet';/);
  assert.equal([...companion.matchAll(/<NoahCharacterCloset\/>/g)].length, 1);
  assert.match(closet, /act\('wear', \{ slot: 'companion', characterId: character\.id \}\)/);
  assert.doesNotMatch(closet, /tickets\.grant|Math\.random|yen/);
  const css = source('components/noah-profile.module.css');
  for (const rule of ['.closet .primary', '.closetWear']) {
    const body = css.slice(css.indexOf(`${rule} {`)).split('}')[0];
    assert.match(body, /min-height: 44px/, rule);
  }
});
