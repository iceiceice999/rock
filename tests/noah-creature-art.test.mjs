// Agent の姿を、絵のセット（イラストや写真）で出すための式（本人の指示 2026-12-06 00:07。設計は docs/noah/agent-genome.md の 4.12）。
// 合格条件: 絵のファイルは、名前で動物に割り当てる（同じ並びからは、いつも同じ答え）。同じ姿は、同じ鍵（同じ絵）。
// 絵の注文書は、絵に出す部位のうち、見える物が変わった部位だけを替える。土台の絵が先に来る順に並ぶ。式は、絵を作らない（画像モデルを呼ばない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahGenomeBook, noahGenomeFuse, noahGenomeLine, noahGenomeRoot } from '../lib/noah-genome.ts';
import { NOAH_FAMILIES, NOAH_FAMILY_VIEW, NOAH_SLOTS, NOAH_SPECIES_LIST, noahCreatureSpecies } from '../lib/noah-creature-dex.ts';
import { noahInnate, noahPhenotype } from '../lib/noah-creature.ts';
import {
  NOAH_ART_BASE, NOAH_ART_FRAMES, NOAH_ART_SET_SCHEMA, NOAH_ART_VERSION, NOAH_SPECIES_ENGLISH,
  noahArtAssign, noahArtBaseSpecies, noahArtOrder, noahArtOrderImages, noahArtOrders, noahArtPicture, noahArtPure, noahArtSeen, noahArtShows, noahArtSpeciesOfFile,
  noahArtToneFilter, noahLookKey, noahNaturalCompare, noahSpeciesEnglish,
} from '../lib/noah-creature-art.ts';

const DAY = '2026-12-05';
const ZODIAC = ['nezumi', 'ushi', 'tora', 'usagi', 'ryu', 'hebi', 'uma', 'hitsuji', 'saru', 'niwatori', 'inu', 'inoshishi'];
const HEAD = NOAH_ART_FRAMES.head.shows;
/** 決めた種と色あいの 1 代目を作る（名前の番号を変えて、そうなる名前を探す。本番では、作り手は種を選べない）。 */
function rootOf(book, id, tone = 'plain', tag = '') {
  const kind = noahCreatureSpecies(id), topic = NOAH_FAMILY_VIEW[kind.family].topic;
  for (let i = 0; i < 50000; i += 1) {
    const ref = `${id}${tag}-${i}@1`;
    const innate = noahInnate({ ref, born: DAY, topic, seed: '' });
    if (innate.species === id && innate.tone === tone) return book.lookup(ref) ?? book.add(noahGenomeRoot({ ref, born: DAY, maker: `person:${id}`, topic }));
  }
  throw new Error(`その種と色あいになる名前が見つかりません: ${id} ${tone}`);
}
let serial = 0;
/** parts: [[個体, 工程の数], ...]。最初の個体と、工程が一番多い個体が同じになるように渡す（それが土台になる）。 */
function fuse(book, parts, maker = 'person:fuser') {
  serial += 1;
  const units = parts.flatMap(([genome, count], i) => Array.from({ length: count }, (_, k) => ({ key: `s${i}-${k}`, by: genome })));
  return book.add(noahGenomeFuse({ ref: `fused-${serial}@1`, born: DAY, maker, topic: parts[0][0].topic, units }));
}
/** 机: 十二支の 12 体（ふつうの色）と、記録を引く関数。 */
function desk() {
  const book = noahGenomeBook();
  const roots = Object.fromEntries(ZODIAC.map((id) => [id, rootOf(book, id)]));
  const look = (genome) => noahPhenotype(genome, book.lookup);
  return { book, lookup: book.lookup, roots, look, key: (genome, shows) => noahLookKey(look(genome), shows) };
}
const linesOf = (prompt) => prompt.split('\n');

