// Agent の家系図（指示書 160 の 4.12）。合格条件: 2 つの Agent を組み合わせた子が、親 2 つと受け継いだ能力をページの下に出す。
// 孫まで辿れる。循環と欠けた親でも壊れない。記録に無い親は出さない。同じ記録からは同じ家系図。
// 式は lib/eve-agent-lineage.ts、登録したファイルとのつなぎは lib/eve-agent-lineage-catalog.ts、画面は components/noah-agent-lineage.tsx。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { defineCombination, EVE_PARENTS_MAX, EVE_PARENTS_OVER } from '../lib/eve-combination.ts';
import { eveCombinationFile, eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { eveWithAgent } from '../lib/eve-combination-rebuild.ts';
import { eveCombinationFromDiscovery, eveDiscoverFromDemand } from '../lib/eve-discover.ts';
import { NOAH_CAPABILITIES } from '../lib/noah-business.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { createIntakeApi } from '../lib/noah-intake-api.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as askView from '../lib/noah-ask-view.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import * as formLib from '../lib/noah-form.ts';
import * as readyView from '../lib/noah-ready-view.ts';
import * as surface from '../lib/noah-surface.ts';
import {
  eveCapabilityLabel, eveInheritedUseCount, eveInheritedUseCounts, eveLineageHref, eveLineageTable, eveLineageView, eveLineageWithParents, eveRecordParents,
} from '../lib/eve-agent-lineage.ts';
import { eveCatalogInheritedUse, eveCatalogInheritedUses, eveCatalogLineage, eveCatalogLineageView } from '../lib/eve-agent-lineage-catalog.ts';
import { noahLineage } from '../lib/noah-lineage.ts';
import { noahLineageCast } from '../lib/noah-lineage-cast.ts';
import { fixture, entry, page as registryPage, markListed } from './fixtures/noah/intake.mjs';
import { mcpServer } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const NOW = '2026-11-23T00:00:00Z';
const H = 'abcdef012345';
const demand = {
  id: 'gig:column-writing:coconala', origin: 'gig', outcome: 'delivery:column-writing', label: 'コラムの執筆', payer: 'p', place: 'coconala',
  priceYen: 12_000, volumePerWeek: 3, competitors: 4, finance: false, sources: [{ url: 'https://example.com/d', checkedAt: NOW }], checkedAt: NOW,
};
const arrow = (id, capability, consumes, produces, tool) => ({ id, version: H, tool, capability, consumes, produces, verified: true, costYen: 0, ownerMinutes: 0, runs: 0, accepted: 0 });
const researcher = arrow('noah:researcher', 'research.market', ['topic'], 'research-report', 'search');
const writer = arrow('noah:writer', 'content.article', ['research-report'], 'delivery:column-writing', 'write');
/** Eve が 2 つの Agent（調べる・書く）を組み合わせて作った子（発見 → 組み合わせファイル）。 */
function crossed(earlier) {
  const { candidates } = eveDiscoverFromDemand({ have: ['topic'], demand: [demand], arrows: [researcher, writer], templates: [] });
  const found = candidates.find((c) => c.demandId === demand.id);
  return { found, child: eveCombinationFromDiscovery(found, demand, { kind: 'eve' }, 3_000, earlier) };
}

// 手で組む見本（工程・部品・親を思いどおりに置く）。
const part = (ref, tool = 'run', version = H) => ({ ref, version, tool });
const step = (id, capability, agent, flow, after = []) => ({ id, label: id, kind: 'auto', capability, after, ...(agent ? { agent } : {}), flow });
const research = (agent) => step('research', 'research.market', agent, { inputs: ['topic'], outputs: ['report'] });
const article = (agent) => step('article', 'content.article', agent, { inputs: ['report'], outputs: ['article'] }, ['research']);
const image = (agent) => step('image', 'content.image', agent, { inputs: ['article'], outputs: ['image'] }, ['article']);
function combo({ id, version = 1, parents, steps }) {
  return defineCombination({
    schema: 'eve-combination/1', id, version, title: `題 ${id}`, blueprint: null, origin: 'discovered', demand: null,
    author: { kind: 'eve' }, ...(parents ? { parents } : {}), finance: false, keepForSelf: [], budget: { perRunYen: 1_000, trialYen: 1_000 },
    steps: [...steps, { id: 'payout', label: '入金を確かめる', kind: 'human', reason: '本人の口座', after: [steps[steps.length - 1].id] }],
    exit: { step: 'payout', material: '入金確認', source: '明細', counts: 'approved-or-paid' },
  });
}
// 3 世代: 調べる・書く → 子 → 孫（子を元にして、書く部品を替え、画像を足した）。混ぜた子は、親の組み合わせが 2 つ。
const child = combo({ id: 'test:child', steps: [research(part('noah:researcher', 'search')), article(part('noah:writer', 'write'))] });
const other = combo({ id: 'test:other', steps: [research(part('noah:scout', 'find'))] });
const grandchild = combo({ id: 'test:grandchild', parents: [{ id: 'test:child', version: 1 }],
  steps: [research(part('noah:researcher', 'search')), article(part('noah:other-writer', 'write')), image(part('noah:painter', 'draw'))] });
const mixed = combo({ id: 'test:mixed', parents: [{ id: 'test:child', version: 1 }, { id: 'test:other', version: 1 }], steps: [research(part('noah:scout', 'find'))] });
const family = [child, other, grandchild, mixed];

void test('two Agents combined by Eve: the child records both parents and what it inherited from each', () => {
  const { found, child: made } = crossed();
  assert.deepEqual(found.arrows.map((a) => a.id), ['noah:researcher', 'noah:writer']);
  const table = eveLineageTable([made]);
  const view = eveLineageView(table, { combination: made.id });
  assert.deepEqual(view.parents.map((p) => [p.relation, p.key, p.version, p.href, p.abilities]), [
    ['part', 'noah:researcher', H, '/noah/ready/agent?id=noah%3Aresearcher', [{ capability: 'research.market', label: '需要と競合を調べる', tool: 'search', steps: 1 }]],
    ['part', 'noah:writer', H, '/noah/ready/agent?id=noah%3Awriter', [{ capability: 'content.article', label: '記事を書く', tool: 'write', steps: 1 }]],
  ]);
  assert.equal(view.unfilledSteps, 1, 'the result reader has no part yet, so it is not counted as a parent');
  // 親のページからも、子へ行ける。
  for (const ref of ['noah:researcher', 'noah:writer'])
    assert.deepEqual(eveLineageView(table, { part: ref }).children.map((kin) => [kin.key, kin.relation, kin.versions, kin.href]),
      [[made.id, 'part', [1], `/noah/engineering/combinations/${encodeURIComponent(made.id)}`]]);
});

void test('grandchildren: parent → child → grandchild can be traced both ways, and a child can have two parent combinations', () => {
  const table = eveLineageTable(family);
  const fromWriter = eveLineageView(table, { part: 'noah:writer' });
  assert.deepEqual(fromWriter.children.map((kin) => kin.key), ['test:child']);
  assert.deepEqual(fromWriter.grandchildren.map((kin) => [kin.key, kin.relation, kin.via.key]), [['test:grandchild', 'combination', 'test:child'], ['test:mixed', 'combination', 'test:child']]);
  const childView = eveLineageView(table, { combination: 'test:child' });
  assert.deepEqual(childView.parents.map((p) => p.key), ['noah:researcher', 'noah:writer']);
  assert.deepEqual(childView.children.map((kin) => kin.key), ['test:grandchild', 'test:mixed']);
  const grand = eveLineageView(table, { combination: 'test:grandchild' });
  assert.deepEqual(grand.parents.map((p) => [p.relation, p.key, p.version]), [
    ['combination', 'test:child', '1'], ['part', 'noah:researcher', H], ['part', 'noah:other-writer', H], ['part', 'noah:painter', H],
  ]);
  assert.deepEqual(grand.parents[0].shape, { shared: 2, total: 3, overlap: 0.67 }, 'the grandchild kept 2 of its 3 steps from the child');
  assert.deepEqual(grand.parents[0].abilities.map((a) => [a.capability, a.tool, a.steps]), [['research.market', null, 1], ['content.article', null, 1]]);
  assert.equal(grand.parents[0].href, '/noah/engineering/combinations/test%3Achild');
  const mixedView = eveLineageView(table, { combination: 'test:mixed' });
  assert.deepEqual(mixedView.parents.filter((p) => p.relation === 'combination').map((p) => p.key), ['test:child', 'test:other']);
  // 子として出した点は、孫に重ねて出さない（孫は「子の子」だけ）。
  const fromResearcher = eveLineageView(table, { part: 'noah:researcher' });
  assert.deepEqual(fromResearcher.children.map((kin) => kin.key), ['test:child', 'test:grandchild']);
  assert.deepEqual(fromResearcher.grandchildren.map((kin) => [kin.key, kin.via.key]), [['test:mixed', 'test:child']]);
});

void test('cycles in the records stop the walk, are reported, and never hang the counts', () => {
  const x = combo({ id: 'test:x', parents: [{ id: 'test:y', version: 1 }], steps: [research(part('noah:a'))] });
  const y = combo({ id: 'test:y', parents: [{ id: 'test:x', version: 1 }], steps: [research(part('noah:b'))] });
  // 自分を親に書いた記録（defineCombination は通さないが、表は壊れずに読む）。
  const selfLoop = { ...combo({ id: 'test:self', steps: [research()] }), parents: [{ id: 'test:self', version: 1 }] };
  assert.throws(() => defineCombination(selfLoop), /parents/u);
  const table = eveLineageTable([x, y, selfLoop]);
  const xv = eveLineageView(table, { combination: 'test:x' });
  assert.deepEqual(xv.parents.map((p) => p.key), ['test:y', 'noah:a']);
  assert.deepEqual(xv.children.map((kin) => kin.key), ['test:y']);
  assert.deepEqual(xv.grandchildren, []);
  assert.deepEqual(xv.cycles.map((node) => node.key), ['test:x', 'test:y']);
  const sv = eveLineageView(table, { combination: 'test:self' });
  assert.deepEqual([sv.children, sv.cycles.map((node) => node.key)], [[], ['test:self']]);
  assert.deepEqual(eveInheritedUseCount(table, { combination: 'test:x' }), { kind: 'combination', key: 'test:x', children: 1, agents: 1, byGeneration: [1, 0, 0, 0], usedRuns: null });
  assert.deepEqual(eveInheritedUseCount(table, { combination: 'test:self' }, { generations: 16 }).agents, 0);
});

void test('a missing parent is shown as missing with its recorded id and version, and nothing is invented', () => {
  const orphan = combo({ id: 'test:orphan', parents: [{ id: 'test:gone', version: 3 }, { id: 'test:child', version: 9 }], steps: [research(part('noah:researcher', 'search'))] });
  const table = eveLineageTable([child, orphan]);
  const view = eveLineageView(table, { combination: 'test:orphan' });
  assert.deepEqual(view.parents.filter((p) => p.relation === 'combination').map((p) => [p.key, p.version, p.missing, p.href, p.title, p.shape, p.abilities]), [
    ['test:child', '9', true, '/noah/engineering/combinations/test%3Achild', '題 test:child', null, []],
    ['test:gone', '3', true, null, 'test:gone', null, []],
  ]);
  assert.equal(eveLineageView(table, { combination: 'test:gone' }), null, 'a combination without a file has no page of its own');
  assert.equal(eveInheritedUseCount(table, { combination: 'test:gone' }).children, 1, 'the child that names it still counts');
  // 部品は、子がいなくても「単体の Agent」として読める。
  const alone = eveLineageView(table, { part: 'noah:nobody' });
  assert.deepEqual([alone.parents, alone.children, alone.grandchildren, alone.versions, alone.unfilledSteps, alone.self.href],
    [[], [], [], [], null, '/noah/ready/agent?id=noah%3Anobody']);
});

void test('the same records give the same tree, whatever the order of the files, and the tree survives JSON', () => {
  const selectors = [{ combination: 'test:child' }, { combination: 'test:grandchild' }, { combination: 'test:mixed' }, { part: 'noah:researcher' }, { part: 'noah:writer' }];
  for (const selector of selectors) {
    const a = eveLineageView(eveLineageTable(family), selector);
    const b = eveLineageView(eveLineageTable([...family].reverse()), selector);
    assert.deepEqual(a, b, JSON.stringify(selector));
    assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  }
  assert.equal(eveLineageTable(family), eveLineageTable(family), 'the same list of files is read once');
  const shared = eveLineageTable(family);
  assert.ok(shared.links.every((link) => Object.isFrozen(link) && Object.isFrozen(link.abilities) && link.abilities.every(Object.isFrozen)), 'the shared table cannot be changed by a reader');
  assert.throws(() => { eveLineageView(shared, { combination: 'test:child' }).parents[0].abilities[0].steps = 99; }, TypeError);
  assert.deepEqual(eveInheritedUseCounts(eveLineageTable(family)), eveInheritedUseCounts(eveLineageTable([...family].reverse())));
});

void test('recording at creation: Eve records the parent combinations it overlaps, keeps named parents, and new versions keep them', () => {
  const { found, child: plain } = crossed();
  const sameShape = defineCombination({ ...plain, id: 'test:same-shape', title: '同じ形の先の組み合わせ' });
  const { child: recorded } = crossed([other, sameShape]);
  assert.deepEqual(recorded.parents, [{ id: 'test:same-shape', version: 1 }], 'the route overlaps the earlier combination completely');
  assert.equal(plain.parents, undefined, 'without earlier records, the discovery is unchanged');
  assert.deepEqual(recorded.steps.filter((s) => s.agent).map((s) => [s.agent.ref, s.agent.version, s.agent.tool, s.capability]),
    [['noah:researcher', H, 'search', 'research.market'], ['noah:writer', H, 'write', 'content.article']], 'the parts and their abilities are in the steps');
  assert.equal(found.arrows.length, 2);

  const base1 = combo({ id: 'test:base', steps: [research(part('noah:researcher')), article(part('noah:writer'))] });
  const base2 = defineCombination({ ...base1, version: 2 });
  const kid1 = combo({ id: 'test:kid', steps: [research(part('noah:researcher')), article(part('noah:writer')), image(part('noah:painter'))] });
  const kid2 = defineCombination({ ...kid1, version: 2, parents: [{ id: 'test:named', version: 4 }] });
  const earlier = [base1, base2, kid1, other];
  const out = eveRecordParents(kid2, earlier);
  // 2/3 が重なる（6 割以上）→ 一番新しい版を記録。名乗った親（ファイルが無くても）は残す。自分の古い版は親にしない。id の順。
  assert.deepEqual(out.parents, [{ id: 'test:base', version: 2 }, { id: 'test:named', version: 4 }]);
  assert.deepEqual(eveRecordParents(out, earlier), out, 'recording twice changes nothing');
  assert.deepEqual(eveRecordParents(kid2, earlier, 0.7).parents, [{ id: 'test:named', version: 4 }], 'below the threshold, only the named parent');
  assert.equal(eveRecordParents(kid1, [kid1]).parents, undefined, 'an earlier version of itself is the version history, not a parent');

  // 作り替え（新しい版）は、元にした組み合わせをそのまま持つ。版の流れに、替えた部品が出る。
  const v2 = eveCombinationFile('affiliate:ai-tools:blog:rentracks', 2);
  const offers = 'd381262de7560d9416073b88cc43a77df1fb759c1facbb58d7ae46f56e12f1ab';
  const v3 = eveWithAgent(v2, 'offers', { ref: 'eve-part:offer-compare', version: offers, tool: 'run' });
  assert.deepEqual(v3.parents, v2.parents);
  const view = eveLineageView(eveLineageTable([...eveCombinationFiles(), v3]), { combination: v3.id, version: 3 });
  assert.deepEqual(view.versions.find((v) => v.version === 3), { version: 3, current: true, changedParts: [{ ref: 'eve-part:offer-compare', from: null, to: offers }], addedSteps: 0, removedSteps: 0 });
  assert.ok(view.parents.some((p) => p.key === 'eve-part:offer-compare' && p.abilities[0].capability === 'research.offer'));
});

void test('the registered files: Rentracks records the first combination it was made from, and every file records what the shape rule finds', () => {
  // docs/services/eve-si.md の表「最初の組み合わせ（affiliate:ai-tools:blog）から、ASP をレントラックス、媒体を登録済みの物に変えた別の組み合わせ」。
  for (const version of [1, 2]) assert.deepEqual(eveCombinationFile('affiliate:ai-tools:blog:rentracks', version).parents, [{ id: 'affiliate:ai-tools:blog', version: 1 }]);
  // 最初の組み合わせは一番先。A8 は元にした記録が無く、形の重なりも 6 割に届かない（0.42）ので、親の組み合わせは無い。
  assert.equal(eveCombinationFile('affiliate:ai-tools:blog', 1).parents, undefined);
  assert.equal(eveCombinationFile('affiliate:ai-agent-cloud:blog:a8', 1).parents, undefined);
  // 名乗らなくても、形が 6 割以上重なれば記録する（docs/services/agent-engineering-rules.md の 12 章の決まり 2）。
  // 組み合わせを足す時は、先に登録した物で eveRecordParents を通し、出た親をファイルに書く。
  const files = eveCombinationFiles();
  files.forEach((file, i) => assert.deepEqual(eveRecordParents(file, files.slice(0, i)).parents ?? null, file.parents ?? null, `${file.id} 版 ${file.version}: 親の記録が足りない`));

  const rentracks = eveCatalogLineageView({ combination: 'affiliate:ai-tools:blog:rentracks', version: 2 });
  assert.deepEqual(rentracks.parents.map((p) => [p.relation, p.key, p.relation === 'part' ? p.version.slice(0, 8) : p.version]), [
    ['combination', 'affiliate:ai-tools:blog', '1'],
    ['part', 'eve-part:terms-reader', '7ff8d75a'], ['part', 'eve-part:keyword-research', '7f46d1d8'], ['part', 'eve-part:ad-check', '9adeb66c'], ['part', 'eve-part:results-csv', '4aa85f4e'],
  ]);
  assert.deepEqual(rentracks.parents[0].shape, { shared: 10, total: 13, overlap: 0.77 });
  assert.deepEqual(rentracks.parents[1].abilities, [{ capability: 'research.terms', label: '規約と登録の要件を確かめる', tool: 'run', steps: 2 }]);
  assert.ok(rentracks.parents.filter((p) => p.relation === 'part').every((p) => p.href === null), 'Eve parts are not listed on Noah, so they have no page');
  assert.deepEqual(rentracks.versions.slice(0, 2).map((v) => [v.version, v.current, v.changedParts.map((p) => p.ref)]),
    [[1, false, []], [2, true, ['eve-part:terms-reader', 'eve-part:keyword-research']]]);
  assert.equal(rentracks.unfilledSteps, 6);
  const first = eveCatalogLineageView({ combination: 'affiliate:ai-tools:blog', version: 1 });
  assert.deepEqual(first.children.find((kin) => kin.key === 'affiliate:ai-tools:blog:rentracks')?.versions.slice(0, 2), [1, 2]);
  assert.deepEqual([first.parents, first.unfilledSteps], [[], 11]);
  const a8 = eveCatalogLineageView({ combination: 'affiliate:ai-agent-cloud:blog:a8', version: 1 });
  assert.deepEqual([a8.parents.length, a8.parents.every((p) => p.relation === 'part'), a8.unfilledSteps], [10, true, 0]);
  assert.equal(eveCatalogLineage(), eveCatalogLineage());
  assert.ok(Object.isFrozen(files), 'the registry the tree is cached on cannot be changed by a reader');
  assert.throws(() => files.push(files[0]), TypeError);
});

void test('inherited-use counts for the support list (4.13): other Agents that inherited it, and recorded runs that used it', () => {
  const terms = eveCatalogInheritedUse({ part: 'eve-part:terms-reader' });
  assert.ok(terms.children >= 2 && terms.agents >= 2, 'Rentracks and A8 both use the terms reader');
  assert.ok(terms.usedRuns >= 1, 'the A8 run read the terms with it');
  assert.equal(eveCatalogInheritedUse({ part: 'eve-part:results-csv' }).byGeneration.length, 4, 'four generations, like the existence share');
  const base = eveCatalogInheritedUse({ combination: 'affiliate:ai-tools:blog' });
  assert.ok(base.children >= 1 && base.agents >= 1);
  const all = eveCatalogInheritedUses();
  assert.ok(all.length >= 11);
  assert.ok(all.every((row, i) => i === 0 || all[i - 1].agents >= row.agents), 'most inherited first');
  assert.deepEqual(all, eveCatalogInheritedUses(), 'deterministic');
  // 決まった見本: 世代と、回の記録の数え方。
  const table = eveLineageTable(family);
  assert.deepEqual(eveInheritedUseCount(table, { part: 'noah:writer' }), { kind: 'part', key: 'noah:writer', children: 1, agents: 3, byGeneration: [1, 2, 0, 0], usedRuns: null });
  assert.deepEqual(eveInheritedUseCount(table, { part: 'noah:writer' }, { generations: 1 }).agents, 1);
  const runs = [
    { combinationId: 'test:child', version: 1, steps: { research: { state: 'done', part: { ref: 'noah:researcher', version: H } }, article: { state: 'done', part: { ref: 'noah:writer', version: H } } } },
    { combinationId: 'test:grandchild', version: 1, steps: { research: { state: 'done', part: { ref: 'noah:researcher', version: H } }, article: { state: 'failed', part: { ref: 'noah:other-writer', version: H } } } },
    { combinationId: 'test:unrelated', version: 1, steps: { research: { state: 'done', part: { ref: 'noah:writer', version: H } } } },
  ];
  assert.equal(eveInheritedUseCount(table, { part: 'noah:writer' }, { runs }).usedRuns, 1, 'only runs of its descendants where its own step finished');
  assert.equal(eveInheritedUseCount(table, { combination: 'test:child' }, { runs }).usedRuns, 1, 'the grandchild ran a step shaped like the child');
  assert.throws(() => eveInheritedUseCount(table, { part: 'noah:writer' }, { generations: 0 }), /generations/u);
});

void test('built on noahLineage (PR #207): the same parents, children and versions; a part only an old version used is no longer a child', () => {
  const files = eveCombinationFiles();
  const key = (relation, id) => `${relation === 'part' || relation === 'agent' ? 'agent' : 'combination'}:${id}`;
  for (const c of files) {
    const base = noahLineage(c.id, files, c.version);
    const view = eveCatalogLineageView({ combination: c.id, version: c.version });
    assert.deepEqual([...new Set(view.parents.map((p) => key(p.relation, p.key)))].sort(), base.parents.map((p) => key(p.kind, p.id)).sort(), `${c.id}@${c.version}`);
    assert.deepEqual(view.children.map((kin) => kin.key), base.children.map((kin) => kin.id));
    assert.deepEqual(view.versions.map((v) => v.version), base.versions);
  }
  for (const ref of new Set(files.flatMap((c) => c.steps.flatMap((s) => (s.agent ? [s.agent.ref] : []))))) {
    assert.deepEqual(eveCatalogLineageView({ part: ref }).children.map((kin) => kin.key), noahLineage(ref, files).children.map((kin) => kin.id), ref);
    assert.equal(eveCatalogInheritedUse({ part: ref }).children, noahLineage(ref, files).children.length, ref);
  }
  // 作り替えで部品を替えた: 古い部品の子は、もう無い（一番新しい版が使う物だけ）。表には、古い版の行が記録として残る。
  const kid1 = combo({ id: 'test:kid', steps: [research(part('noah:old')), article(part('noah:writer'))] });
  const kid2 = eveWithAgent(kid1, 'research', { ref: 'noah:new', version: H, tool: 'run' });
  const table = eveLineageTable([kid1, kid2]);
  assert.deepEqual(eveLineageView(table, { part: 'noah:old' }).children, []);
  assert.deepEqual(eveInheritedUseCount(table, { part: 'noah:old' }), { kind: 'part', key: 'noah:old', children: 0, agents: 0, byGeneration: [0, 0, 0, 0], usedRuns: null });
  assert.deepEqual(eveLineageView(table, { part: 'noah:new' }).children.map((kin) => [kin.key, kin.versions]), [['test:kid', [2]]]);
  assert.deepEqual(eveLineageView(table, { part: 'noah:writer' }).children.map((kin) => [kin.key, kin.versions]), [['test:kid', [1, 2]]]);
  assert.deepEqual(eveInheritedUseCounts(table).map((use) => use.key), ['noah:new', 'noah:writer']);
  assert.ok(table.links.some((link) => link.parent.kind === 'part' && link.parent.ref === 'noah:old' && link.child.version === 1));
});

void test('page links and ability names', () => {
  assert.equal(eveLineageHref('combination', 'affiliate:ai-tools:blog'), '/noah/engineering/combinations/affiliate%3Aai-tools%3Ablog');
  assert.equal(eveLineageHref('part', 'eve-part:terms-reader'), null);
  assert.equal(eveLineageHref('part', 'mcp-registry:test.provider/agent-1'), '/noah/ready/agent?id=mcp-registry%3Atest.provider%2Fagent-1');
  assert.equal(eveCapabilityLabel('research.terms'), '規約と登録の要件を確かめる');
  assert.equal(eveCapabilityLabel('glue.convert'), 'つなぎ目の変換');
  assert.deepEqual([eveCapabilityLabel('made.up'), eveCapabilityLabel(null)], [null, null]);
});

const COMPONENT = 'components/noah-agent-lineage.tsx';
void test('every lineage word and every inherited ability has the five translations, and the page never says 遺伝子・劣性・淘汰', () => {
  const file = readFileSync(new URL(`../${COMPONENT}`, import.meta.url), 'utf8');
  const source = ts.createSourceFile(COMPONENT, file, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const literals = [];
  (function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) literals.push(node.arguments[0].text);
    else if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isConditionalExpression(node.arguments[0]))
      for (const branch of [node.arguments[0].whenTrue, node.arguments[0].whenFalse]) if (ts.isStringLiteral(branch)) literals.push(branch.text);
    ts.forEachChild(node, visit);
  })(source);
  assert.ok(literals.length >= 25, `${literals.length} words`);
  for (const text of [...literals, ...Object.values(NOAH_CAPABILITIES).map((c) => c.label), 'つなぎ目の変換']) {
    assert.ok(NOAH_MESSAGES[text], `辞書に無い: ${text}`);
    assert.equal(NOAH_MESSAGES[text].length, 5, text);
  }
  for (const word of ['遺伝子', '劣性', '淘汰']) assert.ok(literals.every((text) => !text.includes(word)), word);
});

