import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { compileEve, planEve } from '../lib/eve-language.ts';
import { checkEveAnswer, runEve, parseEveJson } from '../lib/eve-language-run.ts';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { localProposer } from '../scripts/eve-language-local.mjs';

const dir = 'examples/eve-agent-engineering/';
const read = name => readFileSync(new URL('../' + dir + name, import.meta.url), 'utf8');
const code = read('meeting.eve');
const input = JSON.parse(read('meeting-input.json'));
const wrong = JSON.parse(read('meeting-replay.json')).一括係;
const review = JSON.parse(read('meeting-review.json'));
const product = read('catalog.eve');

void test('cheapest path and declarations are independent of file order', () => {
  const p = compileEve(code.replaceAll('\n', '\r\n'));
  assert.deepEqual(planEve(p), { cost: 1, steps: ['一括係'] });
  assert.deepEqual(planEve(p, [], ['一括係']), { cost: 3, steps: ['担当係', '日程係'] });
  assert.equal(planEve(p, [], ['一括係', '担当係']), null);
  assert.deepEqual(planEve(p, ['担当'], ['一括係']), { cost: 1, steps: ['日程係'] });
  assert.deepEqual(planEve(compileEve(product)).steps, ['色確認', 'サイズ確認']);
  assert.deepEqual(planEve(compileEve(code.replace('cost 1 gives 担当,', 'cost 3 gives 担当,'))).steps, ['一括係']);
});

void test('diagnostics have a line and column, with no execution of source text', () => {
  for (const bad of [
    code.replace('eve 1', 'eve 2'), code.replace('宿題係', 'constructor'),
    code.replace('期限?', '担当'), code.replace('skill 日程係', 'skill 担当係'),
    code.replace('needs 担当', 'needs 出席者'), code.replace('needs 担当', 'needs 期限'),
    code.replace('cost 2', 'cost 0'), code.replace('agent   cost', 'shell cost'),
    code.replace('goal "', 'goal "x\n'), code + '\ninput()', code.replace('宿題係', '__proto__'),
    product.replace('budget 2', 'budget 1'), product.replace('gives 色', 'needs サイズ gives 色')
      .replace('gives サイズ', 'needs 色 gives サイズ'),
  ]) assert.throws(() => compileEve(bad), /[0-9]+行[0-9]+列/u);
  assert.throws(() => compileEve('#'.repeat(32769)), /32768/);
  assert.equal(compileEve(code.replace('決まらない', '#決まらない')).goal.includes('#'), true);
});

void test('wrong associations are rejected and only remaining budget is replanned', async () => {
  const result = await runEve(code, input, async () => wrong);
  assert.deepEqual(result.output, input);
  assert.equal(result.evaluated, false);
  assert.deepEqual(result.trace.map(t => t.skill), ['一括係','担当係','日程係']);
  assert.deepEqual(result.trace[0].issue, { reason: 'mismatch', row: 1, field: '担当' });
  assert.equal(result.spent, 4);
  const limited = await runEve(code.replace('budget 4', 'budget 3'), input, async () => wrong);
  assert.equal(limited.spent, 1);
  assert.equal(limited.reason, 'budget');
  assert.equal(limited.output, null);
});

void test('verify rejects incorrect dates, omitted rows, extra keys and duplicates', () => {
  for (const candidate of [
    wrong, input.slice(1), [...input,input[0]], [input[0],input[0]], null,
    [input[0],{...input[1], 期限:'木曜'}], [{...input[0], 注釈:'追加'},input[1]],
    [input[0],{...input[1], 作業:'知らない作業'}],
  ]) assert.equal(checkEveAnswer(code, input, candidate).matched, false);
  assert.equal(checkEveAnswer(code, input, [...input].reverse()).matched, true);
});

void test('the agent receives only declared data and cannot edit the evidence', async () => {
  const c = code.replace(/skill 一括係.*/u, '').replace('日程係 via resolve', '日程係 via agent');
  const requests = [];
  const r = await runEve(c, input, async request => {
    requests.push(structuredClone(request));
    request.gives.length = 0;
    request.known[0].担当 = '変更';
    return request.source;
  });
  assert.deepEqual(requests[0].source[0], { 作業: input[0].作業, 期限: '金曜' });
  assert.deepEqual(requests[0].known[0], { 作業: input[0].作業, 担当: '森さん' });
  assert.deepEqual(r.output, input);
  assert.equal(r.spent, 3);
  const noProvider = await runEve(c, input);
  assert.equal(noProvider.reason, 'no_path');
  assert.equal(noProvider.spent, 0);
});

void test('retain correct work on provider error, never expose the exception', async () => {
  const c = code.replace(/skill 一括係.*/u,
    'skill 先行 via agent cost 1 needs 担当 gives 期限').replace('日程係 via resolve cost 1','日程係 via resolve cost 2')
    .replace('budget 4', 'budget 5');
  const r = await runEve(c, input, async () => { throw Error('private'); });
  assert.deepEqual(r.trace.map(t => t.skill), ['担当係','先行','日程係']);
  assert.equal(r.trace[1].issue.reason, 'provider_error');
  assert.equal(JSON.stringify(r).includes('private'), false);
  assert.equal(r.spent, 5);
});

