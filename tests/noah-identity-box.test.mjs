// 身分証の書類は、本人の端末で封をした箱にだけ入る（W-noah-registration-agent-1・3。R-noah-registration-agent-01・02）。
// 画面の部品と、本物の API・保存の決まりをつないで動かす。鍵は毎回作る。外へは送らない。
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, webcrypto } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import * as sealFormat from '../lib/noah-identity-seal.ts';
import { createNoahIdentitySealStore, createNoahIdentityHandovers } from '../lib/noah-identity-seal-store.ts';
import { createNoahIdentitySealApi } from '../lib/noah-identity-seal-api.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const migration = readFileSync(new URL('../drizzle/0096_noah_identity_seals.sql', import.meta.url), 'utf8');
const NUMBER = 'TK1234567', MARKER = 'PLAINTEXT-DOCUMENT-MARKER';
const pdf = (marker = MARKER) => new TextEncoder().encode(`%PDF-1.7\n${marker}`);
const pair = await webcrypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
const publicJwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey), privateJwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey);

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

/** 登録情報（サーバーの鍵）と箱（端末の封）を、本番と同じく 1 つの入れ物に置く。 */
function world(t, { open = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close()); sql.exec(migration);
  const bucket = memoryBucket(), db = d1(sql).db, serverKey = randomBytes(32).toString('hex');
  const keys = sealFormat.parseSealPublicKeys({ keys: open ? [{ kid: 'k1', jwk: publicJwk, addedOn: '2026-12-14' }] : [] });
  const authenticate = async (r) => { const user = r.headers.get('x-user'); if (!user) throw Error('UNAUTHORIZED'); return user; };
  const profiles = createNoahProfileStore(bucket, { active: 'v1', keys: { v1: serverKey } });
  const seals = createNoahIdentitySealStore({ bucket, db, keys });
  const profileApi = createNoahProfileApi({ store: profiles, authenticate });
  const sealApi = createNoahIdentitySealApi({ store: seals, keys, enabled: true, authenticate });
  const sent = [], fail = { part: 0, commitReply: 0, commitRefused: 0, box: 0 }, saved = new Map();
  const localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, String(value)); }, removeItem: key => { saved.delete(key); } };
  const fetch = async (r, user = 'alice') => {
    if (r.body) sent.push(JSON.stringify(r.body));
    const request = new Request(`https://noah.test${r.url}`, { method: r.method, headers: { ...r.headers, 'x-user': user, origin: 'https://noah.test' }, ...(r.body ? { body: JSON.stringify(r.body) } : {}) });
    if (r.url === '/api/noah/profile') { const response = await profileApi.collection(request); return { status: response.status, body: await response.json() }; }
    if (r.url === '/api/noah/profile/seal') {
      if (r.body?.action === 'part' && r.body.name === 'file1' && fail.part > 0) { fail.part -= 1; throw Error('connection lost'); }
      if (r.method === 'GET' && fail.box > 0) { fail.box -= 1; throw Error('connection lost'); }
      if (r.body?.action === 'commit' && fail.commitRefused > 0) { fail.commitRefused -= 1; return { status: 503, body: { error: '箱に接続できません。もう一度お試しください。' } }; }
      const response = await sealApi(request);
      if (r.body?.action === 'commit' && fail.commitReply > 0) { fail.commitReply -= 1; throw Error('reply lost'); }
      return { status: response.status, body: await response.json() };
    }
    if (r.url.startsWith('/api/noah/profile/documents/')) {
      const response = await profileApi.document(request, r.url.split('/').at(-1));
      return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) };
    }
    if (r.url.startsWith('/api/noah/intake')) return { body: { items: [] } };
    if (r.url.startsWith('/api/noah/registration')) return { body: { providers: [] } };
    throw Error(`Unexpected request ${r.url}`);
  };
  return { sql, bucket, db, serverKey, profiles, seals, profileApi, sent, fail, fetch, saved, localStorage };
}
async function openSettings(w) {
  // 同じ台で開き直す（台の randomUUID は、台を作るたびに 1 から数え直すので、別の台だと封の ID が重なる）。
  const ui = w.ui ??= screen({ now: Date.now(), fetch: w.fetch, localStorage: w.localStorage, modules: { '@/lib/noah-identity-seal': sealFormat } });
  const page = ui.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings'); await page.flush();
  return page;
}
const boxForm = (page) => page.find('form').find(form => page.text(form).includes('封をして預ける'));
/** 封をする計算は別の thread で進むので、画面に結果の文が出るまで待つ。 */
async function deposit(page, values, notice) {
  const base = { number: NUMBER, expiresOn: '2031-01-01', ...values };
  boxForm(page).props.onSubmit({ preventDefault() {}, currentTarget: { values: base, reset() {} } });
  for (let i = 0; i < 400; i += 1) { await page.flush(); if (page.text().includes(notice)) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.fail(`「${notice}」が出ません: ${page.text().slice(-400)}`);
}
const contents = (bucket) => [...bucket.records.values()].map(o => Buffer.from(o.bytes).toString('latin1')).join('\n');

void test('受入 2: 新しい書類は封をした物だけがサーバーに届き、残る。サーバーの鍵では開かず、登録を実行する役の鍵でだけ開く', async (t) => {
  const w = world(t), page = await openSettings(w);
  await deposit(page, { file1: new File([pdf()], 'passport.pdf') }, '封をして預けました。');
  const [seal] = await w.seals.list('alice');
  assert.equal(seal.kind, 'passport');
  const all = [w.sent.join('\n'), contents(w.bucket), JSON.stringify(w.sql.prepare('SELECT * FROM noah_identity_seals').all())].join('\n');
  for (const secret of [NUMBER, MARKER, Buffer.from(pdf()).toString('base64'), Buffer.from(NUMBER).toString('base64')]) assert.ok(!all.includes(secret), secret);
  const { envelope, parts } = await w.seals.sealedFor('alice', seal.id);
  const blobs = Object.fromEntries(Object.entries(parts).map(([name, data]) => [name, sealFormat.sealFromBase64(data)]));
  // サーバーの鍵: 登録情報の保存先からは読めず、その鍵で暗号文を直接開けても開かない。
  await assert.rejects(() => w.profiles.document('alice', seal.id));
  const server = await webcrypto.subtle.importKey('raw', Buffer.from(w.serverKey, 'hex'), 'AES-GCM', false, ['decrypt']);
  const scope = await ownerScopeFor('alice');
  for (const part of envelope.parts) await assert.rejects(() => webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: sealFormat.sealFromBase64(part.iv), additionalData: sealFormat.sealAad(scope, seal.id, part.name, envelope.kind, envelope.country) }, server, blobs[part.name]), part.name);
  const opened = await sealFormat.unsealIdentity({ k1: privateJwk }, envelope, blobs, scope);
  // W-3: 番号・種類・発行国は、もうこの箱が持っている（登録情報の欄は増やさない）。
  assert.deepEqual([opened.number, opened.kind, opened.country], [NUMBER, 'passport', 'JP']);
});

