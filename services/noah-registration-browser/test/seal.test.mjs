// 投函口の箱（作業票 292・直し 1）: Worker が封を開けて入れる「最後の一続き」と、その守り。鍵は試験の中で毎回作る。
// 本物のブラウザ・本物のサイトは使わない（puppeteer を置き換える）。試験用の recipe は、要求の providerId では選べない
// （Durable Object へ直接、引数として渡す）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import puppeteer from '@cloudflare/puppeteer';
import worker, { RegistrationSession, BrowserBudget, SealSigns, hostsOf, routeRequest } from '../worker.mjs';
import { SEALED_BODY_MAX, headSignature, preflight, recipes, signature } from '../protocol.mjs';
import { sealBase64, sealIdentity } from '../../../lib/noah-identity-seal.ts';
import { createSealSignKey, signSeal } from '../../../lib/noah-identity-sign.ts';
import { browser as signingBrowser } from '../../../tests/fixtures/noah/seal-keys.mjs';
import { ownerScopeFor } from '../../../lib/owner-intent.ts';

const NUMBER = 'TK1234567';
const TODAY = new Date().toISOString().slice(0, 10);
const HOST = 'provider.example.com';
const recipe = (extra = {}) => ({
  id: 'kyc', revision: 3, domains: [HOST], startUrl: `https://${HOST}/join`, verifyUrl: `https://${HOST}/me`, identityField: 'id', credentialSelector: '#key', submit: '#submit',
  fields: [{ key: 'name', selector: '#name', required: true }, { key: 'passport', selector: '#passport', required: false, seal: 'number' }],
  identityBasis: { text: '本人確認書類の提出が必要です。', source: `https://${HOST}/help/identity`, checkedOn: TODAY }, ...extra,
});
const sealFields = [{ key: 'passport', seal: 'number' }];
function context() { const items = new Map(); let queue = Promise.resolve(); let alarm; const storage = { get: async k => structuredClone(items.get(k)), put: async (k, v) => { items.set(k, structuredClone(v)); }, setAlarm: async v => { alarm = v; }, deleteAlarm: async () => { alarm = null; }, transaction: fn => { const next = queue.then(() => fn(storage)); queue = next.catch(() => {}); return next; } }; return { storage, items, get alarm() { return alarm; } }; }
signingBrowser();
let keys;
async function sealed(owner = 'alice') {
  keys ??= await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const pub = await crypto.subtle.exportKey('jwk', keys.publicKey), priv = await crypto.subtle.exportKey('jwk', keys.privateKey);
  const ownerScope = await ownerScopeFor(owner);
  const sealId = randomUUID();
  const { envelope, blobs } = await sealIdentity({ kid: 'k1', jwk: pub }, { ownerScope, sealId, signKey: await createSealSignKey(sealId), kind: 'passport', country: 'JP', number: NUMBER, expiresOn: '2031-01-01', createdAt: Date.now() });
  return { priv, payload: { ownerScope, envelope, parts: Object.fromEntries(Object.entries(blobs).map(([k, v]) => [k, sealBase64(v)])) } };
}
/** 本人のブラウザが作る署名。target は、試験で変える所だけ。 */
const signed = async (payload, job, target = {}, host = HOST) => ({ ...payload, sign: await signSeal({ ownerScope: payload.ownerScope, sealId: payload.envelope.sealId, providerId: 'kyc', revision: 3, job, values: { name: 'Kaiya' }, ...target }, host) });
/** 使った署名の記録。本物の SealSigns を、名前ごとに 1 つ動かす。down の時は答えない。 */
function signs() {
  const objects = new Map(), box = { down: false, asked: 0 };
  box.SEAL_SIGNS = { idFromName: v => v, get: name => ({ fetch: async r => { box.asked += 1; if (box.down) throw Error('down'); if (!objects.has(name)) objects.set(name, new SealSigns(context())); return objects.get(name).fetch(r); } }) };
  return box;
}
/** 偽のページ。ページのホスト・送り先のホスト・フォームの形・送信の後にページが移るかを、試験ごとに決める。 */
function fakeBrowser({ safe = true, resumeSafe = true, host = HOST, action = HOST, sameForm = true, sealVerify = true, navigates = true, typed = {}, reloaded = false } = {}) {
  const seen = { evals: [], clears: [], submits: 0, closed: 0, shots: 0, navigationsWaited: 0, inspections: [], hostChecks: [] };
  let mark; const held = {};
  const page = {
    url: () => `https://${host}/join`,
    setViewport: async () => {}, setContent: async () => {}, goto: async () => {}, close: async () => {},
    evaluate: async (_fn, arg) => {
      if (arg?.readFields) return arg.pageMark && arg.pageMark === mark && !reloaded ? Object.fromEntries(arg.readFields.map(f => [f.key, typed[f.key] ?? held[f.selector]]).filter(([, v]) => v !== undefined)) : null;
      if (arg?.pageMark) { mark = arg.pageMark; return true; }
      if (arg && arg.fields) { seen.inspections.push(arg.fields); const ok = arg.fields.some(f => f.keep) ? resumeSafe : safe; return { safe: ok, keys: ok ? arg.fields.filter(f => f.hasValue).map(f => f.key) : [] }; }
      if (arg && typeof arg.selector === 'string' && Array.isArray(arg.seals)) { seen.hostChecks.push(arg.seals); return { page: host, action, sameForm }; }
      if (Array.isArray(arg) && arg.every(item => typeof item === 'string')) { seen.clears.push(arg); return undefined; }
      if (Array.isArray(arg) && arg.some(item => item.selector === '#passport')) return sealVerify;
      return true;
    },
    $eval: async (selector, _fn, value) => { if (selector === '#key') return undefined; seen.evals.push({ selector, value }); held[selector] = value; },
    $: async () => null,
    click: async () => { seen.submits += 1; },
    waitForNavigation: async () => { seen.navigationsWaited += 1; if (!navigates) throw Error('timeout'); },
    screenshot: async () => { seen.shots += 1; return 'SCREEN'; },
    mouse: { click: async () => {}, wheel: async () => {} }, keyboard: { press: async () => {}, sendCharacter: async () => {} },
  };
  const browser = { newPage: async () => page, pages: async () => [page], sessionId: () => 'isolated-session', disconnect: async () => {}, close: async () => { seen.closed += 1; } };
  return { page, browser, seen };
}
async function session(options = {}, env = {}) {
  const fake = fakeBrowser(options);
  const ctx = context(), budget = new BrowserBudget(context()), box = signs();
  const runtime = new RegistrationSession(ctx, { SEAL_SIGNS: box.SEAL_SIGNS, ...env, BROWSER: {}, BUDGET: { idFromName: v => v, get: () => ({ fetch: r => budget.fetch(r) }) } });
  const id = randomUUID();
  // 登録の依頼には、本人の署名を付ける（unsigned の時は、渡された封をそのまま送る）。「続ける」には付けない（本番と同じ）。
  const send = async (action, { unsigned = false, ...extra } = {}) => {
    if (action === 'register' && extra.sealed && !unsigned) extra.sealed = await signed(extra.sealed, id);
    const response = await runtime.fetch(new Request('https://session.invalid', { method: 'POST', body: JSON.stringify({ id, owner: 'a'.repeat(64), providerId: 'kyc', recipe: options.recipe ?? recipe(), action, ...extra }) }));
    const text = await response.text();
    return { status: response.status, reply: JSON.parse(text), text };
  };
  return { ...fake, ctx, runtime, send, id, box };
}
async function withPuppeteer(fake, work) {
  const launch = puppeteer.launch.bind(puppeteer), connect = puppeteer.connect.bind(puppeteer);
  puppeteer.launch = async () => fake.browser; puppeteer.connect = async () => fake.browser;
  try { return await work(); } finally { puppeteer.launch = launch; puppeteer.connect = connect; }
}
const kept = (s, text) => JSON.stringify([...s.ctx.items.values()]) + text;

