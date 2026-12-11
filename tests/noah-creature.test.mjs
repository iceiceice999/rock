// Agent の姿（合成獣）を決める式と絵（本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md）。
// 合格条件: 同じ記録からは、いつも同じ姿と同じ絵。合体のたびに変わる部位の数は、血の変わり方で決まる一番少ない数。
// 親が何個でも、部位をもらえるだけの血がある親は、全部が姿に出る。3 代目は 2 代目と同じ姿にならない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahFraction, noahFractionText, noahGenomeBook, noahGenomeFuse, noahGenomeRoot } from '../lib/noah-genome.ts';
import { NOAH_FAMILIES, NOAH_FAMILY_VIEW, NOAH_SLOTS, NOAH_SPECIES_LIST, noahCreatureSpecies, noahMixColor, noahTopicFamily } from '../lib/noah-creature-dex.ts';
import {
  NOAH_MARKS, NOAH_TONES, noahAncestry, noahEvolutionLine, noahFuseNames, noahInnate, noahPartStrength, noahPhenotype, noahPhenotypeParts, noahPhenotypePoints, noahSeats,
} from '../lib/noah-creature.ts';
import { noahCreatureGrowth, noahCreatureSvg } from '../lib/noah-creature-svg.ts';

const DAY = '2026-12-05';
/** 決めた種の 1 代目を作る（名前の番号を変えて、その種になる名前を探す。本番では、作り手は種を選べない）。 */
function rootOf(book, id, want = { tone: 'plain', mark: 'none' }, tag = '') {
  const kind = noahCreatureSpecies(id), topic = NOAH_FAMILY_VIEW[kind.family].topic;
  for (let i = 0; i < 50000; i += 1) {
    const ref = `${id}${tag}-${i}@1`;
    const innate = noahInnate({ ref, born: DAY, topic, seed: '' });
    if (innate.species === id && (!want.tone || innate.tone === want.tone) && (!want.mark || innate.mark === want.mark))
      return book.lookup(ref) ?? book.add(noahGenomeRoot({ ref, born: DAY, maker: `person:${id}`, topic }));
  }
  throw new Error(`その種になる名前が見つかりません: ${id}`);
}
let serial = 0;
/** parts: [[個体, 工程の数], ...]。own は、自分で書いた単位の数。 */
function fuse(book, parts, { topic, own = 0, maker = 'person:fuser' } = {}) {
  serial += 1;
  const units = [...parts.flatMap(([genome, count], i) => Array.from({ length: count }, (_, k) => ({ key: `s${i}-${k}`, by: genome }))), ...Array.from({ length: own }, (_, k) => ({ key: `own-${k}` }))];
  return book.add(noahGenomeFuse({ ref: `fused-${serial}@1`, born: DAY, maker, topic: topic ?? parts[0][0].topic, units }));
}
const seatsOf = (slots) => { const count = new Map(); for (const slot of NOAH_SLOTS) count.set(slots[slot].line, (count.get(slots[slot].line) ?? 0) + 1); return count; };
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

