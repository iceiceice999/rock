// Eye の段 2（作業票 304・docs/services/noah-eye.md の 5 章）の試験。手元の記憶の中の D1 だけで確かめる。
// 誰が出せるか（運営者・鍵・どちらでもない）、鍵の期限・取り消し・違う鍵、書き込みの上限、承認待ちとすぐ公開、鍵ごとの取り下げ、
// 読む口が鍵も作った人も返さない事、設定が閉じている時に何も触らない事、鍵を住所から外す事、扉を 1 タブで 1 回にする事。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService, closedNoahEye } from '../lib/noah-eye-api.ts';
import { EYE_KEY_RATE, EYE_KEY_TYPES, EYE_OWNER_TYPES, eyeKeyHash, eyeNewKey, eyePublishInput, eyePublishedFrom, eyeWrite } from '../lib/eye/publish.ts';
import { EYE_DOOR_SEEN_KEY, EYE_KEY_HEADER, EYE_KEY_PATTERN, clearEyeDoorSeen, eyeDoorSeen, eyeKeyFromSearch, eyeUrlWithoutKey, markEyeDoorSeen, readEyeKey, writeEyeKey, clearEyeKey } from '../lib/eye/flag.ts';
import { EyeOpsStore } from '../lib/eye/ops.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`;
const OWNER = 'owner-1', NOW = Date.UTC(2026, 11, 14, 6, 0, 0), DAY = 86_400_000;
const DDL = readFileSync(new URL('../drizzle/0093_noah_eye.sql', import.meta.url), 'utf8');

class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}
const rename = (over = {}) => ({ clientId: 'c' + Math.random().toString(36).slice(2, 9), type: 'rename', key: 'card:alpha', page: '*', kind: 'card', name: 'Alpha', src: 'components/noah-agent-pin.tsx', value: 'New name', before: 'Alpha', ...over });

function world(t, { open = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(DDL); sql.exec(DDL);
  const { db } = d1(sql);
  const store = createNoahEyeStore({ db });
  let clock = NOW, n = 0, signedIn = null, keyN = 0;
  const service = createNoahEyeService({
    open, store, now: () => clock, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    newKey: () => 'ek1.' + String(++keyN).padStart(43, 'k'),
    owner: async () => (signedIn ? { owner: signedIn, name: 'Noelle' } : null),
  });
  const call = async (request) => { const r = await service.handle(request); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const get = (query, headers = {}) => call(new Request(`${API}?${query}`, { headers }));
  const post = async (body, { key, owner = true, headers = {} } = {}) => call(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: {
    Origin: ORIGIN, 'Content-Type': 'application/json', ...(owner && signedIn ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(signedIn) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}), ...headers } }));
  const rows = () => sql.prepare('SELECT * FROM noah_eye_ops ORDER BY rowid').all();
  return { sql, store, service, get, post, rows, signIn: (o) => { signedIn = o; }, tick: (ms) => { clock += ms; } };
}
async function makeKey(w, mode = 'publish', days = 30) {
  w.signIn(OWNER);
  const made = await w.post({ action: 'createKey', label: 'Invited', audience: 'guest', mode, days });
  assert.equal(made.status, 200);
  w.signIn(null);
  return made.body;
}

void test('migration: 2 回流しても定義は変わらず、行の決まり（頼みは運営者だけ・作った人は片方だけ）を表そのものが守る', () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(DDL);
  const first = sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all();
  sql.exec(DDL);
  assert.deepEqual(sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all(), first);
  assert.deepEqual(first.filter(r => r.type === 'table').map(r => r.name), ['noah_eye_keys', 'noah_eye_ops']);
  const insert = (fields) => sql.prepare(`INSERT INTO noah_eye_ops (id, client_id, page, part_key, type, kind, name, src, state, author, author_id, key_id, created_at) VALUES (?, 'c', '*', 'k', ?, 'card', 'n', 's', ?, ?, ?, ?, 1)`)
    .run(fields.id ?? '00000000-0000-4000-8000-000000000001', fields.type, fields.state, fields.author, fields.authorId ?? null, fields.keyId ?? null);
  assert.throws(() => insert({ type: 'rename', state: 'published', author: 'owner' }), /CHECK/);
  assert.throws(() => insert({ type: 'request', state: 'published', author: 'owner', authorId: 'o' }), /CHECK/);
  assert.throws(() => insert({ type: 'rename', state: 'request', author: 'owner', authorId: 'o' }), /CHECK/);
  insert({ type: 'request', state: 'request', author: 'owner', authorId: 'o' });
  sql.close();
});