void test('(b) 前の保存先の入口は、本文を読まずに断る。画面にも、サーバーの鍵で保存する道が無い', async (t) => {
  const w = world(t, { open: false });
  let read = 0;
  const body = new ReadableStream({ pull(controller) { read += 1; controller.enqueue(pdf()); controller.close(); } }, { highWaterMark: 0 });
  const response = await w.profileApi.documents(new Request('https://noah.test/api/noah/profile/documents', { method: 'POST', duplex: 'half', body, headers: { 'x-user': 'alice', origin: 'https://noah.test', 'X-Rock-Owner-Scope': await ownerScopeFor('alice'), 'Content-Type': 'application/pdf' } }));
  assert.equal(response.status, 410);
  assert.equal(read, 0); assert.equal(w.bucket.records.size, 0);
  const page = await openSettings(w);
  assert.equal(page.find('input').filter(n => n.props.type === 'file').length, 0, '箱が閉じている時は、書類を選ぶ欄が無い');
  const callers = [];
  for (const dir of ['lib', 'app', 'components']) for (const file of readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true, withFileTypes: true })) {
    if (file.isFile() && /\.tsx?$/.test(file.name) && /\.addDocument\(/.test(readFileSync(`${file.parentPath}/${file.name}`, 'utf8'))) callers.push(file.name);
  }
  assert.deepEqual(callers, []);
});

