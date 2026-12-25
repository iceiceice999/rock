// 仮の OK を「初めから開ける道」（作業票 332 の追記、R-noah-proxy-07）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_BUNSHIN_LIMITS } from '../lib/noah-bunshin.ts';
import { bunshinCanOpenEarly, bunshinEarlyBlock, bunshinRateHoldsAfterMiss, NOAH_BUNSHIN_EARLY_OPEN_MAX } from '../lib/noah-bunshin-early.ts';
import { NOAH_BUNSHIN_MESSAGES } from '../lib/noah-i18n-bunshin.ts';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const statement = '一覧の見出しは短い方が読みやすいと思う';
const question = '一覧の見出しを短い方に直していい？';
const another = '一覧の見出しは短い方で確定しますか？';
const undo = '見出しを元に戻す';
const match = (options = {}) => ({ topic: 'work', reversible: 'yes', covers: 'part', supports: [{ n: 1, quote: statement }], against: [], ...options });
const check = { checks: [{ n: 1, says: 'allow' }] };
const askBody = (pairId, options = {}) => ({ action: 'ask', pairId, topic: 'work', question, undo, reversible: true, ...options });
const early = (topic = 'work', options = {}) => ({ action: 'gate', which: 'provisional', topic, open: true, early: true, revision: 0, ...options });
const world = (t, options = {}) => bunshinWorld(t, { answerOpen: true, provisionalOpen: true, ...options });

// 言葉が増えた後は、番号が動く。元の言葉の行の番号を読んで答える。
const matchLine = (judgement) => ({ user }) => match({ ...judgement,
  supports: [{ n: Number(user.split('\n').find((line) => line.endsWith(statement))?.split('（')[0]), quote: statement }] });

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}

async function prepare(w, { settings = { answerDecided: true, answerProvisional: true }, open = ['work'], askers = [OTHER] } = {}) {
  const { me } = await post(w, OWNER, { action: 'create', consent: true });
  if (settings) await post(w, OWNER, { action: 'settings', revision: me.revision, ...settings });
  const pairs = [];
  for (const actor of askers) {
    const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
    const { pairs: [{ id }] } = await post(w, actor, { action: 'accept', code: inviteCode, label: '本人' });
    pairs.push(id);
  }
  await post(w, OWNER, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'preference', audience: pairs, consent: true });
  for (const topic of open) await post(w, OWNER, early(topic));
  return pairs;
}

async function ask(w, pairId, { actor = OTHER, input, judgement } = {}) {
  // 前の質問が使わなかった台本を残さない。
  w.replies.splice(0, w.replies.length, matchLine(judgement), check);
  const { asked: { id } } = await post(w, actor, askBody(pairId, input));
  return (await w.getAs(actor)).body.asked.find((row) => row.id === id);
}

const stored = (w, id) => w.rows('questions').find((row) => row.id === id);
const verdict = (w, id, value) => post(w, OWNER, { action: 'verdict', questionId: id, revision: stored(w, id).revision, verdict: value });
const gateOf = (w, topic = 'work') => w.rows('gates').find((row) => row.topic === topic);
const openingOf = (w, topic = 'work') => w.rows('gate_openings').find((row) => row.topic === topic)?.opened_by;
const gateView = async (w, topic = 'work') => (await w.getAs(OWNER)).body.me.gates.find((row) => row.topic === topic);

// 練習で当たった記録（影の運転の行）を足す。
function addHits(w, seedId, count) {
  const clone = w.sql.prepare(`INSERT INTO noah_bunshin_questions (id,pair_id,owner_id,asker_id,topic_asked,topic_effective,
    question_cipher,predicted_kind,answer_kind,answer_reason,shadow,state,owner_verdict,outcome,verdict_at,created_at,updated_at)
    SELECT ?,pair_id,owner_id,asker_id,topic_asked,topic_effective,question_cipher,'provisional','ask','gate',1,'answered',
    'ok','hit',created_at,created_at-?,updated_at FROM noah_bunshin_questions WHERE id=?`);
  for (let i = 0; i < count; i++) clone.run('00000000-0000-4000-9000-' + String(i).padStart(12, '0'), 30 * DAY, seedId);
}

void test('an owner can open work and plan early with zero samples and a complete request gets a provisional OK', async (t) => {
  for (const topic of ['work', 'plan']) {
    const w = world(t);
    const [pair] = await prepare(w, { open: [] });
    const before = await gateView(w, topic);
    assert.deepEqual([before.provisional, before.early, before.earlyAvailable], [false, false, true]);
    await post(w, OWNER, { action: 'gate', which: 'provisional', topic, open: true, revision: 0 }, 409); // 割合の道は、件数 0 では開かない。
    await post(w, OWNER, early(topic));
    assert.equal(openingOf(w, topic), 'owner_early');
    const after = await gateView(w, topic);
    assert.deepEqual([after.provisional, after.early, after.earlyAvailable], [true, true, false]);
    const row = await ask(w, pair, { input: { topic }, judgement: { topic } });
    assert.deepEqual([row.answer.kind, row.state, row.revokeUntil], ['provisional', 'provisional', w.now() + DAY]);
  }
});

