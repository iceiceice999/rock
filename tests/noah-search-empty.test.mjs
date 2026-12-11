// 検索が 0 件の画面（components/noah-search-empty.tsx。docs/noah/spec-250-first-look.md の 3.1・3.6 の 1）。
// 部品を、ブラウザなしの台（tests/fixtures/noah/screen.mjs）で描いて、出る文・押せる物・渡す言葉を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { engineeringEveHref } from '../lib/noah-engineering-eve.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';
import { NOAH_PAIN_DRAFT_KEY, NOAH_PAIN_DRAFT_MAX_CHARS } from '../lib/eve-pain-intake.ts';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';

const FILE = 'components/noah-search-empty.tsx';
const mountEmpty = (props, options = {}) => {
  const ui = screen(options);
  return { ui, page: ui.mount(FILE, props) };
};
const helperLinks = (page) => page.find('a').filter((node) => node.props['data-noah-helper']);
const eveLink = (page) => page.find('a').find((node) => node.props['data-noah-search-eve'] !== undefined);
const painLink = (page) => page.find('a').find((node) => node.props['data-noah-search-pain'] !== undefined);
const readyEvidence = (changes = {}) => ({
  candidates: [{
    id: 'pkg:verified-search',
    evidence: {
      parts: { usable: true },
      jev: { kind: 'type-example', passed: true },
      owner: { scope: 'current-owner' },
      execution: { available: true, place: 'cloud' },
      budget: { within: true, basis: 'free' },
    },
    neededConnections: [],
    ...changes,
  }],
  connected: new Set(),
});

void test('a word that a small agent can answer shows that agent first, by the same reading as the wish entrance', () => {
  for (const [query, id, name] of [['献立', 'menu', 'こんだて'], ['割り勘', 'split', 'わりかん'], ['英語を勉強したい', 'cards', 'たんごカード']]) {
    const { page } = mountEmpty({ query });
    const links = helperLinks(page);
    assert.ok(links.length >= 1 && links.length <= 3, query);
    assert.ok(links.some((link) => link.props['data-noah-helper'] === id), `${query} → ${id}`);
    const link = links.find((item) => item.props['data-noah-helper'] === id);
    assert.equal(link.props.href, `/noah?helper=${id}`);
    assert.match(page.text(link), new RegExp(name));
    assert.equal(page.find('h2', 'すぐ答えられる小さな Agent').length, 1);
    assert.match(page.text(), new RegExp(`「${query}」に合う Agent は、まだありません。`));
  }
});

void test('a word no small agent answers shows no small-agent section, but still offers Eve and the problem entrance', () => {
  const { page } = mountEmpty({ query: 'スイスの商業登記' });
  assert.equal(helperLinks(page).length, 0);
  assert.equal(page.find('h2', 'すぐ答えられる小さな Agent').length, 0);
  assert.ok(eveLink(page));
  assert.ok(painLink(page));
});

void test('zero and near results offer the same local decision without sending or saving words', () => {
  for (const file of [FILE, 'components/noah-search-near.tsx']) {
    const ui = screen();
    const page = ui.mount(file, { query: '旅行の予定を組む' });
    assert.match(page.text(), /作るのに少し待つ/u);
    assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false);
    assert.equal(ui.calls.length, 0);
    assert.ok(eveLink(page));
  }
});

void test('a provider operation with no official endpoint offers private sharing instead of Eve', () => {
  const { ui, page } = mountEmpty({ query: 'Instagram の保存済み投稿を一覧にする' });
  assert.match(page.text(), /できない/u);
  assert.ok(page.find('a').some(node => node.props.href === '/noah/inbox'));
  assert.equal(eveLink(page), undefined);
  assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false);
  assert.equal(ui.calls.length, 0);
});

void test('ready and connect answers are actionable only after the person presses, without adding a request', async () => {
  let readyIds = null;
  const readyUi = screen();
  const readyPage = readyUi.mount(`${FILE}#NoahSearchMakeOffer`, {
    words: '合成の仕事', evidence: readyEvidence(), onReady: (ids) => { readyIds = [...ids]; },
  });
  assert.match(readyPage.text(), /すぐ使える/u);
  assert.equal(readyUi.calls.length, 0);
  await readyPage.click('この Agent を作る');
  assert.deepEqual(readyIds, ['pkg:verified-search']);
  assert.equal(readyUi.calls.length, 0);

  let connectArgs = null;
  const connectUi = screen();
  const connectPage = connectUi.mount(`${FILE}#NoahSearchMakeOffer`, {
    words: '連携が必要な仕事',
    evidence: readyEvidence({ neededConnections: ['drive'] }),
    onConnect: (id, connections) => { connectArgs = [id, [...connections]]; },
  });
  assert.match(connectPage.text(), /つないで作る/u);
  assert.match(connectPage.text(), /drive/u);
  assert.equal(connectUi.calls.length, 0);
  await connectPage.click('必要な連携をつないで作る');
  assert.deepEqual(connectArgs, ['pkg:verified-search', ['drive']]);
  assert.equal(connectUi.calls.length, 0);
});

void test('valid evidence without the established post-click adapter stays fail-closed', () => {
  const page = screen().mount(`${FILE}#NoahSearchMakeOffer`, { words: '候補', evidence: readyEvidence() });
  assert.match(page.text(), /作るのに少し待つ/u);
  assert.equal(page.find('button', 'この Agent を作る').length, 0);
});