void test('図鑑: 科は 12、分野 1 つに科 1 つ。種は科ごとに 7 つ以上で、名前と数に欠けが無い', () => {
  assert.equal(NOAH_FAMILIES.length, 12);
  assert.equal(new Set(NOAH_FAMILIES.map((family) => NOAH_FAMILY_VIEW[family].topic)).size, 12);
  assert.equal(new Set(NOAH_FAMILIES.map((family) => NOAH_FAMILY_VIEW[family].kanji)).size, 12);
  assert.equal(noahTopicFamily('money'), 'ushi');
  assert.equal(noahTopicFamily('まだ無い分野'), 'tatsu');
  assert.equal(NOAH_SLOTS.length, 12);
  assert.equal(new Set(NOAH_SPECIES_LIST.map((kind) => kind.id)).size, NOAH_SPECIES_LIST.length);
  assert.equal(new Set(NOAH_SPECIES_LIST.map((kind) => kind.name)).size, NOAH_SPECIES_LIST.length);
  for (const family of NOAH_FAMILIES) assert.ok(NOAH_SPECIES_LIST.filter((kind) => kind.family === family).length >= 7, `${family} の種が少ない`);
  for (const kind of NOAH_SPECIES_LIST) {
    assert.match(kind.name, /^[ァ-ヶー]{2,8}$/u, `${kind.id} の名前はカタカナ`);
    assert.match(kind.id, /^[a-z]+$/u);
    for (const color of [kind.c1, kind.c2, kind.c3, kind.pc, kind.hc, kind.bc, kind.tc]) assert.match(color, /^#[0-9a-f]{6}$/u, `${kind.id} の色`);
    for (const slot of NOAH_SLOTS) assert.ok(Number.isInteger(kind.sig[slot]) && kind.sig[slot] >= 1 && kind.sig[slot] <= 9, `${kind.id} の ${slot} のらしさ`);
    // その部位に見える物が無い時は、らしさは 1（ほかの種の見える部位に、ゆずる）。
    if (kind.horns === 'none') assert.equal(kind.sig.horns, 1);
    if (kind.tail === 'none') assert.equal(kind.sig.tail, 1);
    if (kind.back === 'none') assert.equal(kind.sig.back, 1);
    if (kind.pattern === 'plain') assert.equal(kind.sig.pattern, 1);
  }
  // 相棒のソラと同じ動物（フクロウ）は、図鑑に入れない。
  assert.ok(!NOAH_SPECIES_LIST.some((kind) => /フクロウ|ミミズク/u.test(kind.name)));
  assert.equal(noahMixColor('#000000', '#ffffff', 0), '#000000');
  assert.equal(noahMixColor('#000000', '#ffffff', 1), '#ffffff');
});

void test('生まれつき: 分野で科が決まり、種・色あい・印は名前と種（たね）で決まる。版を上げても変わらない', () => {
  const a = noahInnate({ ref: 'alpha@1', born: DAY, topic: 'money', seed: '' });
  assert.deepEqual(noahInnate({ ref: 'alpha@1', born: DAY, topic: 'money', seed: '' }), a);
  assert.deepEqual(noahInnate({ ref: 'alpha@7', born: DAY, topic: 'money', seed: '' }), a, '版が違っても同じ個体');
  assert.equal(noahCreatureSpecies(a.species).family, 'ushi');
  assert.equal(a.line, 'alpha');
  // 種（たね）が違えば、別の生まれつき（名前を変えずに、台帳が決める値で変わる）。
  const seeded = Array.from({ length: 40 }, (_, i) => noahInnate({ ref: 'alpha@1', born: DAY, topic: 'money', seed: `seed-${i}` }));
  assert.ok(new Set(seeded.map((item) => `${item.species}/${item.tone}/${item.mark}`)).size > 8);
  // 出る割合は、表のとおり（6,000 匹で確かめる）。
  const many = Array.from({ length: 6000 }, (_, i) => noahInnate({ ref: `sample-${i}@1`, born: DAY, topic: 'media', seed: '' }));
  for (const tone of NOAH_TONES) {
    const rate = many.filter((item) => item.tone === tone.id).length / many.length;
    assert.ok(Math.abs(rate - tone.weight / 100) < 0.02, `${tone.label}: ${rate}`);
  }
  for (const mark of NOAH_MARKS) {
    const rate = many.filter((item) => item.mark === mark.id).length / many.length;
    assert.ok(Math.abs(rate - mark.weight / 100) < 0.025, `${mark.label}: ${rate}`);
  }
  const cats = NOAH_SPECIES_LIST.filter((kind) => kind.family === 'tora');
  for (const kind of cats) assert.ok(many.some((item) => item.species === kind.id), `${kind.name} が 1 匹も出ない`);
  for (const item of many) assert.ok(item.ear >= 0.86 && item.ear <= 1.16 && item.body >= 0.86 && item.body <= 1.16 && item.head >= 0.95 && item.head <= 1.05);
  // 後から種を足しても、前に生まれた個体の種は変わらない（since が生まれた日より後の種は、候補に入らない）。
  const later = [...NOAH_SPECIES_LIST, { ...noahCreatureSpecies('tora'), id: 'newcat', name: 'アタラシイネコ', since: '2027-01-01' }];
  for (let i = 0; i < 200; i += 1) {
    const genome = { ref: `old-${i}@1`, born: DAY, topic: 'media', seed: '' };
    assert.equal(noahInnate(genome, later).species, noahInnate(genome).species);
  }
  assert.ok(Array.from({ length: 300 }, (_, i) => noahInnate({ ref: `new-${i}@1`, born: '2027-02-01', topic: 'media', seed: '' }, later)).some((item) => item.species === 'newcat'));
});

void test('部位の数は、血の割合で配る（サント・ラグ方式）。合計はいつも 12', () => {
  const seats = (shares) => [...noahSeats(shares.map(([id, n, d]) => ({ id, share: noahFraction(n, d) })))].map(([id, count]) => `${id}:${count}`).join(' ');
  assert.equal(seats([['a', 1, 1]]), 'a:12');
  assert.equal(seats([['a', 1, 2], ['b', 1, 2]]), 'a:6 b:6');
  assert.equal(seats([['a', 3, 4], ['b', 1, 4]]), 'a:9 b:3');
  assert.equal(seats([['a', 1, 3], ['b', 1, 3], ['c', 1, 3]]), 'a:4 b:4 c:4');
  assert.equal(seats([['a', 11, 12], ['b', 1, 12]]), 'a:11 b:1');
  // 薄い血は、部位をもらえない事がある（姿には出ないが、血すじの内訳には残る）。
  assert.equal(seats([['a', 39, 40], ['b', 1, 40]]), 'a:12 b:0');
  assert.equal(seats(Array.from({ length: 12 }, (_, i) => [`p${String(i).padStart(2, '0')}`, 1, 12])), Array.from({ length: 12 }, (_, i) => `p${String(i).padStart(2, '0')}:1`).join(' '));
  // 分母がどれだけ大きくても、分数のまま比べる。
  const huge = BigInt(3) ** BigInt(400);
  const result = noahSeats([{ id: 'a', share: noahFraction(huge - BigInt(1), huge * BigInt(2)) }, { id: 'b', share: noahFraction(huge + BigInt(1), huge * BigInt(2)) }]);
  assert.equal(result.get('a') + result.get('b'), 12);
  assert.deepEqual([result.get('a'), result.get('b')], [6, 6]);
});

void test('1 代目は、生まれつきの種だけの姿。合体すると、血の割合の分だけ部位が入れ替わる', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), bird = rootOf(book, 'inko');
  const pure = noahPhenotype(cow, book.lookup);
  assert.equal(pure.name, 'ウシ');
  assert.equal(pure.generation, 1);
  assert.deepEqual(pure.changed, []);
  assert.equal(pure.main, null);
  assert.deepEqual(pure.species.map((item) => [item.id, noahFractionText(item.share), item.seats]), [['ushi', '1', 12]]);
  for (const slot of NOAH_SLOTS) assert.deepEqual(pure.slots[slot], { line: noahInnate(cow).line, species: 'ushi' });

  // ウシ 3 : インコ 1 → インコは 3 つの部位をもらう。顔・体の色・胴はウシのまま。
  const child = noahPhenotype(fuse(book, [[cow, 3], [bird, 1]]), book.lookup);
  assert.deepEqual(child.species.map((item) => [item.id, noahFractionText(item.share), item.seats]), [['ushi', '3/4', 9], ['inko', '1/4', 3]]);
  assert.equal(child.changed.length, 3);
  for (const slot of ['head', 'color1', 'body']) assert.equal(child.slots[slot].species, 'ushi', slot);
  // インコがもらうのは、インコらしい部位（つばさのある背中・羽の毛・尾）。
  assert.deepEqual([...child.changed].sort(), ['back', 'coat', 'tail']);
  assert.equal(child.main, cow.ref);
  assert.equal(child.kind, 'inko+ushi');
  const parts = noahPhenotypeParts(child);
  assert.equal(parts.length, 12);
  assert.equal(parts.find((part) => part.slot === 'back').species.name, 'インコ');
  assert.ok(parts.find((part) => part.slot === 'back').strength < parts.find((part) => part.slot === 'head').strength, '血の薄い種の部位は、弱く出る');
  assert.equal(noahPartStrength(1), 1);
  assert.ok(Math.abs(noahPartStrength(0) - 0.62) < 1e-9);
});