void test('optional missing and conflicting facts remain null and require review', async () => {
  const r = await runEve(code, review);
  assert.equal(r.status, 'review');
  assert.deepEqual(r.doubts.map(d => d.reason), ['conflict','missing']);
  assert.deepEqual(r.evidence[0].rows, [1,2]);
  assert.equal(r.output[0].期限, null);
  assert.equal(r.output[1].担当, null);
  assert.equal(checkEveAnswer(code, review, r.output).matched, true);
  r.output[0].期限 = '水曜';
  assert.equal(checkEveAnswer(code, review, r.output).matched, false);
  const dup = await runEve(code, [input[0], input[0], {作業:input[0].作業,担当:null}]);
  assert.equal(dup.status, 'matched');
  assert.deepEqual(dup.output, [input[0]]);
});

void test('required missing or conflicting data blocks before any call', async () => {
  let calls = 0;
  for (const data of [JSON.parse(read('catalog-input.json')), [{SKU:'S-1'}]]) {
    const r = await runEve(product.replace('via resolve','via agent'), data, async () => { calls++; });
    assert.equal(r.status, 'blocked');
    assert.equal(r.reason, 'source');
    assert.equal(r.spent, 0);
    assert.equal(r.output, null);
    assert.equal(checkEveAnswer(product, data, [{SKU:'S-1',色:null,サイズ:null}]).matched,false);
  }
  assert.equal(calls, 0);
});

void test('reject bad rows and duplicate JSON names including escaped keys', async () => {
  for (const data of [[],null,[null],[{}],[{作業:' '}],[{作業:'a',担当:3}],[{作業:'x',誤字:'y'}],Array(257).fill(input[0])])
    await assert.rejects(runEve(code, data));
  assert.throws(() => parseEveJson('[{"色":"白","\\u8272":"黒"}]'), /重複/);
  assert.throws(() => parseEveJson('{"a":{"k":1,"k":2}}'), /重複/);
  const good = [{ key: '"key":\\ {}' },{ key:'b' }];
  assert.deepEqual(parseEveJson(JSON.stringify(good)),good);
});

void test('a local model is pinned, completion required and duplicate keys refused', async () => {
  const m = engineeringModels[0];
  const list = async () => ({ installed:[{ name:m.id, size:m.bytes, digest:m.digest }], maxModelBytes:m.bytes });
  const answer = (content, finish_reason = 'stop') => async () => ({ choices:[{ finish_reason,message:{ content } }] });
  await assert.rejects(localProposer('unsupported', { list }));
  await assert.rejects(localProposer(m.id, { list:async () => ({ installed:[],maxModelBytes:m.bytes }) }));
  for (const infer of [answer('[]','length'), answer('[{"a":0,"a":1}]')])
    await assert.rejects((await localProposer(m.id, { list, infer }))({key:'作業', gives:['担当']}));
  const r = await runEve(code, input, await localProposer(m.id, { list,infer:answer(JSON.stringify(input)) }));
  assert.equal(r.spent, 1);
  let format;
  const transport = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    format = JSON.parse(options.body).format;
    return Response.json({ model: m.id, done: true, done_reason: 'stop', message: { content: JSON.stringify(input) } });
  };
  const local = await runEve(code, input, await localProposer(m.id, { list, transport }));
  assert.equal(local.spent, 1);
  assert.deepEqual(format.items.required, ['作業','担当','期限']);
  assert.equal(JSON.stringify(format).includes('森さん'), false);
});

void test('CLI exit codes distinguish matched, review, blocked and malformed invocation', () => {
  const invoke = (...args) => spawnSync(process.execPath, ['--experimental-strip-types','scripts/eve-language.mjs',...args],
    { encoding:'utf8', cwd:new URL('../', import.meta.url) });
  const file = dir + 'meeting.eve', rows = dir + 'meeting-input.json';
  assert.equal(invoke('check',file).status,0);
  assert.equal(JSON.parse(invoke('plan',file).stdout).cost,1);
  assert.equal(invoke('verify',file,rows,rows).status,0);
  assert.equal(invoke('verify',file,rows,dir+'meeting-review.json').status,1);
  assert.equal(invoke('run',file,rows,'--invalid','x').status,2);
  assert.equal(invoke('run',file,dir+'meeting-review.json').status,3);
  assert.equal(invoke('run',dir+'catalog.eve',dir+'catalog-input.json').status,1);
  const replay = invoke('run',file,rows,'--replay',dir+'meeting-replay.json');
  assert.equal(replay.status,0);
  assert.equal(JSON.parse(replay.stdout).spent,4);
});
