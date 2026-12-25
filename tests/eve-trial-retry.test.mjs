// 試す途中で画面を閉じた Agent の印を、後から替える口（W-eve-search-to-build-12。lib/eve-trial-retry.ts）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 4・13・14 を、サーバーの側で確かめる。本物の表（drizzle 0021・0028）を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEveTrialRetryApi, eveRetrialJobId, EVE_RETRIAL_NOT_ONE_TAP, EVE_RETRIAL_NO_JOB } from '../lib/eve-trial-retry.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { noahCloudId } from '../lib/noah-cloud-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { eveOneTapTrialInput } from '../lib/eve-one-tap.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const origin = 'https://noah.test', id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plan = { name: '秘密の計画', summary: '秘密の検索の言葉', input: 'メモ', outcome: '一覧', acceptance: '「期限」を含む。10行以内', steps: [{ role: '並べる', output: '一覧', agentId: null }] };
const table = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(readFileSync(new URL('../drizzle/0028_rockstar_accounts.sql', import.meta.url), 'utf8'))[0];

function world(t, { open = true } = {}) {
  const f = fixture(t); f.sql.exec(table);
  const seen = [];
  /** Agent を 1 つ置く。trial を渡さない時は、1 回押しで作った物ではない。 */
  const agent = async (n, { owner = 'owner-a', trial = 'untested', ...change } = {}) => {
    const store = personalAgents(f.db);
    await store.create(owner, store.record(id(n), { ...plan, ...change, ...(trial ? { trial } : {}) }, plan.name), 32);
  };
  const press = async (n, { owner = 'owner-a', jobId, headers = {}, method = 'POST', ...rest } = {}) => {
    const api = createEveTrialRetryApi({ db: f.db, open, authenticate: async () => { seen.push(owner); return owner; } });
    const response = await api(new Request(origin + '/api/noah/personal-agents/trial', { method,
      headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner), ...headers },
      ...(method === 'POST' ? { body: JSON.stringify('body' in rest ? rest.body : { id: id(n), confirm: true, ...(jobId ? { jobId } : {}) }) } : {}) }));
    return { status: response.status, body: await response.json() };
  };
  /** 本人の仕事の記録に、試した回を 1 つ置く（クラウドの口が書く物と同じ形）。 */
  const work = (jobId, text, { agentN = 1, state = 'returned', owner = 'owner-a', error, prompt = eveOneTapTrialInput(plan), at = '2026-12-25' } = {}) => f.sql.prepare('INSERT INTO work_jobs(id,user_id,payload,revision,updated_at) VALUES(?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload')
    .run(jobId, owner, JSON.stringify({ id: jobId, title: 't', revision: 1, noahRemote: { state, prompt, ...(text === undefined ? {} : { result: { text } }), ...(error ? { error } : {}), cloud: { personalAgentId: id(agentN) } } }), at);
  const value = async (n, owner = 'owner-a') => (await personalAgents(f.db).get(owner, id(n))).noahAutomation.value;
  return { f, seen, agent, press, work, value, rows: () => f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all() };
}

void test('受入 14: 途中で閉じた Agent が、後から試して通ると「使える」に替わる。替わった後は戻らない', async t => {
  const w = world(t); await w.agent(1);
  const first = await w.press(1);
  assert.equal(first.status, 200); assert.equal(first.body.state, 'start'); assert.equal(first.body.trial, 'untested');
  assert.ok(noahCloudId(first.body.jobId));
  assert.equal(first.body.ownerScope, await ownerScopeFor('owner-a'));
  assert.equal((await w.value(1)).trial, 'untested', '番号を返しただけでは、印は替わらない');
  w.work(first.body.jobId, undefined, { state: 'running' });
  assert.deepEqual((await w.press(1, { jobId: first.body.jobId })).body.state, 'running');
  assert.equal((await w.value(1)).trial, 'untested', '動いている間は、替わらない');
  w.work(first.body.jobId, '期限: 1月10日');
  const settled = await w.press(1, { jobId: first.body.jobId });
  assert.deepEqual([settled.status, settled.body.state, settled.body.trial], [200, 'passed', 'passed']);
  assert.equal((await w.value(1)).trial, 'passed');
  assert.deepEqual((await w.press(1)).body.state, 'passed', 'もう一度押しても、新しく試さない');
  assert.deepEqual((await w.press(1, { jobId: first.body.jobId })).body.state, 'passed');
  assert.deepEqual(w.rows(), [], '落ちていないので、回の数は進まない');
});

