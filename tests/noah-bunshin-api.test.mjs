import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { bunshinWorld, DAY, ddl, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const short = '見出しは短い方にする';
const long = '見出しは長い方にする';
const relation = { relations: [{ new: 1, old: 1, relation: 'differs' }] };
const extract = (quote, line = 1) => ({ statements: [{ line, quote, kind: 'decision' }] });
const typed = (body, givenKind = 'decision', recordedAt) => ({ action: 'ingest', kind: 'typed', body, givenKind, recordedAt, consent: true });
const write = async (w, input) => {
  const result = await w.post(input);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
};
const create = (w) => write(w, { action: 'create', consent: true });

void test('closed mode has no authentication, store or model side effects', async (t) => {
  const w = bunshinWorld(t, { open: false });
  assert.deepEqual((await w.get()).body, { open: false });
  assert.equal((await w.post({ action: 'create', consent: true })).status, 404);
  assert.deepEqual(await w.service.tick(), { disabled: true });
  assert.deepEqual([w.writes.length, w.prompts.length, w.calls()], [0, 0, 0]);
});

void test('appendix DDL is idempotent and isolated', () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(ddl);
    const shape = () => sql.prepare('SELECT name,type,sql FROM sqlite_master ORDER BY name').all();
    const before = shape();
    sql.exec(ddl);
    assert.deepEqual(shape(), before);
    assert.equal(before.filter(({ type }) => type === 'table').length, 7);
    assert.equal(before.filter(({ type, name }) => type === 'index' && !name.startsWith('sqlite_')).length, 18);
  } finally { sql.close(); }
});

void test('only literal owner or unlabelled excerpts reach the model; other speakers and invented excerpts are discarded', async (t) => {
  const w = bunshinWorld(t, { replies: [extract('内容にない新しい決定です')] });
  await create(w);
  const response = await write(w, { action: 'ingest', kind: 'transcript', body: '私: ' + short + '\nB: 秘密の話です', recordedAt: NOW, consent: true });
  assert.deepEqual(response.ingest, { state: 'empty', statements: 0, droppedLines: 1 });
  assert.match(w.prompts[0].user, new RegExp(short));
  assert.doesNotMatch(w.prompts[0].user, /秘密の話/);
  assert.equal(w.rows('sources')[0].body_cipher, null);
  assert.equal(w.rows('statements').length, 0);
});

void test('retained content, labels and invitation codes never appear as plaintext in any table', async (t) => {
  const w = bunshinWorld(t);
  await create(w);
  const invite = await write(w, { action: 'invite', label: '招待する人の呼び名' });
  await write(w, typed(short));
  const stored = JSON.stringify(['owners', 'pairs', 'sources', 'statements', 'questions', 'gates', 'checks'].map((table) => w.rows(table)));
  for (const value of [short, '招待する人の呼び名', invite.inviteCode]) assert.ok(!stored.includes(value));
  assert.equal((await write(w, typed(short))).ingest.state, 'duplicate');
});

void test('a later decision supersedes the old one and a backdated input stays superseded', async (t) => {
  const w = bunshinWorld(t, { replies: [relation, relation] });
  await create(w);
  await write(w, typed(long));
  w.advance(60_000);
  const latest = await write(w, typed(short));
  assert.equal(latest.me.statements[0].text, short);
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['superseded', 'active']);
  await write(w, typed('見出しは長い方に決める', 'decision', NOW - 60_000));
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['superseded', 'active', 'superseded']);
});

void test('conflicts hold both statements until the owner chooses', async (t) => {
  const w = bunshinWorld(t, { replies: [relation] });
  await create(w);
  await write(w, typed(long));
  w.advance(60_000);
  await write(w, typed(short, 'preference'));
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['held', 'held']);
  const { check } = (await w.get()).body.me;
  assert.equal(check.kind, 'conflict');
  assert.equal(check.text, short);
  await write(w, { action: 'check.answer', checkId: check.id, answer: 'old', revision: check.revision });
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['active', 'superseded']);
});