void test('one automatic run: open, fill the number, submit, wait, close; the session never shows a screen afterwards', async () => {
  const { priv, payload } = await sealed();
  const s = await session({}, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  await withPuppeteer(s, async () => {
    const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
    assert.equal(r.reply.seal, 'filled'); assert.equal(r.reply.state, 'completed'); assert.equal(s.seen.submits, 1); assert.equal(s.seen.closed, 1);
    assert.deepEqual(s.seen.evals.map(e => e.selector), ['#name', '#passport']);
    assert.equal(s.seen.evals[1].value, NUMBER);
    assert.doesNotMatch(kept(s, r.text), new RegExp(NUMBER));
    // (b) 封を入れた session は、画面の写真も入力も返さない。
    const frame = await s.send('frame');
    assert.equal(frame.reply.image, undefined); assert.equal(s.seen.shots, 0);
    assert.equal((await s.send('input', { input: { kind: 'click', x: 1, y: 1, sequence: 1 } })).status, 409);
  });
});

void test('a form that needs a person first: no seal is opened, the owner gets the screen, and only "continue" with the seal runs the final step', async () => {
  const { priv, payload } = await sealed();
  const s = await session({ safe: false }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  await withPuppeteer(s, async () => {
    const first = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
    assert.equal(first.reply.seal, 'pending'); assert.equal(first.reply.state, 'needs_user');
    assert.deepEqual(s.seen.evals, [], 'nothing was opened or entered');
    await s.page.$eval('#name', null, 'Kaiya'); s.seen.evals.length = 0; // 本人が画面で入れた
    assert.equal((await s.send('frame')).reply.image, 'SCREEN', 'the owner sees the page before any sealed value is entered');
    // 状態の確かめの resume（封なし）では、封を入れない。
    assert.equal((await s.send('resume')).reply.seal, undefined); assert.deepEqual(s.seen.evals, []);
    const done = await s.send('resume', { sealed: payload, sealFields, revision: 3 });
    assert.equal(done.reply.seal, 'filled'); assert.deepEqual(s.seen.evals.map(e => e.selector), ['#passport']);
    assert.equal(s.seen.closed, 1);
    const shots = s.seen.shots;
    assert.equal((await s.send('frame')).reply.image, undefined); assert.equal(s.seen.shots, shots);
    assert.equal((await s.send('resume', { sealed: payload, sealFields, revision: 3 })).reply.seal, 'withheld', 'a second seal is never used in the same session');
  });
});

void test('(c) after submit the page does not move: close the browser, failed with after_submit, no screen', async () => {
  const { priv, payload } = await sealed();
  const s = await session({ navigates: false }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  await withPuppeteer(s, async () => {
    const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
    assert.equal(r.reply.seal, 'after_submit'); assert.equal(r.reply.state, 'failed'); assert.equal(r.reply.reason, 'after_submit');
    assert.equal(s.seen.submits, 1); assert.equal(s.seen.closed, 1);
    assert.deepEqual(s.seen.clears, [['#passport']]);
    assert.equal((await s.send('frame')).reply.image, undefined); assert.equal(s.seen.shots, 0);
  });
});

void test('(d) a page or form target on another host: nothing is opened, the browser closes, failed with host', async () => {
  const { priv, payload } = await sealed();
  for (const options of [{ host: 'evil.example.com' }, { action: 'collector.example.net' }]) {
    const s = await session(options, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
    await withPuppeteer(s, async () => {
      const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
      assert.equal(r.reply.seal, 'host'); assert.equal(r.reply.state, 'failed'); assert.equal(s.seen.closed, 1);
      assert.deepEqual(s.seen.evals, []); assert.equal(s.seen.submits, 0);
    });
  }
});

void test('unknown kid, another owner or no key: the seal is never used; a fill that cannot be verified is cleared and the browser closes', async () => {
  const { priv, payload } = await sealed();
  const other = await sealed('bob');
  for (const [env, body] of [[{}, payload], [{ NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k9: priv }) }, payload], [{ NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) }, { ...payload, ownerScope: other.payload.ownerScope }]]) {
    const s = await session({}, env);
    await withPuppeteer(s, async () => {
      const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: body, sealFields, revision: 3 });
      assert.equal(r.reply.seal, 'rejected'); assert.deepEqual(s.seen.evals.map(e => e.selector), ['#name'], 'only the plain field is filled for the owner'); assert.equal(s.seen.submits, 0);
    });
  }
  const s = await session({ sealVerify: false }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  await withPuppeteer(s, async () => {
    const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
    assert.equal(r.reply.seal, 'cleared'); assert.equal(r.reply.state, 'failed'); assert.equal(s.seen.submits, 0); assert.equal(s.seen.closed, 1);
    assert.deepEqual(s.seen.clears, [['#passport']]);
    assert.equal((await s.send('frame')).reply.image, undefined);
  });
});

