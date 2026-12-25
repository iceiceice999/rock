// 預けた番号を、登録の画面と Agent の手から、任せ方の段に従って渡す（R-noah-registration-agent-06・07、W-noah-registration-agent-3・9）。
// 封が渡るのは、本人のブラウザの署名が付いた時だけ（W-noah-registration-agent-10）。手は署名を持たないので、手からは渡らない。
// 登録の入口・封の置き場・渡した記録・任せ方は本物。登録を実行する役だけが偽物で、外へは送らない。
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import * as sealFormat from '../lib/noah-identity-seal.ts';
import * as sealSign from '../lib/noah-identity-sign.ts';
import { browser } from './fixtures/noah/seal-keys.mjs';
import { createNoahBrowserRegistration } from '../lib/noah-browser-registration.ts';
import { createNoahExternalAccountStore } from '../lib/noah-external-account-store.ts';
import { createRegistrationExecutor, registrationDestinationLevel, registrationRuleLevel, registrationSealChoice, registrationSealSetting } from '../lib/noah-hands-executors.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { createNoahIdentityHandovers, createNoahIdentitySealStore } from '../lib/noah-identity-seal-store.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { createNoahRegistrationApi } from '../lib/noah-registration.ts';
import { registrationIdentityTrust, registrationProfileResolver, sealDeliverable } from '../lib/noah-registration-profile.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ORIGIN = 'https://noah.test', ENDPOINT = 'https://browser.example.com/v1/session', NUMBER = 'TK1234567';
const today = () => new Date().toISOString().slice(0, 10);
const provider = (extra = {}) => ({
  id: 'market', name: 'Example Market', agentIds: ['agent'], revision: 1, providerOrigin: 'https://market.example.com', verificationUrl: 'https://market.example.com/verify', termsUrl: 'https://market.example.com/terms', termsVersion: '1',
  executorName: 'Noah', executorOrigin: 'https://browser.example.com', executorUrl: ENDPOINT, execution: 'browser', requiresAccount: true, mcpUrl: 'https://market.example.com/mcp',
  identityBasis: { text: '本人確認書類の番号が必要です。', source: 'https://market.example.com/help', checkedOn: today() },
  fields: [{ key: 'email', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 200 }, { key: 'passport', label: '旅券の番号', type: 'text', seal: 'number', required: true, maxLength: 12 }], ...extra,
});
const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
const keys = sealFormat.parseSealPublicKeys({ keys: [{ kid: 'k1', jwk: await crypto.subtle.exportKey('jwk', pair.publicKey), addedOn: '2026-12-14' }] });

browser();
function memoryBucket() {
  const records = new Map(); let etag = 0;
  return {
    records,
    async get(key) { const o = records.get(key); return o ? { size: o.bytes.length, etag: o.etag, text: async () => new TextDecoder().decode(o.bytes), arrayBuffer: async () => o.bytes.slice().buffer } : null; },
    async put(key, data, options = {}) {
      const old = records.get(key);
      if (options.onlyIf?.etagMatches && old?.etag !== options.onlyIf.etagMatches) return null;
      if (options.onlyIf?.etagDoesNotMatch && old) return null;
      const o = { bytes: typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data), etag: String(++etag) };
      records.set(key, o); return o;
    },
    async delete(key) { records.delete(key); },
  };
}

