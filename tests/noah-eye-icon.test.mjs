// Eye のアイコンの差し替えと、つながっている Agent の一覧（W-noah-eye-5・R-noah-eye-12・受入の条件 8）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { EYE_KEY_TYPES, EYE_OWNER_TYPES, eyePublishInput, eyePublishedFrom } from '../lib/eye/publish.ts';
import { EYE_FACE_ATTRIBUTE, EYE_ICONS, eyeDecidedFace, eyeIconName, eyeIconValid } from '../lib/eye/icons.ts';
import { eyeAppliers, startEyePublished } from '../lib/eye/published.ts';
import { eyeFaceSvg, eyeIconImage } from '../lib/eye/icon-image.ts';
import { EyeApplier, EyeOpsStore, EYE_ICON_ATTRIBUTE, EYE_ICON_CSS, parseEyeOps } from '../lib/eye/ops.ts';
import { EYE_KEY_HEADER } from '../lib/eye/flag.ts';
import { NOAH_INSTANT_IDS } from '../lib/noah-wish-instant.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`, OWNER = 'owner-1', NOW = Date.UTC(2026, 11, 25, 6);
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const icon = (over = {}) => ({ clientId: 'i1', type: 'icon', key: 'card:alpha', page: '*', kind: 'card', name: 'Alpha', src: 's', value: 'cover:film', ...over });

function world(t, { icons = true, more = '' } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(read('drizzle/0093_noah_eye.sql'));
  if (icons) sql.exec(read('drizzle/0103_noah_eye_icons.sql'));
  if (more) sql.exec(more);
  let n = 0, signedIn = null, keyN = 0, clock = NOW;
  const service = createNoahEyeService({ open: true, store: createNoahEyeStore({ db: d1(sql).db }), now: () => clock++,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, newKey: () => 'ek1.' + String(++keyN).padStart(43, 'k'),
    owner: async () => (signedIn ? { owner: signedIn, name: null } : null) });
  const call = async request => { const r = await service.handle(request); return { status: r.status, body: await r.json() }; };
  const get = (query, headers = {}) => call(new Request(`${API}?${query}`, { headers }));
  const post = async (body, key) => call(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json',
    ...(signedIn ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(signedIn) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}) } }));
  const values = async () => (await get('path=/noah')).body.ops.map(op => op.value);
  return { sql, get, post, values, signIn: o => { signedIn = o; } };
}

void test('migration 0103: 2 回流しても同じ。両方の系列で同じ文。0093 の表は変えない。値は絵の番号だけ', () => {
  const ddl = read('drizzle/0103_noah_eye_icons.sql');
  assert.equal(read('drizzle-main/0103_noah_eye_icons.sql'), ddl);
  assert.doesNotMatch(ddl.replace(/^--.*$/gm, ''), /\b(?:DROP|DELETE|UPDATE|ALTER)\b/i);
  const sql = new DatabaseSync(':memory:');
  sql.exec(read('drizzle/0093_noah_eye.sql'));
  const all = () => sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all();
  const before = all(); sql.exec(ddl); const first = all(); sql.exec(ddl);
  assert.deepEqual(all(), first);
  assert.deepEqual(first.filter(r => !r.sql?.includes('noah_eye_icons') && !/noah_eye_icons/.test(r.name)), before);
  const insert = value => sql.prepare("INSERT INTO noah_eye_icons (id, client_id, page, part_key, kind, name, src, value, state, author, author_id, created_at) VALUES ('00000000-0000-4000-8000-000000000001', 'c', '*', 'card:a', 'card', 'n', 's', ?, 'published', 'owner', 'o', 1)").run(value);
  assert.throws(() => insert('https://evil.test/x.png'), /CHECK/);
  insert('face:pick'); sql.close();
});

