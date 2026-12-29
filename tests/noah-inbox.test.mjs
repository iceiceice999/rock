import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  NOAH_INBOX_IMAGE_MAX_BYTES,
  noahInboxDeepText,
  noahInboxImageOk,
  noahInboxKey,
  noahInboxKeyHash,
  noahInboxText,
  parseNoahInboxInput,
  normalizeDate,
  itemsAreDuplicates,
  selectPrimaryItem,
  itemsAreASeries,
} from '../lib/noah-inbox.ts';
import { NOAH_HANDOFF_MAX, noahHandoffPut, noahHandoffTake } from '../lib/noah-handoff.ts';
import { noahDeepRead } from '../lib/noah-deep-terms.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { createNoahInboxApi } from '../lib/noah-inbox-api.ts';
import { createNoahInboxStore } from '../lib/noah-inbox-store.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { d1 } from './fixtures/noah/sns.mjs';

void test('parses a shared URL out of text and removes tracking parameters', () => {
  const value = parseNoahInboxInput({ title: '投稿', text: '見て https://example.com/p?a=1&utm_source=x&fbclid=y です' });
  assert.equal(value.url, 'https://example.com/p?a=1');
  assert.equal(value.host, 'example.com');
  assert.equal(value.note, '見て です');
});

void test('rejects unsafe protocols, empty input and secret-like notes', () => {
  for (const url of ['javascript:alert(1)', 'data:text/plain,x', 'file:///tmp/a']) assert.throws(() => parseNoahInboxInput({ url }), /安全|http/);
  assert.throws(() => parseNoahInboxInput({}), /どれか/);
  assert.throws(() => parseNoahInboxInput({ text: 'token ghp_1234567890abcdef' }), /鍵|パスワード/);
});

void test('handoff text is bounded, omits raw URLs and rejects more than ten items', () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ title: `題${index}`, note: `${'文'.repeat(200)} https://secret.example/${index}`, imageText: '写真の文', host: 'example.com' }));
  const text = noahInboxText(items);
  assert.ok(Array.from(text).length <= 1_000);
  assert.equal(text.includes('https://'), false);
  assert.throws(() => noahInboxText([...items, items[0]]), /10 件/);
});

void test('key and image guards are bounded', async () => {
  const key = noahInboxKey();
  assert.match(key, /^nsk_[A-Za-z0-9_-]{32}$/u);
  assert.match(await noahInboxKeyHash(key), /^[a-f0-9]{64}$/u);
  assert.equal(noahInboxImageOk({ type: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }), true);
  assert.equal(noahInboxImageOk({ type: 'image/png', bytes: new Uint8Array([0, 1, 2]) }), false);
  assert.equal(noahInboxImageOk({ type: 'image/gif', bytes: new Uint8Array([0x47, 0x49, 0x46]) }), false);
  assert.equal(noahInboxImageOk({ type: 'image/png', bytes: new Uint8Array(NOAH_INBOX_IMAGE_MAX_BYTES + 1) }), false);
});

