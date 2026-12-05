// 合体ラボ（design/noah-creatures/lab）の机と、1 つのページにまとめる道具（scripts/noah-fusion-lab.mjs）。本人の指示 2026-12-06 00:07。
// 合格条件: 同じ手順の机は、いつも同じ個体と同じ注文書。絵のセットは、名前で動物に割り当てて取り込む（見分けられない絵で、勝手に決めない）。
// 作ったページは、その 1 つで動く（式と絵が中に入る）。描いた絵を置いて作り直すと、その注文が消えて、次の注文が作れるようになる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NOAH_LAB_INPUT, NOAH_LAB_ZODIAC, noahLabDesk } from '../design/noah-creatures/lab/desk.ts';
import { NOAH_ART_FRAMES, noahArtOrder, noahArtPure, noahLookKey } from '../lib/noah-creature-art.ts';
import { noahInnate, noahPhenotype } from '../lib/noah-creature.ts';
import { noahGeneration, noahGenomeVerify } from '../lib/noah-genome.ts';
import {
  NOAH_LAB_ORDERS_SCHEMA, NOAH_LAB_SET_FOLDER_SCHEMA, NOAH_LAB_SETS,
  noahLabBuild, noahLabBundle, noahLabImportSet, noahLabOrders, noahLabPage, noahLabReadSet, noahLabSetDir,
} from '../scripts/noah-fusion-lab.mjs';

