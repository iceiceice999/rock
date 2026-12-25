// 昭和の画面で止めた動画に、表紙の 1 枚目の絵を出す（docs/precedents/rulings/noah-home.md の W-noah-home-9・R-noah-home-11。components/noah-era-still.ts）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNoahStillVideos } from '../components/noah-era-still.ts';

/** 動画の代わり。listeners に、今聞いている合図が入る。 */
function video({ poster = '', readyState = 0, currentTime = 0, paused = false } = {}) {
  const listeners = new Map();
  const element = { poster, readyState, currentTime, paused, pauses: 0, listeners,
    pause() { element.paused = true; element.pauses += 1; },
    addEventListener(type, listener) { listeners.set(type, [...(listeners.get(type) ?? []), listener]); },
    removeEventListener(type, listener) { listeners.set(type, (listeners.get(type) ?? []).filter(item => item !== listener)); },
    // 外す時は、新しい並びに入れ替える（上の removeEventListener）。呼んでいる途中の並びは変わらない。
    fire(type) { for (const listener of listeners.get(type) ?? []) listener(); },
    listening: () => [...listeners.values()].reduce((sum, list) => sum + list.length, 0) };
  return element;
}

void test('絵がもう出ている動画は、止めて、頭へ戻す（1 枚目の絵になる）', () => {
  const videos = createNoahStillVideos();
  for (const poster of ['', 'https://media.test/a.jpg']) {
    const playing = video({ poster, readyState: 4, currentTime: 3.2 });
    videos.hold(playing);
    assert.deepEqual([playing.paused, playing.currentTime, playing.listening()], [true, 0, 0]);
  }
  assert.equal(videos.waiting(), 0);
});

void test('まだ絵が無く、最初の絵（poster）がある動画は、すぐ止める（poster が出たまま。動画は読ませない）', () => {
  const videos = createNoahStillVideos();
  const starting = video({ poster: 'https://media.test/a.jpg', readyState: 0 });
  videos.hold(starting);
  assert.deepEqual([starting.paused, starting.pauses, starting.listening(), videos.waiting()], [true, 1, 0, 0]);
});

void test('まだ絵が無く、poster も無い動画は、すぐには止めない。1 枚目が読めた所で止めて、頭へ戻す', () => {
  const videos = createNoahStillVideos();
  const starting = video({ readyState: 1 });
  videos.hold(starting);
  assert.deepEqual([starting.paused, starting.pauses, videos.waiting()], [false, 0, 1], '今止めると、何も描かれない箱になる');
  // 同じ動画が何回動き出しても、待ちは 1 つ。
  videos.hold(starting);
  videos.hold(starting);
  assert.equal(starting.listening(), 3);
  // 1 枚目が読めた。少し進んでいても、頭へ戻す。
  starting.readyState = 2;
  starting.currentTime = 0.04;
  starting.fire('loadeddata');
  assert.deepEqual([starting.paused, starting.pauses, starting.currentTime, starting.listening(), videos.waiting()], [true, 1, 0, 0, 0]);
  // その後、もう一度動き出したら、すぐ止める（絵は出ている）。
  starting.paused = false;
  starting.currentTime = 1;
  videos.hold(starting);
  assert.deepEqual([starting.paused, starting.pauses, starting.currentTime, starting.listening()], [true, 2, 0, 0]);
});

void test('動いていない動画には、何もしない。読めなかった・中身を外された動画は、待つのをやめる', () => {
  const videos = createNoahStillVideos();
  const idle = video({ readyState: 0, paused: true });
  videos.hold(idle);
  assert.deepEqual([idle.pauses, idle.listening(), videos.waiting()], [0, 0, 0]);
  for (const signal of ['error', 'emptied']) {
    const broken = video({ readyState: 0 });
    videos.hold(broken);
    assert.equal(videos.waiting(), 1, signal);
    broken.fire(signal);
    assert.deepEqual([broken.pauses, broken.listening(), videos.waiting()], [0, 0, 0], signal);
    // 後から読めても、もう止めない（待ちをやめた後）。次に動き出した時に、もう一度止める。
    broken.fire('loadeddata');
    assert.equal(broken.pauses, 0, signal);
  }
  // 頭へ戻せない動画（まだ動かせない）でも、落ちない。
  const stuck = video({ readyState: 3, currentTime: 2 });
  Object.defineProperty(stuck, 'currentTime', { get: () => 2, set() { throw Error('InvalidStateError'); } });
  videos.hold(stuck);
  assert.equal(stuck.paused, true);
});

void test('時代が変わった時・画面を離れる時は、待ちを全部やめる（動画はそのまま動く）。同時にたくさんあっても、1 つずつ扱う', () => {
  const videos = createNoahStillVideos();
  const many = Array.from({ length: 200 }, () => video({ readyState: 0 }));
  for (const item of many) videos.hold(item);
  assert.equal(videos.waiting(), 200);
  many[0].readyState = 2;
  many[0].fire('loadeddata');
  assert.deepEqual([many[0].paused, many[1].paused, videos.waiting()], [true, false, 199]);
  videos.clear();
  assert.equal(videos.waiting(), 0);
  assert.ok(many.every(item => item.listening() === 0));
  many[1].fire('loadeddata');
  assert.equal(many[1].paused, false);
});

void test('昭和の殻は、今までと同じ動画だけを止める（飾りの動画だけ。本人が押して見る動画は止めない）。止め方だけを、1 枚目を出す形にした', () => {
  const source = readFileSync(new URL('../components/noah-era.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(era !== 'showa'\) return;/);
  assert.match(source, /target instanceof HTMLVideoElement && !target\.controls && !!target\.closest\('\[data-era="showa"\]'\)/);
  assert.match(source, /document\.addEventListener\('play', stop, true\);/);
  assert.match(source, /document\.removeEventListener\('play', stop, true\); videos\.clear\(\);/);
  assert.match(source, /videos\.hold\(event\.target\)/);
  assert.match(source, /document\.querySelectorAll\('video'\)\.forEach\(\(video\) => \{ if \(still\(video\)\) videos\.hold\(video\); \}\);/);
  assert.doesNotMatch(source, /\.pause\(\)/, '止め方は components/noah-era-still.ts の 1 か所だけ');
});
