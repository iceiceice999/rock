import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceWork, cloudVoiceAgents, localVoiceAgents, personalVoiceAgents, readVoiceTickets, voiceAmendment, voiceCommand, voiceTickets } from '../lib/eve-voice-work.ts';
import { extractVoiceLines } from '../lib/eve-voice-extract.ts';

const owner = 'owner-v1:' + 'a'.repeat(64);
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(predicate, label) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await tick();
  }
  assert.fail(`timed out waiting for ${label}`);
}
function harness(run, stop = async () => ({ state: 'cancelled' })) {
  let jobs = [];
  const work = createVoiceWork(run, stop, next => { jobs = next; });
  return { work, jobs: () => jobs };
}

void test('one confirmed batch starts two independent cloud jobs concurrently and keeps their results separate', async () => {
  const pending = [];
  const h = harness((job, prompt, _signal, update) => new Promise(resolve => {
    update({ jobId: `cloud-${job.id}`, state: 'running' });
    pending.push({ job, prompt, resolve });
  }));

  assert.equal(h.work.start(cloudVoiceAgents, '議事録の期限と作業を整理して'), true);
  await until(() => pending.length === 2, 'both cloud jobs to start');
  assert.notEqual(pending[0].job.id, pending[1].job.id);
  assert.notEqual(pending[0].job.agent.model, pending[1].job.agent.model);
  assert.equal(pending[0].prompt, '議事録の期限と作業を整理して');
  assert.equal(pending[1].prompt, '議事録の期限と作業を整理して');
  assert.equal(h.work.start([localVoiceAgents[0]], '別の仕事'), false, 'a second batch cannot overlap the first');

  pending[0].resolve('企画担当の結果');
  pending[1].resolve('検討担当の結果');
  await until(() => h.jobs().every(job => job.state === 'returned'), 'both results');
  assert.deepEqual(h.jobs().map(job => job.text), ['企画担当の結果', '検討担当の結果']);
});

void test('duplicate destinations and oversized batches are rejected before execution', () => {
  let calls = 0;
  const h = harness(async () => { calls++; return 'result'; });

  assert.equal(h.work.start([cloudVoiceAgents[0], cloudVoiceAgents[0]], '同じAgentを二重に選ぶ'), false);
  assert.equal(h.work.start([...cloudVoiceAgents, localVoiceAgents[0]], '上限を超える'), false);
  assert.equal(calls, 0);
  assert.deepEqual(h.jobs(), []);
});

void test('cancelling a running cloud job aborts its local wait and confirms remote cancellation', async () => {
  const stopped = [];
  const h = harness((job, _prompt, signal, update) => new Promise((_resolve, reject) => {
    update({ jobId: `cloud-${job.id}`, state: 'running' });
    signal.addEventListener('abort', () => reject(Error('local wait aborted')), { once: true });
  }), async job => {
    stopped.push(job.jobId);
    return { state: 'cancelled' };
  });

  assert.equal(h.work.start([cloudVoiceAgents[0]], '進捗をまとめて'), true);
  await until(() => h.jobs()[0]?.state === 'running', 'cloud job to run');
  const job = h.jobs()[0];
  h.work.cancel(job.id);
  await until(() => h.jobs()[0]?.state === 'cancelled', 'stop receipt');
  assert.deepEqual(stopped, [job.jobId]);
});

void test('a status check reuses the recorded remote job ID and does not start a second job', async () => {
  const calls = [];
  const h = harness(async (job, prompt, _signal, update) => {
    calls.push({ jobId: job.jobId, prompt });
    if (calls.length === 1) {
      update({ jobId: 'remote-job-1', state: 'running' });
      throw Error('status request timed out');
    }
    update({ state: 'running' });
    return '保存済みの仕事の結果';
  });

  assert.equal(h.work.start([cloudVoiceAgents[0]], '最初の入力'), true);
  await until(() => h.jobs()[0]?.state === 'unconfirmed', 'uncertain first response');
  assert.equal(h.jobs()[0].jobId, 'remote-job-1');
  h.work.check(h.jobs()[0].id);
  await until(() => h.jobs()[0]?.state === 'returned', 'result from the existing job');
  assert.deepEqual(calls, [
    { jobId: undefined, prompt: '最初の入力' },
    { jobId: 'remote-job-1', prompt: '' },
  ]);
});

