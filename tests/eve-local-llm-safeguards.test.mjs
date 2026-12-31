// 無検閲のモデルの守りを固定する（W-eve-local-llm-5 の a〜e。R-eve-local-llm-06）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CREWS, crewEngine, readCrew } from '../lib/eve-crew.ts';
import { chooseOperationModel, EVE_OPERATIONS } from '../lib/eve-operation-model.ts';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { orderEveBuildCandidates } from '../lib/eve-build-model-select.ts';
import { eveCloudBuildModels, eveCloudModels, eveDeviceBuildModels, eveManualModel, isEveCloudBuildModel, readEveDeviceBuild } from '../lib/eve-personal-build.ts';
import { isNoahPersonalModel } from '../lib/noah-cloud-contract.ts';
import { handGate } from '../lib/noah-hand-gate.ts';
import { NOAH_MODELS, NOAH_UNFILTERED_CONSENT, isNoahUnfilteredModelName } from '../lib/noah-model-catalog.mjs';
import { localModel } from '../scripts/noah-isolated-runtime.mjs';
import { preparedHuihui } from '../scripts/noah-model-manager.mjs';
import { selectEngine } from '../scripts/eve-language-local.mjs';
import { crewChat, engineMatches, seatEngine } from '../scripts/eve-crew.mjs';
import { designTeam } from '../scripts/eve-team-design.mjs';
import { draft, eveAdapters, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const unfiltered = NOAH_MODELS.find(m => m.unfiltered);
const alias = 'noah-test/huihui:1';
const rows = NOAH_MODELS.map(m => ({ name:m.id, digest:m.digest, size:m.bytes }));
const ready = { name:unfiltered.id, digest:unfiltered.digest, size:unfiltered.bytes, consent:NOAH_UNFILTERED_CONSENT, alias };
const consented = [...rows.filter(m => m.name !== unfiltered.id), ready];
const live = { installed:consented, maxModelBytes:4e9, codex:true, claude:true };
const list = async () => live;
const options = { list, shelf:async () => null };
const clean = names => names.every(name => !isNoahUnfilteredModelName(name));
const plan = { name:'例', input:'文', summary:'整理', outcome:'箇条書き', acceptance:'短い', steps:[] };

void test('(a) 無検閲のモデルは、既定の候補の一覧に出ない', () => {
  assert.ok(isNoahUnfilteredModelName(unfiltered.id));
  assert.ok(clean(engineeringModels.map(m => m.id)));
  assert.ok(clean(eveCloudBuildModels) && clean(eveDeviceBuildModels(plan)));
  for (const workload of ['extract','classify','synthesize','plan'])
    assert.ok(clean(orderEveBuildCandidates({ workload, place:'device', candidates:NOAH_MODELS.map(m => ({ id:m.id, digest:m.digest })) })));
  // 同意済みで準備ができていても、本人が選ばない限り候補にならない。
  for (const operation of EVE_OPERATIONS) {
    assert.ok(clean(chooseOperationModel(operation, {}, live).candidates), operation);
    assert.ok(clean(chooseOperationModel(operation, { claude:true, codex:true }, live).candidates), operation);
    const named = chooseOperationModel(operation, { huihui:true }, live).candidates;
    assert.equal(clean(named), operation !== 'creative', operation);
  }
});

void test('(b) 注意への同意が無いと、準備の確かめも、選ぶ事も、動かす事もできない', async t => {
  const root = mkdtempSync(join(tmpdir(), 'eve-consent-'));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  const dir = join(root, 'work/runtime-state/noah-models');
  mkdirSync(dir, { recursive:true });
  for (const consent of [undefined, '', 'noah-unfiltered-consent/0', true]) {
    writeFileSync(join(dir, 'state.json'), JSON.stringify({ schema:1, models:{ [unfiltered.id]:{
      alias, state:'ready', digest:unfiltered.digest, consent } } }), { mode:0o600 });
    assert.equal(await preparedHuihui(root, [{ name:alias, digest:unfiltered.digest, size:unfiltered.bytes }]), null);
    const without = { ...live, installed:[...rows.filter(m => m.name !== unfiltered.id), { ...ready, consent }] };
    assert.ok(clean(chooseOperationModel('creative', { huihui:true }, without).candidates));
    await assert.rejects(seatEngine(readCrew('huihui'), 'design', { ...options, list:async () => without }), /同意/u);
  }
  await assert.rejects(seatEngine(readCrew('huihui'), 'design', { ...options, list:async () => ({ ...live, installed:rows }) }), /同意/);
  let calls = 0;
  await assert.rejects(localModel({ messages:[{ role:'user', content:'x' }] }, new AbortController().signal, async () => { calls++; }, unfiltered.id), /同意/);
  assert.equal(calls, 0);
});

void test('(c) 役割表の自動の選択は、無検閲のモデルを選ばない', async () => {
  assert.ok(Object.values(CREWS.qwen).every(seat => seat === 'qwen'));
  const crew = readCrew('qwen');
  for (const work of Object.keys(crew.seats)) {
    const engine = await seatEngine(crew, work, options);
    assert.ok(clean([engine.model]) && engine.provider === 'local', work);
    assert.equal(engineMatches(crew, work, { ...engine, provider:'huihui', model:'huihui', digest:unfiltered.digest }), false);
    assert.equal(engineMatches(crew, work, { ...engine, model:'huihui', digest:unfiltered.digest }), false);
  }
  assert.ok(clean([(await selectEngine('plan', 'auto', options)).model]));
  // 端末にそれしか無い時も、代わりに選ばずに止まる。
  const only = { ...options, list:async () => ({ ...live, installed:[ready] }) };
  await assert.rejects(seatEngine(crew, 'write', only), /モデルがありません/);
  // codex の続きを受け持つ物にもならない。
  assert.equal((await seatEngine(readCrew('qwen+code=codex'), 'code', only)).fallback, null);
  // 名前は読めるが、実行には本人の許可と版の一致が必要。
  for (const name of ['any-uncensored:7b', 'x-abliterated:4b'])
    assert.deepEqual(crewEngine('ollama/' + name), { provider:'local', model:name, external:false });
});

async function runCrew(answer) {
  const directory = join(mkdtempSync(join(tmpdir(), 'eve-huihui-')), 'job');
  try {
    const crew = readCrew('huihui+write=huihui');
    const source = await designTeam('短い紹介文を書く。', undefined, { ...options, crew, chat:engine => async () => {
      assert.equal(engine.provider, 'huihui');
      return { agents:[{ role:'文章', goal:'紹介文を返す', needs:'request', expect:'依頼に合う', keyword:'抹茶', quote:false, work:'write' }] };
    } });
    await draft(directory, { source, crew }, options);
    assert.match(readGoalCycle(directory).plan.tasks[0].scope, /端末内の文章作成。.*外部操作なし。/);
    await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
    const urls = [];
    const transport = async (url, init) => {
      urls.push(url);
      assert.equal(JSON.parse(init.body).model, alias);
      return new Response(JSON.stringify({ model:alias, message:{ content:answer }, done:true, done_reason:'stop' }));
    };
    await runGoalCycle({ directory, ...eveAdapters(directory, { chat:(engine, opts) => crewChat(engine, { ...opts, list, transport }) }) });
    return { result:status(directory), urls };
  } finally { rmSync(join(directory, '..'), { recursive:true, force:true }); }
}

void test('(d) 無検閲のモデルの成果も、同じ検収と「手」の門を通る', async () => {
  // 検収: 条件に合わない文は通らない。合っても、本人の確認待ちで止まる。
  const bad = (await runCrew('お茶の紹介。')).result;
  assert.notEqual(bad.phase, 'awaiting_owner_acceptance');
  assert.equal(bad.output, undefined);
  assert.equal((await runCrew('抹茶の紹介。')).result.phase, 'awaiting_owner_acceptance');
  // 手の門: 作ったモデルの名前は、判定を変えない。委任も決まりも無ければ、外へ出ない。
  const now = Date.now();
  const input = { now, open:true, bound:true, ownerId:'o', hand:'earn.proposal.send', destination:'coconala',
    args:{ destination:'coconala', text:'短い', offer:'x', priceYen:1, dueOn:'2027-01-01' },
    target:{ destination:'coconala', targetKey:'1' }, level:'none', known:true, design:{ hands:['earn.proposal.send'], digest:'d' },
    mandate:null, brakes:[], previous:null, today:'2026-12-25', counts:{ sendsToday:0, signupsThisMonth:0, runsThisRun:0 } };
  const plain = handGate(input);
  assert.equal(plain.decision, 'skip');
  assert.equal(plain.reason, 'no_mandate');
  for (const model of [unfiltered.id, 'qwen3:4b', 'codex'])
    assert.deepEqual(handGate({ ...input, model, engine:{ model } }), plain);
});

void test('(e) 無検閲のモデルはクラウドで動かず、呼ぶ先は本人の端末だけ', async () => {
  assert.ok(clean(eveCloudModels));
  for (const id of [unfiltered.id, unfiltered.createdFrom.id, eveManualModel, alias]) {
    assert.equal(isEveCloudBuildModel(id), false);
    assert.equal(isNoahPersonalModel(id), false);
  }
  assert.deepEqual(orderEveBuildCandidates({ workload:'plan', place:'cloud', candidates:[unfiltered.id] }), []);
  assert.throws(() => orderEveBuildCandidates({ workload:'plan', place:'cloud', candidates:[unfiltered.id], preferredModel:unfiltered.id }));
  assert.equal(crewEngine('huihui').external, false);
  const built = { source:'device', model:eveManualModel, digest:unfiltered.digest, instructions:'手順' };
  assert.equal(readEveDeviceBuild(built), null);
  assert.equal(readEveDeviceBuild({ ...built, source:'cloud' }, eveManualModel), null);
  const { urls } = await runCrew('抹茶の紹介。');
  assert.deepEqual(urls, ['http://127.0.0.1:11434/api/chat']);
  // クラウドの実行器は、名前を指定されても、呼ぶ前に断る。
  const { eveChat } = await import('../services/noah-cloud-agents/eve-chat.mjs');
  let runs = 0;
  const env = { NOAH_CLOUD_MODE:'free', AI:{ run:async () => { runs++; } },
    BUDGET:{ getByName:() => ({ fetch:async () => new Response(null, { status:204 }) }) } };
  const base = { owner:'a'.repeat(64), id:crypto.randomUUID() };
  const cloudPlan = { ...plan, steps:[{ role:'整理', output:'一覧' }] };
  for (const body of [
    { ...base, action:'chat', messages:[{ role:'user', content:'相談' }], candidates:[], model:unfiltered.id },
    { ...base, action:'eve-build', plan:cloudPlan, buildModel:unfiltered.id },
  ]) assert.equal((await eveChat(body, env, { waitUntil() {} })).status, 400);
  assert.equal(runs, 0);
});
