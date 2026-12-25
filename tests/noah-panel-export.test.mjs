// 終わりの 5 秒の動きの保存（lib/noah-panel-export.ts）の試験。決まりは R-eve-work-panels-05・06・09。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  noahPanelExport, noahPanelExportFormats, noahPanelExportPlan, noahPanelGif, noahPanelGifColors, noahPanelLines, saveNoahPanelReel,
} from '../lib/noah-panel-export.ts';
import { noahWorkPanels } from '../lib/noah-work-panels.ts';

const MARK = '目印の成果', COUNT = '777 件', AGENT = { id: 'mcp-registry:secret.example/x', name: '目印の担当' };
const ROLES = ['gather', 'compare', 'explain', 'make', 'remind', 'act'];
const work = (steps, state = 'succeeded') => noahWorkPanels({ state, current: 0, steps: Array.from({ length: steps }, (_, index) => ({ index, kind: 'agent', role: ROLES[index % 6], state: 'succeeded', agent: AGENT })) });
const art = () => [{ d: 'M0 0 H9', fill: 'var(--c)', stroke: '#141414', width: 4, at: [1, 1, 0, 0] }];
const plan = (extra = {}, steps = 2, state = 'succeeded') => { const { panels, final } = work(steps, state); return noahPanelExportPlan(panels, final, { locale: 'ja', art, sign: { title: MARK, count: COUNT }, ...extra }); };
const total = (values) => values.reduce((sum, value) => sum + value, 0);
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };

/** GIF のバイト列を読む（大きさ・こまの遅れ・画素・くり返しの印）。 */
function readGif(bytes) {
  const two = (at) => bytes[at] | bytes[at + 1] << 8, frames = [];
  assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
  let at = 13 + 3 * 2 ** ((bytes[10] & 7) + 1), delay = 0, loops = false;
  const colors = bytes.slice(13, at);
  const blocks = () => { const out = []; while (bytes[at]) { for (let n = 1; n <= bytes[at]; n++) out.push(bytes[at + n]); at += bytes[at] + 1; } at++; return out; };
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) { if (bytes[at + 1] === 0xf9) delay = two(at + 4); else loops = true; at += 2; blocks(); continue; }
    assert.equal(bytes[at], 0x2c);
    const pixels = two(at + 5) * two(at + 7), min = bytes[at + 10];
    at += 10; at++;
    const data = blocks(), out = [];
    let bit = 0, size = min + 1, table = [], before = null, ended = false;
    const reset = () => { table = Array.from({ length: 2 ** min + 2 }, (_, n) => [n]); size = min + 1; before = null; };
    reset();
    while (!ended) {
      let code = 0;
      for (let n = 0; n < size; n++, bit++) { assert.ok(bit >> 3 < data.length, 'データが途中で終わらない'); code |= (data[bit >> 3] >> (bit & 7) & 1) << n; }
      if (code === 2 ** min) { reset(); continue; }
      if (code === 2 ** min + 1) { ended = true; continue; }
      const word = table[code] ?? [...before, before[0]];
      for (const value of word) out.push(value);
      if (before && table.length < 4096) table.push([...before, word[0]]);
      if (table.length === 2 ** size && size < 12) size++;
      before = word;
    }
    assert.equal(out.length, pixels);
    frames.push({ delay, out });
  }
  return { width: two(6), height: two(8), colors, frames, loops };
}

void test('計画に、選んでいない成果の文字と、Agent の名前・id が入らない。選んだ時だけ、40 字までで入る（R-05）', () => {
  for (const withText of [undefined, false, null, 'true', 1]) {
    const text = JSON.stringify(plan({ withText }));
    for (const secret of [MARK, COUNT, AGENT.name, AGENT.id]) assert.ok(!text.includes(secret), `${withText} ${secret}`);
    assert.ok(text.includes('できた！'));
  }
  assert.deepEqual(plan({ withText: true }).sign, { title: MARK, count: COUNT });
  assert.equal(plan({ withText: true, sign: { title: 'あ'.repeat(60) } }).sign.title, 'あ'.repeat(39) + '…');
  assert.ok(!JSON.stringify(plan({ withText: true })).includes(AGENT.name));
  assert.equal(plan({ withText: true }, 2, 'failed').sign, undefined, '止まった仕事には看板が無い');
  assert.equal(plan({ withText: true, sign: null }).sign, undefined);
});

