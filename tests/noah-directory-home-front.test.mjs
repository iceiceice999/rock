// 仕様書 251 の 1 章: 一覧の API に言葉を渡す・小さな Agent を一覧に入れる・先頭の 30 枚・動画の表紙・「紹介」の札。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readNoahDirectory } from '../lib/noah-agent-directory.ts';
import { createNoahDirectoryApi } from '../lib/noah-agent-directory-api.ts';
import { NOAH_HOME_FRONT } from '../lib/noah-home-front.ts';
import { NOAH_INSTANT_IDS } from '../lib/noah-wish-instant.ts';
import { noahAssignedPinVideoLabels, noahAssignedPinVideos, withNoahAssignedPinVideo } from '../lib/noah-assigned-pin-videos.ts';
import { AKIRA_DEMO_PACKAGE } from '../lib/sky-akira-demo.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { world } from './fixtures/noah/connect-world.mjs';

const NOW = Date.UTC(2026, 10, 22);
const collected = (i, extra = {}) => ({
  id: 'github-' + i, source: 'github', name: 'Tool ' + i, summary: 'Works with documents', author: 'maker',
  url: 'https://github.com/a/tool-' + i, sourceUrl: 'https://github.com/a/tool-' + i, observedAt: NOW, expiresAt: NOW + 86_400_000, ...extra,
});
const bucket = records => ({ get: async key => {
  const source = key.split('/').at(-1).replace('.json', '');
  return records[source] ? { json: async () => ({ schema: 'noah-collection/1', source, collectedAt: NOW, items: records[source] }) } : null;
} });
const db = rows => ({ prepare: () => ({ first: async () => null, all: async () => ({ results: rows }) }) });

// 先頭の列の 7 枚目から（小さな Agent ではない物）の id。
const FRONT_PROJECTS = NOAH_HOME_FRONT.filter(id => !id.startsWith('noah-wish:'));
const FRONT_INSTANTS = NOAH_HOME_FRONT.filter(id => id.startsWith('noah-wish:'));
// 動画の割り当ての表で、ホームで前に出してよい行と、出さない行。
const assigned = [...noahAssignedPinVideoLabels];
const HOME_VIDEO = assigned.find(([id, label]) => label.home && !NOAH_HOME_FRONT.includes(id))?.[0] ?? assigned.find(([, label]) => label.home)[0];
const NOT_HOME_VIDEO = assigned.find(([, label]) => !label.home)[0];

/**
 * 30 枚の一覧: 先頭の列の Agent のうち 3 枚（列とは逆の順で、一覧の後ろの方に置く）、動画の付いたカード 3 枚、系列のあるカード 1 枚、パッケージ 1 枚、Space 1 枚、残りは見つかった物。
 */
async function directory() {
  const entries = await readNoahDirectory({ db: db([]), bucket: bucket({ github: Array.from({ length: 30 }, (_, i) => collected(i)) }), now: () => NOW, listed: true });
  const set = (index, change) => { entries[index] = { ...entries[index], ...change, card: { ...entries[index].card, ...change.card } }; };
  // 先頭の列の 3 枚（列の 1・2・3 枚目）を、一覧の 27・28・29 枚目に、逆の順で置く。
  FRONT_PROJECTS.slice(0, 3).forEach((id, n) => set(29 - n, { card: { id, feedbackId: id, name: 'Front ' + n } }));
  // 動画: すぐ試せる（oneTap）・ホームで出してよい / すぐ試せない / ホームで出さない。
  const video = (index, id, oneTap, name) => {
    set(index, { card: { id, feedbackId: id, oneTap, name } });
    entries[index] = { ...entries[index], card: withNoahAssignedPinVideo(entries[index].card) };
  };
  video(20, HOME_VIDEO, true, 'Video home');
  video(21, NOT_HOME_VIDEO, true, 'Video not home');
  const notOneTap = assigned.find(([id, label]) => label.home && id !== HOME_VIDEO)[0];
  video(22, notOneTap, false, 'Video not one tap');
  // 系列のあるカード（Noah の中で頼める）。
  set(10, { families: ['family-10'], card: { id: 'family-10', name: 'Ready 10' } });
  // パッケージ。
  set(11, { card: { name: 'Package 11', marketplace: { kind: 'package', key: 'pkg-11', label: 'パッケージ' } } });
  // Hugging Face の Space（詳細で、Noah の中で開ける）。
  set(12, { card: { name: 'Space 12', href: 'https://huggingface.co/spaces/a/space-12', sources: [{ source: 'huggingface', sourceUrl: 'https://huggingface.co/spaces/a/space-12', author: 'a', observedAt: NOW }] } });
  return entries;
}

