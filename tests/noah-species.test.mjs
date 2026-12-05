// Agent の種族と、家系図に出す顔（本人の指示 2026-12-05。設計は docs/noah/agent-species.md）。
// 合格条件: 分野ごとに種族が 1 つ（11）。親のいない Agent は、自分の分野の種族の姿。組み合わせた子は、体を 1 番目の親から、頭を最後の親から受け継ぐ。
// 何代目かは、親の代の一番大きい数 + 1。更新では、姿も代も変わらない。同じ記録からは、いつも同じ顔。家系図の頁に、顔と「種族・何代目」が出る。
// 式は lib/noah-species.ts と lib/noah-lineage-cast.ts、画面は components/noah-agent-lineage.tsx。
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineCombination } from '../lib/eve-combination.ts';
import { eveLineageTable, eveLineageView } from '../lib/eve-agent-lineage.ts';
import { eveCatalogLineage, eveCatalogLineageCast, eveCatalogLineageView } from '../lib/eve-agent-lineage-catalog.ts';
import { NOAH_CHARACTER_COLORS } from '../lib/noah-agent-character.ts';
import { NOAH_CAPABILITIES } from '../lib/noah-business.ts';
import { NOAH_CHARACTER_H, NOAH_CHARACTER_W, noahCharacter, noahCharacterOf, noahGenes } from '../lib/noah-character.ts';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { createIntakeApi } from '../lib/noah-intake-api.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { NOAH_LINEAGE_CAST_SCHEMA, noahLineageCast, noahLineageFaceKey } from '../lib/noah-lineage-cast.ts';
import { NOAH_PIN_TOPIC_LABELS, noahPinTopic } from '../lib/noah-pins.ts';
import {
  NOAH_BODY_LABELS, NOAH_SPECIES, noahCapabilityTopic, noahSpeciesCharacter, noahSpeciesCharacterOf, noahSpeciesColors, noahSpeciesFace, noahSpeciesTitle,
} from '../lib/noah-species.ts';
import { fixture, entry, page as registryPage, markListed } from './fixtures/noah/intake.mjs';
import { familyId } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const TOPICS = Object.keys(NOAH_PIN_TOPIC_LABELS);
const H = 'abcdef012345';

void test('種族は、分野ごとに 1 つ（11）。名前・頭の形・体と頭の組は、どれも重ならない', () => {
  assert.deepEqual(Object.keys(NOAH_SPECIES).sort(), [...TOPICS].sort());
  assert.equal(TOPICS.length, 11);
  const all = Object.values(NOAH_SPECIES);
  for (const [topic, species] of Object.entries(NOAH_SPECIES)) {
    assert.equal(species.topic, topic);
    assert.match(species.name, /^[ァ-ヶー]{3,5}$/u, `${topic} の名前はカタカナ`);
    // 他社のキャラクターの呼び方の型（語尾の「っち」「モン」）は使わない。
    assert.doesNotMatch(species.name, /(ッチ|モン)$/u, species.name);
    assert.match(species.roman, /^[A-Z][a-z]+$/u);
    assert.ok(species.origin && species.mark);
    // しずくの体は、細い頭の形しか付けられないので、種族には使わない（どの親の頭でも受け継げるようにする）。
    assert.notEqual(species.body, 'drop', topic);
    assert.ok(NOAH_BODY_LABELS[species.body]);
    // 画面の言葉: 日本語でない画面では、読みをそのまま出す。
    assert.deepEqual(NOAH_MESSAGES[species.name], Array(5).fill(species.roman), species.name);
    assert.equal(noahTranslate('en', species.name), species.roman);
    assert.equal(noahSpeciesTitle(topic), `${species.name}（${NOAH_PIN_TOPIC_LABELS[topic]}）`);
  }
  for (const key of ['name', 'roman', 'ears', 'mark']) assert.equal(new Set(all.map((species) => species[key])).size, 11, `${key} が重なっている`);
  assert.equal(new Set(all.map((species) => `${species.body}+${species.ears}`)).size, 11);
  // 分野の色は、動画のキャラクターと同じ色（お金・税は黄色）。色だけで伝えないので、名前に分野を付ける。
  assert.equal(noahSpeciesColors('money').ground, '#F6C400');
  assert.equal(new Set(TOPICS.map((topic) => noahSpeciesColors(topic).ground)).size, 11);
});

