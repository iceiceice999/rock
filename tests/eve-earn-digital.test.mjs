import test from 'node:test';
import { createHash } from 'node:crypto';
import { eveStableJson } from '../lib/eve-glue.ts';
import { eveNodeRasterizer } from '../lib/eve-part-image-node.ts';
import { eveMakeEyecatch } from '../lib/eve-part-image.ts';
import assert from 'node:assert/strict';
import { EVE_VERIFIED, EVE_DEMAND_LEDGER } from '../lib/eve-combination-catalog.ts';
import { defineCombination, eveCombinationProblems } from '../lib/eve-combination.ts';
import { eveAdvanceRun, eveNewRun, eveSubmitOwner } from '../lib/eve-combination-run.ts';
import { createEveEarnEngine, eveEarnCombination, eveEarnMaterial, eveEarnAnswer } from '../lib/eve-earn-engine.ts';
import { eveDigitalFiles } from '../lib/eve-earn-digital.ts';
import { createEveEarnParts, EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { eveEarnFiles } from '../lib/eve-earn-files.ts';
import { EVE_VERIFY_TASKS, eveVerifyCapability } from '../lib/eve-verify.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { evePrepareSnsPost } from '../lib/eve-part-sns.ts';

const sample = EVE_VERIFY_TASKS.find((s) => s.capability === 'product.digital').input;
const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === ref)?.version ?? '';
const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) => p.model === 'digital');

void test('9 売り場と10題材の全てで、本文と表紙を用意してから商品を作る。登録・出品は本人', async () => {
  assert.equal(plans.length, 90);
  for (const p of plans) {
    assert.deepEqual(p.gaps, []);
    const c = await eveEarnCombination(p, { versionOf });
    defineCombination(c);
    const problems = eveCombinationProblems(c, { verified: EVE_VERIFIED, demand: EVE_DEMAND_LEDGER });
    assert.deepEqual(problems.filter((q) => q.level === 'block'), [], p.id);
    const step = (id) => c.steps.find((s) => s.id === id);
    assert.equal(step('make').agent.ref, 'eve-part:digital-product');
    assert.deepEqual(step('make').after, ['research', 'write', 'cover']);
    assert.equal(step('publish').kind, 'tap');
    for (const id of ['disclose', 'make', 'listing', 'cover', 'signup:' + step('publish').account]) {
      assert.ok(step('publish').after.includes(id), id);
    }
    for (const id of ['publish', 'signup:x', 'disclose', 'listing']) assert.ok(step('promote').after.includes(id), id);
    assert.equal(step('promote').agent.args.account, 'x');
    assert.ok(c.steps.every((s) => !s.costYen));
  }
});

