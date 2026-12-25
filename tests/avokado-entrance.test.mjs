// avokado の入口ページ（design/avokado-entrance/）の、2 つの検査と、部品を替える道具の試験。
// 決まり: R-noah-entrance-01〜10。受入: codex/tasks の avokado-entrance の作業票の 1〜7。
// このファイルも検査の対象。手本の会社の名前・住所や連絡先の形・集まりの名前を、字のまま書かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { inspect, outsideLoads, readSlots, readParts, innerInHtml, mismatches, readmeMark, 決まった文, 載せない文, 書かない言葉, 手本の名前, 端末の名前, 許す言葉, 種類の一覧, 箱の番号, 動きの印, 手本の名前を探す, 住所を探す, 連絡先を探す, 知らないリンク, 残らず替える, 文の印 } from '../design/avokado-entrance/check.mjs';
import { setSlot, undoSlot, setLocal, rebuild, checkSlots, checkLocal, statusText, readNames } from '../design/avokado-entrance/slot.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIR = join(ROOT, 'design', 'avokado-entrance');
const read = (f, dir = DIR) => readFileSync(join(dir, f), 'utf8');
const json = (f, dir = DIR) => JSON.parse(read(f, dir));
const put = (d, f, v) => writeFileSync(join(d, f), typeof v === 'string' ? v : JSON.stringify(v));
/** 表を 1 つ読み、直して、書き戻す。 */
const edit = (d, f, fn) => { const v = json(f, d); fn(v); put(d, f, v); };
const problems = (lists) => Object.fromEntries(Object.entries(lists).filter(([, v]) => v.length));

// 本人に見せた版の、箱の番号と種類。この並びは変えない（受入 1・2）。
const 箱の種類 = ['localnav', 'hero', 'why', 'highlights', 'chapter', 'zoom', 'gallery', 'photo', 'tabs', 'room', 'scrub', 'gallery', 'chapter', 'crossfade', 'glow', 'figure', 'bento', 'card', 'status', 'join', 'timeline', 'directory', 'closing', 'fine'];

/** リポジトリと同じ深さの写しを、一時の場所に作る。リポジトリのファイルは書き換えない。 */
function copy(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avokado-entrance-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const d = join(root, 'design', 'avokado-entrance');
  cpSync(DIR, d, { recursive: true });
  for (const f of ['history.json', '.lock', '.slot-pending.json']) rmSync(join(d, f), { force: true });
  mkdirSync(join(root, 'tests'));
  mkdirSync(join(root, 'codex', 'tasks'), { recursive: true });
  cpSync(join(ROOT, 'README.md'), join(root, 'README.md'));
  cpSync(join(ROOT, 'tests', 'avokado-entrance.test.mjs'), join(root, 'tests', 'avokado-entrance.test.mjs'));
  for (const f of readdirSync(join(ROOT, 'codex', 'tasks'))) if (f.endsWith('-avokado-entrance.md')) cpSync(join(ROOT, 'codex', 'tasks', f), join(root, 'codex', 'tasks', f));
  return d;
}
const DAY = '2026-12-31';
/** 作り物の、載せない文。本物の文は、公開のリポジトリに字で書かない。 */
const 作り物の文 = ['作り物の', '載せない文です'].join('');
載せない文.push(文の印(作り物の文));
const WORDS = [['ZZTEST', 'GROUP'].join('')]; // つないだ形を、ここに字のまま書くと、検査が見つける
/** 残っている物を全部うめた写し（公開の前の検査が通る形）。 */
function finished(t) {
  const d = copy(t);
  for (const s of readSlots(d).部品) if (s.仮) setSlot(d, s.番号, s.中身);
  edit(d, 'motion.json', (m) => {
    m.見た物 = { 手本のページ: '見た', 本人の画面収録: '見た' };
    m.画面を録って確かめた日 = DAY;
    m.動き = m.動き.filter((r) => r.番号 !== 'M90'); // 照合が終わると、この行は、見つけた動きの行に分かれて無くなる
    for (const r of m.動き) r.状態 = '入れた';
  });
  edit(d, 'content-map.json', (c) => {
    for (const r of c.項目) if (r.状態 === 'まだ入れていない') Object.assign(r, { 状態: '本人が外した', 外した日: DAY });
    c.数 = { 項目: c.項目.length, 入れた: c.項目.filter((r) => r.状態 === '入れた').length, まだ入れていない: 0, 本人が外した: c.項目.filter((r) => r.状態 === '本人が外した').length };
    for (const w of c.知らない言葉) w.説明 = 'ある';
    c.連絡先.本人が確かめた連絡先 = '確かめた';
    c.連絡先.確かめた日 = DAY;
    c['README の印'] = readmeMark(readFileSync(join(d, '..', '..', 'README.md'), 'utf8'));
  });
  edit(d, 'assets.json', (a) => { for (const r of a.素材) r.出どころを確かめた = true; a.本人が見て確かめた日 = Object.fromEntries(a.素材.filter((r) => r.公開してよいか !== 'よい').map((r) => [r.ファイル, DAY])); });
  edit(d, 'release.json', (r) => { r.本人が見せてよいと確かめた日 = DAY; });
  return d;
}

// ───────── リポジトリの写しの検査 ─────────

void test('リポジトリの写しの検査は、いつも通る（受入 5・7）', () => {
  const r = inspect(DIR);
  assert.deepEqual(problems(r.写し), {});
  assert.equal(r.写しは通った, true);
  assert.equal(r.集まりの名前, null, '言葉を渡されない時は、0 とは言わない');
});

void test('検査は、入口のフォルダの全部と、試験と、作業票を見る（R-10）', (t) => {
  const d = copy(t);
  const mail = ['someone', 'example.com'].join('@');
  const task = readdirSync(join(d, '..', '..', 'codex', 'tasks'))[0];
  const targets = [...readdirSync(d), join('..', '..', 'tests', 'avokado-entrance.test.mjs'), join('..', '..', 'codex', 'tasks', task)];
  assert.ok(targets.length >= 11);
  for (const f of targets) {
    const old = read(f, d);
    put(d, f, `${old}\n${mail}\n`);
    assert.ok(inspect(d).写し.連絡先.length > 0, f);
    put(d, f, old);
  }
  put(d, 'memo.txt', mail);
  assert.ok(inspect(d).写し.連絡先.some((x) => x.startsWith('memo.txt')), '後から足したファイルも見る');
  rmSync(join(d, 'memo.txt'));
  rmSync(join(d, '..', '..', 'codex'), { recursive: true });
  assert.deepEqual(inspect(d).写し.無いファイル, ['作業票']);
});

