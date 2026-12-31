import test from 'node:test';
import assert from 'node:assert/strict';
import { requestUser } from '../lib/request-auth.ts';
import { createSky300FindApi } from '../lib/sky300-find-api.ts';
import { sky300Find, sky300FindFromPrompt, sky300FindInput } from '../lib/sky300-find.ts';
import { run as pc } from '../toolkits/sky-mcp-connector/sky300/tools.mjs';

const url = 'https://noah.test/api/sky/sky300';
const origin = new URL(url).origin;
const lookup = (body, headers = {}) => new Request(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
  body: JSON.stringify(body),
});
const check = (query, mode = 'local', on = '2026-12-25') =>
  sky300Find(sky300FindInput({ query, mode }), Date.parse(on));

void test('Cloud and PC use the same ledger filters. Cloud returns a maximum of three read-only evidence records', () => {
  for (const input of [{ query: 'アイコン', mode: 'local' }, { query: 'heart', mode: 'review' }, { query: '32', mode: 'api' }, { query: '文書', mode: 'review' }]) {
    const result = check(input.query, input.mode);
    assert.deepEqual(result.candidates.map(c => c.id), pc('sky300_find', input).candidates.map(c => c.id));
    assert.equal(result.tool, 'sky300_find');
    assert.ok(result.candidates.length <= 3);
    for (const candidate of result.candidates) {
      assert.match(candidate.checked, /^\d{4}-\d{2}-\d{2}$/u);
      assert.ok(candidate.sources.every(url => url.startsWith('https://')));
      for (const key of ['tools', 'local', 'example', 'execute', 'costYen']) assert.ok(!(key in candidate));
    }
  }
  const excluded = [ ...Array(300) ].map((_, index) => index + 1).filter(id => !pc('sky300_find', {query: String(id), mode: 'review'}).total);
  assert.equal(excluded.length, 2);
  for (const id of excluded) {
    assert.deepEqual(check(String(id), 'review').candidates, []);
    assert.deepEqual(check(String(id), 'api').candidates, []);
    assert.deepEqual(check(String(id)).candidates, []);
  }
});

void test('PC format keywords find the same candidates in the cloud without returning tool operations', () => {
  for (const [query, id] of [['writer', 91], ['pandoc', 94], ['obsidian', 208], ['drawio', 210], ['mermaid', 211]]) {
    const matches = check(query).candidates;
    assert.deepEqual(matches.map(candidate => candidate.id), pc('sky300_find', { query }).candidates.map(candidate => candidate.id));
    assert.deepEqual(matches.map(candidate => candidate.id), [id]);
    assert.ok(matches.every(candidate => !('tools' in candidate) && !('local' in candidate)));
  }
});

void test('only a complete one-line Sky300 instruction invokes keyword search', () => {
  for (const [prompt, query] of [
    ['Sky300でアイコンを調べて', 'アイコン'],
    ['Ｓｋｙ３００で「HEROICONS」を検索してください。', 'heroicons'],
    [' Sky300 で archive.org を調べて。 ', 'archive.org'],
    ['sky300で 32 を検索して!', '32'],
  ]) assert.deepEqual(sky300FindFromPrompt(prompt), { query, mode: 'review' });
  for (const prompt of [
    'Sky300について教えて', 'アイコンをSky300で調べて', '「Sky300でアイコンを調べて」',
    'Sky300でアイコンを調べないで', 'Sky300で検索せずアイコンを調べて',
    'Sky300でアイコンを調べないでフォントを調べて', 'Sky300でアイコンを調べてから投稿して',
    'Sky300でアイコンを調べて。実行は不要です', 'メモ\nSky300でフォントを調べて',
    'Sky300でフォントを調べて\n', 'Sky300でhttps://example.test/を検索して',
    'Sky300で' + '長'.repeat(49) + 'を調べて',
  ]) assert.equal(sky300FindFromPrompt(prompt), null, prompt);
});

void test('mark conditions for recheck strictly after 90 UTC days and do not invent missing evidence', () => {
  assert.equal(check('32', 'review', '2027-03-25').candidates[0].recheck, false);
  const [older] = check('32', 'review', '2027-03-26').candidates;
  assert.equal(older.recheck, true);
  assert.equal(older.notice, '要再確認');
  assert.equal(older.checked, '2026-12-25');
  assert.equal(check('32', 'review', '2026-12-24').candidates[0].recheck, true);
  assert.match(check('no-resource-matches').guidance, /記憶で補わず/u);
});