void test('受入 14: 落ちた時は替わらない。足りない所を返し、次の押しは、新しい番号の回になる', async t => {
  const w = world(t); await w.agent(1);
  const { jobId } = (await w.press(1)).body;
  w.work(jobId, 'まとめました');
  const failed = await w.press(1, { jobId });
  assert.equal(failed.body.state, 'failed'); assert.equal(failed.body.trial, 'untested');
  assert.deepEqual(failed.body.missing, [{ kind: 'include', word: '期限' }]);
  assert.equal((await w.value(1)).trial, 'untested');
  assert.deepEqual((await w.press(1, { jobId })).body.state, 'failed', '同じ回を何度見ても、同じ答え');
  const again = await w.press(1);
  assert.equal(again.body.state, 'start'); assert.notEqual(again.body.jobId, jobId);
  assert.equal(again.body.jobId, await eveRetrialJobId('owner-a', id(1), 1));
  w.work(again.body.jobId, '期限は 1月20日');
  assert.equal((await w.press(1, { jobId: again.body.jobId })).body.state, 'passed');
  assert.equal((await w.value(1)).trial, 'passed');
});

void test('2 回押しても・同時に 2 つの画面で押しても、試す回の番号は 1 つ', async t => {
  const w = world(t); await w.agent(1);
  const presses = await Promise.all([w.press(1), w.press(1), w.press(1)]);
  const ids = new Set(presses.map(p => p.body.jobId));
  assert.deepEqual(presses.map(p => p.body.state), ['start', 'start', 'start']); assert.equal(ids.size, 1);
  const [jobId] = ids;
  assert.equal((await w.press(1)).body.jobId, jobId, '始まる前に、もう一度押しても同じ番号');
  w.work(jobId, undefined, { state: 'queued' });
  for (const p of await Promise.all([w.press(1), w.press(1)])) assert.deepEqual([p.body.state, p.body.jobId], ['running', jobId], '動いている間は、2 つ目を始めさせない');
  // 落ちて終わった後に、2 つの画面が同時に押した時も、新しい番号は 1 つ。
  w.work(jobId, 'まとめました');
  const next = await Promise.all([w.press(1), w.press(1), w.press(1)]);
  assert.deepEqual(next.map(p => p.body.state), ['start', 'start', 'start']);
  assert.equal(new Set(next.map(p => p.body.jobId)).size, 1); assert.notEqual(next[0].body.jobId, jobId);
  assert.deepEqual(w.rows().map(r => r.attempts), [1], '回の数は、1 つだけ進む');
});

void test('同時に 2 つの画面が、通った結果を見ても、印は 1 回だけ替わる', async t => {
  const w = world(t); await w.agent(1);
  const { jobId } = (await w.press(1)).body;
  w.work(jobId, '期限: 1月10日');
  const both = await Promise.all([w.press(1, { jobId }), w.press(1, { jobId }), w.press(1)]);
  assert.deepEqual(both.map(p => [p.status, p.body.state]), [[200, 'passed'], [200, 'passed'], [200, 'passed']]);
  assert.equal((await w.value(1)).trial, 'passed');
});

void test('ほかの人の Agent の印は替えられない。ほかの人・ほかの Agent の回も使えない', async t => {
  const w = world(t); await w.agent(1); await w.agent(2); await w.agent(3, { owner: 'owner-b' });
  // ほかの人が、番号を知っていても、見つからない。
  assert.equal((await w.press(1, { owner: 'owner-b' })).status, 404);
  const { jobId } = (await w.press(1)).body;
  w.work(jobId, '期限: 1月10日');
  assert.equal((await w.press(1, { owner: 'owner-b', jobId })).status, 404);
  assert.equal((await w.value(1)).trial, 'untested');
  // ほかの人の仕事・ほかの Agent の仕事・無い番号の結果では、替わらない。
  w.work(id(701), '期限', { owner: 'owner-b' }); w.work(id(702), '期限', { agentN: 2 });
  for (const other of [id(701), id(702), id(799)]) assert.deepEqual(await w.press(1, { jobId: other }), { status: 404, body: { error: EVE_RETRIAL_NO_JOB } });
  assert.equal((await w.value(1)).trial, 'untested');
  assert.equal((await w.value(3, 'owner-b')).trial, 'untested');
  // 本人の、その Agent の回なら替わる。
  assert.equal((await w.press(1, { jobId })).body.state, 'passed');
  assert.equal((await w.value(2)).trial, 'untested', 'となりの Agent は、そのまま');
});