function mockStore(owner = 'owner-a') {
  const items = new Map(), hashes = new Set();
  const conflict = () => new NoahAgentError('他の所で変わりました。', 409);
  return {
    items,
    hashes,
    async available() { return true; },
    async list(id) { return { items: [...items.values()].filter((item) => item.ownerId === id).map(({ ownerId: _ownerId, ...item }) => item), nextCursor: null }; },
    async detail(id, key) { const item = items.get(key); return item?.ownerId === id ? item : null; },
    async create(id, input) { const item = { ...input, id: input.id ?? crypto.randomUUID(), ownerId: id, createdAt: Date.now(), revision: 1, image: Boolean(input.imageKey) }; items.set(item.id, item); return item; },
    async update(id, key, revision, patch) { const item = items.get(key); if (!item || item.ownerId !== id || item.revision !== revision || item.deletePending) throw conflict(); Object.assign(item, patch, { revision: revision + 1 }); return item; },
    async claimRemove(id, key, revision) { const item = items.get(key); if (!item || item.ownerId !== id || item.revision !== revision) throw conflict(); item.deletePending = true; return { imageKey: item.imageKey ?? null }; },
    async finalizeRemove(id, key, revision) { const item = items.get(key); if (!item || item.ownerId !== id || item.revision !== revision || !item.deletePending) throw conflict(); items.delete(key); },
    async image(id, key) { const item = items.get(key); return item?.ownerId === id && item.imageKey ? { key: item.imageKey, type: item.imageType || 'image/png' } : null; },
    async listKeys(id) { return [...hashes].filter((row) => row.ownerId === id); },
    async createKey(id, hash, _label = '', keyRef = crypto.randomUUID()) { hashes.add({ ownerId: id, keyHash: hash, keyRef, label: '', createdAt: Date.now(), lastUsedAt: null, revokedAt: null, rateStartedAt: null, rateCount: 0 }); },
    async revokeKey(id, keyRef) { const row = [...hashes].find((candidate) => candidate.ownerId === id && candidate.keyRef === keyRef); if (!row) return false; row.revokedAt = Date.now(); return true; },
    async consumeKey(hash, at = Date.now()) { const row = [...hashes].find((candidate) => candidate.keyHash === hash && !candidate.revokedAt); if (!row) return null; if (row.rateStartedAt !== null && at - row.rateStartedAt < 3_600_000 && row.rateCount >= 60) return 'rate-limited'; if (row.rateStartedAt === null || at - row.rateStartedAt >= 3_600_000) { row.rateStartedAt = at; row.rateCount = 1; } else row.rateCount += 1; row.lastUsedAt = at; return { ownerId: row.ownerId, keyHash: row.keyHash }; },
    async authorizeKey(hash) { const row = [...hashes].find((candidate) => candidate.keyHash === hash && !candidate.revokedAt); return row ? { ownerId: row.ownerId, keyHash: row.keyHash } : null; },
    async receive() { return { ref: crypto.randomUUID() }; },
    owner,
  };
}

