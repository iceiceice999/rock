// Eve の精度の記録（作業票 295）。作業票 codex/tasks/295-eve-build-record.md の 4 章「合格条件」を、上から順に確かめる。
// 設計: docs/noah/dove-and-registration-20261214.md の 8 章。説明: docs/services/eve-build-record.md。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { createNoahPersonalAgentsApi, personalAgents } from '../lib/noah-personal-agents.ts';
import { evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_CLOUD_PROFILES, NOAH_CLOUD_REASONING_MODEL, NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from '../lib/noah-cloud-contract.ts';
import {
  eveBuildFailedReason, eveBuildFirstResultHook, eveBuildGapNoteProblem, eveBuildHands, eveBuildRecord, eveBuildTracked,
  eveBuildWeekStart, eveBuildWeekly, eveBuildWeeks, EVE_BUILD_WEEK_MS,
} from '../lib/eve-build-record.ts';
import { createEveBuildRecordApi } from '../lib/eve-build-record-api.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = readFileSync(new URL('../drizzle/0097_eve_build_events.sql', import.meta.url), 'utf8');
const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test', owner = 'owner-a', secret = 's'.repeat(64);
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '引き継ぎ計画', summary: '担当と期限から段取りを決める秘密の文', input: 'メモ', outcome: '段取り', acceptance: '担当と期限が原文と一致', workload: 'plan', steps: [{ role: '並べる', output: '段取り', agentId: null }] };
const DAY = 86_400_000;

/**
 * 自分用 Agent の API と、クラウドの API・結果の入口を、同じ見せかけの D1 の上に作る。
 * record: 'open' なら、この D1 に書く口。'none' なら口なし（設定が閉）。関数なら、その D1 を受けて口を返す。
 * build: クラウドのビルドの答え（Response を返す関数）。
 */
function world(t, { record = 'none', table = true, build } = {}) {
  const f = fixture(t);
  if (table) f.sql.exec(migration);
  const records = new Map();
  let receipt;
  const recorder = record === 'open' ? { db: f.db, now: f.time } : typeof record === 'function' ? record(f) : undefined;
  const runtime = async (input) => {
    if (input.action === 'start') {
      receipt = input.receipt;
      if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 });
      return Response.json(records.get(input.jobId));
    }
    if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json({ connection: null });
  };
  const finished = eveBuildFirstResultHook(recorder);
  const api = createNoahCloudApi({ db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => owner, directory: async () => [entry], authorize: async () => {}, runtime, ...(finished ? { stepShadow: finished } : {}) });
  const resultApi = createNoahCloudResultApi({ db: f.db, receiptKey: secret, now: f.time, ...(finished ? { stepShadow: finished } : {}) });
  const personalApi = createNoahPersonalAgentsApi({
    db: f.db, authenticate: async () => owner, authorizeBuild: async () => {},
    runtime: async (input) => build ? build(input) : Response.json({ id: input.id, model: evePersonalBuildModel(input.plan, input.buildModel), instructions: '日付がない仕事には「要確認」を付ける。', selection: 'measured' }),
    ...(recorder ? { buildRecord: recorder } : {}),
  });
  const save = async (fields = {}, agent = id(80)) => personalApi(new Request(origin + '/api/noah/personal-agents', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) },
    body: JSON.stringify({ id: agent, plan, confirm: true, ...fields }),
  }));
  const start = async (jobId, agent = id(80)) => api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) }, body: JSON.stringify({ projectId: project, action: 'start', connectionId: id(6), jobId, prompt: '今日のメモ', personalAgentId: agent }) }));
  const deliver = (jobId, patch = {}) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipt, job: { ...records.get(jobId), state: 'returned', calls: 1, result: { text: '段取りの文', exitCode: 0, files: [], calls: 1, operationCount: 0 }, ...patch } }) }));
  const rows = () => table ? f.sql.prepare('SELECT * FROM eve_build_events ORDER BY rowid').all().map(row => ({ ...row })) : [];
  const saved = async (agent = id(80)) => (await personalAgents(f.db).get(owner, agent))?.noahAutomation.value;
  const work = (jobId) => f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId)?.payload;
  return { f, save, start, deliver, rows, saved, work };
}

