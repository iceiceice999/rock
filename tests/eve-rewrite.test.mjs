import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCrew } from '../lib/eve-crew.ts';
import { compileTeam } from '../lib/eve-team.ts';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { crewChat } from '../scripts/eve-crew.mjs';
import { pinTeam, rewriteParts, teamContract } from '../scripts/eve-team-amc.mjs';
import { draft, eveAdapters, rewrite, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const installed = NOAH_MODELS.filter(m => m.id.startsWith('qwen')).map(m => ({ name:m.id, digest:m.digest, size:m.bytes }));
const options = { list:async () => ({ installed, maxModelBytes:4e9, codex:true }), shelf:async () => null };
const crew = readCrew('qwen+code=codex');
const URL_LINE = 'https://ja.wikipedia.org/wiki/抹茶';
const child = (name, inputs, role, work) => `  spawn ${name} = think(${inputs}) {
    role "${role}" for "${role}の成果を返す" expect "依頼に合う" work ${work} contains "${role}" tries 2
  }
`;
const source = `eve 2
agent {
  goal "抹茶を調べ、表示するコードと説明を書く。"
  budget 12
${child('調べ', '依頼', '調査', 'search')}${child('実装', '調べ', '開発', 'code')}${child('説明', '実装', '解説', 'write')}${child('挨拶', '依頼', '案内', 'write')}  spawn 全体 = bundle(説明, 挨拶) {
    role "まとめ" for "まとめる" expect "全部ある" tries 1
  }
  return 全体
}
`;

// 担当ごとの答えを返す偽のモデル。だれが、どのモデルを呼んだかを残す。
function fakes(label, codex) {
  const calls = [], roleOf = text => /あなたは(.+?)。/u.exec(text)[1];
  const chat = (engine, given) => crewChat(engine, { ...given, list:options.list,
    transport:async (_url, init) => {
      const { model, messages } = JSON.parse(init.body), role = roleOf(messages[1].content);
      calls.push(role + ':' + model);
      // 前の担当の成果を写し、入力が変わった事を後ろの成果から見えるようにする。
      const seen = /外の案\d+/u.exec(messages[1].content)?.[0] ?? '';
      return new Response(JSON.stringify({ model, message:{ content:role + 'の' + label + seen }, done:true, done_reason:'stop' }));
    },
    // Codex の CLI は、答えを -o のファイルに書く。
    invoke:async (_provider, args) => { calls.push('codex'); writeFileSync(args[args.indexOf('-o') + 1], codex()); } });
  const look = async () => [{ title:'抹茶', url:URL_LINE, text:'抹茶の説明。' }];
  return { calls, chat, look };
}
const silent = () => { throw new DOMException('late', 'TimeoutError'); };
const answers = n => () => JSON.stringify({ 回答:'開発の外の案' + n });
async function run(directory, fake) {
  await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
  await runGoalCycle({ directory, ...eveAdapters(directory, fake) });
  return status(directory);
}
async function folder(work) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-rewrite-'));
  try { return await work(dir); } finally { rmSync(dir, { recursive:true, force:true }); }
}
async function finished(dir, codex = silent, extra = {}) {
  const directory = join(dir, 'before');
  await draft(directory, { source, crew, ...extra }, options);
  const fake = fakes('一回目', codex);
  return { directory, fake, result:await run(directory, fake) };
}
const files = directory => readdirSync(directory, { recursive:true, withFileTypes:true }).filter(entry => entry.isFile())
  .map(entry => relative(directory, join(entry.parentPath, entry.name))).sort((a, b) => a.localeCompare(b))
  .map(name => [name, createHash('sha256').update(readFileSync(join(directory, name))).digest('hex')]);
const record = (directory, n) => JSON.parse(readFileSync(join(directory, 'child' + n + '.json'), 'utf8'));
const absent = path => assert.throws(() => closeSync(openSync(path, 'r')), { code:'ENOENT' });
const ready = async () => null;