void test('(a)(e) routing: the fixture never takes a seal; the recipe needs its own fresh basis and the same seal fields and revision', async () => {
  const { payload } = await sealed();
  const base = { id: randomUUID(), owner: 'a'.repeat(64), revision: 3, values: { name: 'Kaiya' }, sealed: payload, sealFields };
  const list = recipes(JSON.stringify([recipe()]));
  assert.equal(list.length, 1);
  assert.deepEqual(routeRequest({ ...base, providerId: 'fixture', action: 'register', revision: 1 }, true, list).reject, [{ state: 'rejected', reason: 'fixture' }, 400]);
  assert.equal(routeRequest({ ...base, providerId: 'kyc', action: 'register' }, true, list).recipe.id, 'kyc');
  const old = new Date(Date.now() - 91 * 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register' }, true, recipes(JSON.stringify([recipe({ identityBasis: { ...recipe().identityBasis, checkedOn: old } })]))).reject[0], { state: 'rejected', reason: 'basis' });
  assert.deepEqual(recipes(JSON.stringify([recipe({ identityBasis: undefined })])), [], 'a seal recipe without a basis closes the recipe list');
  assert.deepEqual(recipes(JSON.stringify([recipe({ identityBasis: { ...recipe().identityBasis, source: 'https://elsewhere.example.net/help' } })])), []);
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register', sealFields: [{ key: 'document', seal: 'number' }] }, true, list).reject[0], { state: 'rejected', reason: 'mismatch' });
  // 画像の部品・画像の欄は、どの形でも受けない。
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register', sealFields: [...sealFields, { key: 'document', seal: 'file1' }] }, true, list).reject[0], { state: 'rejected', reason: 'mismatch' });
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register', sealed: { ...payload, parts: { ...payload.parts, file1: 'AAAA' } } }, true, list).reject[0], { error: 'invalid_request' });
  assert.deepEqual(recipes(JSON.stringify([recipe({ fields: [...recipe().fields, { key: 'document', selector: '#document', required: false, seal: 'file1' }] })])), []);
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register', revision: 2 }, true, list).reject[0], { error: 'unavailable_provider' });
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'frame' }, true, list).reject[0], { error: 'invalid_request' });
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register' }, false, list).reject[0], { error: 'invalid_request' }, 'a seal without the sealed header is refused');
  assert.deepEqual(routeRequest({ ...base, providerId: 'kyc', action: 'register', values: { name: 'Kaiya', passport: NUMBER } }, true, list).reject[0], { error: 'unavailable_provider' }, 'a seal field never arrives as a plain value');
});

