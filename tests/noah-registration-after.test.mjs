// 登録の後をつなぐ（R-noah-registration-agent-09、W-noah-registration-agent-8）。手元の記憶の中の D1・本物の登録の入口・本物の門と、偽の相手だけで確かめる。外へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { handsFixture, reply, handLine, OWNER, AGENT, AGENT2, NOW, MIN, HOUR, DAY } from './fixtures/noah/hands.mjs';
import { createRegistrationExecutor } from '../lib/noah-hands-executors.ts';
import { createNoahRegistrationApi } from '../lib/noah-registration.ts';
import { createRegistrationAfter, createRegistrationAfterStore, ownerVenueStates, registrationAttemptId, registrationNext, venueReadyKey } from '../lib/noah-registration-after.ts';
import { sha256 } from '../lib/noah-hands.ts';
import { canonicalJson, sha256Hex } from '../lib/noah-connect-requirements.ts';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';

const ORIGIN = 'https://noah.test';
const provider = (id) => ({
  id, name: id, agentIds: ['agent-one'], revision: 1, providerOrigin: `https://${id}.example.com`, verificationUrl: `https://${id}.example.com/verify`, termsUrl: `https://${id}.example.com/terms`,
  termsVersion: 'v1', executorName: '偽の登録', executorUrl: 'https://registration.example.com/run', executorOrigin: 'https://registration.example.com',
  fields: [{ key: 'email', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 200 }],
});
const PROVIDERS = ['agentboard', 'coconala', 'crowdworks'].map(provider);
const MANDATE = { destinations: PROVIDERS.map((p) => p.id) };
const start = (destination) => handLine('registration.start', { destination, level: 'contact' });

/** sites: 相手の返事（登録先 → 状態か、状態を返す関数）。 */
function fixture(t, sites = {}, { parts = true } = {}) {
  const setting = { owner: 'none' };
  const f = handsFixture(t, { rule: () => 'allowed', destination: (_hand, id) => (PROVIDERS.some((p) => p.id === id) ? { level: 'contact' } : null), ownerSetting: async () => setting.owner,
    executors: { 'registration.start': (ctx, args) => runnerDeps.executors['registration.start'](ctx, args) } });
  f.sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)');
  const sent = [], asked = [];
  const answer = async (id, kind, jobId) => { const v = sites[id] ?? 'completed'; return typeof v === 'function' ? v(kind, jobId) : v; };
  const api = createNoahRegistrationApi({
    db: f.db, providers: PROVIDERS, token: 'synthetic-only-test-token-'.repeat(2), now: f.time,
    resolveProfile: async () => ({ values: { email: 'synthetic@example.test' }, documents: {}, beforeSend: async () => {} }),
    executor: async (_request, p) => async (jobId, values) => { (values ? sent : asked).push({ id: p.id, jobId, at: f.time() }); return answer(p.id, values ? 'register' : 'status', jobId); },
  });
  const key = (owner, id) => sha256(`${owner}:${id}`);
  const call = async (owner, body) => {
    const r = await api(new Request(`${ORIGIN}/api/noah/registration`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Noah-Registration-Key': await key(owner, body.id) }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  // 上の土台の時計と置き場所を使う（呼ばれるのは、組み立てた後）。
  const runnerDeps = {
    open: true, store: f.handsStore, now: f.time, uuid: f.uuid, rule: () => 'allowed', log: () => {},
    destination: (_hand, id) => (PROVIDERS.some((p) => p.id === id) ? { level: 'contact' } : null),
    ownerSetting: async () => setting.owner, registration: async () => ({ attached: true, missing: [] }),
    executors: { 'registration.start': createRegistrationExecutor({ providers: PROVIDERS, start: call, profile: async () => ({ revision: 1, documentIds: [] }) }) },
  };
  const check = async (owner, id) => { await api(new Request(`${ORIGIN}/api/noah/registration?job=${id}`, { headers: { 'X-Noah-Registration-Key': await key(owner, id) } })); };
  const after = createRegistrationAfter({
    db: f.db, now: f.time, uuid: f.uuid, engine: f.engine, log: () => {},
    agents: { async get(owner, id) { return f.agents.get(`${owner}:${id}`) ?? null; } }, ...(parts ? { parts: { runner: runnerDeps, check } } : {}),
  });
  const ready = (id) => f.count('noah_standing_events', 'event_key = ?', venueReadyKey(id));
  const told = (code) => f.count('noah_standing_messages', 'code = ?', code);
  /** 毎分の合図を、n 分ぶん進める。 */
  const minutes = async (n) => { for (let i = 0; i < n; i += 1) { f.advance(MIN); await after.sweep(); } };
  const sentTo = (id) => sent.filter((s) => s.id === id).length;
  return { ...f, after, sent, asked, sites, setting, ready, told, minutes, sentTo };
}

void test('登録が済むと、売り場が使えるになり、探す仕事が 1 回だけ起きる（2 回・同時に知らせても 1 回）', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree(MANDATE);
  assert.deepEqual(await ownerVenueStates(f.db, OWNER, f.time()), {});
  await f.round(reply(start('agentboard')));
  assert.equal(f.sentTo('agentboard'), 1);
  assert.deepEqual(await ownerVenueStates(f.db, OWNER, f.time()), { agentboard: 'usable' });
  assert.deepEqual(await ownerVenueStates(f.db, 'someone-else', f.time()), {});
  const runs = f.rt.starts.length;
  await Promise.all([f.after.sweep(), f.after.sweep()]);
  await f.after.sweep();
  assert.equal(f.ready('agentboard'), 1);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, runs + 1);
  const woken = f.context().wokenBy.filter((w) => w.text?.includes('venue_ready'));
  assert.equal(woken.length, 1);
  assert.equal(JSON.parse(woken[0].text).venue, 'agentboard');
  f.rt.jobs.set(f.rt.starts.at(-1).runId, { state: 'returned', text: reply('say: no') });
  await f.engine.tick();
  await f.minutes(5); await f.engine.tick();
  assert.equal(f.rt.starts.length, runs + 1);
  assert.equal(f.ready('agentboard'), 1);
  assert.equal(f.told('venue:check'), 0);
});

