import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileTeam, unmet } from '../lib/eve-team.ts';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { readCrew } from '../lib/eve-crew.ts';
import { crewChat, engineMatches, lookUp, seatEngine } from '../scripts/eve-crew.mjs';
import { designTeam } from '../scripts/eve-team-design.mjs';
import { pinTeam, teamContract } from '../scripts/eve-team-amc.mjs';
import { draft, eveAdapters, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const small = NOAH_MODELS.find(m => m.id === 'qwen2.5:1.5b');
const large = NOAH_MODELS.find(m => m.id === 'qwen3:4b');
const other = { name:'gemma3:4b', digest:'a'.repeat(64), size:3e9 };
const installed = [small, large].map(m => ({ name:m.id, digest:m.digest, size:m.bytes })).concat(other);
const list = async () => ({ installed, maxModelBytes:4e9, codex:false });
const options = { list, shelf:async () => null };
const goal = '抹茶を調べ、産地を表示するコードを書く。';
const step = (role, work, needs) => ({ role, goal:role + 'の成果を返す', needs, expect:'依頼に合う', keyword:'', quote:false, work });
const plan = { agents:[step('調査','search','request'), step('実装','code','previous')] };

async function team(spec = 'qwen+search=qwen2.5:1.5b+code=ollama/gemma3:4b') {
  const crew = readCrew(spec);
  const asked = [];
  const source = await designTeam(goal, undefined, { ...options, crew, chat:engine => async (messages, schema) => {
    asked.push({ engine, messages, schema });
    return plan;
  } });
  return { crew, source, asked };
}

void test('役割表はQwenとほかの端末内モデルで組み、Claudeは入れない', () => {
  assert.deepEqual(readCrew('qwen').seats, { design:'qwen', code:'qwen', write:'qwen', search:'qwen', chores:'qwen' });
  assert.equal(readCrew('huihui').seats.design, 'huihui');
  assert.equal(readCrew('huihui').seats.code, 'qwen');
  assert.equal(readCrew('qwen+code=ollama/qwen2.5-coder:7b').seats.code, 'ollama/qwen2.5-coder:7b');
  // 無検閲のモデルも、本人が名前を書けば選べる（2026-12-29 本人の決め）。
  assert.equal(readCrew('qwen+design=ollama/some-abliterated:4b').seats.design, 'ollama/some-abliterated:4b');
  for (const bad of ['claude','qwen+code=opus','qwen+code=claude','qwen+code','qwen+shell=qwen','qwen+code=http://x','constructor',
    'qwen+code=ollama/gpt-oss:120b-cloud','qwen+code=ollama/no-tag'])
    assert.throws(() => readCrew(bad), bad);
});

void test('設計役が仕事の種類を決め、モデルは本人の役割表だけで決まる', async () => {
  const { crew, source, asked } = await team();
  assert.equal(asked[0].engine.model, 'qwen3:4b');
  assert.deepEqual(asked[0].schema.properties.agents.items.properties.work.enum, ['design','code','write','search','chores']);
  assert.ok(!/qwen|gemma/u.test(source));
  const request = await pinTeam({ source, crew }, options);
  assert.deepEqual(request.engines.map(e => e.model), ['qwen2.5:1.5b','gemma3:4b',null]);
  const { plan:saved } = teamContract(request);
  assert.match(saved.tasks[0].scope, /端末内.*検索の言葉を ja\.wikipedia\.org に送る/);
  assert.ok(!saved.tasks[1].scope.includes('送る'));
  // A changed engine or crew no longer matches the saved plan.
  for (const change of [
    r => { r.engines[1].model = 'qwen3:4b'; },
    r => { r.engines[0].digest = 'b'.repeat(64); },
    r => { r.engines[1].seat = 'huihui'; },
    r => { r.crew.seats.code = 'qwen'; },
    r => { r.model = 'auto'; },
  ]) {
    const copy = structuredClone(request);
    change(copy);
    assert.throws(() => teamContract(copy));
  }
});

void test('仕事の種類は決まった語だけ。検索の成果は出どころのURLが要る', async () => {
  const { source } = await team();
  assert.equal(compileTeam(source).children[0].work, 'search');
  assert.throws(() => compileTeam(source.replace('work search','work qwen')), SyntaxError);
  assert.throws(() => compileTeam(source.replace('work search','work search quote 依頼')), SyntaxError);
  const child = compileTeam(source).children[0];
  assert.match(unmet(child, { 依頼:goal }, '産地は西尾。')[0], /URL/);
  assert.deepEqual(unmet(child, { 依頼:goal }, '産地は西尾。 https://ja.wikipedia.org/wiki/a'), []);
});

void test('同意のない無検閲モデル、入っていないモデル、大きすぎるモデルは計画の前に止まる', async () => {
  await assert.rejects(seatEngine(readCrew('huihui'), 'design', options), /同意/);
  await assert.rejects(seatEngine(readCrew('qwen+code=ollama/none:1b'), 'code', options), /ありません/);
  await assert.rejects(seatEngine(readCrew('qwen+code=qwen3:4b'), 'code', { ...options, list:async () => ({ installed, maxModelBytes:1e9 }) }), /大きすぎ/);
  await assert.rejects(seatEngine(readCrew('qwen+code=codex'), 'code', options), /ログイン/);
});

void test('端末内のモデルは計画の版だけを呼び、途中で終わった返答と違う版を使わない', async () => {
  const engine = await seatEngine(readCrew('qwen+code=qwen2.5:1.5b'), 'code', options);
  assert.ok(engineMatches(readCrew('qwen+code=qwen2.5:1.5b'), 'code', engine));
  const calls = [];
  const transport = (...rows) => async (url, init) => {
    calls.push({ url, body:JSON.parse(init.body) });
    return new Response(rows.map(row => JSON.stringify({ model:'qwen2.5:1.5b', ...row })).join('\n'));
  };
  const chat = (...rows) => crewChat(engine, { list, transport:transport(...rows) })([{ role:'user', content:'依頼' }]);
  assert.equal(await chat({ message:{ content:'完' } }, { message:{ content:'成' } }, { done:true, done_reason:'stop' }), '完成');
  assert.equal(calls[0].url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(calls[0].body.model, 'qwen2.5:1.5b');
  await assert.rejects(chat({ message:{ content:'途中' } }, { done:true, done_reason:'length' }), e => e.cut === true);
  await assert.rejects(chat({ model:'other', message:{ content:'x' } }));
  await assert.rejects(chat({ message:{ content:'お手伝いできません。' } }, { done:true, done_reason:'stop' }), e => e.refused === true);
  await assert.rejects(crewChat({ ...engine, digest:'c'.repeat(64) }, { list, transport:transport() })([]), /違う版/);
});

void test('検索は同じ名前の記事を先に読み、題に言葉がないページを捨て、出どころを返す', async () => {
  const seen = [];
  const page = title => ({ title, extract:title + 'の説明。'.repeat(20), fullurl:'https://ja.wikipedia.org/wiki/' + title });
  const transport = async url => {
    seen.push([...url.searchParams].filter(([k]) => ['titles','gsrsearch'].includes(k)).flat().join('='));
    assert.equal(url.host, 'ja.wikipedia.org');
    const title = url.searchParams.get('titles');
    return Response.json({ query:{ pages:title === '抹茶' ? [page('抹茶')] : title ? [{ title, missing:true }]
      : [page('テレビ番組'), page('煎茶'), { ...page('煎茶2'), fullurl:'https://evil.example/' }] } });
  };
  const ask = queries => async () => ({ queries });
  const signal = AbortSignal.timeout(5000);
  const find = queries => lookUp(ask(queries), { goal:'調べる' }, { 依頼:goal }, signal, transport);
  assert.deepEqual((await find(['抹茶の産地'])).map(p => p.title), ['抹茶']);
  assert.deepEqual(seen, ['titles=抹茶の産地','titles=抹茶']);
  assert.deepEqual((await find(['煎茶'])).map(p => p.url), ['https://ja.wikipedia.org/wiki/煎茶']);
  await assert.rejects(find(['無関係']), e => e.nothingFound === true);
  await assert.rejects(find([3, '', 'x'.repeat(41)]), e => e.nothingFound === true);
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
    assert.deepEqual(used, ['qwen2.5:1.5b']);
    assert.equal(result.phase, 'handoff');
    assert.match(JSON.parse(readFileSync(join(directory,'child1.json'),'utf8')).issue, reason);
    assert.ok(!JSON.stringify(result).includes('private'));
    assert.equal(result.output, undefined);
    writeFileSync(join(directory,'agent.eve'), source.replace('work code','work chores'));
    assert.throws(() => status(directory), /変更/);
  } finally { rmSync(join(directory,'..'), { recursive:true, force:true }); }
});