void test('値は、今ある表紙と顔の番号だけ。画像の住所・data:・知らない番号・カードでない部品は受けない', () => {
  assert.equal(EYE_ICONS.filter(v => v.startsWith('cover:')).length, 21);
  assert.deepEqual(EYE_ICONS.filter(v => v.startsWith('face:')).map(v => v.slice(5)).sort(), [...NOAH_INSTANT_IDS].sort());
  for (const value of EYE_ICONS) { assert.equal(typeof eyePublishInput(icon({ value }), EYE_OWNER_TYPES), 'object', value); assert.equal(eyePublishInput(icon({ value }), EYE_KEY_TYPES), 'type'); assert.ok(eyeIconName(value, 'ja') && eyeIconName(value, 'en') !== value, value); }
  for (const value of ['https://evil.test/x.png', 'data:image/png;base64,AA', 'cover:none', 'film', '', undefined, 'cover:toString', '__proto__']) {
    assert.equal(eyePublishInput(icon({ value }), EYE_OWNER_TYPES), 'value', String(value)); assert.equal(eyeIconValid(value), false);
  }
  assert.equal(eyePublishInput(icon({ key: '/noah|g:text|p|0|x' }), EYE_OWNER_TYPES), 'key');
  assert.equal(eyePublishInput(icon({ page: '/noah' }), EYE_OWNER_TYPES), 'key');
  const kept = parseEyeOps(JSON.stringify({ v: 1, ops: [{ id: 'a', at: 1, ...icon() }, { id: 'b', at: 1, ...icon({ value: 'url(x)' }) }] }));
  assert.deepEqual(kept.map(op => op.id), ['a']);
});

void test('公開と取り消し: 運営者がアイコンを公開でき、1 件ずつ戻せる', async t => {
  const w = world(t); w.signIn(OWNER);
  const done = await w.post({ action: 'publish', ops: [icon(), { ...icon({ clientId: 'n1' }), type: 'rename', value: 'New' }] });
  assert.equal(done.status, 200); assert.equal(done.body.inserted, 2); assert.equal(done.body.rows.length, 2);
  assert.deepEqual((await w.values()).sort(), ['New', 'cover:film']);
  assert.deepEqual(eyePublishedFrom((await w.get('path=/noah')).body).find(op => op.type === 'icon').value, 'cover:film');
  // 送り直しは増えない。後の物が勝つ。
  assert.equal((await w.post({ action: 'publish', ops: [icon()] })).body.inserted, 0);
  const second = await w.post({ action: 'publish', ops: [icon({ clientId: 'i2', value: 'face:pick', before: 'cover:film' })] });
  assert.deepEqual((await w.values()).sort(), ['New', 'face:pick']);
  assert.equal((await w.get('who=1')).body.rows.filter(r => r.type === 'icon').length, 2);
  assert.equal((await w.get('who=1')).body.live.total, 2);
  assert.equal((await w.post({ action: 'withdraw', ids: second.body.rows.map(r => r.id) })).body.changed, 1);
  assert.deepEqual((await w.values()).sort(), ['New', 'cover:film']);
  assert.equal(w.sql.prepare('SELECT count(*) AS n FROM noah_eye_icons').get().n, 2, '行は消えない');
});

void test('鍵の人のアイコンの公開は、すぐ公開の鍵でも承認待ちの鍵でも 403。一緒に送った物も入らず、承認待ちにも残らない', async t => {
  assert.equal(EYE_KEY_TYPES.includes('icon'), false); assert.equal(EYE_OWNER_TYPES.includes('icon'), true);
  const w = world(t);
  for (const mode of ['publish', 'approval']) {
    w.signIn(OWNER);
    const made = (await w.post({ action: 'createKey', label: mode, audience: 'guest', mode })).body;
    w.signIn(null);
    for (const ops of [[icon()], [{ ...icon({ clientId: 'n1' }), type: 'rename', value: 'New' }, icon()], [icon({ value: 'nope' })], [null, icon()]])
      assert.deepEqual(await w.post({ action: 'publish', ops }, made.key), { status: 403, body: { error: 'forbidden', field: 'icon' } }, mode);
    assert.equal((await w.post({ action: 'publish', ops: [{ ...icon({ clientId: 'n2' }), type: 'rename', value: 'New' }] }, made.key)).status, 200, '名前は、今までどおり出せる');
  }
  assert.equal((await w.post({ action: 'publish', ops: [icon()] })).status, 403, '何も持たない人');
  assert.equal(w.sql.prepare('SELECT count(*) AS n FROM noah_eye_icons').get().n, 0);
  assert.equal(w.sql.prepare('SELECT count(*) AS n FROM noah_eye_ops').get().n, 2);
  w.signIn(OWNER);
  assert.equal((await w.get('who=1')).body.rows.some(r => r.type === 'icon'), false);
});

