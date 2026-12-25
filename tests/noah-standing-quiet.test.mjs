// 新しい事が無い回は鳴らさず、画面に 1 行だけ残す（R-noah-standing-03）。頼まれなくても起きて、前の続きから進む（R-noah-standing-01）。
// 偽のクラウドと、手元の記憶の中の D1 だけで確かめる。外へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { standingFixture, OWNER, OTHER, AGENT, HOUR, DAY, MIN } from './fixtures/noah/standing.mjs';
import { d1 } from './fixtures/noah/sns.mjs';
import { handsFixture, handLine, proposal, reply } from './fixtures/noah/hands.mjs';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { standingTimerAad } from '../lib/noah-standing-contract.ts';
import { createNoahSchedules } from '../lib/noah-schedules.ts';
import { createNoahPush } from '../lib/noah-push.ts';
import { createNoahExternalAccountStore } from '../lib/noah-external-account-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

/** 画面が読む物（GET /api/noah/standing）。 */
async function look(f, owner = OWNER) {
  const api = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => owner,
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null }, inspect: async () => ({ ...f.rt.inspect }), authorize: async () => {}, closedRuns: async () => true,
  });
  return (await api(new Request('https://noah.test/api/noah/standing'))).json();
}
/** 画面に出る記録の行の数（成果の知らせと、「新しい事はありませんでした」の行）。 */
const lines = (view) => view.messages.length + view.agents.filter((a) => a.quietAt !== undefined).length;

void test('続けて任せるの回: 新しい事が無ければ、鳴った数は 0、画面の記録は 1 行。予定から起きた回でも、伝言から起きた回でも同じ', async (t) => {
  for (const source of ['schedule', 'owner_message']) {
    const f = standingFixture(t);
    await f.entrust({ firstAt: f.time() + (source === 'schedule' ? MIN : 20 * HOUR) });
    if (source === 'owner_message') await f.message();
    f.advance(MIN);
    await f.engine.tick();
    assert.equal(f.rt.starts.length, 1, source);
    assert.equal(f.context().wokenBy[0].source, source);
    assert.equal(lines(await look(f)), 0, '動いている間は、まだ出ない');
    f.finish('変わりはありません\n@@noah\nsay: no');
    f.advance(MIN);
    await f.engine.tick();
    f.advance(13 * HOUR); // 夜をはさんでも、後から鳴らない。
    await f.engine.tick();
    assert.equal(f.notices.length, 0, source);
    const view = await look(f);
    assert.equal(lines(view), 1, source);
    assert.equal(view.agents[0].quietAt, f.time() - 13 * HOUR);
    assert.equal(lines(await look(f, OTHER)), 0, '別の本人には出ない');
  }
});

void test('続けて任せるの回: 前と同じ成果も鳴らさない。何回続いても 1 行のまま。新しい事があった回は鳴り、行は成果に替わる', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + DAY - MIN });
  const next = async (text) => { f.advance(DAY - MIN); await f.engine.tick(); f.finish(text); f.advance(MIN); await f.engine.tick(); };
  await next('補助金を見つけた\n@@noah\ntitle: 補助金');
  assert.equal(f.notices.length, 1);
  assert.equal((await look(f)).agents[0].quietAt, undefined);
  await next('補助金を見つけた\n@@noah\ntitle: 補助金');
  await next('変わりなし\n@@noah\nsay: no');
  await next('変わりなし\n@@noah\nsay: no');
  assert.equal(f.rt.starts.length, 4);
  assert.equal(f.notices.length, 1, '増えない');
  assert.equal((await look(f)).agents[0].quietAt, f.time());
  await next('別の補助金が出た\n@@noah\ntitle: 別の補助金');
  assert.equal(f.notices.length, 2);
  assert.equal((await look(f)).agents[0].quietAt, undefined);
});

