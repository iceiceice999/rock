import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinTickSize, NOAH_BUNSHIN_INTAKE as INTAKE } from '../lib/noah-bunshin-intake.ts';
import { NOAH_BUNSHIN_CONSENT_VERSION, NOAH_BUNSHIN_LIMITS } from '../lib/noah-bunshin.ts';
import { bunshinWorld, NOW } from './fixtures/noah/bunshin.mjs';

const minute = 60_000;
const quote = '見出しは短い方にする';
const reply = () => ({ statements: [{ line: 1, quote, kind: 'decision' }] });
const wait = () => new Promise((resolve) => { setTimeout(resolve, 2); });
const world = (t, respond = reply) => bunshinWorld(t, { dailyModelCalls: 10_000, replies: Array.from({ length: 1_200 }, () => respond) });

/** 待ちの列を直接作る。received は NOW からのずれ。 */
async function queue(w, owner, count, received) {
  w.sql.prepare(`INSERT OR IGNORE INTO noah_bunshin_owners(owner_id,state,consent_version,consented_at,last_seen_at,created_at,updated_at)
    VALUES (?,'on',?,?,?,?,?)`).run(owner, NOAH_BUNSHIN_CONSENT_VERSION, NOW, NOW, NOW, NOW);
  for (let n = 0; n < count; n++) {
    const id = crypto.randomUUID();
    const body = await w.cipher.seal(owner, 'source:' + id, { lines: [{ n: 1, speaker: 'owner', text: quote }], typed: null });
    w.sql.prepare(`INSERT INTO noah_bunshin_sources(id,owner_id,kind,body_cipher,body_sha256,consent,recorded_at,received_at,state)
      VALUES (?,?,'transcript',?,?,1,?,?,'pending')`).run(id, owner, body, (id + id).replaceAll('-', '').slice(0, 64), NOW, NOW + received + n);
  }
}
const left = (w) => w.rows('sources').filter(({ state }) => state === 'pending').length;
const doneOwners = (w) => new Set(w.rows('sources').filter(({ state }) => state === 'done').map(({ owner_id }) => owner_id));
const attemptsOf = (w) => w.rows('sources').reduce((sum, { attempts }) => sum + attempts, 0);

void test('the tick size grows with the queue between 5 and 50, and 100 waiting meet the five-minute target', () => {
  assert.deepEqual([0, 1, 10, 11, 60, 100, 1_000].map(bunshinTickSize), [5, 5, 5, 6, 30, 50, 50]);
  let waiting = 100;
  for (let tick = 0; tick < NOAH_BUNSHIN_LIMITS.lagP95Ms / minute; tick++) waiting -= Math.min(waiting, bunshinTickSize(waiting));
  assert.ok(waiting <= 5, `${waiting} left`);
});

// 上限 50（候補）では 1,000 人に 20 回以上かかる。「95% が 5 分以内」（候補）には、1 回に 190 件が要る。
void test('one source each from 1,000 owners drains, compared and usable, within 24 ticks', async (t) => {
  const w = world(t);
  for (let n = 0; n < 1_000; n++) await queue(w, 'owner-' + n, 1, n);
  const sizes = [];
  while (left(w) && sizes.length < 24) {
    w.advance(minute);
    sizes.push((await w.service.tick()).processed);
  }
  assert.equal(left(w), 0);
  assert.deepEqual(sizes, [...Array(19).fill(50), 25, 13, 6, 5, 1]);
  assert.equal(doneOwners(w).size, 1_000);
  assert.equal(w.prompts.length, 1_000);
  assert.equal(w.rows('statements').filter(({ state }) => state === 'active').length, 1_000);
});

void test('an owner with 50 sources takes one turn per round, within and across ticks', async (t) => {
  const w = world(t);
  await queue(w, 'heavy', 50, 0);
  for (let n = 0; n < 4; n++) await queue(w, 'light-' + n, 1, 1_000 + n);
  w.advance(minute);
  await w.service.tick();
  assert.equal(doneOwners(w).size, 5, 'the first tick reaches every owner');

  const many = world(t);
  for (let n = 0; n < 60; n++) await queue(many, 'heavy-' + n, 5, n * 10);
  await queue(many, 'late', 1, 10_000);
  many.advance(minute);
  await many.service.tick();
  assert.equal(doneOwners(many).size, 50);
  many.advance(minute);
  await many.service.tick();
  assert.equal(doneOwners(many).size, 61, 'owners who already had a turn do not go ahead of those still waiting');
});

void test('overlapping ticks never process one source twice', async (t) => {
  const w = world(t, async () => { await wait(); return reply(); });
  for (let n = 0; n < 20; n++) await queue(w, 'owner-' + n, 1, n);
  w.advance(minute);
  const results = await Promise.all([w.service.tick(), w.service.tick()]);
  assert.equal(results.reduce((sum, { processed }) => sum + processed, 0), 10);
  assert.equal(w.prompts.length, 10);
  assert.equal(w.rows('statements').length, 10);
  assert.equal(attemptsOf(w), 0);
});

void test('a claim left by a cut-off tick blocks others until its deadline, then the source is taken again', async (t) => {
  const w = world(t);
  await queue(w, 'owner', 1, 0);
  const [{ id }] = w.rows('sources');
  w.sql.prepare('INSERT INTO noah_bunshin_source_claims(source_id,claim_until,claimed_at) VALUES (?,?,?)').run(id, NOW + INTAKE.claimMs, NOW);
  w.advance(INTAKE.claimMs - 1);
  assert.deepEqual(await w.service.tick(), { processed: 0 });
  assert.equal(w.prompts.length, 0);
  w.advance(1);
  assert.deepEqual(await w.service.tick(), { processed: 1 });
  assert.equal(w.prompts.length, 1);
});

void test('a slow model stops new work before the caller times out, and the next tick continues', async (t) => {
  const w = world(t, () => { w.advance(30_000); return reply(); });
  for (let n = 0; n < 10; n++) await queue(w, 'owner-' + n, 1, n);
  w.advance(minute);
  assert.deepEqual(await w.service.tick(), { processed: 3 });
  assert.equal(w.rows('source_claims').length, 3);
  assert.deepEqual(await w.service.tick(), { processed: 3 });
  assert.equal(left(w), 4);
});