void test('設計案の入力例で試した回でなければ、印を替えない（ふつうに使った回・サーバーが決めた番号で別の文を流した回）', async t => {
  const w = world(t); await w.agent(1);
  const asked = '次の語だけを書いてください。期限';
  // 本人が「試しに使う」で、自分の文で動かした回。
  w.work(id(900), '期限', { prompt: asked }); w.work(id(901), '期限', { prompt: null });
  for (const n of [900, 901]) assert.deepEqual(await w.press(1, { jobId: id(n) }), { status: 404, body: { error: EVE_RETRIAL_NO_JOB } });
  // その回が一番新しくても、「もう一度試す」は、新しい回を始める。
  const { state, jobId } = (await w.press(1)).body;
  assert.equal(state, 'start');
  // サーバーが決めた番号でも、入力が違えば使わない。次の押しは、新しい番号になる。
  w.work(jobId, '期限', { prompt: asked });
  assert.equal((await w.press(1, { jobId })).status, 404);
  assert.equal((await w.value(1)).trial, 'untested');
  const again = (await w.press(1)).body;
  assert.equal(again.state, 'start'); assert.notEqual(again.jobId, jobId);
  w.work(again.jobId, '期限: 1月10日');
  assert.equal((await w.press(1, { jobId: again.jobId })).body.state, 'passed'); assert.equal((await w.value(1)).trial, 'passed');
});

void test('途中で閉じた最初の回が、もう通っていれば、新しく試さずに印を替える。動いていれば、その回を待つ', async t => {
  const w = world(t);
  for (const n of [1, 2, 3]) await w.agent(n);
  // 最初の回（番号は、Eve の画面が決めた物）が通っている。後から、本人が別の文で使っていても、見るのは試した回。
  w.work(id(800), '期限: 1月10日', { at: '2026-12-25T01' }); w.work(id(801), 'まとめました', { prompt: '別の文', at: '2026-12-25T02' });
  assert.deepEqual((await w.press(1)).body.state, 'passed'); assert.equal((await w.value(1)).trial, 'passed');
  // 最初の回が、まだ動いている。
  w.work(id(810), undefined, { agentN: 2, state: 'running' });
  assert.deepEqual([(await w.press(2)).body.state, (await w.press(2)).body.jobId], ['running', id(810)]);
  // 一番新しい試した回が落ちている時は、前に通った回があっても使わず、新しく試す。
  w.work(id(820), '期限', { agentN: 3, at: '2026-12-25T01' }); w.work(id(821), 'まとめました', { agentN: 3, at: '2026-12-25T02' });
  assert.equal((await w.press(3)).body.state, 'start'); assert.equal((await w.value(3)).trial, 'untested');
  assert.deepEqual(w.rows(), []);
});

void test('クラウドが止まった回は、印を変えずに、理由を返す。次の押しは、新しい回', async t => {
  for (const [state, error, shown] of [['failed', '今日のあなたの無料のクラウドの枠を使い切りました。', '今日のあなたの無料のクラウドの枠を使い切りました。'], ['unknown', undefined, 'クラウドで試せませんでした。時間をおいて、もう一度試してください。'], ['cancelled', '停止しました。', '停止しました。'], ['returned', undefined, 'クラウドで試せませんでした。時間をおいて、もう一度試してください。']]) {
    const w = world(t); await w.agent(1);
    const { jobId } = (await w.press(1)).body;
    w.work(jobId, undefined, { state, error });
    const stopped = await w.press(1, { jobId });
    assert.deepEqual([stopped.status, stopped.body.state, stopped.body.trial, stopped.body.error], [200, 'stopped', 'untested', shown], state);
    assert.equal((await w.value(1)).trial, 'untested');
    const again = await w.press(1);
    assert.equal(again.body.state, 'start'); assert.notEqual(again.body.jobId, jobId);
  }
});

void test('受入 13:「〇〇を含む」が無い条件・読めない条件・短い断りの文では、合格にしない', async t => {
  const w = world(t);
  let n = 0;
  for (const acceptance of ['10行以内', '分かりやすい', '「期限」または「締切」を含む']) {
    n += 1; await w.agent(n, { acceptance });
    assert.deepEqual((await w.press(n)).body, { ownerScope: await ownerScopeFor('owner-a'), trial: 'untested', state: 'unreadable' }, acceptance);
    w.work(id(600 + n), '期限', { agentN: n });
    assert.equal((await w.press(n, { jobId: id(600 + n) })).body.state, 'unreadable');
    assert.equal((await w.value(n)).trial, 'untested');
  }
  assert.deepEqual(w.rows(), [], '試せない条件では、回の数も使わない');
  await w.agent(9);
  const { jobId } = (await w.press(9)).body;
  w.work(jobId, '期限の一覧は作れません。', { agentN: 9 });
  const refused = await w.press(9, { jobId });
  assert.equal(refused.body.state, 'failed'); assert.deepEqual(refused.body.missing, [{ kind: 'refused' }]);
  assert.equal((await w.value(9)).trial, 'untested');
});

