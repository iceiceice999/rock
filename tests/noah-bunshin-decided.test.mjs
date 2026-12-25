import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const statement = '一覧の見出しは短い方でいい';
const question = '見出しを短い方に直していい？';
const OPERATOR = 'bunshin-test-operator';

async function post(w, payload, status = 200) {
  const result = await w.post(payload);
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body;
}

async function prepare(w, { owner = true, gate = true, days = 3, kind = 'decision' } = {}) {
  const created = await post(w, { action: 'create', consent: true });
  if (owner) await post(w, { action: 'settings', answerDecided: true, revision: created.me.revision });
  const { inviteCode } = await post(w, { action: 'invite', label: '聞く相手' });
  w.as(OTHER);
  const { pairs: [{ id }] } = await post(w, { action: 'accept', code: inviteCode, label: '本人' });
  w.as(OWNER);
  await post(w, { action: 'ingest', kind: 'typed', body: statement, givenKind: kind, audience: [id], recordedAt: NOW - days * DAY, consent: true });
  if (gate) w.sql.prepare('INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,updated_at) VALUES (?, ?, 1, ?)').run(OWNER, 'work', NOW);
  return id;
}

function responses(w, { kind = 'decision', covers = 'all' } = {}) {
  const quote = [{ n: 1, quote: statement }];
  w.replies.push({ topic: 'work', reversible: 'yes', covers, supports: kind === 'boundary' ? [] : quote, against: kind === 'boundary' ? quote : [] },
    { checks: [{ n: 1, says: kind === 'boundary' ? 'forbid' : 'allow' }] });
}

async function ask(w, pairId, text = question, topic = 'work') {
  w.as(OTHER);
  const { asked: { id } } = await post(w, { action: 'ask', pairId, topic, question: text, undo: '変更した箇所を戻す', reversible: true });
  return (await w.get()).body.asked.find((row) => row.id === id);
}

void test('all eight switch combinations allow exactly one disclosed decision', async (t) => {
  for (const answerOpen of [false, true]) for (const owner of [false, true]) for (const gate of [false, true]) {
    const w = bunshinWorld(t, { answerOpen });
    const pairId = await prepare(w, { owner: owner && answerOpen, gate });
    if (owner && !answerOpen) w.sql.prepare('UPDATE noah_bunshin_owners SET answer_decided=1 WHERE owner_id=?').run(OWNER);
    responses(w);
    const row = await ask(w, pairId);
    const allowed = answerOpen && owner && gate;
    assert.equal(row.state, allowed ? 'given' : 'waiting');
    assert.equal(row.shadow, !owner);
    assert.equal(w.prompts.length, 2);
    if (allowed) {
      assert.equal(row.answer.value, 'ok');
      assert.deepEqual(row.answer.quotes, [{ quote: statement, saidAt: NOW - 3 * DAY, freshness: 'fresh' }]);
      assert.equal(row.answer.validUntil, NOW + 7 * DAY);
      assert.equal(row.askExpiresAt, null);
      assert.equal(w.notices.length, 0);
    } else assert.deepEqual(row.answer.quotes, []);
  }
});

void test('opening requires 10 observations and the owner hit threshold', async (t) => {
  for (const [samples, hits, status] of [[9, 9, 409], [10, 9, 200], [10, 8, 409]]) {
    const w = bunshinWorld(t, { answerOpen: true });
    const pairId = await prepare(w, { gate: false });
    responses(w);
    const { id } = await ask(w, pairId);
    const clone = w.sql.prepare(`INSERT INTO noah_bunshin_questions (id,pair_id,owner_id,asker_id,topic_asked,topic_effective,question_cipher,
      predicted_kind,predicted_value,answer_kind,answer_reason,shadow,state,owner_verdict,outcome,verdict_at,created_at,updated_at)
      SELECT ?,pair_id,owner_id,asker_id,topic_asked,topic_effective,question_cipher,
      'decided','ok','ask','gate',1,'answered',?,?,created_at,created_at,updated_at FROM noah_bunshin_questions WHERE id=?`);
    for (let i = 0; i < samples; i++) clone.run('00000000-0000-4000-9000-' + String(i).padStart(12, '0'), i < hits ? 'ok' : 'no', i < hits ? 'hit' : 'miss', id);
    w.as(OWNER);
    const reply = await post(w, { action: 'gate', which: 'decided', topic: 'work', open: true, revision: 0 }, status);
    if (status === 200) assert.equal(reply.me.gates[0].decided, true);
    else assert.equal(reply.error, '当たりの線に届いていません。');
  }
});

