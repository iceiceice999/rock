// 仕様書 250 の 2.1: 「文字整形Agent（購入テスト）」は審査者にだけ出す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readNoahDirectory } from '../lib/noah-agent-directory.ts';
import { createNoahDirectoryApi } from '../lib/noah-agent-directory-api.ts';
import { AKIRA_DEMO_PACKAGE } from '../lib/sky-akira-demo.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { world } from './fixtures/noah/connect-world.mjs';

const NOW = Date.UTC(2026, 10, 22);
const collected = (i, extra = {}) => ({
  id: 'github-' + i, source: 'github', name: 'Tool ' + i, summary: 'Works with documents', author: 'maker',
  url: 'https://github.com/a/tool-' + i, sourceUrl: 'https://github.com/a/tool-' + i, observedAt: NOW, expiresAt: NOW + 86_400_000, ...extra,
});
const bucket = records => ({ get: async key => {
  const source = key.split('/').at(-1).replace('.json', '');
  return records[source] ? { json: async () => ({ schema: 'noah-collection/1', source, collectedAt: NOW, items: records[source] }) } : null;
} });
const db = rows => ({ prepare: () => ({ first: async () => null, all: async () => ({ results: rows }) }) });
const DEMO_NAME = '文字整形Agent（購入テスト）';

async function directoryWithDemo() {
  const entries = await readNoahDirectory({ db: db([]), bucket: bucket({ github: Array.from({ length: 25 }, (_, i) => collected(i)) }), now: () => NOW, listed: true });
  // 一覧の末尾にある 1 枚を、購入テストのカードにする（審査者のホームでは 1 枚目に来るはず）。
  const last = entries.at(-1);
  last.card = { ...last.card, name: DEMO_NAME, summary: '文字を整える購入テスト', marketplace: { ...last.card.marketplace, key: AKIRA_DEMO_PACKAGE } };
  return entries;
}

async function call(t, owner) {
  const w = await world(t, []);
  const entries = await directoryWithDemo();
  const api = createNoahDirectoryApi({
    db: w.f.db,
    authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    reviewers: ['reviewer-a'],
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true' }),
    now: () => NOW,
    directory: async () => entries,
  });
  return async query => {
    const response = await api(new Request('https://noah.test/api/noah/discover?' + query));
    assert.equal(response.status, 200);
    return response.json();
  };
}

const names = async (get, query) => {
  const out = [];
  let page = await get(query);
  out.push(...page.items.map(card => card.name));
  while (page.nextCursor) { page = await get(query + '&cursor=' + page.nextCursor); out.push(...page.items.map(card => card.name)); }
  return out;
};

void test('登録なしの人には、購入テストのカードが一覧にも検索にも出ない', async t => {
  const get = await call(t, null);
  for (const query of ['homeVideos=1', '', 'q=' + encodeURIComponent('文字整形'), 'order=new', 'homeVideos=1&firstJobs=1']) {
    assert.ok(!(await names(get, query)).includes(DEMO_NAME), query);
  }
  const home = await get('homeVideos=1&firstJobs=1');
  assert.ok(!JSON.stringify(home.firstJobs ?? null).includes(AKIRA_DEMO_PACKAGE));
});

void test('審査者には、購入テストのカードがホームの 1 枚目に出る', async t => {
  const get = await call(t, 'reviewer-a');
  const home = await get('homeVideos=1');
  assert.equal(home.items[0].name, DEMO_NAME);
  assert.equal(home.items[0].marketplace.key, AKIRA_DEMO_PACKAGE);
  // 検索の照合そのものは当たる（登録なしの人で出ないのは、外したため）。
  assert.ok((await names(get, 'q=' + encodeURIComponent('文字整形'))).includes(DEMO_NAME));
});

void test('登録なしの人の total は、審査者の total より 1 少ない。続きの頁も外した一覧で数える', async t => {
  const visitor = await call(t, null);
  const reviewer = await call(t, 'reviewer-a');
  const [a, b] = [await visitor('homeVideos=1'), await reviewer('homeVideos=1')];
  assert.equal(a.total, b.total - 1);
  assert.equal(a.total, 24);
  const all = await names(visitor, 'homeVideos=1');
  assert.equal(all.length, a.total);
  assert.equal(new Set(all).size, a.total);
});
