// Eye の Spider の見張り（W-noah-eye-6）: いつ数え直すか・いつ止まるか・帯の印に何を出すか。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSpiderWatch, spiderMark, spiderRuns, SPIDER_BEAT_MS, SPIDER_SOON_MS } from '../lib/eye/spider-watch.ts';
import { eyeSpider } from '../lib/eye/noah-parts.ts';
import { EYE_KIT_CSS } from '../lib/eye/kit-css.ts';

/** 作り物の時計と見張り。 */
function setup(state = {}, onCount = () => {}) {
  const now = { open: true, visible: true, still: false, ...state };
  const timers = new Map(), observers = new Set(), log = { counts: 0, moves: [] };
  let clock = 0, id = 0;
  const watch = createSpiderWatch({
    state: () => now,
    count: () => { log.counts++; onCount(); },
    changed: running => { log.moves.push(running); },
    observe: onChange => { const one = { onChange }; observers.add(one); return () => observers.delete(one); },
    setTimer: (run, ms) => { timers.set(++id, { run, at: clock + ms }); return id; },
    clearTimer: key => { timers.delete(key); },
  });
  const pass = ms => {
    const end = clock + ms;
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); clock = next[1].at; next[1].run();
    }
    clock = end;
  };
  const mutate = () => { for (const one of observers) one.onChange(); };
  return { now, timers, observers, log, watch, pass, mutate };
}

void test('欄を閉じている時・タブが裏の時・動きを減らす設定の時は、時計も見張りも立てず、数えない', () => {
  assert.equal(spiderRuns({ open: true, visible: true, still: false }), true);
  for (const state of [{ open: false }, { visible: false }, { still: true }]) {
    const s = setup(state);
    s.watch.sync(); s.pass(SPIDER_BEAT_MS * 3);
    assert.deepEqual([s.watch.running(), s.timers.size, s.observers.size, s.log.counts], [false, 0, 0, 0], JSON.stringify(state));
  }
});

void test('動いている途中で、閉じる・裏に回る・動きを減らすと止まり、戻ると数え直して動く', () => {
  for (const [key, off] of [['open', false], ['visible', false], ['still', true]]) {
    const s = setup();
    s.watch.sync(); s.mutate();
    s.now[key] = off; s.watch.sync();
    assert.deepEqual([s.watch.running(), s.timers.size, s.observers.size], [false, 0, 0], key);
    const before = s.log.counts;
    s.pass(SPIDER_BEAT_MS * 3);
    assert.equal(s.log.counts, before, key);
    s.now[key] = !off; s.watch.sync();
    assert.equal(s.log.counts, before + 1, key);
    assert.deepEqual(s.log.moves, [true, false, true], key);
  }
});

void test('知らせが来ないまま条件が変わっても、次に数える前に止まる', () => {
  const s = setup();
  s.watch.sync(); s.now.open = false; s.pass(SPIDER_BEAT_MS * 2);
  assert.deepEqual([s.log.counts, s.timers.size, s.observers.size], [1, 0, 0]);
});

void test('何も変わらなくても 1 拍ごとに数え、部品が続けて変わった時は、まとめて 1 回だけ数える', () => {
  const s = setup();
  s.watch.sync();
  assert.equal(s.log.counts, 1);
  s.pass(SPIDER_BEAT_MS * 3);
  assert.equal(s.log.counts, 4);
  for (let i = 0; i < 50; i++) s.mutate();
  s.pass(SPIDER_SOON_MS);
  assert.equal(s.log.counts, 5);
  // 変わり続ける頁でも、数え直しが後回しになり続けない。
  for (let i = 0; i < 20; i++) { s.mutate(); s.pass(SPIDER_SOON_MS / 2); }
  assert.ok(s.log.counts >= 10 && s.log.counts <= 16, String(s.log.counts));
});

void test('何回 sync しても、時計と見張りは 1 つずつ。呼ぶ側が数えた時は、重ねて数えない', () => {
  const s = setup();
  s.watch.sync(true);
  assert.equal(s.log.counts, 0);
  for (let i = 0; i < 5; i++) s.watch.sync();
  assert.deepEqual([s.timers.size, s.observers.size, s.log.counts], [1, 1, 0]);
  s.pass(SPIDER_BEAT_MS);
  assert.deepEqual([s.timers.size, s.log.counts], [1, 1]);
});

void test('Eye を閉じると、時計と見張りが片付き、その後は動かない', () => {
  const s = setup();
  s.watch.sync(); s.mutate();
  assert.equal(s.timers.size, 2);
  s.watch.stop(); s.watch.sync(); s.pass(SPIDER_BEAT_MS * 2);
  assert.deepEqual([s.watch.running(), s.timers.size, s.observers.size, s.log.counts], [false, 0, 0, 1]);
});

