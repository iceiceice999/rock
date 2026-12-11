// 今ある系統の記録（登録済みの組み合わせ）から、遺伝子の記録を作る（本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md）。
// 合格条件: 登録済みの全部の組み合わせと部品が、検査に通る記録になる。部品の版を替えた更新では、替える前の単位が眠って残る。
// 同じ表からは、いつも同じ記録。
import test from 'node:test';
import assert from 'node:assert/strict';
import { eveCatalogInheritance, eveCatalogLineage, eveCatalogLineageView } from '../lib/eve-agent-lineage-catalog.ts';
import { eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { noahBlood, noahBloodTotal, noahFractionText, noahGeneration, noahGenomeBook, noahGenomeLine, noahGenomeVerify, noahUpdates } from '../lib/noah-genome.ts';
import { noahAgentGenome, noahAgentLine, noahCombinationGenomeRef, noahGenomesFromLineage, noahPartGenomeRef } from '../lib/noah-genome-lineage.ts';
import { noahPhenotype } from '../lib/noah-creature.ts';
import { noahCreatureSvg } from '../lib/noah-creature-svg.ts';

const works = (step) => step.kind === 'auto' && Boolean(step.agent || step.glue);

void test('登録済みの組み合わせと部品が、全部、検査に通る記録になる', () => {
  const table = eveCatalogLineage();
  const genomes = noahGenomesFromLineage(table);
  assert.deepEqual(genomes.problems, []);
  const files = eveCombinationFiles();
  const parts = new Set(files.flatMap((c) => c.steps.filter((step) => works(step) && step.agent).map((step) => noahPartGenomeRef(step.agent.ref, step.agent.version))));
  assert.equal(genomes.all().length, files.length + parts.size, '組み合わせの版の数 + 部品の版の数');
  for (const genome of genomes.all()) {
    assert.deepEqual(noahGenomeVerify(genome, genomes.lookup), [], genome.ref);
    const total = noahBloodTotal(noahBlood(genome, genomes.lookup));
    assert.equal(noahFractionText(total), '1', genome.ref);
    // 姿と絵も出せる。
    const svg = noahCreatureSvg(noahPhenotype(genome, genomes.lookup));
    assert.ok(svg.startsWith('<svg') && !/NaN|undefined/u.test(svg), genome.ref);
  }
  for (const c of files) {
    const genome = genomes.combination(c.id, c.version);
    assert.equal(genome.ref, noahCombinationGenomeRef(c.id, c.version));
    // 働く単位 ＝ 部品が決まっている自動の工程と、つなぎ目の工程（1 つも無ければ、自分の単位 1 つ）。
    const units = c.steps.filter(works);
    assert.deepEqual(genome.active.map((gene) => gene.key), units.length ? units.map((step) => step.id) : ['self'], c.id);
    assert.equal(genome.maker, c.author.kind === 'person' ? `person:${c.author.id}` : 'eve');
  }
  for (const ref of parts) {
    const genome = genomes.lookup(ref);
    assert.equal(genome.parents.length, 0, '部品は、親のいない個体');
    assert.equal(noahGeneration(genome, genomes.lookup), 1);
  }
  // 同じ表からは、同じ記録。
  assert.deepEqual(noahGenomesFromLineage(table).all().map((genome) => genome.hash), genomes.all().map((genome) => genome.hash));
  // 版を省くと、一番新しい版。
  const newest = Math.max(...files.filter((c) => c.id === 'affiliate:ai-tools:blog:rentracks').map((c) => c.version));
  assert.equal(genomes.combination('affiliate:ai-tools:blog:rentracks').ref, noahCombinationGenomeRef('affiliate:ai-tools:blog:rentracks', newest));
  assert.equal(genomes.combination('登録に無い組み合わせ'), undefined);
});

void test('部品の版を替えた更新: 替える前の単位は眠って残る。同じ部品なので、姿は変わらない', () => {
  const genomes = noahGenomesFromLineage(eveCatalogLineage());
  const files = eveCombinationFiles().filter((c) => c.id === 'affiliate:ai-tools:blog:rentracks');
  const [oldFile, newFile] = [files.find((c) => c.version === 1), files.find((c) => c.version === 2)];
  const first = genomes.combination(oldFile.id, 1), second = genomes.combination(newFile.id, 2);
  // 記録のつながり: 2 版の前の版は 1 版。元にした組み合わせは、どちらも「affiliate:ai-tools:blog」の 1 版。
  assert.deepEqual(second.parents.filter((parent) => parent.relation === 'previous').map((parent) => parent.ref), [first.ref]);
  assert.deepEqual(first.parents.filter((parent) => parent.relation === 'base').map((parent) => parent.ref), ['affiliate:ai-tools:blog@1']);
  assert.equal(second.parents.find((parent) => parent.relation === 'previous').hash, first.hash, '前の版の hash を持つ');
  // 版を替えた部品の工程（ファイルを見比べて数える）。
  const changed = newFile.steps.filter((step) => works(step) && step.agent && oldFile.steps.find((item) => item.id === step.id)?.agent?.version !== step.agent.version).map((step) => step.id);
  assert.ok(changed.length >= 1, 'この更新は、部品の版を替えている');
  assert.deepEqual(second.dormant.map((gene) => gene.key).sort(), [...changed].sort(), '替える前の単位が、眠って残る');
  for (const gene of second.dormant) {
    assert.equal(gene.from, first.ref);
    const before = oldFile.steps.find((step) => step.id === gene.key).agent, after = newFile.steps.find((step) => step.id === gene.key).agent;
    assert.equal(gene.origin, noahPartGenomeRef(before.ref, before.version));
    assert.equal(noahGenomeLine(gene.origin), noahGenomeLine(noahPartGenomeRef(after.ref, after.version)), '同じ部品の、別の版');
  }
  assert.equal(second.active.length, first.active.length);
  // 元にした組み合わせのつなぎ目（brief）は、受け継いでいる。
  assert.equal(first.active.find((gene) => gene.key === 'brief').origin, 'affiliate:ai-tools:blog@1');
  assert.equal(second.active.find((gene) => gene.key === 'brief').origin, 'affiliate:ai-tools:blog@1');
  // 更新では、代は進まない。姿も変わらない（部品の個体が同じなので）。
  assert.equal(noahGeneration(first, genomes.lookup), 2);
  assert.equal(noahGeneration(second, genomes.lookup), 2);
  assert.equal(noahUpdates(second, genomes.lookup), 1);
  const one = noahPhenotype(first, genomes.lookup), two = noahPhenotype(second, genomes.lookup);
  assert.deepEqual(two.slots, one.slots);
  assert.deepEqual(two.changed, []);
  assert.equal(two.name, one.name);
  assert.equal(noahCreatureSvg(two), noahCreatureSvg(one), '絵も、1 字も変わらない（模様の位置は、記録の hash ではなく、模様をくれた先祖で決まる）');
  assert.equal(one.main, 'affiliate:ai-tools:blog@1', '土台は、元にした組み合わせ');
  assert.equal(two.main, first.ref, '更新の土台は、前の版');
  // 血すじ: 工程 6 つのうち、規約を読む部品が 2 つ → 1/3。元にした組み合わせから受け継いだつなぎ目が 1 つ → 1/6。
  const lines = Object.fromEntries(two.lines.map((item) => [item.line, noahFractionText(item.share)]));
  assert.equal(lines['p:eve-part:terms-reader'], '1/3');
  assert.equal(lines['affiliate:ai-tools:blog'], '1/6');
  assert.equal(two.lines.length, 5);
});

void test('生まれを外から渡せる: 一覧の Agent は、カードの顔と、家系図の中の顔が、同じ絵になる', () => {
  const table = eveCatalogLineage();
  const id = 'eve-part:terms-reader', combination = 'affiliate:ai-tools:blog:rentracks';
  const birth = { born: '2026-12-03', topic: 'words', seed: 'tane-ichi', maker: 'person:someone' };
  const births = (line) => (line === noahAgentLine(id) ? birth : line === combination ? { born: '2026-12-04', topic: 'learn', seed: 'tane-ni' } : undefined);
  const genomes = noahGenomesFromLineage(table, { births });
  assert.deepEqual(genomes.problems, []);
  for (const genome of genomes.all()) assert.deepEqual(noahGenomeVerify(genome, genomes.lookup), [], genome.ref);
  // 部品の、どの版も、渡した生まれを持つ。
  const versions = genomes.all().filter((genome) => noahGenomeLine(genome.ref) === noahAgentLine(id));
  assert.equal(versions.length, 2, 'この部品は、2 つの版が使われている');
  for (const genome of versions) assert.deepEqual([genome.born, genome.topic, genome.seed, genome.maker], ['2026-12-03', 'words', 'tane-ichi', 'person:someone']);
  // カードの顔（一覧の Agent の記録）と、家系図の中の顔（部品の記録）は、1 字も違わない絵。
  const card = noahAgentGenome(id, birth);
  assert.equal(noahGenomeLine(card.ref), noahAgentLine(id), '個体の名前が同じ');
  assert.deepEqual(noahGenomeVerify(card, noahGenomeBook([card]).lookup), []);
  const cardSvg = noahCreatureSvg(noahPhenotype(card, noahGenomeBook([card]).lookup));
  for (const genome of versions) assert.equal(noahCreatureSvg(noahPhenotype(genome, genomes.lookup)), cardSvg, genome.ref);
  // 生まれが違えば、違う絵（分野が変わると、科が変わる）。
  const other = noahAgentGenome(id, { ...birth, topic: 'money' });
  assert.notEqual(noahCreatureSvg(noahPhenotype(other, noahGenomeBook([other]).lookup)), cardSvg);
  // 組み合わせは、id ごとの生まれを、全部の版で使う。
  for (const version of [1, 2]) {
    const genome = genomes.combination(combination, version);
    assert.deepEqual([genome.born, genome.topic, genome.seed], ['2026-12-04', 'learn', 'tane-ni'], `版 ${version}`);
  }
  // 渡さなかった個体は、今までどおり（記録の hash が同じ）。
  const plain = noahGenomesFromLineage(table);
  const untouched = plain.all().find((genome) => noahGenomeLine(genome.ref) === noahAgentLine('eve-part:ad-check'));
  assert.equal(genomes.lookup(untouched.ref).hash, untouched.hash);
  assert.notEqual(genomes.lookup(versions[0].ref).hash, plain.lookup(versions[0].ref).hash, '生まれを渡した個体は、記録が変わる');
});

void test('家系図の継承表示は、開いた版の部位・割合・眠っている単位を返す', () => {
  const combination = 'affiliate:ai-tools:blog:rentracks';
  const first = eveCatalogInheritance(eveCatalogLineageView({ combination, version: 1 }));
  const current = eveCatalogInheritance(eveCatalogLineageView({ combination, version: 2 }));
  assert.equal(first.evolution.at(-1).ref, `${combination}@1`);
  assert.equal(current.evolution.at(-1).ref, `${combination}@2`);
  assert.equal(first.dormant.length, 0);
  assert.ok(current.dormant.length > 0);
  assert.equal(new Set(current.parts.map(({ slot }) => slot)).size, 12);
  assert.ok(Math.abs(current.ancestry.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-12);
  assert.doesNotThrow(() => JSON.stringify(current));
});