void test('同じ売り場への 2 回目と、同時の 2 つ: 登録は 1 件', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('agentboard'), start('agentboard')));
  await f.round(reply(start('agentboard')));
  assert.equal(f.sentTo('agentboard'), 1);
  // 同時に 2 つ: 別の 2 つの Agent から。
  const g = fixture(t);
  await g.entrust(); await g.entrust({ agentId: AGENT2 });
  await g.agree(MANDATE); await g.agree({ ...MANDATE, agentId: AGENT2 });
  const runs = ['00000000-0000-4000-8000-00000000aaa1', '00000000-0000-4000-8000-00000000aaa2'];
  g.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?').run(runs[0], NOW, AGENT);
  g.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE agent_id = ?').run(runs[1], NOW, AGENT2);
  const uses = [{ hand: 'registration.start', args: { destination: 'coconala', level: 'contact' } }];
  await Promise.all([AGENT, AGENT2].map((agentId, i) => g.runner.act({ ownerId: OWNER, agentId, runId: runs[i], plan: g.agents.get(`${OWNER}:${agentId}`).plan, uses })));
  assert.equal(g.sentTo('coconala'), 1);
  assert.equal(g.count('work_jobs'), 1);
  await g.after.sweep(); await g.after.sweep();
  assert.equal(g.ready('coconala'), 1);
});

void test('結果が分からない: 送り直しは 0、知らせは 1 回。尋ねるのは 1 分・5 分・30 分の 3 回まで', async (t) => {
  const f = fixture(t, { coconala: 'unknown' });
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('coconala')));
  await f.after.sweep();
  assert.equal(f.told('venue:check'), 1);
  assert.deepEqual(await ownerVenueStates(f.db, OWNER, f.time()), { 'coconala-requests': 'check' });
  await f.minutes(120);
  assert.equal(f.sentTo('coconala'), 1);
  assert.deepEqual(f.asked.map((a) => (a.at - NOW) / MIN), [1, 6, 36]);
  f.advance(2 * DAY); await f.minutes(3);
  assert.equal(f.told('venue:check'), 1);
  assert.equal(f.sentTo('coconala'), 1);
  assert.equal(f.ready('coconala'), 0);
});

