import assert from 'node:assert/strict';
import test from 'node:test';
import { eveRevenueWork } from '../lib/eve-fund-revenue.ts';
import {
  EVE_USAGE_SCALE,
  EVE_USAGE_UNITS,
  eveAgentUsage,
  eveEmptyAgentUsage,
  eveSumUnits,
  eveUsageRecords,
  eveWorkUsage,
  eveYenPerScale,
} from '../lib/eve-agent-usage.ts';

// 指示書 160 の 4.13 の模擬の記録（利用量と、計算量あたりの稼ぎ）。金額と数はすべて作り話で、実際の入金ではない。外へは通信しない。
const DAY = 86_400_000;
const at = (iso) => Date.parse(iso);
const hex = (seed) => seed.repeat(64).slice(0, 64);
const AGENT = 'affiliate:ai-tools:blog';
const TARGET = { familyKey: 'project-' + 'c'.repeat(64), endpoint: 'https://agent.example/mcp', tool: 'run' };
let counter = 0;
const receipt = (stage, amountYen, observedAt) => {
  const ref = String(++counter).padStart(4, '0');
  return {
    stage, source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen,
    reference: hex(ref.replace(/[^a-f0-9]/g, 'a') + 'f'), evidenceSha256: hex(ref.replace(/[^a-f0-9]/g, 'b') + 'e'), observedAt,
  };
};
const revenue = (receipts, { agentId = AGENT, version = 1, issuer = 'signed-provider', target = null } = {}) => ({
  schema: 'noah-work-revenue/1', combinationId: agentId, version, author: { kind: 'person', id: 'author-x' }, authorRelation: 'self',
  ...(issuer ? { issuer } : {}), ...(target ? { target } : {}), receipts,
});
const stamp = (createdAt) => ({ createdAt: new Date(createdAt).toISOString(), updatedAt: new Date(createdAt).toISOString() });

/** 収益の記録だけの仕事（noah-revenue-operation。計算の記録は無い）。 */
function operation({ owner = 'owner-a', createdAt, receipts = [], ...rest }) {
  return { owner, job: { id: crypto.randomUUID(), title: '収益記録', templateId: 'noah-revenue-operation', revision: 1, status: 'review', steps: [], events: [],
    plan: { schemaVersion: 1, objective: '収益記録', approvalGates: [] }, ...stamp(createdAt), noahRevenue: revenue(receipts, rest) } };
}

/** 提供元の道具を呼んだ仕事（noah-agent-remote）。送った証明つきで終わった物は、照合できる。 */
function remote({ owner = 'owner-a', createdAt, receipts = [], state = 'returned', toolCalls = 1, provider = false, cloud = null, dispatch = true, ...rest }) {
  const run = {
    connectionId: 'connection-1', familyKey: TARGET.familyKey, digest: hex('d'), mode: 'form', prompt: 'run {}', inputSha256: hex('e'), toolsSha256: hex('f'),
    host: 'agent.example', tool: TARGET.tool, toolSha256: hex('a'), state, used: toolCalls ? [TARGET.tool] : [],
    modelCalls: 0, toolCalls, inputTokens: 0, outputTokens: 0, chargeMinor: 0, verification: 'relay_observed_unverified',
    ...(dispatch ? { revenueDispatchSha256: hex('9') } : {}),
    ...(provider ? { provider: { protocol: 'mcp', projectId: TARGET.familyKey, repository: 'owner/agent', origin: TARGET.endpoint, prefix: '', api: TARGET.tool,
      data: [], phase: 'done', leaseUntil: 0, nextPollAt: 0, deadline: 0 } } : {}),
    ...(cloud ? { cloud } : {}),
  };
  return { owner, job: { id: crypto.randomUUID(), title: 'Agent: run', templateId: 'noah-agent-remote', revision: 2, status: 'review', events: [],
    steps: [{ id: 'agent-result', title: 'Agentの結果を本人が確認', tool: 'noah-agent-remote', runner: 'noah-relay', passed: false }],
    plan: { schemaVersion: 1, objective: 'run {}', approvalGates: [] }, ...stamp(createdAt), noahRemote: run, noahRevenue: revenue(receipts, { ...rest, target: TARGET }) } };
}
const unit = (agent, name) => agent.units.find((row) => row.unit === name);

