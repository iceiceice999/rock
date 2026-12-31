// Eye の検収で出た指摘の直し: 鍵の住所、運営の頁の文字を外へ出さない事、アイコンの表がまだ無い時、鍵が card: だけのアイコン。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { createNoahEyeAsk } from '../lib/noah-eye-ask.ts';
import { eyeAskBody } from '../lib/eye/ask.ts';
import { EYE_KEY_RATE, EYE_KEY_TYPES, EYE_OWNER_TYPES, eyePageShareable, eyePublishInput } from '../lib/eye/publish.ts';
import { EYE_AUDIENCES, EYE_KEY_HEADER, eyeDecision, eyeKeyFromSearch } from '../lib/eye/flag.ts';
import { EYE_OPERATOR_PAGES } from '../lib/eye/operator-pages.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`, OWNER = 'owner-1', NOW = Date.UTC(2026, 11, 25, 6);
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const LIMITS = 'CREATE TABLE rockstar_account_rate_limits (request_key text NOT NULL, window integer NOT NULL, attempts integer NOT NULL CHECK (attempts > 0), PRIMARY KEY(request_key, window))';
const rename = (over = {}) => ({ clientId: 'r1', type: 'rename', key: 'card:alpha', page: '*', kind: 'card', name: 'Alpha', src: 's', value: 'New', ...over });
const icon = (over = {}) => rename({ clientId: 'i1', type: 'icon', value: 'cover:film', ...over });

function world(t, { icons = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(read('drizzle/0093_noah_eye.sql')); sql.exec(LIMITS);
  if (icons) sql.exec(read('drizzle/0105_noah_eye_icons.sql'));
  sql.exec(read('drizzle/0118_noah_eye_asks.sql'));
  const { db } = d1(sql);
  let n = 0, keys = 0, signedIn = OWNER, prompts = 0;
  const service = createNoahEyeService({
    open: true, store: createNoahEyeStore({ db }), now: () => NOW, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    newKey: () => 'ek1.' + String(++keys).padStart(43, 'k'), owner: async () => (signedIn ? { owner: signedIn, name: null } : null),
    ask: createNoahEyeAsk({ db, generate: async () => { prompts++; return '{"type":"hide"}'; } }),
  });
  const post = async (body, key) => {
    const r = await service.handle(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json',
      ...(signedIn ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(signedIn) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}) } }));
    return { status: r.status, body: await r.json() };
  };
  const makeKey = async (audience = 'guest') => (await post({ action: 'createKey', label: 'K', audience, mode: 'publish' })).body;
  const count = table => sql.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return { post, makeKey, count, prompts: () => prompts, as: owner => { signedIn = owner; } };
}

void test('鍵の住所: どの見る人の住所も Eye に入れて、鍵を読める', async t => {
  const w = world(t);
  assert.equal(EYE_AUDIENCES.length, 3);
  for (const audience of EYE_AUDIENCES) {
    const made = await w.makeKey(audience), url = new URL(made.link, ORIGIN);
    assert.equal(url.pathname, '/eye');
    assert.equal(url.searchParams.get('preview'), audience === 'guest' ? null : '1');
    assert.deepEqual(eyeDecision(url.pathname, url.searchParams, null), { kind: 'enter', audience });
    assert.equal(eyeKeyFromSearch(url.searchParams), made.key);
  }
});

