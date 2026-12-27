// 偽の EveLlm と純粋な SNS 部品だけ。投稿・予約・外部通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { eveAdvanceRun, eveNewRun } from '../lib/eve-combination-run.ts';
import { createEveEarnEngine, eveEarnCombination, eveEarnMaterial } from '../lib/eve-earn-engine.ts';
import { createEveEarnParts } from '../lib/eve-earn-parts.ts';
import { EVE_DEMAND_FILE, EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';

const NOW = Date.parse('2026-12-27T03:00:00Z');
const SNS_REF = 'eve-part:sns-package';
const SNS_VERSION = 'a'.repeat(64);
const SNS_INPUT = {
  account: 'instagram',
  公開用コンテンツ: 'PR｜広告を含みます。\n作業を始める前に道具の使い方を公式サイトで確かめてください。\n{{AFFILIATE_URL}}',
  '広告表示・表現の確認結果': { ok: true, problems: [] },
  提携承認または申請結果: { affiliateUrl: 'https://px.a8.net/svt/ejp?a8mat=SAMPLE' },
};

function runtime() {
  const scriptRef = EVE_VERIFIED['content.script']?.[0];
  const versions = new Map([[SNS_REF, SNS_VERSION], ...(scriptRef ? [[scriptRef, 'b'.repeat(64)]] : [])]);
  const modelCalls = [];
  const llm = async (request) => {
    modelCalls.push(request);
    return {
      text: '公式の使い方や条件を自分で確かめてから、比べる所を整理して自分に合うか考えて選んでください。',
      model: 'synthetic-eve-llm',
    };
  };
  const parts = createEveEarnParts({ llm, versionOf: async (ref) => versions.get(ref) ?? null });
  return { parts, modelCalls, scriptRef };
}

void test('415.4-1 SNS の部品を検証済み工程へ bind し、材料を本人の番まで届ける', async () => {
  const { evePrepareSnsPost } = await import('../lib/eve-part-sns.ts');
  assert.deepEqual(EVE_VERIFIED['publish.sns'], [SNS_REF]);
  const plan = noahPlanBlueprints(EVE_VERIFIED).find((candidate) => candidate.steps.some((step) =>
    step.kind === 'auto' && step.capability === 'publish.sns' && step.account === 'instagram'));
  assert.ok(plan, 'Instagram の publish.sns を含む設計図が必要');

  const { parts, modelCalls } = runtime();
  const combination = await eveEarnCombination(plan, parts);
  const sourceStep = combination.steps.find((step) => step.kind === 'auto' && step.capability === 'publish.sns' && step.account === 'instagram');
  assert.ok(sourceStep);
  assert.equal(sourceStep.agent?.ref, SNS_REF);
  assert.equal(sourceStep.agent?.tool, 'run');
  assert.equal(sourceStep.agent?.args?.account, 'instagram');

  // 前段の本文生成が未到着でも、SNS の部品契約そのものを実部品で検査できるよう、
  // 合成回では指定済みの広告本文・点検結果・提携結果を一行の入力にする。
  const snsStep = { ...sourceStep, id: 'publish:sns', after: [], flow: {
    inputs: Object.keys(SNS_INPUT),
    outputs: ['Instagram紹介投稿', '紹介投稿'],
  } };
  const one = { ...combination, id: 'test:earn:sns', steps: [snsStep], keepForSelf: [],
    exit: { ...combination.exit, step: snsStep.id, material: 'Instagram紹介投稿' } };
  const run = eveNewRun(one, 'sns-test-run', SNS_INPUT, NOW);
  const calls = [];
  const next = await eveAdvanceRun(one, run, {
    onlyStep: snsStep.id,
    now: () => NOW,
    versionOf: parts.versionOf,
    call: async (agent, input) => {
      calls.push({ agent, input });
      return { output: await evePrepareSnsPost(input), costYen: 0 };
    },
  });
  const result = next.steps[snsStep.id];
  assert.equal(result.state, 'owner');
  assert.equal(result.prepared.status, 'prepared');
  assert.equal(result.prepared.ownerRequired, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.account, 'instagram');
  assert.deepEqual(calls[0].input['広告表示・表現の確認結果'], SNS_INPUT['広告表示・表現の確認結果']);
  assert.deepEqual(calls[0].input['提携承認または申請結果'], SNS_INPUT['提携承認または申請結果']);
  assert.equal(modelCalls.length, 0, 'SNS 準備はモデル・投稿・予約を呼ばない');

  const visible = eveEarnMaterial(result.prepared);
  assert.ok(visible, '本人向けの本文を空にしない');
  assert.match(visible, /PR/u);
  assert.match(visible, /(?:公開前にリンク|AFFILIATE_URL|リンクを入れて)/u);
  assert.doesNotMatch(visible, /px\.a8\.net|SAMPLE/u);
  assert.doesNotMatch(JSON.stringify(result.prepared), /(?:postId|scheduledAt|予約済み|投稿済み)/u);
});

void test('415.4-1 生成部品の brief を偽の EveLlm に渡す', async () => {
  const { parts, modelCalls, scriptRef } = runtime();
  if (!scriptRef) throw new Error('content.script の検証済み ref がありません。');
  const version = 'b'.repeat(64);
  const result = await parts.call({ ref: scriptRef, version, tool: 'run' }, { brief: '合成試験の短い案内' });
  assert.equal(typeof result.output, 'string');
  assert.match(result.output, /^PR\n/u);
  assert.equal(modelCalls.length, 4);
  assert.ok(modelCalls.every(({ messages }) => messages.some((message) => message.content.includes('合成試験の短い案内'))));
});

void test('金融25件は開始禁止を保ち、SNSへ金融表現の承認を渡さない', async () => {
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) =>
    !p.gaps.length && p.model === 'affiliate' && p.finance && p.steps.some((s) => s.capability === 'publish.sns'));
  assert.equal(plans.length, 25);
  for (const p of plans) {
    const c = await eveEarnCombination(p, { versionOf: async () => SNS_VERSION });
    const publish = c.steps.find((s) => s.capability === 'publish.sns');
    assert.ok(publish, p.id);
    assert.ok(publish.after.includes('finance-review'), p.id + ' の金融表現の承認を待つ');
    assert.ok(publish.flow.inputs.includes('広告表示・表現の確認結果'));
    assert.ok(!publish.flow.inputs.includes('金融表現の承認'));
    assert.deepEqual(publish.flow.dataFrom.map(({ from }) => from),
      ['disclose', 'apply', 'copy', ...(p.steps.some((s) => s.id === 'image') ? ['image'] : [])], p.id);
    assert.ok(publish.flow.dataFrom.every(({ from }) => from !== 'finance-review'), p.id);
  }
});