void test('the usage record is read from the same Work row: case, Agent and version, and only the counts the owner receipt already trusts', () => {
  const t = at('2026-11-20T03:00:00Z');
  const form = remote({ createdAt: t });
  const provider = remote({ createdAt: t, provider: true });
  const ledger = operation({ createdAt: t });
  const cloud = remote({ createdAt: t, dispatch: false, cloud: { projectId: 'project', profile: 'memory', version: '1', freeTier: true, reportedModelCalls: 2,
    usage: { inputTokens: 1_200, outputTokens: 300, neurons: 50 } } });
  const running = remote({ createdAt: t, state: 'running', toolCalls: 0 });
  const failedProvider = remote({ createdAt: t, provider: true, state: 'failed', toolCalls: 0 });
  const usage = (row) => eveWorkUsage(row);
  assert.deepEqual(usage(form), { workId: form.job.id, agentId: AGENT, version: 1, createdAt: t, source: 'form', finished: true,
    amounts: { works: 1, toolCalls: 1, modelCalls: null, inputTokens: null, outputTokens: null, neurons: null } });
  assert.deepEqual([usage(provider).source, usage(provider).amounts.toolCalls, usage(provider).amounts.modelCalls], ['provider', 1, null],
    'the provider model is not observed by Noah, so its model calls and tokens stay unmeasured (not zero)');
  assert.deepEqual([usage(ledger).source, usage(ledger).amounts], ['operation', { works: 1, toolCalls: null, modelCalls: null, inputTokens: null, outputTokens: null, neurons: null }]);
  assert.deepEqual([usage(cloud).source, usage(cloud).amounts], ['managed-cloud', { works: 1, toolCalls: null, modelCalls: 2, inputTokens: 1_200, outputTokens: 300, neurons: 50 }]);
  assert.deepEqual([usage(running).finished, usage(running).amounts.toolCalls], [false, null], 'an unfinished Work has no settled count yet');
  assert.equal(usage(failedProvider).amounts.toolCalls, null, 'a provider call that may never have reached the tool is not counted as zero or one');
  // 収益の記録（Agent の印）が無い仕事は、どの Agent の利用か分からないので数えない。
  assert.equal(eveWorkUsage({ owner: 'x', job: { ...form.job, noahRevenue: undefined } }), null);
  assert.deepEqual(eveUsageRecords([form, { owner: 'x', job: { ...ledger.job, noahRevenue: undefined } }]).map((r) => r.usage.workId), [form.job.id]);
});