void test('尋ねたら済んでいた: 送り直さずに、使えるになる。本人の画面で後から済んだ時も同じ', async (t) => {
  const f = fixture(t, { coconala: (kind) => (kind === 'register' ? 'unknown' : 'completed') });
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('coconala')));
  await f.minutes(2);
  assert.equal(f.sentTo('coconala'), 1);
  assert.equal(f.ready('coconala'), 1);
  // 部品が無い間も、済んだ印は拾う。
  const g = fixture(t, { coconala: 'needs_user' }, { parts: false });
  await g.entrust(); await g.agree(MANDATE);
  await g.round(reply(start('coconala')));
  await g.minutes(3);
  assert.equal(g.ready('coconala'), 0);
  assert.equal(g.asked.length, 0);
  assert.deepEqual(await ownerVenueStates(g.db, OWNER, g.time()), { 'coconala-requests': 'registering' });
  g.sql.exec("UPDATE work_jobs SET payload = json_set(payload, '$.noahRegistration.state', 'completed')");
  g.advance(4 * DAY); await g.after.sweep();
  assert.equal(g.ready('coconala'), 1);
});

void test('相手が止まっている: 1 分・5 分とあけ、3 回の失敗でその売り場だけ休む。ほかの売り場は進む', async (t) => {
  let clock = () => NOW;
  const f = fixture(t, { coconala: () => ({ state: 'failed', retryAt: clock() + 1000 }) });
  clock = f.time;
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('coconala'), start('agentboard')));
  await Promise.all([f.after.sweep(), f.after.sweep()]);
  assert.equal(f.ready('agentboard'), 1);
  for (let i = 0; i < 120; i += 1) { f.advance(MIN); await Promise.all([f.after.sweep(), f.after.sweep()]); } // 同時に 2 つの合図でも、1 回ずつ
  assert.deepEqual(f.sent.filter((s) => s.id === 'coconala').map((s) => (s.at - NOW) / MIN), [0, 1, 6]);
  assert.deepEqual(f.rows('noah_hand_brakes').map((b) => b.scope), [`pair:${OWNER}:coconala`]);
  assert.equal(f.told('hands:brake'), 1);
  assert.equal((await ownerVenueStates(f.db, OWNER, f.time()))['coconala-requests'], 'resting');
  // 休んでいる売り場があっても、別の売り場への新しい登録は通る。
  await f.round(reply(start('crowdworks')));
  await f.after.sweep();
  assert.equal(f.ready('crowdworks'), 1);
  // 運営が休みを外しても、同じ登録でまた休ませない・勝手に頼み直さない。
  await f.handsStore.clearBrake(`pair:${OWNER}:coconala`, f.time());
  await f.minutes(60);
  assert.equal(f.sentTo('coconala'), 3);
  assert.equal(f.rows('noah_hand_brakes', 'cleared_at IS NULL').length, 0);
});

void test('相手が決めた時刻までは頼み直さない。次の回で受けたら、使えるになる', async (t) => {
  let n = 0;
  const f = fixture(t, { coconala: () => ((n += 1) === 1 ? { state: 'failed', retryAt: NOW + HOUR } : 'completed') });
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('coconala')));
  await f.minutes(59);
  assert.equal(f.sentTo('coconala'), 1);
  await f.minutes(2);
  assert.equal(f.sentTo('coconala'), 2);
  assert.equal(f.ready('coconala'), 1);
});

void test('断られた登録（後での時刻が無い）は、頼み直さない', async (t) => {
  const f = fixture(t, { coconala: 'failed' });
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('coconala')));
  await f.minutes(60);
  assert.equal(f.sentTo('coconala'), 1);
  assert.equal(f.asked.length, 0);
  assert.equal(f.told('venue:check') + f.told('hands:brake'), 0);
});

void test('頼み直しも、門を通る: 委任状を止めた・設計を変えた・本人が任せない・全体のブレーキの後は 0', async (t) => {
  const stops = {
    revoked: (f) => f.handsStore.revoke(OWNER, AGENT, f.time()),
    design: (f) => { const a = f.agents.get(`${OWNER}:${AGENT}`); f.agents.set(`${OWNER}:${AGENT}`, { ...a, plan: { ...a.plan, name: '別の鳩' } }); },
    deny: (f) => { f.setting.owner = 'deny'; },
    confirm: (f) => { f.setting.owner = 'confirm'; },
    brake: (f) => f.handsStore.setBrake({ id: f.uuid(), scope: 'all', reason: 'test', setBy: 'operator', now: f.time() }),
  };
  for (const [name, stop] of Object.entries(stops)) {
    const f = fixture(t, { coconala: { state: 'failed', retryAt: NOW + 1000 } });
    await f.entrust(); await f.agree(MANDATE);
    await f.round(reply(start('coconala')));
    await stop(f);
    await f.minutes(10);
    assert.equal(f.sentTo('coconala'), 1, name);
  }
});

