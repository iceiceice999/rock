// 投函口の箱（作業票 292）の合格条件を数える。鍵は試験の中で毎回作る（リポジトリに鍵を置かない）。
// D1 の代わりに node:sqlite、R2 の代わりに記憶の中の Map。本物の登録先・本物のサイトへは送らない。
import assert from 'node:assert/strict';
import { closeSync, constants, fstatSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { d1 } from './fixtures/noah/sns.mjs';
import {
  NOAH_SEAL_CONSENT_VERSION, checkIdentityInput, checkUnsealed, parseSealPublicKeys, sealBase64, sealBasisFresh, sealEnvelopeValid,
  sealIdentity, sealNumberValid, unsealIdentity,
} from '../lib/noah-identity-seal.ts';
import { createNoahIdentitySealStore, createNoahIdentityHandovers, NOAH_SEAL_PENDING_MS } from '../lib/noah-identity-seal-store.ts';
import { createPermitKey, signPermit } from '../lib/noah-identity-permit.ts';
import { createNoahIdentitySealApi } from '../lib/noah-identity-seal-api.ts';
import { createNoahRegistrationApi, parseRegistrationProviders } from '../lib/noah-registration.ts';
import { createNumberChooser } from '../lib/noah-hands-number.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { registrationProfileResolver, sealDeliverable } from '../lib/noah-registration-profile.ts';
import { createNoahBrowserRegistration, handoverState } from '../lib/noah-browser-registration.ts';
import { createNoahExternalAccountStore } from '../lib/noah-external-account-store.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { authenticate, headSignature } from '../services/noah-registration-browser/protocol.mjs';
import { openSealed, sealPrivateKeys } from '../services/noah-registration-browser/seal.mjs';
import { NOAH_IDENTITY_SEAL_MESSAGES } from '../lib/noah-i18n-identity-seal.ts';

const { key: OWNER_KEY, signer: SIGNER } = await createPermitKey();
const root = new URL('../', import.meta.url);
const migration = readFileSync(new URL('drizzle/0096_noah_identity_seals.sql', root), 'utf8');
const permits = readFileSync(new URL('drizzle/0120_noah_registration_agent.sql', root), 'utf8');
const NUMBER = 'TK1234567';
const latin1 = (bytes) => Buffer.from(bytes).toString('latin1');
const TODAY = new Date().toISOString().slice(0, 10);

let pairCache;
async function keyPair(kid = 'k1') {
  pairCache ??= new Map();
  if (pairCache.has(kid)) return pairCache.get(kid);
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const value = { kid, pub: await crypto.subtle.exportKey('jwk', pair.publicKey), priv: await crypto.subtle.exportKey('jwk', pair.privateKey) };
  pairCache.set(kid, value);
  return value;
}
function memoryBucket() {
  const records = new Map(); let etag = 0;
  return {
    records,
    async get(key) { const o = records.get(key); return o ? { size: o.bytes.length, etag: o.etag, text: async () => new TextDecoder().decode(o.bytes), arrayBuffer: async () => o.bytes.slice().buffer } : null; },
    async put(key, data, options = {}) {
      const old = records.get(key);
      if (options.onlyIf?.etagMatches && old?.etag !== options.onlyIf.etagMatches) return null;
      if (options.onlyIf?.etagDoesNotMatch && old) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
      const o = { bytes, etag: String(++etag) }; records.set(key, o); return o;
    },
    async delete(key) { records.delete(key); },
  };
}
function database(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(migration); sql.exec(migration); sql.exec(permits); sql.exec(permits);
  return { sql, ...d1(sql) };
}
async function fixture(t, { enabled = true, keys, now = Date.now } = {}) {
  const pair = await keyPair();
  const published = keys ?? parseSealPublicKeys({ keys: [{ kid: pair.kid, jwk: pair.pub, addedOn: '2026-12-14' }] });
  const bucket = memoryBucket(), data = database(t);
  const store = createNoahIdentitySealStore({ bucket, db: data.db, keys: published, now });
  const api = createNoahIdentitySealApi({ store, keys: published, enabled, authenticate: async (r) => { const u = r.headers.get('x-user'); if (!u) throw Error('UNAUTHORIZED'); return u; } });
  const seen = [], replies = [];
  const call = async (user, method, body, extra = {}) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    if (text) seen.push(text);
    const response = await api(new Request('https://avoado.si/api/noah/profile/seal', { method, headers: { 'x-user': user, origin: 'https://avoado.si', 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(user), ...extra }, ...(text ? { body: text } : {}) }));
    const reply = await response.text(); seen.push(reply); replies.push(reply);
    return { status: response.status, body: reply ? JSON.parse(reply) : null };
  };
  async function deposit(user = 'alice', { kind = 'passport', country = 'JP', number = NUMBER, expiresOn = '2031-01-01' } = {}) {
    const state = (await call(user, 'GET')).body;
    const sealId = randomUUID();
    const { envelope, blobs } = await sealIdentity(state.keys[0], { ownerScope: state.ownerScope, sealId, kind, country, number, expiresOn, createdAt: Date.now(), signer: SIGNER });
    const begin = await call(user, 'POST', { action: 'begin', envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION });
    if (begin.status !== 200) return { sealId, envelope, blobs, status: begin.status, body: begin.body };
    for (const part of envelope.parts) assert.equal((await call(user, 'POST', { action: 'part', sealId, name: part.name, data: sealBase64(blobs[part.name]) })).status, 200);
    const commit = await call(user, 'POST', { action: 'commit', sealId });
    return { sealId, envelope, blobs, status: commit.status, body: commit.body };
  }
  return { pair, bucket, data, store, api, call, seen, replies, deposit, published };
}
const everything = (f) => [...f.seen, ...[...f.bucket.records.values()].map(o => latin1(o.bytes)),
  JSON.stringify(f.data.sql.prepare('SELECT * FROM noah_identity_seals').all()), JSON.stringify(f.data.sql.prepare('SELECT * FROM noah_identity_handovers').all())].join('\n');

void test('the migration is the same in both lineages, only adds, and keeps the same definition when run twice', (t) => {
  assert.equal(migration, readFileSync(new URL('drizzle-main/0096_noah_identity_seals.sql', root), 'utf8'));
  assert.doesNotMatch(migration.replace(/BEFORE (?:INSERT|UPDATE|DELETE) ON [a-z_]+/g, ''), /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(migration); const first = sql.prepare('SELECT name, sql FROM sqlite_schema ORDER BY name').all();
  sql.exec(migration); assert.deepEqual(sql.prepare('SELECT name, sql FROM sqlite_schema ORDER BY name').all(), first);
});

void test('the published key file is empty in this PR and only RSA-OAEP public keys of 3072 bits or more are accepted', async () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('data/noah-identity-seal-keys.json', root), 'utf8')), { keys: [] });
  const pair = await keyPair();
  assert.equal(parseSealPublicKeys({ keys: [{ kid: 'k1', jwk: pair.pub, addedOn: '2026-12-14' }] }).length, 1);
  assert.deepEqual(parseSealPublicKeys({ keys: [{ kid: 'k1', jwk: pair.priv, addedOn: '2026-12-14' }] }), [], 'a private key in the file closes the box');
  const small = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  assert.deepEqual(parseSealPublicKeys({ keys: [{ kid: 'k2', jwk: await crypto.subtle.exportKey('jwk', small.publicKey), addedOn: '2026-12-14' }] }), []);
});