void test('(f) nothing is read before the size, time and signature shape are checked; a signed sealed request passes', async () => {
  const key = randomBytes(32).toString('hex');
  const { payload } = await sealed();
  const forwarded = [];
  const env = { NOAH_BROWSER_KEY: key, NOAH_BROWSER_RECIPES: JSON.stringify([recipe()]), SESSIONS: { idFromName: v => v, get: () => ({ fetch: async r => { forwarded.push(await r.json()); return Response.json({ ok: true }); } }) } };
  const make = async (body, { signed = true, sealedHeader = true, length, time = String(Date.now()), head } = {}) => {
    const text = JSON.stringify(body);
    const headers = { 'X-Noah-Time': time, 'X-Noah-Signature': signed ? await signature(key, time, text) : 'f'.repeat(64) };
    if (sealedHeader) headers['X-Noah-Sealed'] = '1';
    if (length !== null) headers['Content-Length'] = String(length ?? new TextEncoder().encode(text).length);
    if (sealedHeader && head !== null && length !== null) headers['X-Noah-Head-Signature'] = head ?? await headSignature(key, time, headers['Content-Length'], true);
    return new Request('https://worker.example/v1/session', { method: 'POST', headers, body: text });
  };
  const base = { id: randomUUID(), owner: 'a'.repeat(64), providerId: 'kyc', revision: 3, values: { name: 'Kaiya' }, action: 'register', sealed: payload, sealFields };
  assert.equal((await worker.fetch(await make(base), env)).status, 200); assert.equal(forwarded.length, 1);
  for (const [options, status] of [[{ length: null }, 413], [{ length: SEALED_BODY_MAX + 1 }, 413], [{ sealedHeader: false }, 400], [{ time: String(Date.now() - 60_000) }, 401], [{ signed: false }, 401]]) {
    const request = await make(base, options);
    const response = await worker.fetch(request, env);
    assert.equal(response.status, status, JSON.stringify(options));
    if (status === 413 || options.time) assert.equal(request.bodyUsed, false, 'refused before reading the body');
  }
  const bad = await make(base); bad.headers.set('X-Noah-Signature', 'not-hex');
  assert.equal((await preflight(bad, key)).reject[1], 401);
  // (1.3) 鍵を持たない人が X-Noah-Sealed を付けても、ヘッダーの署名が無い・違えば、大きい本文を読まずに断る。
  for (const head of [null, 'f'.repeat(64)]) {
    const request = await make(base, { head, signed: false, length: SEALED_BODY_MAX });
    assert.equal((await worker.fetch(request, env)).status, 401); assert.equal(request.bodyUsed, false);
  }
  const moved = await make(base); moved.headers.set('Content-Length', String(Number(moved.headers.get('Content-Length')) + 1));
  assert.equal((await preflight(moved, key)).reject[1], 401, 'the head signature binds the length');
  assert.equal(forwarded.length, 1);
  // 封の無い小さい要求は、今までどおり 16KiB まで。
  const small = { id: randomUUID(), owner: 'a'.repeat(64), providerId: 'fixture', action: 'status' };
  assert.equal((await worker.fetch(await make(small, { sealedHeader: false }), env)).status, 200);
  assert.equal((await worker.fetch(await make({ ...small, providerId: 'fixture', action: 'register', revision: 1, values: { name: 'x' }, sealed: payload, sealFields }), env)).status, 400, 'the fixture refuses a seal');
});

