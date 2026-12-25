// 「もう一度試す」を押した時の、画面の側の進め方（W-eve-search-to-build-12。lib/eve-trial-retry-run.ts）。
// 試す回を始めるのは、サーバーが「始めてよい」と言った時の 1 回だけ。合否は、サーバーの返事をそのまま返す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { eveRetrialRun, EVE_RETRIAL_PATH, EVE_RETRIAL_WAIT_MS } from '../lib/eve-trial-retry-run.ts';
import { NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const owner = 'scope-a', agentId = '00000000-0000-4000-8000-000000000001', JOB = '00000000-0000-4000-8000-000000000777';

/** 作り物のサーバー。asks は「もう一度試す」の口の返事の並び。cloud は、クラウドの口の返事を決める。 */
function world({ asks, connect = [{ id: 'c1', state: 'connected' }], start, polls = [], scope = owner } = {}) {
  const calls = []; let clock = 0;
  const reply = (body, status = 200) => new Response(JSON.stringify({ ownerScope: scope, ...body }), { status, headers: { 'Content-Type': 'application/json' } });
  const next = list => (list.length > 1 ? list.shift() : list[0]);
  const fetcher = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method ?? 'GET', body, headers: init.headers ?? {} });
    if (url === EVE_RETRIAL_PATH) { const r = next(asks); return reply(r.body ?? r, r.status); }
    if (body?.action === 'connect') return reply({ connection: next(connect) });
    if (body?.action === 'start') { const r = start ?? { job: { id: body.jobId, state: 'running' } }; return reply(r.body ?? r, r.status); }
    if (!body && new URL(url, 'https://noah.test').searchParams.get('jobId')) return reply({ job: next(polls) });
    if (!body) return reply({ connection: next(connect) });
    throw Error('想定しない通信 ' + url);
  };
  const run = () => eveRetrialRun({ owner, agentId, prompt: '入力例', signal: new AbortController().signal, fetcher, pause: async ms => { clock += ms; }, now: () => clock, newId: () => 'new-connection-id' });
  return { calls, run, starts: () => calls.filter(c => c.body?.action === 'start'), asksMade: () => calls.filter(c => c.url === EVE_RETRIAL_PATH), connects: () => calls.filter(c => c.body?.action === 'connect') };
}

void test('「始めてよい」と言われたら、その番号で 1 回だけ始め、終わった結果をサーバーに見てもらう', async () => {
  const w = world({ asks: [{ state: 'start', jobId: JOB }, { state: 'passed' }], polls: [{ id: JOB, state: 'running' }, { id: JOB, state: 'returned' }] });
  assert.deepEqual((await w.run()).state, 'passed');
  assert.equal(w.starts().length, 1);
  assert.deepEqual(w.starts()[0].body, { projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: agentId, action: 'start', connectionId: 'c1', jobId: JOB, prompt: '入力例', confirm: true }, 'サーバーが決めた番号で、今あるクラウドの口から始める（クラウドの枠に数えられる）');
  assert.deepEqual(w.asksMade().map(c => c.body), [{ id: agentId, confirm: true }, { id: agentId, jobId: JOB, confirm: true }]);
  assert.ok(w.calls.filter(c => c.method === 'POST').every(c => c.headers[OWNER_SCOPE_HEADER] === owner));
  assert.ok(w.calls.every(c => !c.url.includes('入力例')), 'URL に文を載せない');
});

void test('「動いている」と言われたら、始めずに、同じ番号を待つ（2 つ目の画面）', async () => {
  const w = world({ asks: [{ state: 'running', jobId: JOB }, { state: 'failed', jobId: JOB, missing: [{ kind: 'include', word: '期限' }] }], polls: [{ id: JOB, state: 'running' }, { id: JOB, state: 'returned' }] });
  const result = await w.run();
  assert.equal(result.state, 'failed'); assert.deepEqual(result.missing, [{ kind: 'include', word: '期限' }]);
  assert.equal(w.starts().length, 0); assert.equal(w.connects().length, 0);
});

void test('もう通っている・確かめられない条件の時は、クラウドを呼ばない', async () => {
  for (const state of ['passed', 'unreadable']) {
    const w = world({ asks: [{ state }] });
    assert.equal((await w.run()).state, state);
    assert.equal(w.calls.length, 1);
  }
});

void test('クラウドが止まっている時は、理由を出す。印を替える求めは送らない', async () => {
  // つなぐ所で止まった時。
  const down = world({ asks: [{ state: 'start', jobId: JOB }], connect: [{ id: 'c1', state: 'failed' }] });
  await assert.rejects(down.run(), /試運転の接続を確認してください/u);
  assert.equal(down.starts().length, 0); assert.equal(down.asksMade().length, 1);
  // 始める所で断られた時（枠が埋まっている）。仕事の記録に残った理由を、サーバーの読みで返す。
  const full = world({ asks: [{ state: 'start', jobId: JOB }, { state: 'stopped', jobId: JOB, error: '今日のあなたの無料のクラウドの枠を使い切りました。' }], start: { status: 429, body: { error: 'クラウドの利用枠が埋まっています。' } } });
  assert.deepEqual(await full.run(), { state: 'stopped', jobId: JOB, missing: undefined, error: '今日のあなたの無料のクラウドの枠を使い切りました。' });
  assert.equal(full.starts().length, 1);
  // 記録が無い時は、断られた理由をそのまま出す。
  const lost = world({ asks: [{ state: 'start', jobId: JOB }, { status: 404, body: { error: '試した記録が見つかりません。もう一度試してください。' } }], start: { status: 503, body: { error: 'Eveの相談用の無料クラウドを現在利用できません。' } } });
  await assert.rejects(lost.run(), /無料クラウドを現在利用できません/u);
  // 最初の問いが落ちた時。
  const gone = world({ asks: [{ status: 503, body: { error: '試した結果を確かめられませんでした。もう一度試してください。' } }] });
  await assert.rejects(gone.run(), /確かめられませんでした/u);
  assert.equal(gone.calls.length, 1);
});

void test('待つ長さを過ぎたら「まだ動いている」と返す。回は止めない・始め直さない', async () => {
  const w = world({ asks: [{ state: 'start', jobId: JOB }], polls: [{ id: JOB, state: 'running' }] });
  assert.deepEqual(await w.run(), { state: 'running', jobId: JOB });
  assert.equal(w.starts().length, 1); assert.equal(w.asksMade().length, 1);
  assert.ok(w.calls.length < EVE_RETRIAL_WAIT_MS / 1000, '決まった間隔で読む');
  // つながるのを待つ間に過ぎた時は、始めていない。
  const slow = world({ asks: [{ state: 'start', jobId: JOB }], connect: [{ id: 'c1', state: 'preparing' }] });
  assert.deepEqual(await slow.run(), { state: 'running', jobId: JOB });
  assert.equal(slow.starts().length, 0);
});

void test('返事の本人が違う時・形の違う返事は、誤りにする', async () => {
  await assert.rejects(world({ asks: [{ state: 'start', jobId: JOB }], scope: 'scope-b' }).run(), /利用者が変わりました/u);
  await assert.rejects(world({ asks: [{ state: 'done' }] }).run(), /確かめられませんでした/u);
  await assert.rejects(world({ asks: [{ state: 'start' }] }).run(), /確かめられませんでした/u);
});
