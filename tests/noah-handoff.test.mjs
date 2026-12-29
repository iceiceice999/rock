// 「渡し」と、頁と拡張の間の「知らせ」（task 260。lib/noah-handoff.ts、spec-260 の 7 章）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahWebManifest } from '../app/web-app-manifests.ts';
import { noahInboxDeepText } from '../lib/noah-inbox.ts';
import {
  NOAH_BRIDGE_TAG, NOAH_HANDOFF_KEY, NOAH_HANDOFF_KINDS, NOAH_HANDOFF_MAX, NOAH_HANDOFF_TTL_MS, noahBridgeMessage, noahHandoffPack, noahHandoffParse,
  noahHandoffPath, noahHandoffPut, noahHandoffTake, noahPainNote, noahBridgeTerms, noahHandoffKindOfPath,
} from '../lib/noah-handoff.ts';

const NOW = Date.parse('2026-12-11T03:00:00Z');
/** 偽の置き場（sessionStorage の代わり）。 */
const memory = () => {
  const map = new Map();
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
};
const broken = { getItem() { throw new Error('使えない'); }, setItem() { throw new Error('使えない'); }, removeItem() { throw new Error('使えない'); } };

void test('定数と行き先', () => {
  assert.equal(NOAH_HANDOFF_KEY, 'noah-handoff-v1');
  assert.equal(NOAH_HANDOFF_TTL_MS, 120000);
  assert.deepEqual(Array.from(NOAH_HANDOFF_KINDS), ['deep', 'pain']);
  assert.deepEqual(NOAH_HANDOFF_MAX, { deep: 2000, pain: 1000 });
  assert.equal(noahHandoffPath('deep'), '/noah/pain#deep');
  assert.equal(noahHandoffPath('pain'), '/noah/pain');
  assert.equal(NOAH_BRIDGE_TAG, 'bridge/1');
});

void test('渡し: 置いて読むと 1 回だけ読める。2 回目は null', () => {
  const storage = memory();
  assert.equal(noahHandoffPut(storage, 'deep', '  少子化対策の\n財源  ', NOW), true);
  assert.deepEqual(JSON.parse(storage.map.get(NOAH_HANDOFF_KEY)), { kind: 'deep', text: '少子化対策の 財源', at: NOW });
  assert.equal(noahHandoffTake(storage, 'deep', NOW + 1000), '少子化対策の 財源');
  assert.equal(storage.map.has(NOAH_HANDOFF_KEY), false);
  assert.equal(noahHandoffTake(storage, 'deep', NOW + 1000), null);
});

void test('渡し: 120 秒を過ぎた物・先の時刻の物・種類が違う物・空の文・JSON でない物は渡さない。読んだら種類が違っても消す', () => {
  const pack = (over) => JSON.stringify({ kind: 'deep', text: '少子化', at: NOW, ...over });
  assert.equal(noahHandoffParse(pack({}), 'deep', NOW + NOAH_HANDOFF_TTL_MS), '少子化', 'ちょうど 120 秒は渡す');
  assert.equal(noahHandoffParse(pack({}), 'deep', NOW + NOAH_HANDOFF_TTL_MS + 1), null);
  assert.equal(noahHandoffParse(pack({}), 'deep', NOW - 1), null, '先の時刻');
  assert.equal(noahHandoffParse(pack({}), 'pain', NOW), null, '種類が違う');
  assert.equal(noahHandoffParse(pack({ text: '   ' }), 'deep', NOW), null);
  assert.equal(noahHandoffParse(pack({ text: 42 }), 'deep', NOW), null);
  assert.equal(noahHandoffParse(pack({ at: '1' }), 'deep', NOW), null);
  for (const bad of ['not json', '[]', 'null', '', null, undefined, 3]) assert.equal(noahHandoffParse(bad, 'deep', NOW), null, String(bad));
  assert.equal(noahHandoffParse({ kind: 'deep', text: '直接', at: NOW }, 'deep', NOW), '直接', '中身をそのまま渡してもよい');
  assert.equal(noahHandoffParse(pack({}), 'other', NOW), null);
  const storage = memory();
  noahHandoffPut(storage, 'pain', '困りごと', NOW);
  assert.equal(noahHandoffTake(storage, 'deep', NOW), null);
  assert.equal(storage.map.has(NOAH_HANDOFF_KEY), false, '文を置き場に残さない');
});

void test('渡し: 長すぎる文は、種類の上限で切って渡す', () => {
  const storage = memory();
  noahHandoffPut(storage, 'pain', 'あ'.repeat(5000), NOW);
  assert.equal(noahHandoffTake(storage, 'pain', NOW).length, 1000);
  assert.equal(noahHandoffParse(JSON.stringify({ kind: 'deep', text: '字'.repeat(3000), at: NOW }), 'deep', NOW).length, 2000);
  assert.equal(Array.from(noahHandoffPack('deep', '😀'.repeat(2500), NOW).text).length, 2000);
});