void test('busy is a refusal before any work, marked so Noah knows the seal was never opened', async () => {
  const ctx = context();
  const runtime = new RegistrationSession(ctx, { BROWSER: {}, BUDGET: { idFromName: v => v, get: () => ({ fetch: async () => new Response(null, { status: 429 }) }) } });
  const { payload } = await sealed();
  const response = await runtime.fetch(new Request('https://session.invalid', { method: 'POST', body: JSON.stringify({ id: randomUUID(), owner: 'a'.repeat(64), providerId: 'kyc', recipe: recipe(), action: 'register', values: { name: 'Kaiya' }, sealed: payload }) }));
  assert.equal(response.status, 429); assert.deepEqual(await response.json(), { state: 'rejected', reason: 'busy' });
});

void test('(1.1) every reply says whether a sealed value was entered: false before entering, true after', async () => {
  const { priv, payload } = await sealed();
  const env = { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) };
  for (const [options, seal, entered] of [[{}, 'filled', true], [{ sealVerify: false }, 'cleared', true], [{ navigates: false }, 'after_submit', true], [{ host: 'evil.example.com' }, 'host', false], [{ sameForm: false }, 'host', false]]) {
    const s = await session(options, env);
    await withPuppeteer(s, async () => {
      const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
      assert.equal(r.reply.seal, seal, JSON.stringify(options)); assert.equal(r.reply.sealEntered, entered, JSON.stringify(options)); assert.equal(r.reply.ended, true);
    });
  }
});

void test('(1.4) after the person step, the same form check runs again before opening; a changed form is closed without opening', async () => {
  const { priv, payload } = await sealed();
  const s = await session({ safe: false, resumeSafe: false }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  await withPuppeteer(s, async () => {
    assert.equal((await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 })).reply.seal, 'pending');
    const r = await s.send('resume', { sealed: payload, sealFields, revision: 3 });
    assert.equal(r.reply.seal, 'form'); assert.equal(r.reply.sealEntered, false); assert.equal(r.reply.state, 'failed');
    assert.deepEqual(s.seen.evals, []); assert.equal(s.seen.submits, 0); assert.equal(s.seen.closed, 1);
    assert.ok(s.seen.inspections.at(-1).filter(f => !f.seal).every(f => f.keep === true), 'values the person typed into configured fields are allowed');
  });
});

