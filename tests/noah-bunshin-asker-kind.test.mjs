// 聞く入口の守り（R-noah-proxy-01・03・08、W-noah-proxy-2）。聞いた物の種類・招かれていない人・取り消しの見え方。
import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinWorld, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const statement = '一覧の見出しは短い方が読みやすいと思う';
const question = '一覧の見出しを短い方に直していい？';
const undo = '見出しを元に戻す';
const byText = (a, b) => a.localeCompare(b);
const STRANGER = 'bunshin-test-stranger';
const askBody = (pairId, options = {}) => ({ action: 'ask', pairId, topic: 'work', question, undo, reversible: true, ...options });
const supported = [
  { topic: 'work', reversible: 'yes', covers: 'part', supports: [{ n: 1, quote: statement }], against: [] },
  { checks: [{ n: 1, says: 'allow' }] },
];

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}

async function prepare(w, early = false, askers = [OTHER]) {
  const { me } = await post(w, OWNER, { action: 'create', consent: true });
  const pairs = [];
  for (const actor of askers) {
    const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
    pairs.push((await post(w, actor, { action: 'accept', code: inviteCode, label: '本人' })).pairs[0].id);
  }
  if (early) {
    await post(w, OWNER, { action: 'settings', revision: me.revision, answerDecided: true, answerProvisional: true });
    await post(w, OWNER, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'preference', audience: pairs, consent: true });
    await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: true, early: true, revision: 0 });
  }
  return pairs;
}

void test('a person can ask, a missing kind means person, and both are recorded as person', async (t) => {
  for (const options of [{}, { askerKind: 'person' }]) {
    const w = bunshinWorld(t);
    const { asked } = await post(w, OTHER, askBody((await prepare(w))[0], options));
    assert.deepEqual(w.rows('question_askers').map((row) => ({ ...row })), [{ question_id: asked.id, asker_kind: 'person' }]);
  }
});

void test('an agent or any other kind is refused before anything is read by the model or written', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true, replies: [...supported] });
  const [pair] = await prepare(w, true);
  const notices = w.notices.length;
  for (const askerKind of ['agent', 'Person', '', null, 1, ['person']]) {
    const reply = await post(w, OTHER, askBody(pair, { askerKind }), 400);
    assert.equal(reply.asked, undefined);
  }
  assert.deepEqual([w.rows('questions').length, w.rows('question_askers').length, w.prompts.length, w.notices.length], [0, 0, 0, notices]);
});

void test('a question that loses the race for the open slot still keeps exactly one kind', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const actors = [OTHER, OTHER + 1];
  const pairs = await prepare(w, true, actors);
  // 両方が「開いている 0 件」を読み終わってから書くよう、モデルの返事を待ち合わせる。
  let arrived = 0, release;
  const both = new Promise((resolve) => { release = resolve; });
  const reply = async ({ maxOutputTokens }) => {
    if (maxOutputTokens !== 800) return supported[1];
    if (++arrived === 2) release();
    await both;
    return supported[0];
  };
  w.replies.push(reply, reply, reply, reply);
  await Promise.all(pairs.map((pair, index) => post(w, actors[index], askBody(pair))));
  assert.deepEqual(w.rows('questions').map((row) => row.answer_reason ?? row.state).sort(byText), ['busy', 'provisional']);
  assert.deepEqual(w.rows('question_askers').map((row) => row.question_id).sort(byText), w.rows('questions').map((row) => row.id).sort(byText));
});

void test('someone who was never invited gets no reply and leaves no trace', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true, replies: [...supported] });
  const [pair] = await prepare(w, true);
  const notices = w.notices.length;
  assert.deepEqual(await post(w, STRANGER, askBody(pair), 404), { error: 'not_found' });
  await post(w, STRANGER, { action: 'accept', code: 'f'.repeat(32), label: '本人' }, 404);
  await post(w, OWNER, askBody(pair), 404); // 本人も、自分の組の聞く人ではない。
  const { body } = await w.getAs(STRANGER);
  assert.deepEqual([body.pairs, body.asked, body.me], [[], [], null]);
  assert.deepEqual([w.rows('questions').length, w.prompts.length, w.notices.length], [0, 0, notices]);
});

void test('an invited person gets exactly one of the three kinds, and a revoked reply shows the undo they wrote', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true, replies: [...supported] });
  const [pair] = await prepare(w, true);
  const { asked } = await post(w, OTHER, askBody(pair));
  const view = async () => (await w.getAs(OTHER)).body.asked;
  const [reply, ...others] = await view();
  assert.equal(others.length, 0);
  assert.equal(reply.answer.kind, 'provisional');
  await post(w, OWNER, { action: 'verdict', questionId: asked.id, revision: reply.revision, verdict: 'no' });
  const [revoked] = await view();
  assert.deepEqual([revoked.state, revoked.undoState, revoked.undo], ['revoked', 'needed', undo]);
  assert.match(revoked.answer.reasonText, /取り消されました/);
  assert.ok(w.notices.some(({ who, source }) => who === OTHER && source === 'bunshin-revoked:' + asked.id));
});