void test('0103 がまだ無い本番でも、ほかの操作は今までどおり。アイコンだけを送ると「準備中」（503）で、1 件も入らない', async t => {
  const w = world(t, { icons: false }); w.signIn(OWNER);
  const text = over => ({ ...icon({ clientId: 't1', ...over }), type: 'rename', value: 'New' });
  const done = await w.post({ action: 'publish', ops: [text()] });
  assert.equal(done.status, 200); assert.deepEqual(await w.values(), ['New']);
  const refused = await w.post({ action: 'publish', ops: [icon()] });
  assert.equal(refused.status, 503); assert.equal(refused.body.code, 'setup-required');
  assert.equal(w.sql.prepare('SELECT count(*) AS n FROM noah_eye_ops').get().n, 1);
  const made = (await w.post({ action: 'createKey', label: 'K', audience: 'guest', mode: 'publish' })).body;
  w.signIn(null);
  assert.equal((await w.post({ action: 'publish', ops: [text({ clientId: 'k1', key: 'card:b' })] }, made.key)).status, 200);
  w.signIn(OWNER);
  const who = (await w.get('who=1')).body;
  assert.equal(who.rows.length, 2); assert.equal(who.keys[0].changes, 1); assert.equal(who.live.total, 2);
  assert.equal((await w.post({ action: 'withdraw', ids: done.body.rows.map(r => r.id) })).body.changed, 1);
  assert.equal((await w.post({ action: 'withdrawKey', keyId: made.view.id })).body.changed, 1);
});

/* ── 当てる仕組み（作り物の部品） ── */
class Style { constructor() { this.map = new Map(); } getPropertyValue(n) { return this.map.get(n)?.value ?? ''; } getPropertyPriority(n) { return this.map.get(n)?.priority ?? ''; } setProperty(n, value, priority = '') { this.map.set(n, { value, priority }); } removeProperty(n) { this.map.delete(n); } }
class El { constructor() { this.attrs = new Map(); this.style = new Style(); this.childNodes = []; this.isConnected = true; } setAttribute(n, v) { this.attrs.set(n, v); } getAttribute(n) { return this.attrs.get(n) ?? null; } hasAttribute(n) { return this.attrs.has(n); } removeAttribute(n) { this.attrs.delete(n); } }