void test('(b) 前に置いた書類は、本人が箱へ移し、移した後に本人が消すまで残る', async (t) => {
  const w = world(t);
  const legacy = (await w.profiles.addDocument('alice', 0, 'old.pdf', 'application/pdf', pdf(), PROFILE_CONSENT_VERSION)).documents[0];
  const page = await openSettings(w);
  assert.equal(page.find('button', '元の書類を消す').length, 0, '移す前は、箱の所に消すボタンを出さない');
  await page.click('投函口へ移す');
  assert.match(page.text(), /1 枚目: old\.pdf/);
  await deposit(page, {}, '投函口へ移しました。');
  const [seal] = await w.seals.list('alice');
  assert.ok(seal);
  assert.deepEqual((await w.profiles.load('alice')).profile.documents.map(d => d.id), [legacy.id], '自動では消さない');
  assert.deepEqual((await w.profiles.document('alice', legacy.id)).bytes, pdf());
  assert.ok(!w.sent.join('\n').includes(Buffer.from(pdf()).toString('base64')), '移す時も、読める形ではサーバーに送らない');
  const { envelope, parts } = await w.seals.sealedFor('alice', seal.id);
  const opened = await sealFormat.unsealIdentity({ k1: privateJwk }, envelope, Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, sealFormat.sealFromBase64(v)])), await ownerScopeFor('alice'));
  assert.deepEqual(new Uint8Array(opened.files[0].bytes), pdf());
  await page.click('元の書類を消す');
  assert.deepEqual((await w.profiles.load('alice')).profile.documents, []);
  await assert.rejects(() => w.profiles.document('alice', legacy.id));
  assert.equal((await w.seals.list('alice')).length, 1, '箱の書類は残る');
});

void test('途中で切れても、元の書類は残り、仮の印が残らないので、何度でもやり直せる', async (t) => {
  const w = world(t);
  await w.profiles.addDocument('alice', 0, 'old.pdf', 'application/pdf', pdf(), PROFILE_CONSENT_VERSION);
  const page = await openSettings(w);
  await page.click('投函口へ移す');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    w.fail.part = 1;
    await deposit(page, {}, 'connection lost');
    assert.equal((await w.seals.list('alice')).length, 0);
    assert.equal([...w.bucket.records.keys()].filter(key => key.endsWith('/envelope.json')).length, 0);
    assert.equal((await w.profiles.load('alice')).profile.documents.length, 1);
  }
  await deposit(page, {}, '投函口へ移しました。');
  assert.equal((await w.seals.list('alice')).length, 1);
});

const addOld = async (w) => (await w.profiles.addDocument('alice', 0, 'old.pdf', 'application/pdf', pdf(), PROFILE_CONSENT_VERSION)).documents[0];
const actions = (w, action) => w.sent.map(body => JSON.parse(body)).filter(body => body.action === action);
const pendingItems = (w) => [...w.bucket.records].filter(([key]) => key.endsWith('/pending.json')).flatMap(([, o]) => JSON.parse(new TextDecoder().decode(o.bytes)).items);

void test('commit の返事だけ失っても、箱を読み直して成功と同じに扱い、2 つ目を作らない', async (t) => {
  const w = world(t); await addOld(w);
  const page = await openSettings(w);
  await page.click('投函口へ移す');
  w.fail.commitReply = 1;
  await deposit(page, {}, '投函口へ移しました。');
  assert.equal((await w.seals.list('alice')).length, 1);
  assert.equal(actions(w, 'delete').length, 0);
  assert.equal(page.find('button', '元の書類を消す').length, 1);
  assert.equal(page.find('button', '投函口へ移す').length, 0);
});