void test('同じ血でも、土台が違えば姿が違う（合体の順が、姿に残る）', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), bird = rootOf(book, 'inko');
  const cowFirst = noahPhenotype(fuse(book, [[cow, 1], [bird, 1]]), book.lookup);
  const birdFirst = noahPhenotype(fuse(book, [[bird, 1], [cow, 1]]), book.lookup);
  assert.deepEqual(cowFirst.species.map((item) => noahFractionText(item.share)), ['1/2', '1/2']);
  assert.deepEqual(birdFirst.species.map((item) => noahFractionText(item.share)), ['1/2', '1/2']);
  assert.equal(cowFirst.slots.head.species, 'ushi');
  assert.equal(birdFirst.slots.head.species, 'inko');
  assert.equal(cowFirst.slots.color1.species, 'ushi');
  assert.equal(birdFirst.slots.color1.species, 'inko');
  assert.notEqual(cowFirst.name, birdFirst.name);
  assert.ok(cowFirst.name.startsWith('ウ'), cowFirst.name);
  assert.notEqual(noahCreatureSvg(cowFirst), noahCreatureSvg(birdFirst));
  assert.equal(cowFirst.kind, birdFirst.kind, '型（動物の組み合わせ）は同じ');
});

void test('3 代目は 2 代目と同じ姿にならない。合体を重ねると、少しずつ変わる', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), cat = rootOf(book, 'tora');
  const second = fuse(book, [[cow, 1], [cat, 1]]);
  // 2 代目に、もう一度ウシを足す（Pokémon Fusion の方式なら、2 代目と同じ絵に戻る所）。
  const third = fuse(book, [[second, 1], [cow, 1]]);
  const a = noahPhenotype(second, book.lookup), b = noahPhenotype(third, book.lookup);
  assert.deepEqual(a.species.map((item) => [item.id, item.seats]), [['tora', 6], ['ushi', 6]]);
  assert.deepEqual(b.species.map((item) => [item.id, item.seats]), [['ushi', 9], ['tora', 3]]);
  assert.equal(b.generation, 3);
  assert.equal(b.changed.length, 3, '3 つの部位だけがウシへ戻る');
  assert.notEqual(noahCreatureSvg(a), noahCreatureSvg(b));

  // 10 代目まで。毎回、今の個体 3 : 新しい動物 1。変わる部位は、毎回ちょうど 3 つ。
  const order = ['tora', 'inko', 'usagi', 'ryu', 'kitsune', 'hitsuji', 'saru', 'uma', 'kame'];
  let current = cow;
  const looks = [noahCreatureSvg(noahPhenotype(cow, book.lookup))];
  for (const id of order) {
    current = fuse(book, [[current, 3], [rootOf(book, id), 1]]);
    const phenotype = noahPhenotype(current, book.lookup);
    assert.equal(phenotype.changed.length, 3, `${phenotype.generation} 代目`);
    looks.push(noahCreatureSvg(phenotype));
  }
  const last = noahPhenotype(current, book.lookup);
  assert.equal(last.generation, 10);
  assert.equal(new Set(looks).size, 10, '10 代ぶん、全部違う絵');
  assert.equal(last.slots.head.species, 'ushi', '1 代目のウシの顔は、部位を 1 つ持てる間は残る');
  assert.ok(last.species.filter((item) => item.seats > 0).length >= 6, '6 種より多くの動物が、姿に出ている');
  // 進化の道すじ: 1 代目から今までを、古い順に並べる。
  const line = noahEvolutionLine(current, book.lookup);
  assert.equal(line.length, 10);
  assert.equal(line[0].ref, cow.ref);
  assert.equal(line[9].ref, current.ref);
  assert.deepEqual(line.map((genome) => noahPhenotype(genome, book.lookup).generation), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

void test('親が 3 つ以上でも、全部の親が姿に出る（12 までは、どの親も 1 つ以上の部位を持つ）', () => {
  const book = noahGenomeBook();
  const three = noahPhenotype(fuse(book, ['ushi', 'tora', 'inko'].map((id) => [rootOf(book, id), 1])), book.lookup);
  assert.deepEqual(three.species.map((item) => item.seats), [4, 4, 4]);
  assert.equal(new Set(NOAH_SLOTS.map((slot) => three.slots[slot].species)).size, 3);

  const six = noahPhenotype(fuse(book, ['uma', 'hitsuji', 'saru', 'niwatori', 'inoshishi', 'kame'].map((id) => [rootOf(book, id), 1])), book.lookup);
  assert.deepEqual(six.species.map((item) => item.seats), [2, 2, 2, 2, 2, 2]);

  const ids = ['nezumi', 'ushi', 'tora', 'usagi', 'ryu', 'hebi', 'uma', 'hitsuji', 'saru', 'niwatori', 'inu', 'inoshishi'];
  const twelve = noahPhenotype(fuse(book, ids.map((id) => [rootOf(book, id), 1])), book.lookup);
  assert.deepEqual(twelve.species.map((item) => item.seats), Array(12).fill(1));
  assert.equal(new Set(NOAH_SLOTS.map((slot) => twelve.slots[slot].species)).size, 12, '十二支が、1 つずつ部位を持つ');
  assert.equal(twelve.slots.head.species, 'nezumi', '土台（最初の親）の顔が残る');
  // 見える物が無い部位（つの無し・しっぽ無し）を、わざわざ取らない: つのは、つのを持つ種が取る。
  assert.notEqual(noahCreatureSpecies(twelve.slots.horns.species).horns, 'none');
  assert.notEqual(noahCreatureSpecies(twelve.slots.back.species).back, 'none');
});

void test('変わる部位は、いつも一番少ない数。土台の顔は残る。割り当ては、点の合計が一番大きい（でたらめな合体 300 回で確かめる）', () => {
  const book = noahGenomeBook();
  const next = random(20261205);
  const pool = NOAH_SPECIES_LIST.filter((_, index) => index % 3 === 0).map((kind) => rootOf(book, kind.id, {}));
  /** 全部の配り方を数えて、点の合計の一番大きい値を出す（先祖が 3 人までの時だけ。同じ先祖の議席は入れ替えても同じなので、組み合わせで数える）。 */
  const bestByCounting = (lines, points) => {
    const distinct = [...new Set(lines)], rowOf = new Map(distinct.map((line) => [line, lines.indexOf(line)])), left = new Map(distinct.map((line) => [line, lines.filter((item) => item === line).length]));
    let best = -Infinity;
    const walk = (slot, total) => {
      if (slot === NOAH_SLOTS.length) { best = Math.max(best, total); return; }
      for (const line of distinct) {
        if (!left.get(line)) continue;
        left.set(line, left.get(line) - 1);
        walk(slot + 1, total + points[rowOf.get(line)][slot]);
        left.set(line, left.get(line) + 1);
      }
    };
    walk(0, 0);
    return best;
  };
  let checked = 0, counted = 0, headMoved = 0;
  for (let round = 0; round < 300; round += 1) {
    const count = 2 + Math.floor(next() * 3);
    const parts = Array.from({ length: count }, () => [pool[Math.floor(next() * pool.length)], 1 + Math.floor(next() * 4)]);
    // 同じ個体を 2 回選んだ時は、1 つにまとめる。
    const merged = new Map();
    for (const [genome, units] of parts) merged.set(genome.ref, [genome, (merged.get(genome.ref)?.[1] ?? 0) + units]);
    const child = fuse(book, [...merged.values()], { own: next() < 0.3 ? 1 + Math.floor(next() * 3) : 0, topic: ['money', 'media', 'dev', 'work', 'health'][Math.floor(next() * 5)] });
    pool.push(child);
    const phenotype = noahPhenotype(child, book.lookup);
    assert.equal(Object.keys(phenotype.slots).length, 12);
    assert.equal(phenotype.lines.reduce((sum, item) => sum + item.seats, 0), 12);
    assert.equal(phenotype.species.reduce((sum, item) => sum + item.seats, 0), 12);
    // 土台の姿（親が土台なら親の姿。自分が土台なら、自分の生まれつきの種だけの姿）。
    const self = noahInnate(child);
    const before = phenotype.main ? noahPhenotype(book.lookup(phenotype.main), book.lookup).slots : Object.fromEntries(NOAH_SLOTS.map((slot) => [slot, { line: self.line, species: self.species }]));
    const had = seatsOf(before), has = seatsOf(phenotype.slots);
    let keepable = 0;
    for (const [line, seats] of has) keepable += Math.min(seats, had.get(line) ?? 0);
    assert.equal(phenotype.changed.length, 12 - keepable, `変わる部位が一番少ない数ではない（${round} 回目）`);
    // 土台の顔は、その先祖が部位を 1 つでも持てる間は残る。
    if (has.get(before.head.line)) assert.equal(phenotype.slots.head.line, before.head.line, `顔が残っていない（${round} 回目）`);
    else headMoved += 1;
    // 割り当ては、点の合計が一番大きい配り方（全部の配り方を数えて確かめる）。
    const { lines, points } = noahPhenotypePoints(child, book.lookup);
    assert.equal(lines.length, 12);
    const total = NOAH_SLOTS.reduce((sum, slot, column) => { const row = lines.findIndex((line, index) => line === phenotype.slots[slot].line && !usedRows.has(index)); usedRows.add(row); return sum + points[row][column]; }, (usedRows.clear(), 0));
    if (new Set(lines).size <= 3) { assert.equal(total, bestByCounting(lines, points), `点の合計が一番大きくない（${round} 回目）`); counted += 1; }
    checked += 1;
  }
  assert.equal(checked, 300);
  assert.ok(counted >= 20, `全部の配り方を数えて確かめた回数: ${counted}`);
  assert.ok(headMoved >= 1, '顔の先祖が部位を持てなくなって、顔が替わった回もある');
  assert.ok(pool.some((genome) => noahPhenotype(genome, book.lookup).generation >= 6), '深い家系ができている');
});
const usedRows = new Set();

void test('血の薄い先祖は、一番その動物らしい部位を残す（ウサギなら耳、キツネならしっぽ）', () => {
  const book = noahGenomeBook();
  const rabbit = rootOf(book, 'usagi'), fox = rootOf(book, 'kitsune'), cow = rootOf(book, 'ushi'), boar = rootOf(book, 'inoshishi');
  // ウサギの系統を土台にしたまま、ウシを足し続ける（ウサギの血は 2/3 → 1/3 → 1/6）。
  const first = fuse(book, [[rabbit, 2], [cow, 1]]), second = fuse(book, [[first, 1], [cow, 1]]), third = fuse(book, [[second, 1], [cow, 1]]);
  const of = (genome) => noahPhenotype(genome, book.lookup);
  const rabbitSlots = (genome) => NOAH_SLOTS.filter((slot) => of(genome).slots[slot].species === 'usagi').sort();
  assert.equal(of(third).main, second.ref, '同じ数の工程なら、先に書いた方が土台');
  // 血が 1/3（部位 4 つ）: 顔・耳・体の色・胴を残す。
  assert.deepEqual(of(second).species.map((item) => [item.id, item.seats]), [['ushi', 8], ['usagi', 4]]);
  assert.deepEqual(rabbitSlots(second), ['body', 'color1', 'ears', 'head']);
  // 血が 1/6（部位 2 つ）: 顔と耳を残す（体の色や胴より、耳の方がウサギらしい）。
  assert.deepEqual(of(third).species.map((item) => [item.id, item.seats]), [['ushi', 10], ['usagi', 2]]);
  assert.deepEqual(rabbitSlots(third), ['ears', 'head']);
  // ウシが土台の時（ウシの工程の方が多い）は、ウサギは、ウシが特に持っていない所（耳）に入る。
  const onCow = of(fuse(book, [[rabbit, 1], [cow, 5]]));
  assert.equal(onCow.main, cow.ref, '工程が多い方が土台');
  assert.equal(onCow.slots.head.species, 'ushi');
  assert.equal(onCow.slots.ears.species, 'usagi');
  // 血が半分より濃い土台は、顔・体の色・胴を全部残す。
  const half = noahPhenotype(fuse(book, [[rabbit, 1], [fox, 1]]), book.lookup);
  for (const slot of ['head', 'color1', 'body', 'ears']) assert.equal(half.slots[slot].species, 'usagi', slot);
  assert.equal(half.slots.tail.species, 'kitsune', 'キツネは、しっぽをくれる');
  // キツネを 1 工程だけ足した時（キツネの部位は 1 つ）: しっぽが入る。
  const dash = noahPhenotype(fuse(book, [[boar, 11], [fox, 1]]), book.lookup);
  assert.deepEqual(dash.changed, ['tail']);
  assert.equal(dash.slots.tail.species, 'kitsune');
});

void test('自分で書いた単位が一番多い個体は、自分の分野の動物が土台になる', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), bird = rootOf(book, 'inko');
  const mine = fuse(book, [[cow, 1], [bird, 1]], { own: 4, topic: 'research' });
  const phenotype = noahPhenotype(mine, book.lookup);
  const self = noahInnate(mine);
  assert.equal(noahCreatureSpecies(self.species).family, 'inu');
  assert.equal(phenotype.main, null);
  assert.equal(phenotype.slots.head.line, self.line);
  assert.deepEqual(phenotype.species.map((item) => [noahCreatureSpecies(item.id).family, noahFractionText(item.share), item.seats]), [['inu', '2/3', 8], ['tori', '1/6', 2], ['ushi', '1/6', 2]]);
  assert.equal(phenotype.changed.length, 4);
  // 記録に入れる前の下書きでも、姿を出せる。
  const draft = noahGenomeFuse({ ref: 'draft@1', born: DAY, maker: 'person:me', topic: 'money', units: [{ key: 'a', by: cow }, { key: 'b', by: bird }, { key: 'c' }] });
  assert.equal(noahPhenotype(draft, book.lookup).lines.length, 3);
});

