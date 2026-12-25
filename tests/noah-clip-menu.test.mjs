import assert from 'node:assert/strict';
import test from 'node:test';
import {
  noahClipHandoffRead, noahClipHandoffWrite, noahClipImport, noahClipLinkKey, noahClipUnread,
  noahClipChapters, noahClipEmbedUrl, noahClipMenu, noahClipParse, noahClipSeconds, noahClipShelfGuess, noahClipStore, noahClipTime,
} from '../lib/noah-clip-menu.ts';
import { NOAH_CLIP_FINDS_PER_DAY, noahClipFindCandidates } from '../lib/noah-clip-finds.ts';
import { NOAH_INBOX_MESSAGES } from '../lib/noah-i18n-inbox.ts';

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
  assert.equal(added[0].shelf, 'そのほか');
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