async function world(t, { level = null, trustOpen = true, site = provider(), pushFails = false } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  for (const name of ['0096_noah_identity_seals.sql', '0090_noah_trust.sql']) sql.exec(source(`drizzle/${name}`));
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { db } = d1(sql), bucket = memoryBucket(), profileKeys = { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } };
  const profiles = createNoahProfileStore(bucket, profileKeys), seals = createNoahIdentitySealStore({ bucket, db, keys });
  const consent = { version: PROFILE_CONSENT_VERSION, at: Date.now(), action: 'save', fields: ['email'], documents: [] };
  for (const owner of ['alice', 'bob']) await profiles.change(owner, 0, (p) => ({ ...p, reuseEnabled: true, fields: { email: `${owner}@example.test` }, consents: [consent] }));
  async function deposit(owner = 'alice', input = {}) {
    const sealId = randomUUID();
    const { envelope, blobs } = await sealFormat.sealIdentity(keys[0], { ownerScope: await ownerScopeFor(owner), sealId, kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now(), signKey: await sealSign.createSealSignKey(sealId), ...input });
    await seals.begin(owner, envelope, sealFormat.NOAH_SEAL_CONSENT_VERSION);
    for (const part of envelope.parts) await seals.part(owner, sealId, part.name, blobs[part.name]);
    await seals.commit(owner, sealId);
    return sealId;
  }
  const trustStore = createNoahTrustStore({ db }), pushes = [];
  if (level) await trustStore.putSetting({ ownerId: 'alice', category: 'identity', level, capMinor: null, revision: 0, now: 1 });
  const service = trustOpen ? createNoahTrustService({ open: true, store: trustStore, authenticate: async () => 'alice', notify: async (owner, name) => { if (pushFails) throw Error('push down'); pushes.push([owner, name]); } }) : closedNoahTrust();
  const identity = registrationIdentityTrust({ service, setting: (owner) => trustStore.setting(owner, 'identity') });
  const received = [], state = { mode: 'filled' };
  const worker = async (_url, init) => {
    const body = JSON.parse(init.body); received.push(body);
    if (state.mode === 'lost' && body.action === 'register') throw Error('lost response');
    if (body.sealed) return Response.json({ id: body.id, state: 'completed', seal: 'filled', sealEntered: true, ended: true });
    return Response.json({ id: body.id, state: 'needs_user', sequence: 0 });
  };
  const start = (owner, { hand = false, open = true } = {}) => async (_owner, body) => {
    const authenticate = async () => owner;
    const runtime = createNoahBrowserRegistration({ url: ENDPOINT, key: 'k'.repeat(32), store: createNoahExternalAccountStore(bucket, profileKeys), providers: [site], authenticate, fetcher: worker, handovers: createNoahIdentityHandovers(db), seals });
    const api = createNoahRegistrationApi({ db, providers: [site], token: 't'.repeat(32), executor: runtime.executor, resolveProfile: registrationProfileResolver(profiles, authenticate, !hand, open ? seals : undefined, Date.now, identity) });
    const response = await api(new Request(`${ORIGIN}/api/noah/registration`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Noah-Registration-Key': randomBytes(32).toString('hex'), 'X-Rock-Owner-Scope': await ownerScopeFor(owner) }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const body = (profile, id = randomUUID()) => ({ action: 'start', id, providerId: 'market', agentId: 'agent', revision: 1, termsVersion: '1', values: {}, consent: true, termsAccepted: true, profile: { revision: 1, fields: ['email'], ...profile } });
  /** 登録の画面から（本人の要求）。本人のブラウザの署名を付ける。 */
  const byScreen = async (profile, owner = 'alice', options = {}) => {
    const request = body(profile);
    if (profile.sealId && options.signed !== false) request.profile.sealSign = await sealSign.signSeal({ ownerScope: await ownerScopeFor(owner), sealId: profile.sealId, providerId: site.id, revision: 1, job: request.id, values: { email: `${owner}@example.test` } }, 'market.example.com');
    return start(owner, options)(owner, request);
  };
  /** Agent の手から（lib/noah-hands-server.ts と同じつなぎ方）。 */
  const byHand = ({ open = true, seal, callId = randomUUID() } = {}) => createRegistrationExecutor({
    providers: [site], start: start('alice', { hand: true, open }), profile: async (owner) => ({ revision: (await profiles.load(owner)).profile.revision }),
    sealable: (p) => open && sealDeliverable(p, Date.now()), seal: seal ?? (async (owner, day) => registrationSealChoice(await seals.list(owner), day)),
  })({ ownerId: 'alice', agentId: 'agent', callId, destination: 'market', level: 'document', now: Date.now(), today: today() }, { destination: 'market', level: 'document' });
  return {
    sql, bucket, seals, deposit, pushes, received, state, byScreen, byHand,
    sent: () => received.filter((r) => r.sealed).map((r) => r.sealed.envelope.sealId),
    handovers: () => sql.prepare('SELECT seal_id, state, fields FROM noah_identity_handovers ORDER BY rowid').all().map((r) => ({ ...r })),
    told: () => sql.prepare('SELECT kind, state, target, items FROM noah_trust_requests').all().map((r) => ({ ...r })),
  };
}

void test('画面から: 選んだ封の番号が、本人の署名と一緒に登録に届く。聞かずに入れた事を知らせ、値はどこにも残らない', async (t) => {
  const w = await world(t, { level: 'tell' }), sealId = await w.deposit();
  assert.equal((await w.byScreen({ sealId, sealAuto: true })).status, 202);
  assert.deepEqual(w.sent(), [sealId]);
  // 届いた署名は、届いた値・仕事・登録先・封に対する物（Worker と同じ確かめ方で通る）。
  const [got] = w.received;
  assert.equal(await sealSign.verifySealSign(got.sealed.envelope.signKey, got.sealed.sign, { ownerScope: got.sealed.ownerScope, sealId, providerId: got.providerId, revision: got.revision, job: got.id, values: got.values }, ['market.example.com'], Date.now()), true);
  assert.deepEqual(w.handovers(), [{ seal_id: sealId, state: 'sent', fields: '["passport"]' }]);
  assert.deepEqual(w.told(), [{ kind: 'tell', state: 'told', target: 'Example Market', items: '["identityDocument"]' }]);
  assert.equal(w.pushes.length, 1);
  assert.ok(!JSON.stringify([w.received, w.handovers(), w.told(), w.sql.prepare('SELECT * FROM work_jobs').all()]).includes(NUMBER));
});

void test('署名の無い依頼（手・署名を付けない画面）では、どの段でも封を渡さない。登録は進み、画面を本人に渡す', async (t) => {
  for (const level of ['tell', null, 'ask']) {
    const hand = await world(t, { level }); await hand.deposit();
    assert.equal((await hand.byHand()).state, 'sent');
    const screen = await world(t, { level }), sealId = await screen.deposit();
    assert.equal((await screen.byScreen({ sealId }, 'alice', { signed: false })).body.job.state, 'needs_user');
    for (const w of [hand, screen]) {
      assert.deepEqual([w.sent(), w.handovers(), w.told()], [[], [], []], String(level));
      assert.deepEqual(w.received[0].values, { email: 'alice@example.test' }, '番号のほかの欄は渡る');
    }
  }
});

void test('段が「任せる」でも「知らせる」でも、本人が何も決めていなくても、聞かずに入れて知らせる（待ち 0 件）', async (t) => {
  // 「任せる」は、この種類では保存できない（床が「知らせる」）。古い行などで読めても、知らせは飛ばさない。
  const trusted = registrationIdentityTrust({ service: createNoahTrustService({ open: true }), setting: async () => ({ level: 'trust' }) });
  assert.equal(await trusted.level('alice'), 'tell');
  const w = await world(t), sealId = await w.deposit();
  await w.byScreen({ sealId, sealAuto: true });
  assert.deepEqual(w.sent(), [sealId]);
  assert.equal(w.sql.prepare("SELECT COUNT(*) AS n FROM noah_trust_requests WHERE state='waiting'").get().n, 0);
});

void test('段が「たずねる」・任せ方が閉じている時は、本人が選んだ時だけ渡る。手と自動の選択では渡らず、画面を本人に渡す', async (t) => {
  for (const options of [{ level: 'ask' }, { trustOpen: false }]) {
    const hand = await world(t, options); await hand.deposit();
    await hand.byHand();
    assert.deepEqual([hand.sent(), hand.handovers(), hand.told()], [[], [], []]);
    assert.equal(hand.received.length, 1, '登録は進み、番号は本人が入れる');
    const auto = await world(t, options), sealId = await auto.deposit();
    assert.equal((await auto.byScreen({ sealId, sealAuto: true })).body.job.state, 'needs_user');
    assert.deepEqual(auto.sent(), []);
    const pressed = await world(t, options), chosen = await pressed.deposit();
    await pressed.byScreen({ sealId: chosen });
    assert.deepEqual(pressed.sent(), [chosen]);
  }
  // 手は、登録を始める前に本人へ聞く。本人が決めた、より厳しい事は変えない。
  assert.deepEqual(['none', 'allow', 'deny', 'paused', 'changed'].map((s) => registrationSealSetting(s, true, 'ask')), ['confirm', 'confirm', 'deny', 'paused', 'changed']);
  assert.equal(registrationSealSetting('none', true, 'tell'), 'none');
  assert.equal(registrationSealSetting('none', false, 'ask'), 'none');
});

void test('知らせの記録を残せない時は、聞かずには渡さない', async (t) => {
  const w = await world(t, { level: 'tell' }), sealId = await w.deposit();
  w.sql.exec("CREATE TRIGGER no_tell BEFORE INSERT ON noah_trust_requests BEGIN SELECT RAISE(ABORT, 'down'); END");
  await w.byScreen({ sealId, sealAuto: true });
  assert.deepEqual(w.sent(), []); assert.equal(w.received.length, 1);
});

void test('ほかの人の封・消した封の番号を付けると、画面でも手でも断る。設定が閉じている間は 503 のまま', async (t) => {
  const w = await world(t, { level: 'tell' }), mine = await w.deposit(), other = await w.deposit('bob');
  assert.equal((await w.byScreen({ sealId: other })).status, 409);
  assert.equal((await w.byScreen({ sealId: other, sealAuto: true })).status, 409);
  assert.equal((await w.byHand({ seal: async () => other })).state, 'failed');
  assert.equal((await w.byScreen({ sealId: mine }, 'alice', { open: false })).status, 503);
  await w.seals.remove('alice', mine);
  assert.equal((await w.byScreen({ sealId: mine })).status, 409);
  assert.equal(w.received.length, 0);
  assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM work_jobs').get().n, 0);
});

void test('封が読めない時は、渡さずに進み、登録先の画面を本人に渡す', async (t) => {
  const w = await world(t, { level: 'tell' }), sealId = await w.deposit();
  await w.bucket.delete(w.bucket.records.keys().find((key) => key.endsWith('/part-number')));
  const reply = await w.byScreen({ sealId, sealAuto: true });
  assert.equal(reply.body.job.state, 'needs_user');
  assert.deepEqual([w.sent(), w.handovers(), w.told()], [[], [], []]);
});

void test('同時に 2 つ頼んでも、渡すのは 1 回・知らせは 1 つ。結果が分からない後は、画面からも手からも送り直さない', async (t) => {
  const w = await world(t, { level: 'tell' }), sealId = await w.deposit();
  await Promise.all([1, 2, 3].map(() => w.byScreen({ sealId, sealAuto: true })));
  await w.byHand();
  assert.deepEqual(w.sent(), [sealId]); assert.equal(w.handovers().length, 1); assert.equal(w.pushes.length, 1);

  const lost = await world(t, { level: 'tell' }), again = await lost.deposit();
  lost.state.mode = 'lost';
  await lost.byScreen({ sealId: again, sealAuto: true });
  assert.deepEqual(lost.handovers().map((h) => h.state), ['unknown']);
  lost.state.mode = 'filled';
  await lost.byHand(); await lost.byScreen({ sealId: again });
  assert.deepEqual(lost.sent(), [again]); assert.equal(lost.handovers().length, 1);
});

void test('手の登録先: 封を渡せる時だけ、番号が必須の所も頼める。段は document。画像・パスワード・封の無い必須の欄は、今までどおり頼めない', () => {
  const site = provider();
  assert.equal(registrationDestinationLevel(site), null);
  assert.equal(registrationDestinationLevel(site, true), 'document');
  for (const field of [{ key: 'pw', label: 'pw', type: 'password', required: true, maxLength: 9 }, { key: 'free', label: 'x', type: 'text', required: true, maxLength: 9 }]) {
    assert.equal(registrationDestinationLevel(provider({ fields: [...site.fields, field] }), true), null);
  }
  assert.equal(registrationRuleLevel(site), 'contact');
  // 本人確認の工程が残る売り場（表に無い所も）は、番号を渡せても本人がする。
  assert.equal(noahHandRule('registration.start', 'market', today(), registrationRuleLevel(site)), 'person');
  assert.equal(registrationSealChoice([{ id: 'old', expiresOn: '2031-01-01', createdAt: 1 }, { id: 'new', expiresOn: '2031-01-01', createdAt: 2 }, { id: 'expired', expiresOn: '2020-01-01', createdAt: 3 }], '2026-12-25'), 'new');
  assert.equal(registrationSealChoice([], '2026-12-25'), null);
});

void test('組み立て: 手の登録にも、封の置き場・段・本人が渡る。設定が閉じている間は、封の置き場を渡さない', () => {
  const hands = source('lib/noah-hands-server.ts');
  assert.match(hands, /async \(\) => owner, false, noahIdentitySealEnabled\(\) \? noahIdentitySealStore\(\) : undefined, Date\.now, noahRegistrationIdentityTrust\(\)\)/u);
  assert.match(hands, /noahRegistrationRuntime\(async \(\) => owner\)/u);
  assert.match(hands, /const sealable = \(provider: ConfiguredRegistration\) => noahIdentitySealEnabled\(\) &&/u);
  assert.match(source('lib/noah-registration-server.ts'), /noahIdentitySealEnabled\(\)\?noahIdentitySealStore\(\):undefined,Date\.now,noahRegistrationIdentityTrust\(\)/u);
});

const SEALS = [{ id: '11111111-1111-4111-8111-111111111111', kind: 'passport', country: 'JP', expiresOn: '2031-01-01', createdAt: 1 }, { id: '22222222-2222-4222-8222-222222222222', kind: 'drivers_license', country: 'JP', expiresOn: '2031-01-01', createdAt: 2 }, { id: '33333333-3333-4333-8333-333333333333', kind: 'passport', country: 'JP', expiresOn: '2020-01-01', createdAt: 3 }];
for (const seal of SEALS) await sealSign.createSealSignKey(seal.id);
async function openScreen(trust) {
  const posts = [];
  const vault = { ...emptyNoahProfile(), available: true, ownerScope: await ownerScopeFor('alice'), revision: 3, reuseEnabled: true, fields: { email: 'alice@example.test' }, consents: [{ version: PROFILE_CONSENT_VERSION, at: Date.now(), action: 'save', fields: ['email'], documents: [] }] };
  const ui = screen({ now: Date.now(), modules: { '@/lib/noah-identity-seal': sealFormat, '@/lib/noah-identity-sign': sealSign }, fetch: async (r) => {
    if (r.url === '/api/noah/profile') return { body: vault };
    if (r.url === '/api/noah/profile/seal') return { body: { available: true, seals: SEALS, handovers: [] } };
    if (r.url === '/api/noah/trust') return trust;
    if (r.method === 'POST') { posts.push(r.body); return { body: { job: { id: r.body.id, providerName: 'm', providerOrigin: 'https://market.example.com', state: 'failed', expiresAt: Date.now() + 1000, verificationUrl: null, returnTo: '/noah' } } }; }
    return { body: { providers: [provider()] } };
  } });
  const page = ui.mount('components/noah-registration.tsx', { agentId: 'agent' }); await page.flush();
  const choice = () => page.find('label', 'この売り場に出す書類').flatMap((label) => page.nodes(label).filter((n) => n.type === 'select'))[0];
  // 署名の計算は別の thread で進むので、送り終わるまで待つ。
  const send = async () => { const before = posts.length; await page.submit(page.find('form')[0]); for (let i = 0; i < 400 && posts.length === before; i += 1) { await new Promise(resolve => setTimeout(resolve, 5)); await page.flush(); } await page.flush(); };
  return { page, posts, choice, send };
}
const levels = (level) => ({ body: { open: true, categories: [{ category: 'identity', level }] } });

void test('画面: 段が「知らせる」「任せる」なら、番号のために押す回数 0。次の登録でも同じ。本人は「出さない」に変えられる', async () => {
  for (const level of ['tell', 'trust']) {
    const r = await openScreen(levels(level));
    assert.equal(r.choice().props.value, SEALS[1].id, level);
    assert.match(r.page.text(), /任せ方の設定に従って/);
    await r.send();
    assert.deepEqual([r.posts[0].profile.sealId, r.posts[0].profile.sealAuto], [SEALS[1].id, true]);
    await r.page.click('もう一度');
    assert.equal(r.choice().props.value, SEALS[1].id);
    await r.page.change(r.choice(), '');
    assert.doesNotMatch(r.page.text(), /任せ方の設定に従って/);
    await r.send();
    assert.ok(!JSON.stringify(r.posts[1]).includes('seal'));
  }
});

void test('画面: 段が「たずねる」・任せ方が閉じている・読めない時は「出さない」から始まり、本人が選んだ印で届く', async () => {
  for (const trust of [levels('ask'), { body: { open: false } }, { status: 503, body: { error: 'x' } }]) {
    const r = await openScreen(trust);
    assert.equal(r.choice().props.value, '');
    await r.page.change(r.choice(), SEALS[0].id);
    await r.send();
    assert.equal(r.posts[0].profile.sealId, SEALS[0].id);
    assert.ok(!Object.hasOwn(r.posts[0].profile, 'sealAuto'));
  }
});
