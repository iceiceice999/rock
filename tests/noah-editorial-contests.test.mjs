import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createNoahContestApi } from '../lib/noah-contest-api.ts';
import { noahContest, noahContestPhase, noahPublishedArticles } from '../lib/noah-editorial.ts';
import { noahContestStore } from '../lib/noah-contests.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const openContest = (now, overrides = {}) => ({
  id: 'contest-fixture', slug: 'fixture-five-second-demo', status: 'open',
  title: { ja: '非公開テスト企画', en: 'Private fixture contest' }, summary: { ja: '試験', en: 'Fixture' }, theme: { ja: '試験', en: 'Fixture' },
  organizer: 'fixture', timezone: 'Asia/Tokyo', openAt: new Date(now - 60_000).toISOString(), closesAt: new Date(now + 60_000).toISOString(),
  rulesVersion: 'fixture-v1', rulesUpdatedAt: '2026-12-05', resultsPublishedAt: null, featured: false, cover: '/brand/noah-icon-v2.png',
  rules: [], criteria: [], awards: [{ id: 'clarity', label: { ja: '明瞭さ', en: 'Clarity' } }], ...overrides,
});

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  sqlite.exec(`CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE sky_tool_packages(package_key TEXT PRIMARY KEY,tool_id TEXT NOT NULL,version TEXT NOT NULL,user_id TEXT NOT NULL,manifest TEXT NOT NULL,manifest_sha256 TEXT NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,published_at INTEGER);
    CREATE TABLE sky_tool_package_reviews(id TEXT PRIMARY KEY,package_key TEXT NOT NULL,manifest_sha256 TEXT NOT NULL,reviewer_id TEXT NOT NULL,decision TEXT NOT NULL,source_revision TEXT,source_sha256 TEXT,checks_json TEXT NOT NULL,evidence_json TEXT NOT NULL,notes TEXT NOT NULL,reviewed_at INTEGER NOT NULL,expires_at INTEGER);`);
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); return { bind(...args) { return {
    async first() { return statement.get(...args) ?? null; },
    async all() { return { results: statement.all(...args) }; },
    async run() { return { meta: { changes: Number(statement.run(...args).changes) } }; },
  }; } }; } };
  const packageKey = 'dev.fixture.agent@1.0.0', manifestSha256 = 'a'.repeat(64);
  const manifest = { name: 'Fixture Agent', version: '1.0.0', developer: { displayName: 'Fixture maker' }, cover: { type: 'video/mp4', bytes: 1024, sha256: 'b'.repeat(64) } };
  sqlite.prepare("INSERT INTO sky_tool_packages VALUES(?,?,?,?,?,?, 'verified',?,?,?)").run(packageKey, 'dev.fixture.agent', '1.0.0', 'alice', JSON.stringify(manifest), manifestSha256, Date.now(), Date.now(), Date.now());
  sqlite.prepare("INSERT INTO sky_tool_package_reviews(id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at) VALUES('review',?,?,'reviewer','verified','{}','{}','',?,?)").run(packageKey, manifestSha256, Date.now(), Date.now() + 3_600_000);
  return { sqlite, db, packageKey, manifestSha256 };
}

function input(f, overrides = {}) { return { packageKey: f.packageKey, agentVersion: '1.0.0', manifestSha256: f.manifestSha256, demoDurationSeconds: 6, description: '入力、操作、確認できる出力を一つの短い動画で示します。', rulesVersion: 'fixture-v1', idempotencyKey: crypto.randomUUID(), ...overrides }; }
async function request(body, owner = 'alice', headers = {}, method = 'POST') {
  return new Request('https://noah.example/api/noah/contests/fixture-five-second-demo', { method, headers: { origin: 'https://noah.example', 'content-type': 'application/json', 'test-owner': owner, 'x-rock-owner-scope': await ownerScopeFor(owner), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}

void test('public editorial data publishes substantive records but keeps unverified creator stories and contest claims empty', () => {
  const articles = noahPublishedArticles('2026-12-05');
  assert.equal(articles.length, 5);
  assert.ok(articles.every(article => article.sections.length >= 2 && article.author.name));
  assert.equal(articles.filter(article => article.category === 'creatorstories').length, 0);
  const contest = noahContest('five-eight-second-agent-demo');
  assert.equal(noahContestPhase(contest, Date.parse('2026-12-05T00:00:00Z')), 'planning');
  assert.equal(contest.openAt, null); assert.equal(contest.closesAt, null); assert.deepEqual(contest.awards, []);
});

void test('submission is owner and version checked, idempotent across double taps, and closed by status and clock', async t => {
  const f = fixture(t); let clock = Date.now(); const contest = openContest(clock);
  const authenticate = async request => { const owner = request.headers.get('test-owner'); if (!owner) throw new Error('UNAUTHORIZED'); return owner; };
  const api = createNoahContestApi({ db: f.db, authenticate, contest: slug => slug === contest.slug ? contest : null, now: () => clock });
  const first = await api.post(await request(input(f)), contest.slug); assert.equal(first.status, 201);
  const firstBody = await first.json();
  const retry = await api.post(await request(input(f)), contest.slug); assert.equal(retry.status, 200); assert.equal((await retry.json()).entry.id, firstBody.entry.id);
  assert.equal((await api.post(await request(input(f), 'bob'), contest.slug)).status, 409, 'another owner cannot submit Alice’s package');
  assert.equal((await api.post(await request(input(f), 'alice', { origin: 'https://evil.example' }), contest.slug)).status, 403);
  assert.equal((await api.post(await request(input(f), 'alice', { 'x-rock-owner-scope': await ownerScopeFor('bob') }), contest.slug)).status, 409);
  assert.equal((await api.post(await request(input(f, { demoDurationSeconds: 9 })), contest.slug)).status, 400);
  clock += 120_000;
  assert.equal((await api.post(await request(input(f)), contest.slug)).status, 409, 'the server clock closes entry');
});

void test('entries stay private through review, withdrawal removes publication, and results wait for their publication time', async t => {
  const f = fixture(t); let clock = Date.now();
  const resultTime = clock + 120_000, contest = openContest(clock, { resultsPublishedAt: new Date(resultTime).toISOString() });
  const store = noahContestStore(f.db, () => clock);
  const saved = await store.submit('alice', contest, input(f));
  assert.equal((await store.publicEntries(contest)).length, 0);
  await assert.rejects(store.recordReview('alice', contest, saved.entry.id, { authorized: false, decision: 'publish' }), { status: 403 });
  const published = await store.recordReview('alice', contest, saved.entry.id, { authorized: true, decision: 'publish' });
  assert.equal((await store.publicEntries(contest))[0].agentHref, `/noah?package=${encodeURIComponent(f.packageKey)}`);
  assert.deepEqual(await store.stats(contest), { entries: 1, authors: 1, winners: 0, measuredAt: new Date(clock).toISOString() });
  await store.withdraw('alice', contest, published.id, published.revision);
  assert.equal((await store.publicEntries(contest)).length, 0);

  const second = await store.submit('alice', { ...contest, id: 'contest-fixture-2' }, input(f));
  await store.recordReview('alice', { ...contest, id: 'contest-fixture-2' }, second.entry.id, { authorized: true, decision: 'winner', awardId: 'clarity' });
  assert.equal((await store.results({ ...contest, id: 'contest-fixture-2' })).length, 0, 'unpublished results stay private');
  clock = resultTime;
  const winners = await store.results({ ...contest, id: 'contest-fixture-2' });
  assert.equal(winners.length, 1); assert.equal(winners[0].awardId, 'clarity'); assert.equal(winners[0].agentVersion, '1.0.0');
});
