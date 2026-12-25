import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOAH_CLIP_HANDOFF_SLOT, NOAH_CLIP_KEY, noahClipEdit, noahClipHandoffOwner, noahClipHandoffRead, noahClipHandoffWrite, noahClipImport, noahClipInboxRead, noahClipInboxSync, noahClipLinkKey, noahClipPlan, noahClipUnread, noahClipVisible,
  noahClipChapters, noahClipEmbedUrl, noahClipMenu, noahClipParse, noahClipSeconds, noahClipShelfGuess, noahClipStore, noahClipTime,
} from '../lib/noah-clip-menu.ts';
import { noahClipKind, noahClipRecipe, noahClipShopping } from '../lib/noah-clip-kinds.ts';
import { createNoahInboxApi } from '../lib/noah-inbox-api.ts';
import { noahInboxKey, noahInboxKeyHash } from '../lib/noah-inbox.ts';
import { NOAH_CLIP_FINDS_PER_DAY, noahClipFindCandidates } from '../lib/noah-clip-finds.ts';
import { NOAH_INBOX_MESSAGES } from '../lib/noah-i18n-inbox.ts';
import { screen } from './fixtures/noah/screen.mjs';

const videoId = 'dQw4w9WgXcQ';
const clip = (id, shelf = '運動', endSec = null) => ({
  id, shelf, provider: 'youtube', videoId, url: 'https://youtu.be/' + videoId, title: id, startSec: 0, endSec,
});
const day = '2026-12-11';

void test('YouTube の URL と時刻を限定し、別の HTTPS はリンクとして扱う', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=' + videoId + '&t=90',
    'https://youtu.be/' + videoId + '?t=1m30s',
    'https://www.youtube.com/shorts/' + videoId + '?start=90',
    'https://www.youtube.com/embed/' + videoId + '?start=90',
    'https://m.youtube.com/watch?v=' + videoId + '&t=90',
  ]) assert.deepEqual(noahClipParse(url), { provider: 'youtube', videoId, startSec: 90 });
  assert.deepEqual(noahClipParse('https://www.youtube.com.example/watch?v=' + videoId), { provider: 'link' });
  assert.deepEqual(noahClipParse('https://www.instagram.com/p/example'), { provider: 'link' });
  for (const url of ['javascript:alert(1)', 'http://youtu.be/' + videoId, 'https://person@youtu.be/' + videoId, 'https://youtu.be/bad']) {
    assert.equal(noahClipParse(url), null, url);
  }
});

void test('章を重複なく時刻順にし、三章以上ある時だけ返す', () => {
  assert.deepEqual(noahClipChapters('1:23:45 続き\n0:00 はじめ\n0:10 二番目\n0:10 同じ\n1:99 形式違い'), [
    { startSec: 0, label: 'はじめ' }, { startSec: 10, label: '二番目' }, { startSec: 5025, label: '続き' },
  ]);
  assert.deepEqual(noahClipChapters('0:00 はじめ\n0:59 次'), []);
  assert.equal(noahClipChapters(Array.from({ length: 101 }, (_, n) => n + ':00 見本').join('\n')).length, 100);
  assert.equal(noahClipTime('0:06'), 6);
  assert.equal(noahClipTime('0:60'), null);
});

void test('題の棚候補と長さの下限は固定', () => {
  assert.equal(noahClipShelfGuess('初心者ヨガ'), '運動');
  assert.equal(noahClipShelfGuess('料理のレシピ'), '料理');
  assert.equal(noahClipShelfGuess('機能の解説'), '学ぶ');
  assert.equal(noahClipShelfGuess('街の風景'), null);
  assert.equal(noahClipSeconds(clip('x')), 180);
  assert.equal(noahClipSeconds(clip('x', '運動', 6)), 6);
  assert.equal(noahClipSeconds(clip('x', '運動', 4)), 0);
});

