// 着せた姿（W-noah-character-1。R-noah-character-02・09）。式と、画面がその式から読んでいる事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { agentCharacterId, noahCharacter } from '../lib/noah-companion.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_COMPANION_SLOT, noahAgentSlot, noahWalkingLook, noahWalkSheet, noahWornCharacter, readNoahWorn } from '../lib/noah-worn-character.ts';
import { screen } from './fixtures/noah/screen.mjs';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const AGENT = 'mcp-registry:ac.mizan/registry';
const OTHER = 'bulk:other@agent.example';
const WORN_URL = '/api/noah/characters?view=worn';
const catalog = JSON.parse(source('data/noah-characters.json')).characters;
const look = ({ id, name, image }) => ({ id, name, image, holder: 'avokado' });
const [first, second] = catalog.map(look);
const answer = (worn = {}, extra = {}) => ({ open: true, worn, canDrawToday: false, ...extra });
const assigned = (id) => `/brand/companions/${id}.png`;

void test('worn first, then the assigned character of the Agent, then the companion; taking it off returns the same picture', () => {
  const at = (slot, worn) => noahWornCharacter(slot, readNoahWorn(answer(worn)), 'mugi');
  const companion = { name: noahCharacter('mugi').name, image: assigned('mugi'), holder: 'avokado', worn: false, characterId: 'mugi' };
  const agentId = agentCharacterId(AGENT);
  const agent = { name: noahCharacter(agentId).name, image: assigned(agentId), holder: 'avokado', worn: false, characterId: agentId };
  assert.deepEqual([at(NOAH_COMPANION_SLOT, {}), at(noahAgentSlot(AGENT), {})], [companion, agent]);

  const worn = { [NOAH_COMPANION_SLOT]: first, [noahAgentSlot(AGENT)]: first };
  const dressed = { name: first.name, image: first.image, holder: 'avokado', worn: true, characterId: null };
  assert.deepEqual([at(NOAH_COMPANION_SLOT, worn), at(noahAgentSlot(AGENT), worn)], [dressed, dressed], 'the same character is the same picture in both places');
  // 相棒に着せても、Agent は変わらない。1 つの Agent に着せても、ほかの Agent は変わらない。
  assert.deepEqual(at(noahAgentSlot(AGENT), { [NOAH_COMPANION_SLOT]: first }), agent);
  assert.equal(at(noahAgentSlot(OTHER), worn).image, assigned(agentCharacterId(OTHER)));
});

void test('what the operator decided comes after the own look and before the assigned character, for Agents only', () => {
  const own = readNoahWorn(answer({ [slot]: first })), decided = { [slot]: second, [NOAH_COMPANION_SLOT]: second };
  assert.equal(noahWornCharacter(slot, own, 'mugi', decided).image, first.image, 'the own look wins');
  // 着せた本人でない人（着せた物が無い・読めない）には、運営者が決めた物が出る。本人の着せた姿は出ない。
  for (const other of [null, readNoahWorn(answer())]) {
    assert.deepEqual(noahWornCharacter(slot, other, 'mugi', decided), { name: second.name, image: second.image, holder: 'avokado', worn: false, characterId: null });
    assert.equal(noahWornCharacter(slot, other, 'mugi').image, assigned(agentId), 'nothing decided: the assigned character');
    assert.equal(noahWornCharacter(NOAH_COMPANION_SLOT, other, 'mugi', decided).image, assigned('mugi'), 'the companion is chosen by the person');
  }
  for (const broken of [{}, { [slot]: null }, { [slot]: { ...second, image: 'https://evil.test/a.webp' } }]) {
    assert.equal(noahWornCharacter(slot, null, 'mugi', broken).image, assigned(agentId));
  }
});

void test('every character in the catalog can be worn', () => {
  for (const character of catalog) {
    assert.equal(noahWornCharacter('companion', readNoahWorn(answer({ companion: look(character) })), 'mugi').image, character.image, character.id);
  }
});

void test('a closed setting, a broken answer or a foreign picture leaves the assigned picture', () => {
  for (const body of [null, undefined, 'x', [], {}, { open: false }, { ...answer({ companion: first }), open: 'true' }, { open: true }, answer(null), answer([])]) {
    assert.equal(readNoahWorn(body), null, JSON.stringify(body));
  }
  assert.equal(noahWornCharacter('companion', null, 'sora').image, assigned('sora'));
  assert.equal(noahWornCharacter(noahAgentSlot(AGENT), null, 'sora').image, assigned(agentCharacterId(AGENT)));
  for (const image of ['https://evil.test/noah/characters/a.webp', '//evil.test/a.webp', '/noah/characters/../a.webp', '/noah/characters/a.webp?x=1', '/brand/a.webp', 'javascript:a', '', 7]) {
    const view = readNoahWorn(answer({ companion: { ...first, image }, [noahAgentSlot(AGENT)]: second }));
    assert.equal(noahWornCharacter('companion', view, 'mugi').image, assigned('mugi'), String(image));
    assert.equal(noahWornCharacter(noahAgentSlot(AGENT), view, 'mugi').image, second.image, 'one bad row does not hide the others');
  }
  for (const broken of [null, 'x', { ...first, name: '' }, { ...first, holder: undefined }]) assert.deepEqual(readNoahWorn(answer({ companion: broken })).worn, {});
  // 物の決まった名前（constructor など）を、着せた物と取り違えない。
  assert.equal(noahWornCharacter('constructor', readNoahWorn(answer()), 'mugi').worn, false);
});