void test('当てる: 表紙の要素を作り直さず、上に重ねる。描けない間は元の絵のまま。取り消すと元に戻る', () => {
  const root = new El(), cover = new El(), store = new EyeOpsStore(null, () => 1);
  let ready = false;
  const applier = new EyeApplier(store, { page: () => '/noah', find: key => key === 'card:alpha' ? [{ root, cover: [cover] }] : [], icon: value => ready ? `url("${value}")` : null });
  const input = icon(); delete input.clientId;
  store.add(input); applier.apply();
  assert.equal(cover.hasAttribute(EYE_ICON_ATTRIBUTE), false);
  ready = true;
  assert.ok(applier.apply().wrote > 0);
  assert.equal(cover.hasAttribute(EYE_ICON_ATTRIBUTE), true);
  assert.equal(cover.style.getPropertyValue('--eye-icon'), 'url("cover:film")');
  assert.equal(applier.apply().wrote, 0, '2 回目は何も書かない');
  store.add({ ...input, value: 'face:pick' }); applier.apply();
  assert.equal(cover.style.getPropertyValue('--eye-icon'), 'url("face:pick")');
  store.undoLast(); applier.apply();
  assert.equal(cover.style.getPropertyValue('--eye-icon'), 'url("cover:film")');
  store.undoLast(); applier.apply();
  assert.equal(cover.hasAttribute(EYE_ICON_ATTRIBUTE), false); assert.equal(cover.style.getPropertyValue('--eye-icon'), '');
  store.add(input); applier.apply(); applier.dispose();
  assert.equal(cover.hasAttribute(EYE_ICON_ATTRIBUTE), false); assert.equal(cover.style.getPropertyValue('--eye-icon'), '');
  assert.match(EYE_ICON_CSS, /\[data-eye-icon\]::after\{.*var\(--eye-icon\)/);
});

void test('絵: 顔は決まった点の SVG、表紙は今ある描く仕組みの canvas。知らない番号は描かない', () => {
  assert.match(eyeFaceSvg('pick'), /^<svg [^>]+><path [^>]+\/><path d="M\d+ \d+h1v1h-1z[^"]+" fill="#[0-9a-fA-F]{6}"\/><\/svg>$/);
  assert.equal(new Set(NOAH_INSTANT_IDS.map(eyeFaceSvg)).size, NOAH_INSTANT_IDS.length);
  assert.match(eyeIconImage('face:pick', { id: 'a', name: '"><script>' }), /^url\("data:image\/svg\+xml,[^"<>]+"\)$/);
  assert.equal(eyeIconImage('https://evil.test/x.png', { id: 'a', name: 'A' }, null), null);
  let made = 0;
  const ctx = new Proxy({}, { get: (target, name) => name === 'canvas' ? { width: 96, height: 72 } : name === 'measureText' ? () => ({ width: 10 }) : target[name] ?? (() => ({ addColorStop() {} })), set: (target, name, value) => { target[name] = value; return true; } });
  const doc = { createElement: () => { made += 1; return { getContext: () => ctx, toDataURL: () => 'data:image/png;base64,AA' }; } };
  const subject = { id: 'a', name: 'A', width: 96, height: 72 };
  for (const value of [null, ...EYE_ICONS.filter(v => v.startsWith('cover:'))]) assert.equal(eyeIconImage(value, subject, doc), 'url("data:image/png;base64,AA")', String(value));
  const before = made; eyeIconImage('cover:film', subject, doc);
  assert.equal(made, before, '同じ絵は描き直さない');
});

const CONNECTIONS = `
CREATE TABLE noah_intake_candidates (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE noah_intake_families (id TEXT PRIMARY KEY, representative_id TEXT NOT NULL);
CREATE TABLE noah_connections (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, family_key TEXT NOT NULL, state TEXT NOT NULL);
CREATE TABLE noah_asks (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, connection_id TEXT NOT NULL, finished_at INTEGER);
INSERT INTO noah_intake_candidates VALUES ('cand-1', 'Orbit'), ('cand-2', 'Memory'), ('cand-3', 'Gone');
INSERT INTO noah_intake_families VALUES ('fam-1', 'cand-1'), ('fam-2', 'cand-2'), ('fam-3', 'cand-3');
INSERT INTO noah_connections VALUES ('c1', 'secret-a', 'fam-1', 'connected'), ('c2', 'secret-b', 'fam-1', 'connected'), ('c3', 'secret-a', 'fam-1', 'connected'), ('c4', 'secret-a', 'fam-2', 'connected'),
  ('c5', 'secret-b', 'fam-3', 'disconnected'), ('c6', 'secret-c', 'private-family', 'connected');
INSERT INTO noah_asks VALUES ('a1', 'secret-a', 'c1', 5000), ('a2', 'secret-b', 'c2', 9000), ('a3', 'secret-a', 'c1', NULL);`;

void test('つながっている Agent: 運営者だけに、名前・人数・最後に動いた時刻。だれがつないだかも、本人だけの Agent も出さない', async t => {
  const w = world(t, { more: CONNECTIONS });
  assert.equal((await w.get('agents=1')).status, 403);
  w.signIn(OWNER);
  const answer = await w.get('agents=1');
  assert.deepEqual(answer.body, { total: 2, agents: [{ id: 'fam-1', name: 'Orbit', people: 2, lastRunAt: 9000 }, { id: 'fam-2', name: 'Memory', people: 1, lastRunAt: null }] });
  assert.doesNotMatch(JSON.stringify(answer.body), /secret|private/);
  const made = (await w.post({ action: 'createKey', label: 'K', audience: 'guest', mode: 'publish' })).body;
  w.signIn(null);
  assert.equal((await w.get('agents=1', { [EYE_KEY_HEADER]: made.key })).status, 403, '鍵の人にも出さない');
  assert.deepEqual((await w.get('agents=1', { [EYE_KEY_HEADER]: made.key })).body, { error: 'forbidden' });
  const empty = world(t); empty.signIn(OWNER);
  assert.deepEqual((await empty.get('agents=1')).body, { total: 0, agents: [] }, '表がまだ無い時は空');
});

void test('つながっている Agent: 運営者でない人・鍵の人・確かめの失敗の返事に、数も日付も名前も無い。一覧を読みもしない（R-noah-eye-19）', async () => {
  let reads = 0;
  const key = { id: 'k', label: 'x', mode: 'publish', audience: 'guest', expiresAt: NOW * 2, revokedAt: null };
  const store = { connectedAgents: async () => { reads++; return { total: 7, agents: [{ id: 'fam-1', name: 'Orbit', people: 7, lastRunAt: 9000 }] }; }, keyByHash: async () => key, rows: async () => [], listKeys: async () => [], liveCount: async () => ({}) };
  const ask = async (owner, query, headers = {}) => { const r = await createNoahEyeService({ open: true, store, owner, now: () => NOW }).handle(new Request(`${API}?${query}`, { headers })); return { status: r.status, body: await r.json() }; };
  const nobody = async () => null, broken = async () => { throw Error('auth down'); }, held = { [EYE_KEY_HEADER]: 'ek1.' + 'a'.repeat(43) };
  for (const [owner, headers] of [[nobody, {}], [nobody, held], [broken, {}], [broken, held]]) {
    assert.deepEqual(await ask(owner, 'agents=1', headers), { status: 403, body: { error: 'forbidden' } });
    assert.doesNotMatch(JSON.stringify((await ask(owner, 'who=1', headers)).body), /people|lastRunAt|agents|Orbit/);
  }
  assert.equal(reads, 0);
  const operator = await ask(async () => ({ owner: OWNER, name: null }), 'agents=1');
  assert.deepEqual(Object.keys(operator.body.agents[0]).sort((a, b) => a.localeCompare(b)), ['id', 'lastRunAt', 'name', 'people'], '人の番号の欄が無い');
  assert.equal(reads, 1);
});

void test('一覧の SQL は、本物の表の定義でも動く', async t => {
  const w = world(t, { more: ['0044_noah_intake.sql', '0047_noah_connections.sql', '0048_noah_asks.sql'].map(name => read('drizzle/' + name)).join('\n').replace(/REFERENCES \w+\(\w+\)/g, '') });
  w.signIn(OWNER);
  assert.deepEqual(await w.get('agents=1'), { status: 200, body: { total: 0, agents: [] } });
});

/* ── カード・詳細・家系図で同じ姿（受入の条件 8。R-noah-eye-25） ── */
class Face extends El {
  constructor(id, parent = null) { super(); this.parentElement = parent; this.setAttribute(EYE_FACE_ATTRIBUTE, id); }
  closest(sel) { const name = sel.slice(1, -1); for (let el = this; el; el = el.parentElement) if (el.hasAttribute(name)) return el; return null; }
  getBoundingClientRect() { return { width: 48, height: 48 }; }
}
const pageOf = places => ({ querySelectorAll: sel => (sel === `[${EYE_FACE_ATTRIBUTE}]` ? places : []) });

void test('決めた姿は、Agent の番号から 1 つの読み口で引く。後の物が勝ち、名前と説明は公開中の物を使う', () => {
  const op = over => ({ type: 'icon', key: 'card:alpha', name: 'Alpha', value: 'cover:film', ...over });
  assert.equal(eyeDecidedFace([], 'alpha'), null); assert.equal(eyeDecidedFace([op()], 'beta'), null); assert.equal(eyeDecidedFace([op({ key: 'card:' })], ''), null);
  assert.equal(eyeDecidedFace([op({ value: 'https://evil.test/x.png' })], 'alpha'), null);
  assert.equal(eyeDecidedFace([op({ type: 'rename', value: 'New' })], 'alpha'), null, '名前だけの変更では、姿は決まらない');
  assert.deepEqual(eyeDecidedFace([op(), op({ value: 'face:pick' })], 'alpha'), { id: 'alpha', value: 'face:pick', name: 'Alpha' });
  assert.deepEqual(eyeDecidedFace([op(), op({ type: 'rename', value: 'New' }), op({ type: 'describe', value: 'What' })], 'alpha'), { id: 'alpha', value: 'cover:film', name: 'New', summary: 'What' });
});

void test('Eye で変えた後、カード・詳細・家系図が同じ番号・同じ絵になる。ほかの Agent と、出せない印の中は変わらない。取り消すと戻る', () => {
  const card = new Face('alpha'), detail = new Face('alpha'), tree = new Face('alpha'), other = new Face('beta'), box = new El(), locked = new Face('alpha', box);
  box.setAttribute('data-eye-lock', 'consent');
  const store = new EyeOpsStore(null, () => 1), drawn = [], hidden = new El();
  const applier = eyeAppliers(store, pageOf([card, detail, tree, other, locked]), { page: () => '/noah/ready/agent', find: () => [{ root: hidden }], face: decided => { drawn.push(decided); return eyeIconImage(decided.value, decided); } });
  const input = icon({ value: 'face:pick' }); delete input.clientId;
  store.add(input); applier.apply();
  const images = [card, detail, tree].map(el => el.style.getPropertyValue('--eye-icon'));
  assert.match(images[0], /^url\("data:image\/svg/); assert.equal(new Set(images).size, 1);
  assert.equal(drawn.length, 3); for (const one of drawn) assert.deepEqual(one, { id: 'alpha', value: 'face:pick', name: 'Alpha' });
  for (const el of [other, locked]) assert.equal(el.hasAttribute(EYE_ICON_ATTRIBUTE), false);
  assert.equal(applier.apply().wrote, 0);
  // カードを隠しても、詳細と家系図の絵は隠れない。
  store.add({ ...input, type: 'hide', value: undefined }); applier.apply();
  assert.equal(hidden.hasAttribute('data-eye-gone'), true); for (const el of [card, detail, tree]) assert.equal(el.hasAttribute('data-eye-gone'), false);
  store.clear(); applier.apply();
  for (const el of [card, detail, tree]) { assert.equal(el.hasAttribute(EYE_ICON_ATTRIBUTE), false); assert.equal(el.style.getPropertyValue('--eye-icon'), ''); }
});

void test('公開した姿は、普通の訪問者の頁でも 3 か所に同じ絵で出る', async t => {
  const places = [new Face('alpha'), new Face('alpha'), new Face('alpha')], names = ['document', 'window', 'MutationObserver', 'cancelAnimationFrame'], old = names.map(name => globalThis[name]);
  t.after(() => names.forEach((name, i) => { globalThis[name] = old[i]; }));
  const doc = { ...pageOf(places), documentElement: new El(), body: new El(), head: { appendChild() {} }, createElement: () => new El(), getElementById: () => null };
  globalThis.document = doc;
  globalThis.window = { devicePixelRatio: 1 }; globalThis.cancelAnimationFrame = () => {};
  globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
  const { clientId: _clientId, ...op } = icon({ value: 'face:menu' });
  const running = startEyePublished('/noah', { ops: [{ ...op, id: '00000000-0000-4000-8000-000000000001', at: 1 }] });
  await import('../lib/eye/icon-image.ts'); await new Promise(done => setTimeout(done, 20));
  assert.deepEqual(places.map(el => el.style.getPropertyValue('--eye-icon')), Array(3).fill(eyeIconImage('face:menu', { id: 'alpha', name: 'Alpha' })));
  running.stop();
  assert.ok(places.every(el => !el.hasAttribute(EYE_ICON_ATTRIBUTE)));
});

void test('画面の印: カード・詳細・家系図の絵に、Agent の番号の印が付いている', () => {
  assert.match(read('components/noah-art-motion.tsx'), /agentId = id, [\s\S]*data-noah-motion="pin" data-noah-agent-face=\{agentId \|\| undefined\}/);
  assert.match(read('components/noah-app-icon.tsx'), /data-noah-agent-face=\{agentId\}/);
  assert.match(read('components/noah-character.tsx'), /data-noah-agent-face=\{agentId\}/);
  const detail = read('components/noah-detail-template.tsx');
  assert.match(detail, /const face = agentNumber \?\? id;/);
  for (const part of ['NoahAppIcon', 'NoahPinMotion', 'NoahUsageGuide']) assert.equal(detail.match(new RegExp(`<${part} `, 'g')).length, detail.match(new RegExp(`<${part} [^>]*agentId=\\{face\\}`, 'g')).length, part);
  assert.match(read('components/noah-agent-lineage.tsx'), /agentId=\{of\.startsWith\('p:'\) \? of\.slice\(2\) : undefined\}/);
});

void test('詳細の姿の印は、外枠の番号の印と同じ値になる（番号が id と違う Tool の詳細でも、カードと同じ番号）', () => {
  const cover = { type: 'image/png', url: '/x.png' }, pin = { title: 't', give: 'g', get: 'r', scene: {} };
  for (const [props, want] of [[{ agentNumber: 'market:tool:x' }, 'market:tool:x'], [{ agentNumber: 'market:tool:x', cover }, 'market:tool:x'], [{ agentNumber: 'market:tool:x', pin }, 'market:tool:x'], [{ agentNumber: 'market:tool:x', usageCases: [{ title: 'a', description: 'b' }] }, 'market:tool:x'], [{}, 'x']]) {
    const page = screen({ fetch: async () => ({ body: {} }) }).mount('components/noah-detail-template.tsx', { id: 'x', name: 'X', summary: 'About', ...props });
    assert.equal(page.find('main')[0].props['data-noah-agent-id'], want);
    const faces = page.nodes().map(node => node.props['data-noah-agent-face']).filter(value => value !== undefined);
    assert.ok(faces.length >= 1, JSON.stringify(props)); assert.deepEqual([...new Set(faces)], [want]);
  }
  const coconala = read('components/coconala-team-workspace.tsx');
  assert.match(coconala, /agentNumber=\{'market:tool:' \+ coconalaTool\.id\}[\s\S]{0,200}<NoahAppIcon [^>]*agentId=\{'market:tool:' \+ coconalaTool\.id\}/);
});

void test('普通の頁は、アイコンの変更がある時だけ絵を描く仕組みを読み込む。つながっている Agent は、運営者だけの別の組で、押すと詳細の編集へ進む', () => {
  const published = read('lib/eye/published.ts');
  assert.match(published, /if \(face \|\| !ops\.some\(op => op\.type === 'icon'\)\) return;\s+void import\('\.\/icon-image\.ts'\)/);
  assert.doesNotMatch(published, /^import .*icon-image/m);
  assert.doesNotMatch(read('lib/eye/cover.ts'), /icon-image/);
  const kit = read('lib/eye/kit.ts'), agents = kit.slice(kit.indexOf('function drawAgents()'), kit.indexOf('function drawTree()'));
  assert.match(agents, /^function drawAgents\(\) \{\s+const old = [^\n]+\s+if \(role !== 'owner'\) \{[^\n]*return; \}/, '運営者でなければ、見出しも作らない');
  assert.match(agents, /const chg = \$\('#p-chg'\); chg\.parentNode\?\.insertBefore\(box, chg\);/, '「変更」の欄の前に置く（「構造」の欄の中に置かない）');
  assert.match(kit, /wanted = role === 'owner' && dev && A\.dev;\s+if \(!wanted\) \{ known\?\.remove\(\); return; \}/, '「運転」のタブは運営者だけ');
  assert.equal(kit.split("'運転'").length, 2); assert.doesNotMatch(read('lib/eye/audiences.ts'), /運転/);
  assert.match(kit, /options\.navigate\('\/noah\/ready\/agent\?' \+ new URLSearchParams\(\{ id: agent\.id \}\)\)/);
});
