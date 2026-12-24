// 売り買いを開けられるかの物差し（lib/noah-market-readiness.ts）。作業票 297（旧 292）。設計: docs/noah/memo-20261214-design.md の 4.2・4.3。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_MARKET_READINESS, noahAgentReady, noahMarketReadiness, noahMarketReadinessFromRows, noahReadinessFacts } from '../lib/noah-market-readiness.ts';
import { POINT_MARKET_MIN_PEOPLE } from '../lib/noah-point-market.ts';

const good = { people: 20, jobs30d: 30, delivered: 0.8, listedDays: 30, comments: 5 };

void test('297: the candidate numbers are the design numbers, and people equals the market threshold', () => {
  assert.deepEqual({ ...NOAH_MARKET_READINESS }, { people: POINT_MARKET_MIN_PEOPLE, jobs30d: 30, delivered: 0.8, listedDays: 30, comments: 5, target: 100 });
});

void test('297: an Agent is good only when all five hold; a missing value never counts as good', () => {
  assert.equal(noahAgentReady(good), true);
  for (const key of Object.keys(good)) {
    assert.equal(noahAgentReady({ ...good, [key]: good[key] - (key === 'delivered' ? 0.01 : 1) }), false, key);
    assert.equal(noahAgentReady({ ...good, [key]: null }), null, key);
  }
  assert.equal(noahAgentReady({ ...good, people: 3, comments: null }), false);
});

void test('297: unmeasurable criteria make the count null (the screen says 測れません) instead of 0', () => {
  const rows = { listed: ['a', 'b'], people: new Map([['a', 25]]), asks30d: new Map([['a', { ok: 40, done: 45 }]]), comments: new Map([['a', 9]]), listedDays: null };
  const result = noahMarketReadinessFromRows(rows);
  assert.deepEqual(result, { ready: null, target: 100, open: null, unmeasured: ['listedDays'], agents: 2 });
  assert.deepEqual(noahReadinessFacts(rows), [
    { people: 25, jobs30d: 40, delivered: 40 / 45, listedDays: null, comments: 9 },
    { people: 0, jobs30d: 0, delivered: null, listedDays: null, comments: 0 },
  ]);
});

void test('297: with every table readable the count is the number of good Agents, and open needs the target', () => {
  const many = Array.from({ length: 100 }, () => good);
  assert.deepEqual(noahMarketReadiness(many), { ready: 100, target: 100, open: true, unmeasured: [], agents: 100 });
  assert.deepEqual(noahMarketReadiness([...many.slice(1), { ...good, comments: 0 }]), { ready: 99, target: 100, open: false, unmeasured: [], agents: 100 });
  assert.deepEqual(noahMarketReadiness([]).ready, null);
});

void test('297: the measure only reads: the server code never writes and never touches the switch', () => {
  const server = readFileSync(new URL('../lib/noah-stats-server.ts', import.meta.url), 'utf8');
  const measure = readFileSync(new URL('../lib/noah-market-readiness.ts', import.meta.url), 'utf8');
  const block = server.slice(server.indexOf('async function readinessRows'), server.indexOf('export async function noahPublicStatsServer'));
  assert.ok(block.length > 100);
  assert.doesNotMatch(block, /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/u);
  assert.doesNotMatch(block + measure, /NOAH_MARKET_PHASE\s*=|\.run\(|\.batch\(/u);
});