void test('ページの住所と連絡先の形を見つける。見つけた字そのものは出さない（受入 7）', () => {
  const host = ['claude', 'ai'].join('.');
  const id = ['0a1b2c3d', '1111', '2222', '3333', '0a1b2c3d4e5f'].join('-');
  for (const x of [`https://${host}/x/y`, `${host.toUpperCase()}/public`, `a.${['claudeusercontent', 'com'].join('.')}`, id]) assert.equal(住所を探す(`前 ${x} 後`).length > 0, true, x);
  assert.deepEqual(住所を探す('https://avoado.si/noah https://github.com/iceiceice999/rock/blob/main/README.md'), []);
  const at = (a, b, c = '@') => a + c + b;
  const phones = [['03', '1234', '5678'], ['090', '1234', '5678'], ['+81', '90', '1234', '5678']].map((x) => x.join('-'));
  for (const x of [at('a.b', 'example.co.jp'), at('ab', 'example.com', '＠'), at('ab', 'example.com', '&#64;'), ['mailto', 'ab'].join(':'), ['tel', '+81'].join(':'), ...phones, phones[1].replaceAll('-', ''), phones[0].replaceAll('-', '−')]) {
    const found = 連絡先を探す(`前 ${x} 後`);
    assert.ok(found.length > 0, x);
    assert.ok(found.every((f) => !f.includes(x)));
  }
  assert.deepEqual(連絡先を探す('2026-12-25 P-20261208-8caa3e @media (max-width: 760px) 0.35 1600×338 S-03-5'), []);
});

void test('連絡先の入れ物は空のまま。ページからのリンクは、決めた所だけ（R-10）', (t) => {
  assert.equal(innerInHtml(read('index.html'), 'S-20-11'), '');
  assert.equal(readSlots(DIR).部品.filter((s) => s.印 === '手元だけ').length, 1);
  assert.deepEqual(知らないリンク('https://avoado.si/noah https://avocadomini.si/#a https://github.com/iceiceice999/rock/blob/main/README.md'), []);
  for (const x of ['avoado.si.example.net/', 'github.com/someone/else', 'example.com/']) assert.equal(知らないリンク(`https:/${`/${x}`}`).length, 1, x);
  const d = copy(t);
  const html = read('index.html', d);
  put(d, 'index.html', html.replace(/(data-part="S-20-11"[^>]*>)/, '$1ここ'));
  assert.ok(inspect(d).写し.連絡先.some((x) => x.includes('S-20-11')));
  assert.ok(inspect(d).写し.部品のずれ.some((x) => x.includes('手元だけ')));
});

void test('手元だけの一覧にある言葉を探す。言葉そのものは出さない。渡さない時は「探していない」と言う（受入 7）', (t) => {
  const d = copy(t);
  const list = join(d, '..', '..', '..', `names-${process.pid}.txt`);
  t.after(() => rmSync(list, { force: true }));
  const run = (...a) => execFileSync(process.execPath, [join(d, 'slot.mjs'), 'status', ...a], { encoding: 'utf8' });
  assert.match(run(), /集まりの名前: 手元で探していない/);
  const word = ['ZZHIDDEN', 'GROUP'].join('');
  writeFileSync(list, `${word}\n\n`);
  assert.match(run('--names', list), /集まりの名前: 0 か所/);
  put(d, 'README.md', `${read('README.md', d)}\n${word.toLowerCase()} と ${word}\n`);
  const task = join(d, '..', '..', 'codex', 'tasks', readdirSync(join(d, '..', '..', 'codex', 'tasks'))[0]);
  writeFileSync(task, `${readFileSync(task, 'utf8')}\n${word}\n`);
  const found = run('--names', list);
  assert.match(found, /集まりの名前: 3 か所/);
  assert.match(found, /リポジトリの写しの検査: 通っていない/);
  assert.match(found, /README\.md: 2 か所/);
  assert.equal(found.toUpperCase().includes(word), false);
  // 一覧をリポジトリの中に置く事と、空の一覧は、断る。
  const inside = join(d, '..', '..', 'names.txt');
  writeFileSync(inside, word);
  const no = spawnSync(process.execPath, [join(d, 'slot.mjs'), 'status', '--names', inside], { encoding: 'utf8' });
  assert.equal(no.status, 1);
  assert.match(no.stderr, /リポジトリの外/);
  assert.throws(() => readNames(join(DIR, 'README.md')), /リポジトリの外/);
  writeFileSync(list, '\n');
  assert.throws(() => readNames(list), /1 つも無い/);
});

void test('手本の会社の名前が 0。許すのは、理由のある端末の名前だけ（R-05）', () => {
  assert.ok(手本の名前.length >= 7);
  const wide = (w) => [...w].map((c) => (/[a-z]/i.test(c) ? String.fromCodePoint(c.codePointAt(0) + 0xfee0) : c)).join('');
  for (const w of 手本の名前) for (const x of [w, w.toUpperCase(), wide(w), `-${w}-system`]) assert.ok(手本の名前を探す(`前 ${x} 後`).includes(w), x);
  for (const x of 許す言葉) {
    assert.ok(端末の名前.includes(x.言葉));
    assert.ok(x.理由.length > 5);
    assert.deepEqual(手本の名前を探す(`自分の${x.言葉}で動かす`), []);
    assert.ok(手本の名前.every((w) => !x.言葉.includes(w)), '会社そのものの名前は、許せない');
  }
  const ほか = 端末の名前.filter((w) => !許す言葉.some((x) => x.言葉 === w));
  assert.ok(ほか.length > 0);
  for (const w of ほか) assert.deepEqual(手本の名前を探す(`新しい${w}で開く`), [w]);
});

void test('外の画像・外の書体・外のプログラムが 0。読み込む物は img/ の下だけ（R-05）', () => {
  assert.deepEqual(outsideLoads(read('index.html')), []);
  assert.equal(outsideLoads('<a href="https://example.com/">外へのリンク</a><img src="img/a.webp" srcset="img/a.webp 1x, img/b.webp 2x" alt="a // b"><style>a{fill:url(#g);background:url("img/c.webp")}</style>').length, 0);
  for (const bad of [
    '<img src="https://example.com/a.png">', "<img src='https://example.com/a.png'>", '<img src=https://example.com/a.png>', '<img src = "//example.com/a.png">',
    '<img src="../../docs/a.webp">', '<img src="img/../../a.webp">', '<img src="data:image/png;base64,AA">',
    '<img srcset="img/a.png 1x, //example.com/b.png 2x">', '<video poster="https://example.com/a.webp"></video>', '<video><source src="https://example.com/a.mp4"></video>',
    '<style>@font-face{font-family:x;src:url(https://example.com/f.woff2)}</style>', '<style>@font-face{font-family:x;src:local("x")}</style>', '<style>@import "https://example.com/a.css";</style>', '<style>a{background:url(a.png)}</style>',
    '<style>a{background:image-set("https://example.com/a.png" 1x)}</style>', '<p style="background:url(//example.com/a.png)">x</p>',
    '<script src="https://example.com/a.js"></script>', '<script src="a.js"></script>', "<script>var i=new Image();i.src='https://example.com/a.png'</script>", '<script>i.src = x;</script>',
    '<link rel="stylesheet" href="https://example.com/a.css">', '<link rel="stylesheet" href="a.css">', '<canvas data-frames="https://example.com/{n}.webp"></canvas>',
    '<svg><image href="https://example.com/a.png"/></svg>', '<base href="/x/">', '<a href="#x" ping="https://example.com/p">x</a>',
  ]) assert.ok(outsideLoads(bad).length >= 1, bad);
});