void test('更新（同じ個体の次の版）では、姿は変わらない。部品を足した時だけ、その分が変わる', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), bird = rootOf(book, 'inko'), fox = rootOf(book, 'kitsune');
  const first = book.add(noahGenomeFuse({ ref: 'combo@1', born: DAY, maker: 'person:m', topic: 'money', units: [{ key: 'a', by: cow }, { key: 'b', by: cow }, { key: 'c', by: bird }] }));
  // 同じ単位のまま、版だけ上げる。
  const same = book.add(noahGenomeFuse({ ref: 'combo@2', born: DAY, maker: 'person:m', topic: 'money', previous: first,
    units: [{ key: 'a', inherit: cow.ref }, { key: 'b', inherit: cow.ref }, { key: 'c', inherit: bird.ref }] }));
  const one = noahPhenotype(first, book.lookup), two = noahPhenotype(same, book.lookup);
  assert.deepEqual(two.slots, one.slots);
  assert.deepEqual(two.changed, []);
  assert.equal(two.generation, one.generation);
  assert.equal(two.updates, 1);
  assert.equal(two.name, one.name);
  // 工程を 1 つ足す（キツネ）。4 つの単位のうち 1 つ → 3 つの部位だけ変わる。
  const more = book.add(noahGenomeFuse({ ref: 'combo@3', born: DAY, maker: 'person:m', topic: 'money', previous: same,
    units: [{ key: 'a', inherit: cow.ref }, { key: 'b', inherit: cow.ref }, { key: 'c', inherit: bird.ref }, { key: 'd', by: fox }] }));
  const three = noahPhenotype(more, book.lookup);
  assert.equal(three.changed.length, 3);
  assert.ok(three.changed.every((slot) => three.slots[slot].species === 'kitsune'));
  assert.equal(three.slots.tail.species, 'kitsune', 'キツネらしい部位（しっぽ）が入る');
});