void test('the tree on the page: parents with inherited abilities, this Agent with its versions, children and grandchildren — in Japanese and English', () => {
  const table = eveLineageTable(family);
  const ui = screen({ fetch: async () => ({ body: {} }) });
  const page = ui.mount(COMPONENT, { view: eveLineageView(table, { combination: 'test:child' }) });
  const text = page.text();
  for (const words of ['家系図', '親', 'noah:researcher', '需要と競合を調べる', '道具: search', '記事を書く', 'この Agent', '題 test:child', '子', '題 test:grandchild', 'これを元にした', '孫', 'この Agent を受け継いだ Agent']) {
    if (words === 'この Agent を受け継いだ Agent') assert.ok(!text.includes(words), 'it has children, so the empty note is not shown');
    else assert.ok(text.includes(words), words);
  }
  assert.deepEqual(page.find('a').map((node) => [page.text(node), node.props.href]), [
    ['noah:researcher', '/noah/ready/agent?id=noah%3Aresearcher'], ['noah:writer', '/noah/ready/agent?id=noah%3Awriter'],
    ['題 test:grandchild', '/noah/engineering/combinations/test%3Agrandchild'], ['題 test:mixed', '/noah/engineering/combinations/test%3Amixed'],
  ]);
  const grand = ui.mount(COMPONENT, { view: eveLineageView(table, { part: 'noah:writer' }) });
  assert.match(grand.text(), /孫2/u);
  assert.match(grand.text(), /題 test:child から/u, 'a grandchild says which child it came through');
  const english = screen({ locale: 'en', fetch: async () => ({ body: {} }) }).mount(COMPONENT, { view: eveLineageView(table, { combination: 'test:grandchild' }) });
  for (const words of ['Family tree', 'Parents', 'Base combination', 'Steps with the same shape: 2 / 3', 'Inherited abilities', 'Research demand and competitors', 'This Agent', 'Children', 'Grandchildren', 'No grandchildren yet.'])
    assert.ok(english.text().includes(words), words);
  // 本物の組み合わせ: 版の流れ。
  const rentracks = ui.mount(COMPONENT, { view: eveCatalogLineageView({ combination: 'affiliate:ai-tools:blog:rentracks', version: 2 }) });
  assert.match(rentracks.text(), /版 1/u);
  assert.match(rentracks.text(), /版 2 · 今の版/u);
  assert.match(rentracks.text(), /部品を替えた: eve-part:terms-reader・eve-part:keyword-research/u);
  assert.match(rentracks.text(), /部品がまだ決まっていない工程が 6 あります/u);
  assert.match(rentracks.text(), /Eve の部品/u);
});