void test('number rules: JP passport 2 letters + 7 digits, JP license 12 digits, no image needed, no expired documents', () => {
  assert.equal(sealNumberValid('passport', 'JP', 'TK1234567'), true);
  for (const bad of ['T1234567', 'tk1234567', 'TK123456', 'TK12345678']) assert.equal(sealNumberValid('passport', 'JP', bad), false, bad);
  assert.equal(sealNumberValid('drivers_license', 'JP', '123456789012'), true);
  assert.equal(sealNumberValid('drivers_license', 'JP', '12345678901A'), false);
  assert.equal(sealNumberValid('passport', 'US', 'A12345'), true);
  assert.equal(sealNumberValid('passport', 'US', 'A1234'), false);
  assert.equal(sealNumberValid('passport', 'US', 'A1234-678'), false);
  assert.equal(checkUnsealed('passport', 'JP', NUMBER), true);
  assert.equal(checkUnsealed('passport', 'JP', 'T1'), false);
  assert.equal(checkUnsealed('my_number', 'JP', '123456789012'), false);
  assert.equal(checkIdentityInput({ kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01' }, TODAY), null, 'a number alone is enough: no image is asked for');
  assert.match(checkIdentityInput({ kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2020-01-01' }, TODAY), /過ぎた/);
  assert.match(checkIdentityInput({ kind: 'my_number', country: 'JP', number: NUMBER, expiresOn: '2031-01-01' }, TODAY), /種類/);
});

void test('the envelope holds no number digits and no image part; another owner, a swapped part, a changed byte or an unknown kid never opens', async () => {
  const a = await keyPair('k1'), b = await keyPair('k2');
  const owner = await ownerScopeFor('alice'), other = await ownerScopeFor('bob');
  const sealOf = async (number) => sealIdentity({ kid: 'k1', jwk: a.pub }, { ownerScope: owner, sealId: randomUUID(), kind: 'passport', country: 'JP', number, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  const one = await sealOf(NUMBER), short = await sealOf('AB1234567');
  assert.equal(sealEnvelopeValid(one.envelope), true);
  const text = JSON.stringify(one.envelope);
  assert.doesNotMatch(text, /TK1234567|1234567|PLAINTEXT/);
  assert.deepEqual(one.envelope.parts.map(p => p.bytes)[0], short.envelope.parts.map(p => p.bytes)[0], 'the number part has a fixed size');
  const opened = await unsealIdentity({ k1: a.priv }, one.envelope, one.blobs, owner);
  assert.deepEqual(opened, { kind: 'passport', country: 'JP', number: NUMBER });
  assert.deepEqual(one.envelope.parts.map(p => p.name), ['number']);
  // 画像の部品を付けた封筒と、画像を持てた前の版の封筒は、形の検査で断る。
  const image = { name: 'file1', iv: one.envelope.parts[0].iv, bytes: 4096, mime: 'image/png' };
  assert.equal(sealEnvelopeValid({ ...one.envelope, parts: [...one.envelope.parts, image] }), false);
  assert.equal(sealEnvelopeValid({ ...one.envelope, parts: [image] }), false);
  assert.equal(sealEnvelopeValid({ ...one.envelope, parts: [{ ...one.envelope.parts[0], bytes: 4096 }] }), false);
  assert.equal(sealEnvelopeValid({ ...one.envelope, v: 'noah-seal/1' }), false);
  let opens = 0;
  const attempt = async (...args) => { try { await unsealIdentity(...args); opens += 1; } catch { /* refused */ } };
  await attempt({ k1: a.priv }, one.envelope, one.blobs, other);
  await attempt({ k1: a.priv }, one.envelope, { ...one.blobs, number: short.blobs.number }, owner);
  await attempt({ k1: a.priv }, { ...one.envelope, wrappedKey: short.envelope.wrappedKey }, one.blobs, owner);
  await attempt({ k1: a.priv }, { ...one.envelope, kind: 'drivers_license' }, one.blobs, owner);
  await attempt({ k1: a.priv }, { ...one.envelope, country: 'US' }, one.blobs, owner);
  for (const part of ['number']) {
    const changed = one.blobs[part].slice(); changed[changed.length - 3] ^= 1;
    await attempt({ k1: a.priv }, one.envelope, { ...one.blobs, [part]: changed }, owner);
  }
  await attempt({ k2: b.priv }, one.envelope, one.blobs, owner);
  await attempt({ k2: b.priv }, { ...one.envelope, kid: 'k2' }, one.blobs, owner);
  await attempt({ k1: a.priv }, one.envelope, { ...one.blobs, file1: one.blobs.number }, owner);
  assert.equal(opens, 0);
});

void test('the Worker opens only with its own key and drops anything that fails the checks', async () => {
  const a = await keyPair('k1'), b = await keyPair('k2');
  const owner = await ownerScopeFor('alice');
  const { envelope, blobs } = await sealIdentity({ kid: 'k1', jwk: a.pub }, { ownerScope: owner, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  const permit = await signPermit(OWNER_KEY, { ownerScope: owner, sealId: envelope.sealId, destination: 'example', revision: 1 }, Date.now() + 60_000);
  const sealed = { ownerScope: owner, envelope, permit, parts: Object.fromEntries(Object.entries(blobs).map(([k, v]) => [k, sealBase64(v)])) };
  assert.equal((await openSealed({ NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: a.priv }) }, sealed)).number, NUMBER);
  let used = 0;
  for (const env of [{}, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k2: b.priv }) }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: a.pub }) }, { NOAH_SEAL_PRIVATE_JWKS: 'not json' }]) {
    if (await openSealed(env, sealed)) used += 1;
  }
  const key = { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: a.priv }) };
  if (await openSealed(key, { ...sealed, ownerScope: await ownerScopeFor('bob') })) used += 1;
  if (await openSealed(key, { ...sealed, parts: { ...sealed.parts, extra: 'AAAA' } })) used += 1;
  if (await openSealed(key, { ...sealed, parts: { ...sealed.parts, file1: sealed.parts.number } })) used += 1;
  assert.equal(used, 0);
  assert.deepEqual(sealPrivateKeys(JSON.stringify({ a: a.priv, b: a.priv, c: a.priv, d: a.priv })), {}, 'more than three generations closes');
});