void test('earnings per unit of compute: reconciled net income ÷ compute, paired Work by Work; zero Works, pending and unverified Works never divide', () => {
  const t = at('2026-11-20T03:00:00Z');
  // 0 件: 仕事が無ければ、Agent の行も無い。仕事の無い版は全部 0 で、計算量あたりの稼ぎは算定不能（0 円ではない）。
  assert.deepEqual(eveAgentUsage([], { from: 0, to: t }), []);
  const empty = eveEmptyAgentUsage(AGENT, 1);
  assert.deepEqual([empty.works, empty.units.length, empty.units.every((row) => row.yenPerScale === null && row.state === 'unobserved')], [0, EVE_USAGE_UNITS.length, true]);

  const rows = [
    // 照合済み: 入金 10,000 − 費用 2,000 = 8,000 円（作者が本人なので作者の分なし）。道具の呼び出し 1 回。
    remote({ owner: 'owner-a', createdAt: t, receipts: [receipt('paid', 10_000, t + 1), receipt('cost', 2_000, t + 2)] }),
    // 照合済み: 3,000 − 1,000 = 2,000 円。提供元で 1 回。
    remote({ owner: 'owner-b', createdAt: t + DAY, provider: true, receipts: [receipt('paid', 3_000, t + DAY + 1), receipt('cost', 1_000, t + DAY + 2)] }),
    // 照合済み: 収益の記録だけの仕事（計算の記録は無い）。1,500 − 500 = 1,000 円。
    operation({ owner: 'owner-c', createdAt: t + 2 * DAY, receipts: [receipt('paid', 1_500, t + 2 * DAY + 1), receipt('cost', 500, t + 2 * DAY + 2)] }),
    // 照合待ち: 入金だけ（最終の費用がまだ）。呼び出しはあるが、割り算に入れない。
    remote({ owner: 'owner-d', createdAt: t + 3 * DAY, receipts: [receipt('paid', 99_000, t + 3 * DAY + 1)] }),
    // 確かめられない: 送った証明が無い仕事に、署名の無い大きな入金。0 円にもせず、割り算にも入れない。
    remote({ owner: 'owner-e', createdAt: t + 3 * DAY, dispatch: false, receipts: [receipt('paid', 500_000, t + 3 * DAY + 1), receipt('cost', 0, t + 3 * DAY + 2)] }),
    // 版の違う同じ Agent は、別に数える。
    remote({ owner: 'owner-a', createdAt: t, version: 2, receipts: [receipt('paid', 4_000, t + 1), receipt('cost', 0, t + 2)] }),
  ];
  const records = eveUsageRecords(rows);
  const [v1, v2] = eveAgentUsage(records, { from: 0, to: t + 10 * DAY });
  assert.deepEqual([v1.agentId, v1.version, v1.works, v1.countedWorks, v1.pendingWorks, v1.unverifiedWorks, v1.runningWorks, v1.firstAt, v1.lastAt],
    [AGENT, 1, 5, 3, 2, 1, 0, t, t + 3 * DAY]);
  // 仕事 1 件（検収の単位）: 照合済み 3 件、(8,000 + 2,000 + 1,000) ÷ 3 = 3,666.66… → 3,666.7 円。照合待ちの 2 件は外した暫定。
  assert.deepEqual(unit(v1, 'works'), { unit: 'works', scale: 1, measuredWorks: 5, total: 5, pairedWorks: 3, pairedNetYen: 11_000, pairedUnits: 3,
    yenPerScale: 3_666.7, state: 'provisional', pendingWorks: 2, unmeasuredWorks: 0 });
  // 道具の呼び出し: 計算の記録がある照合済みは 2 件（8,000 + 2,000）÷ 2 回 = 5,000 円。収益の記録だけの仕事は「記録なし」として外す。
  assert.deepEqual(unit(v1, 'toolCalls'), { unit: 'toolCalls', scale: 1, measuredWorks: 4, total: 4, pairedWorks: 2, pairedNetYen: 10_000, pairedUnits: 2,
    yenPerScale: 5_000, state: 'provisional', pendingWorks: 2, unmeasuredWorks: 1 });
  // 提供元のモデル・トークン・neuron は Noah が見ていないので、記録の無い単位は算定不能（0 で割らない・0 円にしない）。
  for (const name of ['modelCalls', 'inputTokens', 'outputTokens', 'neurons']) {
    assert.deepEqual([unit(v1, name).measuredWorks, unit(v1, name).yenPerScale, unit(v1, name).state, unit(v1, name).unmeasuredWorks], [0, null, 'unobserved', 3], name);
  }
  assert.deepEqual([v2.version, unit(v2, 'works').yenPerScale, unit(v2, 'toolCalls').yenPerScale, unit(v2, 'works').state], [2, 4_000, 4_000, 'confirmed']);
  // 持ち主と仕事の ID は、Agent ごとの値に入れない。
  const text = JSON.stringify([v1, v2]);
  for (const secret of ['owner-a', 'owner-e', rows[0].job.id, 'signed-provider']) assert.ok(!text.includes(secret), secret);
  assert.ok(!/NaN|Infinity/.test(text), 'no division ever produces NaN or Infinity');
});