void test('名前: 同じ音でつなぐ。画面に出したくない並びと、他社のキャラクターの名前は作らない', () => {
  assert.equal(noahFuseNames('リュウ', 'ウサギ'), 'リュウサギ');
  assert.equal(noahFuseNames('カメ', 'キツネ'), 'カツネ');
  assert.equal(noahFuseNames('ウシ', 'トラ'), 'ウシラ');
  // 後ろの名前が短くて切れない時は、後ろの名前を全部使う。
  assert.equal(noahFuseNames('ネズミ', 'ヌー'), 'ネズヌー');
  // 切った結果が出したくない並びになる時は、別の切り方にする（ウ ＋ ンコ にはしない）。
  assert.equal(noahFuseNames('ウシ', 'インコ'), 'ウインコ');
  const blocked = ['ウンコ', 'ウンチ', 'チンコ', 'マンコ', 'シコ', 'クソ', 'バカ', 'アホ', 'エロ', 'シネ', 'ピカチュ', 'ポケモン', 'マリオ', 'ソニック'];
  for (const a of NOAH_SPECIES_LIST) for (const b of NOAH_SPECIES_LIST) {
    if (a === b) continue;
    const name = noahFuseNames(a.name, b.name);
    assert.ok(name.length >= 3 && name.length <= 10, `${a.name}+${b.name} → ${name}`);
    assert.match(name, /^[ァ-ヶー]+$/u);
    assert.ok(!/^[ァィゥェォッャュョヮーン]/u.test(name), name);
    assert.ok(!blocked.some((word) => name.includes(word)), `${a.name}+${b.name} → ${name}`);
    assert.ok(!/(.)\1\1/u.test(name), `同じ字が 3 つ続く: ${name}`);
    assert.equal(noahFuseNames(a.name, b.name), name, '同じ入力なら同じ名前');
  }
});

