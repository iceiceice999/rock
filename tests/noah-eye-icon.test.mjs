// Eye のアイコンの差し替えと、つながっている Agent の一覧（W-noah-eye-5・R-noah-eye-12・受入の条件 8）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { EYE_KEY_TYPES, EYE_OWNER_TYPES, eyePublishInput, eyePublishedFrom } from '../lib/eye/publish.ts';
import { EYE_ICONS, eyeIconName, eyeIconValid } from '../lib/eye/icons.ts';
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
  for (const value of EYE_ICONS) { assert.equal(typeof eyePublishInput(icon({ value }), EYE_KEY_TYPES), 'object', value); assert.ok(eyeIconName(value, 'ja') && eyeIconName(value, 'en') !== value, value); }
  for (const value of ['https://evil.test/x.png', 'data:image/png;base64,AA', 'cover:none', 'film', '', undefined, 'cover:toString', '__proto__']) {
    assert.equal(eyePublishInput(icon({ value }), EYE_OWNER_TYPES), 'value', String(value)); assert.equal(eyeIconValid(value), false);
  }
  assert.equal(eyePublishInput(icon({ key: '/noah|g:text|p|0|x' }), EYE_OWNER_TYPES), 'key');
  assert.equal(eyePublishInput(icon({ page: '/noah' }), EYE_OWNER_TYPES), 'key');
  const kept = parseEyeOps(JSON.stringify({ v: 1, ops: [{ id: 'a', at: 1, ...icon() }, { id: 'b', at: 1, ...icon({ value: 'url(x)' }) }] }));
  assert.deepEqual(kept.map(op => op.id), ['a']);
});

void test('公開と取り消し: 運営者も鍵の人もアイコンを公開でき、1 件ずつでも鍵ごとでも戻せる', async t => {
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
  const made = (await w.post({ action: 'createKey', label: 'K', audience: 'guest', mode: 'approval' })).body;
  w.signIn(null);
  assert.equal((await w.post({ action: 'publish', ops: [icon({ clientId: 'k1', key: 'card:beta', value: 'cover:call' })] }, made.key)).status, 200);
  assert.equal((await w.values()).includes('cover:call'), false, '承認の前は出ない');
  w.signIn(OWNER);
  const who = (await w.get('who=1')).body, pending = who.rows.find(r => r.state === 'pending');
  assert.equal(pending.keyLabel, 'K'); assert.equal(who.keys[0].changes, 1);
  assert.equal((await w.post({ action: 'approve', ids: [pending.id] })).body.changed, 1);
  assert.ok((await w.values()).includes('cover:call'));
  assert.equal((await w.post({ action: 'withdrawKey', keyId: made.view.id })).body.changed, 1);
  assert.equal((await w.values()).includes('cover:call'), false);
  assert.equal(w.sql.prepare('SELECT count(*) AS n FROM noah_eye_icons').get().n, 3, '行は消えない');
});

void test('0103 がまだ無い本番でも、ほかの操作は今までどおり。アイコンだけ「準備中」（503）で、1 件も入らない', async t => {
  const w = world(t, { icons: false }); w.signIn(OWNER);
  const text = over => ({ ...icon({ clientId: 't1', ...over }), type: 'rename', value: 'New' });
  const done = await w.post({ action: 'publish', ops: [text()] });
  assert.equal(done.status, 200); assert.deepEqual(await w.values(), ['New']);
  const refused = await w.post({ action: 'publish', ops: [icon(), text({ clientId: 't2' })] });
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
  const empty = world(t); empty.signIn(OWNER);
  assert.deepEqual((await empty.get('agents=1')).body, { total: 0, agents: [] }, '表がまだ無い時は空');
});

void test('一覧の SQL は、本物の表の定義でも動く', async t => {
  const w = world(t, { more: ['0044_noah_intake.sql', '0047_noah_connections.sql', '0048_noah_asks.sql'].map(name => read('drizzle/' + name)).join('\n').replace(/REFERENCES \w+\(\w+\)/g, '') });
  w.signIn(OWNER);
  assert.deepEqual(await w.get('agents=1'), { status: 200, body: { total: 0, agents: [] } });
});

void test('普通の頁は、アイコンの変更がある時だけ絵を描く仕組みを読み込む。Eye の構造の欄は、詳細の編集へ進む', () => {
  const published = read('lib/eye/published.ts');
  assert.match(published, /if \(icon \|\| !ops\.some\(op => op\.type === 'icon'\)\) return;\s+void import\('\.\/icon-image\.ts'\)/);
  assert.doesNotMatch(published, /^import .*icon-image/m);
  assert.doesNotMatch(read('lib/eye/cover.ts'), /icon-image/);
  assert.match(read('lib/eye/kit.ts'), /options\.navigate\('\/noah\/ready\/agent\?' \+ new URLSearchParams\(\{ id: agent\.id \}\)\)/);
});
