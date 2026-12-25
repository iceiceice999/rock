// 本人の鍵（作業票 104）。秘密の値は、毎回その場で作る乱数。
import assert from 'node:assert/strict';
import { createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  createOwnerKey, newRecoveryCode, openOwnerBytes, openOwnerKey, openOwnerText, OwnerKeyError, ownerKeyPrfInput, ownerKeyWrapValid,
  readPrfOutput, readRecoveryCode, sealOwnerBytes, sealOwnerText, wrapOwnerKey,
} from '../lib/owner-key.ts';
import { OWNER_KEY_WRAP_LIMIT, ownerKeyStore } from '../lib/owner-key-store.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { d1 } from './fixtures/noah/sns.mjs';

const OWNER = 'owner-a', OTHER = 'owner-b';
const scope = await ownerScopeFor(OWNER), otherScope = await ownerScopeFor(OTHER);
const memory = (itemId = 'memory-1', ownerScope = scope) => ({ ownerScope, kind: 'memory', itemId });
const file = (itemId = 'file-1', ownerScope = scope) => ({ ownerScope, kind: 'file', itemId });
const recovery = (code = newRecoveryCode()) => ({ method: 'recovery_code', code });
const passkey = () => ({ method: 'passkey_prf', credentialId: randomBytes(24).toString('base64url'), output: new Uint8Array(randomBytes(32)) });
const failed = (error) => error instanceof OwnerKeyError && error.code === 'open_failed';
const refused = (error) => error instanceof OwnerKeyError && error.code === 'invalid';
/** サーバーを通った後の形（JSON にして戻す）。 */
const sent = (value) => JSON.parse(JSON.stringify(value));
const flip = (bytes, bit) => { const copy = Uint8Array.from(bytes); copy[bit >> 3] ^= 1 << (bit & 7); return copy; };
const from64 = (text) => Buffer.from(text, 'base64');
const ddl = (folder = 'drizzle') => readFileSync(new URL(`../${folder}/0103_noah_owner_key_wraps.sql`, import.meta.url), 'utf8');

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(ddl());
  let clock = 1_000;
  return { sql, store: ownerKeyStore(d1(sql).db, () => clock++), rows: () => sql.prepare('SELECT * FROM noah_owner_key_wraps ORDER BY owner_id, method, credential_id').all().map((row) => ({ ...row })) };
}

void test('a second device opens the data with the recovery code alone, or with the PRF output alone', async () => {
  const dek = await createOwnerKey(), code = recovery(), prf = passkey(), text = `思い出 ${randomBytes(8).toString('hex')}`;
  const wraps = sent([await wrapOwnerKey(scope, dek, code), await wrapOwnerKey(scope, dek, prf)]);
  const sealed = await sealOwnerText(dek, memory(), text);
  for (const [wrap, secret] of [[wraps[0], code], [wraps[1], prf]]) {
    const opened = await openOwnerKey(scope, wrap, secret);
    assert.equal(await openOwnerText(opened, memory(), sealed), text);
    assert.equal(opened.key.extractable, false, 'the opened key cannot be read out of the browser');
    await assert.rejects(wrapOwnerKey(scope, opened, recovery()), refused);
  }
  // 復旧コードで開いた端末が、後からパスキーの包みを足せる。
  const added = passkey(), again = await openOwnerKey(scope, wraps[0], code, { rewrap: true });
  assert.equal(await openOwnerText(await openOwnerKey(scope, await wrapOwnerKey(scope, again, added), added), memory(), sealed), text);
});