void test('絵: 同じ姿なら同じ SVG。数の欠けが無く、飾りは別の層で足せる', () => {
  const book = noahGenomeBook();
  const svgOk = (svg, note) => {
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"') && svg.endsWith('</svg>'), note);
    assert.ok(!/NaN|undefined|Infinity|null/u.test(svg), `${note}: 数の欠け`);
    assert.equal((svg.match(/<g[ >]/gu) ?? []).length, (svg.match(/<\/g>/gu) ?? []).length, `${note}: g の対応`);
    assert.equal((svg.match(/<clipPath /gu) ?? []).length, 2, note);
    assert.ok(svg.length < 30000, `${note}: 大きすぎる（${svg.length}）`);
  };
  // 図鑑の全部の種（色あい・印はおまかせ）。
  const roots = NOAH_SPECIES_LIST.map((kind) => rootOf(book, kind.id, {}));
  for (const genome of roots) svgOk(noahCreatureSvg(noahPhenotype(genome, book.lookup)), genome.ref);
  // 色あいと印の全部。
  for (const tone of NOAH_TONES) for (const mark of NOAH_MARKS) svgOk(noahCreatureSvg(noahPhenotype(rootOf(book, 'kitsune', { tone: tone.id, mark: mark.id }, 'v'), book.lookup)), `${tone.id}/${mark.id}`);
  assert.notEqual(noahCreatureSvg(noahPhenotype(rootOf(book, 'kitsune', { tone: 'plain', mark: 'none' }, 'v'), book.lookup)), noahCreatureSvg(noahPhenotype(rootOf(book, 'kitsune', { tone: 'gold', mark: 'none' }, 'v'), book.lookup)));
  // でたらめな合体 200 回。
  const next = random(7);
  const pool = [...roots];
  for (let round = 0; round < 200; round += 1) {
    const a = pool[Math.floor(next() * pool.length)], b = pool[Math.floor(next() * pool.length)];
    if (a.ref === b.ref) continue;
    const child = fuse(book, [[a, 1 + Math.floor(next() * 3)], [b, 1 + Math.floor(next() * 3)]]);
    pool.push(child);
    const phenotype = noahPhenotype(child, book.lookup);
    const svg = noahCreatureSvg(phenotype, { gear: { rank: Math.floor(next() * 4), medal: Math.floor(next() * 4), scarf: Math.floor(next() * 4), item: next() < 0.5, aura: Math.floor(next() * 4), frame: Math.floor(next() * 4) } });
    svgOk(svg, child.ref);
    assert.equal(noahCreatureSvg(phenotype), noahCreatureSvg(noahPhenotype(child, book.lookup)));
  }
  // 記録を作り直しても、同じ絵（同じ記録からは、いつも同じ絵）。
  const again = noahGenomeBook(book.all());
  const sample = pool[pool.length - 1];
  assert.equal(noahCreatureSvg(noahPhenotype(sample, again.lookup)), noahCreatureSvg(noahPhenotype(sample, book.lookup)));
  // 飾りと札。
  const phenotype = noahPhenotype(roots[0], book.lookup);
  const plain = noahCreatureSvg(phenotype);
  assert.ok(plain.includes('aria-hidden="true"'));
  assert.ok(noahCreatureSvg(phenotype, { label: 'ネズミ <1 代目>' }).includes('role="img" aria-label="ネズミ 1 代目"'));
  assert.ok(!noahCreatureSvg(phenotype, { background: false }).includes('<rect'));
  assert.notEqual(noahCreatureSvg(phenotype, { gear: { rank: 3 } }), plain);
  // はちまきは、段ごとに違う絵（白・赤・金）。
  assert.equal(new Set([0, 1, 2, 3].map((rank) => noahCreatureSvg(phenotype, { gear: { rank } }))).size, 4);
  assert.notEqual(noahCreatureSvg(phenotype, { gear: { medal: 1 } }), noahCreatureSvg(phenotype, { gear: { medal: 2 } }));
  assert.ok(noahCreatureSvg(phenotype, { resting: true }).includes('grayscale'));
  // 代を重ねるほど、少し大きく描く。
  assert.ok(Math.abs(noahCreatureGrowth(1) - 0.8) < 1e-9);
  assert.ok(noahCreatureGrowth(2) > noahCreatureGrowth(1) && noahCreatureGrowth(10) > noahCreatureGrowth(5) && noahCreatureGrowth(1000) <= 1);
});

