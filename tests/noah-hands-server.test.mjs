// 手の組み立て（lib/noah-hands-server.ts・lib/noah-registration-runtime-server.ts）。cloudflare:workers・D1・R2・相手のサーバーだけを偽物にして、本物の部品をつなぐ。
// Agent の手が頼んだ登録は、画面のサインインが無くても、その本人として、登録を実行する役まで届く（W-noah-registration-agent-3・8・9）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { d1 } from './fixtures/noah/sns.mjs';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { createPermitKey, permitValid, signPermit } from '../lib/noah-identity-permit.ts';
import { createNoahIdentitySealStore } from '../lib/noah-identity-seal-store.ts';
import { NOAH_SEAL_CONSENT_VERSION, parseSealPublicKeys, sealIdentity } from '../lib/noah-identity-seal.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** その file が読む部品を全部、本物で読む（replaced にある物だけ、渡した物に替える）。 */
async function load(path, replaced) {
  const deps = new Map(Object.entries(replaced));
  for (const [, id] of read(path).matchAll(/from '([^']+)'/gu)) if (!deps.has(id) && id.startsWith('./')) deps.set(id, await import(new URL(`../lib/${id.slice(2)}.ts`, import.meta.url).href));
  return loadRouteFixture(new URL(`../${path}`, import.meta.url), deps);
}
function bucket() {
  const records = new Map(); let etag = 0;
  return {
    async get(key) { const o = records.get(key); return o ? { size: o.bytes.length, etag: o.etag, text: async () => new TextDecoder().decode(o.bytes), arrayBuffer: async () => o.bytes.slice().buffer } : null; },
    async put(key, data, options = {}) {
      const old = records.get(key);
      if (options.onlyIf?.etagMatches && old?.etag !== options.onlyIf.etagMatches || options.onlyIf?.etagDoesNotMatch && old) return null;
      const o = { bytes: typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data), etag: String(++etag) }; records.set(key, o); return o;
    },
    async delete(key) { records.delete(key); },
  };
}
const HOST = 'https://market.example.com', OWNER = 'alice', TODAY = new Date().toISOString().slice(0, 10);
const site = { id: 'market', name: 'Market', agentIds: ['agent'], revision: 1, providerOrigin: `${HOST}/`, verificationUrl: `${HOST}/verify`, termsUrl: `${HOST}/terms`, termsVersion: '1', executorUrl: 'https://browser.example.com/v1/session', executorName: 'Noah', execution: 'browser', requiresAccount: true, mcpUrl: `${HOST}/mcp`,
  identityBasis: { text: '番号が要ります。', source: `${HOST}/help`, checkedOn: TODAY },
  fields: [{ key: 'email', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 200 }, { key: 'passport', label: '番号', type: 'text', seal: 'number', required: true, maxLength: 12 }] };

async function world(t, { firstEarning = false, operatorOwner = '' } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  for (const name of ['0096_noah_identity_seals', '0120_noah_registration_agent', '0060_noah_first_earning']) sql.exec(read(`drizzle/${name}.sql`).replaceAll('--> statement-breakpoint', ''));
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { db } = d1(sql), BUCKET = bucket(), profileKeys = { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } };
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const keys = parseSealPublicKeys({ keys: [{ kid: 'k1', jwk: await crypto.subtle.exportKey('jwk', pair.publicKey), addedOn: '2026-12-14' }] });
  const profiles = createNoahProfileStore(BUCKET, profileKeys), seals = createNoahIdentitySealStore({ bucket: BUCKET, db, keys });
  await profiles.change(OWNER, 0, () => ({ ...emptyNoahProfile(), reuseEnabled: true, fields: { name: 'Alice', email: 'alice@example.test' }, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: ['email'], documents: [] }] }));
  const env = { NOAH_HANDS: 'on', DB: db, BUCKET, NOAH_PROFILE_KEYS: JSON.stringify(profileKeys), NOAH_REGISTRATION_AGENT_TOKEN: 't'.repeat(40), NOAH_REGISTRATION_PROVIDERS: JSON.stringify([site]), NOAH_REGISTRATION_BROWSER_URL: site.executorUrl, NOAH_REGISTRATION_BROWSER_KEY: 'k'.repeat(64), ...(firstEarning ? { NOAH_FIRST_EARNING: 'true' } : {}), ...(operatorOwner ? { NOAH_REVIEWER_USER_IDS: operatorOwner } : {}) };
  const waiting = [], workers = { env, waitUntil: (work) => { waiting.push(work); } }, signedOut = async () => { throw new Error('UNAUTHORIZED'); };
  const fund = { database: () => db, requestUser: signedOut };
  const sealServer = { noahIdentitySealEnabled: () => true, noahIdentitySealStore: () => seals, noahIdentityStage: () => async () => 'tell' };
  const runtime = await load('lib/noah-registration-runtime-server.ts', { 'cloudflare:workers': workers, './fund-store': fund, './noah-oauth-server': { noahOAuthService: () => ({ ownerFetch: () => undefined }) }, './noah-identity-seal-server': sealServer });
  let esim = false;
  const server = await load('lib/noah-hands-server.ts', { 'cloudflare:workers': workers, './fund-store': fund, './noah-profile-server': { noahProfileStore: () => profiles }, './noah-registration-runtime-server': runtime, './noah-identity-seal-server': sealServer,
    './noah-operator': await import('../lib/noah-operator.ts'),
    './noah-reward-lens-server': { noahRewardOrder: async () => null }, './noah-trust-server': { noahTrustService: () => ({ open: false }) }, './esim-cloud-access': { esimCloudAccessStore: () => ({ listActive: async () => (esim ? [{}] : []) }) } });
  return { sql, db, server, settled: () => Promise.all(waiting), seals, keys, setEsim: (value) => { esim = value; } };
}