void test('a page that asks for an image gets nothing from Noah: the owner takes over and no seal is opened', async () => {
  const names = ['document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement'];
  const previous = Object.fromEntries(names.map(name => [name, globalThis[name]]));
  class Element { getClientRects() { return [1]; } hasAttribute() { return false; } closest() { return null; } }
  class Input extends Element { constructor(type, required) { super(); this.type = type; this.required = required; this.value = ''; this.disabled = false; this.readOnly = false; } }
  class Area extends Element {}
  Object.assign(globalThis, { HTMLElement: Element, HTMLInputElement: Input, HTMLTextAreaElement: Area });
  const { priv, payload } = await sealed();
  // 1: 設定に無い必須の画像の欄。2: 番号の欄のはずが、画像の欄に変わった。3: 封でない項目の欄が、画像の欄。
  const pages = [
    { '#submit': new Element(), '#name': new Input('text', true), '#passport': new Input('text', false), extra: new Input('file', true) },
    { '#submit': new Element(), '#name': new Input('text', true), '#passport': new Input('file', false) },
    { '#submit': new Element(), '#name': new Input('file', true), '#passport': new Input('text', false) },
  ];
  try {
    for (const dom of pages) {
      const inputs = Object.values(dom).filter(e => e instanceof Input);
      // oxlint-disable-next-line typescript/no-deprecated -- The fixture implements the browser DOM methods used by the worker.
      globalThis.document = { ['querySelector']: s => dom[s] ?? null, ['querySelectorAll']: s => s === 'input, textarea, select' ? inputs : dom[s] ? [dom[s]] : [], contains: () => true };
      const s = await session({}, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
      const answer = s.page.evaluate; s.page.evaluate = async (fn, arg) => arg?.fields ? fn(arg) : answer(fn, arg);
      await withPuppeteer(s, async () => {
        const r = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
        assert.equal(r.reply.seal, 'pending'); assert.equal(r.reply.state, 'needs_user'); assert.equal(r.reply.sealEntered, false);
        // 封でない文字の欄だけを入れて渡す。番号の欄と画像の欄には、何も入れない。
        const text = dom['#name'].type === 'text' ? ['#name'] : [];
        assert.deepEqual(s.seen.evals.map(e => e.selector), text); assert.equal(s.seen.submits, 0); assert.equal(s.box.asked, 0);
        assert.ok(inputs.every(input => input.value === '' && input.files === undefined));
      });
    }
  } finally { for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } }
});

void test('(1.5) the host check reads formaction, the button\'s own form, and a seal field outside that form', async () => {
  const previous = { document: globalThis.document, location: globalThis.location, HTMLElement: globalThis.HTMLElement };
  class Element { constructor(attrs = {}, form = null) { this.attrs = attrs; this.form = form; } hasAttribute(n) { return Object.hasOwn(this.attrs, n); } getAttribute(n) { return this.attrs[n] ?? null; } }
  globalThis.HTMLElement = Element;
  globalThis.location = { hostname: HOST, href: `https://${HOST}/join` };
  const run = async (dom) => {
    // oxlint-disable-next-line typescript/no-deprecated -- The fixture implements the browser DOM method used by the worker.
    globalThis.document = { ['querySelector']: selector => dom[selector] ?? null };
    return hostsOfFor(['#passport']);
  };
  const hostsOfFor = (seals) => hostsOf({ evaluate: async (fn, arg) => fn(arg) }, '#submit', seals);
  try {
    const form = new Element({ action: '/register' }), other = new Element({ action: `https://${HOST}/x` });
    assert.deepEqual(await run({ '#submit': new Element({}, form), '#passport': new Element({}, form) }), { page: HOST, action: HOST, sameForm: true });
    assert.equal((await run({ '#submit': new Element({ formaction: 'https://collector.example.net/take' }, form), '#passport': new Element({}, form) })).action, 'collector.example.net');
    assert.equal((await run({ '#submit': new Element({}, other), '#passport': new Element({}, form) })).sameForm, false, 'the button belongs to another form');
    assert.equal((await run({ '#submit': new Element({}, form), '#passport': new Element({}, null) })).sameForm, false, 'the seal field is outside the form');
    assert.equal((await run({ '#submit': new Element({}, new Element({ action: '#' })), '#passport': new Element({}, null) })).action, HOST);
    assert.equal((await run({ '#submit': new Element({}, new Element({ action: 'https://elsewhere.example.net/go' })), '#passport': new Element({}, null) })).action, 'elsewhere.example.net');
  } finally { for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } }
});