void test('絵は、1 枚の SVG として開ける（1 つの札に、同じ属性を 2 回書かない）', () => {
  // 同じ属性が 2 回あると、ブラウザは、ページの中に書いた SVG としては読む（1 回目だけを使う）。
  // しかし、1 枚の絵（<img> や、絵のファイル）としては開けない。絵のセットの見本と、絵の書き出しで困る。
  const book = noahGenomeBook();
  const twice = (svg) => (svg.match(/<[a-zA-Z][^>]*>/gu) ?? []).filter((tag) => {
    const names = [...tag.matchAll(/\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)=/gu)].map((found) => found[1]);
    return new Set(names).size !== names.length;
  });
  assert.deepEqual(twice('<svg><path d="M0 0" stroke-width="2.2" fill="red" stroke-width="1.6"/></svg>'), ['<path d="M0 0" stroke-width="2.2" fill="red" stroke-width="1.6"/>']);
  const full = { rank: 3, medal: 3, scarf: 3, item: true, aura: 3, frame: 3 };
  const roots = NOAH_SPECIES_LIST.map((kind) => rootOf(book, kind.id, {}));
  for (const genome of roots) {
    const phenotype = noahPhenotype(genome, book.lookup);
    for (const svg of [noahCreatureSvg(phenotype), noahCreatureSvg(phenotype, { gear: full, label: `${phenotype.name}。1 代目` }), noahCreatureSvg(phenotype, { gear: { rank: 2, medal: 1 }, resting: true, background: false })]) assert.deepEqual(twice(svg), [], genome.ref);
  }
  // 色あいと印の全部と、でたらめな合体 100 回。
  for (const tone of NOAH_TONES) for (const mark of NOAH_MARKS) assert.deepEqual(twice(noahCreatureSvg(noahPhenotype(rootOf(book, 'ushi', { tone: tone.id, mark: mark.id }, 'x'), book.lookup), { gear: full })), [], `${tone.id}/${mark.id}`);
  const next = random(11);
  const pool = [...roots];
  for (let round = 0; round < 100; round += 1) {
    const a = pool[Math.floor(next() * pool.length)], b = pool[Math.floor(next() * pool.length)];
    if (a.ref === b.ref) continue;
    const child = fuse(book, [[a, 1 + Math.floor(next() * 3)], [b, 1 + Math.floor(next() * 3)]]);
    pool.push(child);
    assert.deepEqual(twice(noahCreatureSvg(noahPhenotype(child, book.lookup), { gear: full })), [], child.ref);
  }
});