void test('運営の頁の文字は、モデルにも公開の口にも出さない。運営者でも鍵の人でも同じ', async t => {
  for (const { href } of EYE_OPERATOR_PAGES) assert.equal(eyePageShareable(href), false, href);
  for (const page of ['/noah/review/', '/noah/review?x=1', '/noah/%72eview/akira', '/noah/Review', '/noah/review%2Fakira', '/eye/noah/review', '/noah/%']) assert.equal(eyePageShareable(page), false, page);
  for (const page of ['*', '/noah', '/noah/help', '/noah/reviews', '/noah/agents/review', '/noah/ready/agent']) assert.equal(eyePageShareable(page), true, page);

  const w = world(t), { key } = await w.makeKey();
  const ask = page => eyeAskBody({ id: 'a'.repeat(32), key: page + '|g:text|p|0|x', kind: 'text', title: '未収 3 件', desc: '', page, text: 'もっと短く' });
  const op = page => rename({ page, key: page + '|g:text|p|0|x', kind: 'text' });
  for (const owner of [OWNER, null]) {
    w.as(owner);
    const by = owner ? undefined : key;
    for (const page of ['/noah/review', '/noah/review/akira', '/noah/%72eview/akira']) {
      assert.deepEqual(await w.post(ask(page), by), { status: 400, body: { error: 'invalid', field: 'page' } });
      assert.deepEqual(await w.post({ action: 'publish', ops: [rename(), op(page)] }, by), { status: 400, body: { error: 'invalid', field: 'page' } });
    }
  }
  assert.equal(w.count('noah_eye_ops'), 0); assert.equal(w.count('noah_eye_icons'), 0);
  assert.equal(w.prompts(), 0); assert.equal(w.count('rockstar_account_rate_limits'), 0, '断った頼みは、1 日の回数に数えない'); assert.equal(w.count('noah_eye_asks'), 0, '断った頼みは、頼みの表にも残さない');
  // 普通の頁は、今までどおり。
  assert.equal((await w.post(ask('/noah/help'), key)).status, 200); assert.equal(w.prompts(), 1);
  assert.equal((await w.post({ action: 'publish', ops: [op('/noah/help')] }, key)).body.inserted, 1);
});

void test('0105 がまだ無い時: アイコンと名前を一緒に送ると、名前は入り、断ったアイコンの数が分かる', async t => {
  const w = world(t, { icons: false }), { key } = await w.makeKey();
  const mixed = id => [icon({ clientId: id + '-i1' }), rename({ clientId: id + '-r' }), icon({ clientId: id + '-i2', key: 'card:beta' })];
  for (const [owner, by, id] of [[OWNER, undefined, 'o']]) {
    w.as(owner);
    const done = await w.post({ action: 'publish', ops: mixed(id) }, by);
    assert.equal(done.status, 200, id);
    assert.deepEqual([done.body.inserted, done.body.iconsRefused, done.body.rows.map(r => r.clientId)], [1, 2, [id + '-r']]);
    // 送り直しても増えない。
    assert.deepEqual((({ inserted, iconsRefused }) => [inserted, iconsRefused])((await w.post({ action: 'publish', ops: mixed(id) }, by)).body), [0, 2]);
    // アイコンだけの時は、入る物が無いので「準備中」。
    const only = await w.post({ action: 'publish', ops: [icon({ clientId: id + '-only' })] }, by);
    assert.deepEqual([only.status, only.body.code], [503, 'setup-required']);
  }
  // 鍵の人のアイコンは、表が無くても 403（R-noah-eye-25）。一緒に送った名前も入らない。
  w.as(null);
  assert.deepEqual(await w.post({ action: 'publish', ops: mixed('k') }, key), { status: 403, body: { error: 'forbidden', field: 'icon' } });
  assert.equal(w.count('noah_eye_ops'), 1);
  // 鍵の上限は、アイコンの表が無くても守る。
  const more = Array.from({ length: EYE_KEY_RATE.perWindow }, (_, i) => rename({ clientId: 'm' + i, key: 'card:m' + i }));
  assert.equal((await w.post({ action: 'publish', ops: more }, key)).body.inserted, more.length);
  assert.equal((await w.post({ action: 'publish', ops: [rename({ clientId: 'over' })] }, key)).status, 429);
  assert.equal(w.count('noah_eye_ops'), 1 + EYE_KEY_RATE.perWindow);
});

void test('0105 がある時は、両方入り、断った数の項目は付かない', async t => {
  const done = await world(t).post({ action: 'publish', ops: [icon(), rename()] });
  assert.equal(done.body.inserted, 2); assert.equal('iconsRefused' in done.body, false);
});

void test('鍵が card: だけのアイコンは、黙って捨てずに断る', async t => {
  assert.equal(eyePublishInput(icon({ key: 'card:' }), EYE_OWNER_TYPES), 'key'); assert.equal(eyePublishInput(icon({ key: 'card:' }), EYE_KEY_TYPES), 'type');
  const w = world(t);
  assert.deepEqual(await w.post({ action: 'publish', ops: [icon({ key: 'card:' })] }), { status: 400, body: { error: 'invalid', field: 'key' } });
  assert.equal((await w.post({ action: 'publish', ops: [icon({ key: 'card:a' })] })).body.inserted, 1);
});
