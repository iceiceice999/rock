import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVoiceAgent, EveVoiceBuildError } from '../lib/eve-voice-build.ts';
import { evePersonalBuildId, eveCloudBuildModels } from '../lib/eve-personal-build.ts';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const owner = 'owner-v1:' + 'a'.repeat(64);
const designId = '00000000-0000-4000-8000-000000000001';
const jobId = '00000000-0000-4000-8000-000000000099';
const plan = {
  name: '期限整理', summary: 'メモから期限を整理する', input: '会議メモ。', outcome: '期限の一覧',
  acceptance: '「期限」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '期限の一覧' }],
};
const response = value => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
const base = (trial, extra = {}) => ({
  owner, designId, plan, signal: new AbortController().signal, confirmed: true,
  beforeBuild: () => true, buildModel: eveCloudBuildModels[0], runModel: eveCloudBuildModels[1],
  trial, progress: () => {}, ...extra,
});
function mockFetch(t, handler) {
  const old = globalThis.fetch;
  globalThis.fetch = handler;
  t.after(() => { globalThis.fetch = old; });
}

void test('builds one owner-bound Agent, runs the design example, and returns only after server Jev marks it passed', async t => {
  const id = await evePersonalBuildId(designId, eveCloudBuildModels[0], eveCloudBuildModels[1]);
  const calls = [], jobs = [], events = [];
  mockFetch(t, async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, headers: new Headers(init.headers) });
    return response({ ownerScope: owner, agent: { id, name: plan.name, trial: body.trialJobId ? 'passed' : 'untested', build: { model: 'checked-model', instructions: 'checked-instructions' } } });
  });

  const result = await buildVoiceAgent(base(async (agentId, prompt, signal, resumeId, onJob) => {
    events.push('trial');
    assert.equal(agentId, id);
    assert.equal(prompt, '会議メモです。佐藤さんは12月20日までに見積書を直す。田中さんは会場を予約する。予約期限は未定。');
    assert.equal(signal.aborted, false);
    assert.equal(resumeId, undefined);
    onJob(jobId);
    return { text: '期限: 1月10日', jobId };
  }, {
    progress: stage => events.push(stage), onJob: next => jobs.push(next),
    onBuilt: (builtId, build) => events.push(`built:${builtId}:${build.model}:${build.instructions}`),
  }));

  assert.deepEqual(result, { id, name: plan.name });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers.get(OWNER_SCOPE_HEADER), owner);
  assert.deepEqual(calls[0].body.plan, plan);
  assert.equal(calls[0].body.confirm, true);
  assert.equal(calls[0].body.oneTap, true);
  assert.equal(calls[0].body.buildModel, eveCloudBuildModels[0]);
  assert.equal(calls[0].body.runModel, eveCloudBuildModels[1]);
  assert.equal(calls[1].body.id, id);
  assert.equal(calls[1].body.trialJobId, jobId);
  assert.deepEqual(jobs, [jobId]);
  assert.ok(events.includes(`built:${id}:checked-model:checked-instructions`));
  assert.equal(events.at(-1), 'passed');
});

void test('requires the UI confirmation and the neuron preflight before any server operation', async t => {
  let calls = 0;
  mockFetch(t, async () => { calls++; return response({}); });
  await assert.rejects(buildVoiceAgent({ ...base(async () => ({ text: '期限', jobId })), confirmed: false }), error => {
    assert.ok(error instanceof EveVoiceBuildError);
    assert.equal(error.state, 'held');
    return true;
  });
  await assert.rejects(buildVoiceAgent(base(async () => ({ text: '期限', jobId }), { beforeBuild: () => false })), error => {
    assert.equal(error.state, 'held');
    assert.equal(error.stage, 'build');
    return true;
  });
  assert.equal(calls, 0);
});

void test('rejects a design with external hands before creating or running an Agent', async t => {
  let calls = 0;
  mockFetch(t, async () => { calls++; return response({}); });
  await assert.rejects(buildVoiceAgent(base(async () => ({ text: '期限', jobId }), { plan: { ...plan, hands: ['site.publish'] } })), error => {
    assert.equal(error.state, 'rejected');
    assert.equal(error.stage, 'build');
    return true;
  });
  assert.equal(calls, 0);
});

void test('a response for another owner or Agent ID is rejected before trial', async t => {
  let trials = 0;
  mockFetch(t, async () => response({ ownerScope: 'owner-v1:' + 'b'.repeat(64), agent: { id: designId, name: plan.name, trial: 'untested' } }));
  await assert.rejects(buildVoiceAgent(base(async () => { trials++; return { text: '期限', jobId }; })), error => {
    assert.equal(error.state, 'rejected');
    assert.equal(error.stage, 'build');
    return true;
  });
  assert.equal(trials, 0);
});

