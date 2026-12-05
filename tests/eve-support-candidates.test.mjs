// エージェントエンジニアへの支援の候補の一覧（指示書 160 の 4.13）。合格条件: 一覧が、保守の記録と受け継がれた数で並ぶ。
// 式は lib/eve-support-candidates.ts。家系図の辿り方は 4.12（lib/eve-agent-lineage.ts）、稼ぎは lib/eve-agent-usage.ts。
// 組み合わせ・作者・金額はすべて作り話。外へは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineCombination } from '../lib/eve-combination.ts';
import { eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { eveCatalogLineage } from '../lib/eve-agent-lineage-catalog.ts';
import { eveInheritedDescendants, eveInheritedUseCount, eveLineageTable } from '../lib/eve-agent-lineage.ts';
import { eveRunRecords } from '../lib/eve-run-records.ts';
import { eveAgentUsage, eveUsageRecords } from '../lib/eve-agent-usage.ts';
import { EVE_SUPPORT_ORDER, eveSupportCandidates } from '../lib/eve-support-candidates.ts';

const H = 'abcdef012345', H2 = '0123456789ab', H3 = 'fedcba987654';
const part = (ref, version = H) => ({ ref, version, tool: 'run' });
const step = (id, capability, agent, flow, after = []) => ({ id, label: id, kind: 'auto', capability, after, agent, flow });
const research = (agent) => step('research', 'research.market', agent, { inputs: ['topic'], outputs: ['report'] });
const article = (agent) => step('article', 'content.article', agent, { inputs: ['report'], outputs: ['article'] }, ['research']);
const image = (agent) => step('image', 'content.image', agent, { inputs: ['article'], outputs: ['image'] }, ['article']);
const person = (id) => ({ kind: 'person', id });
function combo({ id, version = 1, author, parents, steps }) {
  return defineCombination({
    schema: 'eve-combination/1', id, version, title: `題 ${id}`, blueprint: null, origin: 'discovered', demand: null,
    author, ...(parents ? { parents } : {}), finance: false, keepForSelf: [], budget: { perRunYen: 1_000, trialYen: 1_000 },
    steps: [...steps, { id: 'payout', label: '入金を確かめる', kind: 'human', reason: '本人の口座', after: [steps[steps.length - 1].id] }],
    exit: { step: 'payout', material: '入金確認', source: '明細', counts: 'approved-or-paid' },
  });
}

// 作者 6 人と Eve。p の「基礎」を q が受け継ぎ（子）、q の子がさらに受け継ぐ（孫）。Eve は p の「単体」を受け継いだ。r は 2 回、s は 1 回作り替えた。
const family = [
  combo({ id: 'p:base', author: person('person-p'), steps: [research(part('noah:researcher')), article(part('noah:writer'))] }),
  combo({ id: 'p:base', version: 2, author: person('person-p'), steps: [research(part('noah:researcher', H2)), article(part('noah:writer'))] }),
  combo({ id: 'p:solo', author: person('person-p'), steps: [research(part('noah:scout'))] }),
  combo({ id: 'q:kid', author: person('person-q'), parents: [{ id: 'p:base', version: 2 }],
    steps: [research(part('noah:researcher')), article(part('noah:writer')), image(part('noah:painter'))] }),
  combo({ id: 'q:grandkid', author: person('person-q'), parents: [{ id: 'q:kid', version: 1 }],
    steps: [research(part('noah:researcher')), article(part('noah:writer-2')), image(part('noah:painter'))] }),
  combo({ id: 'r:one', author: person('person-r'), steps: [research(part('noah:r'))] }),
  combo({ id: 'r:one', version: 2, author: person('person-r'), steps: [research(part('noah:r', H2))] }),
  combo({ id: 'r:one', version: 3, author: person('person-r'), steps: [research(part('noah:r', H3))] }),
  combo({ id: 's:one', author: person('person-s'), steps: [research(part('noah:s'))] }),
  combo({ id: 's:one', version: 2, author: person('person-s'), steps: [research(part('noah:s', H2))] }),
  combo({ id: 'u:one', author: person('person-u'), steps: [research(part('noah:u'))] }),
  combo({ id: 't:one', author: person('person-t'), steps: [research(part('noah:t'))] }),
  combo({ id: 'eve:auto', author: { kind: 'eve' }, parents: [{ id: 'p:solo', version: 1 }], steps: [research(part('noah:scout'))] }),
];
const run = (combinationId, updatedAt, steps) => ({ schema: 'eve-run/1', runId: `run-${combinationId.replace(/[^a-z0-9]/g, '-')}`, combinationId, version: 1,
  startedAt: updatedAt, updatedAt, inputs: {}, owner: [], costYen: 0, steps });
const done = { state: 'done', reason: '', at: '2026-11-20T00:00:00Z', costYen: 0, ms: 1 };
const runs = [
  run('q:grandkid', '2026-11-21T00:00:00Z', { research: done }), // p の基礎の形（調べる）と、q の子の形を受け継いで動いた。
  run('eve:auto', '2026-11-22T00:00:00Z', { research: done }), // p の単体の形を受け継いで動いた。
  run('p:base', '2026-11-23T00:00:00Z', { research: done }), // p 自身の回（受け継がれた回ではない）。最後に使われた日には入る。
];

void test('the support list is ordered by the maintenance record first, then by how many other Agents inherited the work', () => {
  const table = eveLineageTable(family);
  const list = eveSupportCandidates({ combinations: family, table, runs, usages: [] });
  assert.deepEqual(EVE_SUPPORT_ORDER, ['rebuilds', 'inheritedByOthers', 'inheritedAgents', 'usedRuns', 'combinations', 'author']);
  assert.deepEqual(list.authors.map((a) => [a.author, a.maintenance.rebuilds, a.inherited.byOthers, a.inherited.agents, a.inherited.usedRuns, a.maintenance.combinations]), [
    ['person-r', 2, 0, 0, 0, 1], // 作り替えが一番多い。
    ['person-p', 1, 2, 3, 2, 2], // 作り替えは s と同じ 1 回。ほかの作者（q）の Agent 2 つに受け継がれたので、s より先。
    ['person-s', 1, 0, 0, 0, 1],
    ['person-q', 0, 0, 1, 1, 2], // 作り替え 0。自分の Agent（孫）に受け継がれた 1 つで、t と u より先。
    ['person-t', 0, 0, 0, 0, 1], // ここから下は同じ数なので、作者の名前の順。
    ['person-u', 0, 0, 0, 0, 1],
  ]);
  assert.deepEqual(list.excluded, { eveLines: 1 }, 'Eve is not an engineer to support; its combination is counted, not listed');
  const p = list.authors.find((a) => a.author === 'person-p');
  // 保守と改善: 版 3（基礎の 1・2 と単体）、基礎の版 2 で部品を 1 つ差し替えた。最後に使われた日は、p の組み合わせの回の記録。
  assert.deepEqual(p.maintenance, { combinations: 2, versions: 3, rebuilds: 1, changedParts: 1, addedSteps: 0, removedSteps: 0, lastUsedAt: Date.parse('2026-11-23T00:00:00Z') });
  assert.deepEqual(p.lines.map((line) => [line.agentId, line.versions, line.rebuilds, line.inherited.children, line.inherited.agents, line.inherited.usedRuns]),
    [['p:base', [1, 2], 1, 1, 2, 1], ['p:solo', [1], 0, 1, 1, 1]]);
  // 受け継いだ Agent は 3 つ（q の子・q の孫・Eve の物）。ほかの作者（人）の物は q の 2 つ。Eve の物は数に入るが、ほかの作者には数えない。
  assert.deepEqual([...new Set(['p:base', 'p:solo'].flatMap((id) => eveInheritedDescendants(table, { combination: id }).ids))].sort(), ['eve:auto', 'q:grandkid', 'q:kid']);
  // 同じ回は 1 回: 孫の回は、基礎（p）と子（q）の両方から受け継いだが、p の数では 1 回。
  assert.equal(eveInheritedUseCount(table, { combination: 'q:kid' }, { runs }).usedRuns, 1);
  const q = list.authors.find((a) => a.author === 'person-q');
  assert.deepEqual([q.inherited.byOthers, q.inherited.agents, q.maintenance.lastUsedAt], [0, 1, Date.parse('2026-11-21T00:00:00Z')], 'its own grandchild is counted, but not as another author');
  // 並べ方は記録だけで決まる: ファイルの順と回の順を変えても同じ。
  const shuffled = eveSupportCandidates({ combinations: [...family].reverse(), table: eveLineageTable([...family].reverse()), runs: [...runs].reverse(), usages: [] });
  assert.deepEqual(shuffled, list);
});

void test('earnings per unit of compute are shown per author, never used for the order, and are withheld when the Works cannot all be counted', () => {
  const t = Date.parse('2026-11-20T03:00:00Z');
  let n = 0;
  const receipt = (stage, amountYen) => {
    const ref = String(++n).padStart(4, '0');
    return { stage, source: { paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen, reference: ref.repeat(16), evidenceSha256: ref.replace(/0/g, 'e').repeat(16), observedAt: t + n };
  };
  const operation = (agentId, version, paid, cost) => ({ owner: `owner-${agentId}`, job: { id: crypto.randomUUID(), title: '収益記録', templateId: 'noah-revenue-operation',
    revision: 1, status: 'review', steps: [], events: [], plan: { schemaVersion: 1, objective: '収益記録', approvalGates: [] },
    createdAt: new Date(t).toISOString(), updatedAt: new Date(t).toISOString(),
    noahRevenue: { schema: 'noah-work-revenue/1', combinationId: agentId, version, author: person('x'), authorRelation: 'self', issuer: 'signed-provider',
      receipts: [receipt('paid', paid), receipt('cost', cost)] } } });
  // t の稼ぎを大きくしても、並びは変わらない（稼ぎは並べ方に使わない）。p は 4,000 + 1,000 − 1,000 = 4,000 円を 3 件で。
  const usages = eveAgentUsage(eveUsageRecords([
    operation('p:base', 2, 5_000, 1_000), operation('p:base', 2, 1_000, 0), operation('p:solo', 1, 2_000, 3_000), operation('t:one', 1, 900_000, 0),
  ]), { from: 0, to: t + 1_000_000 });
  const table = eveLineageTable(family);
  const list = eveSupportCandidates({ combinations: family, table, runs, usages });
  assert.deepEqual(list.authors.map((a) => a.author), ['person-r', 'person-p', 'person-s', 'person-q', 'person-t', 'person-u']);
  const works = (author) => list.authors.find((a) => a.author === author).earnings.find((row) => row.unit === 'works');
  assert.deepEqual([works('person-p').pairedWorks, works('person-p').pairedNetYen, works('person-p').yenPerScale, works('person-p').state], [3, 4_000, 1_333.3, 'confirmed']);
  assert.deepEqual([works('person-t').yenPerScale, works('person-q').yenPerScale, works('person-q').state], [900_000, null, 'unobserved']);
  const p = list.authors.find((a) => a.author === 'person-p');
  assert.equal(p.maintenance.lastUsedAt, Date.parse('2026-11-23T00:00:00Z'), 'the latest of the Works and the runs');
  assert.ok(list.authors.every((a) => a.earnings.find((row) => row.unit === 'toolCalls').yenPerScale === null), 'income-only Works have no tool calls to divide by');
  // 数え切れない（上限を超えた）時は、稼ぎと最後に使われた日を出さない。保守の記録と受け継がれた数は、組み合わせのファイルから出る。
  const over = eveSupportCandidates({ combinations: family, table, runs, usages: null });
  assert.deepEqual(over.authors.map((a) => [a.author, a.earnings, a.maintenance.lastUsedAt]), list.authors.map((a) => [a.author, null, null]));
  assert.deepEqual(over.authors.map((a) => a.inherited), list.authors.map((a) => a.inherited));
});

void test('the registered combinations: one engineer today, with the Rentracks rebuild and the first combination inherited by Rentracks', () => {
  const list = eveSupportCandidates({ combinations: eveCombinationFiles(), table: eveCatalogLineage(), runs: eveRunRecords(), usages: [] });
  assert.equal(list.authors.length, 1);
  const [noelle] = list.authors;
  assert.equal(noelle.author, 'noellesugar99');
  // 組み合わせ 3（最初の物・レントラックス・A8）、版 4、作り替え 1（レントラックスの版 2 で、規約を読む部品と検索の言葉の部品を差し替えた）。
  assert.deepEqual([noelle.maintenance.combinations, noelle.maintenance.versions, noelle.maintenance.rebuilds, noelle.maintenance.changedParts], [3, 4, 1, 2]);
  // 最初の組み合わせを、レントラックスが受け継いだ（同じ作者の Agent なので、ほかの作者の数は 0）。A8 の回は、受け継がれた回ではない。
  assert.deepEqual(noelle.inherited, { agents: 1, byOthers: 0, usedRuns: 0 });
  assert.equal(noelle.maintenance.lastUsedAt, Date.parse('2026-11-25T07:54:41.761Z'), 'the A8 run is the latest recorded use');
  assert.deepEqual(noelle.lines.map((line) => line.agentId), ['affiliate:ai-agent-cloud:blog:a8', 'affiliate:ai-tools:blog', 'affiliate:ai-tools:blog:rentracks']);
  assert.deepEqual(list.excluded, { eveLines: 0 });
});