void test('the tree on the page: a standalone Agent, a missing parent and a cycle are said in words', () => {
  const ui = screen({ fetch: async () => ({ body: {} }) });
  const alone = ui.mount(COMPONENT, { view: eveLineageView(eveLineageTable([]), { part: 'noah:nobody' }), name: 'ひとりの Agent' });
  assert.equal(alone.text(), '家系図親の記録はありません。この Agent を受け継いだ Agent も、まだありません。');
  const orphan = combo({ id: 'test:orphan', parents: [{ id: 'test:gone', version: 3 }], steps: [research(part('noah:researcher', 'search'))] });
  const missing = ui.mount(COMPONENT, { view: eveLineageView(eveLineageTable([orphan]), { combination: 'test:orphan' }) });
  assert.match(missing.text(), /この親の記録（組み合わせのファイル）が見つかりません/u);
  assert.equal(missing.find('a').some((node) => node.props.href?.includes('gone')), false, 'a missing parent has no link');
  const x = combo({ id: 'test:x', parents: [{ id: 'test:y', version: 1 }], steps: [research(part('noah:a'))] });
  const y = combo({ id: 'test:y', parents: [{ id: 'test:x', version: 1 }], steps: [research(part('noah:b'))] });
  const loop = ui.mount(COMPONENT, { view: eveLineageView(eveLineageTable([x, y]), { combination: 'test:x' }) });
  assert.match(loop.text(), /記録が循環しているので、ここで辿るのを止めました: 題 test:x・題 test:y/u);
});

