// 投函口の箱（作業票 292）: Worker が封を開けて、フォームに入れる所。鍵は試験の中で毎回作る。
// 本物のブラウザ・本物のサイトは使わない（puppeteer を置き換える）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import puppeteer from '@cloudflare/puppeteer';
import worker, { RegistrationSession, BrowserBudget } from '../worker.mjs';
import { signature } from '../protocol.mjs';
import { sealBase64, sealIdentity } from '../../../lib/noah-identity-seal.ts';
import { ownerScopeFor } from '../../../lib/owner-intent.ts';

const NUMBER = 'TK1234567';
const IMAGE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...new TextEncoder().encode('SEAL-IMAGE-PLAINTEXT')]);
const recipe = { id: 'fixture', revision: 1, domains: [], fields: [{ key: 'name', selector: '#name', required: true }, { key: 'passport', selector: '#passport', required: false, seal: 'number' }, { key: 'document', selector: '#document', required: false, seal: 'file1' }], submit: '#start' };
function context() { const items = new Map(); let queue = Promise.resolve(); const storage = { get: async k => structuredClone(items.get(k)), put: async (k, v) => { items.set(k, structuredClone(v)); }, setAlarm: async () => {}, deleteAlarm: async () => {}, transaction: fn => { const next = queue.then(() => fn(storage)); queue = next.catch(() => {}); return next; } }; return { storage, items }; }
let keys;
async function sealed(owner = 'alice') {
  keys ??= await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const pub = await crypto.subtle.exportKey('jwk', keys.publicKey), priv = await crypto.subtle.exportKey('jwk', keys.privateKey);
  const ownerScope = await ownerScopeFor(owner);
  const { envelope, blobs } = await sealIdentity({ kid: 'k1', jwk: pub }, { ownerScope, sealId: randomUUID(), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', files: [IMAGE], createdAt: Date.now() });
  return { priv, payload: { ownerScope, envelope, parts: Object.fromEntries(Object.entries(blobs).map(([k, v]) => [k, sealBase64(v)])) } };
}
async function run({ env = {}, sealVerify = true, payload } = {}) {
  const ctx = context(), budget = new BrowserBudget(context());
  const evals = [], detections = [], clears = []; let submits = 0;
  const page = {
    setViewport: async () => {}, setContent: async () => {}, close: async () => {},
    evaluate: async (_fn, arg) => {
      if (arg && arg.fields) { detections.push(arg.fields); return { safe: true, keys: arg.fields.filter(f => f.hasValue).map(f => f.key) }; }
      if (Array.isArray(arg) && arg.every(item => typeof item === 'string')) { clears.push(arg); return undefined; }
      if (Array.isArray(arg) && arg.some(item => 'size' in item || item.selector === '#passport')) return sealVerify;
      return true;
    },
    $eval: async (selector, _fn, value) => { evals.push({ selector, value }); },
    click: async () => { submits += 1; },
  };
  const browser = { newPage: async () => page, pages: async () => [page], sessionId: () => 'isolated-session', disconnect: async () => {} };
  const original = puppeteer.launch.bind(puppeteer); puppeteer.launch = async () => browser;
  try {
    const runtime = new RegistrationSession(ctx, { ...env, BROWSER: {}, BUDGET: { idFromName: v => v, get: () => ({ fetch: r => budget.fetch(r) }) } });
    const response = await runtime.fetch(new Request('https://session.invalid', { method: 'POST', body: JSON.stringify({ id: randomUUID(), owner: 'a'.repeat(64), providerId: 'fixture', recipe, action: 'register', values: { name: 'Kaiya' }, ...(payload ? { sealed: payload } : {}) }) }));
    const text = await response.text();
    return { reply: JSON.parse(text), text, ctx, evals, detections, clears, submits };
  } finally { puppeteer.launch = original; }
}

void test('the Worker opens a valid seal, fills the number and the file, submits once, and keeps nothing', async () => {
  const { priv, payload } = await sealed();
  const r = await run({ env: { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) }, payload });
  assert.equal(r.reply.seal, 'filled'); assert.equal(r.reply.requiresReview, false); assert.equal(r.submits, 1);
  assert.deepEqual(r.evals.map(e => e.selector), ['#name', '#passport', '#document']);
  assert.equal(r.evals[1].value, NUMBER);
  assert.deepEqual({ ...r.evals[2].value, data: undefined }, { data: undefined, mime: 'image/png', name: 'document.png' });
  assert.equal(r.evals[2].value.data, sealBase64(IMAGE));
  const kept = JSON.stringify([...r.ctx.items.values()]) + r.text;
  assert.doesNotMatch(kept, new RegExp(`${NUMBER}|SEAL-IMAGE-PLAINTEXT|${sealBase64(IMAGE).slice(0, 16).replace(/[+/]/g, '.')}`));
});

void test('an unknown kid, another owner or no key means the seal is never used and the form is handed to the owner', async () => {
  const { priv, payload } = await sealed();
  const other = await sealed('bob');
  for (const env of [{}, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k9: priv }) }]) {
    const r = await run({ env, payload });
    assert.equal(r.reply.seal, 'rejected');
    assert.deepEqual(r.evals.map(e => e.selector), ['#name']);
    assert.ok(r.detections[0].filter(f => f.seal).every(f => f.hasValue === false));
  }
  const swapped = await run({ env: { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) }, payload: { ...payload, ownerScope: other.payload.ownerScope } });
  assert.equal(swapped.reply.seal, 'rejected'); assert.deepEqual(swapped.evals.map(e => e.selector), ['#name']);
});

