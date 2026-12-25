// avokado の入口ページ（design/avokado-entrance/）の、公開の前の検査。
// 決まり: R-noah-entrance-02・03・05・06・07・09、受入の条件 2・3・5・7・9・10。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, symlinkSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { inspect, outsideLoads, readSlots, innerInHtml, innerOf, 決まった文, 種類の一覧 } from '../design/avokado-entrance/check.mjs';
import { setSlot, undoSlot, bundle } from '../design/avokado-entrance/slot.mjs';

const DIR = new URL('../design/avokado-entrance/', import.meta.url).pathname;
const read = (f, dir = DIR) => readFileSync(join(dir, f), 'utf8');
const FILES = ['index.html', 'slots.json', 'motion.json', 'assets.json', 'content-map.json', 'release.json', 'README.md', 'slot.mjs', 'check.mjs'];

function copy() {
  // 本物と同じ深さに置き、リポジトリの画像（../../docs）を同じ道筋で読めるようにする。
  const root = mkdtempSync(join(tmpdir(), 'avokado-entrance-'));
  const d = join(root, 'design', 'avokado-entrance');
  mkdirSync(d, { recursive: true });
  symlinkSync(new URL('../docs', import.meta.url).pathname, join(root, 'docs'));
  for (const f of FILES) cpSync(join(DIR, f), join(d, f));
  return d;
}
/** 仮の部品と「まだ」の動きを全部うめた写しを作る（検査が通る形）。 */
function finished() {
  const d = copy();
  writeFileSync(join(d, 'pic.webp'), 'x');
  mkdirSync(join(d, 'frames'));
  writeFileSync(join(d, 'frames', '0001.webp'), 'x');
  const media = [];
  for (const s of readSlots(d).部品.filter((x) => x.仮)) {
    if (s.種類 === '動画') { setSlot(d, s.番号, 'frames/{n}.webp', { count: 24 }); media.push(s.番号); }
    else if (s.種類 === '画像') { setSlot(d, s.番号, 'pic.webp', { alt: '絵' }); media.push(s.番号); }
    else if (s.種類 === 'ボタン') setSlot(d, s.番号, '連絡する', { href: '#contact' });
    else setSlot(d, s.番号, '本人の文');
  }
  const a = JSON.parse(read('assets.json', d));
  for (const row of a.素材) if (media.includes(row.番号)) row.出どころ = '本人が作った物';
  writeFileSync(join(d, 'assets.json'), JSON.stringify(a));
  const m = JSON.parse(read('motion.json', d));
  m.動き = m.動き.filter((x) => x.状態 === '入れた');
  m.見た物 = { 手本のページ: '見た', 本人の画面収録: '見た', 手本を測った比: '測った' };
  writeFileSync(join(d, 'motion.json'), JSON.stringify(m));
  return d;
}

void test('手本の会社の名前・外の画像・外の書体・外のプログラムが 0（R-05）', () => {
  const r = inspect(DIR);
  assert.deepEqual(r.手本の名前, []);
  assert.deepEqual(r.外の読み込み, []);
  assert.deepEqual(r.無いファイル, []);
  const html = read('index.html');
  assert.equal(/<link\b/i.test(html), false, '外の様式や書体を読む link が無い');
  assert.equal(/<script\b[^>]*\ssrc=/i.test(html), false, '外のプログラムを読む script が無い');
});

void test('外から読み込む物を、形ごとに見つける', () => {
  assert.ok(outsideLoads('<img src="https://example.com/a.png">').length >= 1);
  assert.ok(outsideLoads('<img srcset="a.png 1x, //example.com/b.png 2x">').length >= 1);
  assert.ok(outsideLoads('<style>@font-face{font-family:x;src:url(https://example.com/f.woff2)}</style>').length >= 1);
  assert.ok(outsideLoads('<style>@import "https://example.com/a.css";</style>').length >= 1);
  assert.ok(outsideLoads('<script src="https://example.com/a.js"></script>').length >= 1);
  assert.ok(outsideLoads('<link rel="stylesheet" href="https://example.com/a.css">').length >= 1);
  assert.ok(outsideLoads('<canvas data-frames="https://example.com/{n}.webp"></canvas>').length >= 1);
  assert.equal(outsideLoads('<a href="https://example.com/">外へのリンク</a><img src="../../docs/a.webp" alt="a // b">').length, 0);
  for (const bad of ["<img src='https://example.com/a.png'>", '<img src=https://example.com/a.png>', '<img src = "//example.com/a.png">', '<svg><image href="https://example.com/a.png"/></svg>', '<base href="/x/">', '<style>a{background:image-set("https://example.com/a.png" 1x)}</style>', "<script>var i=new Image();i.src='https://example.com/a.png'</script>", '<a href="#x" ping="https://example.com/p">x</a>']) {
    assert.ok(outsideLoads(bad).length >= 1, bad);
  }
});