void test('閉じている時: GET は { open: false, ops: [] }、POST は 404。D1 にも本人の確かめにも触らない', async () => {
  let touched = 0;
  const db = new Proxy({}, { get() { touched += 1; throw new Error('D1'); } });
  for (const service of [closedNoahEye(), createNoahEyeService({ open: false, store: createNoahEyeStore({ db }), owner: async () => { touched += 1; return { owner: OWNER, name: null }; } })]) {
    const got = await service.handle(new Request(`${API}?path=/noah`));
    assert.equal(got.status, 200);
    assert.deepEqual(await got.json(), { open: false, ops: [] });
    const who = await service.handle(new Request(`${API}?who=1`));
    assert.deepEqual(await who.json(), { open: false, ops: [] });
    const posted = await service.handle(new Request(API, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{"action":"publish"}' }));
    assert.equal(posted.status, 404);
  }
  assert.equal(touched, 0);
});

void test('誰でもない人は書けない（今までと同じ、このブラウザだけ）。運営者は出せて、全員の読む口に出る', async t => {
  const w = world(t);
  const anon = await w.post({ action: 'publish', ops: [rename()] });
  assert.equal(anon.status, 403);
  assert.equal(w.rows().length, 0);
  assert.deepEqual((await w.get('who=1')).body, { open: true, role: 'none' });
  w.signIn(OWNER);
  const who = await w.get('who=1');
  assert.equal(who.body.role, 'owner');
  assert.equal(who.body.name, 'Noelle');
  assert.equal(who.headers.get('cache-control'), 'private, no-store');
  const done = await w.post({ action: 'publish', ops: [rename(), rename({ type: 'request', value: 'もっと目立たせて', clientId: 'req1' })] });
  assert.equal(done.status, 200);
  assert.equal(done.body.inserted, 2);
  assert.deepEqual(w.rows().map(r => [r.type, r.state, r.author, r.author_id, r.key_id]), [['rename', 'published', 'owner', OWNER, null], ['request', 'request', 'owner', OWNER, null]]);
  // 読む口: 誰でも・cookie なしで読める。頼みは入らない。作った人・鍵は返さない。
  w.signIn(null);
  const read = await w.get('path=/eye');
  assert.equal(read.status, 200);
  assert.equal(read.headers.get('cache-control'), 'public, max-age=30');
  assert.equal(read.body.ops.length, 1);
  assert.deepEqual(Object.keys(read.body.ops[0]).sort(), ['at', 'id', 'key', 'kind', 'name', 'page', 'src', 'type', 'value']);
  assert.equal(read.body.ops[0].value, 'New name');
  assert.deepEqual(eyePublishedFrom(read.body).map(op => op.value), ['New name']);
  // 同じ clientId の送り直しは、行を増やさない。
  w.signIn(OWNER);
  const again = await w.post({ action: 'publish', ops: [{ ...rename(), clientId: w.rows()[0].client_id }] });
  assert.equal(again.body.inserted, 0);
  assert.equal(w.rows().length, 2);
});

void test('運営者でも、同じ Noah から・JSON・自分の OWNER_SCOPE でなければ書けない（CSRF）', async t => {
  const w = world(t);
  w.signIn(OWNER);
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { headers: { [OWNER_SCOPE_HEADER]: 'owner-v1:' + '0'.repeat(64) } })).status, 409);
  const big = await w.post({ action: 'publish', ops: [rename({ before: 'x'.repeat(70_000) })] });
  assert.equal(big.status, 413);
  assert.equal(w.rows().length, 0);
});