void test('Agent detail: /api/noah/intake?id= carries the tree, and the page shows it at the bottom', async (t) => {
  const f = fixture(t, async () => registryPage([entry(1)]));
  await f.store.sync();
  markListed(f, 1);
  const id = familyId(1);
  const table = eveLineageTable([combo({ id: 'test:uses-agent', steps: [research(part(id, 'lookup'))] })]);
  const read = async (extra) => (await createIntakeApi({
    ...f.deps, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true' }), ...extra,
  })(new Request(`https://noah.test/api/noah/intake?id=${encodeURIComponent(id)}`))).json();
  const withTree = await read({ lineage: (agent) => eveLineageView(table, { part: agent }) });
  assert.equal(withTree.id, id);
  assert.deepEqual(withTree.lineage.children.map((kin) => [kin.key, kin.abilities[0].tool]), [['test:uses-agent', 'lookup']]);
  assert.equal((await read({})).lineage, undefined, 'without the dependency, the detail is unchanged');
  const broken = await read({ lineage: () => { throw Error('lineage unavailable'); } });
  assert.deepEqual([broken.id, broken.lineage], [id, undefined], 'a broken tree never breaks the detail');

  const w = await world(t, { [hostOf(1)]: mcpServer() });
  const MODULES = { '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-ask-view': askView, '@/lib/noah-bot-notice': botNotice, '@/lib/noah-form': formLib, '@/lib/noah-surface': surface, 'next/image': { default: 'img' }, 'next/navigation': { usePathname: () => '/noah/ready' } };
  const base = w.browser({ user: null });
  const tree = eveLineageView(table, { part: id });
  const withLineage = async (request) => {
    const reply = await base(request);
    return request.url.startsWith('/api/noah/intake?id=') && (reply.status ?? 200) === 200 ? { ...reply, body: { ...reply.body, lineage: tree } } : reply;
  };
  const shown = screen({ fetch: withLineage, modules: MODULES, now: w.f.time() }).mount('components/noah-ready-detail.tsx', { id });
  await shown.flush();
  const section = shown.find('section').find((node) => node.props['data-noah-lineage'] === '');
  assert.ok(section, 'the tree is on the page');
  assert.match(shown.text(section), /家系図/u);
  assert.match(shown.text(section), /題 test:uses-agent/u);
  assert.match(shown.text(section), /Agent 1/u, 'this Agent is called by the name the page shows');
  const plain = screen({ fetch: base, modules: MODULES, now: w.f.time() }).mount('components/noah-ready-detail.tsx', { id });
  await plain.flush();
  assert.equal(plain.find('section').some((node) => node.props['data-noah-lineage'] === ''), false, 'no tree in the reply, no tree on the page');
  assert.match(plain.text(), /Agent 1/u);
});