void test('the screen server never reads the opening key or calls unsealIdentity (import direction)', () => {
  const offenders = [];
  const scanFiles = (dir, visit) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        scanFiles(path, visit);
        continue;
      }
      if (!/\.(?:ts|tsx|mjs|js)$/.test(path) || !entry.isFile()) continue;
      const handle = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        if (fstatSync(handle).isFile()) visit(path, readFileSync(handle, 'utf8'));
      } finally {
        closeSync(handle);
      }
    }
  };
  const dirs = ['lib', 'app', 'components'];
  for (const dir of dirs) scanFiles(new URL(dir, root).pathname, (path, text) => {
    if (path.endsWith(join('lib', 'noah-identity-seal.ts'))) return;
    if (/unsealIdentity|NOAH_SEAL_PRIVATE_JWKS|openSealed|sealPrivateKeys|noah-registration-browser\/seal\.mjs|noah-registration-browser\/worker\.mjs/.test(text)) offenders.push(path);
  });
  assert.deepEqual(offenders, []);
  const sealed = readFileSync(new URL('lib/noah-identity-seal.ts', root), 'utf8');
  assert.doesNotMatch(sealed, /^import /m, 'the seal format imports nothing, so it adds no server key reader');
  // 封をした物を読む所（sealedFor）は、登録への渡し方だけ。入口（app/api）からは呼ばない。
  const readers = [];
  for (const dir of dirs) scanFiles(new URL(dir, root).pathname, (path, text) => {
    if (/\.(?:ts|tsx)$/.test(path) && /sealedFor\(/.test(text)) readers.push(path.slice(new URL('.', root).pathname.length));
  });
  assert.deepEqual(readers.sort((x, y) => x.localeCompare(y)), ['lib/noah-browser-registration.ts', 'lib/noah-identity-seal-store.ts', 'lib/noah-registration-profile.ts']);
});

void test('deposit stores only sealed objects; no plaintext number in any input, stored object, row or reply; no read-back path', async (t) => {
  const f = await fixture(t);
  const done = await f.deposit('alice');
  assert.equal(done.status, 200);
  assert.deepEqual(done.body.seals.map(s => [s.kind, s.country, s.expiresOn]), [['passport', 'JP', '2031-01-01']]);
  assert.deepEqual(Object.keys(done.body).sort((a, b) => a.localeCompare(b)), ['available', 'consentText', 'consentVersion', 'handovers', 'keys', 'ownerScope', 'permits', 'seals', 'stage']);
  assert.deepEqual(Object.keys(done.body.seals[0]).sort((a, b) => a.localeCompare(b)), ['country', 'createdAt', 'expiresOn', 'id', 'kind']);
  const all = everything(f);
  let leaks = 0;
  for (const secret of [NUMBER, Buffer.from(NUMBER).toString('base64')]) if (all.includes(secret)) leaks += 1;
  assert.equal(leaks, 0);
  assert.doesNotMatch(f.replies.join('\n'), /wrappedKey|"data"|part-|"iv"/, 'no reply carries the wrapped key or a part');
  // 消すと、R2 の物は消え、表には deleted_at。
  const removed = await f.call('alice', 'POST', { action: 'delete', sealId: done.sealId });
  assert.equal(removed.status, 200); assert.deepEqual(removed.body.seals, []);
  assert.equal([...f.bucket.records.keys()].filter(k => k.includes(done.sealId)).length, 0);
  assert.ok(f.data.sql.prepare('SELECT deleted_at FROM noah_identity_seals WHERE id=?').get(done.sealId).deleted_at > 0);
});