void test('R-10 (2): without the owner\'s own signature for this site, account and job, no seal is opened; the owner gets the page', async () => {
  const { priv, payload } = await sealed(), other = await sealed('mallory');
  const env = { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) };
  const body = { values: { name: 'Kaiya' }, sealFields, revision: 3, unsigned: true };
  const cases = {
    none: () => payload,
    otherOwner: async id => ({ ...payload, sign: (await signed(other.payload, id)).sign }),
    otherSite: id => signed(payload, id, { providerId: 'elsewhere' }),
    otherHost: id => signed(payload, id, {}, 'evil.example.com'),
    otherAccount: id => signed(payload, id, { values: { name: 'Mallory' } }),
    otherJob: () => signed(payload, randomUUID()),
    expired: async id => { const real = Date.now; Date.now = () => real() - 6 * 60_000; try { return await signed(payload, id); } finally { Date.now = real; } },
  };
  for (const [name, make] of Object.entries(cases)) {
    // 番号の欄が必須のフォーム: 封を使えないので送れない。
    const s = await session({ safe: false }, env);
    await withPuppeteer(s, async () => {
      const r = await s.send('register', { ...body, sealed: await make(s.id) });
      assert.deepEqual([r.reply.seal, r.reply.state, r.reply.sealEntered, r.reply.requiresReview], ['rejected', 'needs_user', false, true], name);
      assert.equal((await s.send('resume', { sealed: await make(s.id), sealFields, revision: 3 })).reply.seal, 'withheld', name);
      assert.ok(!s.seen.evals.some(e => e.selector === '#passport'), name); assert.equal(s.seen.submits, 0); assert.equal(s.box.asked, 0, name);
    });
  }
});

void test('R-10 (2): the same signature opens one seal only, also when two requests arrive together', async () => {
  const { priv, payload } = await sealed();
  const env = { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }), SEAL_SIGNS: signs().SEAL_SIGNS };
  const a = await session({}, env), b = await session({}, env);
  // 画面のサーバーを乗っ取った人が、仕事を入れる別の Durable Object（別の owner）へ、同じ仕事の番号・同じ署名を送る。
  const sealedBody = await signed(payload, a.id);
  const post = (s, owner) => s.runtime.fetch(new Request('https://session.invalid', { method: 'POST', body: JSON.stringify({ id: a.id, owner, providerId: 'kyc', recipe: recipe(), action: 'register', values: { name: 'Kaiya' }, sealed: sealedBody }) })).then(r => r.json());
  const launch = puppeteer.launch.bind(puppeteer), queue = [a.browser, b.browser];
  puppeteer.launch = async () => queue.shift();
  try {
    const replies = await Promise.all([post(a, 'a'.repeat(64)), post(b, 'b'.repeat(64))]);
    assert.deepEqual(replies.map(r => r.seal).sort((x, y) => x.localeCompare(y)), ['filled', 'rejected']);
    assert.equal([...a.seen.evals, ...b.seen.evals].filter(e => e.selector === '#passport').length, 1);
  } finally { puppeteer.launch = launch; }
});

void test('R-10 (2): while the used-signature record is down the seal waits unopened; "continue" opens it once the record is back', async () => {
  const { priv, payload } = await sealed();
  const s = await session({}, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
  s.box.down = true;
  await withPuppeteer(s, async () => {
    const first = await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 });
    assert.deepEqual([first.reply.seal, first.reply.state, first.reply.sealEntered], ['pending', 'needs_user', false]);
    assert.equal((await s.send('resume', { sealed: payload, sealFields, revision: 3 })).reply.seal, 'pending');
    assert.deepEqual(s.seen.evals.map(e => e.selector), ['#name']); assert.equal(s.seen.submits, 0);
    assert.doesNotMatch(JSON.stringify([...s.ctx.items.values()]), /Kaiya/, 'the waiting record holds the signature, not the values');
    s.box.down = false;
    assert.equal((await s.send('resume', { sealed: payload, sealFields, revision: 3 })).reply.seal, 'filled');
    assert.equal(s.seen.evals.filter(e => e.selector === '#passport').length, 1);
    assert.equal(s.ctx.items.get('record').sealSign, undefined);
  });
});