const ZODIAC = ['nezumi', 'ushi', 'tora', 'usagi', 'ryu', 'hebi', 'uma', 'hitsuji', 'saru', 'niwatori', 'inu', 'inoshishi'];
/** 検査用の小さな絵（SVG。色だけが違う）。 */
const picture = (color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${color}"/></svg>\n`;
/** 一時のフォルダを作って、終わったら消す。 */
async function withTemp(run) {
  const dir = mkdtempSync(join(tmpdir(), 'noah-lab-test-'));
  try { return await run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
/** 絵のフォルダを作る。names は、ファイルの名前の並び。 */
function pictures(dir, names) {
  mkdirSync(dir, { recursive: true });
  names.forEach((name, i) => writeFileSync(join(dir, name), picture(`#${String(i + 1).padStart(2, '0')}3355`)));
  return dir;
}
const NAMED = ['01.svg', 'ushi.svg', 'tiger.svg', '卯.svg', '05_dragon.svg', 'hebi.svg', 'ウマ.svg', '08-sheep.svg', 'monkey.svg', '10.svg', 'dog.svg', 'inoshishi.svg'];
const errorOf = async (run) => { try { await run(); } catch (error) { return error; } return null; };
/** 文の中に、決まった並びが何回あるか（大文字と小文字は、同じ字として数える）。 */
const count = (text, part) => text.toLowerCase().split(part).length - 1;
/** ページの中に入れた絵のセット（window.NOAH_LAB_SET に入れた JSON の文）。入っていなければ null。 */
function embeddedSet(html) {
  const mark = 'window.NOAH_LAB_SET = ', start = html.indexOf(mark);
  if (start < 0) return null;
  return html.slice(start + mark.length, html.indexOf(';</script>', start));
}
/** 気を付ける事のうち、絵を縮める道具（sharp）が無い所だけで出る 1 行を除く（検査は、sharp が無い所でも同じ答えにする）。 */
const notesOf = (built) => built.notes.filter((note) => !note.includes('sharp'));

void test('机: 同じ手順なら、いつも同じ個体。見本の机は、12 体の 1 代目と、10 代目までの道すじ', () => {
  for (const kind of ['full', 'zodiac']) {
    const a = noahLabDesk(), b = noahLabDesk();
    const first = a.seed(kind);
    assert.equal(b.seed(kind), first);
    assert.deepEqual(a.tray, b.tray);
    assert.deepEqual(a.tray.map((ref) => a.lookup(ref).hash), b.tray.map((ref) => b.lookup(ref).hash));
    assert.deepEqual(a.orders(), b.orders());
    // 12 体の 1 代目 ＋ 10 代目までの合体 9 体 ＋ 親が 3 つの合体 ＋ もう 1 つの合体。
    assert.equal(a.tray.length, 23);
    assert.equal(new Set(a.tray).size, 23);
    const roots = a.tray.map((ref) => a.lookup(ref)).filter((genome) => !genome.parents.length);
    assert.equal(roots.length, 12);
    assert.equal(noahGeneration(a.lookup(first), a.lookup), 10);
    assert.deepEqual([...new Set(a.tray.map((ref) => noahGeneration(a.lookup(ref), a.lookup)))].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // 机の上の全部の個体の記録に、欠けが無い（親の単位は、1 つも消えていない）。
    for (const ref of a.tray) assert.deepEqual(noahGenomeVerify(a.lookup(ref), a.lookup), [], ref);
    // 見本の数字は、個体ごとの入力として持つ。入力の無い個体は、決まった初めの値。
    assert.equal(a.inputs.get(first.replace(/@\d+$/u, '')).accepted, 45);
    assert.equal(NOAH_LAB_INPUT.accepted, 0);
  }
  // 絵のセットで見る机は、十二支の 12 体だけを 1 代目にする。
  const zodiac = noahLabDesk();
  zodiac.seed('zodiac');
  assert.deepEqual([...NOAH_LAB_ZODIAC], ZODIAC);
  const species = zodiac.tray.map((ref) => zodiac.lookup(ref)).filter((genome) => !genome.parents.length).map((genome) => noahInnate(genome).species);
  assert.deepEqual([...species].sort(), [...ZODIAC].sort());
  // 図形の絵で見る机は、十二支でない種も混ぜる（科は、同じ 12）。
  const full = noahLabDesk();
  full.seed('full');
  assert.ok(full.tray.map((ref) => full.lookup(ref)).filter((genome) => !genome.parents.length).some((genome) => !ZODIAC.includes(noahInnate(genome).species)));
});

void test('机: 生む・合体する・更新する・おまかせで 10 代目まで。注文書は、土台の絵が先に来る順', () => {
  const desk = noahLabDesk();
  const cow = desk.spawn('ushi'), cat = desk.spawn('tora');
  assert.equal(noahInnate(cow).species, 'ushi');
  assert.deepEqual(desk.tray, [cat.ref, cow.ref]);
  // 下書きは、記録に入らない。記録に入れると、机の先頭に置く。
  const draft = desk.draft([[cow, 3], [cat, 1]], 0, 'money');
  assert.equal(desk.lookup(draft.ref), undefined);
  assert.equal(desk.draft([], 0, 'money'), null);
  const fused = desk.commit(draft);
  assert.deepEqual(desk.tray, [fused.ref, cat.ref, cow.ref]);
  assert.equal(noahGeneration(fused, desk.lookup), 2);
  // 更新: 同じ個体の次の版。机の上の場所は、そのまま。外した単位は、眠って残る。
  const updated = desk.update(fused, fused.active.slice(0, 3));
  assert.equal(updated.ref, fused.ref.replace('@1', '@2'));
  assert.deepEqual(desk.tray, [updated.ref, cat.ref, cow.ref]);
  assert.equal(updated.active.length, 3);
  assert.equal(updated.dormant.length, 1);
  // おまかせ: 10 代目になるまで、机の上の 1 代目を 1 体ずつ足す。
  const seeded = noahLabDesk();
  seeded.seed('zodiac');
  const root = seeded.tray.find((ref) => !seeded.lookup(ref).parents.length);
  const before = seeded.tray.length;
  const last = seeded.evolve(root);
  assert.equal(noahGeneration(seeded.lookup(last), seeded.lookup), 10);
  assert.equal(seeded.tray.length, before + 9);
  // 注文書: 1 つ前に、土台の絵の注文がある。描いた絵は、注文から消える。
  const orders = seeded.orders();
  assert.ok(orders.length >= 10);
  orders.forEach((order, index) => order.needs.forEach((need) => assert.ok(orders.findIndex((other) => other.key === need) < index, `${order.name} の土台の絵が、先に来る`)));
  assert.equal(new Set(orders.map((order) => order.key)).size, orders.length);
  const made = new Set(orders.slice(0, 3).map((order) => order.key));
  assert.deepEqual(seeded.orders((key) => made.has(key)).map((order) => order.key), orders.slice(3).map((order) => order.key));
  // 頭だけが動物の絵では、絵に出さない部位の注文が無くなる（注文は、増えない）。
  assert.ok(seeded.orders(() => false, NOAH_ART_FRAMES.head.shows).length <= orders.length);
});

void test('ページ: 式と画面の動きを、1 つの HTML にまとめる。絵のセットは、script を閉じない形で中に入る', async () => {
  const lib = await noahLabBundle();
  assert.ok(lib.includes('window.NoahLab = NoahLab;'));
  const plain = noahLabPage({ lib });
  assert.ok(plain.document.startsWith('<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">'));
  assert.ok(plain.document.includes('<title>合体ラボ</title>'));
  assert.ok(plain.document.indexOf('<title>') < plain.document.indexOf('</head>'), '題と見た目は head に入る');
  assert.ok(plain.document.indexOf('<div class="wrap">') > plain.document.indexOf('<body>'));
  assert.equal(embeddedSet(plain.document), null);
  // 外から読む script は無い（式も、画面の動きも、中に入っている）。
  // script の札は 2 つで、どちらも属性が無い（外のファイルを指す src が無い）。
  assert.deepEqual([count(plain.document, '<script>'), count(plain.document, '<script'), count(plain.document, '</script>')], [2, 2, 2]);
  // 囲みの無い形（囲みを自分で付ける場所に載せる時）は、同じ中身で、html・head・body の札が無い。
  assert.ok(!/<html|<head>|<body>|<!doctype/u.test(plain.fragment));
  assert.ok(plain.fragment.includes('<title>合体ラボ</title>') && plain.fragment.includes('window.NoahLab = NoahLab;'));

  // セットの言葉に、script を閉じる並びがあっても、ページは壊れない。
  const set = { schema: 'noah-creature-set/1', name: '</script><script>alert(1)</script>', style: '<!-- x -->', frame: 'full', base: { ushi: 'data:image/svg+xml;base64,AAAA' }, made: {} };
  const withSet = noahLabPage({ lib, set });
  assert.deepEqual([count(withSet.document, '<script'), count(withSet.document, '</script')], [3, 3]);
  const json = embeddedSet(withSet.document);
  assert.ok(!json.includes('<'));
  assert.deepEqual(JSON.parse(json), set);
});

void test('絵のセットの取り込み: 名前で動物を見分けて、決まった名前で写す。見分けられない絵では、止まる', async () => {
  await withTemp(async (dir) => {
    const from = pictures(join(dir, 'in'), NAMED), setDir = join(dir, 'sets', 'one');
    const done = noahLabImportSet({ dir: setDir, from, name: '検査のセット', rights: '検査のために作った絵。', frame: 'head' });
    assert.deepEqual(done.copied.map((item) => `${item.from}>${item.to}`).sort(), [
      '01.svg>base/01-nezumi.svg', '05_dragon.svg>base/05-ryu.svg', '08-sheep.svg>base/08-hitsuji.svg', '10.svg>base/10-niwatori.svg', 'dog.svg>base/11-inu.svg', 'hebi.svg>base/06-hebi.svg',
      'inoshishi.svg>base/12-inoshishi.svg', 'monkey.svg>base/09-saru.svg', 'tiger.svg>base/03-tora.svg', 'ushi.svg>base/02-ushi.svg', 'ウマ.svg>base/07-uma.svg', '卯.svg>base/04-usagi.svg',
    ]);
    assert.deepEqual([done.extra, done.missing], [[], []]);
    assert.deepEqual(readdirSync(join(setDir, 'base')).sort(), ZODIAC.map((species, i) => `${String(i + 1).padStart(2, '0')}-${species}.svg`));
    // 元の絵は、そのまま残る。写した絵は、中身が同じ。
    assert.equal(readdirSync(from).length, 12);
    assert.equal(readFileSync(join(setDir, 'base', '02-ushi.svg'), 'utf8'), readFileSync(join(from, 'ushi.svg'), 'utf8'));
    assert.deepEqual(JSON.parse(readFileSync(join(setDir, 'set.json'), 'utf8')), { schema: NOAH_LAB_SET_FOLDER_SCHEMA, name: '検査のセット', rights: '検査のために作った絵。', style: '', frame: 'head' });

    const set = noahLabReadSet(setDir);
    assert.deepEqual([set.name, set.rights, set.style, set.frame, set.shows], ['検査のセット', '検査のために作った絵。', '', 'head', undefined]);
    assert.deepEqual(Object.keys(set.base).sort(), [...ZODIAC].sort());
    assert.deepEqual([set.made, set.problems, set.missing], [{}, [], []]);

    // 同じ動物の絵が、もうあるセットには、取り込まない（絵を入れ替えると、その絵から描いた合体の絵が合わなくなる）。
    const clash = await errorOf(() => noahLabImportSet({ dir: setDir, from }));
    assert.equal(clash.code, 'set-has-pictures');
    assert.ok(clash.message.includes('新しい名前のセット'));
    // 十二支でない種の絵は、同じセットに足せる。set.json の言葉は、渡した物だけが変わる。
    const more = noahLabImportSet({ dir: setDir, from: pictures(join(dir, 'more'), ['kitsune.svg']), style: 'flat poster' });
    assert.deepEqual(more.copied, [{ species: 'kitsune', from: 'kitsune.svg', to: 'base/kitsune.svg', guessed: false }]);
    assert.deepEqual(JSON.parse(readFileSync(join(setDir, 'set.json'), 'utf8')), { schema: NOAH_LAB_SET_FOLDER_SCHEMA, name: '検査のセット', rights: '検査のために作った絵。', style: 'flat poster', frame: 'head' });

    // 名前で見分けられない絵がある時は、止まる（何も写さない）。--by-order の時だけ、名前の順に当てる。
    const camera = pictures(join(dir, 'camera'), Array.from({ length: 12 }, (_, i) => `IMG_${6501 + i}.svg`));
    const unknown = await errorOf(() => noahLabImportSet({ dir: join(dir, 'sets', 'two'), from: camera }));
    assert.equal(unknown.code, 'unknown-names');
    assert.ok(unknown.message.includes('IMG_6501.svg') && unknown.message.includes('--by-order'));
    assert.ok(!existsSync(join(dir, 'sets', 'two')));
    const ordered = noahLabImportSet({ dir: join(dir, 'sets', 'two'), from: camera, byOrder: true });
    assert.deepEqual(ordered.copied.map((item) => [item.species, item.from, item.guessed]), ZODIAC.map((species, i) => [species, `IMG_${6501 + i}.svg`, true]));
    // 絵の無いフォルダ・無いフォルダ。
    mkdirSync(join(dir, 'empty'));
    assert.equal((await errorOf(() => noahLabImportSet({ dir: join(dir, 'sets', 'three'), from: join(dir, 'empty') }))).code, 'no-pictures');
    assert.equal((await errorOf(() => noahLabImportSet({ dir: join(dir, 'sets', 'three'), from: join(dir, 'nowhere') }))).code, 'no-from');
  });
});

void test('絵のセットを読む: 見分けられない絵・同じ動物の 2 枚目・鍵の無い絵は、使わずに、そう書く', async () => {
  await withTemp(async (dir) => {
    pictures(join(dir, 'base'), ['02-ushi.svg', 'bull.svg', 'IMG_1.svg', 'tora.svg', '.hidden.svg', 'memo.txt']);
    pictures(join(dir, 'made'), ['look-0123456789ab.svg', 'ウシラ look-0123456789ab v2.svg', 'look-short.svg', 'my-look-aaaaaaaaaaaa-final.svg']);
    writeFileSync(join(dir, 'set.json'), JSON.stringify({ name: '読む検査', frame: 'なぞ', shows: ['tail', 'head', 'しらない'] }));
    const set = noahLabReadSet(dir);
    assert.deepEqual(Object.keys(set.base).sort(), ['tora', 'ushi']);
    assert.ok(set.base.ushi.endsWith('02-ushi.svg'));
    assert.deepEqual(Object.keys(set.made).sort(), ['look-0123456789ab', 'look-aaaaaaaaaaaa']);
    assert.ok(set.made['look-0123456789ab'].endsWith('look-0123456789ab.svg'));
    assert.deepEqual(set.problems, [
      'base/bull.svg: ウシ の絵は、もうあります（02-ushi.svg）。使いません。',
      'base/IMG_1.svg: 名前で動物を見分けられません。使いません。',
      'made/look-short.svg: 名前に姿の鍵（look-…）がありません。使いません。',
      'made/ウシラ look-0123456789ab v2.svg: 同じ姿の絵が、もうあります（look-0123456789ab.svg）。使いません。',
    ]);
    assert.equal(set.missing.length, 10);
    // 知らない frame は全身。shows は、知っている部位だけを、決まった順で。
    assert.deepEqual([set.frame, set.shows], ['full', ['head', 'tail']]);
    assert.equal(set.rights, '');
    // こわれた set.json と、無いフォルダ。
    writeFileSync(join(dir, 'set.json'), '{ こわれた');
    assert.equal((await errorOf(() => noahLabReadSet(dir))).code, 'bad-set-json');
    assert.equal((await errorOf(() => noahLabReadSet(join(dir, 'nowhere')))).code, 'no-set');
  });
  // セットの名前（design/noah-creatures/sets の下に置く時）は、半角の英小文字・数字・ハイフンだけ。
  assert.equal(noahLabSetDir('suit-animals-20261206'), join(NOAH_LAB_SETS, 'suit-animals-20261206'));
  for (const bad of ['Suit', '牛', 'a b', '-a', '..']) assert.equal((await errorOf(() => noahLabSetDir(bad))).code, 'bad-set-name', bad);
  assert.equal(noahLabSetDir('/tmp/x/y'), '/tmp/x/y');
});

void test('作る: 絵のセットを入れたページと、絵の注文書。描いた絵を置いて作り直すと、その注文が消えて、次が作れる', async () => {
  await withTemp(async (dir) => {
    const out = join(dir, 'out'), setDir = join(dir, 'sets', 'one');
    const built = await noahLabBuild({ set: setDir, from: pictures(join(dir, 'in'), NAMED), name: '作る検査', rights: '検査のために作った絵。', style: 'flat poster', out });
    assert.deepEqual(built.files, { html: join(out, 'index.html'), ordersJson: join(out, 'orders.json'), ordersText: join(out, 'orders.md') });
    assert.deepEqual(notesOf(built), []);
    assert.equal(built.imported.copied.length, 12);

    // ページの中のセット: 12 枚の絵が、文字列（data:image/…）で入っている。
    const html = readFileSync(built.files.html, 'utf8');
    const inside = JSON.parse(embeddedSet(html));
    assert.deepEqual([inside.schema, inside.name, inside.style, inside.frame], ['noah-creature-set/1', '作る検査', 'flat poster', 'full']);
    assert.deepEqual(Object.keys(inside.base).sort(), [...ZODIAC].sort());
    assert.deepEqual(inside.made, {});
    assert.equal(inside.base.ushi, `data:image/svg+xml;base64,${readFileSync(join(setDir, 'base', '02-ushi.svg')).toString('base64')}`);

    // 注文書: 机（十二支の 12 体と、その合体）の、まだ絵の無い姿。机の注文と同じ並び。
    const desk = noahLabDesk();
    desk.seed('zodiac');
    const expected = desk.orders();
    const file = JSON.parse(readFileSync(built.files.ordersJson, 'utf8'));
    assert.equal(file.schema, NOAH_LAB_ORDERS_SCHEMA);
    assert.deepEqual(file.set, { name: '作る検査', dir: setDir, rights: '検査のために作った絵。', style: 'flat poster', frame: 'full', shows: [...NOAH_ART_FRAMES.full.shows] });
    assert.equal(file.count, expected.length);
    assert.deepEqual(file.orders.map((order) => [order.step, order.key, order.name, order.generation]), expected.map((order, i) => [i + 1, order.key, order.name, order.generation]));
    assert.deepEqual(file.orders, JSON.parse(JSON.stringify(built.orders)));
    for (const [index, order] of file.orders.entries()) {
      assert.equal(order.prompt, `${expected[index].prompt}\nArt style: flat poster`);
      assert.equal(order.save_as, `${join(setDir, 'made', order.key)}.png`);
      // 土台がセットの絵の注文は、今すぐ作れる。渡す絵は、全部、セットの中にある。
      assert.equal(order.ready, expected[index].needs.length === 0);
      for (const image of order.images) if (image.ready) assert.ok(existsSync(image.file), image.file);
      if (!order.ready) assert.ok(order.images[0].after_step < order.step, '先に作る絵は、上にある');
    }
    assert.equal(file.next, file.orders.find((order) => order.ready).key);
    const text = readFileSync(built.files.ordersText, 'utf8');
    assert.ok(text.startsWith('# 絵の注文書（作る検査）\n'));
    for (const order of file.orders) assert.ok(text.includes(`## ${order.step}. ${order.name}（${order.generation} 代目）`) && text.includes(order.save_as));

    // 2 代目（ウシ 3 : トラ 1）の絵を描いたことにして、置く。作り直すと、その注文が消えて、3 代目が作れるようになる。
    const second = file.orders.find((order) => order.name === 'ウシラ'), third = file.orders.find((order) => order.images[0].after_step === second.step);
    assert.ok(second.ready && !third.ready);
    mkdirSync(join(setDir, 'made'));
    writeFileSync(join(setDir, 'made', `${second.key}.svg`), picture('#aa0000'));
    const again = await noahLabBuild({ set: setDir, out });
    assert.equal(again.imported, null);
    assert.equal(again.orders.length, file.count - 1);
    assert.ok(!again.orders.some((order) => order.key === second.key));
    const thirdNow = again.orders.find((order) => order.key === third.key);
    assert.equal(thirdNow.ready, true);
    assert.equal(thirdNow.images[0].file, join(setDir, 'made', `${second.key}.svg`));
    const insideAgain = JSON.parse(embeddedSet(readFileSync(again.files.html, 'utf8')));
    assert.deepEqual(Object.keys(insideAgain.made), [second.key]);

    // 言葉だけを直す（絵に出す部位を、頭だけが動物の絵の物にする）。注文は、作り直される。
    const headOnly = await noahLabBuild({ set: setDir, frame: 'head', out });
    assert.equal(JSON.parse(readFileSync(join(setDir, 'set.json'), 'utf8')).frame, 'head');
    assert.deepEqual(JSON.parse(readFileSync(headOnly.files.ordersJson, 'utf8')).set.shows, [...NOAH_ART_FRAMES.head.shows]);
    assert.deepEqual(noahLabOrders(headOnly.set).map((order) => order.key), headOnly.orders.map((order) => order.key));
    assert.ok(headOnly.orders.every((order) => order.change.every((slot) => NOAH_ART_FRAMES.head.shows.includes(slot))));

    // 絵のセット無しで作ると、前の注文書は片付ける（今のページと合わないため）。ページに、セットは入らない。
    const shapes = await noahLabBuild({ out });
    assert.deepEqual(shapes.files, { html: join(out, 'index.html') });
    assert.deepEqual(readdirSync(out), ['index.html']);
    assert.equal(embeddedSet(readFileSync(shapes.files.html, 'utf8')), null);
  });
});

void test('作る: 足りない物と、まちがった頼み方は、理由を言って止まる。気を付ける事は、notes に書く', async () => {
  await withTemp(async (dir) => {
    const out = join(dir, 'out');
    // セットの名前が無い・知らない frame。
    assert.equal((await errorOf(() => noahLabBuild({ from: join(dir, 'in'), out }))).code, 'no-set-name');
    assert.equal((await errorOf(() => noahLabBuild({ set: join(dir, 'a'), frame: 'wide', out }))).code, 'bad-frame');
    assert.equal((await errorOf(() => noahLabBuild({ set: join(dir, 'nowhere'), out }))).code, 'no-set');
    // 絵が 1 枚も無いセット。
    mkdirSync(join(dir, 'empty', 'base'), { recursive: true });
    assert.equal((await errorOf(() => noahLabBuild({ set: join(dir, 'empty'), out }))).code, 'empty-set');
    assert.ok(!existsSync(out), '止まった時は、何も作らない');

    // 絵が足りないセット・絵の出どころが空のセットは、作る。気を付ける事を notes に書く。
    const built = await noahLabBuild({ set: join(dir, 'few'), from: pictures(join(dir, 'in'), ['ushi.svg', 'tora.svg', 'usagi.svg']), out });
    const notes = notesOf(built);
    assert.equal(notes.length, 2);
    assert.ok(notes[0].startsWith('絵が無い十二支の動物: ネズミ・リュウ・ヘビ'));
    assert.ok(notes[1].includes('rights'));
    // 絵のある動物だけで作れる注文は、今すぐ作れる。絵の無い動物を使う注文は、作れない。
    const cow = built.orders.find((order) => order.name === 'ウシラ');
    assert.equal(cow.ready, true);
    assert.deepEqual(cow.images.map((image) => image.what), ['ウシ（セットの絵）', 'トラ（セットの絵）']);
    const boar = built.orders.find((order) => order.images[0].what.startsWith('イノシシ'));
    assert.deepEqual([boar.ready, boar.images[0].file, boar.images[0].ready], [false, null, false]);
    // 机の注文と、姿の鍵の決まり（1 種だけの姿に、注文は無い）が合っている。
    const desk = noahLabDesk();
    desk.seed('zodiac');
    for (const ref of desk.tray) {
      const genome = desk.lookup(ref), look = noahPhenotype(genome, desk.lookup);
      if (noahArtPure(look)) assert.equal(noahArtOrder(genome, desk.lookup), null);
      else assert.ok(built.orders.some((order) => order.key === noahLookKey(look)), `${look.name} の姿の注文がある`);
    }
  });
});