void test('中身の確かめ: 型・長さ・頁・制御文字。文字は 1 行にして上限で切る（HTML は文字のまま）', () => {
  assert.equal(eyePublishInput(rename({ type: 'script' }), EYE_OWNER_TYPES), 'type');
  assert.equal(eyePublishInput(rename({ page: 'https://evil.test/noah' }), EYE_OWNER_TYPES), 'page');
  assert.equal(eyePublishInput(rename({ page: '/admin' }), EYE_OWNER_TYPES), 'page');
  assert.equal(eyePublishInput(rename({ value: '' }), EYE_OWNER_TYPES), 'value');
  assert.equal(eyePublishInput(rename({ value: 'x'.repeat(900) }), EYE_OWNER_TYPES), 'value');
  assert.equal(eyePublishInput(rename({ extra: 1 }), EYE_OWNER_TYPES), 'field');
  assert.equal(eyePublishInput(rename({ name: 'a\nb' }), EYE_OWNER_TYPES), 'name');
  assert.equal(eyePublishInput(rename({ type: 'move', value: 'top' }), EYE_OWNER_TYPES), 'value');
  assert.equal(eyePublishInput(rename({ type: 'appearance', value: 'light' }), EYE_OWNER_TYPES), 'page');
  assert.equal(typeof eyePublishInput(rename({ type: 'appearance', value: 'light', key: 'page' }), EYE_OWNER_TYPES), 'object');
  const html = eyePublishInput(rename({ value: '<img src=x onerror=alert(1)>  two\tspaces' + 'y'.repeat(300) }), EYE_OWNER_TYPES);
  assert.equal(html.value.length, 200);
  assert.ok(html.value.startsWith('<img src=x onerror=alert(1)> two spaces'));
  assert.equal(eyePublishInput(rename({ type: 'request', value: 'do it' }), EYE_KEY_TYPES), 'type');
  assert.equal(eyeWrite({ action: 'publish', ops: Array.from({ length: 51 }, () => rename()) }, EYE_OWNER_TYPES), 'ops');
  assert.equal(eyeWrite({ action: 'createKey', label: 'x', audience: 'root', mode: 'publish' }, EYE_OWNER_TYPES), 'audience');
  assert.equal(eyeWrite({ action: 'createKey', label: 'x', audience: 'guest', mode: 'publish', days: 365 }, EYE_OWNER_TYPES), 'days');
  assert.equal(eyeWrite({ action: 'withdraw', ids: ['nope'] }, EYE_OWNER_TYPES), 'ids');
});

void test('鍵: 作る時に 1 回だけ返り、表には指紋だけ。どの読む口も鍵を返さない', async t => {
  const w = world(t);
  const made = await makeKey(w);
  assert.match(made.key, /^ek1\./);
  assert.equal(made.link, `/eye?for=guest&key=${made.key}`);
  const stored = w.sql.prepare('SELECT * FROM noah_eye_keys').all();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].key_hash, await eyeKeyHash(made.key));
  assert.equal(JSON.stringify(stored).includes(made.key), false);
  // 鍵を持つ人が書いた後、どの読む口の答えにも鍵の文字が無い。
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { key: made.key })).status, 200);
  w.signIn(OWNER);
  const answers = [await w.get('who=1'), await w.get('path=/noah'), await w.get('page=/noah')];
  w.signIn(null);
  answers.push(await w.get('who=1', { [EYE_KEY_HEADER]: made.key }));
  for (const answer of answers) assert.equal(JSON.stringify(answer.body).includes(made.key), false);
  assert.equal(JSON.stringify(answers[0].body.keys[0]).includes('hash'), false);
  // 本物の鍵の形（32 バイトの乱数）。
  assert.match(eyeNewKey(), EYE_KEY_PATTERN);
  assert.notEqual(eyeNewKey(), eyeNewKey());
});