void test('新しい事があった時だけ動く予定: モデルを呼ばずに終えた回も、鳴らさず 1 行。前の回の成果は変わらない', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + 20 * HOUR });
  await f.message(); await f.engine.tick(); f.finish('前の成果\n@@noah\nsay: no'); await f.engine.tick();
  const id = f.uuid();
  await f.store.replaceOwnerSchedule({ id, ownerId: OWNER, agentId: AGENT, dueAt: f.time() + MIN, everyMs: DAY, untilAt: null, requestCipher: await f.cipher.seal(OWNER, standingTimerAad(AGENT, id), { text: '見て', trigger: 'new' }), now: f.time() });
  f.advance(2 * MIN);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 1, 'モデルは呼ばない');
  assert.equal(f.notices.length, 0);
  const view = await look(f);
  assert.equal(lines(view), 1);
  assert.equal(view.agents[0].quietAt, f.time());
  await f.message(); await f.engine.tick();
  assert.equal(f.context().lastResult, '前の成果');
});

void test('手を動かした回・手の結果がある回は、文が say: no でも「新しい事はありませんでした」と出さない。手の無い回は出す', async (t) => {
  const quietAt = async (f) => (await look(f)).agents[0].quietAt;
  const cases = [
    ['手が動いた', handLine('earn.sources.read', { source: 'coconala-requests' }), false],
    ['手を見送った', handLine('earn.proposal.send', proposal()), false],
    ['台帳に無い手', handLine('no.such.hand', {}), false],
    ['手の途中で失敗した', handLine('earn.sources.read', { source: 'coconala-requests' }), true],
  ];
  for (const [name, use, broken] of cases) {
    const f = handsFixture(t);
    await f.entrust(); await f.agree();
    if (broken) f.handsStore.brakes = async () => { throw new Error('D1'); };
    await f.round(reply('say: no', use));
    assert.equal(f.rows('noah_standing_agents')[0].running_run_id, null, name);
    assert.equal(await quietAt(f), undefined, name);
  }
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(reply('say: no'));
  assert.equal(await quietAt(f), f.time());
});

void test('本人が何も頼まない 3 日: 自分で起きて、2 回目からは前の回の進み具合を持って進む', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + HOUR, everyMs: DAY });
  const opened = f.agentRow().last_opened_at;
  let done = 0;
  for (let hour = 0; hour < 72; hour += 1) {
    f.advance(HOUR);
    await f.engine.tick();
    if (f.rt.starts.length > done) {
      done = f.rt.starts.length;
      f.finish(`${done} 回目の下書き\n@@noah\nsay: no\nremember: progress/draft || ${done} 章まで書いた${done === 1 ? '\nnext: 300 || 続きを書く' : ''}`);
      f.advance(MIN);
      await f.engine.tick();
    }
  }
  assert.equal(f.count('noah_standing_events', "source IN ('owner_message', 'owner_reply')"), 0, '本人からの依頼は 0');
  assert.equal(f.agentRow().last_opened_at, opened, '本人は開いていない');
  assert.equal(done, 4, '毎日の予定 3 回と、Agent が自分で置いた続き 1 回');
  assert.deepEqual(f.rt.starts.map((_, i) => f.context(i).wokenBy[0].source), ['schedule', 'follow_up', 'schedule', 'schedule']);
  assert.equal(f.context(0).progress, undefined);
  for (let i = 1; i < done; i += 1) {
    assert.deepEqual(f.context(i).progress, [{ name: 'draft', text: `${i} 章まで書いた` }], `${i + 1} 回目`);
    assert.equal(f.context(i).lastResult, `${i} 回目の下書き`);
  }
  assert.equal(f.notices.length, 0);
});

