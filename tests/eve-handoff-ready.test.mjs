import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCrew } from '../lib/eve-crew.ts';
import { HANDOFF_CAUSES, handoffChars, handoffHeldMessage, handoffMessage, handoffStep, unsentCause, UNSENT_CAUSES } from '../lib/eve-handoff.ts';
import { EVE_RULES_DEFAULT, readEveRules } from '../lib/eve-rules.ts';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { operationRunner, OUTSIDE_HOSTS, outsideReady, reachable, signInState } from '../scripts/eve-operation.mjs';
import { crewChat, liveCrewChat, OUTSIDE_REST_MS, outsideRest, seatEngine } from '../scripts/eve-crew.mjs';
import { designTeam } from '../scripts/eve-team-design.mjs';
import { draft, eveAdapters, standingCrew, standingRules, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { allowCodex, eveMacServer, liveSend, sendDesign } from '../scripts/eve-mac.mjs';

const installed = NOAH_MODELS.filter(m => m.id.startsWith('qwen')).map(m => ({ name:m.id, digest:m.digest, size:m.bytes }));
const live = { codex:true, claude:true, installed, maxModelBytes:4e9 };
const list = async () => live;
const options = { list, shelf:async () => null };
const never = () => new Promise(() => {});
const signal = new AbortController().signal;
const coded = code => Object.assign(Error('private'), { code });
const late = () => { throw new DOMException('late', 'TimeoutError'); };
const LOCAL = 'Qwen（qwen3:4b）で続けました。';
const HELD = '止めました（決まりのファイルのとおり）。';
const WHY = {
  timeout:'Codex から返事が無かったので、', empty:'Codex から返事が無かったので、', unreachable:'Codex から返事が無かったので、',
  offline:'この端末がネットにつながっていないので、Codex へは送らず、',
  'signed-out':'Codex のログインを確かめられないので、送らず、',
  unanswered:'本人の確認が無かったので、Codex へは送らず、',
  'over-budget':'今日 Codex へ送る上限に届いたので、送らず、',
  resting:'さきほど Codex から返事が無かったので、今は送らず、',
};

// ---- 送る前の確かめ
void test('ログインの確かめは、動いて失敗した時だけ「入っていない」と言う', async () => {
  const seen = [];
  const run = (provider, args) => { seen.push([provider, ...args]); return ''; };
  assert.equal(await signInState('codex', signal, run), 'in');
  assert.equal(await signInState('claude', signal, async (...args) => { run(...args); return '{"loggedIn":true}'; }), 'in');
  assert.deepEqual(seen, [['codex','login','status'], ['claude','auth','status','--json']]);
  for (const provider of ['codex','claude']) {
    const state = error => signInState(provider, signal, async () => { throw error; });
    assert.equal(await state(Error('x')), 'out');
    assert.equal(await state(coded('ENOENT')), 'missing');
    assert.equal(await state(Object.assign(Error('x'), { name:'TimeoutError' })), 'unknown');
  }
  assert.equal(await signInState('claude', signal, async () => '{"loggedIn":false}'), 'out');
  assert.equal(await signInState('claude', signal, async () => 'not json'), 'unknown');
});

void test('行き先へつながるかは、全部が網の誤りの時だけ「つながっていない」と言う', async () => {
  const dial = answers => async host => { if (answers[host]) throw answers[host]; };
  const check = answers => reachable(['a','b'], signal, dial(answers));
  assert.equal(await check({}), true);
  assert.equal(await check({ a:coded('ENOTFOUND') }), true);
  for (const code of ['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','ENETDOWN','EADDRNOTAVAIL'])
    assert.equal(await check({ a:coded(code), b:coded('ENOTFOUND') }), false, code);
  assert.equal(await check({ a:coded('ENOTFOUND'), b:coded('EMFILE') }), null);
  assert.equal(await check({ a:coded('ENOTFOUND'), b:Error('x') }), null);
  assert.equal(await reachable([], signal, dial({})), null);
});

void test('送る前の確かめは、ログイン、網の順に見て、分からない時は何も言わない', async () => {
  const asked = [];
  const ready = (state, online, env = {}, provider = 'codex') => outsideReady(provider, signal, { env,
    state:async () => { asked.push('state'); return state; }, online:async hosts => { asked.push(hosts); return online; } });
  assert.equal(await ready('out', false), 'signed-out');
  assert.deepEqual(asked.splice(0), ['state']);
  assert.equal(await ready('in', false), 'offline');
  assert.deepEqual(asked.splice(0), ['state', OUTSIDE_HOSTS.codex]);
  for (const state of ['in','missing','unknown']) for (const online of [true, null]) assert.equal(await ready(state, online), null);
  asked.length = 0;
  for (const name of ['HTTPS_PROXY','https_proxy','HTTP_PROXY','http_proxy','ALL_PROXY','all_proxy']) {
    assert.equal(await ready('in', false, { [name]:'http://proxy.example' }), null, name);
    assert.deepEqual(asked.splice(0), ['state']);
  }
  assert.equal(await ready('out', false, { HTTPS_PROXY:'http://proxy.example' }), 'signed-out');
  asked.length = 0;
  for (const provider of ['local','constructor','other']) assert.equal(await ready('out', false, {}, provider), null);
  assert.deepEqual(asked, []);
});

// ---- 引き継ぎ
function step(run, extra = {}) {
  const rows = [], calls = [];
  const job = handoffStep({
    stepId:'s1', signal, timeoutMs:15,
    first:{ engine:'codex', run:each => { calls.push('codex'); return run(each); } },
    next:() => { calls.push('next'); return { engine:'qwen3:4b', run:() => 'Qwenの案' }; },
    onSwitch:row => rows.push(row), ...extra,
  });
  return { job, rows, calls };
}

void test('入れ替えた文と止めた文は、理由ごとに決まっている', () => {
  assert.deepEqual(Object.keys(WHY), [...HANDOFF_CAUSES]);
  assert.deepEqual([...UNSENT_CAUSES], ['offline','signed-out','unanswered','over-budget','resting']);
  assert.equal(handoffMessage('codex', 'qwen3:4b'), WHY.timeout + LOCAL);
  for (const cause of HANDOFF_CAUSES) {
    assert.equal(handoffMessage('codex', 'qwen3:4b', cause), WHY[cause] + LOCAL);
    assert.equal(handoffMessage('codex', 'gemma3:4b', cause), WHY[cause] + 'gemma3:4b で続けました。');
    assert.equal(handoffHeldMessage('codex', cause), WHY[cause] + HELD);
  }
});

void test('送る前に使えないと分かった時は、外のモデルを呼ばずに、理由を残して続ける', async () => {
  for (const cause of UNSENT_CAUSES) for (const preflight of [() => cause, async () => cause]) {
    const { job, rows, calls } = step(() => 'Codexの案', { preflight });
    const switched = { stepId:'s1', from:'codex', to:'qwen3:4b', cause, message:WHY[cause] + LOCAL };
    assert.deepEqual(await job, { engine:'qwen3:4b', reply:'Qwenの案', switched });
    assert.deepEqual(calls, ['next']);
    assert.deepEqual(rows, [switched]);
  }
  for (const preflight of [() => null, () => undefined, () => 'timeout', () => 'empty', () => 'unreachable', () => 'other',
    () => { throw Error('x'); }, async () => { throw Error('x'); }]) {
    const { job, rows, calls } = step(() => 'Codexの案', { preflight });
    assert.equal((await job).reply, 'Codexの案');
    assert.deepEqual(calls, ['codex']);
    assert.deepEqual(rows, []);
  }
  for (const cause of UNSENT_CAUSES) assert.equal(await unsentCause(() => cause, signal), cause);
  for (const other of [() => null, () => 'timeout', () => { throw Error('x'); }]) assert.equal(await unsentCause(other, signal), null);
  for (const preflight of [never, stop => new Promise((_, reject) => stop.addEventListener('abort', () => reject(Error('x'))))]) {
    const stop = new AbortController();
    const { job, calls } = step(() => 'Codexの案', { signal:stop.signal, preflight });
    setTimeout(() => stop.abort(), 5);
    await assert.rejects(job, /abort/i);
    assert.deepEqual(calls, []);
  }
});

void test('決まりが「止める」の理由では、次のモデルを呼ばずに止める', async () => {
  const ways = { timeout:{ run:late }, empty:{ run:() => '' }, unreachable:{ run:() => { throw coded('ECONNREFUSED'); } },
    ...Object.fromEntries(UNSENT_CAUSES.map(cause => [cause, { run:() => '案', preflight:() => cause }])) };
  for (const [cause, { run, preflight }] of Object.entries(ways)) {
    const asked = [];
    const held = step(run, { preflight, continueOn:why => { asked.push(why); return false; } });
    await assert.rejects(held.job, { message:WHY[cause] + HELD, held:cause });
    assert.deepEqual(asked, [cause]);
    assert.deepEqual(held.calls, preflight ? [] : ['codex']);
    assert.deepEqual(held.rows, []);
    const on = step(run, { preflight, continueOn:() => true });
    assert.equal((await on.job).switched.cause, cause);
    assert.equal(on.calls.at(-1), 'next');
  }
  // 理由の分からない失敗は、決まりに関係なく、そのまま止まる。
  const unknown = step(() => { throw Error('unknown'); }, { continueOn:() => true });
  await assert.rejects(unknown.job, { message:'unknown' });
  assert.deepEqual(unknown.calls, ['codex']);
});

// ---- 役割表と AMC
const transport = calls => async (_url, init) => {
  const body = JSON.parse(init.body);
  calls.push(body.model);
  return new Response(JSON.stringify({ model:body.model, message:{ content:'const a = 1;' }, done:true, done_reason:'stop' }));
};
const ask = [{ role:'user', content:'依頼' }];

void test('役割表のcodexは、送る前に使えないと分かれば、計画のQwenでその工程を続ける', async () => {
  const engine = await seatEngine(readCrew('qwen+code=codex'), 'code', options);
  const calls = [], rows = [];
  let checks = 0;
  const chat = crewChat(engine, { list, transport:transport(calls), onSwitch:row => rows.push(row),
    preflight:() => { checks++; return 'offline'; }, invoke:() => { calls.push('codex'); return never(); } });
  assert.equal(await chat(ask), 'const a = 1;');
  assert.equal(await chat(ask), 'const a = 1;');
  assert.deepEqual(calls, ['qwen3:4b','qwen3:4b']);
  assert.equal(checks, 1);
  assert.deepEqual(rows.map(row => row.message), [WHY.offline + LOCAL]);
});

void test('実際の呼び出しは、codexの席の時だけ決まりのファイルを読む', async () => {
  let loads = 0;
  const calls = [];
  const load = () => { loads++; return { rules:readEveRules('## 止まった時\n- ネットにつながっていない時: 止める') }; };
  const live = async (work, extra) => liveCrewChat(await seatEngine(readCrew('qwen+code=codex'), work, options),
    { load, list, transport:transport(calls), invoke:() => { calls.push('codex'); return never(); }, ...extra });
  assert.equal(await (await live('write'))(ask), 'const a = 1;');
  assert.equal(loads, 0);
  const chat = await live('code', { preflight:() => 'signed-out' });
  assert.equal(loads, 1);
  assert.equal(await chat(ask), 'const a = 1;');
  await assert.rejects((await live('code', { preflight:() => 'offline' }))(ask), { message:WHY.offline + HELD, held:'offline' });
  assert.equal(await (await live('code', { preflight:() => 'offline', continueOn:() => true }))(ask), 'const a = 1;');
  assert.deepEqual(calls, ['qwen3:4b','qwen3:4b','qwen3:4b']);
  // 読めない決まりは、1 回の実行で 1 回だけ知らせ、既定で続ける。
  const said = [];
  const broken = message => ({ load:() => ({ rules:EVE_RULES_DEFAULT, error:message }), warn:line => said.push(line), preflight:() => 'offline' });
  for (const message of ['7 行目を読めません。','7 行目を読めません。','8 行目を読めません。'])
    assert.equal(await (await live('code', broken(message)))(ask), 'const a = 1;');
  assert.deepEqual(said, ['7 行目を読めません。 直すまで、既定の決まりで動きます。','8 行目を読めません。 直すまで、既定の決まりで動きます。']);
});

void test('送る前の確かめには送る文字の数が届き、止めた時は理由を1回だけ知らせる', async () => {
  const engine = await seatEngine(readCrew('qwen+code=codex'), 'code', options);
  const schema = { type:'object', properties:{ 案:{ type:'string' } }, required:['案'], additionalProperties:false };
  assert.equal(handoffChars([{ content:'あい' }, { content:'うえお' }, {}]), 5);
  assert.equal(handoffChars(ask, schema), 2 + JSON.stringify(schema).length);
  const seen = [], held = [];
  const chat = crewChat(engine, { list, preflight:(each, info) => { assert.ok(each instanceof AbortSignal); seen.push(info); return 'over-budget'; },
    continueOn:() => false, onHeld:cause => held.push(cause), invoke:never });
  await assert.rejects(chat(ask, schema), { message:WHY['over-budget'] + HELD, held:'over-budget' });
  assert.deepEqual(seen, [{ chars:handoffChars(ask, schema) }]);
  assert.deepEqual(held, ['over-budget']);
  // 形の指定が無い時は、Codex へ付けて送る形の分も数える。
  await assert.rejects(chat(ask), { held:'over-budget' });
  assert.ok(seen[1].chars > handoffChars(ask));
  // 理由の分からない失敗は、止めた事として知らせない。
  await assert.rejects(crewChat(engine, { list, onHeld:cause => held.push(cause), invoke:() => { throw Error('unknown'); } })(ask), { message:'unknown' });
  assert.equal(held.length, 2);
});

// 決まり・記録・時計・確かめ・Codex を、全部偽の物にする。
async function liveCodex(rules, { allow = true, ready = () => null, reply = () => '{"回答":"Codexの案"}', seat = {} } = {}) {
  const engine = { ...await seatEngine(readCrew('qwen+code=codex'), 'code', options), ...seat };
  const calls = [], spent = [], told = [], clock = { now:0 }, codex = { reply };
  const rest = outsideRest(() => clock.now);
  const run = () => liveCrewChat(engine, { load:() => ({ rules:readEveRules(rules) }), rest, list, transport:transport(calls),
    ledger:() => ({ spend(...args) { spent.push(args); return allow; }, take() { throw Error('take'); } }),
    ready:async (provider, each) => { assert.equal(provider, 'codex'); assert.ok(each instanceof AbortSignal); return ready(); },
    // Codex の CLI は、答えを -o のファイルに書く。
    invoke:(_provider, args) => { calls.push('codex'); writeFileSync(args[args.indexOf('-o') + 1], codex.reply()); }, onSwitch:row => told.push(row.message), onHeld:cause => told.push(cause) })(ask);
  return { run, calls, spent, told, clock, codex };
}
const BUDGET = '## 外のモデル\n- codex に送る量: 1日200000字まで\n';

void test('Codexが黙った後の10分は、待たずに端末のモデルで続け、その後また確かめる', async () => {
  const { run, calls, spent, told, clock, codex } = await liveCodex('', { reply:late });
  assert.equal(await run(), 'const a = 1;');
  assert.deepEqual(calls.splice(0), ['codex','qwen3:4b']);
  codex.reply = () => '{"回答":"Codexの案"}';
  for (const now of [0, OUTSIDE_REST_MS - 1]) {
    clock.now = now;
    assert.equal(await run(), 'const a = 1;');
    assert.deepEqual(calls.splice(0), ['qwen3:4b']);
  }
  assert.deepEqual(told, [WHY.timeout + LOCAL, WHY.resting + LOCAL, WHY.resting + LOCAL]);
  clock.now = OUTSIDE_REST_MS;
  assert.equal(await run(), 'Codexの案');
  assert.deepEqual(calls, ['codex']);
  assert.equal(OUTSIDE_REST_MS, 600000);
  // 上限を決めていないので、数えない。
  assert.deepEqual(spent, []);
});

void test('決まりが「止める」なら、黙った時も、その後の10分も止まる', async () => {
  const { run, calls, told } = await liveCodex('## 止まった時\n- 返事が無い時: 止める', { reply:late });
  await assert.rejects(run(), { message:WHY.timeout + HELD, held:'timeout' });
  await assert.rejects(run(), { message:WHY.resting + HELD, held:'resting' });
  assert.deepEqual(calls, ['codex']);
  assert.deepEqual(told, ['timeout','resting']);
});

void test('続けるモデルが無くて止まった時も、返事が無かった事を覚えて、次の工程を待たせない', async () => {
  const none = '続けるモデルがありません。';
  await assert.rejects(step(late, { next:() => null }).job, { message:none, stalled:'timeout' });
  await assert.rejects(step(() => '案', { next:() => null, preflight:() => 'offline' }).job, { message:none, stalled:'offline' });
  const { run, calls, told } = await liveCodex('', { reply:late, seat:{ fallback:null } });
  await assert.rejects(run(), { message:none, stalled:'timeout' });
  await assert.rejects(run(), { message:none, stalled:'resting' });
  assert.deepEqual(calls, ['codex']);
  assert.deepEqual(told, ['timeout','resting']);
  // 送る前の理由で止まった時は、休まない。
  const offline = await liveCodex('', { ready:() => 'offline', seat:{ fallback:null } });
  for (const _ of [1, 2]) await assert.rejects(offline.run(), { message:none, stalled:'offline' });
});

void test('送る量の上限の内だけCodexへ送り、超える時は送らずに続けるか止める', async () => {
  const inside = await liveCodex(BUDGET);
  assert.equal(await inside.run(), 'Codexの案');
  assert.deepEqual(inside.calls, ['codex']);
  const [[provider, chars, limit]] = inside.spent;
  assert.deepEqual([inside.spent.length, provider, limit], [1, 'codex', 200000]);
  assert.ok(chars > 2);
  const over = await liveCodex(BUDGET, { allow:false });
  assert.equal(await over.run(), 'const a = 1;');
  assert.deepEqual(over.calls, ['qwen3:4b']);
  assert.deepEqual(over.told, [WHY['over-budget'] + LOCAL]);
  // 上限に届いただけでは、休まない。
  await over.run();
  assert.equal(over.spent.length, 2);
  const stop = await liveCodex(BUDGET + '## 止まった時\n- 送る上限に届いた時: 止める', { allow:false });
  await assert.rejects(stop.run(), { message:WHY['over-budget'] + HELD, held:'over-budget' });
  assert.deepEqual(stop.calls, []);
  const offline = await liveCodex(BUDGET, { ready:() => 'offline' });
  assert.equal(await offline.run(), 'const a = 1;');
  assert.deepEqual([offline.calls, offline.spent, offline.told], [['qwen3:4b'], [], [WHY.offline + LOCAL]]);
  // 確かめが失敗しても、上限は当てる。
  const unsure = await liveCodex(BUDGET, { allow:false, ready:() => { throw Error('x'); } });
  assert.equal(await unsure.run(), 'const a = 1;');
  assert.deepEqual([unsure.calls, unsure.spent.length], [['qwen3:4b'], 1]);
});

async function cycle(extra, check) {
  const directory = join(mkdtempSync(join(tmpdir(), 'eve-ready-')), 'job');
  try {
    const crew = readCrew('qwen+code=codex');
    const source = await designTeam('定数を書く。', undefined, { ...options, crew, chat:() => async () => ({ agents:[
      { role:'実装', goal:'コードを返す', needs:'request', expect:'依頼に合う', keyword:'const', quote:false, work:'code' }] }) });
    await draft(directory, { source, crew }, options);
    await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
    const calls = [];
    const chat = (engine, opts) => crewChat(engine, { ...opts, list, transport:transport(calls),
      invoke:() => { calls.push('codex'); return never(); }, ...extra });
    await runGoalCycle({ directory, ...eveAdapters(directory, { chat }) });
    check({ calls, state:status(directory), child:JSON.parse(readFileSync(join(directory, 'child1.json'), 'utf8')) });
  } finally { rmSync(join(directory, '..'), { recursive:true, force:true }); }
}

void test('AMCでは、ログインを確かめられない時も外へ送らずに続け、理由を記録に残す', () =>
  cycle({ preflight:() => 'signed-out' }, ({ calls, state, child }) => {
    const message = 'Codex のログインを確かめられないので、送らず、Qwen（qwen3:4b）で続けました。';
    assert.deepEqual(calls, ['qwen3:4b']);
    assert.equal(child.switched, message);
    assert.ok(JSON.stringify(state).includes(message));
    assert.equal(state.phase, 'awaiting_owner_acceptance');
  }));

void test('AMCで決まりが「止める」の時は、理由を残して止まり、別のモデルを呼ばない', () =>
  cycle({ preflight:() => 'signed-out', continueOn:() => false }, ({ calls, state, child }) => {
    assert.deepEqual(calls, []);
    assert.equal(child.issue, WHY['signed-out'] + HELD);
    assert.equal(child.answer, null);
    assert.equal(state.phase, 'handoff');
    assert.notEqual(state.agents[0].status, 'done');
    assert.equal(state.output, undefined);
  }));

// ---- Mac の「Codexに渡す」
const design = { name:'名', summary:'目的', input:'原稿', role:'手順', outcome:'一覧', acceptance:'条件' };
const standing = readEveRules('## 外のモデル\n- codex: 確認なしで渡す（1日20回まで）');
const refusing = readEveRules('## 外のモデル\n- codex: 確認なしで渡す（1日20回まで）\n## 止まった時\n' +
  '- ネットにつながっていない時: 止める\n- ログインを確かめられない時: 止める\n- 本人の確認が無い時: 止める');
// 送る文字の数は、実際に渡した依頼と形の指定から、試験の側でも数える。
const sentChars = await (async () => {
  let chars = 0;
  await sendDesign(design, signal, async () => true, async (_provider, messages, schema) => {
    chars = messages[0].content.length + JSON.stringify(schema).length;
    return '{"proposal":"案","tests":"試験"}';
  });
  return chars;
})();
function parts({ answer, taken = 0, request = () => '{"proposal":"外の案","tests":"外の試験"}' } = {}) {
  const count = { confirm:0, take:0, request:0, local:0 };
  return { count,
    confirm:async () => { count.confirm++; return answer; },
    request:async () => { count.request++; return request(); },
    sends:{ take(...args) { assert.deepEqual(args, ['codex', 20, sentChars, null]); count.take++; return taken; } },
    local:() => operationRunner({ localOnly:true }, { available:() => live, shelf:() => null, trace:() => {},
      run:target => { count.local++; assert.equal(target.provider, 'local'); return '{"proposal":"案","tests":"試験"}'; } }),
  };
}
async function send({ answer, taken, request, ...given } = {}) {
  const made = parts({ answer, taken, request });
  const job = sendDesign(design, signal, made.confirm, made.request, { local:made.local, sends:made.sends, timeoutMs:50, ...given });
  return { reply:await job.catch(error => error), count:made.count };
}
const AGAIN = ' Codex を使えるようになったら、もう一度「Codexに渡す」を押すと、Codex の案を受け取れます。';
const localReply = cause => ({ proposal:'案', tests:'試験', engine:'Qwen（qwen3:4b）', note:WHY[cause] + LOCAL });
const outside = { proposal:'外の案', tests:'外の試験' };

void test('Macの確認に答えが無い時は、Codexへ送らず、このMacのモデルで続ける', async () => {
  for (const rules of [undefined, EVE_RULES_DEFAULT]) {
    const { reply, count } = await send({ answer:'unanswered', rules });
    assert.deepEqual(reply, localReply('unanswered'));
    assert.deepEqual(count, { confirm:1, take:0, request:0, local:1 });
  }
  const stopped = await send({ answer:'unanswered', rules:refusing });
  assert.equal(stopped.reply, null);
  assert.deepEqual(stopped.count, { confirm:1, take:1, request:0, local:0 });
  for (const answer of [false, 'declined', undefined, null, '', 'other']) {
    const { reply, count } = await send({ answer, rules:EVE_RULES_DEFAULT });
    assert.equal(reply, null);
    assert.deepEqual(count, { confirm:1, take:0, request:0, local:0 });
  }
});

void test('決まりに書いた回数までは確認なしで渡し、数えられない時と上限の後は窓で確かめる', async () => {
  const free = await send({ rules:standing, taken:3 });
  assert.deepEqual(free.reply, { ...outside, note:'決まりのファイルのとおり、確認なしで Codex に送りました（今日 3 回目。1 日 20 回まで）。' });
  assert.deepEqual(free.count, { confirm:0, take:1, request:1, local:0 });
  for (const [given, take] of [[{ rules:standing, taken:0 }, 1], [{ rules:standing, sends:undefined }, 0], [{ rules:EVE_RULES_DEFAULT }, 0], [{}, 0]])
    for (const answer of [true, 'confirmed']) {
      const { reply, count } = await send({ answer, ...given });
      assert.deepEqual(reply, outside);
      assert.deepEqual(count, { confirm:1, take, request:1, local:0 });
    }
  const silent = await send({ rules:standing, taken:1, request:() => '' });
  assert.deepEqual(silent.reply, localReply('empty'));
  assert.deepEqual(silent.count, { confirm:0, take:1, request:1, local:1 });
  const held = await send({ answer:true, rules:readEveRules('## 止まった時\n- 返事が無い時: 止める'), request:() => '' });
  assert.equal(held.reply.message, WHY.empty + HELD);
  assert.equal(held.count.local, 0);
});

void test('設計書に本人の情報らしい文字があれば、確認なしの決まりでも窓で確かめる', async () => {
  const mail = { ...design, outcome:'一覧を a@example.com へ' };
  const made = parts({ answer:'confirmed', taken:1 });
  assert.deepEqual(await sendDesign(mail, signal, made.confirm, made.request, { rules:standing, sends:made.sends, local:made.local }), outside);
  assert.deepEqual(made.count, { confirm:1, take:0, request:1, local:0 });
});

void test('確認なしで渡す時は、送る文字の数と、決まりの上限を渡して数える', async () => {
  const args = [];
  const rules = readEveRules('## 外のモデル\n- codex: 確認なしで渡す（1日20回まで）\n- codex に送る量: 1日200000字まで');
  const { reply, count } = await send({ rules, sends:{ take(...given) { args.push(given); return 2; } } });
  assert.match(reply.note, /今日 2 回目/u);
  assert.deepEqual(args, [['codex', 20, sentChars, 200000]]);
  assert.deepEqual(count, { confirm:0, take:0, request:1, local:0 });
});

void test('Codexを使えないと分かっている時は、確認の窓を出さず、回数も数えない', async () => {
  for (const cause of ['offline','signed-out']) {
    for (const rules of [standing, EVE_RULES_DEFAULT, undefined]) {
      const { reply, count } = await send({ answer:true, taken:1, rules, preflight:() => cause });
      assert.deepEqual(reply, localReply(cause));
      assert.deepEqual(count, { confirm:0, take:0, request:0, local:1 });
    }
    const held = await send({ answer:true, taken:1, rules:refusing, preflight:() => cause });
    assert.equal(held.reply.message, WHY[cause] + HELD);
    assert.equal(held.reply.held, cause);
    assert.deepEqual(held.count, { confirm:0, take:0, request:0, local:0 });
  }
  for (const [answer, reply] of [[true, outside], ['unanswered', localReply('unanswered')], [false, null]])
    for (const found of [() => null, () => { throw Error('x'); }]) {
      let checks = 0;
      const sent = await send({ answer, preflight:() => { checks++; return found(); } });
      assert.deepEqual(sent.reply, reply);
      assert.equal(sent.count.confirm, 1);
      assert.equal(checks, 1);
    }
});

void test('Macの画面にも、決まりのファイルを読めない事を、返事の知らせの頭に出す', async () => {
  const warning = '3 行目を読めません。 直すまで、既定の決まりで動きます。';
  async function go({ error, rules = EVE_RULES_DEFAULT, cause = null, ...given }) {
    const { count, sends, ...made } = parts(given);
    const reply = await liveSend(design, signal, { ...made, ledger:() => sends, load:() => ({ rules, ...(error ? { error } : {}) }),
      ready:async (provider, each) => { assert.equal(provider, 'codex'); assert.ok(each instanceof AbortSignal); return cause; } });
    return { reply, count };
  }
  const error = '3 行目を読めません。';
  assert.deepEqual((await go({ error, answer:'confirmed' })).reply, { ...outside, note:warning });
  assert.deepEqual((await go({ error, cause:'offline' })).reply, { ...localReply('offline'), note:warning + ' ' + WHY.offline + LOCAL + AGAIN });
  assert.equal((await go({ error, answer:'declined' })).reply, null);
  assert.deepEqual((await go({ answer:'confirmed' })).reply, outside);
  assert.deepEqual((await go({ cause:'offline' })).reply, { ...localReply('offline'), note:WHY.offline + LOCAL + AGAIN });
  assert.deepEqual((await go({ answer:'unanswered' })).reply, { ...localReply('unanswered'), note:WHY.unanswered + LOCAL + AGAIN });
  const free = await go({ rules:standing, taken:4 });
  assert.match(free.reply.note, /^決まりのファイルのとおり.*今日 4 回目/u);
  assert.deepEqual(free.count, { confirm:0, take:1, request:1, local:0 });
});

void test('確認の窓は、送る・答えが無い・送らないの3つに分ける', async () => {
  const calls = [];
  const answer = (stdout, platform = 'darwin') => allowCodex(signal, async (file, args, given) => {
    calls.push({ file, args, given });
    if (stdout === null) throw Error('cancel');
    return { stdout };
  }, platform);
  assert.equal(await answer('confirmed\n'), 'confirmed');
  assert.equal(await answer('unanswered\n'), 'unanswered');
  assert.equal(await answer('\n'), 'declined');
  assert.equal(await answer(null), 'declined');
  assert.equal(calls.length, 4);
  assert.equal(calls[0].file, '/usr/bin/osascript');
  assert.equal(calls[0].given.signal, signal);
  const lines = calls[0].args[1].split('\n');
  assert.match(lines[0], /giving up after 60$/);
  assert.deepEqual(lines.slice(1), ['if gave up of answerDialog then return "unanswered"',
    'if button returned of answerDialog is "Codexに送る" then return "confirmed"']);
  assert.equal(await answer('confirmed\n', 'linux'), 'declined');
  assert.equal(calls.length, 4);
});

void test('1回だけの推論でも、外へ送る前に確かめ、決まりが「止める」なら理由を出して止まる', async () => {
  for (const provider of ['codex','claude']) {
    const calls = [], traces = [], records = [], checked = [];
    const runner = extra => operationRunner({ [provider]:true }, { available:policy => policy.localOnly ? live : { ...live, installed:[] },
      shelf:() => null, trace:row => traces.push(row), run:target => { calls.push(target.provider); return '{"結果":"案"}'; },
      preflight:(name, each) => { checked.push([name, each instanceof AbortSignal]); return 'offline'; }, ...extra });
    const infer = extra => runner(extra).infer(null, ask, signal, ['結果'], 'plan', row => records.push(row));
    const name = provider === 'codex' ? 'Codex' : 'Claude';
    const why = 'この端末がネットにつながっていないので、' + name + ' へは送らず、';
    assert.equal(await infer(), '結果　案');
    assert.deepEqual(calls.splice(0), ['local']);
    assert.deepEqual(checked, [[provider, true]]);
    assert.equal(traces.at(-1).message, why + LOCAL);
    assert.ok(records.at(-1).reason.startsWith(why + LOCAL));
    await assert.rejects(infer({ continueOn:() => false }), { message:why + HELD, held:'offline' });
    assert.deepEqual(calls, []);
  }
});

void test('Macの画面には、決まりで止めた時だけその理由を出し、ほかの失敗の中身は出さない', async t => {
  let error;
  const server = eveMacServer({}, undefined, async () => { throw error; });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = async () => {
    const response = await fetch(origin + '/codex', { method:'POST', body:JSON.stringify(design),
      headers:{ origin, 'x-eve-local':'1', 'content-type':'application/json' } });
    return [response.status, (await response.json()).error];
  };
  error = Object.assign(Error(WHY.offline + HELD), { held:'offline' });
  assert.deepEqual(await post(), [503, WHY.offline + HELD]);
  error = Error('private');
  assert.deepEqual(await post(), [503, 'Codexの回答を確認できません。Codexには再送していません。ログインと利用状況を確認してください。']);
});

void test('決まりのファイルに役割表があれば、毎回指定しなくても使う', () => {
  const said = [];
  const warn = line => said.push(line);
  const rules = readEveRules('## 役割表\n- コード: codex');
  assert.equal(standingCrew(() => ({ rules }), warn), rules.crew);
  assert.deepEqual(said.splice(0), ['決まりのファイルの役割表を使います。']);
  assert.equal(standingCrew(() => ({ rules:EVE_RULES_DEFAULT }), warn), undefined);
  assert.deepEqual(said, []);
  assert.equal(standingCrew(() => ({ rules:EVE_RULES_DEFAULT, error:'3 行目を読めません。' }), warn), undefined);
  assert.deepEqual(said, ['3 行目を読めません。 直すまで、既定の決まりで動きます。']);
});

void test('決まりのファイルを1回だけ読んで、役割表と読む場所を渡し、読めない時の警告も1回だけ出す', async () => {
  const said = [];
  let loads = 0;
  const warn = line => said.push(line);
  const rules = readEveRules('## 役割表\n- コード: codex\n## 調べ物で読む場所\n- 英語版ウィキペディア: 読む');
  assert.deepEqual(standingRules(() => { loads++; return { rules }; }, warn), { crew:rules.crew, places:['ja.wikipedia.org','en.wikipedia.org'], picture:null });
  assert.equal(loads, 1);
  assert.deepEqual(said, []);
  const broken = () => ({ rules:EVE_RULES_DEFAULT, error:'99 行目を読めません。' });
  assert.deepEqual(standingRules(broken, warn), { crew:undefined, places:null, picture:null });
  // 同じ命令の中で、設計を Codex に渡しても、同じ警告は出さない。
  liveCrewChat(await seatEngine(readCrew('qwen+code=codex'), 'code', options), { load:broken, warn, ledger:() => ({}) });
  assert.deepEqual(said, ['99 行目を読めません。 直すまで、既定の決まりで動きます。']);
});