void test('こまの長さの合計は、場面の数にかかわらず、ちょうど 5 秒', () => {
  for (const steps of [0, 1, 2, 3, 4, 5, 6, 7, 60]) {
    const { frames, scenes } = plan({}, steps);
    assert.equal(total(frames.map((frame) => frame.ms)), 5_000, `${steps} 工程`);
    let at = 0;
    for (const frame of frames) { assert.equal(frame.atMs, at); assert.ok(frame.ms >= 20 && frame.ms % 10 === 0); at += frame.ms; }
    assert.equal(total(scenes.map((scene) => scene.ms)), 5_000);
  }
  const { panels } = work(2);
  assert.deepEqual(noahPanelExportPlan(panels, null, { locale: 'ja', art }).scenes, [], '終わっていない仕事は書き出さない');
});

void test('GIF は、読み戻すと同じ画素になり、遅れの合計が 500（5 秒）で、くり返さない', () => {
  const colors = noahPanelGifColors(plan());
  assert.equal(colors.length, 256);
  assert.ok(colors.every((color) => color.length === 3 && color.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)));
  const width = 160, height = 120;
  // 1 色だけの絵と、表があふれて作り直しになる、ばらばらの絵。
  let seed = 7;
  const noisy = Array.from({ length: width * height }, () => { seed = Math.imul(seed, 1103515245) + 12345 >>> 0; return seed >>> 16 & 255; }), flat = Array(width * height).fill(1);
  const rgba = (indexes) => indexes.flatMap((index) => [...colors[index], 255]);
  const color = (index) => colors[index].join();
  const gif = noahPanelGif(width, height, colors), frames = plan().frames;
  frames.forEach((frame, n) => gif.add(rgba(n === 0 ? noisy : flat), frame.ms));
  const read = readGif(gif.end());
  assert.deepEqual([read.width, read.height, read.loops, read.frames.length], [width, height, false, frames.length]);
  assert.equal(total(read.frames.map((frame) => frame.delay)), 500);
  assert.deepEqual(read.frames[0].out.map(color), noisy.map(color));
  assert.deepEqual(read.frames.at(-1).out, flat);
  // 圧縮の終わりが、符号の長さの変わり目に当たる大きさでも壊れない。
  for (let size = 250; size < 262; size++) {
    const one = noahPanelGif(size, 1, colors);
    one.add(rgba(noisy.slice(0, size)), 5_000);
    assert.deepEqual(readGif(one.end()).frames[0].out.map(color), noisy.slice(0, size).map(color));
  }
});

void test('形式は、動画 → GIF → 絵 の順。端末にできない物は飛ばす', () => {
  assert.deepEqual(noahPanelExportFormats({ canvas: true, stream: true, videoType: 'video/mp4' }), ['video', 'gif', 'image']);
  for (const can of [{ canvas: true, stream: false, videoType: 'video/mp4' }, { canvas: true, stream: true }]) assert.deepEqual(noahPanelExportFormats(can), ['gif', 'image']);
  assert.deepEqual(noahPanelExportFormats({ canvas: false, stream: true, videoType: 'video/mp4' }), []);
});

void test('作れない時は次の形式へ落ち、何で保存したかを返す。全部だめでも例外にしない', async () => {
  const run = async (broken, extra = {}) => {
    const saved = [];
    const result = await noahPanelExport(plan(), {
      formats: ['video', 'gif', 'image'], save: (blob, name) => { saved.push(name); },
      make: async (format) => { if (broken[format] === 'throw') throw Error(format); return new Blob(broken[format] === 'empty' ? [] : ['x'], { type: { video: 'video/webm', gif: 'image/gif', image: 'image/png' }[format] }); }, ...extra,
    });
    return [result, saved];
  };
  assert.deepEqual(await run({}), ['video', ['noah-panel.webm']]);
  assert.deepEqual(await run({ video: 'throw' }), ['gif', ['noah-panel.gif']]);
  assert.deepEqual(await run({ video: 'empty', gif: 'throw' }), ['image', ['noah-panel.png']]);
  assert.deepEqual(await run({ video: 'throw', gif: 'throw', image: 'throw' }), [null, []]);
  assert.deepEqual(await run({}, { formats: [] }), [null, []]);
  assert.deepEqual(await run({}, { save: () => { throw Error('save'); } }), [null, []]);
});