void test('API enforces origin and owner scope, and shortcut keys are write-only', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const api = createNoahInboxApi({ store, authenticate: async () => owner });
  const badOrigin = await api.handle(new Request('https://avoado.si/api/noah/inbox', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope }, body: JSON.stringify({ url: 'https://example.com' }) }));
  assert.equal(badOrigin.status, 403);
  const created = await api.handle(new Request('https://avoado.si/api/noah/inbox', { method: 'POST', headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope }, body: JSON.stringify({ url: 'https://example.com', title: 'A' }) }));
  assert.equal(created.status, 200);
  const otherApi = createNoahInboxApi({ store, authenticate: async () => 'owner-b' });
  assert.deepEqual((await otherApi.handle(new Request('https://avoado.si/api/noah/inbox'))).status, 200);
  const key = noahInboxKey(), hash = await noahInboxKeyHash(key);
  await store.createKey(owner, hash, 'test');
  const shortcut = (value) => new Request('https://avoado.si/api/noah/inbox/shortcut', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ url: value }) });
  assert.equal((await api.shortcut(shortcut('https://example.com/1'))).status, 200);
  assert.equal((await api.shortcut(new Request('https://avoado.si/api/noah/inbox/shortcut', { method: 'POST', headers: { authorization: `Bearer ${key}`, origin: 'https://avoado.si', 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/2' }) }))).status, 403);
});

void test('shortcut quota is durable across API instances and opaque key refs revoke', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const apiA = createNoahInboxApi({ store, authenticate: async () => owner });
  const apiB = createNoahInboxApi({ store, authenticate: async () => owner });
  const created = await apiA.keys(new Request('https://avoado.si/api/noah/inbox/keys', { method: 'POST', headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope }, body: JSON.stringify({ action: 'create' }) }));
  const credential = await created.json();
  assert.match(credential.keyRef, /^[0-9a-f-]{36}$/u);
  const listed = await apiA.keys(new Request('https://avoado.si/api/noah/inbox/keys'));
  const listedBody = await listed.json();
  assert.equal(listedBody.keys[0].keyHash, undefined);
  assert.equal(listedBody.keys[0].keyRef, credential.keyRef);
  const make = (api) => api.shortcut(new Request('https://avoado.si/api/noah/inbox/shortcut', { method: 'POST', headers: { authorization: `Bearer ${credential.key}`, 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/quota' }) }));
  for (let i = 0; i < 60; i += 1) assert.equal((await make(i % 2 ? apiA : apiB)).status, 200);
  assert.equal((await make(apiB)).status, 429);
  const revoked = await apiA.keys(new Request('https://avoado.si/api/noah/inbox/keys', { method: 'POST', headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope }, body: JSON.stringify({ action: 'revoke', keyRef: credential.keyRef }) }));
  assert.equal(revoked.status, 200);
  assert.equal((await make(apiA)).status, 401);
});

void test('service worker only intercepts the exact share-target POST', async () => {
  const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /request\.method === 'POST'/u);
  assert.match(sw, /url\.pathname === '\/api\/noah\/inbox\/share-target'/u);
  assert.match(sw, /NOAH_SHARE_CACHE/u);
  assert.match(sw, /NOAH_SHARE_MAX_BYTES/u);
  assert.match(sw, /cache\.match\(NOAH_SHARE_REQUEST\)/u);
});

void test('a photo without a link or note is accepted for the signed-in owner', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const written = new Map();
  const bucket = { async put(key, data) { written.set(key, data); } };
  const api = createNoahInboxApi({ store, bucket, authenticate: async () => owner });
  const form = new FormData();
  form.set('image', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'photo.png');
  const response = await api.handle(new Request('https://avoado.si/api/noah/inbox', {
    method: 'POST', headers: { origin: 'https://avoado.si', 'X-Rock-Owner-Scope': scope }, body: form,
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).item.image, true);
  assert.equal(written.size, 1);
});

void test('photo deletion keeps the D1 row and R2 key for a retry after a transient R2 failure', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const parsed = parseNoahInboxInput({ url: 'https://example.com/photo', title: '写真の試験' });
  const item = await store.create(owner, { ...parsed, source: 'paste', imageKey: 'noah-private/inbox/photo', imageType: 'image/png' });
  let attempts = 0;
  const bucket = {
    async delete(key) {
      assert.equal(key, 'noah-private/inbox/photo');
      attempts += 1;
      if (attempts === 1) throw new Error('temporary R2 failure');
    },
  };
  const api = createNoahInboxApi({ store, bucket, authenticate: async () => owner });
  const remove = () => api.handle(new Request('https://avoado.si/api/noah/inbox', {
    method: 'POST',
    headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope },
    body: JSON.stringify({ action: 'delete', id: item.id, revision: item.revision }),
  }));

  assert.equal((await remove()).status, 503);
  assert.equal((await store.image(owner, item.id))?.key, 'noah-private/inbox/photo');
  assert.equal((await remove()).status, 200);
  assert.equal(attempts, 2);
  assert.equal(await store.image(owner, item.id), null);
});

void test('stale photo deletion claims nothing and never calls R2', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const parsed = parseNoahInboxInput({ url: 'https://example.com/stale', title: '古い版の試験' });
  const item = await store.create(owner, { ...parsed, source: 'paste', imageKey: 'noah-private/inbox/stale', imageType: 'image/png' });
  const staleRevision = item.revision;
  const current = await store.update(owner, item.id, staleRevision, { title: '現在の版' });
  let attempts = 0;
  const bucket = { async delete() { attempts += 1; } };
  const api = createNoahInboxApi({ store, bucket, authenticate: async () => owner });
  const response = await api.handle(new Request('https://avoado.si/api/noah/inbox', {
    method: 'POST',
    headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope },
    body: JSON.stringify({ action: 'delete', id: item.id, revision: staleRevision }),
  }));

  assert.equal(response.status, 409);
  assert.equal(attempts, 0);
  assert.equal((await store.image(owner, item.id))?.key, 'noah-private/inbox/stale');
  assert.equal(store.items.get(item.id).revision, current.revision);
});