const kinds = (rows) => rows.map(row => [row.kind, row.reason]);

void test('the migration only adds, and runs twice on an empty database without changing anything', () => {
  const sql = new DatabaseSync(':memory:');
  assert.doesNotMatch(migration.replace(/^--.*$/gm, ''), /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
  sql.exec(migration);
  const first = sql.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'eve_build_events%' ORDER BY name").all().map(row => ({ ...row }));
  sql.exec(migration);
  assert.deepEqual(sql.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'eve_build_events%' ORDER BY name").all().map(row => ({ ...row })), first);
  assert.equal(first.length, 4);
});

void test('closed setting: no row is written, the table is never read, and the saved Agent and response are the same', async (t) => {
  const closed = world(t);
  const response = await closed.save();
  assert.equal(response.status, 200);
  assert.deepEqual(closed.rows(), []);
  assert.equal(closed.f.queries.filter(query => /eve_build_events/.test(query)).length, 0);
  assert.equal(await closed.start(id(10)).then(r => r.status), 202);
  assert.equal((await closed.deliver(id(10))).status, 200);
  assert.equal(closed.f.queries.filter(query => /eve_build_events/.test(query)).length, 0);
  const open = world(t, { record: 'open' });
  const openResponse = await open.save();
  assert.deepEqual(await openResponse.json(), await response.json());
  assert.deepEqual(await open.saved(), await closed.saved());
});

void test('a new design writes started then built (measured), with the build model and no content', async (t) => {
  const w = world(t, { record: 'open' });
  assert.equal((await w.save()).status, 200);
  const rows = w.rows();
  assert.deepEqual(kinds(rows), [['started', null], ['built', 'measured']]);
  const digest = await noahCloudDigest(owner);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['at', 'design_id', 'hands', 'id', 'kind', 'model', 'note', 'owner_digest', 'reason']);
    assert.equal(row.owner_digest, digest);
    assert.equal(row.design_id, id(80));
    assert.equal(row.hands, 0);
    assert.equal(row.note, null);
    // 設計の文・入力・成果・本人の名前は、どの列にも無い。
    const text = JSON.stringify(row);
    for (const word of [plan.name, plan.summary, plan.outcome, plan.acceptance, owner, '要確認']) assert.ok(!text.includes(word), word);
  }
  assert.equal(rows[1].model, evePersonalBuildModel(plan));
});

void test('reopening a saved design, or saving it twice at once, never adds a second started or built row', async (t) => {
  const w = world(t, { record: 'open' });
  assert.equal((await w.save()).status, 200);
  assert.equal((await w.save()).status, 200);
  assert.equal(w.rows().length, 2);
  const parallel = world(t, { record: 'open' });
  const answers = await Promise.all([parallel.save(), parallel.save()]);
  assert.ok(answers.some(r => r.status === 200));
  const rows = parallel.rows();
  assert.equal(rows.filter(row => row.kind === 'started').length, 1);
  assert.ok(rows.filter(row => row.kind === 'built').length <= 1);
});

void test('build failures keep their status and write one failed row each, with the reason from the status', async (t) => {
  const answers = { 409: 'busy', 422: 'no_model', 429: 'quota', 500: 'unavailable' };
  for (const [status, reason] of Object.entries(answers)) {
    const closed = world(t, { build: async () => Response.json({ error: 'x' }, { status: Number(status) }) });
    const open = world(t, { record: 'open', build: async () => Response.json({ error: 'x' }, { status: Number(status) }) });
    const a = await closed.save(), b = await open.save();
    assert.equal(b.status, a.status);
    assert.deepEqual(await b.json(), await a.json());
    assert.deepEqual(kinds(open.rows()), [['started', null], ['failed', reason]]);
  }
  // 結果の形が違う（502）。
  const bad = world(t, { record: 'open', build: async (input) => Response.json({ id: input.id, model: 'other', instructions: 'x' }) });
  assert.equal((await bad.save()).status, 502);
  assert.deepEqual(kinds(bad.rows()), [['started', null], ['failed', 'bad_result']]);
  // 一度失敗した設計を、同じ ID で作り直すと、started は 1 行のまま、built が付く。
  let fail = true;
  const retry = world(t, { record: 'open', build: async (input) => fail ? Response.json({}, { status: 422 }) : Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: '手順', selection: 'measured' }) });
  assert.equal((await retry.save()).status, 422);
  fail = false;
  assert.equal((await retry.save()).status, 200);
  assert.deepEqual(kinds(retry.rows()), [['started', null], ['failed', 'no_model'], ['built', 'measured']]);
});