// 審議 noah-gene の 8 章の条件 1（R-noah-gene-01）と 4（R-noah-gene-03）。
void test('R-noah-gene-01: both parents are shown like the children, and all three versions can be opened', () => {
  const v1 = combo({ id: 'test:three', parents: [{ id: 'test:child', version: 1 }, { id: 'test:other', version: 1 }], steps: [research()] });
  const v2 = defineCombination({ ...v1, version: 2 }), v3 = defineCombination({ ...v1, version: 3 });
  const kid = combo({ id: 'test:three-kid', parents: [{ id: 'test:three', version: 3 }], steps: [research()] });
  const table = eveLineageTable([child, other, v1, v2, v3, kid]);
  const ui = screen({ fetch: async () => ({ body: {} }) });
  const hrefOf = (version) => `/noah/engineering/combinations/test%3Athree?version=${version}`;
  for (const at of [undefined, 1, 2, 3]) {
    const view = eveLineageView(table, { combination: 'test:three', version: at }), seen = at ?? 3;
    assert.deepEqual(view.versions.map((v) => [v.version, v.current]), [1, 2, 3].map((v) => [v, v === seen]));
    const page = ui.mount(COMPONENT, { view }), text = page.text();
    for (const version of [1, 2, 3]) assert.ok(text.includes(`版 ${version}`), `版 ${version}`);
    const links = page.find('a').filter((node) => node.props.href.includes('?version='));
    assert.deepEqual(links.map((node) => node.props.href), [1, 2, 3].filter((v) => v !== seen).map(hrefOf), 'every other version opens');
    // 古い版を開いている時に、その版を「今の版」と呼ばない。
    assert.ok(text.includes('版 3 · 今の版'));
    assert.equal(text.includes(`版 ${seen} · 見ている版`), seen !== 3);
    // 親は 2 つとも出て、子と同じ大きさの札（同じ class の一覧と札）を使う。
    assert.deepEqual(view.parents.map((p) => p.key), ['test:child', 'test:other']);
    const cards = page.find('li').filter((node) => node.props['data-relation']);
    assert.deepEqual(cards.map((node) => ['題 test:child', '題 test:other', '題 test:three-kid'].find((title) => page.text(node).includes(title))), ['題 test:child', '題 test:other', '題 test:three-kid']);
    assert.equal(new Set(cards.map((node) => node.props.className)).size, 1);
  }
  assert.ok(eveCombinationFile('affiliate:ai-tools:blog:rentracks', 1), 'the page can read an old version');
});