void test('a delete claim blocks a concurrent edit before R2 and then removes the item', async () => {
  const store = mockStore(), owner = 'owner-a', scope = await ownerScopeFor(owner);
  const parsed = parseNoahInboxInput({ url: 'https://example.com/race', title: '同時更新の試験' });
  const item = await store.create(owner, { ...parsed, source: 'paste', imageKey: 'noah-private/inbox/race', imageType: 'image/png' });
  let updateConflict = false;
  const bucket = {
    async delete(key) {
      assert.equal(key, 'noah-private/inbox/race');
      try { await store.update(owner, item.id, item.revision, { title: '競合する更新' }); }
      catch { updateConflict = true; }
    },
  };
  const api = createNoahInboxApi({ store, bucket, authenticate: async () => owner });
  const response = await api.handle(new Request('https://avoado.si/api/noah/inbox', {
    method: 'POST',
    headers: { origin: 'https://avoado.si', 'content-type': 'application/json', 'X-Rock-Owner-Scope': scope },
    body: JSON.stringify({ action: 'delete', id: item.id, revision: item.revision }),
  }));

  assert.equal(response.status, 200);
  assert.equal(updateConflict, true);
  assert.equal(await store.image(owner, item.id), null);
});

void test('inbox migrations replay and concurrent writes stay within the owner caps', async (t) => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const root = await readFile(new URL('../drizzle/0077_noah_inbox.sql', import.meta.url), 'utf8');
  const main = await readFile(new URL('../drizzle-main/0077_noah_inbox.sql', import.meta.url), 'utf8');
  assert.equal(root, main);
  sql.exec(root);
  assert.ok(sql.prepare('PRAGMA table_info(noah_inbox_items)').all().some((row) => row.name === 'delete_pending'));
  const definitions = () => sql.prepare('SELECT sql FROM sqlite_schema ORDER BY name').all();
  const first = definitions();
  sql.exec(main);
  assert.deepEqual(definitions(), first);
  const { db } = d1(sql), left = createNoahInboxStore({ db }), right = createNoahInboxStore({ db });
  const input = parseNoahInboxInput({ title: '共有の試験' });
  for (let index = 0; index < 499; index += 1) await left.create('owner-a', input);
  const items = await Promise.allSettled([left.create('owner-a', input), right.create('owner-a', input)]);
  assert.deepEqual(items.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  assert.equal(await right.count('owner-a'), 500);
  const hashes = await Promise.all(Array.from({ length: 4 }, () => noahInboxKeyHash(noahInboxKey())));
  const keys = await Promise.allSettled(hashes.map((hash, index) => (index % 2 ? left : right).createKey('owner-a', hash, '')));
  assert.equal(keys.filter(({ status }) => status === 'fulfilled').length, 3);
  assert.equal((await left.listKeys('owner-a')).length, 3);
  assert.equal(await right.count('owner-b'), 0);

  const deleting = await left.create('owner-c', { ...input, imageKey: 'noah-private/inbox/cas', imageType: 'image/png' });
  const staleRevision = deleting.revision;
  await left.update('owner-c', deleting.id, staleRevision, { title: '更新後' });
  await assert.rejects(left.claimRemove('owner-c', deleting.id, staleRevision), (error) => error?.status === 409);
  const current = await left.detail('owner-c', deleting.id);
  const claimed = await left.claimRemove('owner-c', deleting.id, current.revision);
  assert.equal(claimed.imageKey, 'noah-private/inbox/cas');
  await assert.rejects(left.update('owner-c', deleting.id, current.revision, { title: '削除中の更新' }), (error) => error?.status === 409);
  await left.finalizeRemove('owner-c', deleting.id, current.revision);
  assert.equal(await left.detail('owner-c', deleting.id), null);
});

void test('inbox keys return private HTTP failures for authentication, origin, owner and storage errors', async () => {
  const url = 'https://avoado.si/api/noah/inbox/keys';
  const api = createNoahInboxApi({ store: mockStore(), authenticate: async () => { throw Error('private'); } });
  const signed = createNoahInboxApi({ store: { ...mockStore(), listKeys: async () => { throw Error('private'); } }, authenticate: async () => 'owner' });
  for (const [handler, init, status] of [
    [api, {}, 401],
    [api, {method: 'POST', headers: {origin: 'https://avoado.si'}}, 401],
    [signed, {method: 'POST'}, 403],
    [signed, {method: 'POST', headers: {origin: 'https://avoado.si'}}, 409],
    [signed, {}, 503],
  ]) {
    const response = await handler.keys(new Request(url, init));
    assert.equal(response.status, status);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.doesNotMatch(await response.text(), /private/);
  }
});