void test('commit の返事も読み直しも失った時は「分からない」と出し、やり直しは同じ sealId の commit だけ', async (t) => {
  const w = world(t); await addOld(w);
  const page = await openSettings(w);
  await page.click('投函口へ移す');
  w.fail.commitReply = 1; w.fail.box = 1;
  await deposit(page, {}, 'まだ分かりません');
  assert.equal(actions(w, 'delete').length, 0, '分からない間は消さない');
  assert.equal(page.find('button', '封をして預ける').length, 0);
  assert.equal(page.find('button', '投函口へ移す')[0].props.disabled, true);
  page.find('form').find(form => page.text(form).includes('もう一度確かめる')).props.onSubmit({ preventDefault() {}, currentTarget: { values: {}, reset() {} } });
  await page.flush();
  assert.match(page.text(), /投函口へ移しました。/);
  assert.equal((await w.seals.list('alice')).length, 1);
  assert.equal(actions(w, 'begin').length, 1);
  assert.equal(new Set(actions(w, 'commit').map(body => body.sealId)).size, 1);
  assert.equal(actions(w, 'commit').length, 2);
});

void test('commit が断られた後に、仮の印が残らない。続けてやり直せる', async (t) => {
  const w = world(t); await addOld(w);
  const page = await openSettings(w);
  await page.click('投函口へ移す');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    w.fail.commitRefused = 1;
    await deposit(page, {}, '箱に接続できません。');
    assert.deepEqual(pendingItems(w), []);
    assert.equal([...w.bucket.records.keys()].filter(key => key.endsWith('/envelope.json')).length, 0);
    assert.equal(w.saved.size, 0);
  }
  await deposit(page, {}, '投函口へ移しました。');
  assert.equal((await w.seals.list('alice')).length, 1);
});

void test('開き直した後は、もう一度移すボタンが出ず、元の書類を消すが出る。端末に置く印は ID だけ', async (t) => {
  const w = world(t), legacy = await addOld(w);
  const first = await openSettings(w);
  await first.click('投函口へ移す');
  await deposit(first, {}, '投函口へ移しました。');
  const [seal] = await w.seals.list('alice');
  assert.deepEqual([...w.saved.values()].map(value => JSON.parse(value)), [[{ ownerScope: await ownerScopeFor('alice'), documentId: legacy.id, sealId: seal.id }]]);
  const again = await openSettings(w);
  assert.equal(again.find('button', '投函口へ移す').length, 0);
  await again.click('元の書類を消す');
  assert.deepEqual((await w.profiles.load('alice')).profile.documents, []);
  assert.equal((await w.seals.list('alice')).length, 1);
  assert.equal(w.saved.size, 0);
});

void test('箱から消した後は、移したとは読まず、もう一度移せる', async (t) => {
  const w = world(t); await addOld(w);
  const page = await openSettings(w);
  await page.click('投函口へ移す');
  await deposit(page, {}, '投函口へ移しました。');
  // ほかの端末で、箱の書類を消した。
  await w.seals.remove('alice', (await w.seals.list('alice'))[0].id);
  const again = await openSettings(w);
  assert.equal(again.find('button', '元の書類を消す').length, 0, '封をした物が無いのに、元の書類を消させない');
  await again.click('投函口へ移す');
  assert.equal(w.saved.size, 0);
  await deposit(again, {}, '投函口へ移しました。');
  assert.equal((await w.seals.list('alice')).length, 1);
});

void test('開いたままの別のタブで押しても、2 つ目を作らず、移した事にする', async (t) => {
  const w = world(t); await addOld(w);
  const other = await openSettings(w), page = await openSettings(w);
  await page.click('投函口へ移す');
  await deposit(page, {}, '投函口へ移しました。');
  await other.click('投函口へ移す');
  assert.match(other.text(), /投函口へ移しました。/);
  assert.equal(other.find('button', '元の書類を消す').length, 1);
  assert.equal((await w.seals.list('alice')).length, 1);
});