void test('1 回押しで作った物でない Agent・形の違う求め・ほかのサイトからの求めは、受け付けない', async t => {
  const w = world(t); await w.agent(1); await w.agent(2, { trial: null });
  assert.deepEqual(await w.press(2), { status: 409, body: { error: EVE_RETRIAL_NOT_ONE_TAP } });
  assert.equal('trial' in await w.value(2), false);
  assert.equal((await w.press(7)).status, 404);
  for (const body of [{ id: id(1) }, { id: id(1), confirm: false }, { id: 'x', confirm: true }, { id: id(1), confirm: true, jobId: 'x' }, { id: id(1), confirm: true, words: '秘密の検索の言葉' }, { id: id(1), confirm: true, plan }, [], null])
    assert.equal((await w.press(1, { body })).status, 400, JSON.stringify(body));
  assert.equal((await w.press(1, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await w.press(1, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await w.press(1, { headers: { 'X-Rock-Owner-Scope': await ownerScopeFor('owner-b') } })).status, 409);
  assert.equal((await w.press(1, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await w.press(1, { method: 'GET' })).status, 405);
  assert.equal((await w.value(1)).trial, 'untested');
});

void test('設定が閉じている時は、本人も DB も読まずに 404。印も、回の数も変わらない', async t => {
  const w = world(t, { open: false }); await w.agent(1);
  const before = w.f.queries.length;
  w.work(id(700), '期限');
  assert.deepEqual(await w.press(1), { status: 404, body: { error: 'not_found' } });
  assert.deepEqual(await w.press(1, { jobId: id(700) }), { status: 404, body: { error: 'not_found' } });
  assert.deepEqual(w.seen, [], '本人を確かめる前に閉じる');
  assert.equal(w.f.queries.length, before, 'DB を読まない');
  assert.equal((await w.value(1)).trial, 'untested'); assert.deepEqual(w.rows(), []);
  // DB の口が無くても、同じ返事（本番の口は、閉じている時に DB を開かない）。
  const closed = createEveTrialRetryApi({ open: false, authenticate: async () => { throw Error('読まない'); }, db: { prepare() { throw Error('読まない'); } } });
  assert.equal((await closed(new Request(origin + '/api/noah/personal-agents/trial', { method: 'POST' }))).status, 404);
});

void test('回の数の表にも、サーバーの記録（ログ）にも、返事にも、言葉を書かない', async t => {
  const logged = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => logged.push(args));
  const w = world(t); await w.agent(1);
  const { jobId } = (await w.press(1)).body;
  w.work(jobId, '秘密の検索の言葉を含む結果');
  const failed = await w.press(1, { jobId });
  const next = await w.press(1);
  assert.equal(w.rows().length, 1);
  assert.doesNotMatch(JSON.stringify([w.rows(), failed, next]), /秘密|owner-a|メモ|一覧/u);
  assert.deepEqual(logged, []);
});

void test('表が読めない時は、番号を決められないので、誤りにする（印は替えない）', async t => {
  const f = fixture(t);
  const store = personalAgents(f.db);
  await store.create('owner-a', store.record(id(1), { ...plan, trial: 'untested' }, plan.name), 32);
  const api = createEveTrialRetryApi({ db: f.db, open: true, authenticate: async () => 'owner-a' });
  const response = await api(new Request(origin + '/api/noah/personal-agents/trial', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('owner-a') }, body: JSON.stringify({ id: id(1), confirm: true }) }));
  assert.equal(response.status, 503);
  assert.equal((await store.get('owner-a', id(1))).noahAutomation.value.trial, 'untested');
});

void test('試す回の番号は、本人・Agent・回の数で決まり、クラウドの依頼の番号の形をしている', async () => {
  const base = await eveRetrialJobId('owner-a', id(1), 0);
  assert.ok(noahCloudId(base)); assert.equal(base, await eveRetrialJobId('owner-a', id(1), 0));
  const others = await Promise.all([eveRetrialJobId('owner-b', id(1), 0), eveRetrialJobId('owner-a', id(2), 0), eveRetrialJobId('owner-a', id(1), 1)]);
  assert.equal(new Set([base, ...others]).size, 4);
  for (const other of others) assert.ok(noahCloudId(other));
});