void test('unlabelled speech is a candidate and rejection clears the ciphertext', async (t) => {
  const w = bunshinWorld(t, { replies: [extract(short), extract(long)] });
  await create(w);
  const ingest = (body) => write(w, { action: 'ingest', kind: 'conversation', body, recordedAt: NOW, consent: true });
  const first = await ingest(short);
  const candidate = first.me.candidates[0];
  assert.equal(first.me.counts.active, 0);
  await write(w, { action: 'statement.set', statementId: candidate.id, revision: candidate.revision, op: 'reject' });
  assert.equal(w.rows('statements')[0].text_cipher, null);
  const second = await ingest(long);
  const confirmed = second.me.candidates[0];
  const response = await write(w, { action: 'statement.set', statementId: confirmed.id, revision: confirmed.revision, op: 'confirm' });
  assert.equal(response.me.counts.active, 1);
});

void test('third model exception clears the pending body', async (t) => {
  const w = bunshinWorld(t, { replies: Array.from({ length: 3 }, () => Error('model unavailable')) });
  await create(w);
  assert.equal((await write(w, { action: 'ingest', kind: 'typed', body: short, consent: true })).ingest.state, 'pending');
  await w.service.tick();
  assert.equal(w.rows('sources')[0].state, 'pending');
  await w.service.tick();
  assert.deepEqual([w.rows('sources')[0].state, w.rows('sources')[0].attempts, w.rows('sources')[0].body_cipher], ['failed', 3, null]);
});

void test('automatic confirmation asks once per day, skips yesterday and preserves scope', async (t) => {
  const w = bunshinWorld(t);
  await create(w);
  await write(w, typed(short, 'decision', NOW - 35 * DAY));
  for (let n = 0; n < 3; n++) assert.equal((await w.get()).status, 200);
  assert.equal(w.rows('checks').length, 1);
  assert.equal(w.notices.length, 1);
  w.advance(DAY);
  await w.get();
  assert.deepEqual(w.rows('checks').map(({ state }) => state), ['skipped', 'open']);
  assert.equal(w.notices.length, 2);
});

void test('invitation codes are one-time, expire, and never show owner statements to the asker', async (t) => {
  const w = bunshinWorld(t);
  await create(w);
  await write(w, typed(long));
  const first = await write(w, { action: 'invite', label: '本人が付けた名前' });
  const old = await write(w, { action: 'invite', label: '古い招待' });
  w.advance(8 * DAY);
  const next = await write(w, { action: 'invite', label: '新しい招待' });
  w.as(OTHER);
  const accept = (code) => w.post({ action: 'accept', code, label: '相手の記録名' });
  assert.equal((await accept(next.inviteCode)).status, 200);
  const used = await accept(next.inviteCode);
  assert.equal(used.status, 404);
  for (const code of [first.inviteCode, old.inviteCode, 'f'.repeat(32)]) assert.deepEqual(await accept(code), used);
  const { body } = await w.get();
  assert.equal(body.me, null);
  assert.deepEqual(body.pairs.map(({ label, side }) => [label, side]), [['相手の記録名', 'asker']]);
  assert.doesNotMatch(JSON.stringify(body), new RegExp(long));
});

void test('mutations check owner, origin, revision and the exact allowed keys', async (t) => {
  const w = bunshinWorld(t);
  const { me } = await create(w);
  const statement = (await write(w, typed(short))).me.statements[0];
  assert.equal((await w.post({ action: 'rest', revision: me.revision + 1 })).status, 409);
  assert.equal((await w.post({ action: 'settings', minRate: 90, revision: me.revision, answerDecided: true })).status, 409);
  assert.equal((await w.post({ action: 'settings', revision: me.revision, answerProvisional: true })).status, 409);
  assert.equal((await w.post({ action: 'rest', revision: me.revision }, { Origin: 'https://elsewhere.invalid' })).status, 403);
  w.as(OTHER);
  await create(w);
  assert.equal((await w.post({ action: 'statement.set', statementId: statement.id, revision: statement.revision, op: 'withdraw' })).status, 404);
  w.as(OWNER);
  assert.equal((await w.get()).body.me.statements[0].text, short);
});