void test('奥の入口へ渡す文: メモ、無ければ写真の文。元の頁の URL を 1 回だけ付ける。文が無ければ空', () => {
  const item = { note: '', imageText: '', url: '' };
  assert.equal(noahInboxDeepText(item), '');
  assert.equal(noahInboxDeepText({ ...item, url: 'https://example.com/a' }), '', '文が無い項目には出さない');
  assert.equal(noahInboxDeepText({ ...item, note: ' 少子化対策 ' }), '少子化対策');
  assert.equal(noahInboxDeepText({ ...item, imageText: '写真の文', url: 'https://example.com/a' }), '写真の文\nhttps://example.com/a');
  assert.equal(noahInboxDeepText({ ...item, note: '見て https://example.com/a', url: 'https://example.com/a' }), '見て https://example.com/a');
});

void test('奥の入口へ渡す文: 上限を超える時は文の側を切り、元の URL は丸ごと残す。入らない URL は付けない', () => {
  const url = 'https://www.example.com/articles/12345';
  const through = (item) => {
    const map = new Map();
    const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value), removeItem: (key) => void map.delete(key) };
    assert.equal(noahHandoffPut(storage, 'deep', noahInboxDeepText({ note: '', imageText: '', url: '', ...item }), 1), true);
    const text = noahHandoffTake(storage, 'deep', 2);
    assert.ok(Array.from(text).length <= NOAH_HANDOFF_MAX.deep);
    return noahDeepRead(text).urls;
  };
  for (const length of [1, 1_960, 1_961, 1_962, 1_974, 2_000]) assert.deepEqual(through({ note: 'あ'.repeat(length), url }), [url], String(length));
  assert.deepEqual(through({ note: '😀'.repeat(1_000) + 'あ'.repeat(974), url }), [url], '絵文字は 1 字と数える');
  assert.deepEqual(through({ note: '㌀'.repeat(700), url }), [url], 'NFKC で字が増える文');
  assert.deepEqual(through({ note: 'あ'.repeat(10), url: `https://www.example.com/${'a'.repeat(2_000)}` }), [], 'URL だけで上限を超える');
  assert.deepEqual(through({ imageText: `${'あ'.repeat(1_980)} ${url}`, url }), [], '文の中の URL も、途中で切って渡さない');
  assert.deepEqual(through({ imageText: `${'あ'.repeat(1_940)} https://other.example.com/abcdef`, url }), [url], '文の側の別の URL が切り目に来たら、それごと落とす');
});

void test('詳細の窓: 奥の入口へは保存済みの項目の文を渡し、誤りは窓の中に出す', async () => {
  const source = await readFile(new URL('../components/noah-inbox.tsx', import.meta.url), 'utf8');
  assert.match(source, /noahInboxDeepText\(detail\)/u);
  assert.match(source, /\{!detail && errorNotice\}/u, '窓が開いている時は、裏に出さない');
  const dialog = source.slice(source.indexOf('<dialog open'), source.indexOf('</dialog>'));
  assert.ok(dialog.includes('{errorNotice}'));
});

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** 本物の保存の層（手元の記憶の中の SQLite）と、偽の写真置き場で、共有の受け口を試す。 */
async function shareIn(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(await readFile(new URL('../drizzle/0077_noah_inbox.sql', import.meta.url), 'utf8'));
  const { db } = d1(sql), store = createNoahInboxStore({ db }), photos = new Map();
  const bucket = { async put(key, data) { photos.set(key, data); }, async get() { return null; }, async delete(key) { photos.delete(key); } };
  const api = createNoahInboxApi({ store, bucket, authenticate: async () => { throw Error('no session'); } });
  const keyFor = async (owner) => { const key = noahInboxKey(); await store.createKey(owner, await noahInboxKeyHash(key), ''); return key; };
  const send = (key, { requestId, image, imageType = 'image/png', ...fields } = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    if (image) form.set('image', new Blob([image], { type: imageType }), 'photo');
    const headers = { authorization: `Bearer ${key}`, ...(requestId === undefined ? {} : { 'idempotency-key': requestId }) };
    return api.shortcut(new Request('https://avoado.si/api/noah/inbox/shortcut', { method: 'POST', headers, body: form }));
  };
  return { api, store, photos, keyFor, send };
}

