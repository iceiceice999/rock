import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CREW_WORK, EVE_WEB_ROLES, EVE_WEB_ROLE_WORK, WORK_WEB_ROLE, readCrew } from '../lib/eve-crew.ts';
import { chooseOperationModel, EVE_OPERATIONS, operationProviders, OPERATION_WORK, WORK_OPERATION } from '../lib/eve-operation-model.ts';
import { ENGINE_BASIS_TEXT, engineReason } from '../lib/eve-engine-reason.ts';
import { createStepBook, EVE_HANDOFF_TIMEOUT_MS, handoffStep, handoffTimeoutMs, silenceOf } from '../lib/eve-handoff.ts';
import { recommendEngineeringModel } from '../lib/eve-agent-engineering.ts';
import { NOAH_MODELS, NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';
import { operationOptions, operationRunner } from '../scripts/eve-operation.mjs';
import { selectEngine } from '../scripts/eve-language-local.mjs';
import { crewChat, engineMatches, seatEngine } from '../scripts/eve-crew.mjs';
import { designTeam } from '../scripts/eve-team-design.mjs';
import { draft, eveAdapters, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { sendDesign } from '../scripts/eve-mac.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const installed = NOAH_MODELS.map(m => ({ name:m.id, digest:m.digest, size:m.bytes, consent:NOAH_UNFILTERED_CONSENT }));
const live = { codex:true, claude:true, installed, maxModelBytes:4e9 };
const never = () => new Promise(() => {});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const signal = new AbortController().signal;

// ---- W-eve-engine-router-1
void test('操作の8つとWebの3つは、どれも正本の仕事の種類1つに対応し、抜けた種類が無い', () => {
  const kinds = [...CREW_WORK].sort();
  assert.equal(EVE_OPERATIONS.length, 8);
  for (const operation of EVE_OPERATIONS) assert.ok(CREW_WORK.includes(OPERATION_WORK[operation]), operation);
  assert.deepEqual([...EVE_WEB_ROLES], ['design','build','run']);
  for (const role of EVE_WEB_ROLES) assert.ok(CREW_WORK.includes(EVE_WEB_ROLE_WORK[role]), role);
  // 種類を正本に足すと、この2つの表に足すまで落ちる。
  assert.deepEqual(Object.keys(WORK_OPERATION).sort(), kinds);
  assert.deepEqual(Object.keys(WORK_WEB_ROLE).sort(), kinds);
  for (const work of CREW_WORK) {
    assert.ok(EVE_OPERATIONS.includes(WORK_OPERATION[work]), work);
    assert.ok(EVE_WEB_ROLES.includes(WORK_WEB_ROLE[work]), work);
  }
  // 行きと帰りが合う。操作を持たない調べ物だけは、まとめる操作で動く。
  for (const work of new Set(Object.values(OPERATION_WORK))) assert.equal(OPERATION_WORK[WORK_OPERATION[work]], work);
  for (const role of EVE_WEB_ROLES) assert.equal(WORK_WEB_ROLE[EVE_WEB_ROLE_WORK[role]], role);
});

void test('Webの役割表の画面は、対応表にある役をその順に出す', async () => {
  const chosen = [];
  const page = screen({ fetch:() => ({ body:{} }) }).mount('components/eve-role-table.tsx',
    { owner:'owner', models:{}, disabled:false, onChange:value => chosen.push(value) });
  await page.flush();
  const selects = page.find('select');
  assert.equal(selects.length, EVE_WEB_ROLES.length);
  for (const [i, role] of EVE_WEB_ROLES.entries()) {
    await page.change(selects[i], '@cf/openai/gpt-oss-20b');
    assert.deepEqual(Object.keys(chosen.at(-1)), [role]);
  }
});

// ---- W-eve-engine-router-2
void test('何も指定しない時、どの操作にもClaudeとCodexと無検閲のモデルは選ばれない', () => {
  const { policy } = operationOptions([]);
  for (const operation of EVE_OPERATIONS) {
    assert.deepEqual(operationProviders(operation, policy), ['local'], operation);
    const target = chooseOperationModel(operation, policy, live);
    assert.equal(target.provider, 'local', operation);
    assert.ok(target.candidates.every(m => m.startsWith('qwen')), operation);
    // つながっていても、端末のモデルが無ければ外へ出ずに止まる。
    assert.throws(() => chooseOperationModel(operation, policy, { ...live, installed:[] }), /モデルがありません/);
  }
});

void test('--allow-claude と --allow-codex は、そのモデルを候補に足すだけで、席のモデルは残る', () => {
  for (const provider of ['claude','codex']) {
    const { policy } = operationOptions(['--allow-' + provider]);
    const other = provider === 'claude' ? 'codex' : 'claude';
    for (const operation of EVE_OPERATIONS) {
      const plain = chooseOperationModel(operation, {}, live).candidates;
      const { candidates } = chooseOperationModel(operation, policy, live);
      assert.deepEqual(candidates.filter(m => m !== provider), plain, operation);
      assert.ok(candidates.includes(provider) && !candidates.includes(other), operation);
      assert.deepEqual(operationProviders(operation, { ...policy, localOnly:true }), ['local']);
    }
  }
});

// ---- W-eve-engine-router-3
void test('待つ時間は60秒で、長い工程だけ別に決められる', () => {
  assert.equal(EVE_HANDOFF_TIMEOUT_MS, 60000);
  assert.equal(handoffTimeoutMs('plan'), 60000);
  assert.equal(handoffTimeoutMs('code'), 110000);
  assert.equal(handoffTimeoutMs('plan', { plan:5 }), 5);
  for (const bad of [0, -1, NaN, 1.5, 1e9]) assert.throws(() => handoffTimeoutMs('plan', { plan:bad }));
});

function step(run, extra = {}) {
  const rows = [], calls = [];
  const job = handoffStep({
    stepId:'s1', signal, timeoutMs:15,
    first:{ engine:'codex', run:each => { calls.push('codex'); return run(each); } },
    next:() => ({ engine:'qwen3:4b', run:async () => { calls.push('qwen'); await wait(30); return 'Qwenの案'; } }),
    onSwitch:row => rows.push(row), ...extra,
  });
  return { job, rows, calls };
}

void test('返事が無い・空・つながらない時は、次の席で1回だけ続け、両方の名前を1行で残す', async () => {
  const cases = {
    timeout:[never, () => { throw new DOMException('late', 'TimeoutError'); }],
    empty:[() => '', () => null, () => ' \n'],
    unreachable:[() => { throw Object.assign(Error('x'), { code:'ECONNREFUSED' }); },
      () => { throw TypeError('fetch failed', { cause:{ code:'ENOTFOUND' } }); }],
  };
  for (const [cause, runs] of Object.entries(cases)) for (const run of runs) {
    const { job, rows, calls } = step(run);
    const result = await job;
    assert.equal(result.reply, 'Qwenの案');
    assert.equal(result.engine, 'qwen3:4b');
    assert.deepEqual(calls, ['codex','qwen']);
    assert.deepEqual(rows, [{ stepId:'s1', from:'codex', to:'qwen3:4b', cause,
      message:'Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。' }]);
  }
});

void test('遅れて届いた返事は使わず、同じ工程の番号では先に決まった方だけを採る', async () => {
  const book = createStepBook();
  let late = false, aborted = false;
  // Ignores the abort, then answers while Qwen is still working.
  const { job } = step(async each => {
    each.addEventListener('abort', () => { aborted = true; });
    await wait(25); late = true; return '遅れたCodexの案';
  }, { book });
  assert.equal((await job).reply, 'Qwenの案');
  assert.ok(late && aborted);
  await wait(10);
  assert.deepEqual(book.get('s1'), { engine:'qwen3:4b', reply:'Qwenの案' });
  // The same step run twice at once keeps one result; another step is separate.
  const run = (stepId, engine, ms, reply) => handoffStep({ stepId, signal, timeoutMs:500, book, next:() => null,
    first:{ engine, run:async () => { await wait(ms); return reply; } } });
  const both = await Promise.all([run('s2','codex',20,'後'), run('s2','codex',1,'先'), run('s3','codex',5,'別')]);
  assert.deepEqual(both.map(r => r.reply), ['先','先','別']);
});

void test('間に合った返事はそのまま使い、断り・理由の分からない失敗・本人の停止では別のモデルへ回さない', async () => {
  const ok = step(() => 'Codexの案');
  assert.deepEqual(await ok.job, { engine:'codex', reply:'Codexの案', switched:null });
  assert.deepEqual(ok.calls, ['codex']);
  for (const error of [Error('unknown'), Object.assign(Error('断り'), { refused:true, code:'ETIMEDOUT' })]) {
    assert.equal(silenceOf(error), null);
    const { job, calls, rows } = step(() => { throw error; });
    await assert.rejects(job, error);
    assert.deepEqual(calls, ['codex']);
    assert.deepEqual(rows, []);
  }
  const stop = new AbortController();
  const stopped = step(() => { stop.abort(); return never(); }, { signal:stop.signal });
  await assert.rejects(stopped.job, /abort/i);
  assert.deepEqual(stopped.calls, ['codex']);
  // A local model that never answers still obeys the stop.
  const later = new AbortController();
  const second = step(() => '', { signal:later.signal, next:() => ({ engine:'qwen3:4b', run:never }) });
  setTimeout(() => later.abort(), 5);
  await assert.rejects(second.job, /abort/i);
  await assert.rejects(step(never, { next:() => null }).job, /モデルがありません/);
});

void test('どの操作でも、返事の無い外のモデルの後は通常版のQwenが続け、選んだ記録も直る', async () => {
  for (const operation of EVE_OPERATIONS) {
    const calls = [], traces = [], records = [];
    const runner = operationRunner({ claude:true, huihui:operation === 'creative' }, {
      // The unfiltered build is consented but was not the engine in use: it must not take over.
      available:policy => policy.localOnly ? live : { ...live, installed:[] }, shelf:() => null,
      timeouts:{ [operation]:10 }, trace:row => traces.push(row),
      run:target => { calls.push(target.model); return target.provider === 'claude' ? never() : '{"結果":"続きの案"}'; },
    });
    assert.equal(await runner.infer(null, [{ role:'user', content:'private text' }], signal, ['結果'], operation, row => records.push(row)), '結果　続きの案');
    assert.equal(calls.length, 2, operation);
    assert.equal(calls[0], 'claude');
    assert.match(calls[1], /^qwen/u);
    assert.equal(traces.at(-1).fallbackFrom, 'claude');
    assert.equal(traces.at(-1).message, 'Claude から返事が無かったので、Qwen（' + calls[1] + '）で続けました。');
    assert.deepEqual(records.map(r => r.model), calls);
    assert.ok(records[1].reason.includes(traces.at(-1).message));
    assert.ok(!JSON.stringify(traces).includes('private text'));
  }
});

void test('MacのCodexに渡した設計書は、返事が無ければこのMacのモデルで続け、Codexには1回しか送らない', async () => {
  const design = { name:'名', summary:'目的', input:'原稿', role:'手順', outcome:'一覧', acceptance:'条件' };
  let sent = 0;
  const contents = [];
  const local = () => operationRunner({ localOnly:true }, { available:() => live, shelf:() => null, trace:() => {},
    run:(target, messages) => { contents.push(messages[0].content); assert.equal(target.provider, 'local'); return '{"proposal":"案","tests":"試験"}'; } });
  const reply = await sendDesign(design, signal, async () => true,
    (_, messages) => { sent++; contents.push(messages[0].content); return never(); }, { local, timeoutMs:10 });
  assert.deepEqual(reply, { proposal:'案', tests:'試験', engine:'Qwen（qwen3:4b）',
    note:'Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。' });
  assert.equal(sent, 1);
  assert.equal(contents[0], contents[1]);
});

const list = async () => ({ installed:installed.filter(m => m.name.startsWith('qwen')), maxModelBytes:4e9, codex:true });
const options = { list, shelf:async () => null };
const transport = calls => async (url, init) => {
  const body = JSON.parse(init.body);
  calls.push(body.model);
  return new Response(JSON.stringify({ model:body.model, message:{ content:'const a = 1;' }, done:true, done_reason:'stop' }));
};

void test('役割表のcodexから返事が無い時は、計画に書いたQwenでその工程を続ける', async () => {
  const crew = readCrew('qwen+code=codex');
  const engine = await seatEngine(crew, 'code', options);
  assert.equal(engine.fallback.model, 'qwen3:4b');
  assert.ok(engineMatches(crew, 'code', engine));
  for (const fallback of [{ model:'qwen3:4b', digest:'a'.repeat(64) }, { model:'huihui', digest:installed.at(-1).digest }])
    assert.equal(engineMatches(crew, 'code', { ...engine, fallback }), false);
  const calls = [], rows = [];
  const chat = crewChat(engine, { list, transport:transport(calls), timeouts:{ code:10 }, onSwitch:row => rows.push(row),
    invoke:() => { calls.push('codex'); return never(); } });
  assert.equal(await chat([{ role:'user', content:'依頼' }]), 'const a = 1;');
  // The same step does not wait for Codex again.
  assert.equal(await chat([{ role:'user', content:'依頼' }]), 'const a = 1;');
  assert.deepEqual(calls, ['codex','qwen3:4b','qwen3:4b']);
  assert.equal(rows.length, 1);
  const none = await seatEngine(crew, 'code', { ...options, list:async () => ({ installed:[], maxModelBytes:4e9, codex:true }) });
  assert.equal(none.fallback, null);
  await assert.rejects(crewChat(none, { list, timeouts:{ code:10 }, invoke:never })([]), /モデルがありません/);
});

void test('AMCの記録に入れ替えの1行が残り、続きの成果も同じ検査を受けて本人の確認を待つ', async () => {
  const directory = join(mkdtempSync(join(tmpdir(), 'eve-router-')), 'job');
  try {
    const crew = readCrew('qwen+code=codex');
    const source = await designTeam('定数を書く。', undefined, { ...options, crew, chat:() => async () => ({ agents:[
      { role:'実装', goal:'コードを返す', needs:'request', expect:'依頼に合う', keyword:'const', quote:false, work:'code' }] }) });
    await draft(directory, { source, crew }, options);
    assert.match(readGoalCycle(directory).plan.tasks[0].scope, /codex に送る。返事が無い時は、端末内の qwen3:4b で続ける。/);
    await approveGoalCycle({ directory, expectedRevision:readGoalCycle(directory).revision, owner:'synthetic-test' });
    const calls = [];
    const chat = (engine, opts) => crewChat(engine, { ...opts, list, transport:transport(calls), timeouts:{ code:10 }, invoke:never });
    await runGoalCycle({ directory, ...eveAdapters(directory, { chat }) });
    const message = 'Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。';
    assert.equal(status(directory).phase, 'awaiting_owner_acceptance');
    assert.deepEqual(calls, ['qwen3:4b']);
    assert.equal(JSON.parse(readFileSync(join(directory, 'child1.json'), 'utf8')).switched, message);
    assert.ok(JSON.stringify(status(directory)).includes(message));
  } finally { rmSync(join(directory, '..'), { recursive:true, force:true }); }
});

// ---- W-eve-engine-router-7
void test('理由の1行は、測った結果か決めた順かを言葉で分け、測っていない物を測ったと書かない', async () => {
  const measured = ENGINE_BASIS_TEXT.measured, preference = ENGINE_BASIS_TEXT.preference;
  assert.match(measured, /例題で測った結果/);
  assert.match(preference, /決めた順/);
  assert.match(preference, /測っていない/);
  assert.equal(engineReason('measured'), measured);
  const check = (row, basis) => {
    assert.equal(row.basis, basis);
    assert.ok(row.reason.startsWith(ENGINE_BASIS_TEXT[basis]), row.reason);
    assert.ok(!row.reason.includes(basis === 'measured' ? preference : measured), row.reason);
  };
  for (const operation of EVE_OPERATIONS) for (const policy of [{}, { claude:true, codex:true }])
    check(chooseOperationModel(operation, policy, live), 'preference');
  const records = { onDate:'2026-12-18', ledger:{ steps:[{ stepRef:'plan', examSetSha256:'a' }], sponsors:[], rows:[{
    stepRef:'plan', modelRef:'qwen3:4b', place:'device', ownerKind:'provider', accepted30d:25, attempts30d:25,
    costMilliYen30d:0, medianMs30d:1000, exam:{ examSetSha256:'a', total:10, passed:10 } }] } };
  check(chooseOperationModel('plan', {}, live, records), 'measured');
  // Another step's exam does not make this one measured.
  check(chooseOperationModel('code', {}, live, records), 'preference');
  check(await selectEngine('plan', 'auto', { list, shelf:() => null }), 'preference');
  check(await selectEngine('plan', 'auto', { list, shelf:() => records }), 'measured');
  assert.match((await seatEngine(readCrew('qwen'), 'write', options)).reason, /本人の役割表 qwen。決めた順で選択/);
  assert.equal(recommendEngineeringModel({ workload:'plan' }).reason, preference);
});