/** 1 つの tab。reply を書き換えると、次に読む答えが変わる。 */
function tab(reply, options = {}) {
  const state = { reply };
  const ui = screen({ ...options, fetch: async ({ url }) => { if (url === WORN_URL) return state.reply; throw Error(url); } });
  return { ui, state, reads: () => ui.calls.length };
}
const PORTRAIT = 'components/noah-companion-portrait.tsx', LINE = 'components/noah-character-line.tsx', FACE = 'components/noah-worn-face.tsx';
const images = (page) => page.find('img').map((node) => node.props.src);
const agentId = agentCharacterId(AGENT), slot = noahAgentSlot(AGENT);

for (const { name, worn } of [{ name: 'before wearing', worn: {} }, { name: 'while worn', worn: { companion: first, [slot]: first } }, { name: 'after taking it off', worn: {} }]) {
  void test(`the companion, the Agent detail line and the family tree agree ${name}, with one read`, async () => {
    const { ui, reads } = tab({ body: answer(worn) });
    const companion = ui.mount(PORTRAIT, { characterId: 'mugi', slot: NOAH_COMPANION_SLOT });
    const line = ui.mount(LINE, { characterId: agentId, slot });
    const face = ui.mount(FACE, { agentKey: AGENT });
    for (const page of [companion, line, face]) await page.flush();
    const dressed = Boolean(worn.companion);
    assert.deepEqual(images(companion), [dressed ? first.image : assigned('mugi')]);
    assert.deepEqual(images(line), [dressed ? first.image : assigned(agentId)]);
    assert.match(line.text(), new RegExp(`${dressed ? first.name : noahCharacter(agentId).name}$`));
    assert.deepEqual(images(face), dressed ? [first.image] : []);
    assert.equal(reads(), 1);
  });
}

void test('closed, signed out, failing and broken answers keep the picture of today', async () => {
  for (const reply of [{ status: 404, body: { error: 'closed' } }, { status: 401, body: {} }, { status: 503, body: answer({ [slot]: first }) }, { body: { ...answer({ [slot]: first }), open: false } }, { body: 'x' }]) {
    const { ui } = tab(reply);
    const line = ui.mount(LINE, { characterId: agentId, slot });
    await line.flush();
    assert.deepEqual(images(line), [assigned(agentId)], JSON.stringify(reply));
  }
});

void test('a picture that cannot be shown falls back to the assigned one everywhere', async () => {
  const { ui } = tab({ body: answer({ companion: second, [slot]: first }) });
  const line = ui.mount(LINE, { characterId: agentId, slot }), face = ui.mount(FACE, { agentKey: AGENT });
  const companion = ui.mount(PORTRAIT, { characterId: 'mugi', slot: NOAH_COMPANION_SLOT });
  for (const page of [line, face, companion]) await page.flush();
  line.find('img')[0].props.onError();
  for (const page of [line, face, companion]) page.render();
  assert.deepEqual([images(line), images(face), images(companion)], [[assigned(agentId)], [], [second.image]]);
});

void test('a signed-out answer is read again once the browser has its owner; other answers are kept', async () => {
  const { ui, state, reads } = tab({ status: 401, body: {} });
  await ui.mount(LINE, { characterId: agentId, slot }).flush();
  state.reply = { body: answer({ [slot]: first }) };
  const later = ui.mount(LINE, { characterId: agentId, slot });
  await later.flush();
  assert.deepEqual([images(later), reads()], [[first.image], 2]);
  await ui.mount(LINE, { characterId: agentId, slot }).flush();
  assert.equal(reads(), 2);
});

void test('nothing is read before the browser is ready, or for a picture without a place to dress', async () => {
  const early = tab({ body: answer({ [slot]: first }) }, { modules: { './noah-browser-ready': { useNoahBrowserReady: () => false } } });
  await early.ui.mount(LINE, { characterId: agentId, slot }).flush();
  const plain = tab({ body: answer({ companion: first }) });
  const page = plain.ui.mount(PORTRAIT, { characterId: 'mugi' });
  await page.flush();
  assert.deepEqual([early.reads(), plain.reads(), images(page)], [0, 0, [assigned('mugi')]]);
});

