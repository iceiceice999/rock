// 仕様書 251 の 1.2: Noah の小さな Agent 12 個を、一覧の中のカードにする。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahWishCastDirectory, NOAH_WISH_SEARCH_WORDS } from '../lib/noah-wish-cast-directory.ts';
import { NOAH_WISH_CAST } from '../lib/noah-wish-cast.ts';
import { NOAH_INSTANT_IDS } from '../lib/noah-wish-instant.ts';
import { NOAH_PIN_TOPIC_LABELS, noahPinShape } from '../lib/noah-pins.ts';
import { selectNoahDirectory } from '../lib/noah-agent-directory.ts';
import { NOAH_HOME_FRONT, noahHomeFrontOrder } from '../lib/noah-home-front.ts';

void test('12 個のカードができ、id・href・topic・中身が、小さな Agent の名簿のとおり', () => {
  const entries = noahWishCastDirectory();
  assert.equal(entries.length, 12);
  assert.deepEqual(entries.map(entry => entry.instant), [...NOAH_INSTANT_IDS]);
  for (const entry of entries) {
    const id = entry.instant, cast = NOAH_WISH_CAST[id], { card } = entry;
    assert.equal(card.id, `noah-wish:${id}`);
    assert.equal(card.href, `/noah?helper=${id}`);
    assert.equal(card.topic, cast.shelf);
    assert.ok(Object.hasOwn(NOAH_PIN_TOPIC_LABELS, card.topic), card.topic);
    assert.equal(card.name, cast.name);
    assert.equal(card.summary, cast.does);
    assert.equal(card.summaryJa, cast.does);
    assert.equal(card.provider, 'Noah');
    assert.equal(card.host, null);
    assert.equal(card.users, 0);
    assert.equal(card.oneTap, true);
    assert.equal(card.external, false);
    assert.equal(card.instant, id);
    assert.equal(card.shape, noahPinShape(card.id));
    assert.deepEqual(card.savedIn, []);
    assert.deepEqual(entry.families, []);
    assert.equal(entry.observedAt, 0);
    assert.equal(entry.searchWords, NOAH_WISH_SEARCH_WORDS[id]);
  }
  assert.equal(entries.find(entry => entry.instant === 'cards').card.topic, 'learn');
  assert.equal(entries.find(entry => entry.instant === 'letter').card.topic, 'work');
});

void test('検索の言葉（漢字と言い換え）で当たり、言葉は画面に出すカードに入らない', () => {
  const entries = noahWishCastDirectory();
  const hit = q => selectNoahDirectory(entries, '', q, 'hot').map(entry => entry.instant);
  assert.deepEqual(hit('献立'), ['menu']);
  assert.deepEqual(hit('割り勘'), ['split']);
  assert.deepEqual(hit('英単語'), ['cards']);
  assert.deepEqual(hit('掃除'), ['clean']);
  assert.deepEqual(hit('カップ麺'), ['timer']);
  for (const entry of entries) assert.ok(!JSON.stringify(entry.card).includes(entry.searchWords));
  // 「接続できる」には残る。「新しく見つかった」と、提供元で絞った時は出ない。
  assert.equal(selectNoahDirectory(entries, 'noah', '', 'hot').length, 12);
  assert.equal(selectNoahDirectory(entries, 'discovered', '', 'hot').length, 0);
  assert.equal(selectNoahDirectory(entries, 'github', '', 'hot').length, 0);
});

void test('先頭の列: 列の順 → 列に無い小さな Agent → 残り。一覧に無い id は飛ばし、同じ id は 1 回だけ', () => {
  assert.equal(new Set(NOAH_HOME_FRONT).size, NOAH_HOME_FRONT.length);
  assert.ok(NOAH_HOME_FRONT.length > 0);
  const front = NOAH_HOME_FRONT.slice(0, 8);
  const rows = [
    { id: 'other-a', instant: false },
    { id: 'noah-wish:timer', instant: true },
    ...[...front].reverse().map(id => ({ id, instant: id.startsWith('noah-wish:') })),
    { id: 'other-b', instant: false },
    { id: 'noah-wish:days', instant: true },
  ];
  const ordered = noahHomeFrontOrder(rows, row => row.id, row => row.instant).map(row => row.id);
  assert.deepEqual(ordered, [...front, 'noah-wish:timer', 'noah-wish:days', 'other-a', 'other-b']);
  // 列にあって一覧に無い物は、飛ばす（空けない）。
  const missing = noahHomeFrontOrder([{ id: front[3], instant: false }, { id: 'other', instant: false }], row => row.id, row => row.instant).map(row => row.id);
  assert.deepEqual(missing, [front[3], 'other']);
});
