import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileTeam, unmet } from '../lib/eve-team.ts';
import { readCrew } from '../lib/eve-crew.ts';
import { crewChat, engineMatches, seatEngine } from '../scripts/eve-crew.mjs';
import { designTeam } from '../scripts/eve-team-design.mjs';
import { pinTeam, teamContract } from '../scripts/eve-team-amc.mjs';
import { draft, eveAdapters, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const signedIn = async () => ({ installed:[], maxModelBytes:0, codex:true, claude:true });
const options = { list:signedIn };
const goal = '最新のNode.jsの版を調べ、版を表示するコードを書く。';
const step = (role, work, needs) => ({ role, goal:role + 'の成果を返す', needs, expect:'依頼に合う', keyword:'', quote:false, work });
const plan = { agents:[step('調査','search','request'), step('実装','code','previous')] };

async function team(spec = 'claude') {
  const crew = readCrew(spec);
  const asked = [];
  const source = await designTeam(goal, undefined, { ...options, crew, chat:engine => async (messages, schema) => {
    asked.push({ engine, messages, schema });
    return plan;
  } });
  return { crew, source, asked };
}

void test('役割表は決まった役割とモデルだけを受け付け、検索は検索できるモデルに限る', () => {
  assert.deepEqual(readCrew('claude').seats, { design:'fable', code:'opus', write:'opus', search:'sonnet', chores:'sonnet' });
  assert.equal(readCrew('mix').seats.design, 'huihui');
  assert.equal(readCrew('claude+code=codex+chores=qwen').seats.code, 'codex');
  assert.equal(readCrew('local').seats.search, undefined);
  for (const bad of ['unknown','claude+code','claude+shell=opus','claude+code=http://x','claude+search=codex','local+search=qwen','constructor'])
    assert.throws(() => readCrew(bad));
});

void test('設計役が仕事の種類を決め、モデルは本人の役割表だけで決まる', async () => {
  const { crew, source, asked } = await team();
  assert.equal(asked[0].engine.model, 'claude-fable-5-2');
  assert.deepEqual(asked[0].schema.properties.agents.items.properties.work.enum, ['design','code','write','search','chores']);
  assert.ok(!/claude-|opus|sonnet/u.test(source));
  const request = await pinTeam({ source, crew }, options);
  assert.deepEqual(request.engines.map(e => e.model), ['claude-sonnet-5-6','claude-opus-5-6',null]);
  const { plan:saved } = teamContract(request);
  assert.match(saved.tasks[0].scope, /claude-sonnet-5-6 に送る/);
  // A changed engine or crew no longer matches the saved plan.
  for (const change of [
    r => { r.engines[1].model = 'claude-sonnet-5-6'; },
    r => { r.engines[1].seat = 'huihui'; },
    r => { r.crew.seats.code = 'codex'; },
    r => { r.model = 'auto'; },
  ]) {
    const copy = structuredClone(request);
    change(copy);
    assert.throws(() => teamContract(copy));
  }
  const offline = readCrew('local');
  await assert.rejects(designTeam(goal, undefined, { ...options, crew:offline, chat:() => async () => plan,
    list:async () => ({ installed:[], maxModelBytes:0 }), shelf:async () => null }));
});

void test('仕事の種類は決まった語だけ。検索の成果は出どころのURLが要る', async () => {
  const { source } = await team();
  assert.equal(compileTeam(source).children[0].work, 'search');
  assert.throws(() => compileTeam(source.replace('work search','work opus')), SyntaxError);
  assert.throws(() => compileTeam(source.replace('work search','work search quote 依頼')), SyntaxError);
  const child = compileTeam(source).children[0];
  assert.match(unmet(child, { 依頼:goal }, '最新は30です。')[0], /URL/);
  assert.deepEqual(unmet(child, { 依頼:goal }, '最新は30です。 https://nodejs.org/en'), []);
});

void test('同意のない無検閲モデルとログインしていない接続先は、計画の前に止まる', async () => {
  await assert.rejects(seatEngine(readCrew('mix'), 'design', options), /同意/);
  await assert.rejects(seatEngine(readCrew('claude'), 'code', { list:async () => ({ installed:[], claude:false }) }), /ログイン/);
});

void test('Claudeは指定した版で呼び、検索の担当だけに検索を渡す。違うモデルの返答は使わない', async () => {
  const calls = [];
  const invoke = result => async (provider, args, cwd, signal, input) => {
    calls.push({ provider, args, input });
    return JSON.stringify({ subtype:'success', stop_reason:'end_turn', modelUsage:{ 'claude-opus-5-6':{} }, ...result });
  };
  const engine = await seatEngine(readCrew('claude'), 'code', options);
  assert.ok(engineMatches(readCrew('claude'), 'code', engine));
  const messages = [{ role:'user', content:'秘密の依頼' }];
  assert.equal(await crewChat(engine, { invoke:invoke({ result:'完成' }) })(messages), '完成');
  const { args, input } = calls[0];
  assert.equal(args[args.indexOf('--model')+1], 'claude-opus-5-6');
  assert.equal(args[args.indexOf('--tools')+1], '');
  assert.ok(!args.join(' ').includes('秘密') && input.includes('秘密'));
  await crewChat({ ...engine, work:'search' }, { invoke:invoke({ result:'https://a.example' }) })(messages);
  assert.equal(calls[1].args[calls[1].args.indexOf('--tools')+1], 'WebSearch');
  await assert.rejects(crewChat(engine, { invoke:invoke({ result:'x', modelUsage:{ other:{} } }) })(messages), /違うモデル/);
  await assert.rejects(crewChat(engine, { invoke:invoke({ result:'', stop_reason:'refusal' }) })(messages), e => e.refused === true);
});

for (const [name, fail, reason] of [
  ['断られた工程', () => { throw Object.assign(Error('x'), { refused:true }); }, /断りました。別のモデルには回さず/],
  ['応答のない工程', () => { throw Error('private'); }, /応答を確認できません。別のモデルには回しません/],
]) void test(name + 'は1回で止め、別のモデルへ回さず後続も動かさない', async () => {
  const directory = join(mkdtempSync(join(tmpdir(),'eve-crew-test-')),'job');
  try {
    const { crew, source } = await team();
    const used = [];
    await draft(directory, { source, crew }, options);
    await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
    const chat = engine => async () => { used.push(engine.model); return fail(); };
    await runGoalCycle({ directory, ...eveAdapters(directory, { chat }) });
    const result = status(directory);
    assert.deepEqual(used, ['claude-sonnet-5-6']);
    assert.equal(result.phase, 'handoff');
    assert.match(JSON.parse(readFileSync(join(directory,'child1.json'),'utf8')).issue, reason);
    assert.ok(!JSON.stringify(result).includes('private'));
    assert.equal(result.output, undefined);
    writeFileSync(join(directory,'agent.eve'), source.replace('work code','work chores'));
    assert.throws(() => status(directory), /変更/);
  } finally { rmSync(join(directory,'..'), { recursive:true, force:true }); }
});
