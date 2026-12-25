// キャラクターのたまごと毎日のパズルの画面（作業票 281 の 2.5）。答えの読み方・出る文・閉じた時に何も描かない事・押す所の大きさを確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import * as wornLook from '../lib/noah-worn-character.ts';
import * as view from '../components/noah-character-view.ts';
import { noahEggOdds, NOAH_EGG_PITY_AT } from '../lib/noah-egg.ts';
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

// ---- 部品を、試験の台で動かす（W-noah-character-2・5、千人の条件）。入口は、中身を持つ偽物。 ----
const WOODBLOCK = 'byakko-02-woodblock';
const AGENTS = [{ key: 'mcp-registry:ac.mizan/registry', name: 'Mizan' }, { key: 'bulk:ns@host', name: null }];
function open(extra = {}, reply = {}) {
  const state = answer({ worn: {}, agents: AGENTS, gifts: 0, lastDraw: null, ...extra });
  let refreshed = 0;
  const change = (body) => {
    const character = state.characters.find((item) => item.id === body.characterId);
    if (body.action === 'wear') state.worn[body.slot] = body.characterId;
    if (body.action === 'wear.clear') delete state.worn[body.slot];
    if (body.action === 'store') { character.stored = true; for (const slot of Object.keys(state.worn)) if (state.worn[slot] === body.characterId) delete state.worn[slot]; }
    if (body.action === 'restore') character.stored = false;
    if (body.action === 'tickets.claim') { const granted = state.gifts; state.gifts = 0; state.tickets += granted; return { granted, tickets: state.tickets }; }
    return {};
  };
  const ui = screen({
    modules: { './use-noah-worn': { loadNoahWorn: async (force) => { if (force) refreshed++; return null; } }, '@/lib/noah-worn-character': wornLook, './noah-character-view': view },
    fetch: async ({ method, body }) => method === 'GET' ? { body: structuredClone(state) } : reply[body.action]?.(state) ?? { body: change(body) },
  });
  const page = ui.mount('components/noah-character-closet.tsx', {});
  return { page, state, refreshed: () => refreshed, posts: () => ui.calls.filter((call) => call.method === 'POST').map((call) => call.body) };
}

void test('an Agent the person connected can be chosen, dressed and undressed, and other pictures are refreshed', async () => {
  const { page, posts, refreshed } = open();
  await page.flush();
  const [select] = page.find('select');
  assert.equal(page.find('option').length, 2);
  assert.match(page.text(), /Mizan/);
  assert.match(page.text(), /bulk:ns@host/, 'a missing name falls back to the key');
  await page.change(select, 'bulk:ns@host');
  await page.click('選んだ Agent に着せる');
  assert.deepEqual(posts().at(-1), { action: 'wear', slot: 'agent:bulk:ns@host', characterId: WOODBLOCK });
  assert.equal(refreshed(), 1);
  assert.match(page.text(), /着ている Agent：bulk:ns@host/);
  await page.click('選んだ Agent から外す');
  assert.deepEqual(posts().at(-1), { action: 'wear.clear', slot: 'agent:bulk:ns@host' });
  assert.doesNotMatch(page.text(), /着ている Agent/);
  await page.click('相棒に着せる');
  assert.match(page.text(), /相棒が着ています/);
  await page.click('相棒から外す');
  assert.deepEqual(posts().at(-1), { action: 'wear.clear', slot: 'companion' });
});

void test('with no connected Agent there is nothing to choose, only the companion', async () => {
  const { page } = open({ agents: [] });
  await page.flush();
  assert.equal(page.find('select').length, 0);
  assert.doesNotMatch(page.text(), /選んだ Agent/);
  assert.match(page.text(), /相棒に着せる/);
});