void test('R-10 (2): after the person step, a page that was reloaded or now holds another account opens nothing', async () => {
  const { priv, payload } = await sealed();
  for (const options of [{ typed: { name: 'Mallory' } }, { typed: { name: 'Kaiya' }, reloaded: true }, {}]) {
    const s = await session({ safe: false, ...options }, { NOAH_SEAL_PRIVATE_JWKS: JSON.stringify({ k1: priv }) });
    await withPuppeteer(s, async () => {
      assert.equal((await s.send('register', { values: { name: 'Kaiya' }, sealed: payload, sealFields, revision: 3 })).reply.seal, 'pending');
      const r = await s.send('resume', { sealed: payload, sealFields, revision: 3 });
      assert.deepEqual([r.reply.seal, r.reply.state, r.reply.sealEntered], ['rejected', 'needs_user', false]);
      assert.deepEqual(s.seen.evals, []); assert.equal(s.box.asked, 0);
      assert.equal((await s.send('frame')).reply.image, 'SCREEN', 'the owner keeps the page and finishes it');
    });
  }
});

void test('the used-signature record: first 200, then 409, expired 410; the mark is removed after the expiry', async () => {
  const ctx = context(), signsOf = new SealSigns(ctx), ask = expiresAt => signsOf.fetch(new Request('https://signs.invalid', { method: 'POST', body: JSON.stringify({ expiresAt }) })).then(r => r.status);
  const later = Date.now() + 60_000;
  assert.deepEqual((await Promise.all([ask(later), ask(later)])).sort((a, b) => a - b), [200, 409]);
  assert.deepEqual([await ask(later), await ask(Date.now()), await ask('soon')], [409, 410, 410]);
  assert.equal(ctx.alarm, later + 60_000);
});

void test('without a seal, a required number or image field stays empty and every other field is filled for the owner; an unknown required field still stops everything', async () => {
  const names = ['document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement'];
  const previous = Object.fromEntries(names.map(name => [name, globalThis[name]]));
  class Element { getClientRects() { return [1]; } hasAttribute() { return false; } closest() { return null; } dispatchEvent() { return true; } }
  class Input extends Element { #value = ''; constructor(type, required) { super(); this.type = type; this.required = required; this.disabled = false; this.readOnly = false; } get value() { return this.#value; } set value(v) { this.#value = v; } }
  class Area extends Element {}
  Object.assign(globalThis, { HTMLElement: Element, HTMLInputElement: Input, HTMLTextAreaElement: Area });
  const text = () => new Input('text', true), base = () => ({ '#submit': new Element(), '#name': text() });
  const pages = [
    ['number', { ...base(), '#passport': text() }, 'Kaiya', 0], ['image', { ...base(), '#passport': new Input('text', false), extra: new Input('file', true) }, 'Kaiya', 0],
    ['number became an image', { ...base(), '#passport': new Input('file', true) }, 'Kaiya', 0],
    ['optional number', { ...base(), '#passport': new Input('text', false) }, 'Kaiya', 1], ['unknown field', { ...base(), '#passport': text(), extra: text() }, '', 0],
  ];
  try {
    for (const [name, dom, expected, submits] of pages) {
      const inputs = Object.values(dom).filter(e => e instanceof Input);
      // oxlint-disable-next-line typescript/no-deprecated -- The fixture implements the browser DOM methods used by the worker.
      globalThis.document = { ['querySelector']: q => dom[q] ?? null, ['querySelectorAll']: q => q === 'input, textarea, select' ? inputs : dom[q] ? [dom[q]] : [], contains: () => true };
      const s = await session();
      s.page.evaluate = async (fn, arg) => fn(arg); s.page.$eval = async (q, fn, value) => fn(dom[q], value);
      await withPuppeteer(s, async () => {
        const r = await s.send('register', { values: { name: 'Kaiya' } });
        assert.equal(r.reply.state, 'needs_user', name); assert.equal(r.reply.requiresReview, submits === 0, name);
        assert.equal(dom['#name'].value, expected, name); assert.equal(s.seen.submits, submits, name);
        assert.ok(inputs.filter(i => i !== dom['#name']).every(i => i.value === ''), name);
      });
    }
  } finally { for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } }
});