void test('決まった 2 つの文が、部品として 1 個ずつある。載せない 1 文と、書かない言葉が無い（R-09）', () => {
  const html = read('index.html');
  const plain = readParts(html).parts.map((p) => ({ 番号: p.row.番号, 文: 残らず替える(html.slice(p.node.tagEnd, p.node.innerEnd), /<[^>]*>/g, '').trim() }));
  const at = 決まった文.map((w) => plain.filter((p) => p.文 === w).map((p) => p.番号));
  assert.deepEqual(at, [['S-03-5'], ['S-03-1']], '「なぜ」の節にある');
  assert.equal(載せない文.length > 0 && 書かない言葉.length === 2, true);
});

void test('外へ送る物・広告の計測・人ごとに変える道具・地図が無い。覚えるのは、切り替えの 2 つだけ', (t) => {
  const d = copy(t);
  const html = read('index.html', d);
  for (const bad of ['fetch("img/a")', 'navigator.sendBeacon("x")', 'new XMLHttpRequest()', 'new WebSocket(x)', 'new EventSource(x)', 'navigator.geolocation', 'document.cookie', 'sessionStorage.a', 'localStorage.setItem("a","b")', "store.set('visitor', on ? '1' : '0')", "store.set('front2.slots', location.href)", 'const s2 = store']) {
    put(d, 'index.html', html.replace('</script>', `;${bad};</script>`));
    assert.equal(inspect(d).写し.集める呼び出し.length > 0, true, bad);
  }
  for (const bad of ['<form action="#"></form>', '<input name="a">', '<iframe></iframe>', '<a href="#top" ping="img/a">x</a>']) {
    put(d, 'index.html', `${html}${bad}`);
    assert.equal(inspect(d).写し.集める呼び出し.length > 0, true, bad);
  }
});

void test('画像・動画・書体のファイルは、リポジトリに置かない', (t) => {
  const d = copy(t);
  mkdirSync(join(d, 'img'));
  put(d, join('img', 'a.webp'), 'x');
  put(d, 'b.woff2', 'x');
  assert.equal(inspect(d).写し.置けないファイル.length, 2);
});

// ───────── 部品と箱 ─────────