void test('R-noah-gene-03: 16 parents pass, 17 are refused with the reason, and none are dropped', () => {
  assert.equal(EVE_PARENTS_MAX, 16);
  assert.equal(EVE_PARENTS_OVER, '1 回に使える親は 16 まで。先に 2 つずつ合わせてください。');
  const refused = (error) => error.path === 'parents' && error.message.includes(EVE_PARENTS_OVER);
  const named = (count) => Array.from({ length: count }, (_, i) => ({ id: `test:p${String(i).padStart(2, '0')}`, version: 1 }));
  const kid = combo({ id: 'test:many', steps: [research()] });
  assert.equal(defineCombination({ ...kid, parents: named(16) }).parents.length, 16);
  assert.throws(() => defineCombination({ ...kid, parents: named(17) }), refused);
  // 形の重なりで見つかった親と、名乗った親を足して数える。
  const earlier = named(17).map(({ id }) => combo({ id, steps: [research()] }));
  assert.deepEqual(eveRecordParents(kid, earlier.slice(0, 16)).parents, named(16));
  assert.throws(() => eveRecordParents(kid, earlier), refused);
  const declared = { ...kid, parents: [{ id: 'test:named', version: 1 }] };
  assert.equal(eveRecordParents(declared, earlier.slice(0, 15)).parents.length, 16);
  assert.throws(() => eveRecordParents(declared, earlier.slice(0, 16)), refused);
  // Eve の発見から作る道も、理由を出して止まる。
  const same = crossed().child;
  assert.throws(() => crossed(named(17).map(({ id }) => defineCombination({ ...same, id }))), refused);
  // 姿に出る親は 12 まで。家系図には 13 でも全部出し、そう書く。
  const ui = screen({ fetch: async () => ({ body: {} }) });
  for (const count of [12, 13]) {
    const page = ui.mount(COMPONENT, { view: eveLineageView(eveLineageTable([defineCombination({ ...kid, parents: named(count) })]), { combination: kid.id }) });
    assert.equal(page.find('li').filter((node) => node.props['data-relation']).length, count);
    assert.equal(page.text().includes('姿に出る親は 12 までです。'), count > 12);
  }
});