void test('stale citations, provisional predictions and the three sensitive topics never return a decision', async (t) => {
  for (const scenario of [
    { days: 91, message: '前の言葉が古くなっています。本人に聞きました。' },
    { kind: 'preference', covers: 'part', message: 'gate' },
    { topic: 'money' }, { topic: 'contract' }, { topic: 'irreversible' },
  ]) {
    const w = bunshinWorld(t, { answerOpen: true });
    const pairId = await prepare(w, scenario);
    responses(w, scenario);
    const row = await ask(w, pairId, question, scenario.topic);
    assert.equal(row.state, 'waiting');
    assert.equal(row.answer.kind, 'ask');
    assert.doesNotMatch(JSON.stringify(row.answer), /仮/);
    if (scenario.message === 'gate') assert.equal(w.rows('questions')[0].answer_reason, 'gate');
    else if (scenario.message) assert.equal(row.answer.reasonText, scenario.message);
  }
});

void test('a boundary returns no and expiry keeps the original row', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true });
  const pairId = await prepare(w, { kind: 'boundary' });
  responses(w, { kind: 'boundary' });
  const row = await ask(w, pairId);
  assert.equal(row.answer.value, 'no');
  w.advance(7 * DAY);
  const expired = (await w.get()).body.asked[0];
  assert.equal(expired.answer.expired, true);
  assert.equal(expired.state, 'given');
});

void test('two actual misses close the affected gate, invalidate replies and tell the asker', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true });
  const pairId = await prepare(w);
  w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,updated_at) VALUES (?, 'plan', 1, ?)").run(OWNER, w.now());
  responses(w);
  const first = await ask(w, pairId);
  responses(w);
  const second = await ask(w, pairId, '一覧の見出しは短い方で確定しますか？');
  assert.equal(second.state, 'given');
  w.as(OWNER);
  await post(w, { action: 'verdict', questionId: first.id, revision: first.revision, verdict: 'conditional', note: '本人が見てから' });
  const comparing = Promise.withResolvers();
  const release = Promise.withResolvers();
  w.replies.push(async () => {
    comparing.resolve();
    await release.promise;
    return { relations: [] };
  });
  const correction = post(w, { action: 'verdict', questionId: second.id, revision: second.revision, verdict: 'no' });
  await comparing.promise;
  assert.equal(w.rows('gates')[0].decided_open, 0);
  release.resolve();
  await correction;
  assert.deepEqual(w.rows('gates').map((row) => [row.topic, row.decided_open, row.decided_closed_reason]), [['work', 0, 'auto_miss'], ['plan', 1, null]]);
  assert.equal(w.notices.filter(({ who }) => who === OTHER).length, 2);
  responses(w);
  const next = await ask(w, pairId, 'カード表示の文字数を少なくしてよい？');
  assert.equal(next.state, 'waiting');
  const corrected = (await w.get()).body.asked.find(({ id }) => id === first.id);
  assert.equal(corrected.answer.expired, true);
  assert.match(corrected.answer.reasonText, /違う/);
});

