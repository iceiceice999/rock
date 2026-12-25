// 投函口の箱の、期限の知らせ・期限切れの掃除・委任状が切れて 90 日での削除（R-noah-registration-agent-10 の (3)、W-noah-registration-agent-1 の (e)）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahIdentitySealKeeper, NOAH_SEAL_KEEP_BATCH, noahSealNoticeSource } from '../lib/noah-identity-seal-keep.ts';
import { NOAH_SEAL_OBJECTS, noahSealRoot } from '../lib/noah-identity-seal-store.ts';

const DAY = 86_400_000, NOW = Date.parse('2026-12-25T03:00:00Z');
const date = (days) => new Date(NOW + days * DAY).toISOString().slice(0, 10);
const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', '');

async function world(t, { mandates = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(ddl('0096_noah_identity_seals.sql')); sql.exec(ddl('0103_noah_registration_agent.sql')); sql.exec(ddl('0103_noah_registration_agent.sql'));
  if (mandates) sql.exec(ddl('0094_noah_hands.sql'));
  const objects = new Set(), sent = [], fail = { delete: 0 };
  let clock = NOW, push = 'done';
  const pushed = new Set();
  const keeper = () => createNoahIdentitySealKeeper({
    db: d1(sql).db, now: () => clock,
    bucket: { delete: async (key) => { if (fail.delete > 0) { fail.delete -= 1; throw Error('R2'); } objects.delete(key); } },
    // 本物の知らせの口と同じく、同じ source の 2 回目は鳴らさずに done を返す。
    notify: async (owner, source) => { if (push === 'done' && !pushed.has(source)) { pushed.add(source); sent.push([owner, source]); } return push; },
  });
  const seal = async (id, owner, expires, created = -1) => {
    sql.prepare("INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES (?,?,'k1','passport','JP',48,?,?)").run(id, owner, date(expires), NOW + created * DAY);
    for (const name of NOAH_SEAL_OBJECTS) objects.add(`${await noahSealRoot(owner)}/${id}/${name}`);
  };
  let n = 0;
  const mandate = (owner, { agreed, expires, revoked = null }) => {
    const uuid = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    sql.prepare(`INSERT INTO noah_mandates(id,owner_id,agent_id,design_digest,hands,level,destinations,future,sends_per_day,signups_per_month,mode,text_version,agreed_at,expires_at,revoked_at)
      VALUES (?,?,?,?,'[]','document','[]','ask',1,1,'auto','v',?,?,?)`).run(uuid, owner, uuid, 'a'.repeat(64), NOW + agreed * DAY, NOW + expires * DAY, revoked === null ? null : NOW + revoked * DAY);
  };
  const live = () => sql.prepare('SELECT id FROM noah_identity_seals WHERE deleted_at IS NULL ORDER BY id').all().map(r => r.id);
  return { sql, keeper, seal, mandate, live, objects, sent, fail, at: (days) => { clock = NOW + days * DAY; }, setPush: (v) => { push = v; }, forget: () => pushed.clear() };
}

void test('期限の 30 日前に 1 回だけ知らせる。毎分・同時・8 日後（知らせの口の印が消えた後）でも増えない', async (t) => {
  const w = await world(t);
  await w.seal('far', 'alice', 31); await w.seal('soon', 'bob', 30);
  await Promise.all([w.keeper().tick(), w.keeper().tick()]); await w.keeper().tick();
  assert.deepEqual(w.sent, [['bob', noahSealNoticeSource('soon')]]);
  w.at(8); w.forget(); await w.keeper().tick();
  assert.deepEqual(w.sent.map(([owner]) => owner), ['bob', 'alice']);
  assert.doesNotMatch(JSON.stringify(w.sent), /passport|JP/, '知らせに、書類の種類も国も入れない');
});

void test('知らせの口が閉じている・断られた時は、印を付けない。開いた後に 1 回届く', async (t) => {
  const w = await world(t); await w.seal('soon', 'alice', 10);
  for (const state of ['closed', 'later']) { w.setPush(state); assert.equal((await w.keeper().tick()).notified, 0); }
  w.setPush('done'); assert.equal((await w.keeper().tick()).notified, 1);
  assert.equal((await w.keeper().tick()).notified, 0);
});

void test('期限切れの掃除: 期限の日までは残し、過ぎたら中身も消す。2 回・同時に動かしても、消した数は 1', async (t) => {
  const w = await world(t);
  await w.seal('today', 'alice', 0); await w.seal('over', 'bob', -1);
  const results = await Promise.all([w.keeper().tick(), w.keeper().tick()]);
  assert.equal(results.reduce((sum, r) => sum + r.removed, 0), 1);
  assert.deepEqual(w.live(), ['today']);
  assert.equal([...w.objects].filter(key => key.includes('/over/')).length, 0);
  assert.equal((await w.keeper().tick()).removed, 0);
});

void test('途中で失敗した封は、消した事にせず、次の回にもう一度消す。ほかの封は進む', async (t) => {
  const w = await world(t);
  await w.seal('a', 'alice', -2); await w.seal('b', 'bob', -1);
  w.fail.delete = 1;
  assert.deepEqual(await w.keeper().tick(), { removed: 1, failed: 1, notified: 0 });
  assert.deepEqual(w.live(), ['a']);
  assert.equal((await w.keeper().tick()).removed, 1);
  assert.equal(w.objects.size, 0);
});

void test('委任状が全部切れて 90 日で消す。生きている委任状がある人・出した事が無い人・切れた後に預けた物は残す', async (t) => {
  const w = await world(t);
  w.mandate('expired', { agreed: -200, expires: -91 }); w.mandate('revoked', { agreed: -200, expires: 100, revoked: -91 });
  w.mandate('recent', { agreed: -200, expires: -89 });
  w.mandate('live', { agreed: -200, expires: -91 }); w.mandate('live', { agreed: -10, expires: 100 });
  w.mandate('late', { agreed: -200, expires: -91 });
  for (const owner of ['expired', 'revoked', 'recent', 'live', 'never']) await w.seal(owner, owner, 400, -200);
  await w.seal('late', 'late', 400, -5);
  assert.equal((await w.keeper().tick()).removed, 2);
  assert.deepEqual(w.live(), ['late', 'live', 'never', 'recent']);
  w.at(2); assert.equal((await w.keeper().tick()).removed, 1);
  assert.deepEqual(w.live(), ['late', 'live', 'never']);
});

void test('千人でも、1 回の合図で進める数を限り、残りは次の合図で全部消える。表が無い時は、何もしない', async (t) => {
  const w = await world(t, { mandates: false });
  for (let i = 0; i < NOAH_SEAL_KEEP_BATCH * 2 + 1; i += 1) await w.seal(`s${i}`, `owner-${i}`, -1);
  assert.deepEqual([(await w.keeper().tick()).removed, (await w.keeper().tick()).removed, (await w.keeper().tick()).removed], [NOAH_SEAL_KEEP_BATCH, NOAH_SEAL_KEEP_BATCH, 1]);
  const empty = new DatabaseSync(':memory:'); t.after(() => empty.close());
  assert.deepEqual(await createNoahIdentitySealKeeper({ db: d1(empty).db, bucket: { delete: async () => { throw Error('unused'); } }, notify: async () => 'done' }).tick(), { removed: 0, failed: 0, notified: 0 });
});