void test('putting away removes it from the list and says it was taken off; bringing it back shows the same one', async () => {
  const { page, posts } = open({ worn: { companion: WOODBLOCK } });
  await page.flush();
  assert.match(page.text(), /着ている物をしまうと、外れます。/);
  await page.click('しまう');
  assert.deepEqual(posts().at(-1), { action: 'store', characterId: WOODBLOCK });
  assert.match(page.text(), /しまいました。着ていたので、外れました。/);
  assert.match(page.text(), /しまった物（1）/);
  assert.match(page.text(), /全部しまってあります。/);
  assert.doesNotMatch(page.text(), /相棒に着せる/);
  await page.click('戻す');
  assert.deepEqual(posts().at(-1), { action: 'restore', characterId: WOODBLOCK });
  assert.match(page.text(), /相棒に着せる/);
  assert.doesNotMatch(page.text(), /しまった物（/);
});

void test('waiting tickets are claimed once on opening and counted; none waiting sends nothing', async () => {
  const some = open({ gifts: 2 });
  await some.page.flush();
  assert.deepEqual(some.posts(), [{ action: 'tickets.claim' }]);
  assert.match(some.page.text(), /たまご券が2枚届きました。/);
  assert.match(some.page.text(), /たまご券 4枚/);
  const none = open();
  await none.page.flush();
  assert.deepEqual(none.posts(), []);
  const refused = open({ gifts: 1 }, { 'tickets.claim': () => ({ status: 503, body: { error: 'unavailable' } }) });
  await refused.page.flush();
  assert.doesNotMatch(refused.page.text(), /届きました|うまくいきません/);
  await refused.page.click('相棒に着せる');
  assert.equal(refused.posts().at(-1).action, 'wear', 'a refused claim does not block the page');
});

void test('the last egg result is shown again, also when the answer to a draw was lost', async () => {
  const lost = open({}, { 'egg.draw': (state) => { state.lastDraw = { characterId: WOODBLOCK, duplicate: true, at: now }; throw new Error('network'); } });
  await lost.page.flush();
  assert.doesNotMatch(lost.page.text(), /最後にたまごから出た/);
  await lost.page.click('かえす');
  assert.match(lost.page.text(), /うまくいきませんでした/);
  assert.match(lost.page.text(), /最後にたまごから出た：白虎（木版画）（持っていたキャラクター）/);
});

void test('neurons that could not be added are said on the page, and the hour the day changes is written', async () => {
  const { page } = open({}, { 'puzzle.draw': () => ({ body: { piece: 0, duplicate: true, granted: 0, capped: true } }) });
  await page.flush();
  assert.match(page.text(), /日が変わるのは、UTC の 0 時（日本の朝 9 時）です。/);
  await page.click('今日のピース');
  assert.match(page.text(), /ニューロンは増えませんでした。/);
  assert.deepEqual(view.noahClosetNotice('puzzle.draw', 200, { duplicate: true, granted: 5, capped: true }, new Map()),
    { source: '持っていたピースでした。ニューロン{granted}に変わりました。残りは足せませんでした。', values: { granted: 5 } });
});

void test('new answer fields are read safely, and the Agent select is at least 44px', () => {
  const read = view.readNoahCloset(answer({ agents: [{ key: 'a b', name: 'x' }, { key: 'ok:one', name: 3 }, null], gifts: -1, lastDraw: { characterId: 'nobody', duplicate: false, at: 1 } }));
  assert.deepEqual([read.agents, read.gifts, read.lastDraw], [[{ key: 'ok:one', name: null }], 0, null]);
  assert.equal(view.readNoahCloset(answer()).characters.some((character) => character.stored), false);
  const css = source('components/noah-profile.module.css');
  const body = css.slice(css.indexOf('.closetAgent select {')).split('}')[0];
  assert.match(body, /min-height: 44px/);
  assert.match(body, /min-width: 0/);
});

// ---- 出る割合と、引く道（W-noah-character-13。R-noah-character-12） ----
const banner = catalog.banners[0];
const realOdds = (characters = catalog.characters) => [{ bannerId: banner.id, name: banner.name, ...noahEggOdds(banner, characters) }];
/** 折りたたみ（details）の外に見える文。 */
const outside = (page) => page.find('details').reduce((text, node) => text.replace(page.text(node), ''), page.text());

