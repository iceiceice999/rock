import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { NOAH_USE_PAIRS_SQL, noahOwnerKinds, noahPublicStatsReport, noahStatsReport } from '../lib/noah-stats.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { mainPageStatus, MAIN_DISCOVERY_PATHS } from '../services/sky-web/main-page-policy.mjs';
import { loadRouteFixture } from './route-fixture.mjs';

// 公開一覧の集計と審査者向けの内訳を、それぞれの公開範囲で確かめる。

const NOW = Date.UTC(2026, 11, 4, 0, 0); // 2026-12-04 09:00 日本時間
const card = (id, topic, extra = {}) => ({ id, name: id, summary: '', provider: 'p', host: null, users: 0, oneTap: false, savedIn: [], topic, shape: 0, ...extra });
const entries = [
  { families: ['f1'], observedAt: 0, card: card('A', 'dev', { sources: [{ source: 'github', sourceUrl: 'https://github.com/a/a', author: 'a', observedAt: 0 }] }) },
  { families: [], observedAt: 0, card: card('B', 'life', { sources: [{ source: 'hackernews', sourceUrl: 'https://news.example/b', author: 'b', observedAt: 0 }] }) },
  { families: ['f3', 'f4'], observedAt: 0, card: card('C', 'other') },
  { families: [], observedAt: 0, card: card('D', 'life', { marketplace: { kind: 'tool', key: 'd', label: '導入候補' } }) },
  { families: [], observedAt: 0, firstParty: 'ec-production', card: card('E', 'work') },
];
const pairs = [
  { family: 'f1', owner: 'reviewer-1', firstAt: Date.UTC(2026, 11, 3, 15, 30), asks: 2 }, // 日本時間 12-04 00:30
  { family: 'f1', owner: 'noah-browser:abc', firstAt: Date.UTC(2026, 11, 3, 14, 30), asks: 1 }, // 日本時間 12-03 23:30
  { family: 'f3', owner: 'account-1', firstAt: Date.UTC(2026, 10, 1), asks: 1 }, // 30 日より前
  { family: 'f4', owner: 'account-1', firstAt: Date.UTC(2026, 11, 2), asks: 1 },
  { family: 'f9', owner: 'account-2', firstAt: Date.UTC(2026, 11, 2), asks: 1 }, // 一覧に無い系列
];

void test('the report counts categories, connectable agents, people and owner kinds in one pass', async () => {
  const kindOf = await noahOwnerKinds(pairs.map(pair => pair.owner), 'reviewer-1', '', ownerScopeFor);
  const report = noahStatsReport({ entries, pairs, kindOf, now: NOW });
  assert.deepEqual(report.listed, { total: 5, connectable: 3, discovered: 2, both: 1, marketplace: 1 });
  const row = topic => report.topics.find(item => item.topic === topic);
  assert.deepEqual({ ...row('dev'), label: undefined }, { topic: 'dev', label: undefined, listed: 1, connectable: 1, external: 0, used: 1, people: 2, kinds: { reviewer: 1, account: 0, browser: 1 } });
  assert.equal(row('life').listed, 2); assert.equal(row('life').external, 2); assert.equal(row('life').used, 0);
  // 同じ Agent の 2 つの系列を同じ人が使っても、1 件・1 人。
  assert.equal(row('other').used, 1); assert.equal(row('other').people, 1);
  // いろいろは、表の最後。
  assert.equal(report.topics.at(-1).topic, 'other');
  assert.equal(report.usage.agentsUsed, 2);
  assert.equal(report.usage.people, 3);
  assert.deepEqual(report.usage.kinds, { reviewer: 1, account: 1, browser: 1 });
  assert.deepEqual(report.usage.agentsByPeople, { one: 1, twoToFour: 1, fiveOrMore: 0 });
  assert.deepEqual(report.usage.unlisted, { agents: 1, pairs: 1 });
  // 日付は日本時間。30 日より前の組は数えない。
  assert.deepEqual(report.usage.firstSuccessByDay, [{ day: '2026-12-02', pairs: 2 }, { day: '2026-12-03', pairs: 1 }, { day: '2026-12-04', pairs: 1 }]);
  assert.deepEqual(report.usage.top.map(item => [item.name, item.people]), [['A', 2], ['C', 1]]);
  assert.deepEqual(report.sources.map(item => [item.source, item.listed]), [['github', 1], ['hackernews', 1]]);
  // 人の ID は、返す物のどこにも入らない。
  const text = JSON.stringify(report);
  for (const owner of ['reviewer-1', 'noah-browser:abc', 'account-1', 'account-2']) assert.ok(!text.includes(owner), `${owner} が集計に出ています`);
});

void test('the public report contains only aggregate counts for the listed directory', () => {
  const report = noahPublicStatsReport(entries, pairs, NOW);
  assert.deepEqual(Object.keys(report), ['generatedAt', 'listed', 'topics', 'sources', 'usage']);
  assert.deepEqual(report.listed, { total: 5, connectable: 3 });
  assert.deepEqual(report.usage, { agentsUsed: 2, people: 3 });
  const dev = report.topics.find(row => row.topic === 'dev');
  assert.deepEqual(dev, { topic: 'dev', label: dev.label, listed: 1, connectable: 1, external: 0, used: 1, people: 2 });
  assert.deepEqual(report.sources.map(row => [row.source, row.listed]), [['github', 1], ['hackernews', 1]]);
  assert.ok(report.sources.every(row => Object.keys(row).sort().join(',') === 'label,listed,source'));
});

