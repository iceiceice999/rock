// 仕様書 251 の 2.4: 保存先ができる前に登録なしで読んだ一覧を、保存先ができた本人が続けて読める。?scope=1 は本人の印だけを返す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readNoahDirectory } from '../lib/noah-agent-directory.ts';
import { createNoahDirectoryApi } from '../lib/noah-agent-directory-api.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { world } from './fixtures/noah/connect-world.mjs';

const NOW = Date.UTC(2026, 10, 22);
const collected = i => ({
  id: 'github-' + i, source: 'github', name: 'Tool ' + i, summary: 'Works with documents', author: 'maker',
  url: 'https://github.com/a/tool-' + i, sourceUrl: 'https://github.com/a/tool-' + i, observedAt: NOW, expiresAt: NOW + 86_400_000,
});
const bucket = records => ({ get: async key => {
  const source = key.split('/').at(-1).replace('.json', '');
  return records[source] ? { json: async () => ({ schema: 'noah-collection/1', source, collectedAt: NOW, items: records[source] }) } : null;
} });
const db = rows => ({ prepare: () => ({ first: async () => null, all: async () => ({ results: rows }) }) });

async function setup(t) {
  const w = await world(t, []);
  const entries = await readNoahDirectory({ db: db([]), bucket: bucket({ github: Array.from({ length: 30 }, (_, i) => collected(i)) }), now: () => NOW, listed: true });
  // 1 枚だけ系列を持たせる（本人が「表示しない」にできるカード）。
  entries[25] = { ...entries[25], families: ['family-25'] };
  let owner = null, reads = 0;
  const hidden = new Map();
  // 本人が「表示しない」にした系列（一覧の API が読む表だけを、試験の中で持つ）。
  const database = { ...w.f.db, prepare: sql => /FROM noah_pin_hidden WHERE owner_id=\?/.test(sql)
    ? { bind: id => ({ all: async () => ({ results: (hidden.get(id) ?? []).map(family_id => ({ family_id })) }) }) }
    : w.f.db.prepare(sql) };
  const handler = createNoahDirectoryApi({
    db: database,
    authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    reviewers: [],
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true' }),
    now: () => NOW,
    directory: async () => { reads++; return entries; },
  });
  const get = async query => { const response = await handler(new Request('https://noah.test/api/noah/discover?' + query)); return { status: response.status, headers: response.headers, ...await response.json() }; };
  return { get, as: id => { owner = id; }, hide: (id, family) => hidden.set(id, [...(hidden.get(id) ?? []), family]), reads: () => reads };
}

for (const query of ['q=&source=&order=hot&cursor=0&lang=ja&firstJobs=1&homeVideos=1', 'q=&source=&order=new&cursor=0&lang=en', 'q=&source=&order=hot&cursor=0']) {
  void test(`a first page read before the workspace existed continues for the new owner when the order is the same (${query})`, async t => {
    const s = await setup(t);
    const first = await s.get(query);
    assert.equal(first.status, 200); assert.equal(first.ownerScope, null); assert.ok(first.nextCursor);
    s.as('browser-owner');
    const second = await s.get(query.replace('cursor=0', 'cursor=' + first.nextCursor));
    assert.equal(second.status, 200, second.error);
    assert.equal(second.ownerScope, await ownerScopeFor('browser-owner'));
    const ids = [...first.items, ...second.items].map(item => item.feedbackId ?? item.id);
    assert.equal(new Set(ids).size, ids.length, 'no card is repeated');
    // 本人の続きの印は、本人の物（もう一度、登録なしの人として数え直さなくても続く）。
    if (second.nextCursor) assert.equal((await s.get(query.replace('cursor=0', 'cursor=' + second.nextCursor))).status, 200);
  });
}

void test('the anonymous cursor is refused when the owner order differs (a hidden card), and another owner cannot reuse an owner cursor', async t => {
  const s = await setup(t);
  const query = 'q=&source=&order=new&cursor=0&lang=en';
  const first = await s.get(query);
  s.hide('browser-owner', 'family-25');
  s.as('browser-owner');
  const refused = await s.get(query.replace('cursor=0', 'cursor=' + first.nextCursor));
  assert.equal(refused.status, 409); assert.equal(refused.restart, true);
  assert.equal(refused.ownerScope, await ownerScopeFor('browser-owner'));
  // 本人の 1 頁目の印を、別の本人は使えない（今のとおり）。
  const mine = await s.get(query);
  s.as('someone-else');
  assert.equal((await s.get(query.replace('cursor=0', 'cursor=' + mine.nextCursor))).status, 409);
  // 本人の印を、登録なしの人は使えない（逆の向きは受けない）。
  s.as(null);
  assert.equal((await s.get(query.replace('cursor=0', 'cursor=' + mine.nextCursor))).status, 409);
});

void test('?scope=1 returns only the owner scope, without reading the directory', async t => {
  const s = await setup(t);
  const anonymous = await s.get('scope=1');
  assert.equal(anonymous.status, 200); assert.deepEqual({ ownerScope: anonymous.ownerScope }, { ownerScope: null });
  assert.equal(anonymous.items, undefined);
  assert.match(anonymous.headers.get('cache-control'), /no-store/); assert.match(anonymous.headers.get('cache-control'), /private/);
  s.as('browser-owner');
  const owner = await s.get('scope=1');
  assert.equal(owner.status, 200); assert.equal(owner.ownerScope, await ownerScopeFor('browser-owner'));
  assert.equal(s.reads(), 0, 'the directory is not read');
});