void test('when the filled seal values cannot be verified, the seal fields are cleared before the owner sees the page, and nothing is submitted', async () => {
  const { priv, payload } = await sealed();
  const r = await run({ env: { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) }, payload, sealVerify: false });
  assert.equal(r.reply.seal, 'cleared'); assert.equal(r.reply.requiresReview, true); assert.equal(r.submits, 0);
  assert.deepEqual(r.clears, [['#passport', '#document']]);
});

void test('the Worker checks the signature on the exact body, accepts a large sealed body, and refuses a seal on other actions', async () => {
  const key = randomBytes(32).toString('hex');
  const { payload } = await sealed();
  const forwarded = [];
  const env = { NOAH_BROWSER_KEY: key, NOAH_BROWSER_RECIPES: '[]', SESSIONS: { idFromName: v => v, get: () => ({ fetch: async r => { forwarded.push(await r.json()); return Response.json({ ok: true }); } }) } };
  const send = async (body, signed = true) => {
    const text = JSON.stringify(body), time = String(Date.now());
    return worker.fetch(new Request('https://worker.example/v1/session', { method: 'POST', headers: { 'X-Noah-Time': time, 'X-Noah-Signature': signed ? await signature(key, time, text) : 'f'.repeat(64) }, body: text }), env);
  };
  const base = { id: randomUUID(), owner: 'a'.repeat(64), providerId: 'fixture', revision: 1, values: { name: 'Kaiya' } };
  assert.ok(JSON.stringify(payload).length > 100);
  assert.equal((await send({ ...base, action: 'register', sealed: payload })).status, 200);
  assert.equal(forwarded.length, 1);
  assert.equal((await send({ ...base, action: 'register', sealed: payload }, false)).status, 401);
  assert.equal((await send({ ...base, action: 'status', sealed: payload })).status, 400);
  assert.equal((await send({ ...base, action: 'register', sealed: { ...payload, extra: 1 } })).status, 400);
  assert.equal((await send({ ...base, action: 'register', values: { name: 'Kaiya', passport: NUMBER } })).status, 400, 'a seal field never arrives as a plain value');
  assert.equal(forwarded.length, 1);
});
