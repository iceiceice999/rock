import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bunshinSettle } from '../lib/noah-bunshin.ts';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const HOUR = DAY / 24;
const OPERATOR = 'bunshin-test-operator';
const statement = '一覧の見出しは短い方が読みやすいと思う';
const question = '一覧の見出しを短い方に直していい？';
const undo = '見出しを元に戻す';
const match = (options = {}) => ({ topic: 'work', reversible: 'yes', covers: 'part', supports: [{ n: 1, quote: statement }], against: [], ...options });
const check = { checks: [{ n: 1, says: 'allow' }] };
const askBody = (pairId, options = {}) => ({ action: 'ask', pairId, topic: 'work', question, undo, reversible: true, ...options });

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}

async function prepare(w, { enable = true, gate = true, askers = [OTHER] } = {}) {
  const { me } = await post(w, OWNER, { action: 'create', consent: true });
  if (enable) await post(w, OWNER, { action: 'settings', revision: me.revision, answerDecided: true, answerProvisional: true });
  const pairs = [];
  for (const actor of askers) {
    const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
    const { pairs: [{ id }] } = await post(w, actor, { action: 'accept', code: inviteCode, label: '本人' });
    pairs.push(id);
  }
  await post(w, OWNER, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'preference', audience: pairs, consent: true });
  if (gate) w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,provisional_open,updated_at) VALUES (?,'work',1,1,?)").run(OWNER, w.now());
  return pairs;
}

async function ask(w, pairId, { actor = OTHER, input, judgement, scripted = true } = {}) {
  if (scripted) w.replies.push(match(judgement), check);
  const { asked: { id } } = await post(w, actor, askBody(pairId, input));
  return (await w.getAs(actor)).body.asked.find((row) => row.id === id);
}

const verdict = (w, row, value, note = '', status = 200) =>
  post(w, OWNER, { action: 'verdict', questionId: row.id, revision: row.revision, verdict: value, note }, status);
const stored = (w, id) => w.rows('questions').find((row) => row.id === id);

void test('the three switches must all be on and disabling decided also disables provisional', async (t) => {
  for (const setting of [false, true]) for (const owner of [false, true]) for (const gate of [false, true]) {
    const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: setting });
    const [pair] = await prepare(w, { enable: setting && owner, gate });
    if (!setting && owner) w.sql.prepare('UPDATE noah_bunshin_owners SET answer_decided=1,answer_provisional=1 WHERE owner_id=?').run(OWNER);
    const row = await ask(w, pair);
    assert.equal(row.state, setting && owner && gate ? 'provisional' : 'waiting');
    if (row.state === 'provisional') {
      assert.equal(row.shadow, false);
      assert.equal(row.revokeUntil, w.now() + DAY);
      assert.equal(row.answer.quotes[0].quote, statement);
      assert.deepEqual(w.notices, [{ who: OWNER, source: 'bunshin-provisional:' + row.id }]);
    }
    const { me } = (await w.getAs(OWNER)).body;
    await post(w, OWNER, { action: 'settings', answerDecided: false, revision: me.revision });
    assert.equal(w.rows('owners')[0].answer_provisional, 0);
  }
  const w = bunshinWorld(t, { answerOpen: false, provisionalOpen: true });
  const [pair] = await prepare(w, { enable: false });
  w.sql.prepare('UPDATE noah_bunshin_owners SET answer_decided=1,answer_provisional=1 WHERE owner_id=?').run(OWNER);
  assert.equal((await ask(w, pair)).state, 'waiting');
});

void test('revoke-window input requires an hourly step from one to 72 hours and preserves existing windows', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w);
  const before = await ask(w, pair);
  const revision = (await w.getAs(OWNER)).body.me.revision;
  for (const revokeWindowMs of [0, HOUR + 1, 73 * HOUR, '3600000']) {
    await post(w, OWNER, { action: 'settings', revokeWindowMs, revision }, 400);
  }
  await post(w, OWNER, { action: 'settings', revokeWindowMs: HOUR, revision });
  const after = await ask(w, pair, { input: { question: '一覧の見出しは短い方で確定しますか？' } });
  assert.equal(before.revokeUntil, w.now() + DAY);
  assert.equal(after.revokeUntil, w.now() + HOUR);
  assert.equal(stored(w, before.id).revoke_until, before.revokeUntil);
});