void test('different units are never added together, and a paired Work with zero compute is not divided by zero', () => {
  const t = at('2026-10-01T00:00:00Z');
  const counted = (net) => remote({ createdAt: t, receipts: [receipt('paid', net, t + 1), receipt('cost', 0, t + 2)] });
  // 同じ式（eveAgentUsage）に、単位の違う量を持つ記録を渡す。Noah のクラウドの量は、今は収益と照合できないので、ここでは式だけを確かめる。
  const [a, b, c] = eveUsageRecords([counted(6_000), counted(3_000), counted(900)]);
  a.usage.amounts = { works: 1, toolCalls: 2, modelCalls: null, inputTokens: 30_000, outputTokens: null, neurons: null };
  b.usage.amounts = { works: 1, toolCalls: null, modelCalls: 3, inputTokens: 10_000, outputTokens: 2_000, neurons: 40 };
  c.usage.amounts = { works: 1, toolCalls: 0, modelCalls: null, inputTokens: null, outputTokens: null, neurons: null };
  const [agent] = eveAgentUsage([a, b, c], { from: 0, to: t + DAY });
  const line = (name) => [unit(agent, name).total, unit(agent, name).pairedUnits, unit(agent, name).pairedNetYen, unit(agent, name).yenPerScale, unit(agent, name).state];
  assert.deepEqual(line('works'), [3, 3, 9_900, 3_300, 'confirmed']);
  assert.deepEqual(line('toolCalls'), [2, 2, 6_900, 3_450, 'confirmed'], 'the Work with 0 calls adds its income, the 30,000 tokens are not calls');
  assert.deepEqual(line('modelCalls'), [3, 3, 3_000, 1_000, 'confirmed']);
  assert.deepEqual(line('inputTokens'), [40_000, 40_000, 9_000, 225, 'confirmed'], '9,000 円 ÷ 40,000 トークン × 1,000');
  assert.deepEqual(line('outputTokens'), [2_000, 2_000, 3_000, 1_500, 'confirmed']);
  assert.deepEqual(line('neurons'), [40, 40, 3_000, 75_000, 'confirmed']);
  assert.deepEqual(EVE_USAGE_SCALE, { works: 1, toolCalls: 1, modelCalls: 1, inputTokens: 1_000, outputTokens: 1_000, neurons: 1_000 });
  // 計算量が 0 の組だけなら、割らずに null（状態 zero-units）。
  const [zero] = eveAgentUsage([c], { from: 0, to: t + DAY });
  assert.deepEqual([unit(zero, 'toolCalls').pairedWorks, unit(zero, 'toolCalls').pairedUnits, unit(zero, 'toolCalls').yenPerScale, unit(zero, 'toolCalls').state], [1, 0, null, 'zero-units']);
  assert.equal(eveYenPerScale(5_000, 0, 1), null);
  assert.equal(eveYenPerScale(-500, 3, 1), -166.7, 'a loss stays a loss per unit');
  assert.equal(eveYenPerScale(-1, 1_000_000, 1), 0, 'no negative zero');
  // 作者ごとに足す時も、同じ単位どうしだけ。
  const [other] = eveAgentUsage(eveUsageRecords([remote({ createdAt: t, version: 3, receipts: [receipt('paid', 1_000, t + 1), receipt('cost', 0, t + 2)] })]), { from: 0, to: t + DAY });
  const sum = eveSumUnits([agent.units, other.units]);
  assert.deepEqual([unit({ units: sum }, 'works').pairedUnits, unit({ units: sum }, 'works').pairedNetYen, unit({ units: sum }, 'works').yenPerScale], [4, 10_900, 2_725]);
  assert.deepEqual([unit({ units: sum }, 'toolCalls').pairedUnits, unit({ units: sum }, 'toolCalls').pairedNetYen, unit({ units: sum }, 'inputTokens').pairedUnits], [3, 7_900, 40_000]);
});

void test('the window picks Works by when they were accepted, and counts only income reconciled by the end of the window', () => {
  const t = at('2026-11-01T00:00:00Z');
  const early = remote({ owner: 'owner-a', createdAt: t, receipts: [receipt('paid', 5_000, t + 1), receipt('cost', 1_000, t + 40 * DAY)] });
  const late = remote({ owner: 'owner-b', createdAt: t + 20 * DAY, receipts: [receipt('paid', 2_000, t + 20 * DAY + 1), receipt('cost', 0, t + 20 * DAY + 2)] });
  const records = eveUsageRecords([early, late]);
  // 30 日の窓の終わりには、early の最終の費用がまだ届いていない（照合待ち）。
  const [first] = eveAgentUsage(records, { from: t, to: t + 30 * DAY });
  assert.deepEqual([first.works, first.countedWorks, first.pendingWorks, unit(first, 'toolCalls').yenPerScale, unit(first, 'toolCalls').state], [2, 1, 1, 2_000, 'provisional']);
  // 費用が届いた後の窓では、early も組になる。窓の外に受け付けた仕事は入らない。
  const [later] = eveAgentUsage(records, { from: t, to: t + 50 * DAY });
  assert.deepEqual([later.countedWorks, unit(later, 'toolCalls').pairedNetYen, unit(later, 'toolCalls').yenPerScale, unit(later, 'toolCalls').state], [2, 6_000, 3_000, 'confirmed']);
  assert.deepEqual(eveAgentUsage(records, { from: t + 21 * DAY, to: t + 50 * DAY }), []);
  // 受け付けた時刻が読めない仕事は、どの窓にも入れない。
  const broken = remote({ createdAt: t });
  broken.job.createdAt = 'not-a-date';
  assert.deepEqual(eveAgentUsage(eveUsageRecords([broken]), { from: 0, to: Number.MAX_SAFE_INTEGER }), []);
  // 4.11 と同じ 1 件の読み方: 仕事の記録の形は eveRevenueWork と同じ物を使う。
  assert.equal(eveRevenueWork(early).workId, records[0].usage.workId);
});