void test('money, contract, irreversible and publish never get a provisional OK on this path', async (t) => {
  const words = { money: '見出しの直しに 500 円を支払っていい？', contract: '見出しを直す契約を結んでいい？',
    irreversible: '古い見出しを削除していい？', publish: '見出しを直してブログに公開していい？' };
  for (const topic of Object.keys(words)) {
    for (const scenario of [{ input: { topic } }, { judgement: { topic } }, { input: { question: words[topic] } }]) {
      const w = world(t);
      const [pair] = await prepare(w, { open: ['work', 'plan'] });
      const row = await ask(w, pair, scenario);
      assert.deepEqual([row.answer.kind, row.state, stored(w, row.id).topic_effective], ['ask', 'waiting', topic]);
      assert.equal(w.rows('questions').filter((item) => item.answer_kind === 'provisional').length, 0);
    }
  }
});

void test('missing undo, missing mark, an unsure model or one open provisional all ask the owner', async (t) => {
  for (const scenario of [{ input: { undo: null } }, { input: { reversible: false } }, { judgement: { reversible: 'unsure' } }]) {
    const w = world(t);
    const [pair] = await prepare(w);
    const row = await ask(w, pair, scenario);
    assert.deepEqual([row.answer.kind, stored(w, row.id).answer_reason], ['ask', 'not_reversible']);
  }
  const w = world(t);
  const [pair] = await prepare(w, { open: ['work', 'plan'] });
  const first = await ask(w, pair);
  assert.equal(first.state, 'provisional');
  // 種類が違っても、その本人の開いている仮の OK は 1 件まで。
  const second = await ask(w, pair, { input: { topic: 'plan', question: another }, judgement: { topic: 'plan' } });
  assert.deepEqual([second.answer.kind, stored(w, second.id).answer_reason], ['ask', 'busy']);
  await verdict(w, first.id, 'ok');
  assert.equal(gateOf(w).provisional_open, 1);
  const third = await ask(w, pair, { input: { question: 'この一覧の見出しも短い方にそろえますか？' } });
  assert.equal(third.state, 'provisional');
});

void test('closed switches or owner settings can neither open early nor return a provisional OK', async (t) => {
  for (const options of [{ provisionalOpen: false }, { answerOpen: false }]) {
    const w = world(t, options);
    const [pair] = await prepare(w, { settings: null, open: [] });
    w.sql.prepare('UPDATE noah_bunshin_owners SET answer_decided=1,answer_provisional=1 WHERE owner_id=?').run(OWNER);
    await post(w, OWNER, early(), 409);
    assert.equal(w.rows('gate_openings').length, 0);
    assert.ok(!Object.hasOwn(await gateView(w), 'early'));
    // 開けた記録が前からあっても、切り替えが閉じていれば返らない。
    w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,provisional_open,updated_at) VALUES (?,'work',1,?)").run(OWNER, NOW);
    w.sql.prepare("INSERT INTO noah_bunshin_gate_openings VALUES (?,'work','owner_early',?)").run(OWNER, NOW);
    assert.equal((await ask(w, pair)).answer.kind, 'ask');
  }
  for (const settings of [null, { answerDecided: true }]) {
    const w = world(t);
    await prepare(w, { settings, open: [] });
    await post(w, OWNER, early(), 409);
    assert.equal((await gateView(w)).earlyAvailable, false);
  }
  const w = world(t);
  const [pair] = await prepare(w);
  await post(w, OWNER, { action: 'settings', answerProvisional: false, revision: (await w.getAs(OWNER)).body.me.revision });
  assert.equal((await ask(w, pair)).answer.kind, 'ask');
});