void test('非A8の15件は台帳入力を保持し、案件が無い間は印も部品呼び出しも行わず準備中で待つ', async () => {
  const plan = noahPlanBlueprints(EVE_VERIFIED).find((p) => p.id === 'affiliate:books:instagram');
  assert.ok(plan && !plan.accounts.includes('asp-a8'));
  const calls = [], marks = [], saves = [];
  const parts = { versionOf: async () => SNS_VERSION, call: async () => { calls.push(true); return { output: {} }; } };
  const c = await eveEarnCombination(plan, parts);
  const offers = c.steps.find((s) => s.id === 'offers');
  assert.ok(offers.flow.inputs.includes('需要の台帳'));
  assert.equal(offers.agent.args.asp, 'Amazonアソシエイト');
  const run = eveNewRun(c, 'non-a8-offers', { テーマ: plan.label, 需要の台帳: EVE_DEMAND_FILE }, NOW);
  const at = new Date(NOW).toISOString();
  for (const step of c.steps) if (step.id !== 'offers') run.steps[step.id] = { id: step.id, state: 'done', reason: 'fixture', at, costYen: 0, ms: 0 };
  const row = { id: run.runId, ownerId: 'owner', agentId: 'agent', blueprintId: c.blueprint, combinationVersion: c.version,
    state: 'running', nextAt: NOW, leaseUntil: null, revision: 1, payloadCipher: JSON.stringify({ combination: c, run }),
    createdAt: NOW, updatedAt: NOW, inFlight: null };
  const cipher = { seal: async (_owner, _aad, value) => JSON.stringify(value), open: async (_owner, _aad, value) => JSON.parse(value) };
  const store = {
    pendingNotice: async () => null,
    noticed: async () => {},
    list: async () => [row],
    claim: async (current, _at, leaseUntil) => ({ ...current, leaseUntil }),
    mark: async (_current, stepId) => { marks.push(stepId); return true; },
    save: async (_current, change) => { saves.push(change); return true; },
  };
  const engine = createEveEarnEngine({ store, cipher, parts, now: () => NOW, open: async () => true, live: async () => true });
  assert.equal(await engine.advance({ ownerId: row.ownerId, agentId: row.agentId }, NOW + 60_000, async () => {}), true);
  assert.deepEqual(calls, []);
  assert.deepEqual(marks, []);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].state, 'preparing');
  assert.equal(saves[0].event, 'preparing');
  assert.equal(saves[0].stepId, 'offers');
  assert.equal(saves[0].reason, 'offer-ledger-unavailable');
});

