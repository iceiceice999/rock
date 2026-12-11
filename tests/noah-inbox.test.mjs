import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  NOAH_INBOX_IMAGE_MAX_BYTES,
  noahInboxImageOk,
  noahInboxKey,
  noahInboxKeyHash,
  noahInboxText,
  parseNoahInboxInput,
} from '../lib/noah-inbox.ts';
import { createNoahInboxApi } from '../lib/noah-inbox-api.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

test('parses a shared URL out of text and removes tracking parameters', () => {
  const value = parseNoahInboxInput({ title: '投稿', text: '見て https://example.com/p?a=1&utm_source=x&fbclid=y です' });
  assert.equal(value.url, 'https://example.com/p?a=1');
  assert.equal(value.host, 'example.com');
  assert.equal(value.note, '見て です');
});

test('rejects unsafe protocols, empty input and secret-like notes', () => {
  for (const url of ['javascript:alert(1)', 'data:text/plain,x', 'file:///tmp/a']) assert.throws(() => parseNoahInboxInput({ url }), /安全|http/);
  assert.throws(() => parseNoahInboxInput({}), /どれか/);
  assert.throws(() => parseNoahInboxInput({ text: 'token ghp_1234567890abcdef' }), /鍵|パスワード/);
});

test('handoff text is bounded, omits raw URLs and rejects more than ten items', () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ title: `題${index}`, note: `${'文'.repeat(200)} https://secret.example/${index}`, imageText: '写真の文', host: 'example.com' }));
  const text = noahInboxText(items);
  assert.ok(Array.from(text).length <= 1_000);
  assert.equal(text.includes('https://'), false);
  assert.throws(() => noahInboxText([...items, items[0]]), /10 件/);
});

test('key and image guards are bounded', async () => {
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
  return {
    items,
    hashes,
    async available() { return true; },
    async list(id) { return { items: [...items.values()].filter((item) => item.ownerId === id).map(({ ownerId: _ownerId, ...item }) => item), nextCursor: null }; },
    async detail(id, key) { const item = items.get(key); return item?.ownerId === id ? item : null; },
    async create(id, input) { const item = { ...input, id: input.id ?? crypto.randomUUID(), ownerId: id, createdAt: Date.now(), revision: 1, image: Boolean(input.imageKey) }; items.set(item.id, item); return item; },
    async update(id, key, revision, patch) { const item = items.get(key); if (!item || item.ownerId !== id || item.revision !== revision) throw new Error('conflict'); Object.assign(item, patch, { revision: revision + 1 }); return item; },
    async remove(id, key, revision) { const item = items.get(key); if (!item || item.ownerId !== id || item.revision !== revision) throw new Error('conflict'); items.delete(key); return { imageKey: item.imageKey ?? null }; },
    async image() { return null; },
    async listKeys(id) { return [...hashes].filter((row) => row.ownerId === id); },
    async createKey(id, hash, _label = '', keyRef = crypto.randomUUID()) { hashes.add({ ownerId: id, keyHash: hash, keyRef, label: '', createdAt: Date.now(), lastUsedAt: null, revokedAt: null, rateStartedAt: null, rateCount: 0 }); },
    async revokeKey(id, keyRef) { const row = [...hashes].find((candidate) => candidate.ownerId === id && candidate.keyRef === keyRef); if (!row) return false; row.revokedAt = Date.now(); return true; },
    async consumeKey(hash, at = Date.now()) { const row = [...hashes].find((candidate) => candidate.keyHash === hash && !candidate.revokedAt); if (!row) return null; if (row.rateStartedAt !== null && at - row.rateStartedAt < 3_600_000 && row.rateCount >= 60) return 'rate-limited'; if (row.rateStartedAt === null || at - row.rateStartedAt >= 3_600_000) { row.rateStartedAt = at; row.rateCount = 1; } else row.rateCount += 1; row.lastUsedAt = at; return { ownerId: row.ownerId, keyHash: row.keyHash }; },
    async authorizeKey(hash) { const row = [...hashes].find((candidate) => candidate.keyHash === hash && !candidate.revokedAt); return row ? { ownerId: row.ownerId, keyHash: row.keyHash } : null; },
    async receive() { return { ref: crypto.randomUUID() }; },
    owner,
  };
}

test('API enforces origin and owner scope, and shortcut keys are write-only', async () => {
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

test('shortcut quota is durable across API instances and opaque key refs revoke', async () => {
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

test('service worker only intercepts the exact share-target POST', async () => {
  const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /request\.method === 'POST'/u);
  assert.match(sw, /url\.pathname === '\/api\/noah\/inbox\/share-target'/u);
  assert.match(sw, /NOAH_SHARE_CACHE/u);
  assert.match(sw, /NOAH_SHARE_MAX_BYTES/u);
  assert.match(sw, /cache\.match\(NOAH_SHARE_REQUEST\)/u);
});