void test('血すじの内訳: 何が何割かを、分数のまま出す。組み合わせただけの人は、血には入らず、組み合わせた人として残る', () => {
  const book = noahGenomeBook();
  const cow = rootOf(book, 'ushi'), bird = rootOf(book, 'inko'), fox = rootOf(book, 'kitsune');
  const first = fuse(book, [[cow, 2], [bird, 1]], { maker: 'person:combiner-1' });
  const second = fuse(book, [[first, 3], [fox, 1]], { maker: 'person:combiner-2', own: 2, topic: 'research' });
  const ancestry = noahAncestry(second, book.lookup);
  const sum = (rows) => rows.reduce((total, row) => total + Number(row.share.n) / Number(row.share.d), 0);
  for (const rows of [ancestry.lines, ancestry.species, ancestry.families, ancestry.makers]) assert.ok(Math.abs(sum(rows) - 1) < 1e-12);
  assert.deepEqual(ancestry.makers.map((row) => [row.key, noahFractionText(row.share)]), [['person:combiner-2', '1/3'], ['person:ushi', '1/3'], ['person:inko', '1/6'], ['person:kitsune', '1/6']]);
  // 1 回目に組み合わせた人は、単位を書いていないので、血は 0。組み合わせた人の列には残る。
  assert.ok(!ancestry.makers.some((row) => row.key === 'person:combiner-1'));
  assert.deepEqual(ancestry.combiners.map((row) => [row.maker, row.generation]), [['person:combiner-1', 2], ['person:combiner-2', 3]]);
  assert.deepEqual(ancestry.families.map((row) => row.key).sort(), ['inu', 'tori', 'ushi']);
  assert.equal(ancestry.species.find((row) => row.key === 'ushi').label, 'ウシ');
});