void test('commit twice adds one row; a third live seal is refused; parts must match the envelope sizes; stale pending is cleaned', async (t) => {
  let clock = Date.now();
  const f = await fixture(t, { now: () => clock });
  const first = await f.deposit();
  assert.equal((await f.call('alice', 'POST', { action: 'commit', sealId: first.sealId })).status, 200);
  assert.equal(f.data.sql.prepare('SELECT COUNT(*) AS n FROM noah_identity_seals').get().n, 1);
  assert.equal((await f.deposit('alice', { kind: 'drivers_license', number: '123456789012' })).status, 200);
  const third = await f.deposit('alice');
  assert.equal(third.status, 409);
  assert.equal(f.data.sql.prepare('SELECT COUNT(*) AS n FROM noah_identity_seals WHERE deleted_at IS NULL').get().n, 2);
  // trigger も、3 件目を止める（入口を通さずに足しても）。
  assert.throws(() => f.data.sql.prepare("INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES ('x','alice','k1','passport','JP',10,'2031-01-01',1)").run(), /limit/);
  // 別の本人は別に数える。部品の大きさが違えば受けない。commit は全部そろうまで通らない。
  const bob = await f.call('bob', 'GET');
  const { envelope, blobs } = await sealIdentity(bob.body.keys[0], { ownerScope: bob.body.ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  assert.equal((await f.call('bob', 'POST', { action: 'begin', envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 200);
  assert.equal((await f.call('bob', 'POST', { action: 'part', sealId: envelope.sealId, name: 'number', data: sealBase64(blobs.number.slice(1)) })).status, 400);
  assert.equal((await f.call('bob', 'POST', { action: 'commit', sealId: envelope.sealId })).status, 409);
  // alice は、bob の受け付け中の封を触れない。
  assert.equal((await f.call('alice', 'POST', { action: 'part', sealId: envelope.sealId, name: 'number', data: sealBase64(blobs.number) })).status, 409);
  // 1 時間たった仮の物は、次の begin で消える。
  clock += NOAH_SEAL_PENDING_MS + 1;
  const again = await sealIdentity(bob.body.keys[0], { ownerScope: bob.body.ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  assert.equal((await f.call('bob', 'POST', { action: 'begin', envelope: again.envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 200);
  assert.equal([...f.bucket.records.keys()].filter(k => k.includes(envelope.sealId)).length, 0);
});

void test('closed setting, empty key file, browser-only owner, other origin, wrong scope and old consent all refuse', async (t) => {
  for (const options of [{ enabled: false }, { keys: [] }]) {
    const f = await fixture(t, options);
    assert.deepEqual((await f.call('alice', 'GET')).body, { available: false });
    const pair = await keyPair();
    const { envelope } = await sealIdentity({ kid: pair.kid, jwk: pair.pub }, { ownerScope: await ownerScopeFor('alice'), sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
    let passed = 0;
    for (const body of [{ action: 'begin', envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION }, { action: 'commit', sealId: envelope.sealId }, { action: 'delete', sealId: envelope.sealId }]) if ((await f.call('alice', 'POST', body)).status < 400) passed += 1;
    assert.equal(passed, 0);
    assert.equal(f.bucket.records.size, 0);
  }
  const f = await fixture(t);
  assert.deepEqual((await f.call('noah-browser:abc', 'GET')).body, { available: false });
  assert.equal((await f.call('noah-browser:abc', 'POST', { action: 'commit', sealId: randomUUID() })).status, 403);
  assert.equal((await f.call('alice', 'POST', { action: 'commit', sealId: randomUUID() }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await f.call('alice', 'POST', { action: 'commit', sealId: randomUUID() }, { 'X-Rock-Owner-Scope': await ownerScopeFor('bob') })).status, 409);
  const state = (await f.call('alice', 'GET')).body;
  const { envelope } = await sealIdentity(state.keys[0], { ownerScope: state.ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  assert.equal((await f.call('alice', 'POST', { action: 'begin', envelope, consentVersion: 'old' })).status, 409);
  assert.equal((await f.call('alice', 'POST', { action: 'begin', envelope: { ...envelope, number: NUMBER }, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 400);
  assert.equal((await f.call('alice', 'POST', { action: 'begin', envelope: { ...envelope, expiresOn: '2020-01-01' }, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 400);
  assert.equal(f.bucket.records.size, 0);
});

void test('the handover record only grows: no DELETE, no rewrite, and state changes only from started', async (t) => {
  const { sql, db } = database(t);
  const handovers = createNoahIdentityHandovers(db, () => 1000);
  assert.equal(await handovers.start({ id: 'h1', ownerId: 'alice', sealId: 's1', destination: 'example', revision: 1, fields: ['passport'] }), true);
  assert.equal(await handovers.settle('h1', 'alice', 'sent'), true);
  assert.equal(await handovers.settle('h1', 'alice', 'failed'), false);
  let passed = 0;
  for (const statement of ['DELETE FROM noah_identity_handovers', "UPDATE noah_identity_handovers SET state='failed'", "UPDATE noah_identity_handovers SET fields='[]'", "INSERT INTO noah_identity_handovers(id,owner_id,destination,destination_revision,level,fields,state,created_at,settled_at) VALUES ('h2','alice','x',1,'document','[]','sent',1,1)"]) {
    try { sql.prepare(statement).run(); passed += 1; } catch { /* refused */ }
  }
  assert.equal(await handovers.start({ id: 'h3', ownerId: 'alice', sealId: 's1', destination: 'example', revision: 1, fields: ['passport'] }), true);
  try { sql.prepare("UPDATE noah_identity_handovers SET destination='other' WHERE id='h3'").run(); passed += 1; } catch { /* refused */ }
  assert.equal(passed, 0);
  assert.deepEqual(sql.prepare('SELECT id, state FROM noah_identity_handovers ORDER BY id').all().map(r => [r.id, r.state]), [['h1', 'sent'], ['h3', 'started']]);
  assert.deepEqual((await handovers.recent('alice'))[0].fields, ['passport']);
  assert.deepEqual(await handovers.recent('bob'), []);
});

const endpoint = 'https://browser.example.test/v1/session';
const basis = (checkedOn = TODAY) => ({ text: '本人確認書類の提出が必要です。', source: 'https://provider.test/help/identity', checkedOn });
const browserProvider = (extra = {}) => ({ id: 'example', execution: 'browser', executorUrl: endpoint, mcpUrl: 'https://provider.test/mcp', revision: 1, fields: [{ key: 'email' }, { key: 'passport', seal: 'number' }], identityBasis: basis(), ...extra });

void test('provider settings: seal only on browser providers, never with a saved-profile field; the basis must be fresh (90 days)', () => {
  const base = { id: 'example', name: 'Example', agentIds: ['agent'], revision: 1, providerOrigin: 'https://provider.example.com/', verificationUrl: 'https://provider.example.com/verify', termsUrl: 'https://provider.example.com/terms', termsVersion: '1', executorUrl: 'https://browser.example.com/v1/session', executorName: 'Noah', execution: 'browser', requiresAccount: true, mcpUrl: 'https://provider.example.com/mcp',
    fields: [{ key: 'email', label: 'メール', type: 'email', required: true, maxLength: 200 }, { key: 'passport', label: '番号', type: 'text', seal: 'number', required: false, maxLength: 12 }],
    identityBasis: { ...basis('2026-12-01'), source: 'https://provider.example.com/help/identity' } };
  const parsed = parseRegistrationProviders(JSON.stringify([base]));
  assert.equal(parsed.length, 1); assert.deepEqual(parsed[0].fields.map(f => f.seal ?? null), [null, 'number']); assert.equal(parsed[0].identityBasis.checkedOn, '2026-12-01');
  let accepted = 0;
  const { execution: _e, requiresAccount: _r, mcpUrl: _m, ...http } = base;
  for (const config of [http, { ...base, fields: [base.fields[0], { ...base.fields[1], profileField: 'name' }] }, { ...base, fields: [base.fields[0], { ...base.fields[1], type: 'file' }] },
    { ...base, fields: [base.fields[0], { ...base.fields[1], seal: 'secret' }] }, { ...base, fields: [base.fields[0], { key: 'document', label: '書類', type: 'file', seal: 'file1', required: false, maxLength: 200 }] }, { ...base, fields: [base.fields[0], base.fields[1], { ...base.fields[1], key: 'again' }] },
    { ...base, identityBasis: { ...base.identityBasis, source: 'https://elsewhere.example.com/help' } }, { ...base, fields: [base.fields[0], { key: 'doc', label: '書類', type: 'file', profileField: 'identityDocument', required: false, maxLength: 200 }] }]) {
    accepted += parseRegistrationProviders(JSON.stringify([config])).length;
  }
  assert.equal(accepted, 0);
  const now = Date.parse(`${TODAY}T12:00:00Z`);
  assert.equal(sealBasisFresh(basis(), now), true);
  assert.equal(sealBasisFresh(basis(new Date(now - 91 * 86_400_000).toISOString().slice(0, 10)), now), false);
  assert.equal(sealBasisFresh(undefined, now), false);
  assert.equal(sealDeliverable(browserProvider(), now), true);
  assert.equal(sealDeliverable(browserProvider({ identityBasis: undefined }), now), false);
  assert.equal(sealDeliverable({ ...browserProvider(), execution: undefined }, now), false);
});

async function browserFixture(t, provider) {
  const f = await fixture(t);
  const done = await f.deposit();
  const records = new Map(); let etag = 0; const bodies = []; let mode = 'filled'; let sealedSeen = 0;
  const bucket = { get: async k => { const o = records.get(k); return o ? { ...o, size: o.data.length, text: async () => o.data } : null; }, put: async (k, data, options) => { const old = records.get(k); if (options.onlyIf.etagMatches && old?.etag !== options.onlyIf.etagMatches || options.onlyIf.etagDoesNotMatch && old) return null; const obj = { data, etag: String(++etag) }; records.set(k, obj); return obj; } };
  const key = randomBytes(32).toString('hex');
  const fetcher = async (url, init) => {
    assert.equal(String(url), endpoint);
    assert.equal(await authenticate(key, new Request(endpoint, { method: 'POST', headers: init.headers }), init.body), true);
    const body = JSON.parse(init.body); bodies.push({ ...body, headers: { ...init.headers } });
    assert.equal(init.headers['Content-Length'], String(new TextEncoder().encode(init.body).length));
    assert.equal(init.headers['X-Noah-Sealed'] === '1', body.sealed !== undefined, 'the sealed header goes with a seal, and only then');
    if (body.sealed) assert.equal(init.headers['X-Noah-Head-Signature'], await headSignature(key, init.headers['X-Noah-Time'], init.headers['Content-Length'], true));
    if (mode === 'lost') throw Error('lost response');
    if (mode === 'busy') return Response.json({ state: 'rejected', reason: 'busy' }, { status: 429 });
    if (mode === 'down') return new Response('unavailable', { status: 503 });
    // 偽の Worker: 値を入れた後の終わり方（filled・cleared・after_submit）は sealEntered: true、入れる前（rejected・host・form・pending）は false。
    const entered = ['filled', 'cleared', 'after_submit', 'host_after'].includes(mode);
    const seal = mode === 'host_after' ? 'host' : mode;
    if (mode === 'nomark' && body.sealed) return Response.json({ id: body.id, state: 'failed', sequence: 0 });
    if (mode === 'ended') return Response.json({ id: body.id, state: 'unknown', sequence: 0, sealEntered: false, ended: true }, { status: 410 });
    if (mode === 'first_filled' && body.sealed) { sealedSeen += 1; return Response.json({ id: body.id, state: sealedSeen === 1 ? 'completed' : 'completed', sequence: 0, seal: sealedSeen === 1 ? 'filled' : 'withheld', sealEntered: true, ended: true }); }
    if (mode === 'withheld' && body.sealed) return Response.json({ id: body.id, state: 'completed', sequence: 0, seal: 'withheld', sealEntered: true, ended: true });
    return Response.json({ id: body.id, state: body.sealed && mode !== 'pending' ? (mode === 'filled' ? 'completed' : 'failed') : 'needs_user', sequence: 0, ...(body.sealed ? { seal, sealEntered: entered, ended: mode !== 'pending' } : {}) });
  };
  const handovers = createNoahIdentityHandovers(f.data.db);
  const runtime = createNoahBrowserRegistration({ url: endpoint, key, store: createNoahExternalAccountStore(bucket, { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } }), providers: [provider], authenticate: async r => r.headers.get('x-user'), fetcher, handovers, seals: f.store });
  const request = async (user = 'alice') => new Request('https://avoado.si/api/noah/registration', { method: 'POST', headers: { 'x-user': user, 'X-Rock-Owner-Scope': await ownerScopeFor(user) } });
  const sealedFor = async (user = 'alice') => { const found = await f.store.sealedFor(user, done.sealId); return { ownerId: user, ownerScope: await ownerScopeFor(user), envelope: found.envelope, parts: found.parts, permit: await signPermit(OWNER_KEY, { ownerScope: await ownerScopeFor(user), sealId: done.sealId, destination: 'example', revision: 1, values: { email: 'a@provider.test' } }, Date.now() + 60_000), fields: ['passport'] }; };
  const continuePermit = async (job) => signPermit(OWNER_KEY, { ownerScope: await ownerScopeFor('alice'), sealId: done.sealId, destination: 'example', revision: 1, job }, Date.now() + 60_000);
  return { ...f, done, bodies, runtime, request, sealedFor, continuePermit, setMode: (value) => { mode = value; } };
}

void test('the sealed document goes only to a browser registration with a fresh basis, still sealed, with a started → sent record', async (t) => {
  const f = await browserFixture(t, browserProvider());
  const execute = await f.runtime.executor(await f.request(), browserProvider());
  const id = randomUUID();
  // 送れた後に鍵を確かめられない時、Noah は「完了」と言わずに「結果不明」と扱う（今までの決まり）。
  assert.equal(await execute(id, { email: 'a@provider.test' }, undefined, await f.sealedFor()), 'unknown');
  assert.equal(f.bodies.length, 1); assert.ok(f.bodies[0].sealed);
  assert.equal(f.bodies[0].sealed.envelope.sealId, f.done.sealId);
  assert.doesNotMatch(JSON.stringify(f.bodies), new RegExp(NUMBER));
  assert.deepEqual(f.data.sql.prepare('SELECT id, seal_id, destination, level, fields, state FROM noah_identity_handovers').all().map(r => ({ ...r })),
    [{ id, seal_id: f.done.sealId, destination: 'example', level: 'document', fields: '["passport"]', state: 'sent' }]);
  // 画面の GET は、渡した記録を項目の名前だけで返す。
  const state = (await f.call('alice', 'GET')).body;
  assert.deepEqual(state.handovers.map(h => [h.destination, h.fields.join(','), h.state]), [['example', 'passport', 'sent']]);
});

void test('no seal for a stale or missing basis, for another owner, or after an unknown result (never sent again)', async (t) => {
  const stale = browserProvider({ identityBasis: basis(new Date(Date.now() - 91 * 86_400_000).toISOString().slice(0, 10)) });
  const f = await browserFixture(t, stale);
  await (await f.runtime.executor(await f.request(), stale))(randomUUID(), { email: 'a@provider.test' }, undefined, await f.sealedFor());
  assert.equal(f.bodies[0].sealed, undefined);
  const g = await browserFixture(t, browserProvider());
  await (await g.runtime.executor(await g.request('bob'), browserProvider()))(randomUUID(), { email: 'b@provider.test' }, undefined, await g.sealedFor('alice'));
  assert.equal(g.bodies[0].sealed, undefined, 'a seal of alice never travels in a registration of bob');
  const h = await browserFixture(t, browserProvider());
  h.setMode('lost');
  const execute = await h.runtime.executor(await h.request(), browserProvider());
  const first = randomUUID();
  const lostSeal = await h.sealedFor();
  await assert.rejects(() => execute(first, { email: 'a@provider.test' }, undefined, lostSeal));
  assert.equal(h.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(first).state, 'unknown');
  h.setMode('filled');
  assert.equal(await execute(first, { email: 'a@provider.test' }, undefined, await h.sealedFor()), 'needs_user');
  assert.equal(await execute(randomUUID(), { email: 'a@provider.test' }, undefined, await h.sealedFor()), 'unknown');
  assert.equal(h.bodies.filter(body => body.sealed && body.action === 'register').length, 1, 'the seal was offered once and never again after the unknown result');
  // 封が使われなかった（Worker が開けなかった・欄を空にした）時は failed。
  const k = await browserFixture(t, browserProvider()); k.setMode('rejected');
  const id = randomUUID();
  await (await k.runtime.executor(await k.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await k.sealedFor());
  assert.equal(k.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'failed');
});

void test('the screen words exist in six languages and never claim that nobody, or the operator, can read the documents', () => {
  for (const [ja, rest] of Object.entries(NOAH_IDENTITY_SEAL_MESSAGES)) {
    assert.equal(rest.length, 5, ja);
    assert.ok(rest.every(text => typeof text === 'string' && text.length > 0), ja);
  }
  const words = JSON.stringify(NOAH_IDENTITY_SEAL_MESSAGES) + readFileSync(new URL('components/noah-identity-seal.tsx', root), 'utf8') + readFileSync(new URL('docs/services/noah-identity-seal.md', root), 'utf8').replace(/^.*(?:書かない|残る穴).*$/gm, '');
  assert.doesNotMatch(words, /だれも読め|誰も読め|運営も読め|ゼロ知識|zero[- ]knowledge|no one can read|nobody can read/i);
  assert.ok(Object.hasOwn(NOAH_IDENTITY_SEAL_MESSAGES, 'マイナンバー（個人番号）・暗証番号・書類や顔の画像は、預かりません。画像が要る時は、登録先の画面で、あなたが直接出してください。'));
  assert.doesNotMatch(readFileSync(new URL('lib/noah-identity-seal.ts', root), 'utf8'), /my_?number/i, 'no My Number Card in the kinds');
});

void test('(h) a refusal before any work marks the record failed (the seal may be asked for again); an unmarked error stays unknown', async (t) => {
  for (const [mode, expected] of [['busy', 'failed'], ['down', 'unknown']]) {
    const f = await browserFixture(t, browserProvider());
    f.setMode(mode);
    const id = randomUUID();
    await assert.rejects(async () => (await f.runtime.executor(await f.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await f.sealedFor()));
    assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, expected, mode);
  }
  const f = await browserFixture(t, browserProvider());
  f.setMode('busy');
  await assert.rejects(async () => (await f.runtime.executor(await f.request(), browserProvider()))(randomUUID(), { email: 'a@provider.test' }, undefined, await f.sealedFor()));
  f.setMode('filled');
  const again = randomUUID();
  // 別の登録先の口座に移っていないので、同じ登録先の新しい仕事は、口座の側で止まる。記録の側は、次の依頼を止めない（started・unknown が無い）。
  assert.equal(await createNoahIdentityHandovers(f.data.db).start({ id: again, ownerId: 'alice', sealId: f.done.sealId, destination: 'example', revision: 1, fields: ['passport'] }), true);
});

void test('a pending seal stays started; only the owner pressing continue sends it again, sealed, and settles the record', async (t) => {
  const f = await browserFixture(t, browserProvider());
  f.setMode('pending');
  const id = randomUUID();
  assert.equal(await (await f.runtime.executor(await f.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await f.sealedFor()), 'needs_user');
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'started');
  const control = async (body) => f.runtime.control(new Request(`https://avoado.si/api/noah/registration/browser?job=${id}&provider=example`, { method: body ? 'POST' : 'GET', headers: { 'x-user': 'alice', origin: 'https://avoado.si', 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('alice') }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  await control();
  assert.equal(f.bodies.at(-1).sealed, undefined, 'looking at the screen never sends the seal');
  f.setMode('after_submit');
  assert.deepEqual((await (await control()).json()).sealWaiting, { sealId: f.done.sealId, revision: 1 });
  const unsigned = await (await control({ action: 'resume' })).json();
  assert.equal(f.bodies.at(-1).sealed, undefined, 'continue without the owner signature never sends the seal');
  assert.ok(unsigned.sealWaiting);
  const reply = await (await control({ action: 'resume', permit: await f.continuePermit(id) })).json();
  assert.ok(f.bodies.at(-1).sealed, 'continue sends the seal again, still sealed');
  assert.deepEqual(f.bodies.at(-1).sealFields, [{ key: 'passport', seal: 'number' }]);
  assert.doesNotMatch(JSON.stringify(f.bodies), new RegExp(NUMBER));
  assert.equal(reply.reason, 'after_submit');
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'unknown');
  const count = f.bodies.filter(b => b.sealed).length;
  await control({ action: 'resume', permit: await f.continuePermit(id) });
  assert.equal(f.bodies.filter(b => b.sealed).length, count, 'after an unknown result the seal is never sent again');
});

void test('(g) size limits: anything over 8 KiB is refused with 413, so an image cannot be sent, and a file part has no place to go', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.call('alice', 'POST', { action: 'part', sealId: randomUUID(), name: 'file1', data: 'A'.repeat(12_000) })).status, 413);
  assert.equal((await f.call('alice', 'POST', { action: 'commit', sealId: `${randomUUID()}${' '.repeat(9000)}` })).status, 413);
  assert.equal(f.bucket.records.size, 0);
  const state = (await f.call('alice', 'GET')).body;
  const { envelope, blobs } = await sealIdentity(state.keys[0], { ownerScope: state.ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  assert.equal((await f.call('alice', 'POST', { action: 'begin', envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 200);
  assert.equal((await f.call('alice', 'POST', { action: 'part', sealId: envelope.sealId, name: 'file1', data: sealBase64(blobs.number) })).status, 400);
  assert.equal([...f.bucket.records.keys()].some(key => key.includes('file')), false);
});

void test('no part of the drop box can choose, send or fill an image (R-noah-registration-agent-02)', () => {
  for (const path of ['components/noah-identity-seal.tsx', 'components/noah-registration-seal.tsx', 'lib/noah-identity-seal.ts', 'lib/noah-identity-seal-store.ts', 'lib/noah-identity-seal-api.ts', 'services/noah-registration-browser/worker.mjs', 'services/noah-registration-browser/protocol.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(path, root), 'utf8'), /file[12]|type="file"|DataTransfer|image\/(?:png|jpeg)|application\/pdf/, path);
  }
});

void test('(i) cleanup never deletes a committed seal whose pending mark was left behind, and does not count it twice', async (t) => {
  let clock = Date.now();
  const f = await fixture(t, { now: () => clock });
  const first = await f.deposit();
  // commit は済んだが、仮の印から外し損ねた（別のタブとぶつかった）形を作る。
  const pendingKey = [...f.bucket.records.keys()].find(k => k.endsWith('/pending.json'));
  await f.bucket.put(pendingKey, JSON.stringify({ items: [{ sealId: first.sealId, at: clock }] }));
  // 1 時間の中: 二重に数えないので、2 件目を入れられる。
  assert.equal((await f.deposit('alice', { kind: 'drivers_license', number: '123456789012' })).status, 200);
  await f.call('alice', 'POST', { action: 'delete', sealId: (await f.call('alice', 'GET')).body.seals.find(seal => seal.id !== first.sealId).id });
  await f.bucket.put(pendingKey, JSON.stringify({ items: [{ sealId: first.sealId, at: clock }] }));
  clock += NOAH_SEAL_PENDING_MS + 1;
  assert.equal((await f.deposit('alice', { kind: 'drivers_license', number: '123456789012' })).status, 200);
  assert.ok([...f.bucket.records.keys()].some(k => k.endsWith(`${first.sealId}/envelope.json`)), 'the committed seal is kept');
  assert.ok(await f.store.sealedFor('alice', first.sealId), 'and still usable');
});

void test('(j) REPLACE cannot rewrite the append-only records or revive a deleted seal; (k) commit never succeeds on an id held by someone else', async (t) => {
  const { sql, db } = database(t);
  const handovers = createNoahIdentityHandovers(db, () => 1000);
  await handovers.start({ id: 'h1', ownerId: 'alice', sealId: 's1', destination: 'example', revision: 1, fields: ['passport'] });
  await handovers.settle('h1', 'alice', 'unknown');
  let passed = 0;
  for (const statement of [
    "INSERT OR REPLACE INTO noah_identity_handovers(id,owner_id,seal_id,destination,destination_revision,level,fields,state,created_at) VALUES ('h1','alice','s1','example',1,'document','[]','started',2)",
    "REPLACE INTO noah_identity_handovers(id,owner_id,seal_id,destination,destination_revision,level,fields,state,created_at) VALUES ('h1','alice','s1','example',1,'document','[]','started',2)",
  ]) { try { sql.prepare(statement).run(); passed += 1; } catch { /* refused */ } }
  sql.prepare("INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES ('s9','alice','k1','passport','JP',10,'2031-01-01',1)").run();
  sql.prepare("UPDATE noah_identity_seals SET deleted_at=5 WHERE id='s9'").run();
  for (const statement of ["REPLACE INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES ('s9','alice','k1','passport','JP',10,'2031-01-01',1)", "INSERT OR REPLACE INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES ('s9','bob','k1','passport','JP',10,'2031-01-01',1)"]) {
    try { sql.prepare(statement).run(); passed += 1; } catch { /* refused */ }
  }
  assert.equal(passed, 0);
  assert.equal(sql.prepare("SELECT state FROM noah_identity_handovers WHERE id='h1'").get().state, 'unknown');
  assert.equal(sql.prepare("SELECT deleted_at FROM noah_identity_seals WHERE id='s9'").get().deleted_at, 5);
  assert.equal(await handovers.start({ id: 'h1', ownerId: 'alice', sealId: 's2', destination: 'other', revision: 1, fields: [] }), false, 'a taken id is not reused');
  // (k)
  const f = await fixture(t);
  const bob = await f.call('bob', 'GET');
  const { envelope, blobs } = await sealIdentity(bob.body.keys[0], { ownerScope: bob.body.ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signer: SIGNER });
  assert.equal((await f.call('bob', 'POST', { action: 'begin', envelope, consentVersion: NOAH_SEAL_CONSENT_VERSION })).status, 200);
  for (const part of envelope.parts) await f.call('bob', 'POST', { action: 'part', sealId: envelope.sealId, name: part.name, data: sealBase64(blobs[part.name]) });
  f.data.sql.prepare("INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES (?,'mallory','k1','passport','JP',10,'2031-01-01',1)").run(envelope.sealId);
  assert.equal((await f.call('bob', 'POST', { action: 'commit', sealId: envelope.sealId })).status, 409);
  assert.deepEqual((await f.call('bob', 'GET')).body.seals, []);
});

void test('(1.1) after a sealed value is entered, every ending other than sent is unknown; failed only when nothing was entered', async (t) => {
  for (const [mode, expected] of [['filled', 'sent'], ['cleared', 'unknown'], ['after_submit', 'unknown'], ['host_after', 'unknown'], ['rejected', 'failed'], ['permit', 'failed'], ['host', 'failed'], ['form', 'failed'], ['nomark', 'unknown'], ['pending', 'started']]) {
    const f = await browserFixture(t, browserProvider());
    f.setMode(mode);
    const id = randomUUID();
    await (await f.runtime.executor(await f.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await f.sealedFor());
    assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, expected, mode);
  }
  assert.equal(handoverState({ id: 'x', state: 'failed', seal: 'host' }), 'unknown', 'without an explicit sealEntered: false the result is unknown');
  assert.equal(handoverState({ id: 'x', state: 'failed', seal: 'withheld', sealEntered: true }), null);
});

void test('(1.1) pressing continue twice, one after the other or at the same time, never turns a sent record into failed or sends the seal after it was sent', async (t) => {
  const f = await browserFixture(t, browserProvider());
  f.setMode('pending');
  const id = randomUUID();
  await (await f.runtime.executor(await f.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await f.sealedFor());
  const control = async () => f.runtime.control(new Request(`https://avoado.si/api/noah/registration/browser?job=${id}&provider=example`, { method: 'POST', headers: { 'x-user': 'alice', origin: 'https://avoado.si', 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('alice') }, body: JSON.stringify({ action: 'resume', permit: await f.continuePermit(id) }) }));
  // 同時: Worker は同じ仕事を 1 回だけ使う（1 回目 filled、2 回目 withheld）。
  f.setMode('first_filled');
  await Promise.all([control(), control()]);
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'sent');
  const sent = f.bodies.filter(b => b.sealed).length;
  await control();
  assert.equal(f.bodies.filter(b => b.sealed).length, sent, 'after sent, continue never carries the seal again');
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'sent');
});

void test('(1.6) a session that ended before any sealed value was entered frees the record; when the Worker cannot be asked, it stays started', async (t) => {
  const f = await browserFixture(t, browserProvider());
  f.setMode('pending');
  const id = randomUUID();
  await (await f.runtime.executor(await f.request(), browserProvider()))(id, { email: 'a@provider.test' }, undefined, await f.sealedFor());
  const look = async () => f.runtime.control(new Request(`https://avoado.si/api/noah/registration/browser?job=${id}&provider=example`, { headers: { 'x-user': 'alice' } }));
  f.setMode('down'); await look();
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'started', 'unknown to us: keep it');
  f.setMode('ended'); await look();
  assert.equal(f.data.sql.prepare('SELECT state FROM noah_identity_handovers WHERE id=?').get(id).state, 'failed');
  assert.equal(await createNoahIdentityHandovers(f.data.db).start({ id: randomUUID(), ownerId: 'alice', sealId: f.done.sealId, destination: 'example', revision: 1, fields: ['passport'] }), true, 'the next request is no longer blocked');
});

void test('W-10: a permit given ahead goes to one job only, belongs to its owner and its live seal, and never leaves the server through a reply', async (t) => {
  let clock = Date.now();
  const f = await fixture(t, { now: () => clock });
  const { sealId } = await f.deposit(), ownerScope = await ownerScopeFor('alice');
  const make = async (lifeMs = 60_000) => signPermit(OWNER_KEY, { ownerScope, sealId, destination: 'example', revision: 2 }, clock + lifeMs);
  const permit = await make();
  const body = { action: 'permit', sealId, destination: 'example', revision: 2, permit };
  assert.equal((await f.call('bob', 'POST', body)).status, 404, 'not for a seal of someone else');
  for (const bad of [{ ...body, permit: { ...permit, signature: 'x' } }, { ...body, permit: { ...permit, expiresAt: clock - 1 } }, { ...body, permit: await make(91 * 86_400_000) }, { ...body, destination: 'Bad Name' }, { ...body, revision: 0 }]) assert.equal((await f.call('alice', 'POST', bad)).status, 400);
  const saved = await f.call('alice', 'POST', body);
  assert.deepEqual(saved.body.permits, [{ sealId, destination: 'example', revision: 2, expiresAt: permit.expiresAt }]);
  assert.ok(!f.replies.join('\n').includes(permit.signature));
  const { permits } = f.store, want = { sealId, destination: 'example', revision: 2 };
  assert.equal(await permits.claim('bob', { ...want, job: 'j0' }), null);
  assert.equal(await permits.claim('alice', { ...want, revision: 3, job: 'j0' }), null, 'a changed destination needs a new permit');
  const claimed = await Promise.all(['j1', 'j2', 'j3'].map(job => permits.claim('alice', { ...want, job })));
  assert.deepEqual(claimed.filter(Boolean), [permit]);
  assert.deepEqual((await f.call('alice', 'GET')).body.permits, []);
  await f.call('alice', 'POST', { ...body, permit: await make() }); clock += 61_000;
  assert.equal(await permits.claim('alice', { ...want, job: 'j4' }), null, 'an expired permit is not handed out');
});

void test('W-3・W-9: the number goes with an agent registration only when the stage does not ask, once per permit, and never for someone else', async (t) => {
  const f = await fixture(t), ownerScope = await ownerScopeFor('alice');
  const { sealId } = await f.deposit();
  const give = async (revision = 1) => f.store.permit('alice', { sealId, destination: 'example', revision, permit: await signPermit(OWNER_KEY, { ownerScope, sealId, destination: 'example', revision, values: { email: 'a@provider.test' } }, Date.now() + 60_000) });
  let stage = 'ask', reads = 0;
  const choose = createNumberChooser({ seals: f.store, stage: async () => { reads += 1; if (stage === 'broken') throw Error('trust'); return stage; } });
  await give();
  for (const next of ['ask', 'deny', 'broken']) { stage = next; assert.equal(await choose('alice', browserProvider(), `job-${next}`), null, next); }
  stage = 'tell';
  assert.equal(await choose('bob', browserProvider(), 'job-b'), null);
  assert.equal(await choose('alice', browserProvider({ identityBasis: undefined }), 'job-x'), null, 'no basis, no number');
  assert.equal(await choose('alice', browserProvider({ revision: 2 }), 'job-x'), null, 'a changed destination');
  const both = await Promise.all([choose('alice', browserProvider(), 'job-1'), choose('alice', browserProvider(), 'job-2')]);
  assert.equal(both.filter(Boolean).length, 1); assert.equal(both.find(Boolean).sealId, sealId);
  await give(); stage = 'trust';
  assert.equal((await choose('alice', browserProvider(), 'job-3')).sealId, sealId, 'no waiting when the owner entrusts it');
  assert.ok(reads > 0);
});

void test('W-9: through the real registration entry, the chosen number reaches the Worker once; a seal of someone else and an unsigned one are refused', async (t) => {
  const provider = browserProvider({ name: 'Example', agentIds: ['agent'], revision: 1, providerOrigin: 'https://provider.test/', verificationUrl: 'https://provider.test/verify', termsUrl: 'https://provider.test/terms', termsVersion: '1', executorName: 'Noah',
    fields: [{ key: 'email', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 200 }, { key: 'passport', label: '番号', type: 'text', seal: 'number', required: true, maxLength: 12 }], requiresAccount: true });
  const f = await browserFixture(t, provider);
  f.data.sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const profiles = createNoahProfileStore(memoryBucket(), { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } });
  for (const owner of ['alice', 'bob']) await profiles.change(owner, 0, p => ({ ...p, reuseEnabled: true, fields: { email: 'a@provider.test' }, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: ['email'], documents: [] }] }));
  const post = async (owner, id, profile) => {
    const api = createNoahRegistrationApi({ db: f.data.db, providers: [provider], token: 't'.repeat(40), executor: f.runtime.executor, resolveProfile: registrationProfileResolver(profiles, async () => owner, true, f.store) });
    const response = await api(new Request('https://avoado.si/api/noah/registration', { method: 'POST', headers: { origin: 'https://avoado.si', 'Content-Type': 'application/json', 'x-user': owner, 'X-Noah-Registration-Key': 'a'.repeat(64), 'X-Rock-Owner-Scope': await ownerScopeFor(owner) },
      body: JSON.stringify({ action: 'start', id, providerId: 'example', agentId: 'agent', revision: 1, termsVersion: '1', values: {}, consent: true, termsAccepted: true, profile: { revision: 1, fields: ['email'], ...profile } }) }));
    return response.status;
  };
  const { permit } = await f.sealedFor('alice'), sealId = f.done.sealId, id = randomUUID();
  assert.equal(await post('alice', randomUUID(), { sealId }), 409, 'no signature');
  assert.equal(await post('bob', randomUUID(), { sealId, permit }), 409, 'a seal of someone else');
  assert.equal(f.bodies.length, 0);
  assert.deepEqual(await Promise.all([post('alice', id, { sealId, permit }), post('alice', id, { sealId, permit })]).then(all => all.every(status => status < 300)), true);
  const sealed = f.bodies.filter(body => body.sealed);
  assert.equal(sealed.length, 1); assert.equal(sealed[0].sealed.envelope.sealId, sealId); assert.deepEqual(sealed[0].sealed.permit, permit);
  assert.doesNotMatch(JSON.stringify(f.bodies), new RegExp(NUMBER));
});