void test('帯の印: 0 の時は数を出さず静かに動く。増えると数を出し、0 に戻ると消える。止まっている間は動かない', () => {
  assert.deepEqual(spiderMark(0, true), { count: '', moving: true });
  assert.deepEqual(spiderMark(2, true), { count: '2', moving: true });
  assert.deepEqual(spiderMark(0, true), { count: '', moving: true });
  assert.deepEqual(spiderMark(2, false), { count: '2', moving: false });
  assert.match(EYE_KIT_CSS, /\.spmark i:empty\{display:none\}/);
  assert.match(EYE_KIT_CSS, /prefers-reduced-motion:reduce\)\{\.spmark\.run \.lg\{animation:none\}/);
});

void test('問題の数: 切れた絵・画面に出ているのに描かれていない表紙・危ないリンクだけ。まだ読んでいない絵は数えない', () => {
  const origin = 'https://example.test';
  const image = (complete, naturalWidth) => ({ complete, naturalWidth, currentSrc: 'x.png', closest: () => null });
  const cover = (painted, boxes) => ({ dataset: painted ? { painted: 'true' } : {}, getClientRects: () => Array(boxes), closest: () => null });
  const link = href => ({ href, getAttribute: () => href, closest: () => null });
  const page = (images, covers, links) => ({ querySelectorAll: sel => sel === 'img' ? images : sel === 'a[href]' ? links : sel.endsWith(' canvas') ? covers : [] });
  const trouble = doc => eyeSpider(doc, origin).reduce((sum, row) => sum + row[3], 0);
  assert.equal(trouble(page([image(true, 10), image(false, 0)], [cover(true, 1), cover(false, 0)], [link(origin + '/noah'), link('https://other.test/')])), 0);
  assert.equal(trouble(page([image(true, 0)], [cover(false, 1)], [link('javascript:void 0'), link('http://other.test/')])), 4);
});

/** 絵だけの頁を、本物の eyeSpider で数える見張り。 */
function brokenImages() {
  const images = [], shown = [];
  const page = { querySelectorAll: sel => sel === 'img' ? images : [] };
  const s = setup({}, () => { shown.push(spiderMark(eyeSpider(page, 'https://example.test').reduce((sum, row) => sum + row[3], 0), true).count); });
  const add = complete => { const image = { complete, naturalWidth: 0, currentSrc: 'x.png', closest: () => null }; images.push(image); return image; };
  return { s, shown, add };
}

void test('開いている間に切れた絵を 1 つ足すと、30 秒（候補）以内に数が増える。後から切れたと分かった絵も同じ。閉じると止まる', () => {
  const WITHIN_MS = 30_000;
  const { s, shown, add } = brokenImages();
  s.watch.sync();
  assert.equal(shown.at(-1), '');
  add(true); s.mutate(); s.pass(WITHIN_MS);
  assert.equal(shown.at(-1), '1');
  // 足した時はまだ読んでいる途中で、部品の変化の知らせが無いまま切れた絵。
  const late = add(false); s.mutate(); s.pass(SPIDER_SOON_MS);
  assert.equal(shown.at(-1), '1');
  late.complete = true; s.pass(WITHIN_MS - SPIDER_SOON_MS);
  assert.equal(shown.at(-1), '2');
  s.now.open = false; s.watch.sync();
  const before = shown.length;
  add(true); s.mutate(); s.pass(WITHIN_MS * 2);
  assert.deepEqual([shown.length, s.timers.size, s.observers.size], [before, 0, 0]);
});

void test('だれが開いている時も動く: 動く条件は欄・タブ・動きの設定の 3 つだけで、立場も見る人の種類も見ない', () => {
  for (const role of ['none', 'key-approval', 'key-publish', 'owner']) assert.equal(spiderRuns({ open: true, visible: true, still: false, role }), true, role);
  const kit = readFileSync(new URL('../lib/eye/kit.ts', import.meta.url), 'utf8');
  const cut = (from, to) => { const start = kit.indexOf(from), end = kit.indexOf(to, start); assert.ok(start >= 0 && end > start, from); return kit.slice(start, end); };
  const counting = cut('  function spider() {', "  const clip = (text: string");
  assert.match(counting, /state: \(\) => \(\{ open: !\$\('#panel'\)\.hidden, visible: doc\.visibilityState === 'visible', still: calm\.matches \}\)/);
  assert.doesNotMatch(counting, /\brole\b|\bdev\b|A\.dev|options\.(?:audience|publish|key)/);
  // 欄を開く所: 見張りを始める行に、立場の条件が付いていない。Spider の札も、だれにでも出る。
  assert.match(cut('  function panel(tab: string) {', '  const closePanel'), /^ {4}spiderWatch\.sync\(!same\);$/m);
  assert.match(kit, /<button type="button" data-tab="spi" aria-pressed="false" data-s="spider"><\/button>/);
});
