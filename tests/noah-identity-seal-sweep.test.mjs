// 封の、期限の知らせと自動の掃除（W-noah-registration-agent-1 の (e)）。D1 の代わりに node:sqlite、R2 の代わりに Map。
// 知らせは本物の口（lib/noah-push.ts）と、送り先の偽物で数える。外へは 1 件も送らない。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { d1 } from './fixtures/noah/sns.mjs';
import * as sealFormat from '../lib/noah-identity-seal.ts';
import * as sealSign from '../lib/noah-identity-sign.ts';
import { sealExpiresSoon } from '../lib/noah-identity-seal-expiry.ts';
import { createNoahIdentitySealStore } from '../lib/noah-identity-seal-store.ts';
import { createNoahIdentitySealSweep, NOAH_SEAL_NOTICE_GAP_MS, NOAH_SEAL_SWEEP_BATCH, noahIdentitySealSweepFrom, noahSealNoticeSource } from '../lib/noah-identity-seal-sweep.ts';
import { createNoahPush } from '../lib/noah-push.ts';
import { sha256Hex } from '../lib/noah-connect-requirements.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 1, 3);
const date = (ms) => new Date(ms).toISOString().slice(0, 10);

function memoryBucket() {
  const records = new Map(), deletes = []; let etag = 0;
  const bucket = {
    records, deletes, broken: () => false,
    async get(key) { const o = records.get(key); return o ? { size: o.bytes.length, etag: o.etag, text: async () => new TextDecoder().decode(o.bytes), arrayBuffer: async () => o.bytes.slice().buffer } : null; },
    async put(key, data, options = {}) {
      const old = records.get(key);
      if (options.onlyIf?.etagMatches && old?.etag !== options.onlyIf.etagMatches) return null;
      if (options.onlyIf?.etagDoesNotMatch && old) return null;
      const o = { bytes: typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data), etag: String(++etag) }; records.set(key, o); return o;
    },
    async delete(key) { deletes.push(key); await new Promise((resolve) => setImmediate(resolve)); if (bucket.broken(key)) throw Error('r2 down'); records.delete(key); },
  };
  return bucket;
}
async function fixture(t, { mandates = true, reply = () => 201 } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(read('drizzle/0096_noah_identity_seals.sql'));
  if (mandates) sql.exec(read('drizzle/0094_noah_hands.sql'));
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { db } = d1(sql), bucket = memoryBucket(), logs = [], hits = [];
  let at = START;
  const now = () => at;
  const store = createNoahIdentitySealStore({ bucket, db, keys: [{ kid: 'k1', jwk: {}, addedOn: '2027-01-01' }], now });
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const push = createNoahPush({
    db, now, enabled: true, authenticate: async () => '',
    config: { publicKey: 'A'.repeat(87), privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey), subject: 'mailto:a@b.c' },
    secrets: { available: true, load: async (owner) => ({ account: { state: 'ready', credential: `https://web.push.apple.com/${owner}` } }) },
    fetcher: async (url, init) => { hits.push({ url, body: init.body, headers: JSON.stringify(init.headers) }); await new Promise((resolve) => setTimeout(resolve, 1)); return new Response(null, { status: reply(hits.length) }); },
  });
  const make = (extra = {}) => createNoahIdentitySealSweep({ db, store, now, log: (line) => logs.push(line), notify: (owner, source, retry) => push.notifyWithRetry(owner, source, retry), ...extra });
  const sweep = make();
  /** 預け終わった封と同じ物を、直接置く（封筒の中の形は、この試験では見ない）。 */
  async function deposit(owner, expiresOn) {
    const id = randomUUID(), place = `noah-seal/v1/${await sha256Hex(owner)}/${id}`;
    for (const name of ['envelope.json', 'consent.json', 'part-number']) await bucket.put(`${place}/${name}`, `sealed:${name}`);
    sql.prepare("INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES (?,?,'k1','passport','JP',48,?,?)").run(id, owner, expiresOn, at);
    return id;
  }
  let n = 0;
  const mandate = (owner, { level = 'document', agreedAt = at, expiresAt = at + 30 * DAY, revokedAt = null, agentId = randomUUID() } = {}) => {
    sql.prepare(`INSERT INTO noah_mandates(id,owner_id,agent_id,design_digest,hands,level,destinations,future,sends_per_day,signups_per_month,mode,acks,text_version,agreed_at,expires_at,revoked_at)
      VALUES (?,?,?,?,'[]',?,'[]','ask',1,1,'auto','[]','t',?,?,?)`).run(randomUUID(), owner, agentId, 'a'.repeat(64), level, agreedAt, expiresAt, revokedAt);
    return agentId;
  };
  const device = (owner) => push.devices.create(owner, push.devices.record(`d${(n += 1)}`, { slot: 's', state: 'enabled', since: 0 }, '画面外通知'), 5);
  const row = (id) => sql.prepare('SELECT * FROM noah_identity_seals WHERE id=?').get(id);
  return {
    sql, db, bucket, store, push, hits, logs, sweep, make, deposit, mandate, device, row, tick: () => sweep.tick(),
    alive: (id) => row(id)?.deleted_at === null, objects: (id) => [...bucket.records.keys()].filter((key) => key.includes(id)).length,
    goto: (ms) => { at = ms; }, now,
  };
}