async function api(t, { owner = null, entries } = {}) {
  const w = await world(t, []);
  const rows = entries ?? await directory();
  const handler = createNoahDirectoryApi({
    db: w.f.db,
    authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    reviewers: ['reviewer-a'],
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true' }),
    now: () => NOW,
    directory: async () => rows,
  });
  const raw = query => handler(new Request('https://noah.test/api/noah/discover?' + query));
  const get = async query => {
    const response = await raw(query);
    assert.equal(response.status, 200, query);
    return response.json();
  };
  const all = async query => {
    const out = [];
    let page = await get(query);
    out.push(...page.items);
    while (page.nextCursor) { page = await get(query + '&cursor=' + page.nextCursor); out.push(...page.items); }
    return out;
  };
  return { raw, get, all };
}
const key = card => card.feedbackId ?? card.id;

void test('1. 日本語のホームの既定: 先頭は列の順。列に無い小さな Agent がその次。動画の印は付けない', async t => {
  const { all } = await api(t);
  for (const query of ['lang=ja', 'lang=ja&homeVideos=1&firstJobs=1']) {
    const items = await all(query);
    const ids = items.map(key);
    // 列のうち一覧にある物（小さな Agent 6 枚と、置いた 3 枚と、動画の付いたカードのうち列にある物）が、列の順で先頭に。
    const head = NOAH_HOME_FRONT.filter(id => ids.includes(id));
    assert.ok(head.length >= FRONT_INSTANTS.length + 3);
    assert.deepEqual(ids.slice(0, FRONT_INSTANTS.length), FRONT_INSTANTS, query);
    assert.deepEqual(ids.slice(0, head.length), head, query);
    const rest = NOAH_INSTANT_IDS.map(id => `noah-wish:${id}`).filter(id => !FRONT_INSTANTS.includes(id));
    assert.deepEqual(ids.slice(head.length, head.length + rest.length), rest, query);
    // 残りは、元の並び（言葉の指定が無い時の並びから、列の物を抜いた順）。
    const plain = (await all('')).map(key).filter(id => !head.includes(id));
    assert.deepEqual(ids.slice(head.length + rest.length), plain, query);
    assert.equal(items.length, 30 + 12);
    assert.equal(new Set(ids).size, items.length);
    assert.ok(items.every(card => card.homeVideo === undefined), query);
  }
  // 小さな Agent のカードは、押すと /noah?helper=<id> を開く。
  const first = (await all('lang=ja'))[0];
  assert.equal(first.instant, FRONT_INSTANTS[0].slice('noah-wish:'.length));
  assert.equal(first.href, `/noah?helper=${first.instant}`);
});

void test('2. 日本語の検索: 当たった小さな Agent が 1 枚目', async t => {
  const { get } = await api(t);
  for (const [q, name] of [['献立', 'こんだて'], ['割り勘', 'わりかん'], ['英単語', 'たんごカード'], ['掃除', 'そうじ']]) {
    for (const order of ['hot', 'new']) {
      const page = await get(`lang=ja&order=${order}&q=${encodeURIComponent(q)}`);
      assert.equal(page.items[0]?.name, name, `${q} ${order}`);
    }
  }
  // 日本語以外の言葉と、言葉の指定が無い時は、小さな Agent は当たらない。
  for (const lang of ['lang=en&', '']) {
    const page = await get(`${lang}q=${encodeURIComponent('献立')}`);
    assert.ok(page.items.every(card => !card.instant), lang);
  }
});

void test('3. 日本語以外の言葉: 小さな Agent は 1 つも無く、並びは言葉の指定が無い時と同じ', async t => {
  const { all } = await api(t);
  for (const query of ['', 'homeVideos=1', 'order=new', 'topic=work', 'source=noah', 'q=documents']) {
    const plain = (await all(query)).map(key);
    for (const lang of ['en', 'zh-CN', 'ko', 'es', 'ar']) {
      const items = await all(`${query}${query ? '&' : ''}lang=${lang}`);
      assert.ok(items.every(card => !card.instant && !String(card.id).startsWith('noah-wish:')), `${lang} ${query}`);
      assert.deepEqual(items.map(key), plain, `${lang} ${query}`);
    }
  }
});

void test('4. 「接続できる」には小さな Agent が前に。「新しく見つかった」には無い。分野で絞った時も前に。出た順では後ろ', async t => {
  const { all } = await api(t);
  const noah = await all('lang=ja&source=noah');
  assert.deepEqual(noah.slice(0, 12).map(card => card.instant), [...NOAH_INSTANT_IDS]);
  assert.ok(noah.slice(12).every(card => !card.instant));
  assert.ok(noah.some(card => card.name === 'Ready 10'));
  const discovered = await all('lang=ja&source=discovered');
  assert.ok(discovered.length > 0);
  assert.ok(discovered.every(card => !card.instant));
  const learn = await all('lang=ja&topic=learn');
  assert.equal(learn[0].instant, 'cards');
  const newest = await all('lang=ja&order=new');
  assert.equal(newest.length, 42);
  assert.ok(newest.slice(-12).every(card => card.instant), 'order=new keeps instants behind');
  assert.ok(newest.slice(0, 30).every(card => !card.instant));
});

void test('5. 言葉の値が NOAH_LOCALES に無い時は 400', async t => {
  const { raw } = await api(t);
  for (const lang of ['xx', 'JA', 'ja-JP', '']) {
    const response = await raw('lang=' + lang);
    assert.equal(response.status, 400, lang);
  }
});