void test('public requests reuse the cached totals without reading usage or reviewer configuration again', async () => {
  let directoryReads = 0, usageReads = 0, saved;
  const server = loadRouteFixture(new URL('../lib/noah-stats-server.ts', import.meta.url), new Map([
    ['cloudflare:workers', {}],
    ['./fund-store', { database: () => ({ prepare: () => ({ all: async () => { usageReads++; return { results: pairs }; } }) }) }],
    ['./noah-agent-directory-server', { noahAgentDirectory: async () => { directoryReads++; return entries; } }],
    ['./noah-public-origin', { NOAH_PUBLIC_ORIGIN: 'https://fixture.test' }],
    ['./noah-intake-server', {}],
    ['./noah-intake-store', {}],
    ['./noah-stats', { NOAH_USE_PAIRS_SQL, noahPublicStatsReport }],
    ['./owner-intent', {}],
    ['./noah-home-signals-server', {}],
    // 作業票 297: 審査者だけの集計の物差し（読むだけ）。公開の集計は使わない。
    ['./noah-market-readiness', {}],
  ]));
  const storage = { open: async name => {
    assert.equal(name, 'noah-public-stats');
    return {
      match: async () => saved?.clone(),
      put: async (key, response) => {
        assert.equal(key, 'https://fixture.test/__noah-public-stats/v1');
        assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
        saved = response;
      },
    };
  } };

  const first = await server.noahPublicStatsServer(storage);
  const second = await server.noahPublicStatsServer(storage);
  assert.deepEqual(first.usage, { agentsUsed: 2, people: 3 });
  assert.deepEqual(second, first);
  assert.equal(directoryReads, 1);
  assert.equal(usageReads, 1);
});

void test('reviewers are recognised by id or by the pinned owner scope used in production', async () => {
  const scope = await ownerScopeFor('scoped-reviewer');
  const kindOf = await noahOwnerKinds(['scoped-reviewer', 'someone', 'noah-browser:x'], '', `${scope}, not-a-scope`, ownerScopeFor);
  assert.equal(kindOf('scoped-reviewer'), 'reviewer');
  assert.equal(kindOf('someone'), 'account');
  assert.equal(kindOf('noah-browser:x'), 'browser');
  // 印の形でない値は、審査者にしない。
  assert.equal((await noahOwnerKinds(['someone'], '', 'someone', ownerScopeFor))('someone'), 'account');
});

void test('the pairs query uses the same success rule as the public "people who used it" count', () => {
  const intake = readFileSync(new URL('../lib/noah-intake-store.ts', import.meta.url), 'utf8');
  assert.match(intake, /a\.state='succeeded'/);
  assert.match(NOAH_USE_PAIRS_SQL, /a\.state = 'succeeded'/);
  assert.match(NOAH_USE_PAIRS_SQL, /GROUP BY c\.family_key, c\.owner_id/);
});

void test('the stats API answers only reviewers and never caches', async () => {
  let owner = 'reviewer-1', fail = false, unavailable = false;
  const deps = new Map([
    ['@/lib/noah-intake-server', { noahIntakeDependencies: () => ({ reviewers: ['reviewer-1'], authenticate: async () => {
      if (unavailable) throw new Error('D1 down');
      if (!owner) throw new Error('UNAUTHORIZED');
      return owner;
    } }) }],
    ['@/lib/noah-stats-server', { noahStatsServer: async () => { if (fail) throw new Error('boom'); return { listed: { total: 1 } }; } }],
  ]);
  const route = loadRouteFixture(new URL('../app/api/noah/stats/route.ts', import.meta.url), deps);
  const get = () => route.GET(new Request('https://fixture.test/api/noah/stats'));
  const ok = await get();
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store, private');
  assert.deepEqual(await ok.json(), { listed: { total: 1 } });
  owner = 'someone'; assert.equal((await get()).status, 403);
  owner = ''; assert.equal((await get()).status, 401);
  owner = 'reviewer-1'; fail = true; assert.equal((await get()).status, 503);
  fail = false; unavailable = true; assert.equal((await get()).status, 503);
});

void test('the public summary opens in the list separately from the protected reviewer details', () => {
  const page = readFileSync(new URL('../app/noah/public-stats.tsx', import.meta.url), 'utf8');
  assert.match(readFileSync(new URL('../app/noah/page.tsx', import.meta.url), 'utf8'), /p\.stats === '1' && <PublicStats/);
  assert.match(page, /noahPublicStatsServer\(\)/);
  assert.doesNotMatch(page, /noahStatsServer\(\)/);
  assert.ok(existsSync(new URL('../app/noah/review/stats/internal/page.tsx', import.meta.url)));
  assert.equal(mainPageStatus('/noah/review/stats'), 404);
  assert.equal(mainPageStatus('/noah/review/stats/internal'), 200);
  assert.equal(mainPageStatus('/noah/review/stats/unlisted'), 404);
  assert.ok(!MAIN_DISCOVERY_PATHS.includes('/noah/review/stats/internal'));
  const layout = readFileSync(new URL('../app/noah/review/layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /deps\.reviewers\.includes\(owner\)/);
  assert.match(layout, /notFound\(\)/);
  const review = readFileSync(new URL('../components/noah-review.tsx', import.meta.url), 'utf8');
  assert.match(review, /href="\/noah\/review\/stats\/internal"/);
});