void test('a private parent is counted, but its name and number never reach the page', () => {
  const table = eveLineageTable([]);
  const base = eveLineageView(table, { part: 'noah:merged' });
  const view = eveLineageWithParents(base, [
    { ref: 'secret-tool-1', title: '秘密の名前 1', isPublic: false },
    { ref: 'noah:open', title: '公開の親', isPublic: true },
    { ref: 'secret-tool-2', title: '秘密の名前 2', isPublic: undefined },
    { ref: 'noah:open', title: '公開の親', isPublic: true },
  ]);
  assert.deepEqual(base.parents, [], 'the original tree is unchanged');
  assert.equal(view.parents.length, 3);
  const cast = noahLineageCast(table, view);
  assert.doesNotMatch(JSON.stringify([view, cast]), /secret|秘密/u);
  const ui = screen({ fetch: async () => ({ body: {} }) });
  for (const props of [{ view }, { view, cast }]) {
    const page = ui.mount(COMPONENT, props);
    const cards = page.find('li').filter((node) => node.props['data-relation']);
    assert.deepEqual(cards.map((node) => page.text(node) === '非公開の親'), [true, false, true], 'nothing but the words');
    assert.ok(page.text(cards[1]).includes('公開の親') && page.text(cards[1]).includes('元にした Agent'));
    assert.deepEqual(page.find('a').map((node) => node.props.href), ['/noah/ready/agent?id=noah%3Aopen']);
    assert.ok(!page.text().includes('元にした Agent の記録が無い'));
  }
});
