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
import { noahHasMovingCover } from '../lib/noah-pin-video.ts';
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

void test('1. 日本語のホームの既定: 先頭は列の順。列に無い小さな Agent がその次（homeVideos の無い時。ある時は 9 の試験）', async t => {
  const { all } = await api(t);
  // 2026-12-13 の本人決定で、homeVideos=1 の時は、動く表紙のカードが列より前に来る（試験 9）。列の順は、homeVideos の無い時に確かめる。
  for (const query of ['lang=ja']) {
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

void test('8. 動画: すぐ試せない動画のカードと、home: false の動画のカードも前に出る（2026-12-13 の本人決定）', async t => {
  const { get, all } = await api(t);
  for (const query of ['homeVideos=1', 'homeVideos=1&lang=en', 'lang=ja&homeVideos=1']) {
    const page = await get(query);
    // 3 枚とも、先頭に、homeVideos の無い一覧での順のまま。
    const plain = (await all(query.replace(/&?homeVideos=1/, ''))).filter(card => card.name?.startsWith('Video ')).map(key);
    assert.equal(plain.length, 3, query);
    assert.deepEqual(page.items.slice(0, 3).map(key), plain, query);
    assert.ok(page.items.slice(0, 3).every(card => card.homeVideo === true), query);
    assert.equal(page.items.filter(card => card.homeVideo).length, 3, query);
    const items = await all(query);
    const notOneTap = items.find(card => card.name === 'Video not one tap');
    const notHome = items.find(card => card.name === 'Video not home');
    assert.equal(notOneTap.homeVideo, true);
    assert.equal(notHome.homeVideo, true);
    assert.ok(items.indexOf(notOneTap) < 3 && items.indexOf(notHome) < 3);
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
  // 2026-12-13 の本人決定: 購入テストの次は、動く表紙の 3 枚。その次が、先頭の列の 1 枚目。
  assert.ok(page.items.slice(1, 4).every(card => card.homeVideo === true));
  assert.equal(page.items[4].id, FRONT_INSTANTS[0]);
  const visitor = await api(t, { entries });
  const items = await visitor.all('lang=ja&homeVideos=1');
  assert.ok(items.every(card => card.marketplace?.key !== AKIRA_DEMO_PACKAGE));
});

// 2026-12-13 の本人決定「gifの動画がついてるものをメインの一番上に集めて」: ホームの既定では、動く表紙のカードを、全部、一番上に集める。
// 動く表紙 = 作者の表紙が動画か GIF、または作者の表紙が無くてピンの動画がある（カードの絵 NoahPinMotion と同じ見方）。
async function movingDirectory() {
  const entries = await directory();
  const set = (index, card) => { entries[index] = { ...entries[index], card: { ...entries[index].card, ...card } }; };
  const assignedVideo = noahAssignedPinVideos.get(HOME_VIDEO);
  set(3, { name: 'Cover video', marketplace: { kind: 'package', key: 'pkg-3', label: 'パッケージ', cover: { type: 'video/mp4', url: '/c3.mp4' } } });
  set(4, { name: 'Cover gif', marketplace: { kind: 'package', key: 'pkg-4', label: 'パッケージ', cover: { type: 'image/gif', url: '/c4.gif' } } });
  // 作者の止まった表紙がある時は、ピンの動画があっても、画面は表紙だけを見せる。前に出さない。
  set(5, { name: 'Still cover', pinVideo: assignedVideo, marketplace: { kind: 'package', key: 'pkg-5', label: 'パッケージ', cover: { type: 'image/png', url: '/c5.png' } } });
  // 割り当ての表に無い動画（キャラクターの動画など）も、前に出す。
  set(6, { name: 'Video other', pinVideo: { ...assignedVideo, url: '/other.mp4' } });
  return entries;
}
const MOVING = ['Video home', 'Video not home', 'Video not one tap', 'Cover video', 'Cover gif', 'Video other'];

void test('9. 動く表紙のカードは、全部、一番上。どの言葉でも、本人の有無を問わず、2 つの組の中は今の並びのまま', async t => {
  const entries = await movingDirectory();
  for (const owner of [null, 'owner-a']) {
    const { all } = await api(t, { owner, entries });
    for (const lang of ['', 'lang=ja', 'lang=en', 'lang=ko']) {
      const base = lang ? lang + '&' : '';
      for (const extra of ['homeVideos=1', 'homeVideos=1&firstJobs=1']) {
        const query = base + extra;
        const before = await all(lang || 'order=hot');
        const after = await all(query);
        const moving = before.filter(card => MOVING.includes(card.name));
        assert.equal(moving.length, MOVING.length, query);
        // (d) 動く組も、ほかの組も、homeVideos の無い一覧での順のまま。
        assert.deepEqual(after.map(key), [...moving, ...before.filter(card => !MOVING.includes(card.name))].map(key), `${owner} ${query}`);
        // 印は、動く組の全部にだけ付く。
        assert.deepEqual(after.filter(card => card.homeVideo).map(card => card.name), moving.map(card => card.name), `${owner} ${query}`);
        assert.equal(after.find(card => card.name === 'Still cover').homeVideo, undefined);
      }
    }
  }
});

void test('10. ホームの既定でない一覧（検索・分野・接続先・出た順）は、homeVideos=1 があっても、並びも印も変わらない', async t => {
  const { all } = await api(t, { entries: await movingDirectory() });
  for (const lang of ['', 'lang=ja&', 'lang=en&']) {
    for (const view of ['q=documents', 'topic=work', 'source=noah', 'source=discovered', 'order=new']) {
      const plain = await all(lang + view);
      const asked = await all(lang + view + '&homeVideos=1');
      assert.deepEqual(asked.map(key), plain.map(key), lang + view);
      assert.ok(asked.every(card => card.homeVideo === undefined), lang + view);
    }
  }
});

void test('11. 続きの頁: 20 枚ずつで、重なりも抜けも無い（日本語・英語・指定なし、本人の有無）', async t => {
  const entries = await movingDirectory();
  for (const owner of [null, 'owner-a']) {
    const { get, all } = await api(t, { owner, entries });
    for (const query of ['homeVideos=1', 'lang=ja&homeVideos=1', 'lang=en&homeVideos=1']) {
      const first = await get(query);
      assert.equal(first.items.length, 20, query);
      const items = await all(query);
      assert.ok(items.length > 40 || !query.includes('ja'), query);
      assert.equal(items.length, first.total, query);
      assert.equal(new Set(items.map(key)).size, items.length, `no repeat ${query}`);
      const plain = await all(query.replace(/&?homeVideos=1/, '') || 'order=hot');
      const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
      assert.deepEqual(items.map(key).sort(byText), plain.map(key).sort(byText), `no skip ${query}`);
    }
  }
});

void test('動く表紙の見方（noahHasMovingCover）', () => {
  const video = noahAssignedPinVideos.get(HOME_VIDEO);
  assert.equal(noahHasMovingCover({ pinVideo: video }), true);
  assert.equal(noahHasMovingCover({}), false);
  for (const type of ['video/mp4', 'video/webm', 'image/gif']) assert.equal(noahHasMovingCover({ marketplace: { cover: { type, url: '/a' } } }), true, type);
  for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
    assert.equal(noahHasMovingCover({ marketplace: { cover: { type, url: '/a' } } }), false, type);
    assert.equal(noahHasMovingCover({ pinVideo: video, marketplace: { cover: { type, url: '/a' } } }), false, type);
  }
});

void test('公開版とモデルを同じ七つの目的で分類し、続きを含めて各カードは一度だけ出る', async t => {
  const names = { pride:'作品を投稿', greed:'副業を探す', envy:'英会話の練習', wrath:'ストレス相談',
    lust:'恋愛相談', gluttony:'Recipe finder', sloth:'予定を自動化' };
  const entries = await directory();
  const keys = Object.keys(names);
  entries.forEach(({card}, i) => {
    const kind = i % 2 ? 'model' : 'package';
    card.name = names[keys[i % keys.length]] + ' ' + i;
    card.marketplace = {kind, key:'item-' + i, label:'公開'};
  });
  const {raw, all} = await api(t, {entries});
  const combined = await all('lang=en');
  assert.equal(combined.length, entries.length);
  const filtered = [];
  for (const [genre, name] of Object.entries(names)) {
    const cards = await all('lang=en&topic=' + genre);
    assert.deepEqual(new Set(cards.map(c => c.marketplace.kind)), new Set(['model','package']));
    assert.ok(cards.every(c => c.name.startsWith(name)));
    filtered.push(...cards.map(key));
  }
  assert.equal(filtered.length, combined.length);
  assert.deepEqual(new Set(filtered), new Set(combined.map(key)));
  assert.equal((await raw('topic=unknown')).status,400);
});