void test('違う鍵・期限切れ・取り消した鍵は書けず、理由だけを返す（今までと同じ、このブラウザだけ）', async t => {
  const w = world(t);
  const made = await makeKey(w, 'publish', 1);
  const wrong = 'ek1.' + 'z'.repeat(43);
  for (const [key, problem] of [[wrong, 'invalid'], ['not-a-key', 'invalid']]) {
    assert.equal((await w.get('who=1', { [EYE_KEY_HEADER]: key })).body.keyProblem, problem);
    const r = await w.post({ action: 'publish', ops: [rename()] }, { key });
    assert.equal(r.status, 403); assert.equal(r.body.keyProblem, problem);
  }
  assert.equal((await w.get('who=1', { [EYE_KEY_HEADER]: made.key })).body.role, 'key-publish');
  w.tick(DAY + 1);
  assert.equal((await w.get('who=1', { [EYE_KEY_HEADER]: made.key })).body.keyProblem, 'expired');
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { key: made.key })).status, 403);
  const fresh = await makeKey(w);
  w.signIn(OWNER);
  assert.equal((await w.post({ action: 'revokeKey', keyId: fresh.view.id })).body.changed, 1);
  w.signIn(null);
  const revoked = await w.post({ action: 'publish', ops: [rename()] }, { key: fresh.key });
  assert.equal(revoked.status, 403); assert.equal(revoked.body.keyProblem, 'revoked');
  assert.equal(w.rows().length, 0);
});

void test('鍵の人と何も持たない人: 鍵の作成・取り消し・承認・断る・まとめて戻す は 403 で、操作の行も鍵の行も変わらない（W-noah-eye-14・R-noah-eye-17）', async t => {
  const w = world(t);
  const instant = await makeKey(w, 'publish'), waiting = await makeKey(w, 'approval');
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { key: instant.key })).status, 200);
  assert.equal((await w.post({ action: 'publish', ops: [rename()] }, { key: waiting.key })).status, 200);
  const ids = w.rows().map(row => row.id);
  // 最後に使った時刻は、権限とは別の記録なので比べない。
  const keys = () => w.sql.prepare('SELECT * FROM noah_eye_keys ORDER BY rowid').all().map(({ last_used_at: _used, ...row }) => row);
  const before = [w.rows(), keys()];
  assert.equal(before[1].length, 2);
  for (const key of [instant.key, waiting.key, undefined]) for (const body of [
    { action: 'createKey', label: 'x', audience: 'guest', mode: 'publish' }, { action: 'revokeKey', keyId: instant.view.id }, { action: 'withdrawKey', keyId: instant.view.id },
    { action: 'approve', ids }, { action: 'reject', ids },
  ]) {
    assert.equal((await w.post(body, { key })).status, 403, `${key ? '鍵の人' : '何も持たない人'} ${body.action}`);
    assert.deepEqual([w.rows(), keys()], before, body.action);
  }
});

void test('鍵を持つ人: 文字と並びの 6 つだけ。鍵の作成・承認・鍵ごとの取り下げはできない。上限を越えると 429', async t => {
  const w = world(t);
  const made = await makeKey(w);
  assert.equal((await w.post({ action: 'publish', ops: [rename({ type: 'request', value: 'x' })] }, { key: made.key })).status, 400);
  for (const body of [{ action: 'createKey', label: 'x', audience: 'guest', mode: 'publish' }, { action: 'approve', ids: ['00000000-0000-4000-8000-000000000009'] }, { action: 'withdrawKey', keyId: made.view.id }, { action: 'revokeKey', keyId: made.view.id }])
    assert.equal((await w.post(body, { key: made.key })).status, 403, body.action);
  const batch = (n) => Array.from({ length: n }, (_, i) => rename({ clientId: `b${Date.now()}x${i}${Math.random().toString(36).slice(2, 6)}` }));
  assert.equal((await w.post({ action: 'publish', ops: batch(EYE_KEY_RATE.perWindow) }, { key: made.key })).status, 200);
  const over = await w.post({ action: 'publish', ops: batch(1) }, { key: made.key });
  assert.equal(over.status, 429);
  assert.equal(w.rows().length, EYE_KEY_RATE.perWindow);
  w.tick(EYE_KEY_RATE.windowMs + 1);
  assert.equal((await w.post({ action: 'publish', ops: batch(1) }, { key: made.key })).status, 200);
  assert.ok(w.rows().every(r => r.author === 'key' && r.key_id === made.view.id && r.author_id === null));
});