void test('the provisional gate opens at 20 samples only for eligible topics', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w, { gate: false });
  const seed = await ask(w, pair);
  const gate = { action: 'gate', which: 'provisional', topic: 'work', open: true, revision: 0 };
  await post(w, OWNER, { ...gate, topic: 'publish' }, 400);
  const clone = w.sql.prepare(`INSERT INTO noah_bunshin_questions (id,pair_id,owner_id,asker_id,topic_asked,topic_effective,
    question_cipher,predicted_kind,answer_kind,answer_reason,shadow,state,owner_verdict,outcome,verdict_at,created_at,updated_at)
    SELECT ?,pair_id,owner_id,asker_id,topic_asked,topic_effective,question_cipher,'provisional','ask','gate',1,'answered',
    ?,?,created_at,created_at,updated_at FROM noah_bunshin_questions WHERE id=?`);
  for (let i = 0; i < 20; i++) {
    if (i === 19) await post(w, OWNER, gate, 409);
    const hit = i < 18;
    clone.run('00000000-0000-4000-9000-' + String(i).padStart(12, '0'), hit ? 'ok' : 'no', hit ? 'hit' : 'miss', seed.id);
  }
  await post(w, OWNER, gate);
  assert.equal(w.rows('gates')[0].provisional_open, 1);
});

void test('missing restoration, no checkbox, unsure model and sensitive topics always ask', async (t) => {
  for (const scenario of [
    { input: { undo: null } }, { input: { reversible: false } }, { judgement: { reversible: 'unsure' } },
    { input: { topic: 'publish' } }, { input: { topic: 'money' } }, { input: { topic: 'contract' } },
    { input: { topic: 'irreversible' } },
  ]) {
    const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
    const [pair] = await prepare(w);
    const row = await ask(w, pair, scenario);
    assert.equal(row.answer.kind, 'ask');
    assert.equal(row.state, 'waiting');
  }
});

void test('deadline is inclusive, only views through the deadline settle, and the notice is claimed once', async (t) => {
  for (const when of [-1, 0, 1, null]) {
    const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
    const [pair] = await prepare(w);
    const row = await ask(w, pair);
    w.advance(DAY - 1);
    assert.equal((await w.getAs(OTHER)).body.asked[0].state, 'provisional');
    if (when !== null) {
      w.advance(when + 1);
      await post(w, OWNER, { action: 'seen', questionIds: [row.id] });
    }
    if (w.now() < row.revokeUntil) w.advance(row.revokeUntil - w.now());
    const expected = when !== null && when <= 0 ? 'settled' : 'unseen';
    assert.equal(bunshinSettle({ state: 'provisional', revokeUntil: row.revokeUntil, seenAt: stored(w, row.id).seen_at, now: w.now() }), expected);
    const [view] = await Promise.all([w.getAs(OTHER), w.service.tick()]);
    assert.equal(view.body.asked[0].state, expected);
    await w.getAs(OTHER);
    assert.equal(w.notices.filter(({ source }) => source === 'bunshin-unseen:' + row.id).length, expected === 'unseen' ? 1 : 0);
  }
});

void test('a late confirmation may be revoked and only the asker can record one restoration', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w);
  const original = await ask(w, pair);
  await verdict(w, original, 'conditional', '条件', 400);
  w.advance(DAY);
  const late = (await w.getAs(OTHER)).body.asked[0];
  assert.equal(late.state, 'unseen');
  await verdict(w, late, 'ok', '本人の確認');
  const confirmed = (await w.getAs(OTHER)).body.asked[0];
  assert.equal(confirmed.state, 'confirmed');
  assert.equal(stored(w, original.id).outcome, 'hit');
  await verdict(w, confirmed, 'no', '戻してください');
  const revoked = (await w.getAs(OTHER)).body.asked[0];
  assert.deepEqual([revoked.state, revoked.undoState, revoked.ownerNote], ['revoked', 'needed', '戻してください']);
  assert.equal(stored(w, original.id).outcome, 'miss');
  assert.equal(w.rows('sources').filter((row) => row.kind === 'answer').length, 2);
  await verdict(w, revoked, 'ok', '', 409);
  const restoration = { action: 'undo', questionId: revoked.id, revision: revoked.revision, result: 'undone', note: '' };
  await post(w, OWNER, restoration, 404);
  await post(w, OTHER, restoration);
  await post(w, OTHER, { ...restoration, revision: revoked.revision + 1 }, 409);
  assert.equal(stored(w, original.id).undo_state, 'undone');
});