void test('an environment without PRF saves and opens with the recovery code only', async () => {
  for (const results of [undefined, null, {}, { prf: {} }, { prf: { enabled: false } }, { prf: { results: {} } }, { prf: { results: { first: new ArrayBuffer(16) } } }]) assert.equal(readPrfOutput(results), null);
  const output = randomBytes(32);
  assert.deepEqual(Buffer.from(readPrfOutput({ prf: { results: { first: Uint8Array.from(output).buffer } } })), output);
  assert.deepEqual(Buffer.from(readPrfOutput({ prf: { results: { first: output } } })), output, 'a view into a larger buffer keeps its own bytes');
  assert.deepEqual(ownerKeyPrfInput(), ownerKeyPrfInput());

  const dek = await createOwnerKey(), code = recovery(), bytes = new Uint8Array(randomBytes(70_000));
  const sealed = await sealOwnerBytes(dek, file(), bytes);
  const opened = await openOwnerKey(scope, sent(await wrapOwnerKey(scope, dek, code)), code);
  assert.deepEqual(await openOwnerBytes(opened, file(), sealed), bytes);
  for (const empty of ['', '\uFEFF先頭の印も残す']) assert.equal(await openOwnerText(opened, memory(), await sealOwnerText(opened, memory(), empty)), empty);
});

void test('a separate HKDF-SHA256 and AES-256-GCM implementation reads the same format', async () => {
  const dek = await createOwnerKey(), code = recovery(), prf = passkey(), text = randomBytes(20).toString('hex');
  const gcm = (key, nonce, aad, bytes) => {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(aad));
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]);
  };
  const sealed = await sealOwnerText(dek, memory(), text);
  for (const [secret, input] of [[code, readRecoveryCode(code.code)], [prf, prf.output]]) {
    const wrap = await wrapOwnerKey(scope, dek, secret);
    const info = ['rock-owner-key/1', scope, wrap.method, wrap.credentialId, wrap.keyId].join('\0');
    const key = Buffer.from(hkdfSync('sha256', input, from64(wrap.salt), info, 32));
    const raw = gcm(key, from64(wrap.nonce), info, from64(wrap.wrappedKey));
    assert.equal(raw.length, 32);
    assert.equal(gcm(raw, from64(sealed.nonce), ['rock-owner-data/1', scope, dek.id, 'memory', 'memory-1'].join('\0'), Buffer.from(sealed.ciphertext)).toString(), text);
  }
});

void test('one changed bit in the ciphertext, nonce, salt or wrapped key is refused', async () => {
  const dek = await createOwnerKey(), code = recovery(), sealed = await sealOwnerBytes(dek, file(), new Uint8Array(randomBytes(24)));
  for (let bit = 0; bit < sealed.ciphertext.length * 8; bit++)
    await assert.rejects(openOwnerBytes(dek, file(), { ...sealed, ciphertext: flip(sealed.ciphertext, bit) }), failed);
  await assert.rejects(openOwnerBytes(dek, file(), { ...sealed, ciphertext: sealed.ciphertext.slice(0, -1) }), failed);
  await assert.rejects(openOwnerBytes(dek, file(), { ...sealed, nonce: Buffer.from(flip(from64(sealed.nonce), 3)).toString('base64') }), failed);
  await assert.rejects(openOwnerBytes(dek, file(), { ...sealed, version: 2 }), refused);
  const wrap = await wrapOwnerKey(scope, dek, code);
  for (const name of ['wrappedKey', 'nonce', 'salt']) {
    const bytes = from64(wrap[name]);
    for (let bit = 0; bit < bytes.length * 8; bit++)
      await assert.rejects(openOwnerKey(scope, { ...wrap, [name]: Buffer.from(flip(bytes, bit)).toString('base64') }, code), failed);
  }
  await assert.rejects(openOwnerKey(scope, { ...wrap, keyId: (await createOwnerKey()).id }, code), failed);
});

void test('another person, another code and another place cannot open the data', async () => {
  const mine = await createOwnerKey(), theirs = await createOwnerKey(), code = recovery(), prf = passkey();
  const sealed = await sealOwnerText(mine, memory(), 'mine');
  await assert.rejects(openOwnerText(theirs, memory(), sealed), failed);
  // 番号だけを合わせても、鍵が違えば開かない。
  await assert.rejects(openOwnerText({ id: mine.id, key: theirs.key }, memory(), sealed), failed);
  for (const place of [memory('memory-1', otherScope), memory('memory-2'), file('memory-1')]) await assert.rejects(openOwnerText(mine, place, sealed), failed);
  const wrap = await wrapOwnerKey(scope, mine, code), byPrf = await wrapOwnerKey(scope, mine, prf);
  await assert.rejects(openOwnerKey(scope, wrap, recovery()), failed);
  await assert.rejects(openOwnerKey(otherScope, wrap, code), failed);
  await assert.rejects(openOwnerKey(scope, byPrf, { ...prf, output: new Uint8Array(randomBytes(32)) }), failed);
  await assert.rejects(openOwnerKey(scope, byPrf, code), refused);
  await assert.rejects(openOwnerKey(scope, byPrf, { ...passkey(), output: prf.output }), refused);
});