void test('決まった 2 つの文があり、載せない 1 文と書かない言葉が無い（R-09）', () => {
  const r = inspect(DIR);
  assert.deepEqual(r.無い決まった文, []);
  assert.deepEqual(r.載せない文, []);
  assert.deepEqual(r.書かない言葉, []);
  const slots = readSlots(DIR).部品;
  for (const w of 決まった文) assert.equal(slots.filter((s) => s.中身 === w).length, 1, `${w} が、部品として 1 個ある`);
  assert.equal(slots[slots.findIndex((s) => s.中身 === 決まった文[0])].節, 'hero', '大きい 1 文は、最初の画面にある');
});

void test('全部の部品に番号があり、表とページが合う（R-02）', () => {
  const r = inspect(DIR);
  assert.deepEqual(r.部品のずれ, []);
  const slots = readSlots(DIR).部品;
  const html = read('index.html');
  assert.ok(slots.length > 100);
  assert.equal(new Set(slots.map((s) => s.番号)).size, slots.length);
  for (const s of slots) {
    assert.ok(種類の一覧.includes(s.種類));
    assert.equal(typeof s.替えた, 'boolean');
    assert.equal(innerInHtml(html, s.番号), innerOf(s));
  }
  assert.equal([...html.matchAll(/data-slot="/g)].length, slots.length);
  assert.equal(read('slots.json').split('\n').filter((l) => l.startsWith('{"番号"')).length, slots.length, '部品 1 個に 1 行');
});

void test('部品 1 個を替えると、表の違いは 1 行だけで、ほかの部品は変わらない。1 つ前へ戻せる（R-02・受入 2）', () => {
  const d = copy();
  try {
    const before = { slots: read('slots.json', d), html: read('index.html', d) };
    const target = readSlots(d).部品.find((s) => s.種類 === '文' && !s.仮).番号;
    setSlot(d, target, '替えた <b>文</b> & 印');
    const a = before.slots.split('\n');
    const b = read('slots.json', d).split('\n');
    assert.equal(a.length, b.length);
    assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
    const html = read('index.html', d);
    assert.equal(innerInHtml(html, target), '替えた &lt;b&gt;文&lt;/b&gt; &amp; 印', '文は、字のまま入る');
    for (const s of readSlots(d).部品) if (s.番号 !== target) assert.equal(innerInHtml(html, s.番号), innerInHtml(before.html, s.番号));
    const strip = (h) => h.replace(new RegExp(`<!--s:${target}-->[\\s\\S]*?<!--/s:${target}-->`), '');
    assert.equal(strip(html), strip(before.html), '番号の外は、1 字も変わらない');
    assert.deepEqual(inspect(d).部品のずれ, []);
    assert.equal(readSlots(d).部品.find((s) => s.番号 === target).替えた, true);
    setSlot(d, target, '2 回目');
    assert.equal(undoSlot(d), target);
    assert.equal(innerInHtml(read('index.html', d), target), '替えた &lt;b&gt;文&lt;/b&gt; &amp; 印');
    undoSlot(d);
    assert.equal(read('slots.json', d), before.slots);
    assert.equal(read('index.html', d), before.html);
    assert.throws(() => undoSlot(d), /戻す物が無い/);
    assert.throws(() => setSlot(d, '999', 'x'), /表に無い/);
  } finally { rmSync(join(d, '..', '..'), { recursive: true, force: true }); }
});

void test('画像の部品に、外の道筋は入らない。空にすると、仮に戻る', () => {
  const d = copy();
  try {
    const img = readSlots(d).部品.find((s) => s.種類 === '画像' && !s.仮).番号;
    assert.throws(() => setSlot(d, img, 'https://example.com/a.png'), /外の道筋/);
    assert.throws(() => setSlot(d, img, '//example.com/a.png'), /外の道筋/);
    setSlot(d, img, '');
    assert.ok(inspect(d).仮の部品.includes(img));
    assert.deepEqual(inspect(d).部品のずれ, []);
    const btn = readSlots(d).部品.find((s) => s.種類 === 'ボタン' && s.仮).番号;
    for (const bad of ['javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'https://example.com/a>b', 'https://example.com/"x']) assert.throws(() => setSlot(d, btn, '押す', { href: bad }), /使えない/, bad);
    const html0 = read('index.html', d);
    setSlot(d, btn, '押す', { href: 'https://example.com/?a=$&b=$1' });
    assert.deepEqual(inspect(d).部品のずれ, [], '$ を含む行き先でも、ページは壊れない');
    assert.match(read('index.html', d), /href="https:\/\/example\.com\/\?a=\$&amp;b=\$1"/);
    undoSlot(d);
    assert.equal(read('index.html', d), html0);
    const txt = readSlots(d).部品.find((s) => s.種類 === '文' && !s.仮).番号;
    setSlot(d, txt, '  ');
    assert.ok(inspect(d).仮の部品.includes(txt), '空の文は、仮になる');
    undoSlot(d);
    mkdirSync(join(d, '.lock'));
    assert.throws(() => setSlot(d, txt, 'x'), /ほかの操作が動いている/);
    assert.throws(() => undoSlot(d), /ほかの操作が動いている/);
    assert.equal(read('index.html', d), html0, '断られた操作は、何も変えない');
    rmSync(join(d, '.lock'), { recursive: true });
    setSlot(d, btn, '押す');
    assert.ok(inspect(d).仮の部品.includes(btn), '行き先が空のボタンは、仮のまま');
  } finally { rmSync(join(d, '..', '..'), { recursive: true, force: true }); }
});

void test('README の項目の表に「まだ入れていない」が 0（R-03・受入 3）', () => {
  assert.deepEqual(inspect(DIR).入れていない項目, []);
  const cm = JSON.parse(read('content-map.json'));
  assert.equal(cm.並び.length, 5);
  assert.ok(cm.項目.length > 50);
  const html = read('index.html');
  const order = ['id="top"', 'id="want"', 'id="why"', 'id="products"', 'id="noah"', 'id="eve"', 'id="esim"', 'id="mii"', 'id="architecture"', 'id="contact"'].map((x) => html.indexOf(x));
  assert.ok(order.every((x) => x > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), '並びは、大きい 1 文 → 何がしたいか → なぜか → 製品 → 声をかける所');
});

void test('動きの表の全部の行に「入れた」か「まだ」が付き、「入れた」行はページに印がある（R-06）', () => {
  const m = JSON.parse(read('motion.json'));
  const html = read('index.html');
  assert.ok(m.動き.length >= 4);
  for (const row of m.動き) {
    assert.ok(['入れた', 'まだ'].includes(row.状態), row.番号);
    for (const k of ['節', 'きっかけ', '変わる物', 'かかる時間', '出どころ', '確かめた所']) assert.ok(row[k], `${row.番号} の ${k}`);
    if (row.状態 === '入れた') assert.ok(html.includes(`data-motion="${row.番号}"`), row.番号);
  }
  for (const p of ['P-20261208-ec20fc', 'P-20261208-29d9ed', 'P-20261208-669f16']) {
    assert.ok(m.動き.some((r) => r.出どころ.includes(p) && r.状態 === '入れた'), `本人が言った動き ${p} が入っている`);
  }
  assert.match(html, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(html, /pointerdown/, '指で使う画面では、押した時の動きに替える');
  assert.match(html, /\.box:hover,\.js \.box\.reveal\.in:hover\{transform:/, '現れた後の箱でも、乗せた時の動きが負けない');
});

void test('スクロールで進む映像は、ページの位置だけからコマを決める。戻れば、映像も戻る（受入 5）', () => {
  const src = read('index.html').match(/\/\*frameAt:start\*\/([\s\S]*?)\/\*frameAt:end\*\//)[1];
  const frameAt = vm.runInNewContext(`${src}; frameAt`);
  const n = 120;
  const down = []; const up = [];
  for (let i = 0; i <= 1000; i++) down.push(frameAt(i / 1000, n));
  for (let i = 1000; i >= 0; i--) up.push(frameAt(i / 1000, n));
  assert.deepEqual(up.toReversed(), down, '同じ位置なら、進む時も戻る時も同じコマ');
  assert.ok(down.every((v, i) => i === 0 || v >= down[i - 1]));
  assert.equal(down[0], 0);
  assert.equal(down.at(-1), n - 1);
  assert.equal(new Set(down).size, n, '全部のコマを通る');
  assert.equal(frameAt(-5, n), 0);
  assert.equal(frameAt(9, n), n - 1);
  assert.equal(frameAt(Number.NaN, n), 0);
  assert.equal(frameAt(0.5, 0), 0);
});

void test('素材の表の全部の行に出どころがあり、作った物は一番低い画質（R-07・受入 7）', () => {
  assert.deepEqual(inspect(DIR).出どころの無い素材, []);
  const a = JSON.parse(read('assets.json'));
  const media = readSlots(DIR).部品.filter((s) => s.種類 === '画像' || s.種類 === '動画');
  assert.equal(a.素材.length, media.length);
  for (const row of a.素材.filter((x) => x.分け === '本人に頼む物')) {
    for (const k of ['何を映すか', '縦横の比', '長さ', '動きの向き', '貼れる指示の文']) assert.ok(row[k], `${row.番号} の ${k}`);
  }
  for (const row of a.素材.filter((x) => x.分け === '新しく作る物')) assert.equal(row.画質, '一番低い');
});

void test('見た人の情報を集めない。保存先もログインも持たない', () => {
  assert.deepEqual(inspect(DIR).集める呼び出し, []);
});

void test('仮の部品か「まだ」の動きが残っている間、見せる範囲は本人だけ（受入 10）', () => {
  const r = inspect(DIR);
  const rel = JSON.parse(read('release.json'));
  assert.ok(rel.選べる物.includes(rel.見せる範囲));
  if (!r.公開してよい) {
    assert.equal(rel.見せる範囲, '本人だけ');
    assert.match(read('index.html'), /<html lang="ja" data-stage="下書き">/);
    assert.throws(() => bundle(DIR, '公開'), /下書きの版しか作れない/);
  }
});

void test('検査は、全部がそろった時だけ通り、1 つでも欠けると通らない（受入 9）', () => {
  const d = finished();
  try {
    const ok = inspect(d);
    assert.equal(ok.公開してよい, true, JSON.stringify(ok));
    assert.throws(() => bundle(d, '公開'), /見せる範囲が「本人だけ」/, '検査が通っても、範囲を変えるのは本人');
    assert.throws(() => bundle(d, '下書き'), /映像のコマ/, 'コマを中へ入れられない間は、黙って欠けた物を作らない');
    const one = bundle(DIR, '下書き');
    assert.equal(/<(img|source)\b[^>]*\s(src|srcset)="(?!data:)/.test(one), false, '1 枚にした物は、画像を中に持つ');
    assert.deepEqual(outsideLoads(one), []);
    const html = read('index.html', d);
    const cases = {
      手本の名前: () => writeFileSync(join(d, 'index.html'), html.replace('</main>', '<p>MacBook</p></main>')),
      外の読み込み: () => writeFileSync(join(d, 'index.html'), html.replace('</main>', '<img src="https://example.com/a.png"></main>')),
      載せない文: () => writeFileSync(join(d, 'index.html'), html.replace('</main>', '<p>2026年8月に、2人で始めた会社です。</p></main>')),
      書かない言葉: () => writeFileSync(join(d, 'index.html'), html.replace('</main>', '<p>データ無制限</p></main>')),
      無い決まった文: () => writeFileSync(join(d, 'index.html'), html.replace('1日15時間', '1日8時間')),
      集める呼び出し: () => writeFileSync(join(d, 'index.html'), html.replace('</script>', 'localStorage.setItem("a","b");</script>')),
      部品のずれ: () => writeFileSync(join(d, 'index.html'), html.replace('<!--s:006-->', '<!--s:006-->手で足した字')),
    };
    for (const w of ['APPLE', 'Macbook', 'ＭａｃＢｏｏｋ', 'マックブック']) {
      writeFileSync(join(d, 'index.html'), html.replace('</main>', `<p>${w}</p></main>`));
      assert.ok(inspect(d).手本の名前.length > 0, w);
    }
    for (const [name, breakIt] of Object.entries(cases)) {
      breakIt();
      const r = inspect(d);
      assert.equal(r.公開してよい, false, name);
      assert.ok(r[name].length > 0, name);
      writeFileSync(join(d, 'index.html'), html);
    }
    const m = JSON.parse(read('motion.json', d));
    m.動き.push({ 番号: 'M99', 名前: '足りない動き', 状態: 'まだ' });
    writeFileSync(join(d, 'motion.json'), JSON.stringify(m));
    assert.equal(inspect(d).公開してよい, false);
    assert.equal(inspect(d).まだの動き.length, 1);
    // 完成していない物を、形だけ整えても通さない。
    writeFileSync(join(d, 'motion.json'), JSON.stringify({ ...m, 動き: [] }));
    assert.ok(inspect(d).まだの動き.includes('動きの表が空'));
    writeFileSync(join(d, 'motion.json'), JSON.stringify({ ...m, 動き: m.動き.slice(0, -1), 見た物: { ...m.見た物, 本人の画面収録: 'まだ見ていない' } }));
    assert.deepEqual(inspect(d).見ていない手本, ['本人の画面収録']);
    writeFileSync(join(d, 'motion.json'), JSON.stringify({ ...m, 動き: m.動き.slice(0, -1) }));
    assert.equal(inspect(d).公開してよい, true);
    rmSync(join(d, 'pic.webp'));
    assert.ok(inspect(d).部品のずれ.some((x) => x.includes('画像のファイルが無い')));
    writeFileSync(join(d, 'pic.webp'), 'x');
    rmSync(join(d, 'frames'), { recursive: true });
    assert.ok(inspect(d).部品のずれ.some((x) => x.includes('映像のコマが無い')));
    assert.equal(inspect(DIR).見ていない手本.length, 3, '今は、手本と収録を見ていない');
  } finally { rmSync(join(d, '..', '..'), { recursive: true, force: true }); }
});