void test('Codexが戻ったら、続けた担当とその後ろだけを新しい計画で書き直す', () => folder(async dir => {
  const { directory, fake, result } = await finished(dir, silent, { company:'架空の会社', designer:{ model:'qwen3:4b' } });
  assert.equal(result.phase, 'awaiting_owner_acceptance');
  assert.ok(fake.calls.includes('codex') && fake.calls.includes('開発:qwen3:4b'));
  assert.deepEqual(result.agents.map(row => 'switched' in row), [false, true, false, false, false]);
  assert.equal(result.agents[1].switched, 'Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。');
  assert.ok(!JSON.stringify(teamContract(JSON.parse(readFileSync(join(directory, 'request.json'), 'utf8'))).plan).includes('前の計画'));

  const old = readGoalCycle(directory);
  const carry = { 調べ:record(directory, 1).answer, 挨拶:record(directory, 4).answer };
  assert.deepEqual(rewriteParts(old, compileTeam(source)), { redo:['実装','説明'], carry });

  const before = files(directory), next = join(dir, 'after');
  let asked = 0;
  assert.deepEqual(await rewrite(directory, next, { ...options, ready:async (provider, signal) => {
    assert.equal(provider, 'codex');
    assert.ok(signal instanceof AbortSignal);
    asked++;
    return null;
  } }), { created:true, redo:['実装','説明'], carried:['調べ','挨拶'] });
  assert.equal(asked, 1);
  assert.deepEqual(files(directory), before);
  const made = readGoalCycle(next), request = JSON.parse(readFileSync(join(next, 'request.json'), 'utf8'));
  assert.equal(made.phase, 'draft');
  assert.notEqual(made.plan.id, old.plan.id);
  assert.deepEqual([request.rewriteOf, request.company, request.designer], [old.plan.id, '架空の会社', { model:'qwen3:4b' }]);
  assert.equal(made.plan.tasks[0].scope, '前の計画の成果を引き継ぐ。調べ は最大2回。外部操作なし。');
  for (const i of [1, 2, 4]) assert.equal(made.plan.tasks[i].scope, old.plan.tasks[i].scope);

  const again = fakes('二回目', answers(7));
  const done = await run(next, again);
  assert.equal(done.phase, 'awaiting_owner_acceptance');
  assert.deepEqual(again.calls, ['codex','解説:qwen3:4b']);
  assert.deepEqual([record(next, 1).answer, record(next, 4).answer], [carry.調べ, carry.挨拶]);
  assert.equal(record(next, 2).answer, '開発の外の案7');
  assert.equal(record(next, 3).answer, '解説の二回目外の案7');
  assert.match(done.output, /外の案7/u);
  assert.ok(done.output.includes(carry.挨拶));
  assert.ok(done.agents.every(row => !('switched' in row)));
  assert.deepEqual(files(directory), before);
  // もう続けた担当がいないので、次の書き直しは無い。
  assert.equal((await rewrite(next, join(dir, 'third'), { ...options, ready })).created, false);
}));

void test('まだCodexを使えない時は、理由を言って何も作らず、確かめの失敗では止めない', () => folder(async dir => {
  const { directory } = await finished(dir), next = join(dir, 'after');
  for (const [cause, reason] of [['offline', 'この端末がネットにつながっていないので、まだ書き直せません。'],
    ['signed-out', 'Codex のログインを確かめられないので、まだ書き直せません。']]) {
    const result = await rewrite(directory, next, { ...options, ready:async () => cause });
    assert.equal(result.created, false);
    assert.equal(result.reason, reason);
    absent(next);
  }
  assert.equal((await rewrite(directory, next, { ...options, ready:() => { throw Error('x'); } })).created, true);
}));

void test('続けた担当がいない計画、終わっていない計画、役割表の無い計画は書き直さない', () => folder(async dir => {
  const never = () => { throw Error('確かめない'); };
  const { directory, result } = await finished(dir, answers(1));
  assert.equal(result.phase, 'awaiting_owner_acceptance');
  const next = join(dir, 'after');
  assert.deepEqual(await rewrite(directory, next, { ...options, ready:never }),
    { created:false, reason:'端末のモデルで続けた担当はありません。', redo:[], carried:[] });
  // 命令でも、作らなかった理由だけを出す。通信はしない。
  const command = (...args) => spawnSync(process.execPath, ['--experimental-strip-types',
    fileURLToPath(new URL('../scripts/eve-amc.mjs', import.meta.url)), 'rewrite', ...args], { encoding:'utf8' });
  const told = command(directory, next);
  assert.equal(told.status, 3);
  assert.deepEqual(JSON.parse(told.stdout), { created:false, reason:'端末のモデルで続けた担当はありません。' });
  for (const args of [[directory], [directory, next, 'x']]) {
    const wrong = command(...args);
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /eve-amc\.mjs rewrite DIR NEW_DIR/u);
  }
  const waiting = join(dir, 'waiting');
  await draft(waiting, { source, crew }, options);
  await assert.rejects(rewrite(waiting, next, { ...options, ready }), { message:'前の計画が終わってから実行してください。' });
  const plain = join(dir, 'plain');
  await draft(plain, { source, replay:{} }, options);
  await assert.rejects(rewrite(plain, next, { ...options, ready }), { message:'書き直しは、役割表で作った Eve 2 の計画でだけ使えます。' });
  absent(next);
}));