void test('the read-only route rejects anonymous, cross-site, malformed, oversized and execution inputs before searching', async () => {
  let reads = 0;
  const handler = createSky300FindApi(async request => {
    if (request.headers.get('x-owner') !== 'test-owner') throw new Error('UNAUTHORIZED');
    return 'test-owner';
  }, (...args) => {
    reads++;
    return sky300Find(...args);
  });
  assert.equal((await handler(lookup({ query: '32' }))).status, 401);
  const owner = { 'x-owner': 'test-owner' };
  assert.equal((await handler(lookup({ query: '32' }, { ...owner, Origin: 'https://other.test' }))).status, 403);
  assert.equal((await handler(lookup({ query: 'x'.repeat(2000) }, owner))).status, 413);
  assert.equal((await handler(lookup({ query: '32', mode: null }, owner))).status, 400);
  assert.equal((await handler(lookup({ query: '', execute: 'sky300_icon' }, owner))).status, 400);
  assert.equal((await handler(new Request(url))).status, 405);
  assert.equal(reads, 0);
  const unavailable = createSky300FindApi(async () => 'test-owner', input => sky300Find(input, Date.now(), []));
  const failure = await unavailable(lookup({ query: '32' }));
  assert.equal(failure.status, 503);
  assert.match((await failure.json()).guidance, /記憶で補わず/u);
  const ok = await handler(lookup({ query: '32' }, owner));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.equal((await ok.json()).candidates[0].id, 32);
  assert.equal(reads, 1);
});

void test('the existing identity boundary rejects a request without valid credentials and admits a fixture identity', async () => {
  const route = createSky300FindApi(requestUser);
  const unauthorized = await route(lookup({ query: '32' }, { Authorization: 'Bearer fixture-without-identity' }));
  assert.equal(unauthorized.status, 401);
  const response = await route(lookup({ query: '32' }, { 'oai-authenticated-user-id': 'fixture-owner' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).candidates[0].id, 32);
});

void test('1,000 concurrent authenticated lookups return only the independent requested evidence', async () => {
  const handler = createSky300FindApi(async request => request.headers.get('x-owner'));
  const replies = await Promise.all(Array.from({ length: 1000 }, async (_, i) => {
    const id = i % 2 === 0 ? 32 : 47;
    const response = await handler(lookup({ query: String(id), mode: 'review' }, { 'x-owner': 'fixture-' + i }));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).candidates.map(c => c.id), [id]);
    return response;
  }));
  assert.equal(replies.length, 1000);
});

void test('根拠がない候補と実在しない確認日は新しい確認に数えない', async () => {
  const { default: ledger } = await import('../toolkits/sky-mcp-connector/sky300/catalog.json', { with: { type: 'json' } });
  const row = ledger.find(item => item.id === 32);
  const candidate = patch => sky300Find({ query: '32', mode: 'review' }, Date.parse('2027-03-05'),
    [{ ...row, ...patch }]).candidates[0];
  assert.equal(candidate({ checked: '2027-02-29' }).recheck, true);
  assert.equal(candidate({ checked: '2027-02-28' }).recheck, false);
  assert.equal(candidate({ sources: [] }).recheck, true);
  const mixed = candidate({ sources: ['bad', 'http://example.org/', 'https://example.org/'] });
  assert.equal(mixed.recheck, true);
  assert.deepEqual(mixed.sources, ['https://example.org/']);
});

void test('完全一致を先頭にし、根拠を失った操作候補をPCとクラウドの両方で除外する', async () => {
  const { default: ledger } = await import('../toolkits/sky-mcp-connector/sky300/catalog.json', { with: { type: 'json' } });
  const { withExample } = await import('../toolkits/sky-mcp-connector/sky300/tools.mjs');
  const row = ledger.find(item => item.id === 32);
  const rows = ['a', 'b', 'c', ''].map((prefix, i) => ({ ...row, id: i + 1, name: prefix + 'sample.org' }));
  const find = items => sky300Find({ query: 'sample.org', mode: 'local' }, Date.parse(row.checked), items);
  assert.deepEqual(find(rows).candidates.map(r => r.id), [4, 1, 2]);
  for (const sources of [null, [], ['https://user:pass@example.org'], ['https://in valid'], ['http://example.org']]) {
    const broken = { ...rows[3], sources };
    assert.deepEqual(find([broken]).candidates, []);
    assert.deepEqual(withExample(broken).tools, []);
    assert.equal(withExample(broken).local, undefined);
  }
});

void test('PCも古い確認日と未来の確認日を要再確認にする', async () => {
  const { withExample } = await import('../toolkits/sky-mcp-connector/sky300/tools.mjs');
  const row = pc('sky300_find', { query: '32' }).candidates[0];
  for (const checked of ['2000-01-01', '2999-01-01']) {
    assert.equal(withExample({ ...row, checked }).notice, '要再確認');
  }
});