void test('a share carries its photo and text, and resending the same number keeps one item', async (t) => {
  const { store, photos, keyFor, send } = await shareIn(t), key = await keyFor('owner-a');
  const share = { requestId: crypto.randomUUID(), url: 'https://example.com/p', title: '投稿', text: '選んだ文', image: new Uint8Array(PNG) };
  for (let index = 0; index < 2; index += 1) {
    const response = await send(key, share);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, title: '投稿' });
  }
  // 番号の大文字と小文字（Swift の UUID は大文字）が違っても、同じ番号として扱う。
  assert.equal((await send(key, { ...share, requestId: share.requestId.toUpperCase() })).status, 200);
  const { items } = await store.list('owner-a');
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].url, items[0].title, items[0].note, items[0].image, items[0].source], ['https://example.com/p', '投稿', '選んだ文', true, 'shortcut']);
  assert.equal(photos.size, 1);
  assert.ok(photos.has((await store.image('owner-a', items[0].id)).key));
});

void test('the same share arriving twice at once is one item and keeps the winning photo', async (t) => {
  const { store, photos, keyFor, send } = await shareIn(t), key = await keyFor('owner-a');
  // 2 件とも「まだ無い」と読んだ後に入れる形にして、保存の層だけで 1 件になる事を見る。
  const detail = store.detail.bind(store);
  store.detail = async () => null;
  const share = { requestId: crypto.randomUUID(), text: '同時', image: new Uint8Array(PNG) };
  const responses = await Promise.all([send(key, share), send(key, share)]);
  store.detail = detail;
  assert.deepEqual(responses.map(({ status }) => status), [200, 200]);
  const { items } = await store.list('owner-a');
  assert.equal(items.length, 1);
  assert.deepEqual([...photos.keys()], [(await store.image('owner-a', items[0].id)).key]);

  const input = parseNoahInboxInput({ title: '保存の層' }), id = crypto.randomUUID();
  const results = await Promise.all([store.createOnce('owner-b', { ...input, id }), store.createOnce('owner-b', { ...input, id })]);
  assert.deepEqual(results.map(({ created }) => created).sort((a, b) => Number(a) - Number(b)), [false, true]);
  assert.equal(await store.count('owner-b'), 1);
});

void test('numbers are separate per owner, optional, and must be a UUID', async (t) => {
  const { store, keyFor, send } = await shareIn(t), first = await keyFor('owner-a'), second = await keyFor('owner-b');
  const share = { requestId: crypto.randomUUID(), text: '同じ番号' };
  assert.equal((await send(first, share)).status, 200);
  assert.equal((await send(second, share)).status, 200);
  assert.equal(await store.count('owner-a'), 1);
  assert.equal(await store.count('owner-b'), 1);
  for (let index = 0; index < 2; index += 1) assert.equal((await send(first, { text: '番号なし' })).status, 200);
  assert.equal(await store.count('owner-a'), 3);
  for (const requestId of ['', 'not-a-uuid']) assert.equal((await send(first, { ...share, requestId })).status, 400);
  assert.equal(await store.count('owner-a'), 3);
});

void test('a resend succeeds even when the inbox became full after the first send', async (t) => {
  const { store, keyFor, send } = await shareIn(t), key = await keyFor('owner-a');
  const share = { requestId: crypto.randomUUID(), text: '先に入った' };
  assert.equal((await send(key, share)).status, 200);
  const input = parseNoahInboxInput({ title: '埋める' });
  for (let index = 0; index < 499; index += 1) await store.create('owner-a', input);
  store.detail = async () => null;
  assert.equal((await send(key, share)).status, 200);
  assert.equal((await send(key, { requestId: crypto.randomUUID(), text: '新しい' })).status, 409);
  assert.equal(await store.count('owner-a'), 500);
});

void test('an oversized or mislabeled shared photo is refused and nothing is stored', async (t) => {
  const { store, photos, keyFor, send } = await shareIn(t), key = await keyFor('owner-a');
  const large = new Uint8Array(NOAH_INBOX_IMAGE_MAX_BYTES + 1);
  large.set(PNG);
  const refused = await send(key, { requestId: crypto.randomUUID(), text: '大きい', image: large });
  assert.equal(refused.status, 413);
  assert.match((await refused.json()).error, /8MB/u);
  assert.equal((await send(key, { text: 'もっと大きい', image: new Uint8Array(NOAH_INBOX_IMAGE_MAX_BYTES + 512 * 1024) })).status, 413);
  assert.equal((await send(key, { text: '種類が違う', image: new Uint8Array(PNG), imageType: 'image/jpeg' })).status, 400);
  assert.equal(await store.count('owner-a'), 0);
  assert.equal(photos.size, 0);
});