void test('引き継ぐ成果は、書き直す担当より前の、文章を作る担当の分だけを受ける', async () => {
  const good = { 調べ:'調査 ' + URL_LINE, 挨拶:'案内' };
  const check = async (request, message) => assert.throws(() => teamContract(request), { message });
  const pinned = await pinTeam({ source, crew, carry:good, rewriteOf:'eve-' + 'a'.repeat(32) }, options);
  assert.deepEqual(pinned.engines[0], { operation:pinned.engines[0].operation, model:null, reason:'前の計画の成果を引き継ぐ' });
  assert.equal(pinned.engines[1].provider, 'codex');
  teamContract(pinned);
  teamContract({ ...pinned, carry:{ ...good, 調べ:'x'.repeat(32000) } });
  for (const carry of [{ 全体:'x' }, { 無い:'x' }, { 調べ:'' }, { 調べ:'x'.repeat(32001) }, { 調べ:3 }, ['x'], [], null, 'x'])
    await check({ ...pinned, carry }, '引き継ぐ成果の形を確認してください。');
  for (const carry of [{ 説明:'x' }, { 実装:'x' }, { 調べ:'x', 説明:'x' }])
    await check({ ...pinned, carry }, '引き継ぐ成果は、書き直す担当より後ろに置けません。');
  // まとめなど、計算する担当を間にはさんでも、後ろは引き継げない。
  const through = source.replace('  return 全体', child('最後', '全体', '校閲', 'write') + '  return 最後');
  await check({ ...pinned, source:through, carry:{ ...good, 最後:'校閲' } }, '引き継ぐ成果は、書き直す担当より後ろに置けません。');
  for (const other of [{ model:'auto' }, { replay:{} }]) {
    await check({ source, carry:good, engines:pinned.engines, ...other }, '引き継ぐ成果は、役割表の計画でだけ使えます。');
    await check({ ...pinned, ...other }, 'Eve 2 は --model、--crew、--replay のどれか一つを指定してください。');
  }
  for (const rewriteOf of ['eve-1', 'eve-' + 'A'.repeat(32), 'x' + pinned.rewriteOf, 3, null])
    await check({ ...pinned, rewriteOf }, '前の計画の番号を確認してください。');
  // 引き継ぐ担当の席に、モデルを書き足せない。
  const engines = structuredClone(pinned.engines);
  engines[0].model = 'qwen3:4b';
  await check({ ...pinned, engines }, '計画の工程とモデルの版が一致しません。');
});

void test('引き継いだ成果が検査に通らない時は、モデルを呼ばずに止まる', () => folder(async dir => {
  const directory = join(dir, 'job');
  await draft(directory, { source, crew, carry:{ 調べ:'出どころの無い文', 挨拶:'案内' } }, options);
  const fake = fakes('一回目', answers(1));
  const result = await run(directory, fake);
  assert.equal(result.phase, 'handoff');
  assert.deepEqual(fake.calls, []);
  assert.equal(record(directory, 1).issue, '引き継いだ成果が検査に通りません。');
  assert.notEqual(result.agents[0].status, 'done');
  assert.equal(result.output, undefined);
}));

void test('書き直しの読む場所は、前の計画ではなく、その時の決まりの場所になる', () => folder(async dir => {
  // 調べ物の担当を Codex にして、書き直す側に入れる。
  const searching = readCrew('qwen+search=codex'), directory = join(dir, 'before');
  await draft(directory, { source, crew:searching }, { ...options, places:['ja.wikipedia.org','en.wikipedia.org'] });
  assert.match(readGoalCycle(directory).plan.tasks[0].scope, /検索の言葉を ja\.wikipedia\.org・en\.wikipedia\.org に送る。/u);
  assert.equal((await run(directory, fakes('一回目', silent))).phase, 'awaiting_owner_acceptance');
  for (const [name, places, hosts] of [['usual', undefined, 'ja.wikipedia.org'],
    ['books', ['ja.wikipedia.org','ja.wikibooks.org'], 'ja.wikipedia.org・ja.wikibooks.org']]) {
    const next = join(dir, name);
    assert.equal((await rewrite(directory, next, { ...options, ready, ...(places ? { places } : {}) })).created, true);
    assert.ok(readGoalCycle(next).plan.tasks[0].scope.includes('検索の言葉を ' + hosts + ' に送る。'));
    assert.deepEqual(JSON.parse(readFileSync(join(next, 'request.json'), 'utf8')).engines[0].places, places);
  }
}));