void test('渡し: 空の文・変な種類・変な時刻は作らない。保存先が使えない時は false と null', () => {
  assert.equal(noahHandoffPack('deep', '  ', NOW), null);
  assert.equal(noahHandoffPack('deep', null, NOW), null);
  assert.equal(noahHandoffPack('other', 'x', NOW), null);
  assert.equal(noahHandoffPack('deep', 'x', Number.NaN), null);
  assert.equal(noahHandoffPut(memory(), 'deep', '', NOW), false);
  assert.equal(noahHandoffPut(broken, 'deep', '少子化', NOW), false);
  assert.equal(noahHandoffTake(broken, 'deep', NOW), null);
  assert.equal(noahHandoffPut(null, 'deep', '少子化', NOW), false);
  assert.equal(noahHandoffTake(undefined, 'deep', NOW), null);
});

const msg = (over) => ({ noah: 'bridge/1', ...over });

void test('知らせ: noahBridgeMessage が 5 つの形だけを通し、余分な欄を落とす', () => {
  assert.deepEqual(noahBridgeMessage(msg({ type: 'ready', kind: 'deep', extra: 1 })), { noah: 'bridge/1', type: 'ready', kind: 'deep' });
  assert.deepEqual(noahBridgeMessage(msg({ type: 'extension', version: '0.9.0' })), { noah: 'bridge/1', type: 'extension', version: '0.9.0' });
  assert.deepEqual(noahBridgeMessage(msg({ type: 'handoff', kind: 'pain', text: '困りごと' })), { noah: 'bridge/1', type: 'handoff', kind: 'pain', text: '困りごと' });
  assert.deepEqual(noahBridgeMessage(msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: ['birth rate'] }, url: 'https://evil.example/' })),
    { noah: 'bridge/1', type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: ['birth rate'] } });
  const result = { place: 'arxiv', state: 'empty', used: ['x'], narrowed: false };
  assert.deepEqual(noahBridgeMessage(msg({ type: 'answer', id: 'a-1', result })), { noah: 'bridge/1', type: 'answer', id: 'a-1', result });
  assert.deepEqual(noahBridgeMessage(msg({ type: 'answer', id: 'a-1', result: 'まだ確かめない' })).result, 'まだ確かめない', '結果の形は頁が確かめ直す');
});

void test('知らせ: noah が bridge/1 でない物・知らない type・長すぎる文・場所の id でない物・言葉が配列でない物を断る', () => {
  const rejected = [
    { type: 'ready', kind: 'deep' },
    { noah: 'bridge/2', type: 'ready', kind: 'deep' },
    msg({ type: 'hello' }),
    msg({ type: 'ready', kind: 'other' }),
    msg({ type: 'extension', version: '' }),
    msg({ type: 'extension', version: '<script>' }),
    msg({ type: 'extension', version: 1 }),
    msg({ type: 'handoff', kind: 'deep', text: '' }),
    msg({ type: 'handoff', kind: 'deep', text: '   ' }),
    msg({ type: 'handoff', kind: 'deep', text: 'あ'.repeat(2001) }),
    msg({ type: 'handoff', kind: 'pain', text: 'あ'.repeat(1001) }),
    msg({ type: 'ask', id: 'a-1', place: 'evil', terms: { ja: ['x'], latin: [] } }),
    msg({ type: 'ask', id: 'a-1', place: '__proto__', terms: { ja: ['x'], latin: [] } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: 'x', latin: [] } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: null } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: null }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: Array(9).fill('x') } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: ['x'.repeat(41)] } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: [''] } }),
    msg({ type: 'ask', id: 'a-1', place: 'arxiv', terms: { ja: [], latin: ['https://evil.example/'] } }),
    msg({ type: 'ask', id: 'a 1', place: 'arxiv', terms: { ja: [], latin: [] } }),
    msg({ type: 'ask', id: 'x'.repeat(65), place: 'arxiv', terms: { ja: [], latin: [] } }),
    msg({ type: 'answer', id: '', result: {} }),
    msg({ type: 'answer', id: 'a-1' }),
    null, 'bridge/1', [], 42,
  ];
  for (const value of rejected) assert.equal(noahBridgeMessage(value), null, JSON.stringify(value));
  assert.ok(noahBridgeMessage(msg({ type: 'ask', id: 'x'.repeat(64), place: 'kokkai', terms: { ja: Array(8).fill('少子化'), latin: [] } })), '境目の 64 字・8 個は通す');
  assert.ok(noahBridgeMessage(msg({ type: 'handoff', kind: 'deep', text: 'あ'.repeat(2000) })));
});

