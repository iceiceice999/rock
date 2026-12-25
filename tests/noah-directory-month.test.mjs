// 並び「この 1 か月」（docs/precedents/rulings/noah-home.md の W-noah-home-5・R-noah-home-06）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readNoahDirectory, selectNoahDirectory } from '../lib/noah-agent-directory.ts';
import { createNoahDirectoryApi } from '../lib/noah-agent-directory-api.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { world, familyId, hostOf } from './fixtures/noah/connect-world.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 25, 9);
const collected = (i, createdAt) => ({ id: 'github-' + i, source: 'github', name: 'Tool ' + i, summary: 'Works with documents', author: 'maker',
  url: 'https://github.com/a/tool-' + i, sourceUrl: 'https://github.com/a/tool-' + i, observedAt: NOW, expiresAt: NOW + DAY, ...(createdAt ? { createdAt } : {}) });
const bucket = items => ({ get: async key => key.endsWith('/github.json') ? { json: async () => ({ schema: 'noah-collection/1', source: 'github', collectedAt: NOW, items }) } : null });
const empty = { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) };
const names = entries => entries.map(entry => entry.card.name);

void test('直近 30 日に載った物だけを、新しい順。載った日が分からない物と、30 日より前の物は入れない', async () => {
  const start = Date.UTC(2026, 11, 25) - 30 * DAY;
  const entries = await readNoahDirectory({ db: empty, listed: true, now: () => NOW, bucket: bucket([
    collected(1, NOW - 5 * DAY), collected(2, NOW - DAY), collected(3), collected(4, start - 1), collected(5, start), collected(6, NOW)]) });
  assert.deepEqual(names(selectNoahDirectory(entries, '', '', 'month', NOW)), ['Tool 6', 'Tool 2', 'Tool 1', 'Tool 5']);
  // 同じ日の間は、時刻が進んでも、端のカードが抜けない（続きを読む間に並びが変わらない）。次の日には抜ける。
  assert.equal(selectNoahDirectory(entries, '', '', 'month', Date.UTC(2026, 11, 25, 23, 59)).length, 4);
  assert.equal(selectNoahDirectory(entries, '', '', 'month', Date.UTC(2026, 11, 26)).length, 3);
  assert.deepEqual(names(selectNoahDirectory(entries, '', 'tool', 'month', NOW)).sort(), ['Tool 1', 'Tool 2', 'Tool 5', 'Tool 6'], '検索でも、同じ範囲');
  assert.deepEqual(selectNoahDirectory([], '', '', 'month', NOW), []);
});

void test('同じ時刻に載った物は id の順。読む順が変わっても、並びは変わらない', async () => {
  const entries = await readNoahDirectory({ db: empty, listed: true, now: () => NOW, bucket: bucket(Array.from({ length: 12 }, (_, i) => collected(i, NOW - DAY))) });
  const ids = list => selectNoahDirectory(list, '', '', 'month', NOW).map(entry => entry.card.id);
  assert.deepEqual(ids(entries), ids([...entries].reverse()));
  assert.deepEqual(ids(entries), [...ids(entries)].sort((a, b) => a.localeCompare(b)));
});

void test('Noah の台帳の物は、初めて見た時を載った日にする（「接続できる」で絞っても同じ順）', async t => {
  const w = await world(t, Object.fromEntries([1, 2, 3].map(i => [hostOf(i), mcpServer({ tools: [tool('lookup')] })])));
  const now = w.f.time();
  [[1, now - 40 * DAY], [2, now - 9 * DAY], [3, now - 2 * DAY]].forEach(([i, at]) => w.f.sql.prepare(`UPDATE noah_intake_candidates SET first_seen_at=?
    WHERE id=(SELECT representative_id FROM noah_intake_families WHERE id=?)`).run(at, familyId(i)));
  const entries = await readNoahDirectory({ db: w.f.db, listed: true, now: () => now });
  for (const source of ['', 'noah']) assert.deepEqual(selectNoahDirectory(entries, source, '', 'month', now).map(entry => entry.card.id), [familyId(3), familyId(2)], source);
});

async function api(t, count = 45) {
  const w = await world(t, []);
  let entries = await readNoahDirectory({ db: empty, listed: true, now: () => NOW, bucket: bucket(Array.from({ length: count }, (_, i) => collected(i, NOW - Math.floor(i / 7) * DAY))) });
  const handler = createNoahDirectoryApi({ db: w.f.db, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], now: () => NOW,
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true' }), directory: async () => entries });
  const get = async query => { const response = await handler(new Request('https://noah.test/api/noah/discover?' + query)); return { status: response.status, ...await response.json() }; };
  return { get, change: next => { entries = next(entries); } };
}

void test('続きの頁で、同じカードが 2 回出ず、1 枚も抜けない。日本語でも、載った日の無い小さな Agent を混ぜない', async t => {
  const { get } = await api(t);
  const seen = [];
  let page = await get('order=month&lang=ja');
  assert.equal(page.total, 45);
  seen.push(...page.items);
  while (page.nextCursor) { page = await get('order=month&lang=ja&cursor=' + page.nextCursor); assert.equal(page.status, 200); seen.push(...page.items); }
  assert.equal(seen.length, 45);
  assert.equal(new Set(seen.map(card => card.feedbackId)).size, 45);
  assert.ok(seen.every(card => !card.instant && !card.homeVideo));
});

void test('並びの印に、並べ方の名前が入る。ほかの並べ方の続きには使えず、並びが変わったら読み直しを知らせる', async t => {
  const { get, change } = await api(t);
  const month = await get('order=month'), newest = await get('order=new');
  assert.deepEqual(month.items.map(card => card.id), newest.items.map(card => card.id), '並びの中身が同じでも');
  assert.notEqual(month.nextCursor, newest.nextCursor);
  assert.equal((await get('order=new&cursor=' + month.nextCursor)).status, 409);
  change(entries => entries.slice(1));
  const changed = await get('order=month&cursor=' + month.nextCursor);
  assert.equal(changed.status, 409);
  assert.equal(changed.restart, true);
  for (const order of ['price', 'ranking', 'toString', '']) assert.equal((await get('order=' + order)).status, 400, order);
});