void test('with no words (a filter alone gave 0), there is no small-agent section and no Eve button', () => {
  const { page } = mountEmpty({ query: '' });
  assert.match(page.text(), /この条件のAgentはまだありません。/);
  assert.equal(helperLinks(page).length, 0);
  assert.equal(eveLink(page), undefined);
  assert.equal(painLink(page).props.href, '/noah/pain');
  assert.equal(page.find('a').filter((node) => node.props.href === '/noah?collectionSource=noah').length, 1);
  assert.equal(page.find('button', '検索条件をクリア').length, 0);
});

void test('the Eve link carries no typed words in its URL; the words go to Eve only through this tab, when pressed', async () => {
  const query = '毎朝の献立と買い物';
  const { ui, page } = mountEmpty({ query });
  const link = eveLink(page);
  assert.equal(link.props.href, engineeringEveHref('create', 'ja'));
  for (const href of page.find('a').map((node) => String(node.props.href))) {
    assert.ok(!href.includes(query) && !href.includes(encodeURIComponent(query)), href);
    assert.ok(!href.includes(encodeURIComponent('献立')) && !href.includes('献立'), href);
  }
  assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false);
  await page.press(link);
  assert.equal(ui.storage.get(NOAH_WISH_EVE_KEY), `「${query}」に合う Agent を作りたいです。`);
  assert.equal(ui.calls.length, 0, 'nothing is sent out');
});

void test('the problem entrance link hands the words over through this tab only (the same key the problem page reads)', async () => {
  const long = 'あ'.repeat(NOAH_PAIN_DRAFT_MAX_CHARS + 20);
  const { ui, page } = mountEmpty({ query: long });
  await page.press(painLink(page));
  assert.equal(ui.storage.get(NOAH_PAIN_DRAFT_KEY), 'あ'.repeat(NOAH_PAIN_DRAFT_MAX_CHARS));
  assert.equal(NOAH_PAIN_DRAFT_KEY, 'noah-pain-draft-v1');
  // 部品の中の鍵と上限は、lib の物と同じ（部品は、ホームの試験の台に合わせて lib を読まないため、ここで守る）。
  const source = readFileSync(new URL(`../${FILE}`, import.meta.url), 'utf8');
  assert.match(source, new RegExp(`const PAIN_DRAFT_KEY = '${NOAH_PAIN_DRAFT_KEY}';`));
  assert.match(source, new RegExp(`const PAIN_DRAFT_MAX_CHARS = ${NOAH_PAIN_DRAFT_MAX_CHARS};`));
  for (const locale of ['ja', 'en', 'ar']) {
    const { page: other } = mountEmpty({ query: 'x' }, { locale });
    assert.equal(eveLink(other).props.href, engineeringEveHref('create', locale));
  }
});

void test('pressing the problem entrance without words hands nothing over', async () => {
  const { ui, page } = mountEmpty({ query: '   ' });
  await page.press(painLink(page));
  assert.equal(ui.storage.has(NOAH_PAIN_DRAFT_KEY), false);
});

void test('the clear button appears only when the caller passes onClear, and calls it', async () => {
  let cleared = 0;
  const { page } = mountEmpty({ query: '献立', onClear: () => { cleared += 1; } });
  await page.click('検索条件をクリア');
  assert.equal(cleared, 1);
});

void test('outside Japanese, the small agents (Japanese names) are not shown; the other parts are translated', () => {
  const { page } = mountEmpty({ query: '献立' }, { locale: 'en' });
  assert.equal(helperLinks(page).length, 0);
  assert.match(page.text(), /No agent matches “献立” yet\./);
  assert.match(page.text(), /Tell Eve about this problem and build an agent/);
  assert.match(page.text(), /Start from a problem/);
});

void test('every literal message of the empty screen has the five translations', () => {
  const source = ts.createSourceFile(FILE, readFileSync(new URL(`../${FILE}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) found.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(found.length >= 7);
  for (const text of found) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});

void test('the empty screen styles use only theme variables for colour', () => {
  const css = readFileSync(new URL('../components/noah-search-empty.module.css', import.meta.url), 'utf8');
  const outside = css.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/var\(--[\w-]+(?:,\s*#[0-9a-f]{3,8})?\)/giu, '');
  assert.doesNotMatch(outside, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
  assert.match(css, /min-height: 44px/);
});

// 困りごとの画面（components/noah-pain-entrance.tsx）が、渡された言葉を 1 回だけ入力欄に入れ、読んだら消す。
const painModules = {
  '@/lib/eve-pain-intake': painIntake, '@/lib/noah-engineering-eve': engineeringEve, '@/lib/noah-part-cards': partCards,
  '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech,
};
void test('the problem page puts the handed-over words in its field once, then forgets them', async () => {
  const ui = screen({ modules: painModules, storage: { [NOAH_PAIN_DRAFT_KEY]: '  献立を考えるのに毎日15分かかる  ' } });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards: [] });
  await page.flush();
  const [field] = page.nodes().filter((node) => node.type === 'textarea');
  assert.equal(field.props.value, '献立を考えるのに毎日15分かかる');
  assert.equal(ui.storage.has(NOAH_PAIN_DRAFT_KEY), false);
  const again = ui.mount('components/noah-pain-entrance.tsx', { cards: [] });
  await again.flush();
  assert.equal(again.nodes().filter((node) => node.type === 'textarea')[0].props.value, '');
});