void test('start admission rejection is distinct from a remote job failure', async () => {
  const rejected = harness(async () => { throw Object.assign(Error('同時実行数の上限です。'), { status: 429 }); });
  assert.equal(rejected.work.start([cloudVoiceAgents[0]], '確認済みの短い依頼'), true);
  await until(() => rejected.jobs()[0]?.state === 'rejected', 'admission rejection');
  assert.equal(rejected.jobs()[0].jobId, undefined);

  const failed = harness(async (job, _prompt, _signal, update) => {
    update({ jobId: 'remote-failed-1', state: 'running' });
    update({ jobId: undefined });
    throw Object.assign(Error('Agentの実行に失敗しました。'), { terminal: 'failed' });
  });
  assert.equal(failed.work.start([cloudVoiceAgents[0]], '確認済みの短い依頼'), true);
  await until(() => failed.jobs()[0]?.state === 'failed', 'terminal remote failure');
  assert.equal(failed.jobs()[0].jobId, undefined);
});

void test('recheck distinguishes a still-unknown job from a confirmed failed terminal state', async () => {
  let calls = 0;
  const h = harness(async (job, _prompt, _signal, update) => {
    calls++;
    if (calls === 1) {
      update({ jobId: 'remote-failed-2', state: 'running' });
      throw Error('接続が切れました。');
    }
    assert.equal(job.jobId, 'remote-failed-2');
    update({ jobId: undefined });
    throw Object.assign(Error('Agentの実行に失敗しました。'), { terminal: 'failed' });
  });

  assert.equal(h.work.start([cloudVoiceAgents[0]], '期限を整理して'), true);
  await until(() => h.jobs()[0]?.state === 'unconfirmed', 'unknown job response');
  assert.equal(h.jobs()[0].jobId, 'remote-failed-2');
  h.work.check(h.jobs()[0].id);
  await until(() => h.jobs()[0]?.state === 'failed', 'confirmed failed state');
  assert.equal(calls, 2);
  assert.equal(h.jobs()[0].jobId, undefined, 'terminal jobs no longer offer a recheck');
});

void test('reload reads only valid routing tickets and rechecks the same remote IDs', async () => {
  const saved = [
    { jobId: id(10), model: cloudVoiceAgents[0].model },
    { jobId: id(11), personal: id(12) },
    { jobId: 'invalid-id', model: cloudVoiceAgents[0].model },
    { jobId: id(13), model: 'unlisted-model' },
  ];
  const recovered = readVoiceTickets(JSON.stringify(saved));
  assert.equal(recovered.length, 2);
  assert.deepEqual(recovered.map(row => row.state), ['unconfirmed', 'unconfirmed']);
  assert.equal(recovered[0].jobId, id(10));
  assert.equal(recovered[1].jobId, id(11));

  const calls = [];
  let rows = recovered;
  const work = createVoiceWork(async (job, prompt, _signal, update) => {
    calls.push({ jobId: job.jobId, prompt });
    update({ state: 'running' });
    return '保存済み結果';
  }, async () => ({ state: 'cancelled' }), next => { rows = next; }, recovered);
  work.check(recovered[0].id);
  await until(() => rows.find(row => row.id === recovered[0].id)?.state === 'returned', 'reloaded result');
  assert.deepEqual(calls, [{ jobId: id(10), prompt: '' }]);
});

void test('session ticket serialization never stores the owner prompt or returned text', () => {
  const privatePrompt = '本人の会議メモに含まれる秘密の文章です';
  const rows = [
    { id: 'local-1', agent: localVoiceAgents[0], state: 'returned', request:privatePrompt, text: privatePrompt },
    { id: 'remote-1', agent: cloudVoiceAgents[0], jobId: id(21), state: 'returned', request:privatePrompt, text: privatePrompt },
    { id: 'remote-2', agent: { kind: 'personal', id: id(22), name: '自分用Agent' }, jobId: id(23), state: 'unconfirmed', request:privatePrompt, error: privatePrompt },
    { id: 'remote-3', agent: cloudVoiceAgents[1], jobId: id(24), state: 'failed', request:privatePrompt, text: privatePrompt },
  ];
  const encoded = voiceTickets(rows);
  assert.equal(encoded.includes(privatePrompt), false);
  assert.equal(encoded.includes('ownerScope'), false);
  assert.equal(encoded.includes('remote-1'), false, 'in-memory row IDs are not ticket IDs');
  assert.deepEqual(JSON.parse(encoded), [
    { jobId: id(21), model: cloudVoiceAgents[0].model },
    { jobId: id(23), personal: id(22) },
  ]);
});