void test('30 日前の知らせは、期限ごとに 1 回。2 回・同時に 3 つ・8 日の片付けの後でも 1 回', async (t) => {
  const f = await fixture(t);
  await f.device('alice');
  const id = await f.deposit('alice', date(START + 40 * DAY));
  f.goto(START + 9 * DAY);
  assert.equal((await f.tick()).notified, 0, '31 日前は、まだ');
  f.goto(START + 10 * DAY);
  await Promise.all([f.tick(), f.tick(), f.tick()]);
  await f.tick();
  assert.equal(f.hits.length, 1);
  for (let day = 11; day <= 40; day += 1) { f.goto(START + day * DAY); await f.push.tick(); await f.tick(); }
  assert.equal(f.hits.length, 1, '期限の日まで、毎日動かしても増えない');
  assert.ok(f.alive(id), '期限の日の間は残る');
  // 別の期限の封には、別の 1 回。
  const other = await f.deposit('alice', date(START + 60 * DAY));
  await f.tick(); await f.tick();
  assert.equal(f.hits.length, 2);
  assert.notEqual(noahSealNoticeSource(id), noahSealNoticeSource(other));
});

void test('知らせ: 断られた時だけ間を空けて送り直す。端末が無い人・閉じた口では、済みにしない', async (t) => {
  const f = await fixture(t, { reply: (count) => (count === 1 ? 503 : 201) });
  await f.deposit('alice', date(START + 5 * DAY));
  assert.equal((await f.tick()).notified, 0);
  await f.device('alice');
  assert.equal((await f.make({ notify: async () => 'closed' }).tick()).notified, 0);
  await f.tick(); await f.tick();
  assert.equal(f.hits.length, 1);
  f.goto(START + NOAH_SEAL_NOTICE_GAP_MS);
  await f.tick(); await f.tick();
  assert.equal(f.hits.length, 2);
});

void test('期限切れの封だけが消える。R2 の物は消え、行と渡した記録は残る。期限の前の封が消えた数は 0', async (t) => {
  const f = await fixture(t);
  const old = await f.deposit('alice', date(START + 1 * DAY)), keep = await f.deposit('alice', date(START + 400 * DAY)), bob = await f.deposit('bob', date(START + 2 * DAY));
  assert.equal(await f.store.handovers.start({ id: randomUUID(), ownerId: 'alice', sealId: old, destination: 'shop', revision: 1, fields: ['number'] }), true);
  const kept = f.objects(keep);
  f.goto(START + 1 * DAY);
  assert.equal((await f.tick()).expired, 0);
  f.goto(START + 2 * DAY);
  assert.equal((await f.tick()).expired, 1);
  assert.equal(f.objects(old), 0);
  assert.equal(f.row(old).deleted_at, START + 2 * DAY);
  assert.ok(f.alive(keep) && f.alive(bob));
  assert.equal(f.objects(keep), kept);
  assert.equal((await f.store.handovers.recent('alice')).length, 1);
  assert.equal((await f.tick()).expired, 0);
  assert.equal(f.row(old).deleted_at, START + 2 * DAY);
});

void test('委任: 切れて 89 日は残り、90 日で消える（期限が来た時も、本人が止めた時も）', async (t) => {
  for (const { name, input, end } of [
    { name: '期限', input: { expiresAt: START + 30 * DAY }, end: START + 30 * DAY },
    { name: '止めた', input: { expiresAt: START + 300 * DAY, revokedAt: START + 10 * DAY }, end: START + 10 * DAY },
    { name: '期限の後に止めた', input: { expiresAt: START + 30 * DAY, revokedAt: START + 80 * DAY }, end: START + 30 * DAY },
  ]) {
    const f = await fixture(t);
    const id = await f.deposit('alice', date(START + 900 * DAY)), other = await f.deposit('bob', date(START + 900 * DAY));
    f.mandate('alice', input);
    f.goto(end + 89 * DAY); await f.tick();
    assert.ok(f.alive(id), `${name}: 89 日`);
    f.goto(end + 90 * DAY - 1); await f.tick();
    assert.ok(f.alive(id), `${name}: 90 日の直前`);
    f.goto(end + 90 * DAY);
    assert.equal((await f.tick()).delegation, 1, name);
    assert.equal(f.objects(id), 0);
    assert.ok(f.alive(other), `${name}: 委任状を出した事が無い本人の封は残る`);
  }
});