void test('one revocation closes the early path and only the rate path can open it again', async (t) => {
  const w = world(t);
  const [pair] = await prepare(w);
  const row = await ask(w, pair);
  await verdict(w, row.id, 'no');
  assert.deepEqual([gateOf(w).provisional_open, gateOf(w).provisional_closed_reason, openingOf(w)], [0, 'auto_miss', 'rate']);
  assert.ok(w.notices.some(({ who, source }) => who === OWNER && source === 'bunshin-auto-miss:' + row.id));
  assert.equal((await gateView(w)).earlyAvailable, false);
  await post(w, OWNER, early('work', { revision: gateOf(w).revision }), 409);
  // 本人が閉じ直して理由を書きかえても、初めから開ける道では開かない。
  await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: false, revision: gateOf(w).revision });
  await post(w, OWNER, early('work', { revision: gateOf(w).revision }), 409);
  w.advance(8 * DAY);
  const later = await ask(w, pair, { input: { question: 'この一覧の見出しも短い方にそろえますか？' } });
  assert.deepEqual([later.answer.kind, stored(w, later.id).answer_reason, stored(w, later.id).predicted_kind], ['ask', 'gate', 'provisional']);
  addHits(w, row.id, NOAH_BUNSHIN_LIMITS.samplesProvisional);
  await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: true, revision: gateOf(w).revision });
  assert.deepEqual([gateOf(w).provisional_open, openingOf(w)], [1, 'rate']);
});

void test('a revocation keeps the gate open on the rate path only when the rate already qualifies', async (t) => {
  for (const [hits, open] of [[NOAH_BUNSHIN_LIMITS.samplesProvisional, 1], [NOAH_BUNSHIN_LIMITS.samplesProvisional - 2, 0]]) {
    const w = world(t);
    const [pair] = await prepare(w);
    const row = await ask(w, pair);
    addHits(w, row.id, hits);
    await verdict(w, row.id, 'no');
    assert.deepEqual([gateOf(w).provisional_open, openingOf(w)], [open, 'rate']);
  }
});

void test('a revocation after the owner closed the gate, or after an OK, still ends the early path', async (t) => {
  for (const confirmed of [false, true]) {
    const w = world(t);
    const [pair] = await prepare(w);
    const row = await ask(w, pair);
    if (confirmed) await verdict(w, row.id, 'ok');
    else await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: false, revision: gateOf(w).revision });
    await verdict(w, row.id, 'no');
    assert.deepEqual([gateOf(w).provisional_open, openingOf(w)], [0, 'rate']);
    await post(w, OWNER, early('work', { revision: gateOf(w).revision }), 409);
  }
});

void test('a failed restoration after the pair ends also returns the topic to the rate path', async (t) => {
  const w = world(t);
  const [pair] = await prepare(w);
  const row = await ask(w, pair);
  const { pairs: [{ revision }] } = (await w.getAs(OWNER)).body;
  await post(w, OWNER, { action: 'pair.end', pairId: pair, revision });
  assert.equal(openingOf(w), 'owner_early');
  await post(w, OTHER, { action: 'undo', questionId: row.id, revision: stored(w, row.id).revision, result: 'cannot', note: '前の版が無い' });
  assert.deepEqual([gateOf(w).provisional_open, gateOf(w).provisional_closed_reason, openingOf(w)], [0, 'auto_undo', 'rate']);
});

void test('the entry refuses other topics, other stages, false flags and stale revisions', async (t) => {
  const w = world(t);
  await prepare(w, { open: [] });
  for (const topic of ['publish', 'money', 'contract', 'irreversible']) await post(w, OWNER, early(topic), 400);
  await post(w, OWNER, early('work', { which: 'decided' }), 400);
  await post(w, OWNER, early('work', { open: false }), 400);
  await post(w, OWNER, early('work', { early: false }), 400);
  await post(w, OWNER, early('work', { revision: 1 }), 409);
  assert.deepEqual([w.rows('gates').length, w.rows('gate_openings').length], [0, 0]);
  // 本人が閉じて、外れが無いまま開け直すのはよい。
  await post(w, OWNER, early());
  await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: false, revision: 1 });
  await post(w, OWNER, early('work', { revision: 2 }));
  assert.deepEqual([gateOf(w).provisional_open, openingOf(w)], [1, 'owner_early']);
});

void test('two concurrent questions open at most one provisional OK', async (t) => {
  const w = world(t);
  const actors = [OTHER + 0, OTHER + 1];
  const pairs = await prepare(w, { askers: actors });
  // 両方が「開いている 0 件」を読み終わってから書くよう、2 つ目のモデルの返事を待ち合わせる。
  let arrived = 0, release;
  const both = new Promise((resolve) => { release = resolve; });
  const reply = async ({ maxOutputTokens }) => {
    if (maxOutputTokens !== 800) return check;
    if (++arrived === 2) release();
    await both;
    return match();
  };
  w.replies.push(reply, reply, reply, reply);
  await Promise.all(pairs.map((pair, index) => post(w, actors[index], askBody(pair))));
  const rows = w.rows('questions');
  assert.equal(rows.filter((row) => row.state === 'provisional').length, NOAH_BUNSHIN_EARLY_OPEN_MAX);
  assert.deepEqual(rows.filter((row) => row.state === 'waiting').map((row) => row.answer_reason), ['busy']);
});