void test('personal Agent choices require the current owner and an accepted, side-effect-free Agent', () => {
  const one = id(1), two = id(2), three = id(3);
  const data = { ownerScope: owner, agents: [
    { id: one, name: '文章担当', trial: 'passed' },
    { id: two, name: '未試験', trial: 'untested' },
    { id: three, name: '外部操作あり', trial: 'passed', hands: [{ name: 'send' }] },
  ] };

  assert.deepEqual(personalVoiceAgents(data, owner), [{ kind: 'personal', name: '文章担当', id: one }]);
  assert.deepEqual(personalVoiceAgents(data, 'owner-v1:' + 'b'.repeat(64)), []);
  assert.deepEqual(personalVoiceAgents({ ...data, ownerScope: undefined }, owner), []);
});

void test('on-device extraction returns only matching source lines without adding facts', () => {
  const input = '佐藤さんは12月20日までに見積書を直す。田中さんは会場を予約する。予算は未定。';

  assert.equal(extractVoiceLines('dates', input), '・佐藤さんは12月20日までに見積書を直す');
  assert.equal(extractVoiceLines('actions', input), '・佐藤さんは12月20日までに見積書を直す\n・田中さんは会場を予約する');
  assert.equal(extractVoiceLines('dates', '予算は未定。'), '該当する文が見つかりませんでした。');
});

void test('voice commands distinguish explicit delegation and progress from ordinary conversation', () => {
  assert.deepEqual(voiceCommand('進捗は？'), { type: 'status' });
  assert.deepEqual(voiceCommand('任せた仕事の進捗を教えて'), { type: 'status' });
  assert.deepEqual(voiceCommand('今どこまで進んでる？'), { type: 'status' });
  assert.deepEqual(voiceCommand('今の仕事の状況は？'), { type: 'status' });
  assert.deepEqual(voiceCommand('どうなってる？'), { type: 'status' });
  assert.deepEqual(voiceCommand('エージェントに任せて、議事録から期限を抜き出して'), {
    type: 'review', request: '議事録から期限を抜き出して',
  });
  assert.deepEqual(voiceCommand('エージェントについて説明して'), { type: 'chat' });
  assert.deepEqual(voiceCommand('Agents can help with this'), { type: 'chat' });
});

void test('spoken amendment phrases return reviewed replacement text and leave ordinary chat alone', () => {
  assert.equal(voiceAmendment('やっぱり、金曜までに全員向けの週報を作って。'), '金曜までに全員向けの週報を作って');
  assert.equal(voiceAmendment('さっきの依頼を、金曜までに全員向けの週報を作る内容に変更'), '金曜までに全員向けの週報を作る内容');
  assert.equal(voiceAmendment('今の仕事を見積書の修正に変えて'), '見積書の修正');
  assert.equal(voiceAmendment('違う、見積書の修正を担当して'), '見積書の修正を担当して');
  assert.equal(voiceAmendment('仕事の進捗を教えて'), null);
  assert.equal(voiceAmendment('やっぱり'), null);
  assert.equal(voiceAmendment('やっぱり表にして。'),'表にして');
  assert.equal(voiceAmendment('やっぱり空が好き'),null);
});