void test('a failed Jev check never requests the server pass mark', async t => {
  const id = await evePersonalBuildId(designId, eveCloudBuildModels[0], eveCloudBuildModels[1]);
  const bodies = [];
  mockFetch(t, async (_url, init) => {
    const body = JSON.parse(init.body); bodies.push(body);
    return response({ ownerScope: owner, agent: { id, name: plan.name, trial: 'untested' } });
  });
  await assert.rejects(buildVoiceAgent(base(async (_agentId, _prompt, _signal, _resume, onJob) => {
    onJob(jobId);
    return { text: '担当者: 佐藤', jobId };
  })), error => {
    assert.equal(error.state, 'failed');
    assert.equal(error.stage, 'jev');
    assert.equal(error.trialJobId, jobId);
    return true;
  });
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].trialJobId, undefined);
});

void test('keeps an accepted trial ID after a disconnect and resumes that same job without replacement', async t => {
  const id = await evePersonalBuildId(designId, eveCloudBuildModels[0], eveCloudBuildModels[1]);
  const requests = [];
  mockFetch(t, async (_url, init) => {
    const body = JSON.parse(init.body); requests.push(body);
    return response({ ownerScope: owner, agent: { id, name: plan.name, trial: body.trialJobId ? 'passed' : 'untested' } });
  });
  await assert.rejects(buildVoiceAgent(base(async (_agentId, _prompt, _signal, _resume, onJob) => {
    onJob(jobId);
    throw Error('通信が切れました。');
  })), error => {
    assert.equal(error.state, 'unconfirmed');
    assert.equal(error.trialJobId, jobId);
    return true;
  });

  let resumedWith;
  const result = await buildVoiceAgent(base(async (_agentId, _prompt, _signal, resumeId) => {
    resumedWith = resumeId;
    return { text: '期限: 1月10日', jobId: resumeId };
  }, { trialJobId: jobId }));
  assert.equal(resumedWith, jobId);
  assert.equal(result.id, id);
  assert.equal(requests.filter(body => body.id === id).length, 3);
  assert.equal(requests.at(-1).trialJobId, jobId);
});

void test('concurrent calls for the same owner and design do not send a second build request', async t => {
  const id = await evePersonalBuildId(designId, eveCloudBuildModels[0], eveCloudBuildModels[1]);
  let calls = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  mockFetch(t, async (_url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    if (calls === 1) await gate;
    return response({ ownerScope: owner, agent: { id, name: plan.name, trial: body.trialJobId ? 'passed' : 'untested' } });
  });
  const first = buildVoiceAgent(base(async (_agentId, _prompt, _signal, _resume, onJob) => {
    onJob(jobId); return { text: '期限: 1月10日', jobId };
  }));
  while (calls === 0) await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(buildVoiceAgent(base(async () => ({ text: '期限: 1月10日', jobId }))), error => {
    assert.equal(error.state, 'held');
    assert.equal(error.id, id);
    return true;
  });
  release();
  assert.equal((await first).id, id);
  assert.equal(calls, 2, 'one build request and one server pass request');
});

void test('ordinary builds require a separate trial decision and verify the exact returned job without a one-tap badge',async t=>{
  const id=await evePersonalBuildId(designId,eveCloudBuildModels[0],eveCloudBuildModels[1]);
  const agent={id,name:plan.name};
  const text='期限は金曜日';
  const events=[];
  let sample='',mismatch=false;
  mockFetch(t,async (url,init)=>{
    if (init.method==='POST'){
      const body=JSON.parse(init.body);
      assert.equal(body.oneTap,undefined);
      assert.equal(body.trialJobId,undefined);
      events.push('save');
      return response({ownerScope:owner,agent});
    }
    assert.equal(url,'/api/noah/personal-agents?id='+id);
    events.push('verify');
    return response({ownerScope:owner,agent,jobs:[{id:jobId,state:'returned',prompt:mismatch?'別の依頼':sample,result:{text}}]});
  });
  const options=()=>base(async(_id,prompt)=>{
    assert.equal(prompt,sample);events.push('trial');return {text,jobId};
  },{confirmTrial:async prompt=>{events.push('approval');sample=prompt;}});
  assert.deepEqual(await buildVoiceAgent(options()),agent);
  assert.deepEqual(events,['save','approval','trial','verify']);
  mismatch=true;
  await assert.rejects(buildVoiceAgent(options()),e=>e.state==='unconfirmed' && e.stage==='save');
});