void test('every save uses a new 96-bit nonce, even for the same content', async () => {
  const dek = await createOwnerKey(), bytes = new Uint8Array(randomBytes(16)), nonces = new Set(), bodies = new Set();
  for (let i = 0; i < 500; i++) {
    const sealed = await sealOwnerBytes(dek, file(i % 2 ? 'same' : `file-${i}`), bytes);
    assert.equal(from64(sealed.nonce).length, 12);
    nonces.add(sealed.nonce); bodies.add(Buffer.from(sealed.ciphertext).toString('hex'));
  }
  assert.equal(nonces.size, 500);
  assert.equal(bodies.size, 500);
});

void test('a recovery code carries 128 random bits and survives being copied by hand', () => {
  const seen = new Set(), ones = Array(128).fill(0);
  for (let i = 0; i < 400; i++) {
    const code = newRecoveryCode(), bytes = readRecoveryCode(code);
    assert.match(code, /^(?:[0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/);
    assert.equal(bytes.length, 16);
    seen.add(Buffer.from(bytes).toString('hex'));
    for (let bit = 0; bit < 128; bit++) ones[bit] += (bytes[bit >> 3] >> (bit & 7)) & 1;
    const wide = code.split('').map((c) => (c === '-' ? '　' : String.fromCharCode(c.charCodeAt(0) + 0xfee0))).join('');
    for (const copied of [code.toLowerCase(), code.replaceAll('-', ' '), wide, code.replaceAll('0', 'o').replaceAll('1', 'l')]) assert.deepEqual(readRecoveryCode(copied), bytes);
  }
  assert.equal(seen.size, 400);
  assert.ok(ones.every((count) => count > 100 && count < 300), 'every one of the 128 bits varies');
  const code = newRecoveryCode();
  for (const bad of ['', code.slice(0, -1), `${code}0`, `U${code.slice(1)}`, `${code.slice(0, -1)}1`]) assert.equal(readRecoveryCode(bad), null);
});

void test('the saved row holds no plain key, PRF output or recovery code', async (t) => {
  const { store, rows } = database(t), dek = await createOwnerKey(), code = recovery(), prf = passkey();
  for (const secret of [code, prf]) assert.equal((await store.save(OWNER, sent(await wrapOwnerKey(scope, dek, secret)), 0)).state, 'saved');
  const text = JSON.stringify(rows()), raw = Buffer.from(await crypto.subtle.exportKey('raw', dek.key));
  assert.equal(rows().length, 2);
  for (const bytes of [raw, Buffer.from(prf.output), Buffer.from(readRecoveryCode(code.code))])
    for (const form of ['hex', 'base64', 'base64url']) assert.equal(text.toLowerCase().includes(bytes.toString(form).replace(/=+$/, '').toLowerCase()), false);
  for (const plain of [code.code, code.code.replaceAll('-', '')]) assert.equal(text.includes(plain), false);
  // 読み出した包みだけで、別の端末が開ける。
  const [first, second] = await store.list(OWNER);
  const sealed = await sealOwnerText(dek, memory(), 'saved');
  assert.equal(await openOwnerText(await openOwnerKey(scope, first.wrap, code), memory(), sealed), 'saved');
  assert.equal(await openOwnerText(await openOwnerKey(scope, second.wrap, prf), memory(), sealed), 'saved');
  assert.deepEqual(await store.list(OTHER), []);
});

void test('the store refuses anything other than a wrapped key', async (t) => {
  const { store, rows } = database(t), dek = await createOwnerKey(), wrap = await wrapOwnerKey(scope, dek, recovery());
  const raw = Buffer.from(await crypto.subtle.exportKey('raw', dek.key)).toString('base64');
  assert.equal(ownerKeyWrapValid(wrap), true);
  for (const bad of [
    null, [], raw, newRecoveryCode(), { ...wrap, wrappedKey: raw }, { ...wrap, dek: raw }, { ...wrap, recoveryCode: newRecoveryCode() }, { ...wrap, prf: raw },
    { ...wrap, version: 2 }, { ...wrap, method: 'server' }, { ...wrap, method: 'passkey_prf' }, { ...wrap, credentialId: 'x'.repeat(20) },
  ]) assert.equal((await store.save(OWNER, bad, 0)).state, 'invalid');
  for (const revision of [-1, 1.5, Number.NaN]) assert.equal((await store.save(OWNER, wrap, revision)).state, 'invalid');
  assert.deepEqual(rows(), []);
});

void test('saving the same method again replaces one row by revision', async (t) => {
  const { store, rows } = database(t), dek = await createOwnerKey(), old = recovery(), next = recovery();
  const first = await wrapOwnerKey(scope, dek, old), second = await wrapOwnerKey(scope, dek, next);
  const results = await Promise.all([store.save(OWNER, first, 0), store.save(OWNER, first, 0)]);
  assert.deepEqual(results.map((r) => [r.state, r.stored.revision]), [['saved', 1], ['saved', 1]], 'a repeated send changes nothing');
  assert.equal((await store.save(OWNER, second, 0)).state, 'conflict', 'a new code never replaces the old one by accident');
  const replaced = await store.save(OWNER, second, 1);
  assert.equal(replaced.stored.revision, 2);
  assert.ok(replaced.stored.updatedAt > replaced.stored.createdAt);
  assert.equal((await store.save(OWNER, second, 1)).stored.revision, 2, 'a repeated replacement changes nothing');
  assert.equal((await store.save(OWNER, first, 1)).state, 'conflict', 'a stale replacement is refused');
  assert.equal(rows().length, 1);
  await assert.rejects(openOwnerKey(scope, (await store.list(OWNER))[0].wrap, old), failed);
  assert.equal((await openOwnerKey(scope, (await store.list(OWNER))[0].wrap, next)).id, dek.id);
  // 別の人の行には触らない。
  assert.equal((await store.save(OTHER, second, 2)).state, 'conflict');
  assert.equal(rows().length, 1);
});

void test('two devices that create a key at the same time leave one key, and the number of passkeys is bounded', async (t) => {
  const { store, rows } = database(t), a = await createOwnerKey(), b = await createOwnerKey();
  const wraps = [await wrapOwnerKey(scope, a, recovery()), await wrapOwnerKey(scope, b, passkey())];
  const results = await Promise.all(wraps.map((wrap) => store.save(OWNER, wrap, 0)));
  assert.deepEqual(results.map((r) => r.state), ['saved', 'conflict']);
  assert.equal((await store.save(OWNER, await wrapOwnerKey(scope, b, recovery()), 1)).state, 'conflict', 'a replacement cannot switch to another key');
  for (let i = 1; i < OWNER_KEY_WRAP_LIMIT; i++) assert.equal((await store.save(OWNER, await wrapOwnerKey(scope, a, passkey()), 0)).state, 'saved');
  assert.equal((await store.save(OWNER, await wrapOwnerKey(scope, a, passkey()), 0)).state, 'limit');
  assert.equal(rows().length, OWNER_KEY_WRAP_LIMIT);
  assert.deepEqual([...new Set(rows().map((row) => row.key_id))], [a.id]);
});

void test('the migration only adds, and a second run changes neither the definition nor the rows', async (t) => {
  const { sql, store, rows } = database(t);
  await store.save(OWNER, await wrapOwnerKey(scope, await createOwnerKey(), recovery()), 0);
  const schema = () => sql.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all();
  const before = [schema(), rows()];
  sql.exec(ddl());
  assert.deepEqual([schema(), rows()], before);
  assert.doesNotMatch(ddl().replace(/^--.*$/gm, ''), /\b(?:DROP|DELETE|UPDATE|ALTER)\b/i);
  assert.equal(ddl('drizzle-main'), ddl());
});