void test('revoked questions reuse their old record for seven days and can return a recorded boundary afterward', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w);
  const original = await ask(w, pair);
  await verdict(w, original, 'no');
  const reused = await ask(w, pair, { scripted: false });
  assert.deepEqual([reused.id, reused.state], [original.id, 'revoked']);
  w.advance(8 * DAY);
  w.replies.push(({ user }) => {
    const line = user.split('\n').find((item) => item.includes('本人は『だめ』'));
    return match({ covers: 'all', supports: [], against: [{ n: Number(line?.split('（')[0]), quote: question }] });
  }, { checks: [{ n: 1, says: 'forbid' }] });
  const fresh = await ask(w, pair, { scripted: false });
  assert.notEqual(fresh.id, original.id);
  assert.deepEqual([fresh.state, fresh.answer.value], ['given', 'no']);
});

void test('a mistaken model cannot grant the same request again after the reuse window', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w);
  const original = await ask(w, pair);
  await verdict(w, original, 'no');
  w.advance(8 * DAY);
  w.replies.push(({ user }) => {
    const line = user.split('\n').find((item) => item.endsWith(statement));
    return match({ supports: [{ n: Number(line?.split('（')[0]), quote: statement }] });
  }, check);
  const repeated = await ask(w, pair, { scripted: false });
  assert.notEqual(repeated.id, original.id);
  assert.equal(stored(w, repeated.id).predicted_kind, 'provisional');
  assert.deepEqual([repeated.state, repeated.answer.kind], ['waiting', 'ask']);
});

void test('two misses close automatically and a failed restoration persists its reason and closes the gate', async (t) => {
  for (const cannot of [false, true]) {
    const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
    const [pair] = await prepare(w);
    const first = await ask(w, pair);
    const second = await ask(w, pair, { input: { question: '一覧の見出しは短い方で確定しますか？' } });
    await verdict(w, first, 'no');
    if (cannot) {
      const { revision } = stored(w, first.id);
      const input = { action: 'undo', questionId: first.id, revision, result: 'cannot' };
      await post(w, OTHER, input, 400);
      await post(w, OTHER, { ...input, note: '保存前の版を見つけられない' });
      assert.equal((await w.getAs(OWNER)).body.me.provisionals.find((row) => row.id === first.id).undoNote, '保存前の版を見つけられない');
      assert.doesNotMatch(stored(w, first.id).undo_note_cipher, /保存前/);
    } else {
      await verdict(w, second, 'no');
    }
    const [gate] = w.rows('gates');
    assert.deepEqual([gate.provisional_open, gate.provisional_closed_reason, gate.decided_open], [0, cannot ? 'auto_undo' : 'auto_miss', 1]);
    assert.ok(w.notices.some(({ who, source }) => who === OWNER && source.startsWith('bunshin-auto-')));
  }
});

void test('five concurrent pairs cannot create more than three open provisionals', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const actors = Array.from({ length: 5 }, (_, index) => OTHER + index);
  const pairs = await prepare(w, { askers: actors });
  w.replies.push(...Array.from({ length: actors.length * 2 }, () =>
    ({ maxOutputTokens }) => maxOutputTokens === 800 ? match() : check));
  await Promise.all(pairs.map((pair, index) => post(w, actors[index], askBody(pair))));
  const rows = w.rows('questions');
  assert.equal(rows.filter((row) => row.state === 'provisional').length, 3);
  assert.deepEqual(rows.filter((row) => row.state === 'waiting').map((row) => row.answer_reason), ['busy', 'busy']);
  assert.equal(w.notices.filter(({ source }) => source.startsWith('bunshin-provisional:')).length, 3);
});

void test('unreviewed settled and unseen count toward capacity and daily notifications are capped', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const actors = Array.from({ length: 5 }, (_, index) => OTHER + index);
  const pairs = await prepare(w, { askers: actors });
  const rows = [];
  for (let i = 0; i < 3; i++) rows.push(await ask(w, pairs[i], { actor: actors[i] }));
  w.sql.prepare("UPDATE noah_bunshin_questions SET state=CASE WHEN id=? THEN 'settled' ELSE 'unseen' END").run(rows[0].id);
  assert.equal((await ask(w, pairs[3], { actor: actors[3] })).state, 'waiting');
  for (const row of rows) await verdict(w, row, 'ok');
  const fifth = await ask(w, pairs[4], { actor: actors[4] });
  assert.equal(fifth.answer.kind, 'provisional');
  const over = await ask(w, pairs[0], { actor: actors[0], input: { question: '一覧の見出しは短い方で確定しますか？' } });
  assert.equal(over.state, 'waiting');
  assert.equal(stored(w, over.id).answer_reason, 'busy');
  assert.equal(w.notices.filter(({ who, source }) => who === OWNER && /bunshin-(provisional|ask):/.test(source)).length, 5);
});