void test('only the owner marks seen and panic atomically removes access even after wake', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true });
  const pairId = await prepare(w);
  responses(w);
  const row = await ask(w, pairId);
  await post(w, { action: 'seen', questionIds: [row.id] }, 404);
  assert.equal(w.rows('questions')[0].seen_at, null);
  w.as(OWNER);
  const { me } = await post(w, { action: 'seen', questionIds: [row.id] });
  w.advance(1_000);
  await post(w, { action: 'seen', questionIds: [row.id] });
  assert.equal(w.rows('questions')[0].seen_at, NOW);
  await post(w, { action: 'invite', label: '招待中' });
  const stopped = await post(w, { action: 'panic', revision: me.revision });
  assert.deepEqual([stopped.me.state, stopped.me.restReason, stopped.me.answerDecided], ['resting', 'panic', false]);
  assert.ok(stopped.pairs.every(({ state }) => state === 'ended'));
  assert.ok(stopped.me.gates.every(({ decided }) => !decided));
  assert.equal(w.rows('questions')[0].valid_until, w.now());
  const awake = await post(w, { action: 'wake', revision: stopped.me.revision });
  assert.ok(awake.pairs.every(({ state }) => state === 'ended'));
  assert.ok(awake.me.gates.every(({ decided }) => !decided));
});

void test('idle and operator freeze outrank a decision, and unfinished intake still asks', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, operators: [OPERATOR] });
  const pairId = await prepare(w);
  const scope = (await w.get()).body.ownerScope;
  w.as(OTHER);
  await post(w, { action: 'freeze', ownerScope: scope, revision: 0 }, 404);
  w.advance(8 * DAY);
  await w.service.tick();
  await w.service.tick();
  assert.equal(w.notices.filter(({ source }) => source.startsWith('bunshin-idle:')).length, 1);
  const idle = await ask(w, pairId);
  assert.match(idle.answer.reasonText, /休/);
  w.as(OWNER);
  const awake = await post(w, { action: 'wake', revision: (await w.get()).body.me.revision });
  w.sql.prepare("UPDATE noah_bunshin_sources SET state='pending', processed_at=NULL WHERE owner_id=?").run(OWNER);
  const reading = await ask(w, pairId, '文字の長さについて変更してもよい？');
  assert.match(reading.answer.reasonText, /読/);
  w.as(OPERATOR);
  await post(w, { action: 'freeze', ownerScope: scope, revision: awake.me.revision });
  w.as(OTHER);
  await post(w, { action: 'ask', pairId, topic: 'work', question, undo: null, reversible: false }, 409);
  w.as(OPERATOR);
  await post(w, { action: 'unfreeze', ownerScope: scope, revision: awake.me.revision + 1 });
  w.as(OWNER);
  assert.deepEqual([(await w.get()).body.me.state, (await w.get()).body.me.restReason], ['resting', 'owner']);
});

void test('ending a pair expires its waiting and given rows together', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true });
  const pairId = await prepare(w);
  responses(w);
  const given = await ask(w, pairId);
  const waiting = await ask(w, pairId, '並べ替えの操作はできますか？');
  assert.equal(waiting.state, 'waiting');
  const pair = (await w.get()).body.pairs[0];
  await post(w, { action: 'pair.end', pairId, revision: pair.revision - 1 }, 409);
  assert.equal(w.rows('questions')[0].valid_until, given.answer.validUntil);
  await post(w, { action: 'pair.end', pairId, revision: pair.revision });
  const state = (await w.get()).body.asked;
  assert.equal(state.find(({ id }) => id === given.id).answer.expired, true);
  assert.equal(state.find(({ id }) => id === waiting.id).state, 'expired');
});

void test('a reply cannot outlive the pair expiration, even before the next tick', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true });
  const pairId = await prepare(w);
  w.sql.prepare('UPDATE noah_bunshin_pairs SET expires_at=? WHERE id=?').run(NOW + DAY, pairId);
  responses(w);
  await ask(w, pairId);
  w.advance(DAY);
  assert.equal((await w.get()).body.asked[0].answer.expired, true);
  await w.service.tick();
  assert.equal(w.rows('pairs')[0].end_reason, 'expired');
  assert.equal(w.rows('questions')[0].valid_until, w.now());
});