/** 予定（lib/noah-schedules.ts）と、終わった仕事を鳴らす合図（lib/noah-push.ts）を、同じ D1 でつなぐ。送り先は偽物。 */
async function morning(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { db } = d1(sql), objects = new Map(), rings = [], owner = 'alice';
  let time = Date.UTC(2026, 11, 1), seq = 0;
  const now = () => time, authenticate = async () => owner, scope = await ownerScopeFor(owner);
  const secrets = createNoahExternalAccountStore({
    async get(k) { const x = objects.get(k); return x ? { size: x.text.length, etag: x.etag, text: async () => x.text } : null; },
    async put(k, text) { const x = { etag: String(++seq), text }; objects.set(k, x); return x; },
  }, { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } }, now);
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const push = createNoahPush({
    db, secrets, authenticate, enabled: true, now,
    config: { publicKey: Buffer.from(await crypto.subtle.exportKey('raw', key.publicKey)).toString('base64url'), privateKey: await crypto.subtle.exportKey('jwk', key.privateKey), subject: 'mailto:test@example.com' },
    fetcher: async (url) => { rings.push(url); return new Response(null, { status: 201 }); },
  });
  const target = { projectId: 'project-' + 'a'.repeat(64), connectionId: randomUUID(), digest: 'b'.repeat(64), name: '朝の係' };
  const jobs = new Map(), started = [];
  const service = createNoahSchedules({
    db, authenticate, enabled: true, now, inspect: async () => target, authorize: async () => {},
    start: async (_owner, _spec, id) => { started.push(id); jobs.set(id, { state: 'running' }); return { state: 'running' }; },
    poll: async (_owner, _spec, id) => jobs.get(id) ?? null,
  });
  const post = async (handle, body) => {
    const r = await handle(new Request('https://avoado.si/api/noah/test', { method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body) }));
    assert.ok(r.ok, await r.clone().text());
  };
  await post((r) => push.handle(r), { action: 'subscribe', revision: 0, endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic' });
  const id = randomUUID();
  await post((r) => service.handle(r), { action: 'create', id, revision: 0, confirm: 'noah-schedule/1', spec: { ...target, prompt: '朝の知らせ', firstAt: time + HOUR, intervalMs: DAY, maxRuns: 9, expiresAt: time + 20 * DAY, timeZone: 'Asia/Tokyo' } });
  const tick = async () => { await service.tick(); await push.tick(); };
  time += HOUR;
  return {
    rings, tick, started, view: async () => (await service.handle(new Request('https://avoado.si/api/noah/schedules'))).json(), history: async () => (await service.store.get(owner, id)).noahAutomation.value.history,
    /** 1 回分。仕事の行が先に終わりになり、通知の合図が予定の合図より先に来ても、確かめる。 */
    async run(job) {
      const n = started.length;
      await tick();
      assert.equal(started.length, n + 1);
      const runId = started.at(-1);
      time += MIN;
      jobs.set(runId, job);
      sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,?,?)').run(runId, owner, JSON.stringify({ noahRemote: { state: job.state } }), 1, new Date(time).toISOString());
      await push.tick(); await tick(); time += MIN; await tick();
      time += DAY - 2 * MIN;
    },
  };
}

void test('予定の回: 前と同じ成果なら、鳴った数は 0 のまま。記録は 1 回につき 1 行。新しい成果と失敗は、1 回ずつ鳴る', async (t) => {
  const f = await morning(t);
  const news = (text) => ({ state: 'returned', result: { text }, files: [] });
  await f.run(news('今朝の仕事: A 社'));
  assert.equal(f.rings.length, 1, '初めての成果は新しい事');
  await f.run(news('今朝の仕事: A 社\n'));
  await f.run(news('今朝の仕事: A 社'));
  assert.equal(f.rings.length, 1, '新しい事が無い 2 回で、鳴った数は 0');
  const history = await f.history();
  assert.deepEqual(history.map((h) => h.quiet ?? false), [true, true, false]);
  assert.equal(new Set(history.map((h) => h.id)).size, 3);
  assert.equal((await f.view()).items[0].noahAutomation.value.history[0].quiet, true, '画面へも返す');
  assert.equal(JSON.stringify(history).includes('A 社'), false, '予定の記録に成果の文を残さない');
  await f.run(news('今朝の仕事: B 社'));
  assert.equal(f.rings.length, 2);
  await f.run({ state: 'failed', error: 'x' });
  // 失敗は、終わった仕事と「確認が必要」になった予定の 2 つで鳴る（今までどおり）。
  assert.equal(f.rings.length, 4);
});

void test('予定の回: 成果を読めない時は、新しい事として鳴らす（知らせを失わない）', async (t) => {
  const f = await morning(t);
  await f.run({ state: 'returned' });
  await f.run({ state: 'returned' });
  assert.equal(f.rings.length, 2);
});