void test('panic and pair end revoke outstanding replies and leave restoration available after separation', async (t) => {
  for (const panic of [true, false]) {
    const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
    const [pair] = await prepare(w);
    const row = await ask(w, pair);
    const { me, pairs } = (await w.getAs(OWNER)).body;
    await post(w, OWNER, panic ? { action: 'panic', revision: me.revision } : { action: 'pair.end', pairId: pair, revision: pairs[0].revision });
    assert.deepEqual([stored(w, row.id).state, stored(w, row.id).undo_state], ['revoked', 'needed']);
    assert.ok(w.notices.some(({ who, source }) => who === OTHER && source === 'bunshin-revoked:' + row.id));
    const { asked } = (await w.getAs(OTHER)).body;
    await post(w, OTHER, { action: 'undo', questionId: asked[0].id, revision: asked[0].revision, result: 'undone' });
  }
});

void test('expiry during invitation acceptance sends the revoked notice exactly once', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const [pair] = await prepare(w);
  const row = await ask(w, pair);
  w.sql.prepare('UPDATE noah_bunshin_pairs SET expires_at=? WHERE id=?').run(w.now() + HOUR, pair);
  w.advance(HOUR);
  const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '別の試行相手' });
  await post(w, OTHER + '-later', { action: 'accept', code: inviteCode, label: '本人' });
  await w.service.tick();
  assert.equal(stored(w, row.id).state, 'revoked');
  assert.deepEqual(w.notices.filter(({ source }) => source === 'bunshin-revoked:' + row.id),
    [{ who: OTHER, source: 'bunshin-revoked:' + row.id }]);
});

void test('rest and freeze preserve provisional replies without opening trust or mandates', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true, operators: [OPERATOR] });
  for (const file of ['0090_noah_trust.sql', '0094_noah_hands.sql']) {
    w.sql.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
  }
  const [pair] = await prepare(w);
  const row = await ask(w, pair);
  const { ownerScope, me } = (await w.getAs(OWNER)).body;
  const rested = await post(w, OWNER, { action: 'rest', revision: me.revision });
  assert.equal(stored(w, row.id).state, 'provisional');
  await post(w, OPERATOR, { action: 'freeze', ownerScope, revision: rested.me.revision });
  assert.equal(stored(w, row.id).state, 'provisional');
  await post(w, OTHER, askBody(pair), 409);
  for (const table of ['noah_trust_requests', 'noah_mandates']) assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0);
});

void test('only confirmed replies carry the approval marker and a withdrawn reply can record undo from the inbox', async () => {
  const labels = {
    provisional: '仮の OK です。{label} が {time} までに取り消す事があります。',
    confirmed: '本人が OK と言いました。',
    settled: '取り消されませんでした。本人の承認ではありません。',
    unseen: '本人は、まだ見ていません。これ以上進めず、本人に直接聞いてください。',
    revoked: '仮の OK が取り消されました。',
  };
  const asked = Object.entries(labels).map(([state, reasonText], index) => ({
    id: 'fixture-' + state, createdAt: NOW + index, revision: 1, state, question, topic: 'work', label: '見本',
    undo, undoState: state === 'revoked' ? 'needed' : null, revokeUntil: NOW + DAY,
    answer: { kind: 'provisional', reasonText },
  }));
  const body = { open: true, ownerScope: 'fixture', pairs: [], asked, me: null, limits: { noteChars: 200 } };
  const ui = screen({ now: NOW, fetch: () => ({ body }) });
  const page = ui.mount('components/noah-bunshin-inbox.tsx');
  await page.tick(0);
  const row = (state) => page.find('li').find((node) => node.props['data-bunshin-asked'] === 'fixture-' + state);
  for (const state of Object.keys(labels)) {
    const marks = page.nodes(row(state)).filter((node) => Object.hasOwn(node.props, 'data-bunshin-approved'));
    assert.equal(marks.length, state === 'confirmed' ? 1 : 0);
    if (state !== 'provisional') assert.ok(page.text(row(state)).includes(labels[state]));
  }
  assert.ok(page.text(row('revoked')).includes('あなたが書いた戻し方: 「' + undo + '」'));
  const buttons = () => page.nodes(row('revoked')).filter((node) => node.type === 'button');
  assert.ok(buttons().find((node) => page.text(node) === '戻せませんでした').props.disabled);
  await page.change(page.nodes(row('revoked')).find((node) => node.type === 'textarea'), '保存した版が見つからない');
  await page.press(buttons().find((node) => page.text(node) === '戻せませんでした'));
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => call.body), [{
    action: 'undo', questionId: 'fixture-revoked', revision: 1, result: 'cannot', note: '保存した版が見つからない',
  }]);
});