void test('2 回同時に呼んでも書き出しは 1 回で、同じ約束が返る。別の所の分は、前の分の後に始まる', async () => {
  const gate = deferred(), made = [], saved = [];
  const makers = (name) => ({ formats: ['gif'], save: () => { saved.push(name); }, make: async () => { made.push(name); await gate.promise; return new Blob(['x']); } });
  const a = {}, b = {};
  const first = saveNoahPanelReel(a, plan(), makers('a')), second = saveNoahPanelReel(a, plan(), makers('a')), other = saveNoahPanelReel(b, plan(), makers('b'));
  assert.equal(first, second);
  assert.notEqual(first, other);
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual(made, ['a']);
  gate.resolve();
  assert.deepEqual(await Promise.all([first, second, other]), ['gif', 'gif', 'gif']);
  assert.deepEqual([made, saved], [['a', 'b'], ['a', 'b']]);
  assert.equal(await saveNoahPanelReel(a, plan(), { ...makers('c'), make: async () => { throw Error('x'); } }), null);
  assert.equal(await saveNoahPanelReel(a, plan(), makers('d')), 'gif', '失敗の後も、もう一度保存できる');
});

void test('端末で描く字にも、選んでいない成果の文字が無い。保存は端末だけで、URL を後で解放する', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const drawn = [], links = [], released = [], blobs = [];
  const ctx = new Proxy({}, { set: () => true, get: (_, name) => name === 'measureText' ? (text) => ({ width: text.length * 16 })
    : name === 'getImageData' ? (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
    : name === 'fillText' || name === 'strokeText' ? (text) => { drawn.push(text); } : () => undefined });
  class HTMLCanvasElement { getContext() { return ctx; } }
  const fakes = {
    HTMLCanvasElement, Path2D: class {}, fetch: () => { throw Error('通信しない'); },
    document: { createElement: (tag) => { if (tag === 'canvas') return new HTMLCanvasElement(); const link = { click() { links.push({ href: link.href, download: link.download }); } }; return link; } },
  };
  const before = Object.fromEntries(Object.keys(fakes).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(fakes)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.mock.method(URL, 'createObjectURL', (blob) => { blobs.push(blob); return 'blob:one'; });
  t.mock.method(URL, 'revokeObjectURL', (url) => { released.push(url); });
  const save = async (withText) => {
    drawn.length = 0;
    let result;
    const done = saveNoahPanelReel({}, plan({ withText })).then((value) => { result = value; });
    for (let n = 0; n < 5_000 && result === undefined; n++) { await new Promise((resolve) => { setImmediate(resolve); }); t.mock.timers.tick(1); }
    await done;
    assert.equal(result, 'gif');
    return drawn.join('');
  };
  try {
    const plain = await save(false);
    for (const secret of [MARK, COUNT, AGENT.name]) assert.ok(!plain.includes(secret));
    assert.ok(plain.includes('できた！'));
    assert.deepEqual(links, [{ href: 'blob:one', download: 'noah-panel.gif' }]);
    const bytes = new Uint8Array(await blobs[0].arrayBuffer());
    assert.equal(total(readGif(bytes).frames.map((frame) => frame.delay)), 500);
    assert.ok(!Buffer.from(bytes).includes(Buffer.from(MARK)));
    const chosen = await save(true);
    assert.ok(chosen.includes(MARK) && chosen.includes(COUNT));
    t.mock.timers.tick(30_000);
    assert.deepEqual(released, ['blob:one', 'blob:one']);
  } finally {
    for (const [name, old] of Object.entries(before)) { if (old) Object.defineProperty(globalThis, name, old); else delete globalThis[name]; }
  }
});

void test('字は幅の中で折り返し、1 字も落とさない', () => {
  const measure = (text) => text.length * 10;
  for (const text of ['Making it easier to understand', 'あ'.repeat(40), 'x'.repeat(35), 'أعمل عليه الآن']) {
    const lines = noahPanelLines(text, 120, measure);
    assert.ok(lines.every((line) => measure(line) <= 120));
    assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''));
  }
  assert.deepEqual(noahPanelLines('', 120, measure), []);
});

void test('書き出しと画面のコードに、通信と外の URL と、お金の言葉が無い（R-06・R-09）', () => {
  for (const file of ['lib/noah-panel-export.ts', 'components/noah-work-panels.tsx']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource|https?:|innerHTML|InnerHTML/u, file);
    assert.doesNotMatch(source, /[¥￥₩€]|\d+ ?円|値段|\$\d/u, file);
  }
});
