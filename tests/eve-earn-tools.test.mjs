import test from 'node:test';
import assert from 'node:assert/strict';
import { eveSpecifyTool, eveAssembleTool, eveTestTool, eveToolReady } from '../lib/eve-part-tools.ts';
import { EVE_VERIFY_TASKS } from '../lib/eve-verify.ts';
import { EVE_EARN_VERIFIED_PARTS, createEveEarnParts } from '../lib/eve-earn-parts.ts';
import { eveEarnCombination, withoutEstimates } from '../lib/eve-earn-engine.ts';
import { eveNewRun, eveAdvanceRun, eveSubmitOwner } from '../lib/eve-combination-run.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { NOAH_TOOL_STORES, noahSmallTools } from '../lib/noah-small-tools.ts';
import evidence from '../data/eve-verifications/415-browser-tools.json' with { type: 'json' };

const task = (capability) => EVE_VERIFY_TASKS.find((t) => t.capability === capability).input;
const small = task('tool.spec');
const tools = noahPlanBlueprints(EVE_VERIFIED).filter((p) => p.model === 'tool');
const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === ref)?.version ?? '';
const price = { note: '済んだ' };
const make = (spec) => eveAssembleTool({ 道具の仕様: spec, 値段と無料の回数: price });
const check = (build) => eveTestTool({ 道具の一式: build });

void test('一覧の仕事から選ぶ。本人の確認を飛ばした組立・任意コード・価格・配布先の差替えを拒否', async () => {
  const spec = eveSpecifyTool(small);
  assert.deepEqual(spec, task('tool.build').道具の仕様);
  assert.equal(spec.id, 'text-count');
  assert.equal(spec.ownerRequired, true);
  for (const extra of [{ blueprint: 'tool:text:firefox-amo' }, { blueprint: 'tool:ai:own-site' }, { price: 1 }, { source: 'outside' },
    { 調査結果: {} }, { 登録要件の確認結果: { account: 'stripe' } }]) assert.throws(() => eveSpecifyTool({ ...small, ...extra }));
  for (const value of [null, {}, { note: '未確認' }, { ...price, price: 1 }, { url: 'https://outside.invalid/' }]) {
    await assert.rejects(() => eveAssembleTool({ 道具の仕様: spec, 値段と無料の回数: value }));
  }
  for (const patch of [{ label: '別の用途' }, { id: 'missing' }, { hosted: {} }, { saleAllowed: true }, { engine: 'unknown' }]) {
    await assert.rejects(() => make({ ...spec, ...patch }));
  }
  const built = await make(spec);
  assert.deepEqual(built, task('tool.test').道具の一式);
  assert.equal((await check(built)).saleAllowed, false);
  for (const tamper of [
    (b) => { b.files['app/app.js'] += '\n'; },
    (b) => { b.files['../other'] = 'extra'; },
    (b) => { b.digest = '1'.repeat(64); },
    (b) => { b.submissionAllowed = true; },
    (b) => { b.saleAllowed = true; },
    (b) => { b.spec.id = 'dev-timestamp'; },
  ]) {
    const altered = structuredClone(built);
    tamper(altered);
    await assert.rejects(() => check(altered));
  }
});

void test('動作確認した版だけを通す。Web は同じサイトの設定だけ。拡張機能の権限を増やさない', async () => {
  const passed = evidence.checks.filter((p) => p.passed > 0 && !p.failed);
  assert.ok(passed.length > 0);
  for (const receipt of passed) {
    const t = noahSmallTools().find((item) => item.id === receipt.id);
    const store = receipt.target === 'web' ? 'own-site' : 'chrome-web-store';
    const account = NOAH_TOOL_STORES.find((s) => s.id === store).account;
    const spec = eveSpecifyTool({ ...small, blueprint: 'tool:' + t.family + ':' + store,
      調査結果: { keywords: [t.keyword, '例1', '例2', '例3', '例4'] }, 登録要件の確認結果: { ...small.登録要件の確認結果, account } });
    const build = await make(spec);
    assert.equal(spec.id, t.id);
    assert.equal(build.digest, receipt.digest);
    assert.deepEqual(withoutEstimates(build), build);
    const checked = await check(build);
    assert.equal(checked.ok, true);
    assert.equal(checked.submissionAllowed, false);
    if (receipt.target === 'web') {
      assert.match(build.files['app/build.js'], /\/api\/tools\/config/u);
      assert.doesNotMatch(build.files['app/build.js'], /https?:\/\//u);
    } else {
      const manifest = JSON.parse(build.files['manifest.json']);
      assert.equal(manifest.manifest_version, 3);
      assert.equal(manifest.host_permissions, undefined);
      assert.doesNotMatch(build.files['build.js'], /"devTab": true/u);
    }
  }
});

void test('道具96通りで、本人の価格・法定表示・決済・提出を残す。別の分類や未確認の配布先に転用しない', async () => {
  assert.equal(tools.length, 96);
  assert.equal(tools.filter((p) => p.hold).length, 26);
  for (const plan of tools) {
    const c = await eveEarnCombination(plan, { versionOf });
    const step = (id) => c.steps.find((s) => s.id === id);
    assert.equal(step('spec').agent.args.blueprint, plan.id);
    for (const id of ['price', 'legal-notice', 'pay-setup', 'submit']) assert.notEqual(step(id).kind, 'auto');
    for (const id of ['price', 'tool-test', 'legal-notice', 'policy']) assert.equal(step(id).flow.gate, true);
    if (plan.hold) assert.equal(eveToolReady(plan.id), false);
  }
  assert.equal(eveToolReady('tool:ai:own-site'), false);
});

void test('本人の価格判断で待ち、仕様・組立・検査は一度ずつ。支出、モデル、提出はゼロ', async () => {
  const c = await eveEarnCombination(tools.find((p) => p.id === small.blueprint), { versionOf });
  const live = createEveEarnParts({ versionOf, llm: () => assert.fail('モデル不要'), fetch: () => assert.fail('外部接続不可') });
  const now = () => 1;
  let run = eveNewRun(c, 'local', {}, 0);
  const calls = [];
  const tick = async (onlyStep) => {
    run = await eveAdvanceRun(c, run, { now, versionOf, onlyStep, call: async (agent, input) => {
      calls.push(agent.ref);
      return { output: withoutEstimates((await live.call(agent, input)).output) };
    } });
  };
  run.steps.research = { id: 'research', state: 'done', output: small.調査結果 };
  run.steps['rules:hosting'] = { id: 'rules:hosting', state: 'done', output: small.登録要件の確認結果 };
  await tick('spec');
  assert.equal(run.steps.spec.state, 'done');
  await tick('price');
  await tick('tool');
  assert.equal(run.steps.price.state, 'owner');
  assert.equal(calls.length, 1);
  run = await eveSubmitOwner(c, run, 'price', price, 2);
  for (const id of ['tool', 'tool-test', 'spec', 'tool', 'tool-test']) await tick(id);
  assert.equal(run.steps['tool-test'].state, 'done');
  assert.equal(run.steps['tool-test'].output.ok, true);
  assert.deepEqual(calls, ['eve-part:small-tool-spec', 'eve-part:small-tool-builder', 'eve-part:small-tool-test']);
  assert.equal(run.costYen, 0);
  assert.notEqual(run.steps.submit?.state, 'done');
});