void test('2 つの端末から同時に入れても、2 件の上限を超えず、途中の物が箱に出ない', async (t) => {
  const w = world(t), ownerScope = await ownerScopeFor('alice');
  const put = async () => {
    const sealId = crypto.randomUUID();
    const { envelope, blobs } = await sealFormat.sealIdentity({ kid: 'k1', jwk: publicJwk }, { ownerScope, sealId, kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', files: [pdf()], createdAt: Date.now() });
    await w.seals.begin('alice', envelope, sealFormat.NOAH_SEAL_CONSENT_VERSION);
    for (const part of envelope.parts) await w.seals.part('alice', sealId, part.name, blobs[part.name]);
    await Promise.all([w.seals.commit('alice', sealId), w.seals.commit('alice', sealId)]);
  };
  const results = await Promise.allSettled(Array.from({ length: 6 }, put));
  const live = await w.seals.list('alice');
  assert.ok(live.length >= 1 && live.length <= sealFormat.NOAH_SEAL_LIMIT, String(live.length));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, live.length);
});

void test('(c) 渡した記録に、いつ・どの売り場・どの書類が出る。書類を消した後も残り、ほかの人には見えない', async (t) => {
  const w = world(t), page = await openSettings(w);
  await deposit(page, { file1: new File([pdf()], 'passport.pdf') }, '封をして預けました。');
  const [seal] = await w.seals.list('alice');
  const handovers = createNoahIdentityHandovers(w.db);
  await handovers.start({ id: 'job-1', ownerId: 'alice', sealId: seal.id, destination: 'example-market', revision: 1, fields: ['passport'] });
  await handovers.settle('job-1', 'alice', 'sent');
  await w.seals.remove('alice', seal.id);
  const [record] = await handovers.recent('alice');
  assert.deepEqual([record.destination, record.kind, record.country, record.state], ['example-market', 'passport', 'JP', 'sent']);
  assert.ok(record.createdAt > 0);
  assert.deepEqual(await handovers.recent('bob'), []);
  const again = await openSettings(w), list = again.text(again.find('details', '渡した記録')[0]);
  assert.match(list, /example-market/); assert.match(list, /パスポート JP/); assert.match(list, /渡しました/);
  assert.match(list, new RegExp(new Intl.DateTimeFormat('ja', { dateStyle: 'medium' }).format(record.createdAt)));
  assert.ok(!list.includes(NUMBER));
});

const SEALS = [{ id: '11111111-1111-4111-8111-111111111111', kind: 'passport', country: 'JP', expiresOn: '2031-01-01', createdAt: 1 }, { id: '22222222-2222-4222-8222-222222222222', kind: 'drivers_license', country: 'JP', expiresOn: '2020-01-01', createdAt: 1 }];
const market = (id, extra = {}) => ({
  id, name: id, agentIds: ['agent'], revision: 1, providerOrigin: `https://${id}.example.com`, verificationUrl: `https://${id}.example.com/verify`, termsUrl: `https://${id}.example.com/terms`, termsVersion: '1',
  executorName: 'Noah', executorOrigin: 'https://browser.example.com', execution: 'browser', identityBasis: { text: '本人確認書類の提出が必要です。', source: `https://${id}.example.com/help`, checkedOn: new Date().toISOString().slice(0, 10) },
  fields: [{ key: 'email', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 200 }, { key: 'passport', label: '旅券の番号', type: 'text', seal: 'number', required: true, maxLength: 12 }], ...extra,
});
async function registration({ providers = [market('one')], profile = {}, state = 'failed' } = {}) {
  const posts = [];
  const vault = { ...emptyNoahProfile(), available: true, ownerScope: await ownerScopeFor('alice'), revision: 3, reuseEnabled: true, fields: { email: 'alice@example.test' }, consents: [{ version: PROFILE_CONSENT_VERSION, at: Date.now(), action: 'save', fields: ['email'], documents: [] }], ...profile };
  const ui = screen({ now: Date.now(), modules: { '@/lib/noah-identity-seal': sealFormat }, fetch: async r => {
    if (r.url === '/api/noah/profile') return { body: vault };
    if (r.url === '/api/noah/profile/seal') return { body: { available: true, seals: SEALS, handovers: [] } };
    if (r.url.startsWith('/api/noah/registration')) {
      if (r.method === 'POST') { posts.push(r.body); return { body: { job: { id: r.body.id, providerName: 'one', providerOrigin: 'https://one.example.com', state, expiresAt: Date.now() + 1000, verificationUrl: null, returnTo: '/noah' } } }; }
      return { body: { providers } };
    }
    throw Error(`Unexpected request ${r.url}`);
  } });
  const page = ui.mount('components/noah-registration.tsx', { agentId: 'agent' }); await page.flush();
  const choice = () => page.find('label', 'この売り場に出す書類').flatMap(label => page.nodes(label).filter(n => n.type === 'select'))[0];
  return { page, posts, choice, send: () => page.submit(page.find('form')[0]) };
}

void test('W-3・受入 5: 番号を求める売り場でも、番号は聞き直さない。何も選ばなければ、書類は出ない', async () => {
  const r = await registration();
  assert.equal(r.page.find('input').filter(n => n.props.name === 'passport').length, 0, '番号の入力欄を出さない');
  assert.equal(r.choice().props.value, '', '最初は「出さない」');
  assert.deepEqual(r.page.nodes(r.choice()).filter(n => n.type === 'option').map(n => n.props.value), ['', SEALS[0].id], '期限の過ぎた書類は選べない');
  await r.send();
  assert.equal(r.posts.length, 1);
  assert.ok(!JSON.stringify(r.posts).includes('sealId'));
});

void test('W-3: 「出す」を選んで登録を押した、その 1 回だけ、箱の書類の印が渡る。番号は画面にも要求にも出ない', async () => {
  const r = await registration();
  await r.page.change(r.choice(), SEALS[0].id);
  assert.equal(r.posts.length, 0, '選んだだけでは、何も送らない');
  assert.match(r.page.text(), /この 1 回だけ/);
  await r.send();
  assert.equal(r.posts[0].profile.sealId, SEALS[0].id);
  assert.ok(!Object.hasOwn(r.posts[0].values, 'passport'));
  await r.page.click('もう一度');
  assert.equal(r.choice().props.value, '', '次の登録では、「出さない」に戻る');
  await r.send();
  assert.equal(r.posts.length, 2);
  assert.ok(!JSON.stringify(r.posts[1]).includes('sealId'));
});

void test('W-3: ある売り場のために選んだ書類を、別の売り場へ持ち越さない', async () => {
  const r = await registration({ providers: [market('one'), market('two')] });
  const service = () => r.page.find('label', '登録するサービス').flatMap(label => r.page.nodes(label).filter(n => n.type === 'select'))[0];
  await r.page.change(r.choice(), SEALS[0].id);
  await r.page.change(service(), 'two');
  assert.equal(r.choice().props.value, '');
  await r.send();
  assert.equal(r.posts[0].providerId, 'two');
  assert.ok(!JSON.stringify(r.posts).includes('sealId'));
});

void test('W-3: 根拠が古い売り場・再利用を止めた人・ブラウザだけの本人には、「出す」を見せない', async () => {
  for (const options of [
    { providers: [market('one', { identityBasis: { text: 'x', source: 'https://one.example.com/help', checkedOn: '2020-01-01' } })] },
    { providers: [market('one', { fields: [market('one').fields[1]] })], profile: { reuseEnabled: false } },
    { profile: { browserOwned: true } },
  ]) {
    const r = await registration(options);
    assert.equal(r.choice(), undefined);
    assert.match(r.page.text(), /あなたが直接入れます: 旅券の番号/);
  }
});