void test('同じ日は同じ順。二本以上なら、前日に実際に始めた動画を避ける', () => {
  const dates = ['2026-12-09', '2026-12-10', day, '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];
  for (const len of [2, 3, 8]) {
    const clips = Array.from({ length: len }, (_, index) => clip(String(index)));
    const menu = (date) => noahClipMenu(clips, { minutes: 5, day: date, shelf: '運動' });
    assert.deepEqual(menu(day), menu(day));
    const first = dates.map((date) => menu(date).steps[0].clipId);
    for (let index = 1; index < first.length; index += 1) assert.notEqual(first[index], first[index - 1], dates[index]);
  }
});

void test('棚の動画を使い、予算内で最後の動画だけ切る', () => {
  const menu = noahClipMenu([clip('a'), clip('b'), clip('x', '料理')], { minutes: 5, day, shelf: '運動' });
  assert.equal(menu.available, 2);
  assert.equal(menu.used, 2);
  assert.equal(menu.totalSec, 300);
  assert.deepEqual(menu.steps.map((step) => step.seconds), [180, 120]);
  assert.equal(menu.steps[1].endSec, 120);
  const short = noahClipMenu([clip('a'), clip('b')], { minutes: 3.25, day, shelf: '運動' });
  assert.equal(short.totalSec, 180);
  const url = new URL(noahClipEmbedUrl(menu.steps[1]));
  assert.equal(url.hostname, 'www.youtube-nocookie.com');
  assert.equal(url.pathname, '/embed/' + videoId);
  assert.equal(url.searchParams.get('end'), '120');
  assert.equal(noahClipEmbedUrl({ ...menu.steps[1], videoId: '../watch' }), null);
});

void test('保存の版と動画の形を確かめ、古い記録を捨てる', () => {
  assert.deepEqual(noahClipStore.read('{"version":2}', day).clips, []);
  const clips = Array.from({ length: 201 }, (_, n) => clip(String(n)));
  const library = { version: 1, clips: [{ ...clip('bad'), url: 'javascript:alert(1)' }, ...clips], shelves: ['運動', '仕事'], minutes: 10,
    done: [{ day, shelf: '運動' }, { day: '2026-02-01', shelf: '運動' }, { day: '2026-12-31', shelf: '運動' }] };
  const stored = noahClipStore.read(JSON.stringify(library), day);
  assert.equal(stored.clips.length, 199);
  assert.equal(stored.clips[0].id, '0');
  assert.equal(stored.clips.some((row) => row.id === 'bad'), false);
  assert.ok(stored.shelves.includes('仕事'));
  assert.deepEqual(stored.done, [{ day, shelf: '運動' }]);
  assert.deepEqual(noahClipStore.read(noahClipStore.write(stored, day), day), stored);
});

const empty = () => noahClipStore.read(null, day);
const inbox = (url, title = '', note = '', imageText = '') => ({ url, title, note, imageText });
const pass = (items) => noahClipHandoffRead(noahClipHandoffWrite(items));

void test('受け取り箱の 3 件から今日の分ができ、元のリンクが全部残る', () => {
  const items = [
    inbox('https://youtu.be/' + videoId, '朝のストレッチ'),
    inbox('https://www.instagram.com/reel/abc/', 'www.instagram.com', '腹筋。家でやりたい'),
    inbox('https://www.tiktok.com/@sample/video/1', '保存した動画', '', 'スクワット'),
  ];
  const result = noahClipImport(empty(), pass(items));
  const menu = noahClipMenu(result.library.clips, { minutes: 15, day, shelf: '運動' });
  assert.equal(menu.used, 3);
  assert.deepEqual(menu.steps.map((step) => step.url).sort((a, b) => a.localeCompare(b)), items.map((item) => item.url).sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(noahClipStore.read(noahClipStore.write(result.library, day), day), result.library);
  assert.equal(menu.steps.some((step) => 'reps' in step), false, '回数は推測しない');
});

void test('受け取り箱の同じ動画 2 件は 1 つになり、入っている動画は足さない', () => {
  const first = noahClipImport(empty(), pass([
    inbox('https://youtu.be/' + videoId, '', '朝'), inbox('https://www.youtube.com/watch?v=' + videoId + '&t=30', 'ヨガ', '夜'),
    inbox('https://www.instagram.com/p/abc/?igsh=1'), inbox('https://instagram.com/p/abc'),
  ]));
  assert.equal(first.added.length, 2);
  assert.equal(first.merged, 2);
  assert.equal(first.added[0].title, 'ヨガ');
  assert.equal(first.added[0].note, '朝 / 夜');
  const again = noahClipImport(first.library, pass([inbox('https://m.youtube.com/watch?v=' + videoId)]));
  assert.equal(again.added.length, 0);
  assert.equal(again.existing, 1);
  assert.notEqual(noahClipLinkKey('https://example.com/a?id=1'), noahClipLinkKey('https://example.com/a?id=2'));
});

void test('読めないリンクは中身を未確認とし、種目も題も作らない', () => {
  const { added, skipped } = noahClipImport(empty(), [
    inbox('https://www.instagram.com/reel/abc/', 'www.instagram.com'), inbox('', '写真だけ'), inbox('http://example.com/a', '古いリンク'),
  ]);
  assert.equal(skipped, 2);
  assert.equal(added.length, 1);
  assert.equal(noahClipUnread(added[0]), true);
  assert.equal(noahClipUnread(clip('x')), false);
  assert.equal(added[0].shelf, 'あとで見る');
  assert.equal(added[0].title, 'www.instagram.com');
  assert.equal('note' in added[0], false);
  assert.equal(NOAH_INBOX_MESSAGES['中身は未確認'].length, 5);
});

void test('渡す形が違う物は捨て、使えるリンクが無い時は渡さない。200 本を超えない', () => {
  assert.equal(noahClipHandoffWrite([inbox('', '写真だけ'), inbox('javascript:alert(1)')]), null);
  for (const raw of [null, '{', '{"version":2,"items":[]}', '{"version":1,"items":{}}']) assert.deepEqual(noahClipHandoffRead(raw), []);
  assert.deepEqual(noahClipHandoffRead('{"version":1,"items":[null,{"url":3}]}'), [inbox('')]);
  const clips = Array.from({ length: 199 }, (_, n) => clip(String(n)));
  const result = noahClipImport({ ...empty(), clips }, [inbox('https://example.com/a'), inbox('https://example.com/b')]);
  assert.equal(result.library.clips.length, 200);
  assert.equal(result.full, 1);
});

void test('本人が決めた時間と回数は今日の分に入り、保存しても残る。範囲の外は捨てる', () => {
  const library = { ...empty(), clips: [{ ...clip('a', '運動', 45), reps: 12 }, { ...clip('b'), reps: 0 }, { ...clip('c'), reps: 1000 }] };
  const stored = noahClipStore.read(noahClipStore.write(library, day), day);
  assert.deepEqual(stored.clips.map((row) => row.reps), [12, undefined, undefined]);
  const step = noahClipMenu(stored.clips, { minutes: 15, day, shelf: '運動' }).steps.find((row) => row.clipId === 'a');
  assert.equal(step.reps, 12);
  assert.equal(step.seconds, 45);
});

void test('探してきた候補は、理由と元のリンクを持ち、1 日の上限と重なりを守る', () => {
  const find = (n, more = {}) => ({ place: 'web', url: 'https://example.com/' + n, title: '候補 ' + n, reason: '「ストレッチ」で見つけた', ...more });
  const many = noahClipFindCandidates(Array.from({ length: 25 }, (_, n) => find(n)), { inboxUrls: ['https://example.com/0'], usedToday: 0 });
  assert.equal(NOAH_CLIP_FINDS_PER_DAY, 20);
  assert.equal(many.candidates.length, 20);
  assert.equal(many.duplicates, 1);
  assert.equal(many.overLimit, 4);
  assert.equal(many.candidates[0].url, 'https://example.com/1');
  assert.match(many.candidates[0].note, /見つけた理由: 「ストレッチ」で見つけた/u);
  assert.equal(many.candidates[0].source, 'sns:find:web');
  assert.deepEqual(Object.keys(many.candidates[0]).sort(), ['host', 'image', 'imageText', 'note', 'source', 'state', 'title', 'url']);
  const options = (usedToday) => ({ inboxUrls: [], usedToday });
  assert.equal(noahClipFindCandidates([find(1), find(2)], options(19)).candidates.length, 1);
  for (const used of [20, 21, -1, Number.NaN]) assert.equal(noahClipFindCandidates([find(1)], options(used)).candidates.length, 0);
  assert.equal(noahClipFindCandidates([find(1), find(1)], options(0)).duplicates, 1);
  assert.equal(noahClipFindCandidates([find(1, { reason: ' ' }), find(2, { url: 'javascript:alert(1)' })], options(0)).rejected, 2);
});

const row = (id, url, title = '', note = '', more = {}) => ({ id, url, title, note, imageText: '', source: 'share', state: 'new', ...more });
const sync = (library, rows, options = {}) => noahClipInboxSync(library, rows, { owner: 'a', day, ...options });

void test('種類は決まった言葉で分け、使った言葉を返す。強く当たらない時と決められない時は「あとで見る」', () => {
  assert.deepEqual(noahClipKind({ title: '朝のスクワット' }), { kind: '運動', words: ['スクワット'] });
  assert.equal(noahClipKind({ title: '筋トレ飯のレシピ', note: '材料: 鶏むね肉 大さじ1' }).kind, '料理');
  assert.equal(noahClipKind({ title: '京都のカフェ' }).kind, '場所');
  assert.equal(noahClipKind({ title: '保存', imageText: '箱根の温泉' }).kind, '場所');
  assert.equal(noahClipKind({ title: '料理入門' }).kind, '料理');
  for (const title of ['', '東京の夜', '棚の作り方', 'プランクトン', 'ストレッチデニム', 'ヨガと旅行', 'チャレンジのガイダンス', '血の巡り']) {
    assert.deepEqual(noahClipKind({ title }), { kind: 'あとで見る', words: [] }, title);
  }
});

void test('共有した後、何も押さなくても、次に開いた時に今日の分へ入る', async () => {
  const key = noahInboxKey(), hash = await noahInboxKeyHash(key), items = [];
  const store = {
    async available() { return true; },
    async list(owner) { return { items: items.filter((item) => item.ownerId === owner), nextCursor: null }; },
    async consumeKey(value) { return value === hash ? { ownerId: 'owner-a', keyHash: hash } : null; },
    async create(ownerId, input) { const item = { ...input, ownerId, createdAt: 1, revision: 1 }; items.unshift(item); return item; },
  };
  const api = createNoahInboxApi({ store, authenticate: async () => 'owner-a' });
  const shared = await api.shortcut(new Request('https://avoado.si/api/noah/inbox/shortcut', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://www.instagram.com/reel/abc/', title: '10分の筋トレ' }) }));
  assert.equal(shared.status, 200);
  const read = await noahClipInboxRead(async (path) => api.handle(new Request('https://avoado.si' + path)));
  assert.equal(read.status, 'ok');
  // 前からある動画が多くても、その日に入った物は先に出る。
  const library = { ...empty(), clips: Array.from({ length: 20 }, (_, n) => clip(String(n))) };
  const result = noahClipInboxSync(library, read.rows, { owner: read.owner, day });
  const menu = noahClipMenu(result.library.clips, { minutes: 5, day, shelf: '運動' });
  assert.equal(menu.steps[0].url, 'https://www.instagram.com/reel/abc/');
  assert.equal(noahClipUnread(menu.steps[0]), true);
  assert.deepEqual(noahClipStore.read(noahClipStore.write(result.library, day), day), result.library);
});

void test('料理 3 件から、作る順と買う物の一覧ができ、元のリンクが全部残る', () => {
  const rows = [
    row('3', 'https://www.instagram.com/p/c/', '自炊の記録'),
    row('2', 'https://example.com/b', 'カレーのレシピ', '材料：玉ねぎ 2個、カレー粉 大さじ1 作り方：1. 炒める 2. 煮る'),
    row('1', 'https://example.com/a', '肉じゃがの作り方', '材料（2人分）\n・牛肉 200g\n・玉ねぎ 1個\n\n調味料\n・しょうゆ 大さじ2\n作り方\n1. 切る\n2. 煮る\n#料理'),
  ];
  const { library } = sync(empty(), rows);
  const plan = noahClipPlan(library.clips, { day, shelf: '料理' });
  assert.deepEqual(plan.clips.map((item) => item.url), ['https://example.com/a', 'https://example.com/b', 'https://www.instagram.com/p/c/']);
  assert.deepEqual(plan.clips.map((item) => noahClipRecipe(item).steps), [['切る', '煮る'], ['炒める', '煮る'], []]);
  const shopping = noahClipShopping(plan.clips);
  assert.deepEqual(shopping.map((item) => item.name), ['牛肉', '玉ねぎ', 'しょうゆ', 'カレー粉']);
  assert.deepEqual(shopping[1].uses.map((use) => use.amount), ['1個', '2個']);
  assert.equal(noahClipRecipe(plan.clips[2]).from, 'none');
});

void test('材料が分からない料理は、買う物を作らない。題に名前が出た物だけは、一部として出す', () => {
  for (const note of ['', '材料は3つだけ！', '材料: プロフィールから', '材料費が安い', '卵なしで作れる', '材料 3つだけで簡単', '作り方はコメントに']) {
    assert.deepEqual(noahClipRecipe({ title: '絶品レシピ', note }), { from: 'none', ingredients: [], steps: [] }, note);
  }
  assert.deepEqual(noahClipRecipe({ title: '鶏むね肉とブロッコリーの作り置き' }), { from: 'named', ingredients: [{ name: '鶏むね肉', amount: '' }, { name: 'ブロッコリー', amount: '' }], steps: [] });
  assert.deepEqual(noahClipRecipe({ title: '', note: '材料: 鶏もも肉 300g 玉ねぎ1個 塩・こしょう 各少々\n今日もがんばった\n調理時間 30分' }).ingredients,
    [{ name: '鶏もも肉', amount: '300g' }, { name: '玉ねぎ', amount: '1個' }, { name: '塩', amount: '' }, { name: 'こしょう', amount: '各少々' }]);
});

void test('場所は同じ地名を続けて回る順にし、分からない物は「あとで見る」に出す', () => {
  const { library } = sync(empty(), [
    row('4', 'https://example.com/4'), row('3', 'https://example.com/3', '京都の美術館'), row('2', 'https://example.com/2', '箱根の温泉'), row('1', 'https://example.com/1', '京都のカフェ'),
  ]);
  assert.deepEqual(noahClipPlan(library.clips, { day, shelf: '場所' }).clips.map((item) => item.title), ['京都のカフェ', '京都の美術館', '箱根の温泉']);
  assert.deepEqual(noahClipPlan(library.clips, { day, shelf: 'あとで見る' }).clips.map((item) => item.url), ['https://example.com/4']);
  const many = sync(empty(), Array.from({ length: 5 }, (_, n) => row('n' + n, 'https://example.com/n' + n)));
  assert.equal(noahClipPlan(many.library.clips, { day, shelf: 'あとで見る' }).clips.length, 5);
  assert.equal(noahClipPlan(many.library.clips, { day: '2026-12-12', shelf: 'あとで見る' }).clips.length, 3);
});

void test('開くたびに読んでも増えず、本人が外した物は戻らない。共有し直した物は入る', () => {
  const rows = [row('2', 'https://www.instagram.com/p/abc/?igsh=1', 'ヨガ'), row('1', 'https://instagram.com/p/abc', '', '朝')];
  const first = sync(empty(), rows);
  assert.equal(first.added.length, 1);
  assert.equal(first.added[0].note, '朝');
  assert.deepEqual(sync(first.library, rows), { ...first, added: [] });
  const removed = { ...first.library, clips: [] };
  assert.equal(sync(removed, rows).library.clips.length, 0);
  assert.equal(sync(removed, [row('3', 'https://instagram.com/p/abc', 'ヨガ'), ...rows]).added.length, 1);
  // 後から受け取り箱でメモを書くと、写して分け直す。本人が選んだ棚は変えない。
  const plain = sync(empty(), [row('1', 'https://example.com/a')]).library;
  const noted = [row('1', 'https://example.com/a', '', 'レシピ')];
  assert.equal(sync(plain, noted).library.clips[0].shelf, '料理');
  const chosen = { ...plain, clips: plain.clips.map((item) => ({ ...item, shelf: '学ぶ' })) };
  assert.equal(sync(chosen, noted).library.clips[0].shelf, '学ぶ');
});

void test('済んだ物・探してきた候補・リンクの無い物は自動で入れず、別の持ち主の物は残さない', () => {
  const rows = [
    row('1', 'https://example.com/1', '', '', { state: 'done' }), row('2', 'https://example.com/2', '', '', { source: 'sns:find:web' }),
    row('3', '', '写真だけ'), row('4', 'https://example.com/4', 'ヨガ', '秘密のメモ'),
  ];
  const mine = sync({ ...empty(), clips: [clip('own')] }, rows);
  assert.equal(mine.unlinked, 1);
  assert.deepEqual(mine.added.map((item) => item.url), ['https://example.com/4']);
  assert.deepEqual(noahClipVisible(mine.library.clips, false).map((item) => item.id), ['own']);
  const other = sync(mine.library, [], { owner: 'b' });
  assert.deepEqual(other.library.clips.map((item) => item.id), ['own']);
  assert.equal(JSON.stringify(other.library).includes('秘密'), false);
  assert.equal(sync(other.library, rows).added.length, 1);
});

void test('受け取り箱は全部の頁を読み、途中で失敗・持ち主が変わった時は使わない', async () => {
  const pages = (list) => async (path) => list[path.includes('cursor') ? 1 : 0]();
  const page = (id, nextCursor, ownerScope = 'a') => () => Response.json({ items: [row(id, 'https://example.com/' + id)], nextCursor, ownerScope });
  assert.deepEqual((await noahClipInboxRead(pages([page('1', 'c'), page('2', null)]))).rows.map((item) => item.id), ['1', '2']);
  assert.equal((await noahClipInboxRead(pages([page('1', 'c'), page('2', null, 'b')]))).status, 'failed');
  assert.equal((await noahClipInboxRead(pages([page('1', 'c'), () => new Response('', { status: 503 })]))).status, 'failed');
  assert.equal((await noahClipInboxRead(async () => Response.json({}, { status: 401 }))).status, 'signin');
  assert.equal((await noahClipInboxRead(async () => { throw new Error('offline'); })).status, 'failed');
});

void test('入った日の次の日は、同じ物から始めない。空きが足りない時は新しい物から入れる', () => {
  const library = sync({ ...empty(), clips: Array.from({ length: 4 }, (_, n) => clip(String(n))) }, [row('1', 'https://example.com/a', 'ヨガ')]).library;
  const first = (on) => noahClipMenu(library.clips, { minutes: 15, day: on, shelf: '運動' }).steps[0].clipId;
  const starts = [day, '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'].map(first);
  assert.equal(starts[0], library.clips[4].id);
  for (let index = 1; index < starts.length; index += 1) assert.notEqual(starts[index], starts[index - 1]);
  const full = sync({ ...empty(), clips: Array.from({ length: 199 }, (_, n) => clip(String(n))) }, [row('new', 'https://example.com/new'), row('old', 'https://example.com/old')]);
  assert.deepEqual(full.added.map((item) => item.url), ['https://example.com/new']);
  assert.equal(full.full, 1);
});

void test('前の版の棚「そのほか」は「あとで見る」へ移り、本人の棚と動画は減らない', () => {
  const names = Array.from({ length: 8 }, (_, n) => '棚' + n);
  const raw = JSON.stringify({ version: 1, minutes: 15, shelves: ['運動', '料理', '学ぶ', 'そのほか', ...names], clips: [clip('a', 'そのほか'), clip('b', '棚7')], done: [{ day, shelf: 'そのほか' }] });
  const stored = noahClipStore.read(raw, day);
  assert.deepEqual(stored.clips.map((item) => item.shelf), ['あとで見る', '棚7']);
  assert.deepEqual(stored.done, [{ day, shelf: 'あとで見る' }]);
  assert.equal(stored.shelves.includes('そのほか'), false);
});

void test('渡す物は持ち主の印を持つ。印が無い時と違う時は、前からある受け取り箱の物を本人の物と見なさない', () => {
  const secret = inbox('https://example.com/a', '前の人の題', '前の人のメモ');
  assert.equal(noahClipHandoffOwner(noahClipHandoffWrite([secret], 'a')), 'a');
  for (const raw of [null, '{', '[]', '{"version":1,"items":[]}', '{"owner":""}', '{"owner":3}', JSON.stringify({ owner: 'x'.repeat(201) })]) assert.equal(noahClipHandoffOwner(raw), null);
  const own = { ...empty(), clips: [clip('own')] };
  const given = noahClipImport(own, [secret], { owner: 'a' }).library;
  assert.equal(given.owner, 'a');
  const { owner: _owner, ...unmarked } = given;
  for (const library of [given, unmarked]) {
    for (const next of [sync(library, [], { owner: 'b' }).library, noahClipImport(library, [], { owner: 'b' }).library]) {
      assert.deepEqual(next.clips.map((item) => item.id), ['own']);
      assert.equal(JSON.stringify(next).includes('前の人'), false);
    }
  }
  assert.equal(sync(given, []).library.clips.length, 2);
});

void test('時間と回数を変える時は、変えた欄だけを今の保存に当てる', () => {
  const from = clip('yt-' + videoId + '-0-auto'), latest = { ...empty(), clips: [{ ...from, reps: 12, shelf: '学ぶ' }, clip('b')] };
  const { library } = noahClipEdit(latest, from, { shelf: '運動', startSec: 0, endSec: 60, reps: undefined });
  assert.deepEqual([library.clips[0].endSec, library.clips[0].reps, library.clips[0].shelf, library.clips.length], [60, 12, '学ぶ', 2]);
  assert.equal(noahClipEdit({ ...latest, clips: [clip('b')] }, from, { shelf: '運動', startSec: 0, endSec: 60, reps: undefined }).status, 'gone');
  const taken = { ...latest, clips: [...latest.clips, library.clips[0]] };
  assert.equal(noahClipEdit(taken, from, { shelf: '運動', startSec: 0, endSec: 60, reps: undefined }).status, 'same');
});

/** 画面そのもの（components/noah-clip-menu.tsx）を、同じ端末の保存（disk）で開く。 */
async function clipsTab(disk, { reply = () => ({ status: 401 }), storage, full = false } = {}) {
  const listeners = [];
  const modules = Object.fromEntries(await Promise.all(['noah-clip-menu', 'noah-clip-kinds', 'noah-deep-cite'].map(async (name) => ['@/lib/' + name, await import(`../lib/${name}.ts`)])));
  const ui = screen({ modules, storage, now: Date.parse(day + 'T03:00:00Z'), fetch: async (request) => reply(request),
    localStorage: { getItem: (key) => disk.get(key) ?? null, setItem: (key, value) => { if (full) throw new Error('quota'); disk.set(key, value); } },
    document: { hidden: false, addEventListener: (_name, listen) => listeners.push(listen) } });
  const page = ui.mount('components/noah-clip-menu.tsx');
  await page.flush(); await page.tick(1); await page.flush();
  return { page, back: async () => { for (const listen of listeners) listen(); await page.flush(); } };
}
const inboxOf = (owner, items = []) => () => ({ status: 200, body: { items, nextCursor: null, ownerScope: owner } });
const saved = (disk) => noahClipStore.read(disk.get(NOAH_CLIP_KEY) ?? null, day);

void test('画面: A が渡した後に読み込みが失敗し、次に B がサインインしても、A の物は 0 件', async () => {
  const disk = new Map(), storage = { [NOAH_CLIP_HANDOFF_SLOT]: noahClipHandoffWrite([inbox('https://example.com/a', '前の人の題', '前の人のメモ')], 'a') };
  const first = await clipsTab(disk, { storage, reply: () => ({ status: 503 }) });
  assert.doesNotMatch(first.page.text(), /前の人/u);
  assert.equal(saved(disk).owner, 'a');
  const second = await clipsTab(disk, { reply: inboxOf('b') });
  assert.doesNotMatch(second.page.text(), /前の人/u);
  assert.equal(saved(disk).clips.length, 0);
  assert.doesNotMatch(disk.get(NOAH_CLIP_KEY), /前の人/u);
  // 本人が渡した物は、読めた時に出る。
  const mine = await clipsTab(new Map(), { storage, reply: inboxOf('a') });
  assert.match(mine.page.text(), /前の人の題/u);
  // 印の無い物は入れず、理由を出す。
  const unmarked = new Map();
  const none = await clipsTab(unmarked, { storage: { [NOAH_CLIP_HANDOFF_SLOT]: noahClipHandoffWrite([inbox('https://example.com/a', '前の人の題')]) }, reply: inboxOf('b') });
  assert.match(none.page.text(), /だれの受け取り箱の物か分からない/u);
  assert.equal(saved(unmarked).clips.length, 0);
});

void test('画面: 2 つのタブで開いていても、別のタブで変えた時間・回数・外した物が戻らない', async () => {
  const link = (id) => ({ ...clip(id), provider: 'link', videoId: null, url: 'https://example.com/' + id });
  const disk = new Map([[NOAH_CLIP_KEY, noahClipStore.write({ ...empty(), clips: ['a', 'b', 'c'].map(link) }, day)]]);
  const old = await clipsTab(disk, { reply: inboxOf('a') });
  const changed = saved(disk);
  disk.set(NOAH_CLIP_KEY, noahClipStore.write({ ...changed, minutes: 30, clips: changed.clips.filter((item) => item.id !== 'b').map((item) => item.id === 'a' ? { ...item, endSec: 60, reps: 12 } : item) }, day));
  const others = () => saved(disk).clips.map((item) => [item.id, item.endSec, item.reps]);
  // 古い一覧を出したままのタブで、別の物を外す。
  await old.page.press(old.page.find('button', '外す')[2]); await old.page.flush();
  assert.deepEqual(others(), [['a', 60, 12]]);
  assert.equal(saved(disk).minutes, 30);
  disk.set(NOAH_CLIP_KEY, noahClipStore.write({ ...saved(disk), clips: [] }, day));
  await old.back();
  assert.deepEqual(others(), []);
  assert.equal(old.page.find('button', '外す').length, 0, '戻った画面に、今の一覧が出る');
});

void test('画面: 端末に保存できない時は、変えた物を画面の中で持ち続ける', async () => {
  const { page, back } = await clipsTab(new Map(), { full: true });
  await page.change(page.find('input').find((node) => node.props.placeholder === '新しい棚'), '仕事');
  await page.click('足す'); await page.flush();
  await back();
  assert.ok(page.find('option', '仕事').length > 0);
});