void test('a design that cannot be saved writes failed (save)', async (t) => {
  const saved = await eveBuildTracked(
    { db: (() => { const sql = new DatabaseSync(':memory:'); sql.exec(migration); return { sql, prepare: (q) => ({ bind: (...a) => ({ run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) }) }) }; })(), now: () => 1 },
    { owner, designId: id(1), hands: 0 }, async () => ({ model: 'm' }), async () => null, () => ({ reason: 'measured', model: 'm' }),
  );
  assert.equal(saved, null);
  const w = world(t, { record: 'open' });
  for (let n = 0; n < 32; n += 1) await personalAgents(w.f.db).create(owner, personalAgents(w.f.db).record(id(200 + n), plan, plan.name), 32);
  assert.equal((await w.save()).status, 409);
  assert.deepEqual(kinds(w.rows()), [['started', null], ['failed', 'save']]);
});

void test('when the record fails (no table, a throwing database, a stuck database), the build and the work go on unchanged', async (t) => {
  const plain = world(t);
  assert.equal((await plain.save()).status, 200);
  const expected = await plain.saved();
  const broken = (f) => ({ db: { prepare: (query) => /eve_build_events/.test(query) ? (() => { throw new Error('boom'); })() : f.db.prepare(query) }, now: f.time });
  const stuck = (f) => ({ db: { prepare: (query) => /eve_build_events/.test(query) ? { bind: () => ({ run: () => new Promise(() => {}) }) } : f.db.prepare(query) }, now: f.time, waitUntil: () => {} });
  const throwingWait = (f) => ({ db: f.db, now: f.time, waitUntil: () => { throw new Error('no context'); } });
  for (const record of ['open', broken, stuck, throwingWait]) {
    const w = world(t, { record, table: record !== 'open' });
    assert.equal((await w.save()).status, 200);
    assert.deepEqual(await w.saved(), expected);
    assert.equal((await w.start(id(11))).status, 202);
    assert.equal((await w.deliver(id(11))).status, 200);
    assert.equal(JSON.parse(w.work(id(11))).noahRemote.state, 'returned');
  }
  // 記録が失敗しても、失敗したビルドの答えは変わらない。
  const failing = world(t, { record: broken, build: async () => Response.json({}, { status: 422 }) });
  assert.equal((await failing.save()).status, 422);
});

void test('first_result: only the first finished work with a result, only for a design built while recording', async (t) => {
  const w = world(t, { record: 'open' });
  assert.equal((await w.save()).status, 200);
  assert.equal((await w.start(id(20))).status, 202);
  assert.equal((await w.deliver(id(20), { state: 'failed', result: undefined, error: 'x' })).status, 200);
  assert.deepEqual(w.rows().filter(row => row.kind === 'first_result'), []);
  w.f.advance(60_000);
  assert.equal((await w.start(id(21))).status, 202);
  assert.equal((await w.deliver(id(21))).status, 200);
  w.f.advance(60_000);
  assert.equal((await w.start(id(22))).status, 202);
  assert.equal((await w.deliver(id(22))).status, 200);
  const first = w.rows().filter(row => row.kind === 'first_result');
  assert.equal(first.length, 1);
  assert.equal(first[0].design_id, id(80));
  // 記録を始める前に作った Agent には、first_result を書かない。
  const before = world(t, { record: 'open' });
  await personalAgents(before.f.db).create(owner, personalAgents(before.f.db).record(id(81), plan, plan.name), 32);
  assert.equal((await before.start(id(23), id(81))).status, 202);
  assert.equal((await before.deliver(id(23))).status, 200);
  assert.deepEqual(before.rows(), []);
});

