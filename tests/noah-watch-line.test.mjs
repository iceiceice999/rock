// 見張りと見守りの線（R-noah-safety-watch-03）。知らせてよいのは、本人が選んで同意した相手だけ。中身は、種類と時刻だけ。
// 見守り（作業の W-noah-safety-watch-5）を作る時は、ここに同じ形の試験を足す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './fixtures/noah/sns.mjs';
import { guardNotices } from '../lib/noah-scam-guard.ts';
import { createScamGuardApi } from '../lib/noah-scam-guard-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

// 決まった表。項目を増やす時は、審議の記録（R-noah-safety-watch-04・03）を先に直す。
const LATEST = ['at', 'earlier', 'kind', 'seen'];
const EARLIER = ['at', 'kind'];
const PAIR = ['active', 'expires', 'key', 'label', 'lastPush', 'latest'];
const SHOWN = ['active', 'check', 'expired', 'expires', 'id', 'key', 'latest'];
const KINDS = ['advance', 'collection', 'control', 'credentials', 'family', 'help', 'impersonation', 'investment', 'invoice', 'phishing', 'prepaid', 'pressure', 'refund', 'romance', 'sent', 'test', 'threat'];

const origin = 'https://noah.test';
const names = value => Object.keys(value).sort();
function world(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs (id TEXT PRIMARY KEY, user_id TEXT, payload TEXT, revision INTEGER, updated_at TEXT)');
  const calls = [];
  const api = createScamGuardApi({
    db: d1(sql).db, now: () => Date.UTC(2026, 11, 25),
    authenticate: async request => request.headers.get('actor'),
    notify: async (...args) => { calls.push(args); return true; },
  });
  async function send(user, body) {
    const response = await api(new Request(origin + '/api/noah/scam-guard', {
      method: body ? 'POST' : 'GET', headers: { actor: user, origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(user) },
      body: body && JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json() };
  }
  async function invite() {
    const { body: { code } } = await send('member');
    assert.equal((await send('guardian', { action: 'invite', label: '家族', code })).status, 201);
    return (await send('guardian')).body.watching[0];
  }
  const stored = () => sql.prepare('SELECT payload FROM work_jobs').all().map(row => JSON.parse(row.payload).noahAutomation.value);
  return { send, invite, stored, calls };
}

void test('連絡の中身は、決まった項目だけ。通知には、相手と中身の無い番号だけを渡す', async t => {
  const { send, invite, stored, calls } = world(t);
  assert.deepEqual(names(guardNotices), KINDS);
  const pair = await invite();
  await send('member', { action: 'accept', key: pair.key, check: pair.check });
  await send('member', { action: 'alert', key: pair.key, kind: 'sent' });
  const answer = await send('member', { action: 'alert', key: pair.key, kind: 'help' });
  assert.deepEqual(names(answer.body), ['push', 'recorded']);
  const [value] = stored();
  assert.deepEqual(names(value), PAIR);
  const guardian = (await send('guardian')).body.watching[0], member = (await send('member')).body.received;
  assert.deepEqual(names(guardian), [...SHOWN, 'label'].sort());
  assert.deepEqual(names(member), SHOWN);
  for (const { latest } of [value, guardian, member]) {
    assert.deepEqual(names(latest), LATEST);
    assert.equal(latest.earlier.length, 1);
    for (const item of latest.earlier) assert.deepEqual(names(item), EARLIER);
    for (const item of [latest, ...latest.earlier]) {
      assert.ok(KINDS.includes(item.kind));
      assert.equal(typeof item.at, 'number');
    }
  }
  assert.ok(calls.length >= 1);
  for (const args of calls) {
    assert.equal(args.length, 2);
    assert.equal(args[0], 'guardian');
    assert.match(args[1], /^guard-[a-f0-9-]{36}$/);
  }
});

void test('送り先や居場所などを外から足した連絡は、400 で断り、記録も通知もしない', async t => {
  const { send, invite, stored, calls } = world(t);
  const pair = await invite();
  await send('member', { action: 'accept', key: pair.key, check: pair.check });
  for (const extra of ['to', 'guardian', 'user', 'userId', 'owner', 'email', 'phone', 'endpoint', 'url', 'agency', 'location', 'text', 'id', 'pin', 'password', 'fingerprint']) {
    const result = await send('member', { action: 'alert', key: pair.key, kind: 'phishing', [extra]: 'someone-else' });
    assert.equal(result.status, 400, extra);
  }
  assert.equal(stored()[0].latest, null);
  assert.equal(calls.length, 0);
});

void test('同意の無い組と、解除した組への通知は 0 件（どちらから解除しても同じ）', async t => {
  const { send, invite, stored, calls } = world(t);
  for (const leave of ['member', 'guardian']) {
    const pair = await invite(), alert = { action: 'alert', key: pair.key, kind: 'phishing' };
    assert.equal((await send('member', alert)).status, 409);
    await send('member', { action: 'accept', key: pair.key, check: pair.check });
    const stop = leave === 'member' ? { action: 'leave', key: pair.key } : { action: 'remove', id: pair.id, key: pair.key };
    assert.equal((await send(leave, stop)).status, 200);
    assert.equal((await send('member', alert)).status, 404);
    assert.deepEqual(stored(), []);
  }
  assert.equal(calls.length, 0);
});

// 受入の条件 5・7。見守りの作業票ができるまで、動きの記録を受け取る入口と切り替えを置かない。作らない 4 つの表と入口も置かない。
void test('動きの記録を受け取る入口と、作らない 4 つ（居場所の履歴・生体での特定・思想の分類・公的機関への自動の知らせ）の表と入口が 0 件', () => {
  const root = new URL('../', import.meta.url);
  const routes = readdirSync(new URL('app/api/', root), { recursive: true }).map(String);
  assert.ok(routes.length > 100);
  const motion = /(?:^|[\\/])(?:home-watch|mimamori|motion|watch-over)(?:[\\/]|$)/i;
  const line = /location[-_]?histor|whereabouts|geo[-_]?track|biometric|face[-_]?(?:id|match|recogn)|ideolog|political|police|law[-_]?enforcement|agency[-_]?report/i;
  assert.deepEqual(routes.filter(path => motion.test(path) || line.test(path)), []);
  const schema = readFileSync(new URL('db/schema.ts', root), 'utf8');
  const tables = [...schema.matchAll(/sqliteTable\(\s*'([^']+)'/g)].map(match => match[1]);
  assert.ok(tables.length > 100);
  assert.deepEqual(tables.filter(name => line.test(name) || /home_watch|mimamori|motion/i.test(name)), []);
  // migration と作業票にも、作らない 4 つの名前が無い（今ある「計算の見張り」などの別の物は、名前が当たらない）。
  for (const dir of ['drizzle/', 'drizzle-main/']) {
    for (const file of readdirSync(new URL(dir, root)).filter(name => name.endsWith('.sql'))) {
      const made = [...readFileSync(new URL(dir + file, root), 'utf8').matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+[`"]?(\w+)/gi)].map(match => match[1]);
      assert.deepEqual(made.filter(name => line.test(name) || /home_watch|mimamori|motion/i.test(name)), [], file);
    }
  }
  assert.deepEqual(readdirSync(new URL('codex/tasks/', root)).filter(name => line.test(name) || /home-watch|mimamori/i.test(name)), []);
  // 見守りの切り替え（既定: 閉）は、作業票ができた時に足す。それまで、連絡の入口と画面は読まない。
  for (const file of ['lib/noah-scam-guard-api.ts', 'lib/noah-scam-guard.ts', 'app/api/noah/scam-guard/route.ts', 'components/noah-scam-guard.tsx']) {
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /NOAH_HOME_WATCH/);
  }
});

// 受入の条件（R-noah-safety-watch-06）。鍵の指紋（公開鍵の sha256）は生体の値ではないので、名前を分けて見る。
void test('会社の表と migration に、指紋などの生体の値を入れる列が 0 件', () => {
  const root = new URL('../', import.meta.url);
  const bio = /biometr|face_?(?:id|print|vector|embedding|template|descriptor)|voice_?print|iris_?(?:scan|code|template)|palm_?(?:print|vein)|finger_?print_?(?:image|template|scan|minutiae)|finger_?(?:scan|image)/i;
  for (const name of ['biometric_hash', 'face_embedding', 'voiceprint', 'fingerprint_template']) assert.match(name, bio);
  assert.doesNotMatch('idx_esim_device_gateway_key_fingerprint', bio);
  const files = ['db/schema.ts', ...['drizzle/', 'drizzle-main/'].flatMap(dir => readdirSync(new URL(dir, root)).filter(name => name.endsWith('.sql')).map(name => dir + name))];
  assert.ok(files.length > 50);
  for (const file of files) {
    const words = readFileSync(new URL(file, root), 'utf8').match(/\w+/g) ?? [];
    assert.deepEqual([...new Set(words)].filter(word => bio.test(word)), [], file);
  }
});

// 受入の条件（R-noah-safety-watch-05）。決まっていない行がある間は、提供の入口と表を置かない。
void test('公的な機関への協力: 6 つの手順の状態が書いてあり、決まっていない行がある間は、提供の入口と表が 0 件', () => {
  const root = new URL('../', import.meta.url);
  const text = readFileSync(new URL('docs/structure/03-esim.md', root), 'utf8');
  const part = text.slice(text.indexOf('### 9.1 協力の手順'), text.indexOf('## 10. 後続実装の受入条件'));
  const cells = line => line.split('|').slice(1, -1).map(cell => cell.trim());
  const rows = part.split('\n').filter(line => /^\| [1-6]\. /.test(line)).map(cells);
  assert.deepEqual(rows.map(row => row[0][0]), ['1', '2', '3', '4', '5', '6']);
  for (const row of rows) {
    assert.ok(['決まっている', 'まだ決まっていない'].includes(row[1]), row[0]);
    // 残っている部分がある行を、「決まっている」と書かない。
    assert.equal(row[1] === '決まっている', row[3] === '無し', row[0]);
  }
  const fields = part.slice(part.indexOf('#### 記録の欄'), part.indexOf('#### 渡せない物')).split('\n').filter(line => line.startsWith('| ')).map(line => cells(line)[0]);
  for (const field of ['求めの番号', '判断した人', '根拠', '渡した先', '渡した項目', '日時']) assert.ok(fields.includes(field), field);
  if (rows.every(row => row[1] === '決まっている')) return;
  assert.match(part.slice(0, part.indexOf('####')), /1 つでも残っている間は、提供の手続きを始めない/);
  const give = /disclos|subpoena|warrant|law[-_]?enforce|agency[-_]?(?:report|request)|authority[-_]?request|police/i;
  const routes = readdirSync(new URL('app/api/', root), { recursive: true }).map(String);
  assert.ok(routes.length > 100);
  assert.deepEqual(routes.filter(path => give.test(path)), []);
  const tables = [...readFileSync(new URL('db/schema.ts', root), 'utf8').matchAll(/sqliteTable\(\s*'([^']+)'/g)].map(match => match[1]);
  assert.ok(tables.length > 100);
  assert.deepEqual(tables.filter(name => give.test(name)), []);
});