void test('委任: 別の委任状が生きている・切れて 90 日たっていない・後から預けた・段が違う時は残る', async (t) => {
  const f = await fixture(t);
  const at = START + 200 * DAY;
  const seal = {};
  for (const owner of ['live', 'recent', 'contact', 'gone']) seal[owner] = await f.deposit(owner, date(START + 900 * DAY));
  for (const owner of ['live', 'recent', 'gone', 'later']) f.mandate(owner);
  f.mandate('live', { expiresAt: START + 500 * DAY });
  f.mandate('recent', { expiresAt: at - 10 * DAY });
  f.mandate('contact', { level: 'contact' });
  f.mandate('gone', { level: 'contact', expiresAt: START + 500 * DAY });
  f.goto(START + 100 * DAY);
  seal.later = await f.deposit('later', date(START + 900 * DAY));
  f.goto(at);
  assert.equal((await f.tick()).delegation, 1);
  assert.deepEqual(Object.keys(seal).filter((owner) => !f.alive(seal[owner])), ['gone']);
});

void test('委任: 選んだ後、消す直前に委任し直した封は、消さない', async (t) => {
  const f = await fixture(t);
  const id = await f.deposit('alice', date(START + 900 * DAY));
  f.mandate('alice');
  f.goto(START + 200 * DAY);
  let picked = false;
  const db = { prepare(query) {
    const statement = f.db.prepare(query);
    if (!/^SELECT s\.id.*noah_mandates/su.test(query)) return statement;
    return { bind: (...args) => ({ all: async () => { const rows = await statement.bind(...args).all(); picked = rows.results.length === 1; f.mandate('alice'); return rows; } }) };
  } };
  assert.equal((await f.make({ db }).tick()).delegation, 0);
  assert.ok(picked);
  assert.ok(f.alive(id));
  assert.ok(f.objects(id) > 0);
});

void test('同時に 3 つ動かしても、消すのは 1 回', async (t) => {
  const f = await fixture(t);
  const ids = [await f.deposit('alice', date(START + DAY)), await f.deposit('bob', date(START + 900 * DAY))];
  f.mandate('bob');
  f.goto(START + 200 * DAY);
  const results = await Promise.all([f.tick(), f.tick(), f.tick()]);
  assert.equal(results.reduce((sum, r) => sum + r.expired, 0), 1);
  assert.equal(results.reduce((sum, r) => sum + r.delegation, 0), 1);
  assert.equal(results.reduce((sum, r) => sum + r.failed, 0), 0);
  assert.ok(ids.every((id) => !f.alive(id) && f.objects(id) === 0));
});

void test('R2 で失敗した封は、生きたまま残り、次の回に消える。ほかの封は止まらない', async (t) => {
  const f = await fixture(t);
  const bad = await f.deposit('alice', date(START + DAY)), good = await f.deposit('bob', date(START + DAY));
  f.goto(START + 3 * DAY);
  f.bucket.broken = (key) => key.includes(bad) && key.endsWith('part-number');
  const first = await f.tick();
  assert.deepEqual([first.expired, first.failed], [1, 1]);
  assert.ok(f.alive(bad) && !f.alive(good));
  assert.equal(await f.store.sealedFor('alice', bad), null, '途中の封は、だれにも渡さない');
  f.bucket.broken = () => false;
  assert.equal((await f.tick()).expired, 1);
  assert.ok(!f.alive(bad));
  assert.equal(f.objects(bad), 0);
});

void test('1 回の合図で消す数と時間に上限がある。残りは次の合図で消える', async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < NOAH_SEAL_SWEEP_BATCH + 3; i += 1) await f.deposit(`u${i}`, date(START + DAY));
  f.goto(START + 3 * DAY);
  let time = 0;
  assert.ok((await f.make({ clock: () => (time += 5_000) }).tick()).expired < 5, '時間の上限');
  const counts = [];
  for (let i = 0; i < 3; i += 1) counts.push((await f.tick()).expired);
  assert.equal(counts[0], NOAH_SEAL_SWEEP_BATCH);
  assert.equal(counts[2], 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_identity_seals WHERE deleted_at IS NULL').get().n, 0);
});