void test('月の上限: 2 つ目の売り場は止まる。頼み直しは、同じ 1 件として数える', async (t) => {
  const f = fixture(t, { coconala: { state: 'failed', retryAt: NOW + 1000 } });
  await f.entrust(); await f.agree({ ...MANDATE, signupsPerMonth: 1 });
  await f.round(reply(start('coconala'), start('agentboard')));
  assert.equal(f.sentTo('agentboard'), 0);
  assert.equal(f.rows('noah_hand_calls', "destination = 'agentboard'")[0].reason, 'cap');
  await f.minutes(1);
  assert.equal(f.sentTo('coconala'), 2);
  await f.round(reply(start('agentboard')));
  assert.equal(f.sentTo('agentboard'), 0);
});

void test('止めている Agent には、続け直した時に 1 回届く', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree(MANDATE);
  await f.round(reply(start('agentboard')));
  await f.store.systemState(OWNER, AGENT, 'paused', 'owner', f.time());
  f.advance(DAY); await f.after.sweep();
  assert.equal(f.ready('agentboard'), 0);
  await f.entrust(); await f.after.sweep(); await f.after.sweep();
  assert.equal(f.ready('agentboard'), 1);
});

void test('頼み直しの ID は決まっていて、仕事の ID の形に合う。表がまだ無い時は、何もしない', async (t) => {
  const id = '00000000-0000-4000-8000-000000000001', next = await registrationAttemptId(id, 1);
  assert.equal(await registrationAttemptId(id, 0), id);
  assert.equal(next, await registrationAttemptId(id, 1));
  assert.notEqual(next, await registrationAttemptId(id, 2));
  assert.match(next, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
  assert.deepEqual(registrationNext({ noticed: true, rested: false }, [], NOW), {});
  const f = handsFixture(t); // work_jobs が無い
  assert.deepEqual(await createRegistrationAfterStore(f.db).open(NOW), []);
});

void test('毎分の読み取りは、手の記録を全部は読まない（一意の索引を使う）', async (t) => {
  const f = fixture(t);
  let text = '';
  await createRegistrationAfterStore({ prepare: (q) => { text = q; return f.db.prepare(q); } }).open(NOW);
  const plan = f.sql.prepare(`EXPLAIN QUERY PLAN ${text}`).all(0, 0).map((r) => r.detail);
  assert.ok(plan.some((d) => /SEARCH c USING INDEX noah_hand_calls_target/u.test(d)), plan.join('\n'));
  assert.ok(!plan.some((d) => /^SCAN (?:c|w|e|m)\b/u.test(d)), plan.join('\n'));
});

/** 本番の組み立て（lib/noah-hands-server.ts）を、設定・D1・登録を実行する役だけ偽物にして読み込む。登録の入口は本物。 */
async function assembled(f, env) {
  const deps = new Map(), lib = (name) => import(new URL(`../lib/${name}.ts`, import.meta.url).href);
  for (const name of ['noah-hands-api', 'noah-hands-executors', 'noah-connect-requirements', 'noah-hands-runner', 'noah-first-earning', 'noah-hands-registration', 'noah-hands-store', 'noah-personal-agents',
    'noah-registration', 'noah-registration-profile', 'noah-reviewer', 'owner-intent', 'noah-hands-dispatch', 'noah-hands-rule', 'noah-sns-accounts', 'noah-hands']) deps.set(`./${name}`, await lib(name));
  const seen = { owners: [], executor: [], profile: 0 }, site = provider('coconala');
  const unavailable = () => { seen.profile += 1; throw new Error('not in this test'); };
  deps.set('cloudflare:workers', { env, waitUntil: () => { throw new Error('尋ねるだけの時は、後に残す仕事が無い'); } });
  deps.set('./fund-store', { database: () => f.db, requestUser: async () => { throw new Error('UNAUTHORIZED'); } });
  deps.set('./noah-reward-lens-server', { noahRewardOrder: async () => null });
  deps.set('./esim-cloud-access', { esimCloudAccessStore: () => ({ listActive: async () => [] }) });
  deps.set('./noah-profile-server', { noahProfileStore: () => ({ load: unavailable, authorize: unavailable }) });
  deps.set('./noah-identity-seal-server', { noahIdentitySealEnabled: () => false, noahIdentitySealStore: unavailable });
  deps.set('./noah-registration-server', { noahRegistrationIdentityTrust: () => ({ level: unavailable, tell: unavailable }) });
  deps.set('./noah-registration-runtime-server', { noahRegistrationRuntime: (authenticate) => ({
    providers: [site], accountStates: undefined,
    executor: async (request) => {
      seen.owners.push(await authenticate(request));
      return async (jobId, values, documents, sealed) => { seen.executor.push({ method: request.method, jobId, given: [values, documents, sealed].filter((v) => v !== undefined).length }); return 'completed'; };
    },
  }) });
  return { server: loadRouteFixture(new URL('../lib/noah-hands-server.ts', import.meta.url), deps), seen, site };
}

void test('本番の組み立て: 手が閉じている・受付の鍵の元が無い・短い時は、部品を渡さない', async (t) => {
  const f = fixture(t), token = 'synthetic-only-test-token-'.repeat(2);
  for (const env of [{}, { NOAH_REGISTRATION_AGENT_TOKEN: token }, { NOAH_HANDS: 'on' }, { NOAH_HANDS: 'on', NOAH_REGISTRATION_AGENT_TOKEN: 'x'.repeat(31) }]) {
    const { server, seen } = await assembled(f, env);
    assert.equal(server.noahRegistrationAfterParts(f.db), null);
    assert.equal(server.noahHandsRunner(f.db) === undefined, env.NOAH_HANDS !== 'on');
    assert.equal(seen.executor.length, 0);
  }
});

void test('本番の組み立て: 毎分の合図の見回りに、部品を渡す。作るのは、手が開いている時だけ', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../lib/noah-standing-server.ts', import.meta.url), 'utf8'), /hands \? createRegistrationAfter\(\{[^}]*parts: noahRegistrationAfterParts\(db\) \}\) : null/u);
});

