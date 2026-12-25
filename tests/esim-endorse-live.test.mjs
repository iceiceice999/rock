import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { exportSPKI, generateKeyPair, SignJWT } from 'jose';
import { verifySimProof } from '../lib/sim-proof.ts';
import { checkEndorse } from '../scripts/esim-endorse-live-check.mjs';
import { soracomLine } from '../scripts/esim-soracom-line.mjs';

const now = Date.UTC(2026, 11, 24);
const imsi = '001010000000327';
const imei = '004400000000327';
const sim = '8900000000000000327';
const secret = 'synthetic-endorse-live-fixture-secret';
const kid = 'fixture.pem';
const first = await generateKeyPair('RS256', { extractable: true });
const other = await generateKeyPair('RS256');
const publicPem = await exportSPKI(first.publicKey);
const env = { SIM_PROOF_HASH_SECRET: secret, SIM_PROOF_PUBLIC_KEYS_JSON: JSON.stringify({ [kid]: publicPem }) };

function sign({ expires = now / 1000 + 500, keyId = kid, signingKey = first.privateKey, issuer = 'https://soracom.io' } = {}) {
  return new SignJWT({
    iss: issuer, aud: 'soracom-endorse-audience', sub: 'soracom-endorse', iat: now / 1000 - 10, exp: expires,
    'soracom-endorse-claim': { imsi, imei },
  }).setProtectedHeader({ alg: 'RS256', kid: keyId }).sign(signingKey);
}

const run = (token, compare = [], settings = env) => checkEndorse(['-', ...compare], { env: settings, now, stdin: Readable.from([token]) });

void test('a valid sample yields only short digests, dates, and optional comparison', async () => {
  const token = await sign();
  const proof = await verifySimProof(token, { publicKeys: new Map([[kid, publicPem]]), hashSecret: secret, now, maxAgeMs: 600_000 });
  assert.ok(proof);
  const result = await run(JSON.stringify({ token }));
  assert.deepEqual(result, {
    code: 0, output: { ok: true, simDigestHead: proof.simDigest.slice(0, 8), deviceDigestHead: proof.deviceDigest.slice(0, 8),
      issuedAt: new Date(proof.issuedAt).toISOString(), expiresAt: new Date(proof.expiresAt).toISOString() },
  });
  for (const hidden of [token, imsi, imei, secret, proof.simDigest, proof.deviceDigest]) assert.ok(!JSON.stringify(result).includes(hidden));
  assert.equal((await run(token, ['--compare', result.output.simDigestHead])).output.sameSim, true);
  const different = result.output.simDigestHead === 'ffffffff' ? '00000000' : 'ffffffff';
  assert.equal((await run(token, ['--compare', different])).output.sameSim, false);
});

void test('verifier rejects expired, unknown key, edited signature and wrong issuer without leaking input', async () => {
  const original = await sign();
  const [header, payload, signature] = original.split('.');
  const edited = [header, payload, (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1)].join('.');
  for (const [token, reason] of [
    [await sign({ expires: now / 1000 }), 'expired'],
    [await sign({ keyId: 'unknown.pem' }), 'unknown_key'],
    [await sign({ signingKey: other.privateKey }), 'bad_signature'],
    [edited, 'bad_signature'],
    [await sign({ issuer: 'https://demo.invalid' }), 'bad_issuer'],
  ]) {
    const result = await run(token);
    assert.deepEqual(result, { code: 1, output: { ok: false, reason } });
    for (const hidden of [token, imsi, imei, secret]) assert.ok(!JSON.stringify(result).includes(hidden));
  }
  assert.deepEqual(await run('broken'), { code: 1, output: { ok: false, reason: 'malformed' } });
  assert.equal((await run(original, [], {})).code, 2);
  assert.equal((await run(original, [], { ...env, SIM_PROOF_HASH_SECRET: 'too short' })).output.field, 'SIM_PROOF_HASH_SECRET');
});

const authEnv = { SORACOM_AUTH_KEY_ID: 'fixture-key-id', SORACOM_AUTH_KEY: 'fixture-key-secret' };

void test('suspend and resume dry runs do not call auth or line management', async () => {
  let calls = 0;
  const fetcher = () => { ++calls; throw new Error('network should not be called'); };
  for (const action of ['suspend', 'resume']) {
    const result = await soracomLine([action, '--sim', sim], { env: {}, fetcher });
    assert.equal(result.code, 0);
    assert.equal(result.output.dryRun, true);
    assert.ok(!JSON.stringify(result).includes(sim));
  }
  assert.equal(calls, 0);
});

void test('each authorized invocation authenticates and sends exactly one documented SIM operation', async () => {
  for (const [action, method, suffix, status] of [
    ['status', 'GET', '', 'active'],
    ['suspend', 'POST', '/suspend', 'suspended'],
    ['resume', 'POST', '/activate', 'active'],
  ]) {
    const calls = [];
    const fetcher = (url, init) => {
      calls.push({ url, init });
      return url.endsWith('/auth') ? Response.json({ apiKey: 'fixture-api-key', token: 'fixture-token' }) : Response.json({ status, imsi });
    };
    const result = await soracomLine([action, '--sim', sim, ...(action === 'status' ? [] : ['--yes-change-line'])], { env: authEnv, fetcher });
    assert.equal(calls.length, 2);
    const [auth, operation] = calls;
    assert.equal(auth.url, 'https://g.api.soracom.io/v1/auth');
    assert.deepEqual(JSON.parse(auth.init.body), { authKeyId: authEnv.SORACOM_AUTH_KEY_ID, authKey: authEnv.SORACOM_AUTH_KEY, tokenTimeoutSeconds: 180 });
    assert.equal(operation.url, 'https://g.api.soracom.io/v1/sims/' + sim + suffix);
    assert.equal(operation.init.method, method);
    assert.equal(operation.init.redirect, 'error');
    assert.equal(operation.init.headers['X-Soracom-Token'], 'fixture-token');
    assert.equal(result.output.status, status);
    for (const hidden of [sim, imsi, 'fixture-token', ...Object.values(authEnv)]) assert.ok(!JSON.stringify(result).includes(hidden));
  }
});

void test('HTTP and transport failures expose only bounded status, error code and a masked SIM', async () => {
  const badResponse = await soracomLine(['status', '--sim', sim], { env: authEnv, fetcher: () => Response.json({
    code: 'SEM0123', message: `${sim} ${imsi} ${authEnv.SORACOM_AUTH_KEY}`,
  }, { status: 403 }) });
  assert.deepEqual(badResponse.output, { ok: false, reason: 'http_error', operation: 'getSim', sim: '8900…27', step: 'auth', httpStatus: 403, errorCode: 'SEM0123' });
  const badTransport = await soracomLine(['status', '--sim', sim], { env: authEnv, fetcher: () => { throw Error(sim); } });
  assert.equal(badTransport.output.reason, 'request_failed');
  assert.ok(!JSON.stringify(badTransport).includes(sim));
});