void test('承認待ちの鍵: 誰にも見えない → 運営者が承認すると全員に見える。却下した物は見えないまま', async t => {
  const w = world(t);
  const made = await makeKey(w, 'approval');
  assert.equal((await w.get('who=1', { [EYE_KEY_HEADER]: made.key })).body.role, 'key-approval');
  await w.post({ action: 'publish', ops: [rename({ clientId: 'p1', value: 'Wait one' }), rename({ clientId: 'p2', key: 'card:beta', value: 'Wait two' })] }, { key: made.key });
  assert.deepEqual(w.rows().map(r => r.state), ['pending', 'pending']);
  assert.equal((await w.get('path=/noah')).body.ops.length, 0);
  // 鍵の人は自分の行（承認待ち）を見られる。
  const mine = await w.get('who=1', { [EYE_KEY_HEADER]: made.key });
  assert.deepEqual(mine.body.rows.map(r => r.state), ['pending', 'pending']);
  const [one, two] = w.rows().map(r => r.id);
  w.signIn(OWNER);
  assert.equal((await w.post({ action: 'approve', ids: [one] })).body.changed, 1);
  assert.equal((await w.post({ action: 'reject', ids: [two] })).body.changed, 1);
  assert.equal((await w.post({ action: 'approve', ids: [two] })).body.changed, 0, 'rejected rows stay rejected');
  w.signIn(null);
  assert.deepEqual((await w.get('path=/noah')).body.ops.map(op => op.value), ['Wait one']);
});

void test('取り下げ: 運営者は 1 件ずつも、鍵 1 つの全部も戻せる。鍵の人は自分の行だけ。行は消えず、状態が変わるだけ', async t => {
  const w = world(t);
  const a = await makeKey(w), b = await makeKey(w);
  await w.post({ action: 'publish', ops: [rename({ clientId: 'a1', value: 'A1' }), rename({ clientId: 'a2', key: 'card:beta', value: 'A2' })] }, { key: a.key });
  await w.post({ action: 'publish', ops: [rename({ clientId: 'b1', key: 'card:gamma', value: 'B1' })] }, { key: b.key });
  const id = (client) => w.rows().find(r => r.client_id === client).id;
  // 鍵 b の人は、鍵 a の行を取り下げられない。
  assert.equal((await w.post({ action: 'withdraw', ids: [id('a1')] }, { key: b.key })).body.changed, 0);
  assert.equal((await w.post({ action: 'withdraw', ids: [id('b1')] }, { key: b.key })).body.changed, 1);
  w.signIn(OWNER);
  const who = await w.get('who=1');
  assert.deepEqual(who.body.keys.map(k => k.changes).sort(), [1, 2]);
  assert.ok(who.body.rows.every(r => r.keyLabel === 'Invited'));
  assert.equal((await w.post({ action: 'withdrawKey', keyId: a.view.id })).body.changed, 2);
  w.signIn(null);
  assert.equal((await w.get('path=/noah')).body.ops.length, 0);
  assert.equal(w.rows().length, 3);
  assert.ok(w.rows().every(r => r.state === 'withdrawn' && r.decided_at));
  // 運営者が 1 件だけ戻す。
  w.signIn(OWNER);
  await w.post({ action: 'publish', ops: [rename({ clientId: 'o1', value: 'O1' })] });
  assert.equal((await w.post({ action: 'withdraw', ids: [id('o1')] })).body.changed, 1);
  assert.equal((await w.post({ action: 'withdraw', ids: [id('o1')] })).body.changed, 0);
});

void test('入口: 鍵は ?key= から読み、この端末に置き、住所から外す。扉は 1 つのタブで 1 回だけ', () => {
  const key = 'ek1.' + 'A'.repeat(43);
  assert.equal(eyeKeyFromSearch(new URLSearchParams(`for=guest&key=${key}`)), key);
  assert.equal(eyeKeyFromSearch(new URLSearchParams('key=short')), '');
  assert.equal(eyeUrlWithoutKey('/eye', new URLSearchParams(`for=guest&key=${key}`), '#x'), '/eye?for=guest#x');
  assert.equal(eyeUrlWithoutKey('/eye', new URLSearchParams(`key=${key}`)), '/eye');
  const store = new FakeStorage();
  writeEyeKey('bad', store);
  assert.equal(readEyeKey(store), '');
  writeEyeKey(key, store);
  assert.equal(readEyeKey(store), key);
  clearEyeKey(store);
  assert.equal(readEyeKey(store), '');
  const session = new FakeStorage();
  assert.equal(eyeDoorSeen(session), false);
  markEyeDoorSeen(session);
  assert.equal(eyeDoorSeen(session), true);
  assert.equal(session.getItem(EYE_DOOR_SEEN_KEY), '1');
  // 「出る」の後だけ、次の入り口でまた扉から。
  clearEyeDoorSeen(session);
  assert.equal(eyeDoorSeen(session), false);
  // 読めない端末では、扉が出るだけ（壊れない）。
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(eyeDoorSeen(broken), false);
  markEyeDoorSeen(broken);
});