void test('紹介の SNS 125 件で、元の申込・審査・広告の門を残し、掲載先と ASP を取り違えない', async () => {
  const { eveCombinationProblems, defineCombination } = await import('../lib/eve-combination.ts');
  const { EVE_DEMAND_LEDGER } = await import('../lib/eve-combination-catalog.ts');
  const { NOAH_ACCOUNTS } = await import('../lib/noah-business.ts');
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) =>
    !p.gaps.length && p.model === 'affiliate' && p.steps.some((s) => s.capability === 'publish.sns'));
  assert.equal(plans.length, 125);
  const channels = new Set();
  for (const p of plans) {
    const c = await eveEarnCombination(p, { versionOf: async () => SNS_VERSION });
    defineCombination(c);
    const problems = eveCombinationProblems(c, { verified: EVE_VERIFIED, demand: EVE_DEMAND_LEDGER });
    assert.deepEqual(problems.filter((q) => q.level === 'block'), [], p.id);
    const publish = c.steps.find((s) => s.capability === 'publish.sns');
    channels.add(publish.account);
    assert.equal(publish.agent.args.account, publish.account);
    assert.equal(c.steps.find((s) => s.id === 'offers').agent.args.asp,
      NOAH_ACCOUNTS.find((a) => a.kind === 'asp' && p.accounts.includes(a.id)).label);
    for (const step of p.steps.filter((s) => s.kind !== 'auto')) {
      assert.equal(c.steps.find((s) => s.id === step.id).kind, step.kind);
    }
    for (const id of ['apply', 'disclose', 'copy', 'lp-host', 'signup:' + publish.account]) {
      assert.ok(publish.after.includes(id), p.id + ' ' + id);
    }
    assert.ok(c.steps.find((s) => s.id === 'lp-host').after.includes('disclose'));
    assert.ok(c.steps.every((s) => !s.costYen));
  }
  assert.deepEqual(channels, new Set(['instagram', 'x', 'threads', 'pinterest', 'line-official']));
});

void test('画像媒体だけが SNS の公開工程へ画像素材を渡し、文字媒体には渡さない', async () => {
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) =>
    !p.gaps.length && p.model === 'affiliate' && p.steps.some((s) => s.capability === 'publish.sns'));
  for (const p of plans) {
    const c = await eveEarnCombination(p, { versionOf: async () => SNS_VERSION });
    const publish = c.steps.find((s) => s.capability === 'publish.sns');
    const image = p.steps.some((s) => s.id === 'image');
    assert.equal(publish.after.includes('image'), image, p.id);
    assert.equal(publish.flow.inputs.includes('図・画像素材'), image, p.id);
    assert.equal(publish.flow.dataFrom.some(({ from, material }) => from === 'image' && material === '図・画像素材'), image, p.id);
    assert.equal(publish.flow.dataFrom.some(({ from }) => from === 'finance-review'), false, p.id);
  }
});