/** ホームを開いて、歩く物の名前・歩く白虎の絵・Eve の絵を読む。 */
async function walkers(reply, modules) {
  const { ui } = tab(reply, modules ? { modules } : {});
  const home = ui.mount('components/noah-home-mascots.tsx', { eraParam: null, cards: [], loading: false, loadingMore: false });
  await home.tick(1500);
  await home.flush();
  const art = home.nodes().filter((node) => 'data-noah-mascot-art' in node.props);
  return {
    names: home.nodes().map((node) => node.props['data-noah-mascot']).filter(Boolean),
    look: art[0].props['data-noah-walking'], picture: art[0].props.style?.backgroundImage, eve: art[1].props.style, images: images(home),
  };
}
const SILVA = { names: ['byakko', 'eve'], look: undefined, picture: undefined, eve: undefined, images: [] };

void test('a worn character with walking art walks in place of Silva, Eve stays, and taking it off brings Silva back', async () => {
  const pixel = look(catalog.find((character) => character.id === 'byakko-01-pixel'));
  const dressed = { ...SILVA, look: pixel.id, picture: `url(${noahWalkSheet(pixel.id)})` };
  assert.deepEqual(await walkers({ body: answer({ companion: pixel }) }), dressed);
  assert.deepEqual(await walkers({ body: answer() }), SILVA);
  // 閉じた設定・サインインしていない時も、今と同じシルバ。
  for (const reply of [{ status: 404, body: {} }, { status: 401, body: {} }, { body: { open: false } }]) assert.deepEqual(await walkers(reply), SILVA);
  // 歩く絵を足した絵柄は、その絵で歩く。
  const sheetOf = (id) => id === second.id ? '/noah/mascots/new-walk.png' : null;
  const view = readNoahWorn(answer({ companion: second }));
  assert.deepEqual([noahWalkingLook(view, sheetOf), noahWalkingLook(view), noahWalkingLook(null, sheetOf)], [{ id: second.id, sheet: '/noah/mascots/new-walk.png' }, null, null]);
});

void test('a worn character without walking art leaves Silva walking; every named sheet exists in the walking format', async () => {
  const still = catalog.filter((character) => !noahWalkSheet(character.id));
  assert.ok(still.length > 0 && still.length < catalog.length);
  assert.deepEqual(await walkers({ body: answer({ companion: look(still[0]) }) }), SILVA);
  for (const character of still) assert.equal(noahWalkingLook(readNoahWorn(answer({ companion: look(character) }))), null, character.id);
  for (const character of catalog.filter((item) => noahWalkSheet(item.id))) {
    const bytes = readFileSync(new URL(`../public${noahWalkSheet(character.id)}`, import.meta.url));
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [16 * 112, 2 * 108], character.id);
  }
  assert.equal(noahWalkSheet('constructor'), null);
});

void test('six connected Agents, all dressed, do not add a walker or change who walks', async () => {
  const six = Object.fromEntries(Array.from({ length: 6 }, (_, n) => [noahAgentSlot(`bulk:agent-${n}@host.example`), first]));
  assert.deepEqual(await walkers({ body: answer(six) }), SILVA);
  assert.deepEqual((await walkers({ body: answer({ ...six, companion: first }) })).names, ['byakko', 'eve']);
});

void test('the screens read the one function, and the family tree keeps its species faces', () => {
  for (const file of ['noah-companion-portrait', 'noah-character-line', 'noah-work-list']) assert.match(source(`components/${file}.tsx`), /noahWornCharacter\(/, file);
  // 決まった担当を出す所は、どれも着せる所を渡す。
  for (const file of ['noah-detail-template', 'noah-agent-office', 'noah-work-list']) {
    const uses = [...source(`components/${file}.tsx`).matchAll(/characterId=\{agentCharacterId\([^)]*\)\}([^\n]*)/g)];
    assert.ok(uses.length && uses.every((use) => use[1].includes('slot={noahAgentSlot(')), file);
  }
  for (const file of ['noah-companion-profile', 'noah-companion-tutorial', 'noah-registration']) assert.match(source(`components/${file}.tsx`), /slot=\{NOAH_COMPANION_SLOT\}/, file);
  assert.match(source('components/noah-home-mascots.tsx'), /noahWalkingLook\(useNoahWorn\(\)\)/);
  const lineage = source('components/noah-agent-lineage.tsx');
  assert.match(lineage, /<NoahCharacterTile/);
  assert.equal([...lineage.matchAll(/<NoahWornFace /g)].length, 2);
  // 着せた姿を読む入口は、本人の答えだけ。サーバーが描く家系図の顔の束には入れない。
  assert.doesNotMatch(source('lib/noah-lineage-cast.ts'), /worn/i);
  assert.equal(NOAH_MESSAGES['着せた姿：{name}（あなたにだけ見えます）']?.filter((text) => text.includes('{name}')).length, 5);
});