void test('公開できた物は、この端末の並びから番号で外す（ほかの物は残す）', () => {
  const storage = new FakeStorage();
  const store = new EyeOpsStore(storage, () => 1000);
  const a = store.add({ type: 'hide', key: 'k1', page: '/noah', kind: 'card', name: 'A', src: 's' });
  const b = store.add({ type: 'hide', key: 'k2', page: '/noah', kind: 'card', name: 'B', src: 's' });
  store.removeIds([a.id]);
  assert.deepEqual(store.ops.map(op => op.id), [b.id]);
});

void test('門と頁: 設定の印（meta）が無い時は何も読まない。鍵は Eye の書き込みの見出しだけで送り、住所にも記録にも出さない', () => {
  const gate = readFileSync(new URL('../components/eye-gate.tsx', import.meta.url), 'utf8');
  assert.match(gate, /if \(!document\.querySelector\(`meta\[name="\$\{EYE_PUBLISH_META\}"\]`\)\) return;/);
  assert.match(gate, /window\.history\.replaceState\(/);
  assert.match(gate, /credentials: 'omit'/);
  const layout = readFileSync(new URL('../app/noah/layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /noahEyePublishOpen\(\) \? <meta name="noah-eye-publish" content="on" \/> : null/);
  const remote = readFileSync(new URL('../lib/eye/remote.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(remote, /[?&]key=/);
  for (const file of ['../lib/noah-eye-api.ts', '../lib/noah-eye-store.ts', '../lib/noah-eye-server.ts', '../lib/eye/remote.ts', '../lib/eye/kit.ts'])
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /console\.(log|info|warn|error)/, file);
});

void test('住所だけで決める（2026-12-14 15:05）: 普通の住所では保存した物があっても Eye を出さない。/eye/<住所> がその頁の Eye。前の印は消す', async () => {
  const { eyeDecision, eyeHref, eyeNormalHref, isEyePath, isEyeHome, clearLegacyEyeFlag, EYE_LEGACY_STORAGE_KEY } = await import('../lib/eye/flag.ts');
  const { noahShortPageDestination } = await import('../services/sky-web/noah-page-routes.mjs');
  const stored = { audience: 'guest', since: 1 };
  for (const path of ['/', '/noah', '/noah/ready/agent', '/aries', '/noah/help']) assert.deepEqual(eyeDecision(path, new URLSearchParams(), stored), { kind: 'none' }, path);
  assert.deepEqual(eyeDecision('/eye/noah/ready/agent', new URLSearchParams('id=x'), stored), { kind: 'enter', audience: 'guest' });
  assert.deepEqual(eyeDecision('/eye/noah/help', new URLSearchParams('for=salon&key=k'), null), { kind: 'enter', audience: 'salon' });
  assert.deepEqual(eyeDecision('/eye', new URLSearchParams('for=guest&key=k'), stored), { kind: 'enter', audience: 'guest' });
  assert.equal(isEyePath('/eyeball'), false);
  assert.equal(isEyeHome('/eye/'), true);
  assert.equal(isEyeHome('/eye/noah'), false);
  assert.equal(isEyeHome('/eye/preview'), true);
  assert.equal(isEyePath('/eye/operations'), false);
  // ホームの編集は /eye?preview=1（main の画面分離）。見る人を渡すと ?for= を足す（無いと guest になるため）。
  assert.equal(eyeHref('/noah'), '/eye?preview=1');
  assert.equal(eyeHref('/noah?tab=x#t', 'salon'), '/eye?tab=x&for=salon&preview=1#t');
  assert.equal(eyeHref('/noah/help', 'salon'), '/eye/noah/help');
  assert.equal(eyeHref('/noah/ready/agent?id=a%3Ab'), '/eye/noah/ready/agent?id=a%3Ab');
  assert.equal(eyeHref('/aries'), '/eye/aries');
  assert.equal(eyeHref('/eye/noah/help'), '/eye/noah/help');
  assert.equal(eyeNormalHref('/eye', 'for=guest&tab=x'), '/noah?tab=x');
  assert.equal(eyeNormalHref('/eye', 'preview=1&for=avokado&key=x'), '/noah');
  assert.equal(eyeNormalHref('/eye/preview', 'for=avokado'), '/noah');
  assert.equal(eyeNormalHref('/eye/noah/ready/agent', '?id=1&key=k'), '/noah/ready/agent?id=1');
  assert.equal(eyeNormalHref('/noah/help', ''), '/noah/help');
  // 書き換えの行き先: Noah の頁と短い住所だけ。ほかの住所は /eye の下に作らない。
  assert.equal(noahShortPageDestination('/eye/noah/ready/agent'), '/noah/ready/agent');
  assert.equal(noahShortPageDestination('/eye/aries'), '/noah/profile');
  assert.equal(noahShortPageDestination('/eye/os/eve'), null);
  assert.equal(noahShortPageDestination('/eye'), null);
  assert.equal(noahShortPageDestination('/eye/preview'), null);
  const store = new FakeStorage();
  store.setItem(EYE_LEGACY_STORAGE_KEY, '{"audience":"avokado","since":1}');
  store.setItem('noah.eye.ops', '{"v":1,"ops":[]}');
  clearLegacyEyeFlag(store);
  assert.equal(store.getItem(EYE_LEGACY_STORAGE_KEY), null);
  assert.equal(store.getItem('noah.eye.ops'), '{"v":1,"ops":[]}');
  const config = readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');
  assert.match(config, /\.\.\.NOAH_EYE_INNER_PAGES/);
});

/* ── Agent の詳細（R-noah-eye-20・W-noah-eye-12） ── */
const READY = '/noah/ready/agent', HEADING = '|g:heading|h2|0|口コミ・評価';
const onDetail = (page, over = {}) => rename({ key: page + HEADING, page, kind: 'heading', name: '口コミ・評価', ...over });

void test('Agent の詳細: 番号の付いた頁の名前で保存し、その住所の読む口にだけ出る。番号が読めない頁の公開は 400 で、行は増えない', async t => {
  const w = world(t), made = await makeKey(w);
  const a = READY + '#mcp-registry:io.example/a', b = READY + '#pkg:b';
  for (const owner of [true, false]) {
    w.signIn(owner ? OWNER : null);
    const key = owner ? undefined : made.key;
    for (const page of [READY, '/noah/discover/agent', '/noah/agents/abc']) assert.deepEqual(await w.post({ action: 'publish', ops: [rename(), onDetail(page)] }, { key }).then(r => [r.status, r.body.field]), [400, 'agent'], page);
    // 番号の形が合わない・鍵の中の頁と違う物も、断る。
    for (const op of [onDetail(READY + '#'), onDetail(READY + '#a?id=1'), onDetail(READY + '#a|b'), onDetail('/noah/help#a'), onDetail(a, { page: b }), onDetail(a, { page: '*' }), onDetail(a, { page: '/noah/help' }), rename({ page: a })])
      assert.equal((await w.post({ action: 'publish', ops: [op] }, { key })).status, 400, op.key + ' ' + op.page);
  }
  assert.equal(w.rows().length, 0);
  assert.equal((await w.post({ action: 'publish', ops: [onDetail(a), onDetail(b)] }, { key: made.key })).body.inserted, 2);
  // 番号を送らない時は、その住所の下の全部。番号を送ると、その Agent の分だけ。
  assert.deepEqual((await w.get('path=/noah/ready/agent&agent=' + encodeURIComponent('pkg:b'))).body.ops.map(op => op.page), [b]);
  const read = await w.get('path=/noah/ready/agent');
  assert.deepEqual(read.body.ops.map(op => op.page), [a, b]);
  assert.equal(eyePublishedFrom(read.body).length, 2);
  for (const other of ['/noah/discover/agent', '/noah/ready', '/noah']) assert.deepEqual((await w.get('path=' + other)).body.ops, [], other);
});

void test('詳細の題と説明の変更は、カードと同じ鍵になる。後から変えた方が 1 つだけ出る', async t => {
  const w = world(t); w.signIn(OWNER);
  await w.post({ action: 'publish', ops: [rename({ value: 'カードで変えた名前' })] });
  w.tick(1000);
  const page = READY + '#alpha';
  const sent = await w.post({ action: 'publish', ops: [rename({ key: page + '|title|h1|0|Alpha', page, kind: 'title', value: '詳細で変えた名前' }), rename({ key: page + '|summary|p|0|About', page, kind: 'summary', type: 'describe', value: '説明' })] });
  assert.equal(sent.status, 200);
  assert.deepEqual((await w.get('path=/noah')).body.ops.map(op => [op.key, op.page, op.type, op.value]), [['card:alpha', '*', 'rename', '詳細で変えた名前'], ['card:alpha', '*', 'describe', '説明']]);
});

void test('「全部の Agent の詳細」は運営者だけ。鍵の人は 403 で、1 行も増えない。名前と説明は、運営者でも「全部」にできない', async t => {
  const w = world(t), all = '/noah/agents#*';
  for (const mode of ['publish', 'approval']) {
    const made = await makeKey(w, mode);
    assert.deepEqual(await w.post({ action: 'publish', ops: [rename(), onDetail(all)] }, { key: made.key }).then(r => [r.status, r.body]), [403, { error: 'forbidden', field: 'all-details' }]);
  }
  assert.equal(w.rows().length, 0);
  w.signIn(OWNER);
  assert.equal((await w.post({ action: 'publish', ops: [onDetail(all)] })).status, 200);
  assert.equal((await w.post({ action: 'publish', ops: [rename({ key: all + '|title|h1|0|Alpha', page: all, kind: 'title' })] })).status, 400);
  for (const path of [READY, '/noah/discover/agent', '/noah/agents/abc']) assert.deepEqual((await w.get('path=' + path)).body.ops.map(op => op.page), [all], path);
  assert.deepEqual((await w.get('path=/noah')).body.ops, []);
  // 公開中の数は、住所ごと（全部の詳細に効く物は、どの詳細にも足す）。
  await w.post({ action: 'publish', ops: [onDetail(READY + '#a'), onDetail(READY + '#b')] });
  assert.deepEqual((await w.get('who=1')).body.live, { total: 3, fullest: 3, limit: 400 });
});

void test('前の形の行（番号の無い詳細の頁）は、消えずに運営者の一覧に残り、全員の画面には出ない。承認もできない', async t => {
  const w = world(t); w.signIn(OWNER);
  await w.post({ action: 'publish', ops: [onDetail(READY + '#a'), onDetail(READY + '#b')] });
  const [one, two] = w.rows().map(row => row.id);
  w.sql.prepare('UPDATE noah_eye_ops SET page = ?, part_key = ?').run(READY, READY + HEADING);
  w.sql.prepare("UPDATE noah_eye_ops SET state = 'pending' WHERE id = ?").run(two);
  assert.deepEqual((await w.get('path=' + READY)).body.ops, []);
  const who = await w.get('who=1');
  assert.deepEqual(who.body.rows.map(row => [row.page, row.state]).sort((x, y) => x[1].localeCompare(y[1])), [[READY, 'pending'], [READY, 'published']]);
  assert.deepEqual(who.body.live, { total: 0, fullest: 0, limit: 400 });
  assert.deepEqual(await w.post({ action: 'approve', ids: [two] }).then(r => [r.status, r.body.field]), [400, 'agent']);
  assert.equal(w.rows().find(row => row.id === two).state, 'pending');
  // 読む口が前の形の行を返したとしても、ブラウザが捨てる。
  assert.deepEqual(eyePublishedFrom({ ops: [{ id: one, at: 1, type: 'rename', key: READY + HEADING, page: READY, kind: 'heading', name: 'x', src: 's', value: 'y' }] }), []);
  // 運営者は、取り下げられる。
  assert.equal((await w.post({ action: 'withdraw', ids: [one] })).body.changed, 1);
});