void test('設定が閉じている時・置き場所が無い時は、D1 にも R2 にも知らせにも触らない', async (t) => {
  let opened = 0;
  assert.deepEqual(await noahIdentitySealSweepFrom(false, () => { opened += 1; throw Error('opened'); }).tick(), { disabled: true });
  assert.equal(opened, 0);
  const touched = () => { throw Error('touched'); };
  const deps = { db: { prepare: touched }, now: touched, notify: touched };
  assert.deepEqual(await noahIdentitySealSweepFrom(true, () => ({ ...deps, store: { available: false, expire: touched } })).tick(), { disabled: true });
  const f = await fixture(t);
  const id = await f.deposit('alice', date(START + DAY));
  f.goto(START + 3 * DAY);
  const from = (enabled) => noahIdentitySealSweepFrom(enabled, () => ({ db: f.db, store: f.store, now: f.now, notify: async () => 'closed', log: () => {} }));
  await from(false).tick();
  assert.ok(f.alive(id));
  assert.equal((await from(true).tick()).expired, 1);
});

void test('委任状の表がまだ無い時も、期限切れの掃除と知らせは動き、委任での削除は何も消さない', async (t) => {
  const f = await fixture(t, { mandates: false });
  await f.device('bob');
  const old = await f.deposit('alice', date(START + DAY)), soon = await f.deposit('bob', date(START + 20 * DAY));
  f.goto(START + 3 * DAY);
  assert.deepEqual(await f.tick(), { expired: 1, delegation: 0, failed: 0, notified: 1 });
  assert.ok(!f.alive(old) && f.alive(soon));
});

void test('知らせ・記録・ログに、預けた物の中身・種類・国・期限が 0。ログには本人も封の ID も出ない', async (t) => {
  const f = await fixture(t);
  await f.device('alice');
  const soonOn = date(START + 20 * DAY);
  const id = await f.deposit('alice', soonOn);
  await f.deposit('bob', date(START + DAY));
  f.goto(START + 3 * DAY);
  await f.tick();
  assert.equal(f.hits.length, 1);
  assert.equal(f.hits[0].body, undefined, '中身の無い合図');
  const notices = JSON.stringify(f.sql.prepare("SELECT payload FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='notice'").all());
  assert.match(notices, new RegExp(noahSealNoticeSource(id), 'u'));
  const written = [JSON.stringify(f.hits), notices, JSON.stringify(f.logs)].join('\n');
  for (const value of ['sealed:', 'passport', 'JP', soonOn]) assert.ok(!written.includes(value), value);
  assert.ok(f.logs.length > 0);
  for (const value of ['alice', 'bob', id]) assert.ok(!JSON.stringify(f.logs).includes(value), value);
});

void test('一覧の 1 行は、期限の 30 日前から期限の日まで', () => {
  const on = date(START + 30 * DAY);
  assert.equal(sealExpiresSoon(on, START - DAY), false);
  assert.equal(sealExpiresSoon(on, START), true);
  assert.equal(sealExpiresSoon(on, START + 30 * DAY), true);
  assert.equal(sealExpiresSoon(on, START + 31 * DAY), false);
});

void test('画面: 期限が近い封にだけ、1 行が出る', async () => {
  const words = '期限が近づいています。期限が過ぎると、預けた番号は自動で消えます。';
  const shown = async (...expires) => {
    const seals = expires.map((ms, i) => ({ id: `s${i}`, kind: 'passport', country: 'JP', expiresOn: date(ms), createdAt: START - DAY }));
    const ui = screen({ now: START, modules: { '@/lib/noah-identity-seal': sealFormat, '@/lib/noah-identity-sign': sealSign }, fetch: async () => ({ body: { available: true, ownerScope: 'x', keys: [{ kid: 'k1', jwk: {} }], consentVersion: 'v', seals, handovers: [] } }) });
    const page = ui.mount('components/noah-identity-seal.tsx'); await page.flush();
    return page.text().split(words).length - 1;
  };
  assert.equal(await shown(START + 10 * DAY, START + 300 * DAY), 1);
  assert.equal(await shown(START + 31 * DAY), 0);
});

void test('組み立て: 毎分の合図から呼び、設定 NOAH_IDENTITY_SEAL で閉じる。行を消す文は書かない', () => {
  assert.match(read('app/api/noah/automation/tick/route.ts'), /async \(\) => \{ await noahIdentitySealSweep\(\)\.tick\(\); \}\)\.catch\(\(\) => null\);/u);
  assert.match(read('lib/noah-identity-seal-server.ts'), /noahIdentitySealSweepFrom\(noahIdentitySealEnabled\(\)/u);
  for (const file of ['lib/noah-identity-seal-sweep.ts', 'lib/noah-identity-seal-store.ts']) assert.doesNotMatch(read(file), /DELETE\s+FROM/iu, file);
});
