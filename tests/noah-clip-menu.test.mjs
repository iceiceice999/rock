import assert from 'node:assert/strict';
import test from 'node:test';
import {
  noahClipChapters, noahClipEmbedUrl, noahClipMenu, noahClipParse, noahClipSeconds, noahClipShelfGuess, noahClipStore, noahClipTime,
} from '../lib/noah-clip-menu.ts';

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