void test('before the hatch button, one line gives the odds and the sure star 3 without opening anything', async () => {
  const { page } = open({ odds: realOdds() });
  await page.flush();
  const [line] = page.nodes().filter((node) => 'data-noah-egg-odds' in node.props);
  assert.equal(page.text(line), `出る割合：★★★ 5% / ★★ 25% / ★ 70% ${NOAH_EGG_PITY_AT + 1}回目までに、必ず★3が出ます。`);
  const shown = outside(page);
  assert.ok(shown.includes(page.text(line)) && shown.indexOf(page.text(line)) < shown.indexOf('かえす'));
  // 折りたたみの中の文も、同じ回数を言う（29 回はずれたら、次の 30 回目が★3）。
  assert.match(page.text(), new RegExp(`★3が${NOAH_EGG_PITY_AT}回続けて出なかったら、次は必ず★3です。`));
  // ★3 が入っていないたまごには、「必ず★3」を書かない。
  const none = open({ odds: realOdds(catalog.characters.filter((character) => character.rarity !== 3)) });
  await none.page.flush();
  assert.doesNotMatch(none.page.text(), /必ず★3/);
  assert.match(none.page.text(), /出る割合：★★ 26\.32% \/ ★ 73\.68%/);
});

void test('the odds list every character of the egg, and add up to 100%', async () => {
  const read = view.readNoahCloset(answer({ odds: realOdds() })).odds[0];
  const total = (rows) => rows.reduce((sum, row) => sum + row.rate, 0);
  assert.ok(Math.abs(total(read.rarities) - 1) < 1e-9 && Math.abs(total(read.characters) - 1) < 1e-9);
  assert.deepEqual(read.characters.map((row) => row.characterId).toSorted((a, b) => a.localeCompare(b)), banner.characters.toSorted((a, b) => a.localeCompare(b)));
  const { page } = open({ odds: realOdds() });
  await page.flush();
  const rows = page.find('li').map((node) => page.text(node));
  for (const row of read.characters) {
    const { name } = catalog.characters.find((character) => character.id === row.characterId);
    assert.ok(rows.some((text) => text.startsWith(name) && text.endsWith(view.noahOddsPercent(row.rate, 'ja'))), name);
  }
});

void test('hatching sends only the ticket draw, adds no puzzle piece, and there is no way to pay with yen', async () => {
  const { page, posts } = open({ odds: realOdds() }, { 'egg.draw': (state) => { state.tickets -= 1; return { body: { characterId: WOODBLOCK, duplicate: false, granted: 0 } }; } });
  await page.flush();
  const held = () => page.find('li').filter((node) => node.props['data-held']).length;
  const before = held();
  assert.equal(before, 2);
  await page.click('かえす');
  assert.deepEqual(posts(), [{ action: 'egg.draw', bannerId: banner.id }]);
  assert.match(page.text(), /たまご券 1枚/);
  assert.equal(held(), before);
  const money = /円|¥|￥|\$|yen|jpy|有料|購入|買う|課金|checkout|purchase/iu;
  for (const node of [...page.find('button'), ...page.find('a'), ...page.find('form')]) assert.doesNotMatch(`${page.text(node)} ${node.props.href ?? ''} ${node.props.action ?? ''}`, money);
  assert.doesNotMatch(page.text(), money);
  assert.doesNotMatch(closet.replaceAll(/\$\{/g, ''), money);
  assert.doesNotMatch(Object.keys(NOAH_CHARACTER_MESSAGES).join('\n'), money);
});

void test('the page says that Silva keeps walking when the look has no walking art', async () => {
  const note = /歩く絵が無い絵柄を相棒に着せた時は、ホームではシルバのまま歩きます。/;
  const { page } = open();
  await page.flush();
  assert.match(outside(page), note);
});