void test('without the 0103 table the rate path still works and early opening reports setup', async (t) => {
  const w = world(t);
  const [pair] = await prepare(w, { open: [] });
  w.sql.exec('DROP TABLE noah_bunshin_gate_openings');
  await post(w, OWNER, early(), 503);
  assert.equal(w.rows('gates').length, 0);
  w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,provisional_open,updated_at) VALUES (?,'work',1,?)").run(OWNER, NOW);
  const row = await ask(w, pair);
  assert.equal(row.state, 'provisional');
  await verdict(w, row.id, 'no');
  assert.equal(gateOf(w).provisional_open, 1); // 割合の道は、これまでどおり 2 件で閉じる。
});

void test('the pure rules cover the topic, the marker and the rate after a miss', () => {
  const base = { topic: 'work', setting: true, owner: true, opening: null, gate: null };
  assert.equal(bunshinCanOpenEarly(base), true);
  for (const change of [{ topic: 'publish' }, { setting: false }, { owner: false }, { opening: { opened_by: 'rate' } },
    ...['auto_miss', 'auto_undo'].map((reason) => ({ gate: { provisional_open: 0, provisional_closed_reason: reason } })),
    { gate: { provisional_open: 1, provisional_closed_reason: null } }]) assert.equal(bunshinCanOpenEarly({ ...base, ...change }), false);
  const request = { topic: 'plan', undo, reversibleClaim: true, openProvisionals: 0 };
  assert.equal(bunshinEarlyBlock(request), null);
  assert.equal(bunshinEarlyBlock({ ...request, undo: ' ' }), 'not_reversible');
  assert.equal(bunshinEarlyBlock({ ...request, topic: 'money' }), 'topic');
  assert.equal(bunshinEarlyBlock({ ...request, openProvisionals: 1 }), 'busy');
  const hits = (count) => Array.from({ length: count }, () => ({ outcome: 'hit' }));
  assert.equal(bunshinRateHoldsAfterMiss(hits(19), null, 90), true);
  assert.equal(bunshinRateHoldsAfterMiss(hits(19), 'hit', 90), false); // 数え直しで 19 件になる。
  assert.equal(bunshinRateHoldsAfterMiss(hits(19), null, 100), false);
});

void test('one button opens every available topic and never calls the reply an approval', async () => {
  const gate = (topic, options = {}) => ({ topic, decided: false, provisional: false, revision: 0, decidedReason: null, provisionalReason: null,
    early: false, earlyAvailable: true, ...options });
  const label = '取り消せるなら、多分 OK を返してよい';
  const body = (gates) => ({ open: true, ownerScope: 'fixture', pairs: [], asked: [],
    limits: { sourceChars: 20_000, questionChars: 400, undoChars: 200, noteChars: 200, labelChars: 40 },
    me: { state: 'on', restReason: null, revision: 1, minRate: 90, counts: { active: 0, held: 0, aging: 0, stale: 0 }, candidates: [], statements: [],
      check: null, lag: { count: 0, medianMs: null, p95Ms: null }, rates: [], waiting: [], answerAvailable: true, answerDecided: true,
      provisionalAvailable: true, answerProvisional: true, gates } });
  const mount = async (gates) => {
    const ui = screen({ now: NOW, fetch: () => ({ body: body(gates) }) });
    const page = ui.mount('components/noah-bunshin-settings.tsx');
    await page.tick(0);
    return { ui, page, button: page.find('button').find((node) => page.text(node) === label) };
  };
  const { ui, page, button } = await mount([gate('work'), gate('plan'), gate('publish', { earlyAvailable: false })]);
  assert.ok(button);
  await page.press(button);
  await page.flush();
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => call.body), [early('work'), early('plan')]);
  const opened = await mount([gate('work', { provisional: true, early: true, earlyAvailable: false }), gate('plan', { earlyAvailable: false })]);
  assert.equal(opened.button, undefined);
  assert.match(opened.page.text(), /あなたが初めから開けています。/);
  const keys = Object.keys(NOAH_BUNSHIN_MESSAGES).filter((key) => key === label || key.startsWith('次のボタンを押すと、「{work}」と「{plan}」だけは、初めから') || key.startsWith('あなたが初めから開けています'));
  assert.equal(keys.length, 3);
  for (const key of keys) {
    assert.doesNotMatch(key, /承認/);
    assert.equal(NOAH_BUNSHIN_MESSAGES[key].length, 5);
    for (const text of NOAH_BUNSHIN_MESSAGES[key]) {
      assert.ok(text.trim());
      assert.deepEqual([...text.matchAll(/\{\w+\}/g)].map(String).sort(), [...key.matchAll(/\{\w+\}/g)].map(String).sort());
    }
  }
});