void test('商品ファイルは本人の出品待ちだけ。版違い・書き換え・入力欄の添付は渡さない', async () => {
  const now = () => Date.parse('2026-12-28T03:00:00Z');
  const calls = [];
  const live = createEveEarnParts({ versionOf, llm: async () => ({
    text: '使う前に必要なものをそろえてください。ひとつずつ試して、次に確かめたいことを記録します。', model: 'fake',
  }) });
  const deps = { now, versionOf, call: async (ref, input) => {
    calls.push(ref.ref);
    if (ref.ref === 'eve-part:terms-reader') return { output: { requirements: [{}, {}, {}] } };
    if (ref.ref === 'eve-part:keyword-research') return { output: { topic: input.topic, keywords: ['比較', '手順', '準備', '操作', '記録'] } };
    if (ref.ref === 'eve-part:eyecatch-image') {
      assert.equal(input.title, sample.テーマ);
      return { output: sample['表紙・見本画像'] };
    }
    return live.call(ref, input);
  } };
  const plan = plans.find((p) => p.id === 'digital:ai-howto:note');
  const c = await eveEarnCombination(plan, deps);
  const row = { blueprintId: plan.id, id: 'product-run', combinationVersion: c.version, state: 'owner', ownerId: 'synthetic', agentId: 'engine' };
  let run = eveNewRun(c, row.id, { テーマ: sample.テーマ, files: [{ path: 'unsafe' }] }, now());
  const history = () => ({ run, row, combination: c });
  for (let i = 0; i < 10; i++) {
    run = await eveAdvanceRun(c, run, deps);
    if (run.steps.publish?.state === 'owner') break;
    assert.deepEqual(await eveDigitalFiles(history()), []);
    const pending = Object.values(run.steps).find((step) => step.state === 'owner');
    assert.ok(pending, JSON.stringify(Object.values(run.steps).filter((s) => ['failed', 'refused'].includes(s.state))));
    assert.match(pending.id, /^signup:/u);
    run = await eveSubmitOwner(c, run, pending.id, { note: '済んだ' }, now());
  }
  assert.equal(run.steps.publish.state, 'owner');
  assert.equal(run.steps.disclose.state, 'done');
  const files = await eveDigitalFiles(history());
  assert.deepEqual(files.map((f) => f.path), ['product.pdf', 'product.csv', 'product.md', 'cover.png']);
  assert.ok(files.every((f) => Object.keys(f).length === 3));
  const alternate = await eveMakeEyecatch({ title: '別の作業用シート' }, eveNodeRasterizer());
  const otherCover = (h) => {
    h.run.steps.cover.output = alternate;
    h.run.steps.cover.outputSha256 = createHash('sha256').update(eveStableJson(alternate)).digest('hex');
  };
  assert.notEqual(alternate.sha256, sample['表紙・見本画像'].sha256);
  const [verification] = await eveVerifyCapability({ ...EVE_VERIFY_TASKS.find((s) => s.capability === 'product.digital'),
    input: { ...sample, '表紙・見本画像': alternate } }, [run.steps.make.part], async () => ({ output: run.steps.make.output }));
  assert.equal(verification.ok, false);
  for (const alter of [
    otherCover,
    (h) => { h.run.steps.make.part.version = '0'.repeat(64); },
    (h) => { h.run.steps.cover.part.version = '0'.repeat(64); },
    (h) => { h.run.steps.cover.output.sha256 = '0'.repeat(64); },
    (h) => { h.run.steps.cover.state = 'waiting'; },
    (h) => { h.run.steps.make.output.files[1].base64 = btoa('injected'); },
    (h) => { h.run.steps.make.output.files[1].path = 'malicious.html'; },
    (h) => { h.run.steps.disclose.state = 'waiting'; },
    (h) => { h.row.blueprintId = 'digital:other'; },
  ]) {
    const changed = structuredClone(history());
    alter(changed);
    assert.deepEqual(await eveDigitalFiles(changed), []);
    if (changed.row.blueprintId === row.blueprintId) {
      const engine = createEveEarnEngine({ now, open: () => true, live: () => true,
        store: { list: async () => [row], claim: () => assert.fail('出品完了の保存不可') },
        cipher: { open: async () => changed, seal: () => assert.fail('出品の返事は保存しない') } });
      assert.equal(await engine.submit(row, row.id, 'publish', { url: 'https://store.example/item' }), false);
    }
  }
  assert.equal(calls.filter((r) => r === 'eve-part:digital-product').length, 1);
  const published = { url: 'https://store.example/item-demo' };
  const tap = c.steps.find((s) => s.id === 'publish');
  assert.throws(() => eveEarnAnswer(tap, { note: '済んだ' }));
  assert.throws(() => eveEarnAnswer(tap, { url: published.url + '?token=fake' }));
  await assert.rejects(() => eveSubmitOwner(c, run, 'publish', { note: '済んだ' }, now()));
  run = await eveSubmitOwner(c, run, 'publish', eveEarnAnswer(tap, published), now());
  assert.deepEqual(await eveDigitalFiles(history()), []);
  for (let i = 0; i < 3; i++) {
    run = await eveAdvanceRun(c, run, deps);
    if (run.steps.promote.state === 'owner') break;
    assert.equal(run.steps['signup:x'].state, 'owner');
    run = await eveSubmitOwner(c, run, 'signup:x', { note: '済んだ' }, now());
  }
  assert.equal(run.steps.promote.state, 'owner');
  assert.equal(run.steps.publish.output.url, published.url);
  assert.equal(run.steps.promote.prepared.image.sha256, sample['表紙・見本画像'].sha256);
  assert.equal((await eveEarnFiles(history(), 'promote'))[0].base64, files[3].base64);
  const changed = structuredClone(history());
  otherCover(changed);
  assert.deepEqual(await eveEarnFiles(changed, 'promote'), []);
  assert.doesNotMatch(JSON.stringify(run.steps.promote.prepared), /store\.example|item-demo/u);
  assert.match(eveEarnMaterial(run.steps.promote.prepared), /販売ページのリンク/u);
  assert.equal(run.costYen, 0);
  assert.equal(calls.filter((r) => r === 'eve-part:digital-product').length, 1);
  const input = { account: 'x', 販売ページ文: run.steps.listing.output, '広告表示・表現の確認結果': run.steps.disclose.output };
  await assert.rejects(() => evePrepareSnsPost(input));
  const promote = { ...input, 公開中の販売商品: run.steps.publish.output, '表紙・見本画像': sample['表紙・見本画像'] };
  await evePrepareSnsPost(promote);
  await assert.rejects(() => evePrepareSnsPost({ ...promote, 公開中の販売商品: { note: '済んだ' } }));
  for (const url of ['http://store.example/', 'https://x:y@store.example/', 'https://store.example/?token=fake']) {
    await assert.rejects(() => evePrepareSnsPost({ ...promote, 公開中の販売商品: { ...run.steps.publish.output, url } }));
  }
  await assert.rejects(() => evePrepareSnsPost({ ...input, 公開中の販売商品: { note: '済んだ' }, '広告表示・表現の確認結果': {ok: false} }));
});

void test('ファイルの数だけ合った偽物は見本の合格にも出品にも使えない', async () => {
  const task = EVE_VERIFY_TASKS.find((s) => s.capability === 'product.digital');
  const part = EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === 'eve-part:digital-product');
  const call = async () => ({ output: { status: 'prepared', title: '例', text: '準備', files: [{}, {}, {}, {}], instructions: [], ownerRequired: true } });
  const [result] = await eveVerifyCapability(task, [part], call);
  assert.equal(result.ok, false);
  const c = await eveEarnCombination(plans[0], { versionOf });
  const run = eveNewRun(c, 'missing', { テーマ: sample.テーマ }, 0);
  for (const [id, output] of [['research', sample.調査結果], ['cover', sample['表紙・見本画像']], ['write', sample.本文]]) {
    run.steps[id] = { id, state: 'done', output };
  }
  const next = await eveAdvanceRun(c, run, { onlyStep: 'make', call, versionOf, now: () => 1 });
  assert.equal(next.steps.make.state, 'failed');
  assert.match(next.steps.make.reason, /ファイル/u);
  assert.notEqual(next.steps.publish?.state, 'owner');
});