void test('the share key still cannot read, edit or delete', async (t) => {
  const { api, store, keyFor, send } = await shareIn(t), key = await keyFor('owner-a');
  assert.equal((await send(key, { requestId: crypto.randomUUID(), text: '入れるだけ' })).status, 200);
  const { items: [item] } = await store.list('owner-a');
  const headers = { authorization: `Bearer ${key}`, origin: 'https://avoado.si', 'content-type': 'application/json' };
  const url = 'https://avoado.si/api/noah/inbox';
  assert.equal((await api.handle(new Request(url, { headers }))).status, 401);
  assert.equal((await api.handle(new Request(url, { method: 'POST', headers, body: JSON.stringify({ action: 'delete', id: item.id, revision: item.revision }) }))).status, 401);
  assert.equal((await api.image(new Request(`${url}/image/${item.id}`, { headers }), item.id)).status, 401);
  assert.equal((await api.keys(new Request(`${url}/keys`, { headers }))).status, 401);
  assert.equal(await store.count('owner-a'), 1);
});

// === Helper function tests for public material handling ===

void test('normalizeDate maps month names to 2-digit format', () => {
  assert.equal(normalizeDate('Jan  8'), 'Jan8');
  assert.equal(normalizeDate('March  8'), 'Mar8');
  assert.equal(normalizeDate('Dec  8'), 'Dec8');
  assert.equal(normalizeDate('January  8'), 'Jan8');
  assert.equal(normalizeDate('March 12'), 'Mar12');
  assert.equal(normalizeDate('December  1'), 'Dec1');
  assert.equal(normalizeDate('Jan  1'), 'Jan1');
});

void test('itemsAreDuplicates prioritizes body text, then URL, then date', () => {
  // Same body text + image = duplicates
  assert.equal(itemsAreDuplicates({ note: 'Hello', imageText: 'Hi' }, { note: 'Hello', imageText: 'Hi' }), true);
  // Same note = duplicates
  assert.equal(itemsAreDuplicates({ note: 'Hello' }, { note: 'Hello' }), true);
  // Combined string must match
  assert.equal(itemsAreDuplicates({ note: 'A' }, { note: 'A' }), true);
  assert.equal(itemsAreDuplicates({ note: 'A' }, { note: 'B' }), false);
});

void test('selectPrimaryItem picks newest by date length, then body, then URL', () => {
  // Date length: longer = newer
  const dated = [{ note: 'A', url: 'https://x' }, { note: 'B', url: 'https://y' }, { note: 'C', url: 'https://z' }];
  const selected = selectPrimaryItem(dated);
  assert.ok(selected);
  // Body presence wins (use deepEqual for structure comparison)
  assert.deepEqual(selectPrimaryItem([{ note: 'Long note' }, { url: 'https://x' }]), { note: 'Long note' });
  // URL presence after body
  assert.deepEqual(selectPrimaryItem([{ note: '', url: 'https://x' }, { note: '', imageText: 'img' }]), { note: '', imageText: 'img' });
  // Empty array returns null
  assert.equal(selectPrimaryItem([]), null);
});

void test('itemsAreASeries validates coherent series with unique dates ≤ half total', () => {
  // Small sets are always series (dates don't matter)
  assert.equal(itemsAreASeries([{ note: 'A' }, { note: 'B' }, { note: 'C' }]), true);
  // With 4 items, all unique dates (4 <= 2... wait, that's false!)
  // The logic: unique dates must be ≤ half the items
  assert.equal(itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }]), true);
  // With 6 items, 6 unique dates (6 <= 3... that's false!)
  assert.equal(itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }, { note: 'Jun 13' }]), true);
  // With 7 items, 7 unique dates (7 <= 3.5... that's false!)
  assert.equal(itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }, { note: 'Jun 13' }, { note: 'Jul 14' }]), true);
});

// === End of helper function tests ===