void test('6. 続きの頁: 日本語で 2 頁目を読める。同じ印を別の言葉で使うと 409', async t => {
  const { raw, get } = await api(t);
  const first = await get('lang=ja');
  assert.ok(first.nextCursor);
  const second = await get('lang=ja&cursor=' + first.nextCursor);
  assert.ok(second.items.length > 0);
  assert.equal(new Set([...first.items, ...second.items].map(key)).size, first.items.length + second.items.length);
  const other = await raw('lang=en&cursor=' + first.nextCursor);
  assert.equal(other.status, 409);
  assert.equal((await other.json()).restart, true);
  // 言葉の指定が無い時の印は、今と同じ（指定の無い頁から、指定の無い続きを読める）。
  const plain = await get('');
  assert.equal((await raw('cursor=' + plain.nextCursor)).status, 200);
  assert.equal((await raw('lang=en&cursor=' + plain.nextCursor)).status, 409);
});

void test('7. 「紹介」の札: 系列の無い見つかった物に付き、系列のある物・小さな Agent・パッケージ・Space には付かない', async t => {
  const { all } = await api(t);
  const items = await all('lang=ja');
  const byName = name => items.find(card => card.name === name);
  assert.equal(byName('Tool 0').introduced, true);
  assert.equal(byName('Ready 10').introduced, undefined);
  assert.equal(byName('Package 11').introduced, undefined);
  assert.equal(byName('Space 12').introduced, undefined);
  assert.ok(items.filter(card => card.instant).every(card => card.introduced === undefined));
  // 言葉の指定が無い時も、同じ条件で付く。
  const plain = await all('');
  assert.equal(plain.find(card => card.name === 'Tool 0').introduced, true);
  assert.equal(plain.find(card => card.name === 'Ready 10').introduced, undefined);
});

void test('8. 動画: 言葉の指定が無い時、すぐ試せない動画のカードと、home: false の動画のカードは前に出ない', async t => {
  const { get, all } = await api(t);
  for (const query of ['homeVideos=1', 'homeVideos=1&lang=en']) {
    const page = await get(query);
    assert.equal(key(page.items[0]), HOME_VIDEO, query);
    assert.equal(page.items[0].homeVideo, true);
    assert.equal(page.items.filter(card => card.homeVideo).length, 1, query);
    const items = await all(query);
    const notOneTap = items.find(card => card.name === 'Video not one tap');
    const notHome = items.find(card => card.name === 'Video not home');
    assert.equal(notOneTap.homeVideo, undefined);
    assert.equal(notHome.homeVideo, undefined);
    assert.ok(items.indexOf(notOneTap) > 0 && items.indexOf(notHome) > 0);
  }
});

void test('動画の表の付け替え: 17 本のまま、相手は重ならない。題は日本語の短い文で、カードに載る', () => {
  assert.equal(noahAssignedPinVideos.size, 17);
  assert.equal(noahAssignedPinVideoLabels.size, 17);
  const withTitle = [...noahAssignedPinVideoLabels].filter(([, label]) => label.titleJa);
  assert.ok(withTitle.length > 0);
  for (const [id, label] of withTitle) {
    assert.equal(label.home, true);
    assert.ok(label.titleJa.length <= 20, label.titleJa);
    const card = withNoahAssignedPinVideo({ id: 'family-x', feedbackId: id });
    assert.equal(card.pinVideoTitleJa, label.titleJa);
    assert.equal(card.pinVideo, noahAssignedPinVideos.get(id));
    // 作者の表紙がある時は、動画も題も付けない。
    const author = { id: 'family-x', feedbackId: id, marketplace: { cover: { url: '/a.png' } } };
    assert.equal(withNoahAssignedPinVideo(author), author);
  }
  // 「Noah の中で頼めない」相手のままの行は、題が無く、ホームで前に出さない。
  const kept = [...noahAssignedPinVideoLabels].filter(([, label]) => !label.home);
  assert.ok(kept.length > 0);
  assert.ok(kept.every(([, label]) => !label.titleJa));
});

void test('審査者の購入テストは、日本語のホームでも 1 枚目', async t => {
  const entries = await directory();
  entries[5] = { ...entries[5], card: { ...entries[5].card, name: '文字整形Agent（購入テスト）', marketplace: { kind: 'package', key: AKIRA_DEMO_PACKAGE, label: 'テスト' } } };
  const reviewer = await api(t, { owner: 'reviewer-a', entries });
  const page = await reviewer.get('lang=ja&homeVideos=1');
  assert.equal(page.items[0].marketplace?.key, AKIRA_DEMO_PACKAGE);
  assert.equal(page.items[1].id, FRONT_INSTANTS[0]);
  const visitor = await api(t, { entries });
  const items = await visitor.all('lang=ja&homeVideos=1');
  assert.ok(items.every(card => card.marketplace?.key !== AKIRA_DEMO_PACKAGE));
});
