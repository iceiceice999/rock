// Agent の遺伝子の記録（本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md）。
// 合格条件: 合体・作り替え・更新を何回重ねても、親の単位が 1 つも消えない。血の割合の合計は、ちょうど 1。
// 記録を 1 か所でも書き換えると、検査が見つける。同じ入力からは、いつも同じ記録。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  NoahGenomeError, noahBlood, noahBloodBy, noahBloodTotal, noahFraction, noahFractionNumber, noahFractionParts, noahFractionText, noahGeneration, noahGenomeAncestors, noahGenomeBook, noahGenomeDiff,
  noahGenomeFuse, noahGenomeLine, noahGenomeRoot, noahGenomeVerify, noahSha256, noahUpdates,
} from '../lib/noah-genome.ts';

const DAY = '2026-12-05';
const root = (id, maker = `person:${id}`, topic = 'money') => noahGenomeRoot({ ref: `${id}@1`, born: DAY, maker, topic });
const shares = (blood) => Object.fromEntries([...blood].map(([ref, share]) => [ref, noahFractionText(share)]));
const code = (run) => { try { run(); } catch (error) { assert.ok(error instanceof NoahGenomeError, String(error)); return error.code; } return null; };

void test('SHA-256 は、Node の実装と同じ答えを返す（長さの境目・日本語を含む）', () => {
  assert.equal(noahSha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(noahSha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const length of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 121, 1000]) {
    const sample = 'x'.repeat(length);
    assert.equal(noahSha256(sample), createHash('sha256').update(sample).digest('hex'), `長さ ${length}`);
  }
  const japanese = '頭はウシ、体はインコ。3 代目。';
  assert.equal(noahSha256(japanese), createHash('sha256').update(japanese).digest('hex'));
});

void test('親のいない個体は 1 代目で、血は全部自分。合体した子は、単位の数の割合で血を受け継ぐ', () => {
  const book = noahGenomeBook();
  const a = book.add(root('a')), b = book.add(root('b'));
  assert.deepEqual(shares(noahBlood(a, book.lookup)), { 'a@1': '1' });
  assert.equal(noahGeneration(a, book.lookup), 1);
  assert.deepEqual(noahGenomeVerify(a, book.lookup), []);

  // A が 2 工程、B が 1 工程をやる子。
  const child = book.add(noahGenomeFuse({ ref: 'child@1', born: DAY, maker: 'person:c', topic: 'work',
    units: [{ key: 'research', by: a }, { key: 'check', by: a }, { key: 'write', by: b }] }));
  assert.deepEqual(shares(noahBlood(child, book.lookup)), { 'a@1': '2/3', 'b@1': '1/3' });
  assert.equal(noahGeneration(child, book.lookup), 2);
  assert.deepEqual(child.parents.map((p) => [p.ref, p.relation, p.hash]), [['a@1', 'part', a.hash], ['b@1', 'part', b.hash]]);
  assert.deepEqual(noahGenomeVerify(child, book.lookup), []);
  // 同じ入力からは、同じ記録。
  assert.equal(noahGenomeFuse({ ref: 'child@1', born: DAY, maker: 'person:c', topic: 'work',
    units: [{ key: 'research', by: a }, { key: 'check', by: a }, { key: 'write', by: b }] }).hash, child.hash);
  // 工程の順を変えると、別の記録（順は中身の一部）。
  assert.notEqual(noahGenomeFuse({ ref: 'child@1', born: DAY, maker: 'person:c', topic: 'work',
    units: [{ key: 'write', by: b }, { key: 'research', by: a }, { key: 'check', by: a }] }).hash, child.hash);
});