void test('Agent の手の登録: サインインの無い所から、本人として、預けた番号と 1 回分の許可が、登録を実行する役へ 1 回だけ届く。結果も尋ねられる', async (t) => {
  const w = await world(t), ownerScope = await ownerScopeFor(OWNER), sealId = randomUUID(), { key, signer } = await createPermitKey();
  const { envelope, blobs } = await sealIdentity(w.keys[0], { ownerScope, sealId, kind: 'passport', country: 'JP', number: 'TK1234567', expiresOn: '2031-01-01', createdAt: Date.now(), signer });
  await w.seals.begin(OWNER, envelope, NOAH_SEAL_CONSENT_VERSION); await w.seals.part(OWNER, sealId, 'number', blobs.number); await w.seals.commit(OWNER, sealId);
  const scope = { ownerScope, sealId, destination: 'market', revision: 1, values: { email: 'alice@example.test' } };
  await w.seals.permit(OWNER, { sealId, destination: 'market', revision: 1, permit: await signPermit(key, scope, Date.now() + 60_000) });
  const sent = [], original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(url).href, site.executorUrl);
    const body = JSON.parse(init.body); sent.push(body);
    return Response.json({ id: body.id, state: 'needs_user', sequence: 0, ...(body.sealed ? { seal: 'pending', sealEntered: false, ended: false } : {}) });
  };
  const { runner, check } = w.server.noahRegistrationAfterParts(w.db), callId = randomUUID();
  const out = await runner.executors['registration.start']({ ownerId: OWNER, agentId: 'a', callId, destination: 'market', level: 'document', now: Date.now(), today: TODAY }, { destination: 'market', level: 'document' });
  assert.equal(out.state, 'sent', out.summary);
  await w.settled();
  assert.equal(sent.length, 1);
  // 渡る許可は、画面で署名した時と同じ値にだけ効く（先に署名する画面と、手の側が、同じ項目を数えている）。
  assert.deepEqual(sent[0].values, { email: 'alice@example.test' });
  assert.equal(await permitValid(sent[0].sealed.envelope, { ...scope, values: sent[0].values }, sent[0].sealed.permit, Date.now()), true);
  assert.doesNotMatch(JSON.stringify(sent), /TK1234567/);
  const job = JSON.parse(w.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(callId).payload);
  job.noahRegistration.startedAt -= 60_000; job.noahRegistration.lastCheckedAt -= 60_000;
  w.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(job), callId);
  await check(OWNER, callId); await w.settled();
  assert.ok(sent.length > 1); assert.ok(sent.slice(1).every((body) => body.action !== 'register' && !body.sealed), '尋ねる時は、登録も番号も送らない');
});

void test('登録エージェントの席: eSIM の人と、最初の入金の前の試しの人だけ。入金の後は止まり、もう受けた仕事の続きの手は止めない', async (t) => {
  const w = await world(t, { firstEarning: true }), { runner } = w.server.noahRegistrationAfterParts(w.db);
  const attached = async (hand = 'earn.proposal.send') => (await runner.registration(OWNER, hand, 'coconala-requests')).attached;
  assert.equal(await attached(), false);
  w.setEsim(true); assert.equal(await attached(), true); w.setEsim(false);
  w.sql.prepare("INSERT INTO noah_first_earnings (owner_scope, stage, updated_at, reviewed_by) VALUES (?, 'preparing', 1, 'r')").run(await ownerScopeFor(OWNER));
  assert.equal(await attached(), true, '試しの人は、eSIM が無くても応募まで進める');
  w.sql.prepare("UPDATE noah_first_earnings SET stage='cancelled'").run();
  assert.equal(await attached(), false);
  assert.equal(await attached('earn.delivery.submit'), true);
});

void test('運営者は eSIM と試しが無くても登録エージェントの席があり、別の本人は今までどおり席がない', async (t) => {
  const w = await world(t, { operatorOwner: OWNER }), { runner } = w.server.noahRegistrationAfterParts(w.db);
  const attached = async (owner) => (await runner.registration(owner, 'earn.proposal.send', 'coconala-requests')).attached;
  assert.equal(await attached(OWNER), true, '運営者は eSIM と試しなしでも席あり');
  assert.equal(await attached('another-owner'), false, '運営者でない人は eSIM と試しなしでは席なし');
});