void test('「これ不便」の文: 題は 80 字、一言は 200 字まで。一言が空なら null', () => {
  assert.equal(noahPainNote('予約 | 区役所', 'www.city.example.jp', '予約の画面が毎回ログアウトする'), '予約 | 区役所（www.city.example.jp）で: 予約の画面が毎回ログアウトする');
  const long = noahPainNote('題'.repeat(100), 'a.jp', '言'.repeat(300));
  assert.equal(long, `${'題'.repeat(80)}（a.jp）で: ${'言'.repeat(200)}`);
  assert.equal(noahPainNote('題', 'a.jp', '   '), null);
  assert.equal(noahPainNote('題', 'a.jp', null), null);
  assert.equal(noahPainNote('', 'a.jp', '遅い'), 'a.jp で: 遅い'.replace(' ', ''));
  assert.equal(noahPainNote('題', 'bad host/<x>', '遅い'), '題で: 遅い', '読めない host は出さない');
  assert.equal(noahPainNote(null, null, '遅い'), '遅い');
  assert.ok(noahPainNote('題', 'a.jp', '遅い').length <= NOAH_HANDOFF_MAX.pain);
});

void test('拡張の裏側の言葉: noahBridgeTerms は、知らせの ask と同じ決まりで確かめ、決まった欄だけを返す', () => {
  assert.deepEqual(noahBridgeTerms({ ja: ['少子化'], latin: ['birth rate'], url: 'https://evil.example/' }), { ja: ['少子化'], latin: ['birth rate'] });
  assert.deepEqual(noahBridgeTerms({ ja: [], latin: [] }), { ja: [], latin: [] });
  for (const value of [null, [], 'x', { ja: 'x', latin: [] }, { ja: [], latin: null }, { ja: [], latin: Array(9).fill('x') }, { ja: [], latin: ['x'.repeat(41)] }, { ja: [''], latin: [] }, { ja: [], latin: ['https://evil.example/'] }]) {
    assert.equal(noahBridgeTerms(value), null, JSON.stringify(value));
  }
});

void test('同じ頁で資料検索の印を区別し、似た path は断る', () => {
  assert.equal(noahHandoffKindOfPath('/noah/pain', '#deep'), 'deep');
  assert.equal(noahHandoffKindOfPath('/noah/pain', '#deeply'), 'pain');
  assert.equal(noahHandoffKindOfPath('/noah/deep'), null);
  assert.equal(noahHandoffKindOfPath('/noah/pain/', '#deep'), 'deep');
  assert.equal(noahHandoffKindOfPath('/noah/pain'), 'pain');
  assert.equal(noahHandoffKindOfPath('/noah/pain/x'), 'pain');
  for (const value of ['/noah/deeper', '/noah/painful', '/noah', '/', '/noah/preferences', 'noah/deep', '', null, 1]) {
    assert.equal(noahHandoffKindOfPath(value), null, String(value));
  }
});

void test('受け取り箱から渡した文は、奥の入口で 1 回だけ読まれて消える。2,000 字を超えた分は切る', () => {
  const storage = memory();
  const text = noahInboxDeepText({ note: '少子化対策の財源', imageText: '', url: 'https://example.com/a' });
  assert.equal(noahHandoffPut(storage, 'deep', text, NOW), true);
  assert.equal(noahHandoffTake(storage, 'deep', NOW + 1), '少子化対策の財源 https://example.com/a');
  assert.equal(storage.map.size, 0, '置き場に残らない');
  assert.equal(noahHandoffTake(storage, 'deep', NOW + 2), null);
  noahHandoffPut(storage, 'deep', 'あ'.repeat(3000), NOW);
  assert.equal(noahHandoffTake(storage, 'deep', NOW).length, 2000);
  assert.equal(noahHandoffPut(broken, 'deep', text, NOW), false, '置けない端末では、移らずに知らせる');
});

void test('受け取り箱の「奥を見る」は、文を URL に載せず、サーバーへ送らない。共有の受け口は受け取り箱のまま', () => {
  const screen = readFileSync(new URL('../components/noah-inbox.tsx', import.meta.url), 'utf8');
  const body = screen.slice(screen.indexOf('function toDeep('), screen.indexOf('async function updateState('));
  assert.match(body, /noahHandoffPut\(storage, 'deep', text, Date\.now\(\)\)/u);
  assert.match(body, /location\.assign\(noahHandoffPath\('deep'\)\)/u);
  assert.doesNotMatch(body, /fetch|encodeURIComponent|\?/u);
  assert.equal(noahWebManifest().share_target.action, '/api/noah/inbox/share-target');
  assert.deepEqual(noahWebManifest().share_target.params.files[0].accept, ['image/jpeg', 'image/png', 'image/webp']);
});