void test('本番の組み立て: 状態を尋ねるのは、その本人のその仕事だけ。GET を 1 回送り、登録は送らない・本人の情報は読まない', async (t) => {
  const f = fixture(t), token = 'synthetic-only-test-token-'.repeat(2);
  const { server, seen, site } = await assembled(f, { NOAH_HANDS: 'on', NOAH_REGISTRATION_AGENT_TOKEN: token });
  const parts = server.noahRegistrationAfterParts(f.db);
  assert.equal(parts.runner.open, true);
  assert.equal(typeof parts.runner.executors['registration.start'], 'function');
  // 手が頼んだ登録の記録（受付の鍵は、本番と同じ、本人と仕事の ID から決まる物）。
  const id = await registrationAttemptId('00000000-0000-4000-8000-000000000001', 1), at = Date.now() - HOUR;
  const { registrationFingerprint } = await import('../lib/noah-registration.ts');
  const key = (await registrationFingerprint(token, { purpose: 'noah-hands-registration', owner: OWNER, job: id })).slice(0, 64);
  const job = { id, templateId: 'noah-registration', revision: 0, createdAt: new Date(at).toISOString(), noahRegistration: { providerId: site.id, providerName: site.name, providerOrigin: site.providerOrigin, agentId: 'agent-one', providerDigest: await sha256Hex(canonicalJson(site)), state: 'unknown', startedAt: at, lastCheckedAt: at, expiresAt: at + DAY } };
  f.sql.prepare('INSERT INTO work_jobs VALUES (?, ?, ?, 0, ?)').run(id, `noah-registration:${await sha256Hex(key)}`, JSON.stringify(job), job.createdAt);
  const state = () => JSON.parse(f.rows('work_jobs')[0].payload).noahRegistration.state;
  // 別の本人の名前では、同じ仕事を尋ねられない。
  await parts.check('someone-else', id);
  assert.deepEqual([seen.executor.length, state()], [0, 'unknown']);
  await parts.check(OWNER, id);
  assert.deepEqual(seen.executor, [{ method: 'GET', jobId: id, given: 0 }]);
  assert.deepEqual(seen.owners, [OWNER]);
  assert.equal(state(), 'completed');
  // 済んだ後は、もう相手に尋ねない。登録の仕事も増えない。
  await parts.check(OWNER, id);
  assert.equal(seen.executor.length, 1);
  assert.equal(f.count('work_jobs'), 1);
  assert.equal(seen.profile, 0);
});