void test('amending stops the selected running job first, then starts a new job for the same agent with the full replacement', async () => {
  const calls = [];
  const stopped = [];
  const h = harness((job, prompt, _signal, update) => {
    calls.push({ id:job.id, agent:job.agent, prompt });
    update({jobId:`remote-${calls.length}`,state:'running'});
    return new Promise(() => {});
  }, async job => {
    stopped.push(job.jobId);
    return {state:'cancelled'};
  });
  assert.equal(h.work.start([cloudVoiceAgents[0]], '元の依頼全文'), true);
  await until(() => h.jobs()[0]?.state === 'running', 'original job to run');
  const original = h.jobs()[0];
  assert.equal(original.request, '元の依頼全文');
  assert.equal(h.work.replace(original.id, '変更後の依頼全文をそのまま確認して送る'), true);
  await until(() => h.jobs().length === 2 && h.jobs()[1].state === 'running', 'replacement job to run after stop');
  assert.deepEqual(stopped, ['remote-1']);
  assert.equal(h.jobs()[0].state, 'cancelled');
  assert.notEqual(h.jobs()[1].id, original.id);
  assert.equal(h.jobs()[1].agent, original.agent);
  assert.equal(h.jobs()[1].request, '変更後の依頼全文をそのまま確認して送る');
  assert.deepEqual(calls.map(call => call.prompt), ['元の依頼全文', '変更後の依頼全文をそのまま確認して送る']);
});

void test('amendment never resends after a returned or unconfirmed stop result', async () => {
  const returnedCalls = [];
  const returned = harness((job, prompt, _signal, update) => {
    returnedCalls.push({job,prompt});
    update({jobId:'remote-returned',state:'running'});
    return new Promise(() => {});
  }, async () => ({state:'returned',text:'元の依頼の結果'}));
  assert.equal(returned.work.start([cloudVoiceAgents[0]], '元の依頼全文'), true);
  await until(() => returned.jobs()[0]?.state === 'running', 'original job to run before return race');
  assert.equal(returned.work.replace(returned.jobs()[0].id, '変更後の全文'), true);
  await until(() => returned.jobs()[0]?.state === 'returned', 'returned stop result');
  await tick();
  assert.equal(returnedCalls.length, 1);
  assert.equal(returned.jobs()[0].jobId,'remote-returned');
  assert.match(returned.jobs()[0].error,/新しい依頼は送っていません/u);

  const uncertainCalls = [];
  const uncertain = harness((job, prompt, _signal, update) => {
    uncertainCalls.push({job,prompt});
    update({jobId:'remote-unknown',state:'running'});
    return new Promise(() => {});
  }, async () => { throw Error('停止結果が不明です。'); });
  assert.equal(uncertain.work.start([cloudVoiceAgents[0]], '元の依頼全文'), true);
  await until(() => uncertain.jobs()[0]?.state === 'running', 'second original job to run');
  assert.equal(uncertain.work.replace(uncertain.jobs()[0].id, '変更後の全文'), true);
  await until(() => uncertain.jobs()[0]?.state === 'unconfirmed', 'unknown stop result');
  await tick();
  assert.equal(uncertainCalls.length, 1);
});

void test('finished and unknown jobs cannot be amended into a new submission', async () => {
  const h = harness(async (job, _prompt, _signal, update) => {
    update({jobId:'remote-finished',state:'running'});
    return '完了';
  });
  assert.equal(h.work.start([cloudVoiceAgents[0]], '元の依頼全文'), true);
  await until(() => h.jobs()[0]?.state === 'returned', 'original job to finish');
  assert.equal(h.work.replace(h.jobs()[0].id, '明示的な新規依頼'), false);
  assert.equal(h.jobs().length, 1);
});

void test('amendment keeps the two-cloud-job limit when other jobs already fill the slots', async () => {
  let calls = 0;
  const saved = [
    {id:'target',agent:cloudVoiceAgents[0],jobId:'remote-target',state:'running'},
    {id:'other-1',agent:cloudVoiceAgents[0],jobId:'remote-other-1',state:'running'},
    {id:'other-2',agent:cloudVoiceAgents[1],jobId:'remote-other-2',state:'running'},
  ];
  let rows = saved;
  const work = createVoiceWork(async () => { calls++; return 'unexpected'; }, async () => ({state:'cancelled'}), next => { rows = next; }, saved);
  assert.equal(work.replace('target','確認済みの置換全文'), true);
  await until(() => rows.some(row => row.state === 'rejected'), 'replacement blocked by cloud limit');
  assert.equal(rows.find(row => row.id === 'target').state, 'cancelled');
  assert.match(rows.find(row => row.state === 'rejected').error, /同時実行枠/u);
  assert.equal(calls, 0);
});