void test('絵のセットの土台は、十二支の 12 体（科の最初の種）。図鑑の全部の種に、英語の名前がある', () => {
  assert.deepEqual(NOAH_ART_BASE.map((item) => item.species), ZODIAC);
  assert.deepEqual(NOAH_ART_BASE.map((item) => item.family), [...NOAH_FAMILIES]);
  assert.deepEqual(NOAH_ART_BASE.map((item) => item.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(NOAH_ART_BASE.map((item) => item.kanji).join(''), '子丑寅卯辰巳午未申酉戌亥');
  for (const item of NOAH_ART_BASE) {
    assert.equal(NOAH_SPECIES_LIST.find((kind) => kind.family === item.family).id, item.species, `${item.family} の代表は、科の最初の種`);
    assert.equal(item.name, noahCreatureSpecies(item.species).name);
    assert.equal(item.english, NOAH_SPECIES_ENGLISH[item.species]);
  }
  // 英語の名前は、画像モデルへの指示に書く。欠け・重なり・英字でない字があると、指示があいまいになる。
  assert.deepEqual(Object.keys(NOAH_SPECIES_ENGLISH).sort(), NOAH_SPECIES_LIST.map((kind) => kind.id).sort());
  const english = Object.values(NOAH_SPECIES_ENGLISH);
  assert.equal(new Set(english).size, english.length, '同じ英語の名前の種は無い');
  for (const name of english) assert.match(name, /^[A-Za-z][A-Za-z -]*[a-z]$/u);
  assert.equal(noahSpeciesEnglish('ushi'), 'bull');
  assert.equal(noahSpeciesEnglish('tora'), 'tiger');
  assert.equal(noahSpeciesEnglish('図鑑に無い種'), '図鑑に無い種');
  assert.equal(NOAH_ART_VERSION, 'noah-creature-art/1');
  assert.equal(NOAH_ART_SET_SCHEMA, 'noah-creature-set/1');
});

void test('ファイルの名前から、動物を見分ける（種の id → カタカナの名前 → 十二支の字と英語 → 先頭の番号）', () => {
  const of = (file) => noahArtSpeciesOfFile(file);
  // 種の id。十二支の 12 体でなくてもよい。番号が付いていても、id が先。
  assert.deepEqual(of('02-ushi.png'), { species: 'ushi', by: 'id' });
  assert.deepEqual(of('12-ushi.png'), { species: 'ushi', by: 'id' });
  assert.deepEqual(of('kitsune.webp'), { species: 'kitsune', by: 'id' });
  assert.deepEqual(of('design/noah-creatures/sets/a/base/04-usagi.png'), { species: 'usagi', by: 'id' });
  assert.deepEqual(of('C:\\pics\\INU.JPG'), { species: 'inu', by: 'id' });
  // カタカナの名前（半角のカタカナも、同じ字として読む）。
  assert.deepEqual(of('ウマ.png'), { species: 'uma', by: 'name' });
  assert.deepEqual(of('ｳﾏ.png'), { species: 'uma', by: 'name' });
  assert.deepEqual(of('うちのキツネ 2.png'), { species: 'kitsune', by: 'name' });
  // 十二支の字と、英語の呼び方。
  assert.deepEqual(of('丑.jpg'), { species: 'ushi', by: 'word' });
  assert.deepEqual(of('bull_final.PNG'), { species: 'ushi', by: 'word' });
  assert.deepEqual(of('Tiger 2.png'), { species: 'tora', by: 'word' });
  assert.deepEqual(of('05_dragon.png'), { species: 'ryu', by: 'word' });
  assert.deepEqual(of('mouse.png'), { species: 'nezumi', by: 'word' });
  assert.deepEqual(of('tori.png'), { species: 'niwatori', by: 'word' });
  // 1 字の呼び方（卯の u、亥の i）は、名前の英字がその 1 字だけの時に限る。
  assert.deepEqual(of('u.png'), { species: 'usagi', by: 'word' });
  assert.deepEqual(of('12-i.png'), { species: 'inoshishi', by: 'word' });
  assert.equal(of('photo_i.png'), null);
  // 先頭の番号（1〜12。十二支の順）。全角の数字も読む。
  assert.deepEqual(of('7.png'), { species: 'uma', by: 'number' });
  assert.deepEqual(of('07.png'), { species: 'uma', by: 'number' });
  assert.deepEqual(of('no12.png'), { species: 'inoshishi', by: 'number' });
  assert.deepEqual(of('１０.png'), { species: 'niwatori', by: 'number' });
  // 見分けられない名前（カメラや道具が付けた名前・範囲の外の番号）。
  for (const file of ['IMG_6504.WEBP', '13.png', '0.png', 'photo.png', '1000_F_12345.jpg', 'image-3.png', 'Screenshot 2026-12-06 at 0.07.11.png']) assert.equal(of(file), null, file);
});

void test('絵を動物に割り当てる。名前で見分けた絵が先。見分けられない絵は、空いている十二支の所へ、名前の順に入る', () => {
  const named = ['01.png', 'ushi.png', 'tiger.png', '卯.png', '05_dragon.png', 'hebi.png', 'ウマ.png', '08-sheep.png', 'monkey.png', '10.png', 'dog.png', 'inoshishi.png'];
  const all = noahArtAssign(named);
  assert.deepEqual(ZODIAC.map((species) => all.picks[species]), named);
  assert.deepEqual([all.guessed, all.extra, all.missing], [[], [], []]);
  // 渡す順を変えても、同じ答え。
  assert.deepEqual(noahArtAssign([...named].reverse()), all);
  assert.deepEqual(noahArtAssign([named[5], named[11], named[0], named[7], named[2], named[9], named[1], named[4], named[10], named[3], named[8], named[6]]), all);

  // 見分けられない絵は、名前の順（1, 2, 10 の順）に、空いている所へ入る。人が確かめられるよう、guessed に入る。
  const mixed = noahArtAssign(['IMG_10.png', 'IMG_2.png', 'ushi.png', 'IMG_1.png']);
  assert.deepEqual(mixed.picks, { ushi: 'ushi.png', nezumi: 'IMG_1.png', tora: 'IMG_2.png', usagi: 'IMG_10.png' });
  assert.deepEqual(mixed.guessed, ['IMG_1.png', 'IMG_2.png', 'IMG_10.png']);
  assert.deepEqual(mixed.extra, []);
  assert.deepEqual(mixed.missing, ['ryu', 'hebi', 'uma', 'hitsuji', 'saru', 'niwatori', 'inu', 'inoshishi']);
  const camera = noahArtAssign(Array.from({ length: 12 }, (_, i) => `IMG_${6512 - i}.WEBP`));
  assert.deepEqual(ZODIAC.map((species) => camera.picks[species]), Array.from({ length: 12 }, (_, i) => `IMG_${6501 + i}.WEBP`));
  assert.equal(camera.guessed.length, 12);

  // 同じ動物の 2 枚目と、置く所の無い絵は、使わない（extra に入る）。
  const twice = noahArtAssign(['ushi.png', '02.png']);
  assert.deepEqual(twice.picks, { ushi: '02.png' });
  assert.deepEqual(twice.extra, ['ushi.png']);
  const many = noahArtAssign(Array.from({ length: 14 }, (_, i) => `p${i + 1}.png`));
  assert.equal(Object.keys(many.picks).length, 12);
  assert.deepEqual(many.extra, ['p13.png', 'p14.png']);
  assert.deepEqual(many.missing, []);
  // 十二支でない種の絵も、名前で入る（その種の絵として使う）。
  assert.deepEqual(noahArtAssign(['kitsune.png']).picks, { kitsune: 'kitsune.png' });

  assert.deepEqual(['p10', 'p2', 'P1', 'a'].sort(noahNaturalCompare), ['a', 'P1', 'p2', 'p10']);
});

void test('絵に出す部位は、セットごとに決める（全身が動物・頭だけが動物・自分で決めた並び）。頭は、いつも入る', () => {
  assert.deepEqual(noahArtShows(), [...NOAH_SLOTS]);
  assert.deepEqual(noahArtShows(null), [...NOAH_SLOTS]);
  assert.deepEqual(noahArtShows({ frame: 'full' }), [...NOAH_SLOTS]);
  assert.deepEqual(noahArtShows({ frame: 'head' }), ['head', 'ears', 'horns', 'eyes', 'coat', 'pattern', 'color1', 'color2']);
  assert.deepEqual([...HEAD], noahArtShows({ frame: 'head' }));
  // 頭だけが動物の絵（体は、服を着た人）では、胴の形・足・しっぽ・背中を、絵に出さない。
  assert.deepEqual(NOAH_SLOTS.filter((slot) => !HEAD.includes(slot)), ['body', 'legs', 'tail', 'back']);
  // 自分で決めた並びは、frame より先。部位の決まった順に直す。知らない名前は捨てる。
  assert.deepEqual(noahArtShows({ frame: 'head', shows: ['tail', 'ears', 'しらない'] }), ['head', 'ears', 'tail']);
  // 並びが空・知らない frame の時は、決まった物に戻る。
  assert.deepEqual(noahArtShows({ frame: 'head', shows: [] }), [...HEAD]);
  assert.deepEqual(noahArtShows({ frame: 'constructor' }), [...NOAH_SLOTS]);
  assert.deepEqual(noahArtShows({ frame: 7, shows: 'head' }), [...NOAH_SLOTS]);
});

void test('1 代目は、セットの絵をそのまま出す。その種の絵が無ければ、科の代表の絵', () => {
  const { book, look } = desk();
  for (const id of ZODIAC) {
    const root = rootOf(book, id);
    assert.equal(noahArtPure(look(root)), id);
    assert.deepEqual(noahArtPicture(look(root), () => true), { kind: 'base', species: id, tone: 'plain' });
    assert.equal(noahArtOrder(root, book.lookup), null, '1 代目に、絵の注文は要らない');
  }
  // 色あいは、絵の上に色を重ねて出す（絵そのものは変えない）。
  const gold = rootOf(book, 'ushi', 'gold', '-gold');
  assert.deepEqual(noahArtPicture(look(gold), () => false), { kind: 'base', species: 'ushi', tone: 'gold' });
  assert.equal(noahArtToneFilter('plain'), '');
  for (const tone of ['deep', 'pale', 'odd', 'gold']) assert.match(noahArtToneFilter(tone), /\(/u, tone);

  const zodiac = (species) => ZODIAC.includes(species);
  assert.equal(noahArtBaseSpecies('ushi', zodiac), 'ushi');
  assert.equal(noahCreatureSpecies('kitsune').family, 'inu');
  assert.equal(noahArtBaseSpecies('kitsune', zodiac), 'inu', 'キツネの絵が無ければ、同じ科のイヌの絵');
  assert.equal(noahArtBaseSpecies('kitsune', (species) => species === 'kitsune' || zodiac(species)), 'kitsune');
  assert.equal(noahArtBaseSpecies('kitsune', () => false), null);
});

void test('姿の鍵: 同じ姿は同じ鍵。その動物に無い部位（つの無し・背中に何も無い）は、どの動物から来ても同じ物として数える', () => {
  const { book, lookup, roots, look, key } = desk();
  // その種に無い部位は「-」。ある部位は、その種。
  assert.equal(noahCreatureSpecies('tora').horns, 'none');
  assert.equal(noahArtSeen('horns', 'tora'), '-');
  assert.equal(noahArtSeen('horns', 'ushi'), 'ushi');
  assert.equal(noahArtSeen('back', 'ushi'), '-');
  assert.equal(noahArtSeen('back', 'niwatori'), 'niwatori');
  assert.equal(noahArtSeen('pattern', 'usagi'), '-');
  assert.equal(noahArtSeen('pattern', 'tora'), 'tora');
  // ヘビは、耳も、足も、しっぽも無い。
  assert.deepEqual(NOAH_SLOTS.filter((slot) => noahArtSeen(slot, 'hebi') === '-'), ['ears', 'horns', 'legs', 'tail', 'back']);
  assert.equal(noahArtSeen('head', 'hebi'), 'hebi');

  // ウシ 3 : トラ 1。トラは 3 つの部位（耳・目・背中）をもらう。背中は、ウシにもトラにも何も無いので、絵では変わらない。
  const first = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  assert.deepEqual(look(first).changed, ['ears', 'eyes', 'back']);
  assert.equal(noahArtPure(look(first)), null);
  assert.match(key(first), /^look-[0-9a-f]{12}$/u);
  // 別の人が、別の名前で、同じ合体をしても、同じ鍵（個体の名前は、鍵に入らない）。
  const again = fuse(book, [[roots.ushi, 3], [roots.tora, 1]], 'person:another');
  assert.notEqual(again.ref, first.ref);
  assert.equal(key(again), key(first));
  // 部位をもらえないほど血の薄い親を足しても、姿は変わらない。鍵も同じ。
  const thin = fuse(book, [[first, 23], [roots.nezumi, 1]]);
  assert.deepEqual(look(thin).changed, []);
  assert.equal(key(thin), key(first));
  // 姿が違えば、鍵も違う。
  const other = fuse(book, [[roots.ushi, 3], [roots.usagi, 1]]);
  assert.notEqual(key(other), key(first));
  // 体の色をくれた先祖の色あいが違えば、鍵も違う（こい色のウシを土台にした合体）。
  const deep = rootOf(book, 'ushi', 'deep', '-deep');
  const dark = fuse(book, [[deep, 3], [roots.tora, 1]]);
  assert.deepEqual(NOAH_SLOTS.map((slot) => look(dark).slots[slot].species), NOAH_SLOTS.map((slot) => look(first).slots[slot].species));
  assert.notEqual(key(dark), key(first));
  assert.equal(noahLookKey(look(first)), noahLookKey(noahPhenotype(first, lookup)));
});

void test('合体した姿は、描いた絵があれば、その絵。無ければ設計図（顔の動物と、絵の上で部位が見える動物）', () => {
  const { book, roots, look, key } = desk();
  const first = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  const plan = noahArtPicture(look(first), () => false);
  // トラは 3 つの部位を持つが、絵の上で見えるのは 2 つ（耳・目）。
  assert.deepEqual(plan, { kind: 'plan', key: key(first), main: 'ushi', tone: 'plain', others: [{ species: 'tora', seats: 2 }] });
  assert.deepEqual(noahArtPicture(look(first), (asked) => asked === key(first)), { kind: 'made', key: key(first) });
  assert.deepEqual(noahArtPicture(look(first), (asked) => asked === 'look-000000000000'), plan);
  // 親が 3 つの合体は、部位が見える親が、全部出る。
  const three = fuse(book, [[roots.inoshishi, 1], [roots.nezumi, 1], [roots.niwatori, 1]]);
  const picture = noahArtPicture(look(three), () => false);
  assert.equal(picture.kind, 'plan');
  assert.equal(picture.main, look(three).slots.head.species);
  assert.deepEqual(picture.others.map((item) => item.species).sort(), ['inoshishi', 'nezumi', 'niwatori'].filter((id) => id !== picture.main).sort());
  for (const item of picture.others) assert.ok(item.seats >= 1 && item.seats <= 11);
});

void test('絵の注文書: 土台の絵を元に、見える物が変わった部位だけを替える。指示は英語だけで、いつも同じ', () => {
  const { book, lookup, roots, key } = desk();
  const first = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  const order = noahArtOrder(first, lookup);
  assert.equal(order.version, 'noah-creature-art/1');
  assert.equal(order.key, key(first));
  assert.deepEqual([order.ref, order.name, order.generation], [first.ref, 'ウシラ', 2]);
  assert.deepEqual(order.base, { kind: 'base', species: 'ushi' });
  assert.equal(order.baseName, 'ウシ');
  assert.deepEqual(order.needs, []);
  // 背中は、ウシにもトラにも何も無い。替える部位に入れない。
  assert.deepEqual(order.change, ['ears', 'eyes']);
  assert.deepEqual(order.hidden, []);
  assert.deepEqual(order.references, [{ image: 2, species: 'tora', name: 'トラ', english: 'tiger', slots: ['ears', 'eyes'] }]);
  assert.equal(order.tone, 'plain');
  assert.equal(order.summary, '土台の絵: ウシ（セットの絵）。替える所: 耳 → トラ、目 → トラ。ほかは変えない。');
  assert.deepEqual(linesOf(order.prompt), [
    'Edit IMAGE 1. Keep the same character, art style, lighting, framing, pose, clothing and background as IMAGE 1.',
    'Reference animals: IMAGE 2 is a tiger. Use them only for the parts listed below, redrawn in the style of IMAGE 1.',
    'Change only these parts. Everything not listed must stay exactly as in IMAGE 1:',
    '- ears: use the round ears of the tiger (IMAGE 2).',
    '- eyes: use the slit-pupil eyes of the tiger (IMAGE 2).',
    'Blend the new parts naturally into the same body. The result is one single creature, not a collage. If a part is hidden by clothing in IMAGE 1, show it only where it would naturally be visible.',
    'No text, no letters, no watermark, no logo, no extra characters. Do not imitate any existing character or brand mascot.',
  ]);
  // 同じ記録からは、同じ注文書。別の人の同じ合体も、名前の所だけが違う。
  assert.deepEqual(noahArtOrder(first, lookup), order);
  const again = noahArtOrder(fuse(book, [[roots.ushi, 3], [roots.tora, 1]], 'person:another'), lookup);
  assert.deepEqual({ ...again, ref: order.ref }, order);

  // 親が 3 つの合体。部位をくれる動物ごとに、絵を 1 枚ずつ渡す（IMAGE 2 から順）。指示は、英語の字だけ。
  const three = noahArtOrder(fuse(book, [[roots.inoshishi, 1], [roots.nezumi, 1], [roots.niwatori, 1]]), lookup);
  assert.deepEqual(three.base, { kind: 'base', species: 'inoshishi' });
  assert.deepEqual(three.references.map((item) => [item.image, item.species]), [[2, 'nezumi'], [3, 'niwatori']]);
  assert.deepEqual(three.references.flatMap((item) => item.slots).sort(), [...three.change].sort());
  assert.equal(linesOf(three.prompt).filter((line) => line.startsWith('- ')).length, three.change.length);
  assert.ok(three.prompt.includes('Reference animals: IMAGE 2 is a mouse; IMAGE 3 is a rooster.'));
  // 毛は、絵の中で見えている所だけに付ける（服を着た絵でも、服の上には付けない）。
  assert.ok(linesOf(three.prompt).includes('- coat: give all visible parts of the body the feathers of the rooster (IMAGE 3).'));
  for (const made of [order, three]) {
    assert.match(made.prompt, /^[\x20-\x7e\n]+$/u, '指示は、英語の字だけ');
    assert.ok(made.prompt.endsWith('Do not imitate any existing character or brand mascot.'));
  }
});

void test('合体を重ねた姿は、前の絵（土台の絵）を元にする。注文は、土台の絵が先に来る順に並ぶ', () => {
  const { book, lookup, roots, key } = desk();
  const second = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  const third = fuse(book, [[second, 3], [roots.usagi, 1]]);
  const fourth = fuse(book, [[third, 3], [roots.niwatori, 1]]);
  const order = noahArtOrder(third, lookup);
  // 3 代目の絵は、2 代目の絵（まだ描いていない合体の絵）を元にする。
  assert.deepEqual(order.base, { kind: 'made', key: key(second) });
  assert.equal(order.baseName, 'ウシラ');
  assert.deepEqual(order.needs, [key(second)]);
  assert.ok(order.summary.startsWith('土台の絵: ウシラ（合体の絵）。'));
  assert.ok(order.change.length >= 1 && order.change.length < NOAH_SLOTS.length, '変えるのは、一部の部位だけ');
  assert.ok(order.references.every((item) => item.species !== 'ushi'), '土台の動物の絵は、IMAGE 1 だけ');

  // 渡す順がどうでも、土台の絵が先に来る。1 代目は、注文に入らない。
  const keys = [key(second), key(third), key(fourth)];
  for (const given of [[fourth, third, second], [second, third, fourth], [third, roots.ushi, fourth, roots.tora, second]]) {
    assert.deepEqual(noahArtOrders(given, lookup).map((item) => item.key), keys);
  }
  // 土台の個体を渡さなくても、記録からたどって、先に要る注文を足す。
  assert.deepEqual(noahArtOrders([fourth], lookup).map((item) => item.key), keys);
  // 描いた絵は、注文から消える。土台の絵があれば、その先の注文だけが残る。
  assert.deepEqual(noahArtOrders([fourth], lookup, (asked) => asked === keys[0]).map((item) => item.key), keys.slice(1));
  assert.deepEqual(noahArtOrders([fourth], lookup, (asked) => asked === keys[2]), []);
  assert.deepEqual(noahArtOrders([second, third, fourth], lookup, (asked) => keys.includes(asked)), []);
  // 同じ姿の 2 体目は、注文を増やさない（同じ絵を使う）。
  const twin = fuse(book, [[roots.ushi, 3], [roots.tora, 1]], 'person:another');
  assert.deepEqual(noahArtOrders([second, twin], lookup).map((item) => item.key), [keys[0]]);
  assert.equal(noahArtOrders([second, twin], lookup)[0].ref, second.ref);
});

void test('土台と同じ絵を使う個体（合体しても、絵に出す部位が変わらない）をはさんでも、元の絵の注文は抜けない', () => {
  const { book, lookup, roots, look, key } = desk();
  const second = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  // ネズミは血が薄く、部位をもらえない。姿は 2 代目と同じ。絵の注文は要らない（2 代目の絵を使う）。
  const same = fuse(book, [[second, 23], [roots.nezumi, 1]]);
  assert.equal(noahArtPure(look(same)), null);
  assert.equal(key(same), key(second));
  assert.equal(noahArtOrder(same, lookup), null);
  assert.deepEqual(noahArtPicture(look(same), (asked) => asked === key(second)), { kind: 'made', key: key(second) });
  // その個体を土台にした次の合体は、2 代目の絵を元にする。2 代目を渡さなくても、2 代目の注文が先に入る。
  const next = fuse(book, [[same, 3], [roots.usagi, 1]]);
  const order = noahArtOrder(next, lookup);
  assert.deepEqual(order.base, { kind: 'made', key: key(second) });
  const orders = noahArtOrders([next], lookup);
  assert.deepEqual(orders.map((item) => item.key), [key(second), key(next)]);
  assert.equal(orders[0].ref, second.ref);
  assert.deepEqual(noahArtOrders([same], lookup).map((item) => item.key), [key(second)]);
  assert.deepEqual(noahArtOrders([next], lookup, (asked) => asked === key(second)).map((item) => item.key), [key(next)]);
});

void test('頭だけが動物の絵（体は、服を着た人）では、絵に出さない部位（胴の形・足・しっぽ・背中）は替えない。鍵にも入れない', () => {
  const { book, lookup, roots, look, key } = desk();
  // ウシ 5 : ウマ 1。ウマは、足と背中（たてがみ）をもらう。どちらも、頭だけが動物の絵には出さない。
  const legs = fuse(book, [[roots.ushi, 5], [roots.uma, 1]]);
  assert.deepEqual(look(legs).changed, ['legs', 'back']);
  assert.deepEqual(noahArtOrder(legs, lookup).change, ['legs', 'back']);
  assert.equal(noahArtPure(look(legs)), null);
  assert.equal(noahArtPure(look(legs), HEAD), 'ushi');
  assert.deepEqual(noahArtPicture(look(legs), () => false, HEAD), { kind: 'base', species: 'ushi', tone: 'plain' });
  assert.equal(noahArtOrder(legs, lookup, HEAD), null);
  assert.deepEqual(noahArtOrders([legs], lookup, () => false, HEAD), []);

  // ウシ 3 : ウマ 1。耳は絵に出す。足と背中は出さない。
  const mixed = fuse(book, [[roots.ushi, 3], [roots.uma, 1]]);
  assert.deepEqual(look(mixed).changed, ['ears', 'legs', 'back']);
  const full = noahArtOrder(mixed, lookup), headOnly = noahArtOrder(mixed, lookup, HEAD);
  assert.deepEqual([full.change, full.hidden], [['ears', 'legs', 'back'], []]);
  assert.deepEqual([headOnly.change, headOnly.hidden], [['ears'], ['legs', 'back']]);
  assert.equal(headOnly.summary, '土台の絵: ウシ（セットの絵）。替える所: 耳 → ウマ。ほかは変えない。このセットでは絵に出さない所（足・背中）は、替えない。');
  assert.deepEqual(linesOf(headOnly.prompt).filter((line) => line.startsWith('- ')), ['- ears: use the pointed ears of the horse (IMAGE 2).']);
  assert.deepEqual(linesOf(full.prompt).filter((line) => line.startsWith('- ')), [
    '- ears: use the pointed ears of the horse (IMAGE 2).',
    '- legs: use the legs and feet of the horse (IMAGE 2) (hooves).',
    '- back: add the neck mane of the horse (IMAGE 2).',
  ]);
  // 絵に出す部位が違えば、鍵も違う（全身が動物の絵と、頭だけが動物の絵は、別の絵）。
  assert.notEqual(key(mixed, HEAD), key(mixed));
  const picture = noahArtPicture(look(mixed), () => false, HEAD);
  assert.deepEqual(picture.others, [{ species: 'uma', seats: 1 }]);
  assert.deepEqual(noahArtPicture(look(mixed), () => false).others, [{ species: 'uma', seats: 3 }]);
});

void test('色あい: 土台の絵と色あいが違う時は、指示に書く。ふつうの色に戻る時も、書く', () => {
  const { book, lookup, roots, look, key } = desk();
  // こい色のウシを土台にした合体。セットの絵は、ふつうの色なので、色あいを指示に書く。
  const deep = rootOf(book, 'ushi', 'deep', '-deep');
  const dark = fuse(book, [[deep, 3], [roots.tora, 1]]);
  const order = noahArtOrder(dark, lookup);
  assert.equal(order.tone, 'deep');
  assert.ok(linesOf(order.prompt).includes('Coloring: give the creature a darker, deeper version of the body color.'));
  assert.ok(order.summary.endsWith('体の色は、こい色。'));
  assert.deepEqual(noahArtPicture(look(dark), () => false), { kind: 'plan', key: key(dark), main: 'ushi', tone: 'deep', others: [{ species: 'tora', seats: 2 }] });
  // ふつうの色どうしなら、色あいの行は無い。
  assert.ok(!noahArtOrder(fuse(book, [[roots.ushi, 3], [roots.tora, 1]]), lookup).prompt.includes('Coloring:'));

  // こい色のウシ 2 : ふつうの色のウシ 2 : トラ 1。体の色は、こい色のウシから来る。
  const units = [[deep, 2], [roots.ushi, 2], [roots.tora, 1]].flatMap(([genome, count], i) => Array.from({ length: count }, (_, k) => ({ key: `m${i}-${k}`, by: genome })));
  const mix = book.add(noahGenomeFuse({ ref: 'mix@1', born: DAY, maker: 'person:fuser', topic: 'money', units }));
  assert.equal(look(mix).main, deep.ref);
  assert.equal(noahArtOrder(mix, lookup).tone, 'deep');
  // 更新で、こい色のウシの単位を外す。前の版の絵（こい色）が土台。体の色は、ふつうの色に戻る。
  const keep = mix.active.filter((gene) => noahGenomeLine(gene.origin) !== noahGenomeLine(deep.ref));
  const updated = book.add(noahGenomeFuse({ ref: 'mix@2', born: DAY, maker: 'person:fuser', topic: 'money', previous: mix, units: keep.map((gene) => ({ key: gene.key, inherit: gene.origin })) }));
  const back = noahArtOrder(updated, lookup);
  assert.deepEqual(back.base, { kind: 'made', key: key(mix) });
  assert.equal(back.tone, 'plain');
  assert.ok(linesOf(back.prompt).includes('Coloring: give the creature the normal, natural body color (not the special color variant of IMAGE 1).'));
  assert.ok(back.summary.includes('体の色は、ふつうの色。'));
});

void test('注文書どおりに渡す絵の並び。セットに無い種は、科の代表の絵で代える。代えられない時は、無いと分かる', () => {
  const { book, lookup, roots, key } = desk();
  const zodiac = (species) => ZODIAC.includes(species);
  const second = fuse(book, [[roots.ushi, 3], [roots.tora, 1]]);
  assert.deepEqual(noahArtOrderImages(noahArtOrder(second, lookup), zodiac), [
    { image: 1, source: { kind: 'base', species: 'ushi' }, wanted: 'ushi', missing: false },
    { image: 2, source: { kind: 'base', species: 'tora' }, wanted: 'tora', missing: false },
  ]);
  // 土台が、先に描く合体の絵の時。
  const third = fuse(book, [[second, 3], [roots.usagi, 1]]);
  const images = noahArtOrderImages(noahArtOrder(third, lookup), zodiac);
  assert.deepEqual(images[0], { image: 1, source: { kind: 'made', key: key(second) }, wanted: null, missing: false });
  assert.deepEqual(images.slice(1).map((item) => [item.image, item.wanted]), noahArtOrder(third, lookup).references.map((item) => [item.image, item.species]));
  // キツネの絵が、セットに無い。同じ科のイヌの絵で代える（指示の文は、キツネのまま）。
  const fox = rootOf(book, 'kitsune');
  const order = noahArtOrder(fuse(book, [[roots.ushi, 3], [fox, 1]]), lookup);
  assert.ok(order.prompt.includes('IMAGE 2 is a fox'));
  assert.deepEqual(noahArtOrderImages(order, zodiac)[1], { image: 2, source: { kind: 'base', species: 'inu' }, wanted: 'kitsune', missing: false });
  assert.deepEqual(noahArtOrderImages(order, (species) => species === 'kitsune' || zodiac(species))[1], { image: 2, source: { kind: 'base', species: 'kitsune' }, wanted: 'kitsune', missing: false });
  assert.deepEqual(noahArtOrderImages(order, () => false).map((item) => item.missing), [true, true]);
});