void test('built reasons: a model the owner named; hands are read from the design only as a count', async (t) => {
  const named = world(t, { record: 'open' });
  assert.equal((await named.save({ buildModel: NOAH_CLOUD_REASONING_MODEL }, id(90))).status, 200);
  assert.deepEqual(kinds(named.rows()), [['started', null], ['built', 'named']]);
  assert.equal(named.rows()[1].model, NOAH_CLOUD_REASONING_MODEL);
  assert.equal(eveBuildHands({ hands: [{}, {}, {}] }), 3);
  assert.equal(eveBuildHands({ hands: 'x' }), 0);
  assert.equal(eveBuildHands(null), 0);
  assert.equal(eveBuildFailedReason({ status: 422 }), 'no_model');
  assert.equal(eveBuildFailedReason(new TypeError('network')), 'unavailable');
});

void test('the record function refuses rows it cannot type: bad digest, bad id, long or personal notes', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(migration);
  const db = { prepare: (q) => ({ bind: (...a) => ({ run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) }) }) };
  const digest = 'a'.repeat(64);
  assert.equal(await eveBuildRecord(undefined, { kind: 'started', ownerDigest: digest, designId: id(1), hands: 0 }), false);
  assert.equal(await eveBuildRecord(db, { kind: 'started', ownerDigest: 'owner-a', designId: id(1), hands: 0 }), false);
  assert.equal(await eveBuildRecord(db, { kind: 'started', ownerDigest: digest, designId: 'x', hands: 0 }), false);
  assert.equal(await eveBuildRecord(db, { kind: 'built', ownerDigest: digest, designId: id(1), hands: 0, reason: 'other', model: null }), false);
  assert.equal(await eveBuildRecord(db, { kind: 'started', ownerDigest: digest, designId: id(1), hands: 0 }), true);
  assert.equal(await eveBuildRecord(db, { kind: 'started', ownerDigest: digest, designId: id(1), hands: 0 }), false, '2 行目は入らない');
  // モデルの名前の形でない物は、NULL にする。
  assert.equal(await eveBuildRecord(db, { kind: 'built', ownerDigest: digest, designId: id(1), hands: 0, reason: 'mcp', model: 'me@example.com said hi' }), true);
  assert.equal(sql.prepare("SELECT model FROM eve_build_events WHERE kind='built'").get().model, null);
  for (const note of ['', 'a'.repeat(201), 'tell bob@example.com', 'see https://x.test/a', 'www.example.com が無い', 'call 090-1234-5678', '二行\n目']) {
    assert.ok(eveBuildGapNoteProblem(note), note);
    assert.equal(await eveBuildRecord(db, { kind: 'gap', ownerDigest: digest, designId: id(2), reason: 'no_hand', note }), false, note);
  }
  assert.equal(eveBuildGapNoteProblem('外の予約サイトに手を出せない'), null);
  for (const note of ['外に手を出せないので、応募ができなかった', '2026 年 12 月の分は例題に 3 回落ちた', '2026年12月14日に例題へ3回落ちた', 'Node.js の例題に通らない']) {
    assert.equal(eveBuildGapNoteProblem(note), null, note);
  }
  assert.equal(await eveBuildRecord(db, { kind: 'gap', ownerDigest: digest, designId: id(2), reason: 'no_hand', note: '外の予約サイトに手を出せない' }), true);
  assert.equal(await eveBuildRecord(db, { kind: 'gap', ownerDigest: digest, designId: id(3), reason: 'nope', note: 'x' }), false);
});