void test('3 代目は 2 代目と同じ血にならない。合体した個体どうしの合体でも、元の個体までさかのぼれる', () => {
  const book = noahGenomeBook();
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => book.add(root(id)));
  const ab = book.add(noahGenomeFuse({ ref: 'ab@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: '1', by: a }, { key: '2', by: b }] }));
  const cd = book.add(noahGenomeFuse({ ref: 'cd@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: '1', by: c }, { key: '2', by: d }] }));
  // 合体した個体に、もう 1 回 A を足す: 2 代目（A 1/2・B 1/2）と違う血になる。
  const aba = book.add(noahGenomeFuse({ ref: 'aba@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: '1', by: ab }, { key: '2', by: a }] }));
  assert.deepEqual(shares(noahBlood(ab, book.lookup)), { 'a@1': '1/2', 'b@1': '1/2' });
  assert.deepEqual(shares(noahBlood(aba, book.lookup)), { 'a@1': '3/4', 'b@1': '1/4' });
  assert.equal(noahGeneration(aba, book.lookup), 3);
  // 合体した個体どうし（AB が 3 工程、CD が 1 工程）。
  const big = book.add(noahGenomeFuse({ ref: 'big@1', born: DAY, maker: 'm', topic: 'work',
    units: [{ key: '1', by: ab }, { key: '2', by: ab }, { key: '3', by: ab }, { key: '4', by: cd }] }));
  assert.deepEqual(shares(noahBlood(big, book.lookup)), { 'a@1': '3/8', 'b@1': '3/8', 'c@1': '1/8', 'd@1': '1/8' });
  assert.equal(noahGeneration(big, book.lookup), 3);
  const total = noahBloodTotal(noahBlood(big, book.lookup));
  assert.deepEqual([total.n, total.d], [1n, 1n]);
  // 同じ祖先が 2 つの道から入る時は、血が足される（血量）。
  const again = book.add(noahGenomeFuse({ ref: 'again@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: '1', by: big }, { key: '2', by: aba }] }));
  assert.deepEqual(shares(noahBlood(again, book.lookup)), { 'a@1': '9/16', 'b@1': '5/16', 'c@1': '1/16', 'd@1': '1/16' });
  assert.equal(noahGeneration(again, book.lookup), 4);
});

void test('その合体のために書いた単位は、自分の血になる。組み合わせただけの人の血は 0', () => {
  const book = noahGenomeBook();
  const a = book.add(root('a', 'person:alice')), b = book.add(root('b', 'person:bob'));
  const only = book.add(noahGenomeFuse({ ref: 'only@1', born: DAY, maker: 'person:carol', topic: 'work', units: [{ key: '1', by: a }, { key: '2', by: b }] }));
  const glued = book.add(noahGenomeFuse({ ref: 'glued@1', born: DAY, maker: 'person:carol', topic: 'work', units: [{ key: '1', by: a }, { key: 'glue' }, { key: '2', by: b }, { key: 'glue-2' }] }));
  const by = (genome) => Object.fromEntries([...noahBloodBy(noahBlood(genome, book.lookup), book.lookup, (g) => g.maker)].map(([maker, share]) => [maker, noahFractionText(share)]));
  assert.deepEqual(by(only), { 'person:alice': '1/2', 'person:bob': '1/2' }, '組み合わせただけの人（carol）は、血の内訳に出ない');
  assert.deepEqual(by(glued), { 'person:carol': '1/2', 'person:alice': '1/4', 'person:bob': '1/4' });
  assert.equal(only.maker, 'person:carol', '作った人としては、記録に残る');
});

void test('元にして作る・更新する: 使わなくなった単位は眠って残る。子孫が起こすと、元の持ち主の単位として戻る', () => {
  const book = noahGenomeBook();
  const [a, b, c] = ['a', 'b', 'c'].map((id) => book.add(root(id)));
  const first = book.add(noahGenomeFuse({ ref: 'x@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: 'research', by: a }, { key: 'write', by: b }] }));
  // 更新: 書く工程を C に替える。B の単位は眠る。
  const second = book.add(noahGenomeFuse({ ref: 'x@2', born: DAY, maker: 'm', topic: 'work', previous: first,
    units: [{ key: 'research', inherit: 'a@1' }, { key: 'write-c', by: c }] }));
  assert.deepEqual(second.dormant, [{ key: 'write', origin: 'b@1', from: 'x@1' }]);
  assert.deepEqual(shares(noahBlood(second, book.lookup)), { 'a@1': '1/2', 'c@1': '1/2' });
  assert.equal(noahGeneration(second, book.lookup), 2, '更新では、代は進まない');
  assert.deepEqual([noahUpdates(first, book.lookup), noahUpdates(second, book.lookup)], [0, 1]);
  assert.deepEqual(noahGenomeVerify(second, book.lookup), []);
  const diff = noahGenomeDiff(second, first);
  assert.deepEqual([diff.kept.map((g) => g.key), diff.slept.map((g) => g.key), diff.added.map((g) => g.key), diff.woke], [['research'], ['write'], ['write-c'], []]);

  // 別の個体が x@2 を元にして、眠っていた B の単位を起こす。
  const fork = book.add(noahGenomeFuse({ ref: 'y@1', born: DAY, maker: 'n', topic: 'work', bases: [second],
    units: [{ key: 'research', inherit: 'a@1' }, { key: 'write', inherit: 'b@1' }] }));
  assert.deepEqual(shares(noahBlood(fork, book.lookup)), { 'a@1': '1/2', 'b@1': '1/2' });
  assert.deepEqual(fork.dormant, [{ key: 'write-c', origin: 'c@1', from: 'x@2' }], '今度は C の単位が眠る。消えない');
  assert.equal(noahGeneration(fork, book.lookup), 3);
  assert.deepEqual(noahGenomeDiff(fork, second).woke, [{ key: 'write', origin: 'b@1' }]);
  assert.deepEqual(noahGenomeVerify(fork, book.lookup), []);
  // 元にした親に無い単位を「受け継いだ」とは書けない。
  assert.equal(code(() => noahGenomeFuse({ ref: 'z@1', born: DAY, maker: 'n', topic: 'work', bases: [second], units: [{ key: 'write', inherit: 'zzz@1' }] })), 'GENOME_INHERIT');
});

void test('書き換えは見つかる: 単位を消す・親を替える・血を変える、のどれも検査が落ちる', () => {
  const book = noahGenomeBook();
  const [a, b] = ['a', 'b'].map((id) => book.add(root(id)));
  const first = book.add(noahGenomeFuse({ ref: 'x@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: 'research', by: a }, { key: 'write', by: b }] }));
  const second = book.add(noahGenomeFuse({ ref: 'x@2', born: DAY, maker: 'm', topic: 'work', previous: first, units: [{ key: 'research', inherit: 'a@1' }] }));
  assert.deepEqual(noahGenomeVerify(second, book.lookup), []);
  const codes = (genome, lookup = book.lookup) => noahGenomeVerify(genome, lookup).map((p) => p.code).sort();
  // 眠っている単位を、記録から消す。
  assert.deepEqual(codes({ ...second, dormant: [] }), ['HASH', 'LOST']);
  // 働いている単位の持ち主を書き換える。
  assert.deepEqual(codes({ ...second, active: [{ key: 'research', origin: 'b@1' }] }), ['HASH', 'LOST', 'UNIT_ORIGIN']);
  // 親の記録を、後から別の中身にすり替える。
  const fake = noahGenomeFuse({ ref: 'x@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: 'research', by: a }] });
  const swapped = (ref) => (ref === 'x@1' ? fake : book.lookup(ref));
  assert.ok(codes(second, swapped).includes('PARENT_HASH'));
  // 親の記録が無い。
  assert.ok(codes(second, (ref) => (ref === 'x@1' ? undefined : book.lookup(ref))).includes('PARENT_MISSING'));
  // 登録済みの記録は、同じ名前で書き換えられない。
  assert.equal(code(() => book.add(fake)), 'GENOME_REWRITE');
  // 循環した記録（手で作った物）は、血を計算する前に止まる。
  const loopA = { ...a, ref: 'la@1', active: [{ key: 'k', origin: 'lb@1' }] }, loopB = { ...a, ref: 'lb@1', active: [{ key: 'k', origin: 'la@1' }] };
  assert.equal(code(() => noahBlood(loopA, (ref) => ({ 'la@1': loopA, 'lb@1': loopB })[ref])), 'GENOME_CYCLE');
});

void test('入力の誤り: 同じ名前の単位・自分を親にする・名前の形の誤りは、作る前に止まる', () => {
  const a = root('a');
  const make = (extra) => () => noahGenomeFuse({ ref: 'x@1', born: DAY, maker: 'm', topic: 'work', units: [{ key: '1', by: a }], ...extra });
  assert.equal(code(make({ units: [{ key: '1', by: a }, { key: '1', by: a }] })), 'GENOME_UNIT_DUP');
  assert.equal(code(make({ units: [] })), 'GENOME_UNITS');
  assert.equal(code(make({ ref: 'no-version' })), 'GENOME_REF');
  assert.equal(code(make({ born: '2026/12/05' })), 'GENOME_BORN');
  assert.equal(code(make({ ref: 'a@1' })), 'GENOME_SELF');
  assert.equal(code(make({ previous: root('other') })), 'GENOME_PREVIOUS');
  assert.equal(code(() => noahFraction(1, 0)), 'FRACTION_ZERO');
});

/** 決まった種から、いつも同じ並びの数を出す（試験の中だけで使う）。 */
function numbers(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
}

void test('300 体の家系を機械で作る: どの個体も検査に通り、血の合計は 1、親の単位は 1 つも消えない。作り直しても同じ記録', () => {
  const build = () => {
    const next = numbers(20261205);
    const pick = (list) => list[Math.floor(next() * list.length)];
    const book = noahGenomeBook();
    const all = [];
    for (let i = 0; i < 24; i += 1) all.push(book.add(root(`r${i}`, `person:${i % 7}`, ['money', 'dev', 'life'][i % 3])));
    for (let i = 0; i < 276; i += 1) {
      const kind = next();
      const id = `g${i}`;
      if (kind < 0.55) {
        // 部品として使う合体（2〜5 個の親。合体した個体も親になる）。
        const count = 2 + Math.floor(next() * 4);
        const units = Array.from({ length: count }, (_, n) => ({ key: `s${n}`, by: pick(all) }));
        if (next() < 0.3) units.push({ key: 'glue' });
        all.push(book.add(noahGenomeFuse({ ref: `${id}@1`, born: DAY, maker: `person:${i % 11}`, topic: 'work', units })));
      } else {
        // 元にして作る・更新する（単位を半分ほど残し、1 つ足す）。
        const base = pick(all.filter((g) => g.parents.length));
        const update = kind > 0.85;
        const keep = base.active.filter(() => next() < 0.6).map((gene) => ({ key: gene.key, inherit: gene.origin }));
        const wake = base.dormant.filter(() => next() < 0.3).filter((gene) => !keep.some((k) => k.key === gene.key)).map((gene) => ({ key: gene.key, inherit: gene.origin }));
        const seen = new Set();
        const units = [...keep, ...wake].filter((unit) => !seen.has(unit.key) && seen.add(unit.key));
        units.push({ key: `new-${i}`, by: pick(all.filter((g) => g.ref !== base.ref)) });
        const ref = update ? `${base.ref.split('@')[0]}@${Number(base.ref.split('@')[1]) + 100 + i}` : `${id}@1`;
        all.push(book.add(noahGenomeFuse({ ref, born: DAY, maker: `person:${i % 5}`, topic: 'work', units, ...(update ? { previous: base } : { bases: [base] }) })));
      }
    }
    return { book, all };
  };
  const { book, all } = build();
  assert.equal(all.length, 300);
  let deepest = 0, dormant = 0;
  for (const genome of all) {
    assert.deepEqual(noahGenomeVerify(genome, book.lookup), [], genome.ref);
    const blood = noahBlood(genome, book.lookup);
    const total = noahBloodTotal(blood);
    assert.deepEqual([total.n, total.d], [1n, 1n], genome.ref);
    for (const share of blood.values()) assert.ok(share.n > 0n, '血が 0 以下の祖先は、内訳に出ない');
    // 元にした親・前の版の単位は、全部残っている。
    for (const link of genome.parents.filter((p) => p.relation !== 'part')) {
      const parent = book.lookup(link.ref);
      const here = new Set([...genome.active, ...genome.dormant].map((g) => `${g.origin}|${g.key}`));
      for (const gene of [...parent.active, ...parent.dormant]) assert.ok(here.has(`${gene.origin}|${gene.key}`), `${genome.ref}: ${gene.key} が消えた`);
    }
    deepest = Math.max(deepest, noahGeneration(genome, book.lookup));
    dormant += genome.dormant.length;
  }
  assert.ok(deepest >= 6, `一番深い個体は ${deepest} 代目`);
  assert.ok(dormant > 50, `眠っている単位は ${dormant} 個`);
  // 作り直しても、全部同じ hash。
  assert.deepEqual(build().all.map((g) => g.hash), all.map((g) => g.hash));
});

void test('生まれた日・生まれた時の分野・種（たね）は、更新しても変わらない（姿の元になる値を、後から変えられない）', () => {
  const book = noahGenomeBook();
  const plain = noahGenomeRoot({ ref: 'a@1', born: DAY, maker: 'm', topic: 'money' });
  const seeded = book.add(noahGenomeRoot({ ref: 'a@1', born: DAY, maker: 'm', topic: 'money', seed: 'ledger-head-0001' }));
  assert.equal(plain.seed, '');
  assert.equal(seeded.seed, 'ledger-head-0001');
  assert.notEqual(plain.hash, seeded.hash, '種（たね）は hash の元に入る');
  assert.deepEqual(noahGenomeVerify(seeded, book.lookup), []);
  // 更新: 種（たね）を書かなければ、前の版の種を引き継ぐ。
  const next = book.add(noahGenomeFuse({ ref: 'a@2', born: DAY, maker: 'm', topic: 'money', previous: seeded, units: [{ key: 'self', inherit: 'a@1' }, { key: 'more' }] }));
  assert.equal(next.seed, 'ledger-head-0001');
  assert.deepEqual(noahGenomeVerify(next, book.lookup), []);
  const update = (change) => code(() => noahGenomeFuse({ ref: 'a@3', born: DAY, maker: 'm', topic: 'money', previous: next, units: [{ key: 'self', inherit: 'a@1' }], ...change }));
  assert.equal(update({}), null);
  assert.equal(update({ seed: 'ledger-head-0001' }), null);
  assert.equal(update({ seed: 'another-seed' }), 'GENOME_PREVIOUS_SEED');
  assert.equal(update({ topic: 'media' }), 'GENOME_PREVIOUS_TOPIC');
  assert.equal(update({ born: '2026-12-06' }), 'GENOME_PREVIOUS_BORN');
  assert.equal(code(() => noahGenomeRoot({ ref: 'b@1', born: DAY, maker: 'm', topic: 'money', seed: 'x'.repeat(81) })), 'GENOME_SEED');
  // 種（たね）だけを書き換えると、検査が見つける。
  assert.deepEqual(noahGenomeVerify({ ...seeded, seed: 'forged' }, book.lookup).map((p) => p.code), ['HASH']);
  // 個体の名前から、版を除く。
  assert.equal(noahGenomeLine('a@1'), 'a');
  assert.equal(noahGenomeLine('affiliate:ai-tools:blog@12'), 'affiliate:ai-tools:blog');
  assert.equal(noahGenomeLine('team@example:bot@3'), 'team@example:bot');
  assert.equal(code(() => noahGenomeRoot({ ref: 'no-version', born: DAY, maker: 'm', topic: 'money' })), 'GENOME_REF');
  assert.equal(code(() => noahGenomeRoot({ ref: '@1', born: DAY, maker: 'm', topic: 'money' })), 'GENOME_REF');
});

void test('割合を数にする時も、分子と分母の大きさで壊れない', () => {
  assert.equal(noahFractionParts(noahFraction(1, 3), 1000), 333);
  assert.equal(noahFractionParts(noahFraction(2, 3), 1000), 667);
  assert.equal(noahFractionParts(noahFraction(1, 2), 1), 1);
  assert.equal(noahFractionParts(noahFraction(1, 4), 100), 25);
  assert.equal(noahFractionParts(noahFraction(0, 7), 1000), 0);
  assert.equal(noahFractionNumber(noahFraction(3, 8)), 0.375);
  // 何百代も重ねると、分母は小数で持てない大きさになる。それでも、割合は正しく出る。
  const huge = BigInt(3) ** BigInt(2000);
  const share = noahFraction(huge / BigInt(4), huge);
  assert.ok(Number.isNaN(Number(share.n) / Number(share.d)), '小数にしてから割ると、壊れる大きさ');
  assert.ok(Math.abs(noahFractionNumber(share) - 0.25) < 1e-12);
  assert.equal(noahFractionParts(share, 1000), 250);
});

void test('先祖を全部たどる: 親が先、子が後。同じ個体は 1 回だけ', () => {
  const book = noahGenomeBook();
  const [a, b, c] = ['a', 'b', 'c'].map((id) => book.add(root(id)));
  const ab = book.add(noahGenomeFuse({ ref: 'ab@1', born: DAY, maker: 'm1', topic: 'work', units: [{ key: '1', by: a }, { key: '2', by: b }] }));
  const abc = book.add(noahGenomeFuse({ ref: 'abc@1', born: DAY, maker: 'm2', topic: 'work', units: [{ key: '1', by: ab }, { key: '2', by: c }, { key: '3', by: a }] }));
  const order = noahGenomeAncestors(abc, book.lookup).map((genome) => genome.ref);
  assert.deepEqual([...order].sort(), ['a@1', 'ab@1', 'abc@1', 'b@1', 'c@1']);
  assert.equal(order[order.length - 1], 'abc@1');
  assert.ok(order.indexOf('a@1') < order.indexOf('ab@1') && order.indexOf('b@1') < order.indexOf('ab@1') && order.indexOf('ab@1') < order.indexOf('abc@1'));
  assert.deepEqual(noahGenomeAncestors(a, book.lookup).map((genome) => genome.ref), ['a@1']);
});
