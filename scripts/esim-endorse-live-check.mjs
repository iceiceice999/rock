#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import { MAX_SIM_PROOF_TOKEN_LENGTH, verifySimProof } from '../lib/sim-proof.ts';

const maxInputBytes = MAX_SIM_PROOF_TOKEN_LENGTH + 128;
const maxAgeMs = 600_000;

function trustedKeys(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const entries = Object.entries(value);
    if (!entries.length || entries.some(([kid, pem]) => !kid || typeof pem !== 'string' ||
      !/^-----BEGIN (?:PUBLIC KEY|CERTIFICATE)-----\r?\n/.test(pem.trim()))) return null;
    return new Map(entries.map(([kid, pem]) => [kid, pem.trim()]));
  } catch {
    return null;
  }
}

async function readToken(input) {
  const chunks = [];
  let length = 0;
  for await (const chunk of input) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > maxInputBytes) return null;
    chunks.push(bytes);
  }
  const source = Buffer.concat(chunks).toString('utf8').trim();
  if (!source.startsWith('{')) return source;
  const response = JSON.parse(source);
  return response && typeof response.token === 'string' ? response.token : null;
}

// Unverified hints are used only after verifySimProof has rejected the token.
function rejectedTokenReason(token, publicKeys, now) {
  try {
    if (token.length > MAX_SIM_PROOF_TOKEN_LENGTH || !/^[\w-]+\.[\w-]+\.[\w-]+$/u.test(token)) return 'malformed';
    const header = decodeProtectedHeader(token);
    const payload = decodeJwt(token);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return 'malformed';
    if (!publicKeys.has(header.kid)) return 'unknown_key';
    if (payload.iss !== 'https://soracom.io') return 'bad_issuer';
    if (typeof payload.exp !== 'number' || typeof payload.iat !== 'number') return 'malformed';
    if (payload.exp * 1000 <= now || now - payload.iat * 1000 > maxAgeMs) return 'expired';
    const claims = payload['soracom-endorse-claim'];
    if (!claims || typeof claims !== 'object' || typeof claims.imsi !== 'string' || typeof claims.imei !== 'string'
      || !/^\d{5,15}$/u.test(claims.imsi) || !/^\d{15,16}$/u.test(claims.imei)) return 'malformed';
    if (payload.sub !== 'soracom-endorse' || payload.iat * 1000 > now
      || (typeof payload.nbf === 'number' && payload.nbf * 1000 > now)) return 'malformed';
    const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audience.includes('soracom-endorse-audience')) return 'malformed';
    return 'bad_signature';
  } catch {
    return 'malformed';
  }
}

export async function checkEndorse(args, { env = process.env, stdin = process.stdin, now = Date.now() } = {}) {
  const [file, compare, previous, ...extra] = args;
  if (!file || (file.startsWith('-') && file !== '-') || extra.length ||
    (compare !== undefined && (compare !== '--compare' || !/^[0-9a-f]{8}$/.test(previous ?? '')))) {
    return { code: 2, output: { ok: false, reason: 'usage' } };
  }
  const publicKeys = trustedKeys(env.SIM_PROOF_PUBLIC_KEYS_JSON);
  if (!publicKeys) return { code: 2, output: { ok: false, reason: 'configuration', field: 'SIM_PROOF_PUBLIC_KEYS_JSON' } };
  const hashSecret = env.SIM_PROOF_HASH_SECRET;
  if (!hashSecret || hashSecret.length < 32 || hashSecret === env.ESIMGO_PROFILE_HASH_SECRET) {
    return { code: 2, output: { ok: false, reason: 'configuration', field: 'SIM_PROOF_HASH_SECRET' } };
  }
  let token;
  try {
    token = await readToken(file === '-' ? stdin : createReadStream(file));
  } catch {
    return { code: 1, output: { ok: false, reason: 'malformed' } };
  }
  if (!token || token.length > MAX_SIM_PROOF_TOKEN_LENGTH || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    return { code: 1, output: { ok: false, reason: 'malformed' } };
  }
  const proof = await verifySimProof(token, { publicKeys, hashSecret, now, maxAgeMs });
  if (!proof) return { code: 1, output: { ok: false, reason: rejectedTokenReason(token, publicKeys, now) } };
  const issuedAt = new Date(proof.issuedAt);
  const expiresAt = new Date(proof.expiresAt);
  if (!Number.isFinite(issuedAt.getTime()) || !Number.isFinite(expiresAt.getTime())) {
    return { code: 1, output: { ok: false, reason: 'malformed' } };
  }
  const output = {
    ok: true,
    simDigestHead: proof.simDigest.slice(0, 8),
    deviceDigestHead: proof.deviceDigest.slice(0, 8),
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  if (previous !== undefined) output.sameSim = output.simDigestHead === previous;
  return { code: 0, output };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, output } = await checkEndorse(process.argv.slice(2));
  process.exitCode = code;
  process.stdout.write(JSON.stringify(output) + '\n');
}