void test('weekly numbers: one-shot, first-result median, 7-day use, and failures; empty denominators give no rate', () => {
  const week = eveBuildWeekStart(Date.UTC(2026, 11, 14, 12)); // 2026-12-14 は月曜。
  assert.equal(week, Date.UTC(2026, 11, 14));
  assert.equal(eveBuildWeekStart(Date.UTC(2026, 11, 20, 23, 59)), week);
  const at = (day, minutes = 0) => week + day * DAY + minutes * 60_000;
  const e = (designId, kind, reason, time) => ({ designId, kind, reason, at: time });
  const events = [
    e('a', 'started', null, at(0)), e('a', 'built', 'measured', at(0, 2)), e('a', 'first_result', null, at(0, 12)),
    e('b', 'started', null, at(1)), e('b', 'failed', 'no_model', at(1, 1)), e('b', 'built', 'measured', at(1, 5)), e('b', 'first_result', null, at(1, 35)),
    e('c', 'started', null, at(2)), e('c', 'failed', 'busy', at(2, 1)), e('c', 'failed', 'no_model', at(2, 3)),
    e('d', 'started', null, at(3)), e('d', 'built', 'named', at(3, 1)),
    e('g1', 'gap', 'no_hand', at(4)), e('g2', 'gap', 'no_hand', at(4, 1)), e('g3', 'gap', 'too_long', at(5)),
    e('old', 'started', null, week - DAY), e('old', 'built', 'measured', week - DAY),
  ];
  const works = [{ designId: 'a', at: at(0, 2) + 8 * DAY }, { designId: 'b', at: at(1, 5) + 3 * DAY }];
  const now = week + 20 * DAY;
  const w = eveBuildWeekly(events, works, week, now);
  // 一発: a・b・c が分母（d は本人がモデルを選んだので入れない）。通ったのは a だけ。
  assert.deepEqual(w.oneShot, { count: 1, of: 3, rate: 1 / 3 });
  // 最初の成果: a 12 分、b 35 分 → まん中 23.5。成果が無い物は c と d の 2 つ。
  assert.deepEqual(w.firstResult, { medianMinutes: 23.5, counted: 2, withoutResult: 2 });
  // 7 日: a・b・d が出来て 7 日たった。7 日目より後に仕事があるのは a だけ。
  assert.deepEqual(w.retained, { count: 1, of: 3, rate: 1 / 3 });
  // 作れなかった: c（最後の理由 no_model）と穴 3 つ。
  assert.equal(w.failed.count, 4);
  assert.equal(w.failed.designs, 1);
  assert.equal(w.failed.gaps, 3);
  assert.deepEqual(w.failed.topReasons, [{ reason: 'no_hand', count: 2 }, { reason: 'no_model', count: 1 }, { reason: 'too_long', count: 1 }]);
  // 7 日たっていない時は、分母に入れない。
  assert.deepEqual(eveBuildWeekly(events, works, week, week + 7 * DAY).retained.of, 0);
  // 分母が 0 の週は、割合を出さない（まだ無い）。
  const empty = eveBuildWeekly([], [], week + 14 * DAY, now);
  assert.equal(empty.oneShot.rate, null);
  assert.equal(empty.retained.rate, null);
  assert.equal(empty.firstResult.medianMinutes, null);
  assert.equal(empty.failed.count, 0);
  const eight = eveBuildWeeks(events, works, now);
  assert.equal(eight.length, 8);
  assert.equal(eight[0].weekStart, eveBuildWeekStart(now));
  assert.equal(eight[1].weekStart, eight[0].weekStart - EVE_BUILD_WEEK_MS);
});