/** WCAG の、2 色の見分けやすさ。 */
function contrast(a, b) {
  const lum = (hex) => {
    const channel = (at) => { const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** 点の絵が 1 つにつながっているか（離れた点が無い。飾りの点・きらきらを足さない決まり）。斜めも、つながりに数える。 */
function pieces(sprite) {
  const seen = new Set();
  let count = 0;
  for (let y = 0; y < sprite.length; y++) for (let x = 0; x < sprite[y].length; x++) {
    if (sprite[y][x] === '.' || seen.has(`${x},${y}`)) continue;
    count++;
    const queue = [[x, y]];
    seen.add(`${x},${y}`);
    while (queue.length) {
      const [cx, cy] = queue.pop();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (sprite[ny]?.[nx] === undefined || sprite[ny][nx] === '.' || seen.has(`${nx},${ny}`)) continue;
        seen.add(`${nx},${ny}`);
        queue.push([nx, ny]);
      }
    }
  }
  return count;
}

void test('どの体と頭の組でも、点の絵は 12 × 11 で、1 つにつながり、目と口は体の中の穴。色は、面の上で見分けられる', () => {
  const bodies = [...new Set(Object.values(NOAH_SPECIES).map((species) => species.body))];
  const heads = Object.values(NOAH_SPECIES).map((species) => species.ears);
  assert.deepEqual(bodies.sort(), ['ghost', 'pill', 'round', 'square']);
  let drawn = 0;
  for (const body of bodies) for (const ears of heads) for (const eyes of [0, 1, 2]) for (const mouth of [0, 1, 2]) for (const arms of [0, 1, 2]) {
    const character = noahCharacter({ body, ears, eyes, mouth, arms, tone: 0 });
    const name = `${body}+${ears} eyes${eyes} mouth${mouth} arms${arms}`;
    assert.equal(character.sprite.length, NOAH_CHARACTER_H, name);
    for (const row of character.sprite) { assert.equal(row.length, NOAH_CHARACTER_W, name); assert.match(row, /^[#o.]+$/u, name); }
    assert.ok(character.eyes.length >= 2, name);
    for (const [x, y] of [...character.eyes, ...character.mouth]) {
      assert.equal(character.sprite[y][x], 'o', name);
      assert.equal(character.sprite[y][x - 1] === '.' || character.sprite[y][x + 1] === '.', false, `${name} の穴が体の外に出ている`);
    }
    assert.equal(pieces(character.sprite), 1, `${name} に、離れた点がある\n${character.sprite.join('\n')}`);
    drawn++;
  }
  assert.equal(drawn, 4 * 11 * 27);
  // 種族ごとの頭の形は、絵にした時も違う（同じ体に付けて比べる）。
  const tops = new Set(heads.map((ears) => noahCharacter({ body: 'round', ears, eyes: 0, mouth: 0, arms: 0, tone: 0 }).sprite.slice(0, 4).join('\n')));
  assert.equal(tops.size, 11);
  for (const topic of TOPICS) {
    const { ground, color } = noahSpeciesColors(topic);
    assert.equal(ground, NOAH_CHARACTER_COLORS[topic].hex);
    assert.ok(contrast(ground, color) >= 3, `${topic}: 面 ${ground} と点 ${color} が ${contrast(ground, color).toFixed(2)}`);
  }
});

void test('親のいない Agent は、自分の分野の種族の姿で 1 代目。同じ Agent は、いつも同じ顔。今までの顔の目・口・腕は残る', () => {
  for (const topic of TOPICS) {
    const species = NOAH_SPECIES[topic];
    const looks = new Set();
    for (let n = 0; n < 40; n++) {
      const id = `mcp-registry:${topic}/agent-${n}`;
      const face = noahSpeciesFace({ id, topic });
      assert.deepEqual(face, noahSpeciesFace({ id, topic }));
      assert.deepEqual([face.genes.body, face.genes.ears, face.bodyOf, face.earsOf, face.generation, face.topic], [species.body, species.ears, topic, topic, 1, topic]);
      const old = noahGenes(id);
      assert.deepEqual([face.genes.eyes, face.genes.mouth, face.genes.arms], [old.eyes, old.mouth, old.arms], '同じ種族の中の、1 体ごとの違い');
      const character = noahSpeciesCharacterOf(id, topic);
      assert.deepEqual(character, noahSpeciesCharacter(face));
      assert.deepEqual(character.colors, noahSpeciesColors(topic));
      looks.add(character.sprite.join('\n'));
    }
    assert.ok(looks.size >= 9, `${topic}: 40 体で ${looks.size} 通りの顔`);
  }
  // 種族の顔を足しても、今までの顔（ID だけで決まる顔。Eve と「Agent をながめる」の札）は変わらない（2026-12-05 の main の絵と同じ）。
  assert.deepEqual(noahCharacterOf('eve').sprite, [
    '............', '..##....##..', '...######...', '..########..', '.##########.', '.##o####o##.', '.##########.', '.####oo####.', '..########..', '...######...', '...##..##...',
  ]);
  assert.deepEqual(noahCharacterOf('deck').sprite, [
    '............', '............', '.....##.....', '....####....', '...######...', '..##o##o##..', '.###o##o###.', '############', '.####oo####.', '..########..', '..##....##..',
  ]);
  assert.deepEqual([noahCharacterOf('eve').tone, noahCharacterOf('deck').tone, noahCharacterOf('eve').colors], [3, 7, undefined]);
});

void test('組み合わせた子は、体を 1 番目の親から、頭を最後の親から受け継ぐ。色は子の分野。何代目かは、親の一番大きい代 + 1', () => {
  const bull = noahSpeciesFace({ id: 'a', topic: 'money' }), chart = noahSpeciesFace({ id: 'b', topic: 'data' }), pen = noahSpeciesFace({ id: 'c', topic: 'words' });
  const child = noahSpeciesFace({ id: 'child', topic: 'work' }, [bull, pen, chart]);
  assert.deepEqual([child.genes.body, child.genes.ears], [NOAH_SPECIES.money.body, NOAH_SPECIES.data.ears]);
  assert.deepEqual([child.bodyOf, child.earsOf, child.topic, child.generation], ['money', 'data', 'work', 2]);
  assert.deepEqual(noahSpeciesCharacter(child).colors, noahSpeciesColors('work'), '色は、親ではなく子の今の分野');
  const own = noahGenes('child');
  assert.deepEqual([child.genes.eyes, child.genes.mouth, child.genes.arms], [own.eyes, own.mouth, own.arms], '目・口・腕は、子の自分の物');
  // 親が 1 つ: 体も頭も、その親から。
  const copy = noahSpeciesFace({ id: 'copy', topic: 'learn' }, [pen]);
  assert.deepEqual([copy.bodyOf, copy.earsOf, copy.generation], ['words', 'words', 2]);
  // 孫: 体の種族は、家系を通して残る。代は 1 ずつ進む。浅い親と深い親がいる時は、深い方 + 1。
  const grandchild = noahSpeciesFace({ id: 'grandchild', topic: 'media' }, [child, pen]);
  assert.deepEqual([grandchild.bodyOf, grandchild.earsOf, grandchild.generation], ['money', 'words', 3]);
  assert.equal(noahSpeciesFace({ id: 'late', topic: 'other' }, [bull, grandchild]).generation, 4);
  // 親の順を入れ替えると、姿も入れ替わる（順番は、記録の順）。
  const swapped = noahSpeciesFace({ id: 'child', topic: 'work' }, [chart, pen, bull]);
  assert.deepEqual([swapped.bodyOf, swapped.earsOf], ['data', 'money']);
});

void test('能力から分野を決める（カードの無い部品の種族）。Noah の全部の能力が、どれかの分野に入る', () => {
  for (const [capability, topic] of [
    ['research.terms', 'research'], ['content.article', 'words'], ['content.script', 'words'], ['content.image', 'media'], ['content.video', 'media'], ['content.voice', 'media'],
    ['tracking.results', 'data'], ['optimize.rules', 'data'], ['site.build', 'dev'], ['tool.test', 'dev'], ['app.build', 'dev'], ['budget.ledger', 'money'],
    ['study.explain', 'learn'], ['life.payroll', 'life'], ['travel.hold', 'life'], ['notify.push', 'assist'], ['publish.blog', 'work'], ['compliance.check', 'work'],
    ['made.up', 'other'], ['', 'other'], [null, 'other'], [undefined, 'other'],
  ]) assert.equal(noahCapabilityTopic(capability), topic, String(capability));
  for (const capability of Object.keys(NOAH_CAPABILITIES)) assert.notEqual(noahCapabilityTopic(capability), 'other', capability);
});

// 手で組む見本（tests/eve-agent-lineage.test.mjs と同じ形）。
const part = (ref, tool = 'run', version = H) => ({ ref, version, tool });
const step = (id, capability, agent, after = []) => ({ id, label: id, kind: 'auto', capability, after, ...(agent ? { agent } : {}), flow: { inputs: [`${id}-in`], outputs: [`${id}-out`] } });
function combo({ id, title = `題 ${id}`, version = 1, parents, steps }) {
  return defineCombination({
    schema: 'eve-combination/1', id, version, title, blueprint: null, origin: 'discovered', demand: null,
    author: { kind: 'eve' }, ...(parents ? { parents } : {}), finance: false, keepForSelf: [], budget: { perRunYen: 1_000, trialYen: 1_000 },
    steps: [...steps, { id: 'payout', label: '入金を確かめる', kind: 'human', reason: '本人の口座', after: [steps[steps.length - 1].id] }],
    exit: { step: 'payout', material: '入金確認', source: '明細', counts: 'approved-or-paid' },
  });
}
// 調べる部品と書く部品 → 子（2 版ある） → 孫（子を元にして、絵の部品を足した）。別の家: 絵と数える部品の子。
const research = step('research', 'research.market', part('noah:researcher', 'search'));
const article = step('article', 'content.article', part('noah:writer', 'write'), ['research']);
const image = step('image', 'content.image', part('noah:painter', 'draw'), ['article']);
const child1 = combo({ id: 'test:child', steps: [research, article] });
const child2 = combo({ id: 'test:child', version: 2, steps: [research, step('article', 'content.article', part('noah:writer', 'write', 'fedcba543210'), ['research'])] });
const grandchild = combo({ id: 'test:grandchild', parents: [{ id: 'test:child', version: 2 }], steps: [research, article, image] });
const twin = combo({ id: 'test:twin', steps: [step('research', 'research.web', part('noah:scout', 'find')), step('article', 'content.script', part('noah:poet', 'write'), ['research'])] });
const family = [child1, child2, grandchild, twin];

void test('家系図の顔: 記録だけから決まる。体は 1 番目の親、頭は最後の親。親を入れ替えない更新では姿も代も変わらず、版の数だけが増える', () => {
  const table = eveLineageTable(family);
  const view = eveLineageView(table, { combination: 'test:child' });
  const cast = noahLineageCast(table, view);
  assert.equal(cast.schema, NOAH_LINEAGE_CAST_SCHEMA);
  assert.deepEqual(cast, noahLineageCast(table, view), '同じ記録からは、同じ顔');
  assert.deepEqual(JSON.parse(JSON.stringify(cast)), cast, 'そのまま JSON で画面へ渡せる');
  // 頁に出る点は、全部顔を持つ（親 2・自分・子 1）。
  assert.deepEqual(Object.keys(cast.faces).sort(), ['c:test:child', 'c:test:grandchild', 'p:noah:researcher', 'p:noah:writer']);
  assert.equal(noahLineageFaceKey(view.self), 'c:test:child');
  // 部品: カードが無いので、受け継がせた能力から分野を決める。親はいないので 1 代目。版の数は持たない。
  const researcher = cast.faces['p:noah:researcher'], writer = cast.faces['p:noah:writer'];
  assert.deepEqual([researcher.topic, researcher.generation, researcher.bodyFrom, researcher.sameMix, researcher.versions], ['research', 1, null, null, null]);
  assert.equal(writer.topic, 'words');
  // 子: 体は調べる部品から、頭は書く部品から。2 代目。版は 2 つ（更新 1 回）。
  const child = cast.faces['c:test:child'];
  assert.deepEqual([child.bodyOf, child.earsOf, child.generation, child.versions], ['research', 'words', 2, 2]);
  assert.deepEqual([child.genes.body, child.genes.ears], [NOAH_SPECIES.research.body, NOAH_SPECIES.words.ears]);
  assert.deepEqual([child.bodyFrom, child.earsFrom], [{ key: 'p:noah:researcher', title: 'noah:researcher' }, { key: 'p:noah:writer', title: 'noah:writer' }]);
  // 親を入れ替えない更新（版 1 → 版 2。書く部品の中身だけ新しくした）で、姿も代も変わらない。
  const old = noahLineageCast(table, eveLineageView(table, { combination: 'test:child', version: 1 })).faces['c:test:child'];
  assert.deepEqual([old.genes, old.generation, old.bodyOf, old.earsOf], [child.genes, child.generation, child.bodyOf, child.earsOf]);
  // 最後の親を入れ替えた更新は、頭のもとが変わる（顔は、頁に出る親の一覧といつも合う）。古い版の頁は、その版の親の顔。
  const swapTable = eveLineageTable([combo({ id: 'test:swap', steps: [research, article] }),
    combo({ id: 'test:swap', version: 2, steps: [research, step('article', 'content.image', part('noah:painter', 'draw'), ['research'])] })]);
  const swapped = (version) => noahLineageCast(swapTable, eveLineageView(swapTable, { combination: 'test:swap', version })).faces['c:test:swap'];
  assert.deepEqual([swapped(1).bodyOf, swapped(1).earsOf, swapped(2).bodyOf, swapped(2).earsOf], ['research', 'words', 'research', 'media']);
  assert.deepEqual(swapped(undefined), swapped(2));
  // 孫: 体は、元にした子から（調べる種族の体が、家系を通して残る）。頭は、最後の工程の絵の部品から。3 代目。
  const grand = cast.faces['c:test:grandchild'];
  assert.deepEqual([grand.bodyOf, grand.earsOf, grand.generation, grand.versions], ['research', 'media', 3, 1]);
  assert.deepEqual([grand.bodyFrom, grand.earsFrom], [{ key: 'c:test:child', title: '題 test:child' }, { key: 'p:noah:painter', title: 'noah:painter' }]);
  // どの頁で見ても、同じ Agent は同じ顔。
  const fromPart = noahLineageCast(table, eveLineageView(table, { part: 'noah:researcher' }));
  assert.deepEqual(fromPart.faces['c:test:child'], child);
  assert.deepEqual(fromPart.faces['c:test:grandchild'], grand);
  assert.deepEqual(noahLineageCast(table, eveLineageView(table, { combination: 'test:grandchild' })).faces['c:test:child'], child);
});

void test('家系図の顔: 珍しさは、記録から数える。分野は、渡された物を先に使う。循環と欠けた親でも止まらない', () => {
  const table = eveLineageTable(family);
  // 同じ混ざり方（調べる種族の体 × 言葉の種族の頭）は、子と、別の家の子の 2 体。孫の混ざり方は 1 体だけ。
  const cast = noahLineageCast(table, eveLineageView(table, { combination: 'test:child' }));
  assert.equal(cast.faces['c:test:child'].sameMix, 2);
  assert.equal(cast.faces['c:test:grandchild'].sameMix, 1);
  assert.equal(noahLineageCast(table, eveLineageView(table, { combination: 'test:twin' })).faces['c:test:twin'].sameMix, 2);
  // 体と頭が同じ種族の姿（親が 1 つ）は、混ざっていないので数えない。
  const solo = eveLineageTable([combo({ id: 'test:solo', steps: [research] })]);
  const soloFace = noahLineageCast(solo, eveLineageView(solo, { combination: 'test:solo' })).faces['c:test:solo'];
  assert.deepEqual([soloFace.bodyOf, soloFace.earsOf, soloFace.sameMix, soloFace.generation], ['research', 'research', null, 2]);
  // 組み合わせの分野は、題から（カードと同じ決め方）。Noah の一覧の Agent は、カードの分野を渡す。
  assert.equal(cast.faces['c:test:child'].topic, noahPinTopic('題 test:child', ''));
  const told = noahLineageCast(table, eveLineageView(table, { part: 'noah:researcher' }), { 'p:noah:researcher': 'money', 'c:test:child': 'learn' });
  assert.deepEqual([told.faces['p:noah:researcher'].topic, told.faces['c:test:child'].topic, told.faces['c:test:child'].bodyOf], ['money', 'learn', 'money']);
  // 欠けた親（記録の無い組み合わせ）: 名前のまま、親のいない点として扱う。
  const orphanTable = eveLineageTable([combo({ id: 'test:orphan', parents: [{ id: 'test:gone', version: 3 }], steps: [research] })]);
  const orphanView = eveLineageView(orphanTable, { combination: 'test:orphan' });
  const orphan = noahLineageCast(orphanTable, orphanView);
  assert.deepEqual([orphan.faces['c:test:gone'].generation, orphan.faces['c:test:gone'].versions, orphan.faces['c:test:orphan'].generation], [1, null, 2]);
  assert.equal(orphan.faces['c:test:orphan'].bodyFrom.key, 'c:test:gone');
  // 循環（互いを親に書いた記録）: 止まらずに、顔を返す。どちらの頁で見ても、同じ Agent は同じ顔。
  const x = combo({ id: 'test:x', parents: [{ id: 'test:y', version: 1 }], steps: [step('research', 'research.market', part('noah:a'))] });
  const y = combo({ id: 'test:y', parents: [{ id: 'test:x', version: 1 }], steps: [step('research', 'content.image', part('noah:b'))] });
  const loopTable = eveLineageTable([x, y]);
  const fromX = noahLineageCast(loopTable, eveLineageView(loopTable, { combination: 'test:x' }));
  const fromY = noahLineageCast(loopTable, eveLineageView(loopTable, { combination: 'test:y' }));
  assert.deepEqual(fromX, noahLineageCast(loopTable, eveLineageView(loopTable, { combination: 'test:x' })));
  for (const key of ['c:test:x', 'c:test:y']) {
    assert.deepEqual(fromX.faces[key], fromY.faces[key], key);
    assert.ok(fromX.faces[key].generation >= 2 && fromX.faces[key].generation <= 4, key);
  }
});

void test('本物の組み合わせ: 登録した全部の組み合わせと部品に顔が付く。レントラックスの組み合わせは、元にした組み合わせの体を受け継ぐ', () => {
  const table = eveCatalogLineage();
  for (const id of new Set(table.combinations.map((c) => c.id))) {
    const view = eveCatalogLineageView({ combination: id });
    const cast = eveCatalogLineageCast(view);
    for (const node of [view.self, ...view.parents, ...view.children, ...view.grandchildren]) {
      const face = cast.faces[noahLineageFaceKey(node)];
      assert.ok(face, `${id}: ${node.key} の顔が無い`);
      assert.equal(pieces(noahSpeciesCharacter(face).sprite), 1, node.key);
    }
    for (const parent of view.parents.filter((p) => p.relation === 'part'))
      assert.notEqual(cast.faces[noahLineageFaceKey(parent)].topic, 'other', `${parent.key} の分野が、能力から決まらない`);
  }
  const view = eveCatalogLineageView({ combination: 'affiliate:ai-tools:blog:rentracks', version: 2 });
  const face = eveCatalogLineageCast(view).faces['c:affiliate:ai-tools:blog:rentracks'];
  assert.equal(face.bodyFrom.key, 'c:affiliate:ai-tools:blog');
  assert.equal(face.earsFrom.key, noahLineageFaceKey(view.parents.at(-1)));
  assert.equal(face.generation, 2);
  assert.equal(face.versions, 2);
});

const COMPONENT = 'components/noah-agent-lineage.tsx';
void test('家系図の頁: 親・この Agent・子に顔と「種族・何代目」が出る。体と頭のもとを、文でも書く。押せる所は増えない', () => {
  const table = eveLineageTable(family);
  const view = eveLineageView(table, { combination: 'test:child', version: 2 });
  const ui = screen({ fetch: async () => ({ body: {} }) });
  const plain = ui.mount(COMPONENT, { view });
  const page = ui.mount(COMPONENT, { view, cast: noahLineageCast(table, view) });
  const text = page.text();
  const seeker = NOAH_SPECIES.research.name, writer = NOAH_SPECIES.words.name, painter = NOAH_SPECIES.media.name;
  for (const words of [
    `${seeker}・1 代目`, `${writer}・1 代目`, `${seeker} × ${writer}・2 代目`, '体のもと', '頭のもと',
    '体は noah:researcher から、頭は noah:writer から受け継ぎました。', `同じ混ざり方（${seeker} × ${writer}）の Agent は、記録の中に 2 体です。`,
    '更新 1 回', 'この Agent の体を受け継いだ', `${seeker} × ${painter}・3 代目`, '種族の見方',
  ]) assert.ok(text.includes(words), words);
  assert.ok(text.includes(`分野: ${NOAH_PIN_TOPIC_LABELS[noahPinTopic('題 test:child', '')]}`));
  // 顔は、札の絵（svg）。親 2・「親 ＋ 親 → 自分」の 3・子 1・種族の見方 11。
  assert.equal(page.find('svg').length, 2 + 3 + 1 + 11);
  // 顔を足しても、押せる所（リンク）は同じ。顔を渡さない時は、今までどおり文だけ。
  assert.deepEqual(page.find('a').map((node) => node.props.href), plain.find('a').map((node) => node.props.href));
  assert.equal(plain.find('svg').length, 0);
  assert.ok(!plain.text().includes('代目') && !plain.text().includes('種族'));
  for (const word of ['遺伝子', '劣性', '淘汰']) assert.ok(!text.includes(word), word);
  // 種族の見方: 11 の種族の名前と分野。
  for (const topic of TOPICS) assert.ok(text.includes(NOAH_SPECIES[topic].name) && text.includes(NOAH_PIN_TOPIC_LABELS[topic]), topic);

  // 1 つだけの混ざり方と、親が 1 つの時の言い方。
  const grandView = eveLineageView(table, { combination: 'test:grandchild' });
  const grand = ui.mount(COMPONENT, { view: grandView, cast: noahLineageCast(table, grandView) }).text();
  assert.ok(grand.includes('体は 題 test:child から、頭は noah:painter から受け継ぎました。'));
  assert.ok(grand.includes(`この混ざり方（${seeker} × ${painter}）は、記録の中でこの Agent だけです。`));
  assert.ok(!grand.includes('更新 '), '版が 1 つの時は、更新の数を出さない');
  const soloTable = eveLineageTable([combo({ id: 'test:solo', steps: [research] })]);
  const soloView = eveLineageView(soloTable, { combination: 'test:solo' });
  assert.ok(ui.mount(COMPONENT, { view: soloView, cast: noahLineageCast(soloTable, soloView) }).text().includes('体も頭も noah:researcher から受け継ぎました。'));

  // 単体の Agent: 親も子も無くても、自分の種族の姿を出す。
  const empty = eveLineageTable([]);
  const aloneView = eveLineageView(empty, { part: 'noah:nobody' });
  const alone = ui.mount(COMPONENT, { view: aloneView, name: 'ひとりの Agent', cast: noahLineageCast(empty, aloneView, { 'p:noah:nobody': 'money' }) });
  assert.ok(alone.text().startsWith(`家系図ひとりの Agent${NOAH_SPECIES.money.name}・1 代目分野: お金・税元にした Agent の記録が無いので、${NOAH_SPECIES.money.name}（お金・税）のもとの姿です。親の記録はありません。`), alone.text());
  assert.equal(alone.find('svg').length, 1 + 11);

  // 英語: 種族は読みで出る。
  const english = screen({ locale: 'en', fetch: async () => ({ body: {} }) }).mount(COMPONENT, { view, cast: noahLineageCast(table, view) }).text();
  for (const words of ['Mitsuke × Kotobane · generation 2', 'Its body comes from noah:researcher, and its head from noah:writer.', 'Updates: 1', 'How to read the species', 'Source of the body'])
    assert.ok(english.includes(words), words);
});

void test('Agent の詳細: /api/noah/intake?id= の返事に、家系図の顔が入る。作れない時も、詳細と家系図は今までどおり', async (t) => {
  const f = fixture(t, async () => registryPage([entry(1)]));
  await f.store.sync();
  markListed(f, 1);
  const id = familyId(1);
  const table = eveLineageTable([combo({ id: 'test:uses-agent', steps: [step('research', 'research.market', part(id, 'lookup'))] })]);
  const read = async (extra) => (await createIntakeApi({
    ...f.deps, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true' }),
    lineage: (agent) => eveLineageView(table, { part: agent }), ...extra,
  })(new Request(`https://noah.test/api/noah/intake?id=${encodeURIComponent(id)}`))).json();
  const seen = [];
  const withFaces = await read({ lineageCast: (view, agent) => { seen.push(agent); return noahLineageCast(table, view, { [`p:${agent.id}`]: noahPinTopic(agent.name, agent.summary) }); } });
  assert.deepEqual(seen.map((agent) => [agent.id, typeof agent.name, typeof agent.summary]), [[id, 'string', 'string']]);
  const self = withFaces.lineageCast.faces[`p:${id}`];
  assert.deepEqual([self.topic, self.generation], [noahPinTopic(withFaces.name, withFaces.summary), 1], 'この Agent の分野は、一覧のカードと同じ決め方');
  assert.equal(withFaces.lineageCast.faces['c:test:uses-agent'].bodyFrom.key, `p:${id}`);
  const without = await read({});
  assert.deepEqual([without.lineageCast, without.lineage.children.length], [undefined, 1], '顔の式を渡さない時は、文だけの家系図');
  const broken = await read({ lineageCast: () => { throw Error('cast unavailable'); } });
  assert.deepEqual([broken.id, broken.lineageCast, broken.lineage.children.length], [id, undefined, 1], '顔が作れなくても、詳細と家系図は出る');
  const noTree = await read({ lineage: () => null, lineageCast: () => { throw Error('家系図が無い時は、呼ばない'); } });
  assert.deepEqual([noTree.lineage, noTree.lineageCast], [undefined, undefined]);
});