void test('箱は S-01〜S-24 の 24 個で、本人に見せた版と同じ順、同じ種類（受入 1・2）', (t) => {
  const html = read('index.html');
  const page = [...html.matchAll(/data-slot="(S-\d+)" data-kind="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(page, 箱の種類.map((k, i) => [箱の番号[i], k]));
  assert.deepEqual(json('content-map.json').並び.map((r) => [r.箱, r['data-kind']]), page);
  const order = json('content-map.json').並び.map((r) => r.役);
  assert.ok(order.lastIndexOf('何がしたいか') < order.indexOf('製品'), '何がしたいかが先');
  assert.ok(order.lastIndexOf('製品') < order.indexOf('声をかけてもらう所'), '声をかけてもらう所は、製品の後');
  const d = copy(t);
  put(d, 'index.html', html.replace('data-slot="S-13"', 'data-slot="S-99"').replace('data-slot="S-05"', 'data-slot="S-13"').replace('data-slot="S-99"', 'data-slot="S-05"'));
  assert.equal(inspect(d).写し.箱のずれ.length, 2);
  put(d, 'index.html', html.replace('data-kind="zoom"', 'data-kind="card"'));
  assert.equal(inspect(d).写し.箱のずれ.length, 1);
});

void test('画像の幅と高さの比が、元の絵と同じ（受入 1）', (t) => {
  const d = copy(t);
  const html = read('index.html', d);
  const bad = html.replace(/(<img [^>]*src="img\/logo-avokado\.webp" width="\d+" height=")\d+"/, '$1100"');
  assert.notEqual(bad, html);
  put(d, 'index.html', bad);
  assert.match(inspect(d).写し.素材のずれ.join(), /縦横の比/);
  put(d, 'index.html', html.replace(/(<img [^>]*src="img\/logo-avokado\.webp") width="\d+"/, '$1'));
  assert.match(inspect(d).写し.素材のずれ.join(), /幅と高さ/);
});

void test('全部の部品に番号があり、表とページが合う（R-02）', (t) => {
  const slots = readSlots(DIR).部品;
  const html = read('index.html');
  assert.deepEqual(checkSlots(DIR), []);
  assert.ok(slots.length > 100);
  assert.equal(new Set(slots.map((s) => s.番号)).size, slots.length);
  for (const s of slots) {
    assert.ok(種類の一覧.includes(s.種類));
    assert.equal(typeof s.替えた, 'boolean');
    assert.ok(箱の番号.includes(s.箱) && s.番号.startsWith(`${s.箱}-`));
  }
  assert.equal([...html.matchAll(/data-part="/g)].length, slots.length);
  assert.equal(read('slots.json').split('\n').filter((l) => l.startsWith('{"番号"')).length, slots.length, '部品 1 個に 1 行');
  assert.ok(mismatches(html.replace('パソコンの前に', '机の前に'), slots).length > 0, '手で直した字に気づく');
  assert.ok(mismatches(html.replace(' data-part="S-03-1"', ''), slots).length > 0, '番号の無い部品に気づく');
  const d = copy(t);
  const before = read('slots.json', d);
  assert.equal(rebuild(d), slots.length);
  assert.equal(read('slots.json', d), before, '作り直しても、同じ表になる');
});

void test('部品 1 個を替えると、表の違いは 1 行だけで、ほかの部品は変わらない。1 つ前へ戻せる（受入 2）', (t) => {
  const d = copy(t);
  const before = { slots: read('slots.json', d), html: read('index.html', d) };
  const n = 'S-04-3';
  const rest = (h) => { const p = readParts(h).parts.find((x) => x.row.番号 === n).node; return h.slice(0, p.start) + h.slice(p.end); };
  setSlot(d, n, '替えた <b>文</b> & 印');
  const a = before.slots.split('\n');
  const b = read('slots.json', d).split('\n');
  assert.equal(a.length, b.length);
  assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
  assert.equal(innerInHtml(read('index.html', d), n), '替えた &lt;b&gt;文&lt;/b&gt; &amp; 印', '文は、字のまま入る');
  assert.equal(rest(read('index.html', d)), rest(before.html), '言った番号の外は、1 字も変わらない');
  assert.deepEqual(checkSlots(d), []);
  assert.equal(readSlots(d).部品.find((s) => s.番号 === n).替えた, true);
  setSlot(d, n, '2 回目');
  assert.equal(undoSlot(d), n);
  assert.equal(innerInHtml(read('index.html', d), n), '替えた &lt;b&gt;文&lt;/b&gt; &amp; 印');
  undoSlot(d);
  assert.equal(read('slots.json', d), before.slots);
  assert.equal(read('index.html', d), before.html);
  assert.throws(() => undoSlot(d), /戻す物が無い/);
});

void test('どの部品を替えても、違いは 1 行だけ（受入 2）', (t) => {
  const d = copy(t);
  let lines = read('slots.json', d).split('\n');
  const one = Map.groupBy(readSlots(d).部品.filter((s) => s.印 !== '手元だけ'), (s) => `${s.種類}${s.仮}${s.中身.includes('{')}`);
  assert.ok(one.size >= 8, '種類・仮・中に別の部品がある物を、1 個ずつ');
  for (const [s] of one.values()) {
    setSlot(d, s.番号, s.種類 === '画像' ? 'img/new.webp' : s.種類 === '動画' ? 'img/new.mp4' : s.中身);
    const next = read('slots.json', d).split('\n');
    assert.deepEqual(next.map((l, i) => (l === lines[i] ? '' : JSON.parse(l.replace(/,$/, '')).番号)).filter(Boolean), [s.番号]);
    lines = next;
  }
  assert.deepEqual(checkSlots(d), []);
});

void test('断る時は、何も変えない。外の道筋・使えない行き先・空・連絡先は入らない（R-05・R-10）', (t) => {
  const d = copy(t);
  const state = () => read('index.html', d) + read('slots.json', d) + existsSync(join(d, 'history.json'));
  const before = state();
  const slots = readSlots(d).部品;
  const img = slots.find((s) => s.種類 === '画像').番号;
  const btn = slots.find((s) => s.種類 === 'ボタン' && s.仮 && s.行き先).番号;
  const mail = ['someone', 'example.com'].join('@');
  for (const bad of ['https://example.com/a.png', '//example.com/a.png', '../a.png', 'img/../a.png', 'img/a.png?x', 'data:image/png,x']) assert.throws(() => setSlot(d, img, bad), /外の道筋/, bad);
  assert.throws(() => setSlot(d, img, 'img/a.exe'), /使えない/);
  for (const bad of ['javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'https://example.com/a>b', 'https://example.com/"x']) assert.throws(() => setSlot(d, btn, '押す', { href: bad }), /使えない/, bad);
  assert.throws(() => setSlot(d, 'S-03-1', '  '), /空/);
  // 住所・連絡先・手本の名前は、文・説明・行き先のどこに書いても断る。
  const phone = ['090', '1234', '5678'].join('-');
  const page = ['claude', 'ai'].join('.');
  for (const [bad, why] of [[mail, /連絡先/], [['someone', 'example.com'].join('＠'), /連絡先/], [phone, /連絡先/], [phone.replaceAll('-', '−'), /連絡先/], [['mailto', mail].join(':'), /連絡先/], [`https://${page}/x/y`, /住所/], [手本の名前[0].toUpperCase(), /手本/], [手本の名前[1], /手本/]]) {
    assert.throws(() => setSlot(d, 'S-03-1', `前 ${bad} 後`), why, bad);
    assert.throws(() => setSlot(d, img, 'img/a.webp', { alt: `前 ${bad} 後` }), why, bad);
    assert.throws(() => setSlot(d, btn, '押す', { href: `https://avoado.si/${bad}` }), why, bad);
  }
  assert.throws(() => setSlot(d, 'S-20-11', 'ここ'), /連絡先/);
  assert.throws(() => setSlot(d, 'S-99-1', 'x'), /表に無い/);
  assert.throws(() => setSlot(d, 'S-04', 'x'), /まだ何も替えていない/, '箱の番号だけでは、2 個以上ある時に替えない');
  assert.throws(() => setLocal(join(DIR, 'index.html'), 'S-20-11', 'ここ'), /リポジトリの中/);
  assert.equal(state(), before);
  setSlot(d, btn, '押す', { href: 'https://avoado.si/?a=$&b=$1' });
  assert.deepEqual(checkSlots(d), [], '$ を含む行き先でも、ページは壊れない');
  assert.match(read('index.html', d), /href="https:\/\/avoado\.si\/\?a=\$&amp;b=\$1"/);
  assert.equal(readSlots(d).部品.find((s) => s.番号 === btn).仮, false, '替えた部品は、仮でなくなる');
});

void test('連絡先は、リポジトリの外の写しにだけ入る', (t) => {
  const d = copy(t);
  const out = join(d, 'out.html');
  put(d, 'out.html', read('index.html'));
  setLocal(out, 'S-20-11', 'ここ <1>');
  assert.equal(innerInHtml(read('out.html', d), 'S-20-11'), 'ここ &lt;1&gt;');
  assert.throws(() => setLocal(out, 'S-03-1', 'x'), /連絡先の部品だけ/);
});

void test('表があるのに読めない時は、作り直さずに止まる。「替えた」の印を消さない', (t) => {
  const d = copy(t);
  setSlot(d, 'S-04-3', '替えた文');
  const good = read('slots.json', d);
  for (const bad of ['{', 'null', '[]', '{}', '{"部品":[]}', '{"部品":[{"番号":"S-04-3"}]}', good.slice(0, -20)]) {
    put(d, 'slots.json', bad);
    assert.throws(() => rebuild(d), /読めない/, bad.slice(0, 30));
    assert.equal(read('slots.json', d), bad);
  }
  put(d, 'slots.json', good);
  rebuild(d);
  assert.equal(read('slots.json', d), good, '「替えた」を引き継ぐ');
  rmSync(join(d, 'slots.json'));
  assert.equal(rebuild(d), readParts(read('index.html', d)).parts.length, '表が無い時だけ、空から作る');
  assert.equal(good.includes('出どころ'), false);
});

void test('出す直前の写しは、連絡先だけが違い、使う素材が全部ある時だけ通る（受入 5・7）', (t) => {
  const d = copy(t);
  const out = realpathSync(mkdtempSync(join(tmpdir(), 'avokado-out-')));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  mkdirSync(join(out, 'img'));
  const used = [...new Set(read('index.html', d).match(/\bimg\/[^\s"']+/g))];
  for (const f of used) put(out, f, 'x');
  put(out, 'index.html', read('index.html', d));
  const mail = ['someone', 'example.com'].join('@');
  const look = () => problems(checkLocal(d, out).違い);
  assert.deepEqual(Object.keys(look()), ['連絡先の入れ物'], '連絡先が空のままでは、出さない');
  setLocal(join(out, 'index.html'), 'S-20-11', mail);
  assert.deepEqual(look(), {});
  const good = read('index.html', out);
  const cli = () => spawnSync(process.execPath, [join(d, 'slot.mjs'), 'status', '--local', out], { encoding: 'utf8' });
  assert.equal(cli().status, 0);
  assert.match(cli().stdout, /出す写しの検査: 通った/);
  const cases = [
    ['リポジトリとの違い', good.replace('1日15時間', '1日16時間')],
    ['リポジトリとの違い', good.replace('class="hero pinw"', 'class="hero  pinw"')],
    ['連絡先の入れ物', good.replace(mail, `<b>${mail}</b>`)],
    ['連絡先', `${good}<!-- ${mail} -->`],
    ['住所', good.replace(mail, `https://${['claude', 'ai'].join('.')}/x/y`)],
    ['手本の名前', good.replace('</h1>', `${手本の名前[0]}</h1>`)],
    ['外の読み込み', `${good}<img src="https://example.com/a.png">`],
    ['集める呼び出し', `${good}<form></form>`],
    ['リポジトリとの違い', ''],
  ];
  for (const [name, bad] of cases) {
    put(out, 'index.html', bad);
    assert.ok(look()[name]?.length > 0, name);
    assert.equal(cli().status, 1);
    assert.equal(cli().stdout.includes(mail), false, '連絡先の中身は、画面に出さない');
  }
  put(out, 'index.html', good);
  rmSync(join(out, used[0]));
  put(out, used[1], '');
  assert.deepEqual(look(), { 無い素材: used.slice(0, 2) });
  assert.throws(() => checkLocal(DIR, DIR), /リポジトリの外/);
  assert.throws(() => checkLocal(DIR, ROOT), /リポジトリの外/);
  const inside = spawnSync(process.execPath, [join(d, 'slot.mjs'), 'status', '--local', d], { encoding: 'utf8' });
  assert.equal(inside.status, 1);
  assert.match(inside.stderr, /リポジトリの外/);
});

void test('同時の操作は断り、途中で切れた操作は、次の操作が書き終える', async (t) => {
  const d = copy(t);
  const html0 = read('index.html', d);
  put(d, '.lock', String(process.pid));
  assert.throws(() => setSlot(d, 'S-03-1', 'x'), /ほかの操作が動いている/);
  assert.throws(() => undoSlot(d), /ほかの操作が動いている/);
  assert.equal(read('index.html', d), html0);
  // もう動いていない操作の錠は、外して進む。
  put(d, '.lock', String(spawnSync(process.execPath, ['-e', '']).pid));
  setSlot(d, 'S-03-1', '新しい文');
  assert.equal(existsSync(join(d, '.lock')), false);
  // 表だけ書いて切れた形から、残りを書き終える。
  const done = { slots: read('slots.json', d), html: read('index.html', d), history: read('history.json', d) };
  put(d, 'index.html', html0);
  put(d, '.slot-pending.json', { 'slots.json': done.slots, 'index.html': done.html, 'history.json': done.history });
  setSlot(d, 'S-04-3', '次の文');
  assert.equal(innerInHtml(read('index.html', d), 'S-03-1'), '新しい文');
  assert.deepEqual(checkSlots(d), []);
  // 本当に同時に動かす。通った数だけが、履歴に残る。
  const run = promisify(execFile);
  const n0 = json('history.json', d).length;
  const all = await Promise.allSettled([1, 2, 3, 4].map((i) => run(process.execPath, [join(d, 'slot.mjs'), 'set', `S-04-${i === 4 ? 3 : i}`, `同時 ${i}`])));
  assert.equal(json('history.json', d).length - n0, all.filter((r) => r.status === 'fulfilled').length);
  assert.deepEqual(checkSlots(d), []);
});

// ───────── 動き ─────────

void test('動きの表は、決めた形で、「入れた」と書いた物がページにある（R-06・受入 3）', (t) => {
  const m = json('motion.json');
  const find = (re, cue) => m.動き.filter((r) => re.test(r.動きの種類) && r.きっかけ.includes(cue) && r.状態 === '入れた');
  assert.ok(find(/進む映像/, 'スクロール').length > 0);
  assert.ok(find(/画像が拡大/, 'スクロール').length > 0);
  assert.ok(find(/箱/, 'カーソル').length > 0);
  const html = read('index.html');
  assert.match(html, /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\.tile\.in:hover[^{]*\{ transform: scale\(/, '現れた後の箱でも、乗せた時に動く');
  assert.match(html, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  const d = copy(t);
  const bad = (fn) => { edit(d, 'motion.json', fn); const r = inspect(d).写し.動きの表のずれ; put(d, 'motion.json', read('motion.json')); return r.length; };
  assert.ok(bad((x) => { x.動き = []; }));
  assert.ok(bad((x) => { delete x.動き[0].一言; }));
  assert.ok(bad((x) => { x.動き[1].番号 = x.動き[0].番号; }));
  assert.ok(bad((x) => { x.動き[0].きっかけ = ['風']; }));
  assert.ok(bad((x) => { x.動き[0].箱 = ['S-25']; }));
  assert.ok(bad((x) => { x.動き[0].状態 = 'たぶん'; }));
  assert.ok(bad((x) => { x.動き[0].確かめ = ''; }));
  assert.ok(bad((x) => { x.動き = x.動き.filter((r) => !/画像が拡大/.test(r.動きの種類)); }));
  for (const [n, from, to] of [['M27', 'data-scrub muted playsinline preload="none"', 'data-scrub muted playsinline preload="auto"'], ['M28', '@media (hover: none)', '@media (hover: hover)'], ['M29', '{ animation: none !important; transition: none !important; }', '{ transition: none !important; }']]) {
    assert.ok(html.includes(from), n);
    put(d, 'index.html', html.replace(from, to));
    assert.ok(inspect(d).写し.動きの表のずれ.some((x) => x.startsWith(n)), n);
  }
});

void test('「入れた」の動きは、全部の行に、ページの印がある。印を 1 つ消すと落ちる（R-06・受入 3）', (t) => {
  const d = copy(t);
  const html = read('index.html');
  const rows = json('motion.json').動き.filter((r) => r.状態 === '入れた').map((r) => r.番号);
  assert.ok(rows.length >= 29);
  for (const n of rows) {
    assert.ok(動きの印[n]?.length > 0, n);
    for (const mark of 動きの印[n]) {
      const re = Array.isArray(mark) ? mark[1] : mark;
      const without = html.replace(new RegExp(re.source, 'g'), '');
      assert.notEqual(without, html, `${n} ${re}`);
      put(d, 'index.html', without);
      assert.ok(inspect(d).写し.動きの表のずれ.some((x) => x.startsWith(`${n}: 「入れた」`)), `${n} ${re}`);
    }
  }
  // 注釈の中に残っているだけの物は、あると数えない。
  put(d, 'index.html', html.replace(/\.m \.join-pic \{[^}]*\}/, '/* $& */'));
  assert.ok(inspect(d).写し.動きの表のずれ.some((x) => x.startsWith('M12')));
  put(d, 'index.html', html);
  // ページにある動きを、表から消しても落ちる。見る所の無い行を「入れた」にしても落ちる。
  edit(d, 'motion.json', (m) => { m.動き = m.動き.filter((r) => ['M01', 'M06', 'M21', 'M90'].includes(r.番号)); });
  assert.equal(inspect(d).写し.動きの表のずれ.filter((x) => x.includes('表に無い')).length, rows.length - 3);
  put(d, 'motion.json', read('motion.json'));
  edit(d, 'motion.json', (m) => { m.動き.push({ ...m.動き[0], 番号: 'M31' }); });
  assert.deepEqual(inspect(d).写し.動きの表のずれ.map((x) => x.slice(0, 3)), ['M31']);
});

void test('手本か収録を見ていない間は、照合の行を「まだ」のまま残す（R-06）', (t) => {
  const d = copy(t);
  const m90 = (見た物, fn) => { put(d, 'motion.json', read('motion.json')); edit(d, 'motion.json', (m) => { m.見た物 = 見た物; fn(m); }); return inspect(d).写し.動きの表のずれ.length; };
  const 片方 = { 手本のページ: '見た', 本人の画面収録: 'まだ見ていない' };
  assert.equal(m90(片方, () => {}), 0);
  assert.ok(m90(片方, (m) => { m.動き.at(-1).状態 = '入れた'; }) > 0);
  assert.equal(m90(片方, (m) => { m.動き.pop(); }), 1);
  assert.equal(m90({ 手本のページ: '見た', 本人の画面収録: '見た' }, (m) => { m.動き.pop(); }), 0);
  for (const v of ['見ていない', '見たい', 'これから見る', '', null, true, '2026-02-31']) {
    put(d, 'motion.json', read('motion.json'));
    edit(d, 'motion.json', (m) => { m.見た物 = { 手本のページ: v, 本人の画面収録: v }; });
    assert.equal(inspect(d).公開前.見ていない手本.length, 2, String(v));
  }
  edit(d, 'motion.json', (m) => { m.見た物 = { 手本のページ: DAY, 本人の画面収録: '見た（上から下まで）' }; });
  assert.equal(inspect(d).公開前.見ていない手本.length, 0);
});

void test('スクロールで進む映像は、ページの位置だけからコマを決める。戻れば、映像も戻る', () => {
  const html = read('index.html');
  const pick = (re) => { const m = html.match(re); assert.ok(m, String(re)); return m[1]; };
  const clamp = pick(/const clamp = (.+?);\n/);
  const tgt = pick(/s\.tgt = s\.enter \? .+? : (clamp\(.+?\)\));/);
  const step = pick(/(s\.cur \+= \(s\.tgt - s\.cur\) \* [.\d]+;)/);
  const snap = pick(/(if \(Math\.abs\(s\.tgt - s\.cur\) < [.\d]+\) s\.cur = s\.tgt;)/);
  const time = pick(/const t = (clamp\(s\.cur .+?\) \* \(v\.duration - [.\d]+\));/);
  const settle = vm.runInNewContext(`const clamp = ${clamp}; const s = { cur: 0, tgt: 0 }; const v = { duration: 5 }; const vh = 800;
    (y) => { const r = { top: -y, height: 4000 }; s.tgt = ${tgt}; for (let i = 0; i < 500 && s.cur !== s.tgt; i++) { ${step} ${snap} } return ${time}; }`);
  const ys = Array.from({ length: 200 }, (_, i) => i * 16);
  const down = ys.map(settle);
  const up = ys.toReversed().map(settle).toReversed();
  assert.deepEqual(up, down, '同じ位置なら、進む時も戻る時も同じコマ');
  assert.ok(down.every((x, i) => i === 0 || x >= down[i - 1]));
  assert.ok(new Set(down).size > 150);
  assert.equal(settle(-500), 0);
  assert.ok(settle(99999) > 4.5 && settle(99999) < 5, '終わりの手前で止まる');
});

// ───────── 素材と内容 ─────────

void test('素材の全部に出どころがあり、上限と画質の決まりを守る（R-07・受入 4）', (t) => {
  const a = json('assets.json');
  const used = new Set(read('index.html').match(/\bimg\/[^\s"']+/g));
  assert.ok(used.size > 30);
  for (const f of used) assert.ok(a.素材.find((r) => r.ファイル === f)?.出どころ, f);
  assert.deepEqual(a.上限, { 合計: 1000, 本人が確かめる前: 500 });
  for (const k of a.作る物) for (const x of ['何を映すか', '縦横の比', '長さ', '動きの向き', '貼れる指示の文']) assert.ok(k[x], `${k.番号} の ${x}`);

  const d = copy(t);
  const made = (数, fn = () => {}) => {
    put(d, 'assets.json', read('assets.json'));
    edit(d, 'assets.json', (x) => {
      Object.assign(x, { 前の会話で使った分: 100, 作る担当: '担当の印' });
      x.始める前に読む辞書.読んだ = true;
      x.作った記録 = 数.map((n, i) => ({ 部品の番号: 'S-04', 素材の番号: `A-9${i}`, 作った物の番号: `g${i}`, 画質: '一番低い', 使った量: n, 日付: DAY }));
      fn(x);
    });
    return inspect(d).写し.作る決まり.length;
  };
  assert.equal(made([400]), 0);
  assert.equal(made([401]), 1, '本人が確かめる前は、前の分も足して 500 まで');
  assert.equal(made([401], (x) => { x.本人が確かめた = true; }), 0);
  assert.equal(made([500, 401], (x) => { x.本人が確かめた = true; }), 1);
  assert.equal(made([500, 401], (x) => { x.本人が確かめた = true; x.上限.合計 = 9999; }), 1, '表の上限を上げても、通らない');
  assert.equal(made([1], (x) => { x.前の会話で使った分 = null; }), 1);
  assert.equal(made([1], (x) => { x.始める前に読む辞書.読んだ = false; }), 1);
  assert.equal(made([1], (x) => { x.作る担当 = null; }), 1);
  assert.equal(made(['多い']), 1);
  assert.equal(made([1, 1], (x) => { x.作った記録[1].素材の番号 = 'A-90'; }), 1, '同じ素材を 2 回作らない');
  assert.equal(made([1], (x) => { x.作った記録[0].画質 = '高い'; }), 1);
  assert.equal(made([], (x) => { x.作る物[0].画質 = '高い'; }), 1);
  assert.equal(made([], (x) => { x.作る物[0].作った物の番号 = 'g9'; }), 1, '記録の無い、作った物');
  put(d, 'assets.json', read('assets.json'));
  edit(d, 'assets.json', (x) => { x.素材[0].出どころ = ''; x.素材 = x.素材.filter((r) => r.ファイル !== 'img/logo-avokado.webp'); });
  assert.equal(inspect(d).写し.出どころの無い素材.length, 2);
  put(d, 'assets.json', read('assets.json'));
  edit(d, 'assets.json', (x) => { x.素材.find((r) => !r.出どころを確かめた).公開してよいか = 'よい'; });
  assert.match(inspect(d).写し.素材のずれ.join(), /出どころを確かめていない/);
});

void test('README の項目は、「入れた」なら部品があり、外すのは本人が決めた日がある時だけ（R-03）', (t) => {
  const cm = json('content-map.json');
  assert.ok(cm.項目.length > 50);
  const d = copy(t);
  const set = (fn) => { put(d, 'content-map.json', read('content-map.json')); edit(d, 'content-map.json', fn); return inspect(d); };
  const move = (c, 状態, rest = {}) => { c.数[c.項目[0].状態] -= 1; Object.assign(c.項目[0], { 状態, ...rest }); c.数[状態] = (c.数[状態] ?? 0) + 1; };
  const base = inspect(DIR).公開前.入れていない項目.length;
  const 戻した = set((c) => move(c, 'まだ入れていない'));
  assert.deepEqual(戻した.写し.内容の表のずれ, []);
  assert.equal(戻した.公開前.入れていない項目.length, base + 1);
  assert.equal(set((c) => move(c, '本人が外した')).写し.内容の表のずれ.length, 1);
  const ok = set((c) => move(c, '本人が外した', { 外した日: DAY }));
  assert.deepEqual(ok.写し.内容の表のずれ, []);
  assert.equal(ok.公開前.入れていない項目.length, base, '本人が外した物は、残りに数えない');
  assert.equal(set((c) => { c.項目[0].部品 = []; }).写し.内容の表のずれ.length, 1, '部品が無いのに「入れた」と書けない');
  assert.equal(set((c) => { c.項目[0].部品 = ['S-99-1']; }).写し.内容の表のずれ.length, 1);
  assert.equal(set((c) => { c.数.項目 += 1; }).写し.内容の表のずれ.length, 1);
  const recount = (c) => { c.数.項目 = c.項目.length; for (const k of ['入れた', 'まだ入れていない']) c.数[k] = c.項目.filter((r) => r.状態 === k).length; };
  const cut = (行) => set((c) => { c.項目 = c.項目.filter((r) => r.行 !== 行); recount(c); });
  const now = inspect(DIR).公開前;
  if (!now.変わったREADME.length) assert.deepEqual(now.表に無いREADMEの行, [], '印が合う間は、全部の行が表にある');
  for (const r of cm.項目) {
    const v = cut(r.行);
    assert.ok(v.公開前.表に無いREADMEの行.length > now.表に無いREADMEの行.length || v.写し.内容の表のずれ.length > 0, `${r.行} を消すと落ちる`);
  }
  const none = set((c) => { c.項目 = []; recount(c); });
  assert.ok(none.写し.内容の表のずれ.includes('項目が空'));
  assert.ok(none.公開前.表に無いREADMEの行.length > 50);
});

// ───────── 見せる範囲と、公開の前の検査 ─────────

void test('今の枝では、公開の前の検査は、残っている物の数だけ理由を出す（受入 6）', () => {
  const r = inspect(DIR);
  const m = json('motion.json');
  const cm = json('content-map.json');
  const a = json('assets.json');
  const n = Object.fromEntries(Object.entries(r.公開前).map(([k, v]) => [k, v.length]));
  assert.equal(n.仮の部品, [...read('index.html').matchAll(/ data-draft(?=[ >])/g)].length);
  assert.equal(n.まだの動き, m.動き.filter((x) => x.状態 === 'まだ').length);
  assert.equal(n.見ていない手本, Object.values(m.見た物).filter((x) => x.startsWith('まだ')).length);
  assert.equal(n.録っていない動き, m.画面を録って確かめた日 ? 0 : 1);
  assert.equal(n.入れていない項目, cm.項目.filter((x) => x.状態 === 'まだ入れていない').length);
  assert.equal(n.出どころを確かめていない素材, a.素材.filter((x) => !x.出どころを確かめた).length);
  assert.equal(n.説明の無い言葉, cm.知らない言葉.filter((x) => x.説明 === 'まだ').length);
  assert.equal(n.確かめていない素材, a.素材.filter((x) => x.公開してよいか === '本人に見せる' && !a.本人が見て確かめた日[x.ファイル]).length);
  assert.equal(n.確かめていない連絡先, cm.連絡先.確かめた日 ? 0 : 1);
  assert.equal(n.確かめていない見せ方, json('release.json').本人が見せてよいと確かめた日 ? 0 : 1);
  assert.equal(n.探していない名前, 1);
  assert.equal(r.残りの数, Object.values(n).reduce((x, y) => x + y, 0));
  assert.equal(r.公開してよい, false);
});

void test('通っていない間は「完成」と言わず、残りの数と「まだ」の動きを、1 行目に出す（受入 6）', (t) => {
  const r = inspect(DIR);
  const text = statusText(DIR);
  assert.equal(text.includes('完成'), false);
  assert.match(text.split('\n')[0], new RegExp(`残っている物: ${r.残りの数}。`));
  for (const x of r.公開前.まだの動き) assert.ok(text.split('\n')[0].includes(x));
  assert.match(text, /リポジトリの写しの検査: 通った\n公開の前の検査: 通っていない/);
  const d = finished(t);
  assert.match(statusText(d, WORDS), /^完成。[\s\S]*\nリポジトリの写しの検査: 通った\n公開の前の検査: 通った/);
  assert.equal(statusText(d).includes('完成'), false, '集まりの名前を探していない間は、言わない');
});

void test('公開の前の検査は、全部がそろった時だけ通り、1 つでも欠けると通らない（受入 3〜7）', (t) => {
  const d = finished(t);
  const look = () => inspect(d, { words: WORDS });
  const ok = look();
  assert.equal(ok.公開してよい, true, JSON.stringify([problems(ok.写し), problems(ok.公開前)]));
  const html = read('index.html', d);
  const add = (x) => () => put(d, 'index.html', html + x);
  const pages = {
    手本の名前: add(`<p>${手本の名前[0].toUpperCase()}</p>`),
    外の読み込み: add('<img src="https://example.com/a.png">'),
    知らないリンク: add('<a href="https://example.com/">x</a>'),
    載せない文: add(`<p>わたしたちは、${作り物の文.slice(0, 3)}<br>${作り物の文.slice(3)}。</p>`),
    書かない言葉: add(`<p>${書かない言葉[1]}</p>`),
    無い決まった文: () => put(d, 'index.html', html.replace('1日15時間', '1日8時間')),
    集める呼び出し: () => put(d, 'index.html', html.replace('</script>', 'localStorage.setItem("a","b");</script>')),
    部品のずれ: () => put(d, 'index.html', html.replace(/(data-part="S-04-3"[^>]*>)/, '$1手で足した字')),
    出どころの無い素材: () => put(d, 'index.html', html.replaceAll('img/hero-scrub.webp', 'img/unknown.webp')),
  };
  for (const [name, breakIt] of Object.entries(pages)) {
    breakIt();
    const r = look();
    assert.equal(r.公開してよい, false, name);
    assert.ok(r.写し[name].length > 0, name);
    put(d, 'index.html', html);
  }
  const tables = [
    ['仮の部品', 'slots.json', (x) => { x.部品[1].仮 = true; }],
    ['まだの動き', 'motion.json', (x) => { x.動き[3].状態 = 'まだ'; }],
    ['見ていない手本', 'motion.json', (x) => { x.見た物.本人の画面収録 = 'まだ見ていない'; }],
    ['録っていない動き', 'motion.json', (x) => { x.画面を録って確かめた日 = null; }],
    ['入れていない項目', 'content-map.json', (x) => { x.項目[2].状態 = 'まだ入れていない'; }],
    ['変わったREADME', 'content-map.json', (x) => { x['README の印'] = '0'; }],
    ['確かめていない連絡先', 'content-map.json', (x) => { x.連絡先.確かめた日 = null; }],
    ['出どころを確かめていない素材', 'assets.json', (x) => { x.素材.find((r) => r.公開してよいか !== 'よい').出どころを確かめた = false; }],
    ['説明の無い言葉', 'content-map.json', (x) => { x.知らない言葉[0].説明 = 'まだ'; }],
    ['確かめていない素材', 'assets.json', (x) => { delete x.本人が見て確かめた日['img/noah-home.webp']; }],
    ['確かめていない見せ方', 'release.json', (x) => { x.本人が見せてよいと確かめた日 = null; }],
  ];
  for (const [name, f, fn] of tables) {
    const old = read(f, d);
    edit(d, f, fn);
    const r = look();
    assert.equal(r.公開してよい, false, name);
    assert.equal(r.公開前[name].length, 1, name);
    put(d, f, old);
  }
  assert.equal(look().公開してよい, true);
  // 読めない表・形の違う表は、例外で止まらず、「読めない」と数えて、通さない。
  for (const f of ['slots.json', 'motion.json', 'assets.json', 'content-map.json', 'release.json']) {
    const old = read(f, d);
    const keys = Object.keys(JSON.parse(old)).filter((k) => typeof JSON.parse(old)[k] === 'object');
    const holed = keys.flatMap((k) => [null, [null], {}].map((v) => JSON.stringify({ ...JSON.parse(old), [k]: v })));
    for (const bad of ['', '{', 'null', '{}', '[]', '1', '"x"']) {
      put(d, f, bad);
      const r = look();
      assert.equal(r.公開してよい, false, `${f} ${bad}`);
      assert.ok(r.写し.無いファイル.includes(`${f}（読めない）`), `${f} ${bad}`);
      assert.equal(statusText(d, WORDS).includes('完成'), false);
    }
    for (const bad of holed) { put(d, f, bad); assert.doesNotThrow(look, `${f} ${bad.slice(0, 60)}`); }
    put(d, f, old);
  }
});

void test('検査が通り、本人が確かめた日があるまで、見せる範囲は「本人だけ」（受入 6・7、R-10）', (t) => {
  const rel = json('release.json');
  assert.equal(rel.選べる物[0], '本人だけ');
  if (!inspect(DIR).公開してよい) assert.equal(rel.見せる範囲, '本人だけ');
  const 広い = rel.選べる物[1];
  const wide = (d, fn) => { const old = read('release.json', d); edit(d, 'release.json', fn); const v = inspect(d).写し; put(d, 'release.json', old); return v; };
  const now = copy(t);
  assert.equal(wide(now, (r) => { r.見せる範囲 = 広い; }).見せる範囲.length, 1);
  assert.equal(wide(now, (r) => { r.今の公開ページ.見せる範囲 = 広い; }).見せる範囲.length, 1, '本当の設定だけが広い時も見つける');
  const done = finished(t);
  assert.equal(wide(done, (r) => { r.見せる範囲 = 広い; }).見せる範囲.length, 0);
  assert.equal(wide(done, (r) => { r.見せる範囲 = 広い; r.本人が見せてよいと確かめた日 = null; }).見せる範囲.length, 1);
  assert.equal(wide(done, (r) => { r.見せる範囲 = 'だれでも'; }).記録の形.length, 1);
  assert.equal(wide(done, (r) => { r.本人が見せてよいと確かめた日 = '2026-02-31'; }).記録の形.length, 1);
  assert.equal(wide(done, (r) => { r.出した記録 = [{ 日付: DAY, 一言: '読み直した結果が無い' }]; }).記録の形.length, 1);
  assert.equal(wide(done, (r) => { r.出した記録 = [{ 日付: DAY, 読み直した版が前と同じ: true, 一言: '' }]; }).記録の形.length, 0);
});