void test('the operator entrance: closed or not a reviewer is 404; reviewers read 8 weeks and record a gap with a clean note', async (t) => {
  const f = fixture(t);
  f.sql.exec(migration);
  const make = (who, open = true) => createEveBuildRecordApi({ open, db: f.db, now: f.time, reviewers: ['reviewer'], authenticate: async () => { if (!who) throw new Error('UNAUTHORIZED'); return who; } });
  const url = origin + '/api/eve/build-record';
  const post = async (api, body, headers = {}) => api(new Request(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('reviewer'), ...headers }, body: JSON.stringify(body) }));
  assert.equal((await make('reviewer', false)(new Request(url))).status, 404);
  assert.equal((await post(make('reviewer', false), { reason: 'no_hand', note: '手が無い' })).status, 404);
  assert.equal((await make('someone')(new Request(url))).status, 404);
  assert.equal((await post(make('someone'), { reason: 'no_hand', note: '手が無い' })).status, 404);
  assert.equal((await make(null)(new Request(url))).status, 404);
  assert.deepEqual(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_build_events').get().n, 0);
  const api = make('reviewer');
  const read = await (await api(new Request(url))).json();
  assert.equal(read.state, 'ready');
  assert.equal(read.weeks.length, 8);
  assert.equal(read.weeks[0].oneShot.rate, null);
  assert.equal((await post(api, { reason: 'no_hand', note: 'mail me at a@b.co' })).status, 400);
  assert.equal((await post(api, { reason: 'bad', note: '手が無い' })).status, 400);
  assert.equal((await post(api, { reason: 'no_hand', note: '手が無い', extra: 1 })).status, 400);
  assert.equal((await post(api, { reason: 'no_hand', note: '手が無い' }, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(api, { reason: 'no_hand', note: '手が無い' }, { 'X-Rock-Owner-Scope': 'owner-v1:' + '0'.repeat(64) })).status, 409);
  assert.equal((await post(api, { reason: 'no_hand', note: '外の予約サイトに手を出せない' })).status, 200);
  const rows = f.sql.prepare('SELECT kind, reason, note, owner_digest FROM eve_build_events').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'gap');
  assert.equal(rows[0].owner_digest, await noahCloudDigest('reviewer'));
  const after = await (await api(new Request(url))).json();
  assert.equal(after.weeks[0].failed.gaps, 1);
  // 表が無い D1（移行の前）では「準備中」。
  const bare = fixture(t);
  const noTable = createEveBuildRecordApi({ open: true, db: bare.db, now: bare.time, reviewers: ['reviewer'], authenticate: async () => 'reviewer' });
  assert.equal((await (await noTable(new Request(url))).json()).state, 'preparing');
});

void test('screen: every sentence has the five other languages, nothing renders while closed, and controls are 44px', async () => {
  const { NOAH_EVE_BUILD_RECORD_MESSAGES } = await import('../lib/noah-i18n-eve-build-record.ts');
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const panel = read('../components/eve-build-record-panel.tsx');
  const used = [
    ...[...panel.matchAll(/text=\{'([^']+)'\}/g)].map(m => m[1]),
    ...[...panel.matchAll(/\bt\('([^']+)'/g)].map(m => m[1]),
    ...[...panel.matchAll(/^\s+[a-z_]+: '([^']+)',?$/gm)].map(m => m[1]),
    ...[...panel.matchAll(/[a-z_]+: '([^']+)'/g)].map(m => m[1]).filter(text => /[ぁ-んァ-ヶ一-龠]/.test(text)),
  ];
  assert.ok(used.length >= 25);
  for (const text of new Set(used)) {
    const row = NOAH_EVE_BUILD_RECORD_MESSAGES[text];
    assert.ok(row, `訳がありません: ${text}`);
    assert.equal(row.length, 5);
    for (const value of row) assert.ok(value.trim(), text);
  }
  // 閉じている時は、表を読まずに null。画面は null の時に何も置かない。
  const server = read('../lib/eve-build-record-server.ts');
  assert.match(server, /values\.EVE_BUILD_RECORD === 'on'/);
  assert.match(server, /eveBuildRecordPanelData\(requestHeaders: Headers\)[^\n]*\n  if \(!eveBuildRecordOpen\(\)\) return null;/);
  assert.match(server, /return eveBuildRecordOpen\(\) \? \{ db, waitUntil, now: Date\.now \} : undefined;/);
  const page = read('../app/noah/review/stats/internal/page.tsx');
  assert.ok(page.includes("{buildRecord ? <EveBuildRecordPanel ownerScope={buildRecord.ownerScope} initial={buildRecord.initial} /> : null}"));
  // 押す所と入れる所は 44px 以上。
  assert.match(read('../components/eve-build-record-panel.module.css'), /\.form select, \.form input, \.form button \{ min-height:44px;/);
  // 利用者の画面（自分用 Agent の部品）は変えない。
  assert.doesNotMatch(read('../components/noah-personal-agents.tsx'), /build-record/);
});
