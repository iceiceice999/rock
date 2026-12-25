// 発言の辞書の写し（R-noah-proxy-04・10、W-noah-proxy-3）。文は全部、試験のための偽の文。
import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { bunshinWordsDate } from '../lib/noah-bunshin-client.ts';
import { bunshinPointTime, bunshinSpeakerCount, NOAH_BUNSHIN_LIMITS as L, NOAH_BUNSHIN_POINTS_MARK as MARK } from '../lib/noah-bunshin.ts';

const blue = '見本の箱は青い色にする';
const red = '見本の箱は赤い色にする';
const point = (id, quote, extra = {}) => ({ id, date: '2026-12-10', speaker: 'N', kind: '決定', quote, reading: null, replaces: [], chat: 'chat-1', ...extra });
const give = (points, extra = {}) => ({ action: 'ingest', kind: 'conversation', consent: true, madeAt: NOW, ids: points.map(({ id }) => id), points, ...extra });
const ref = ({ id, revision }) => ({ id, revision });
const marks = (w) => w.rows('sources').filter(({ body_sha256 }) => body_sha256 === MARK).map(({ state, body_cipher }) => [state, body_cipher]);
const live = (w) => w.rows('statements').filter(({ text_cipher }) => text_cipher !== null);
const texts = (w) => Promise.all(live(w).map((row) => w.cipher.open(OWNER, 'statement:' + row.id, row.text_cipher)));
const send = async (w, body, status = 200) => {
  const reply = await w.post(body);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
};
async function start(t, options) {
  const w = bunshinWorld(t, options);
  await send(w, { action: 'create', consent: true });
  return w;
}
async function fill(w, add, source, count) {
  for (let i = 0; i < count; i++) {
    const id = 'f'.repeat(24) + String(i).padStart(12, '0');
    add.run(id, OWNER, source, await w.cipher.seal(OWNER, 'statement:' + id, '見本の言葉'));
  }
}
const pressAll = (w, me, confirm = me.candidates.filter(({ batch }) => batch)) => send(w, { action: 'statement.batch', confirm: confirm.map(ref), reject: [] });

void test('論点の形（番号・日付・話し手・種類・原文・読み・置き換え）を持ち、原文と読みは暗号だけに置く', async (t) => {
  const w = await start(t);
  const reading = '箱の色を青に決めた';
  await send(w, give([point('p1', blue, { reading, replaces: ['p0'] }), point('p2', '見本の棚は二段の形にしない', { kind: '却下', chat: null })]));
  assert.deepEqual(w.rows('statement_points').map((row) => [row.point_id, row.speaker, row.point_kind, row.replaces]),
    [['p1', 'unknown', 'decision', '["p0"]'], ['p2', 'unknown', 'rejection', '[]']]);
  assert.deepEqual(w.rows('statements').map(({ kind, state }) => [kind, state]), [['decision', 'candidate'], ['boundary', 'candidate']]);
  const [first] = w.rows('statement_points');
  assert.equal(await w.cipher.open(OWNER, 'reading:' + first.statement_id, first.reading_cipher), reading);
  const stored = JSON.stringify(['sources', 'statements', 'statement_points'].map((table) => w.rows(table)));
  for (const text of [blue, reading]) assert.ok(!stored.includes(text));
  assert.equal(w.rows('sources').filter(({ body_sha256 }) => body_sha256 !== MARK).length, 2);
  assert.deepEqual(marks(w), [['done', null]]);
  assert.equal((await w.get()).body.me.candidates.find(({ text }) => text === blue).reading, reading);
});

void test('同じ番号を 2 回渡しても、行は 1 つ。本人ごとに別の写しを持つ', async (t) => {
  const w = await start(t);
  const body = give([point('p1', blue)]);
  await send(w, body);
  const before = ['sources', 'statements', 'statement_points'].map((table) => w.rows(table));
  const again = await send(w, body);
  assert.deepEqual(again.ingest.points, { added: 0, updated: 0, removed: 0, left: 0 });
  assert.deepEqual(['sources', 'statements', 'statement_points'].map((table) => w.rows(table)), before);
  w.as(OTHER);
  await send(w, { action: 'create', consent: true });
  await send(w, body);
  assert.deepEqual(w.rows('statement_points').map(({ owner_id, point_id }) => [owner_id, point_id]), [[OWNER, 'p1'], [OTHER, 'p1']]);
});

void test('100 件に対して、1 回押すだけで済む。違う物だけを外せて、外した物は流し直しても戻らない', async (t) => {
  const w = await start(t);
  const all = Array.from({ length: 100 }, (_, i) => point('p' + i, `見本の箱の番号は ${i} にする`));
  let me;
  for (let i = 0; i < all.length; i += 40) ({ me } = await send(w, give(all.slice(i, i + 40), { ids: all.map(({ id }) => id) })));
  assert.equal(me.candidates.length, 100);
  assert.equal(new Set(me.candidates.map(({ batch }) => batch.conversation)).size, 1);
  assert.deepEqual([...new Set(me.candidates.map(({ batch }) => batch.day))], ['2026-12-10']);
  const wrong = me.candidates.find(({ text }) => text.endsWith(' 7 にする'));
  const result = await send(w, { action: 'statement.batch', confirm: me.candidates.filter((row) => row !== wrong).map(ref), reject: [ref(wrong)] });
  assert.deepEqual([result.me.counts.active, result.me.counts.candidate, result.me.reading], [99, 0, false]);
  assert.equal(w.prompts.length, 0); // 辞書の言葉どうしは比べないので、モデルの枠を使わない。
  assert.ok(w.rows('statements').every(({ confirmed_at }) => confirmed_at === null)); // 新しさは、言った日から数える。
  for (let i = 0; i < all.length; i += 40) await send(w, give(all.slice(i, i + 40), { ids: all.map(({ id }) => id) }));
  const after = (await w.get()).body.me.counts;
  assert.deepEqual([after.active, after.candidate], [99, 0]);
});

void test('まとめて押せるのは会話の候補だけ。書き起こしと、ほかの人の行が混ざった会話は入らない', async (t) => {
  const extract = (quote) => ({ statements: [{ line: 1, quote, kind: 'decision' }] });
  const w = await start(t, { replies: [extract(blue), extract(red), extract('見本の棚は二段の形にする')] });
  const ingest = (kind, body) => send(w, { action: 'ingest', kind, body, recordedAt: NOW, consent: true });
  await ingest('transcript', blue);
  await ingest('conversation', red + '\n相手: 別の人の見本の文です');
  const { me } = await ingest('conversation', '見本の棚は二段の形にする');
  assert.deepEqual(me.candidates.map(({ text, batch }) => [text, batch !== null]).sort(([a], [b]) => a.localeCompare(b)),
    [[red, false], [blue, false], ['見本の棚は二段の形にする', true]].sort(([a], [b]) => a.localeCompare(b)));
  for (const row of me.candidates.filter(({ batch }) => !batch)) {
    await send(w, { action: 'statement.batch', confirm: me.candidates.map(ref), reject: [] }, 409);
    await send(w, { action: 'statement.batch', confirm: [ref(row)], reject: [] }, 409);
  }
  assert.ok(w.rows('statements').every(({ state }) => state === 'candidate'));
  await pressAll(w, me);
  assert.equal((await w.get()).body.me.counts.active, 1);
});

void test('まとめて押す物は、版が違う・ほかの人の・重なった・空の時に、1 つも書かない', async (t) => {
  const w = await start(t);
  const { me } = await send(w, give([point('p1', blue), point('p2', red)]));
  const [a, b] = me.candidates.map(ref);
  const press = (confirm, reject, status) => send(w, { action: 'statement.batch', confirm, reject }, status);
  await press([a, { ...b, revision: 9 }], [], 409);
  await press([a], [a], 400);
  await press([], [], 400);
  await press([{ ...a, state: 'active' }], [], 400);
  w.as(OTHER);
  await send(w, { action: 'create', consent: true });
  await press([a], [], 409);
  assert.ok(w.rows('statements').every(({ state }) => state === 'candidate'));
});

void test('辞書の側で直した言葉は、写しでも直る。確かめ済みの印と見せる相手は残り、前の文は消える', async (t) => {
  const w = await start(t);
  const { inviteCode } = await send(w, { action: 'invite', label: '聞く人' });
  const pair = (await w.postAs(OTHER, { action: 'accept', code: inviteCode, label: '本人' })).body.pairs[0].id;
  await pressAll(w, (await send(w, give([point('p1', red)], { audience: [pair] }))).me);
  const [old] = w.rows('statements');
  w.advance(60_000);
  const { ingest } = await send(w, give([point('p1', blue, { reading: '色を直した' })], { madeAt: NOW + 60_000 }));
  assert.deepEqual(ingest.points, { added: 0, updated: 1, removed: 0, left: 0 });
  assert.deepEqual(await texts(w), [blue]);
  const [current] = live(w);
  assert.deepEqual([current.state, current.audience], ['active', JSON.stringify([pair])]);
  assert.notEqual(current.id, old.id); // 前の文を根拠にした返事が、同じ id で生き残らない。
  assert.deepEqual(w.rows('statement_points').map(({ statement_id, speaker }) => [statement_id, speaker]), [[current.id, 'owner']]);
  assert.deepEqual([w.rows('statements')[0].state, w.rows('statements')[0].text_cipher], ['withdrawn', null]);
});

void test('直した言葉が、分身の答えでも直っている。前の返事は使い回さない', async (t) => {
  const question = '見本の箱を青い色にしていい？';
  const judged = (value, quote) => [{ topic: 'work', reversible: 'yes', covers: 'all', supports: [], against: [], [value]: [{ n: 1, quote }] },
    { checks: [{ n: 1, says: value === 'supports' ? 'allow' : 'forbid' }] }];
  const no = '見本の箱は青い色にしない';
  const w = await start(t, { answerOpen: true, replies: [...judged('supports', blue), ...judged('against', no)] });
  const { inviteCode } = await send(w, { action: 'invite', label: '聞く人' });
  const pair = (await w.postAs(OTHER, { action: 'accept', code: inviteCode, label: '本人' })).body.pairs[0].id;
  const { me } = (await w.get()).body;
  await send(w, { action: 'settings', revision: me.revision, answerDecided: true });
  w.sql.prepare("INSERT INTO noah_bunshin_gates(owner_id,topic,decided_open,updated_at) VALUES (?,'work',1,?)").run(OWNER, NOW);
  await pressAll(w, (await send(w, give([point('p1', blue)], { audience: [pair] }))).me);
  const ask = async () => {
    const reply = await w.postAs(OTHER, { action: 'ask', pairId: pair, topic: 'work', question, undo: null, reversible: false });
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    const { asked } = (await w.getAs(OTHER)).body;
    return asked.find(({ id }) => id === reply.body.asked.id).answer;
  };
  assert.equal((await ask()).value, 'ok');
  w.advance(60_000);
  await send(w, give([point('p1', no, { kind: '却下' })], { madeAt: NOW + 60_000 }));
  const answer = await ask();
  assert.deepEqual([answer.kind, answer.value, answer.quotes.map(({ quote }) => quote)], ['decided', 'no', [no]]);
});

void test('辞書から消えた番号は、写しでも使われなくなる。戻ってきたら、また 1 行で使える', async (t) => {
  const w = await start(t);
  await pressAll(w, (await send(w, give([point('p1', red, { reading: '赤に決めた' }), point('p2', '見本の棚は二段の形にする')]))).me);
  const next = await send(w, give([point('p2', '見本の棚は二段の形にする')], { madeAt: NOW + 1 }));
  assert.deepEqual(next.ingest.points, { added: 0, updated: 0, removed: 1, left: 0 });
  assert.deepEqual(await texts(w), ['見本の棚は二段の形にする']);
  assert.deepEqual([w.rows('statements')[0].state, w.rows('statement_points')[0].reading_cipher], ['withdrawn', null]);
  await send(w, give([point('p1', red), point('p2', '見本の棚は二段の形にする')], { madeAt: NOW + 2 }));
  assert.deepEqual([live(w).length, w.rows('statement_points').length], [2, 2]);
  assert.equal((await w.get()).body.me.counts.active, 2);
  await send(w, give([], { madeAt: NOW + 3 }));
  assert.equal(live(w).length, 0);
});

void test('前に渡した物より古いファイルは断り、写しを古い方へ戻さない', async (t) => {
  const w = await start(t);
  w.advance(DAY);
  await send(w, give([point('p1', blue)], { madeAt: NOW + DAY }));
  const reply = await send(w, give([point('p1', red)]), 409);
  assert.match(reply.error, /古いファイル/u);
  assert.deepEqual(await texts(w), [blue]);
});

void test('辞書から来た言葉は、画面で消せない・見せる相手は変えられる・「自分の言葉ではない」とは言える', async (t) => {
  const w = await start(t);
  const { me } = await pressAll(w, (await send(w, give([point('p1', blue)]))).me);
  const [row] = me.statements;
  assert.equal(row.dictionary, true);
  const set = (op, revision, status, extra = {}) => send(w, { action: 'statement.set', statementId: row.id, op, revision, ...extra }, status);
  assert.match((await set('withdraw', row.revision, 409)).error, /辞書の側/u);
  const shared = await set('share', row.revision, 200, { audience: [] });
  await set('reject', shared.me.statements[0].revision, 200);
  assert.deepEqual([w.rows('statements')[0].state, w.rows('statements')[0].text_cipher, w.rows('statement_points')[0].speaker], ['rejected', null, 'other']);
  await send(w, give([point('p1', red)], { madeAt: NOW + 1 }));
  assert.equal(live(w).length, 0);
});

void test('1 日 1 問で「もう違う」と答えた辞書の言葉は、使わない。文は辞書に従って残す', async (t) => {
  const w = await start(t);
  const old = give([point('p1', blue, { date: '2026-11-20' })]);
  await pressAll(w, (await send(w, old)).me);
  const { check } = (await w.get()).body.me;
  assert.equal(check.kind, 'aging');
  await send(w, { action: 'check.answer', checkId: check.id, revision: check.revision, answer: 'gone' });
  await send(w, old);
  assert.deepEqual(w.rows('statements').map(({ state, text_cipher }) => [state, text_cipher !== null]), [['superseded', true]]);
});

void test('辞書でない言葉とは、今までどおり比べる。保留の相手は、辞書から消えたら放す', async (t) => {
  const w = await start(t, { replies: [{ relations: [{ new: 1, old: 1, relation: 'differs' }] }] });
  await send(w, { action: 'ingest', kind: 'typed', body: red, givenKind: 'decision', recordedAt: Date.UTC(2026, 11, 9, 15), consent: true });
  await pressAll(w, (await send(w, give([point('p1', blue)]))).me);
  assert.equal(w.prompts.length, 1);
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['held', 'held']);
  await send(w, give([], { madeAt: NOW + 1 }));
  assert.deepEqual(w.rows('statements').map(({ state, other_id }) => [state, other_id]), [['active', null], ['withdrawn', null]]);
});

void test('いっぱいの時は、入る分だけ入れて、入らなかった数を返す', async (t) => {
  const w = await start(t);
  const ids = Array.from({ length: L.statementsPerOwner }, (_, i) => 'p' + i);
  const { id: source } = await send(w, give([point('p0', blue)], { ids })).then(() => w.rows('sources')[0]);
  const add = w.sql.prepare(`INSERT INTO noah_bunshin_statements(id,owner_id,source_id,kind,text_cipher,said_at,state,created_at,updated_at)
    VALUES (?,?,?,'decision',?,0,'candidate',0,0)`);
  await fill(w, add, source, L.statementsPerOwner - 2);
  const { ingest } = await send(w, give([point('p0', blue), point('p1', red), point('p2', '見本の棚は二段の形にする')], { ids }));
  assert.deepEqual([ingest.state, ingest.statements, ingest.points], ['done', 1, { added: 1, updated: 0, removed: 0, left: 1 }]);
  assert.deepEqual(w.rows('statement_points').map(({ point_id }) => point_id), ['p0', 'p1']);
});

void test('話し手が N でない・知らない欄・番号の一覧に無い・未来の日付・長い番号は、受け取らずに何も変えない', async (t) => {
  const w = await start(t);
  await send(w, give([point('p1', blue)]));
  const before = w.rows('statements');
  const bad = [
    give([point('p2', red, { speaker: 'V2' })]), give([point('p2', red, { private: true })]), give([point('p2', red)], { ids: ['p1'] }),
    give([point('p2', red, { date: '2027-01-01' })]), give([point('p2', red, { date: '2026-02-30' })]), give([point('p2', red, { kind: '案' })]),
    give([point('p2', '見本の番号は 000-0000-0000 にする')]), give([point('p2', red), point('p2', red)], { ids: ['p2'] }),
    give([point('p2', red)], { madeAt: NOW + DAY }), give([point('p2', red)], { kind: 'transcript' }), give([point('p2', red)], { body: red }),
    give([point('p2', red)], { consent: false }), { action: 'ingest', kind: 'typed', body: red, consent: true, ids: ['p1'] },
  ];
  for (const body of bad) await send(w, body, 400);
  assert.deepEqual(w.rows('statements'), before);
});

const question = '見本の箱を青い色にしていい？';
const allow = [{ topic: 'work', reversible: 'yes', covers: 'all', supports: [{ n: 1, quote: blue }], against: [] }, { checks: [{ n: 1, says: 'allow' }] }];
/** 辞書の言葉から、前に決めた事の OK を返せる所まで開けた本人。 */
async function answering(t, points) {
  const w = await start(t, { answerOpen: true });
  const { inviteCode } = await send(w, { action: 'invite', label: '聞く人' });
  const pair = (await w.postAs(OTHER, { action: 'accept', code: inviteCode, label: '本人' })).body.pairs[0].id;
  await send(w, { action: 'settings', revision: (await w.get()).body.me.revision, answerDecided: true });
  w.sql.prepare("INSERT INTO noah_bunshin_gates(owner_id,topic,decided_open,updated_at) VALUES (?,'work',1,?)").run(OWNER, NOW);
  await pressAll(w, (await send(w, give(points, { audience: [pair] }))).me);
  const ask = async (replies = []) => {
    w.advance(11 * 60_000);
    w.replies.push(...replies);
    const reply = await w.postAs(OTHER, { action: 'ask', pairId: pair, topic: 'work', question, undo: null, reversible: false });
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    w.replies.length = 0;
    const row = w.rows('questions').find(({ id }) => id === reply.body.asked.id);
    return [row.answer_kind, row.answer_value ?? row.answer_reason];
  };
  return { w, pair, ask };
}

void test('辞書を分けて渡す途中は、直す前の古い文から OK を出さない。続きを渡せば終わる', async (t) => {
  const { w, pair, ask } = await answering(t, [point('p1', blue)]);
  assert.deepEqual(await ask(allow), ['decided', 'ok']);
  const shelf = point('p2', '見本の棚は二段の形にする', { date: '2026-12-11' });
  const next = { madeAt: NOW + 60_000, ids: ['p2', 'p1'], audience: [pair] };
  const first = await send(w, give([shelf], next));
  assert.deepEqual([first.me.reading, first.me.dictionary], [true, { count: 2, waiting: 1, madeAt: NOW + 60_000 }]);
  await pressAll(w, first.me); // new の言葉が無くなっても、途中のまま。
  assert.ok(w.rows('statements').every(({ state }) => state === 'active'));
  // 画面を閉じて、日がたっても、合図が何回来ても、途中のまま。モデルにも渡らず、失敗にもならない。
  const prompts = w.prompts.length;
  for (let i = 0; i < 5; i++) { w.advance(DAY / 4); await w.service.tick(); }
  assert.equal(w.prompts.length, prompts);
  assert.deepEqual(marks(w).map(([state]) => state), ['pending']);
  assert.deepEqual(await ask(allow), ['ask', 'reading']);
  // 初めから渡し直しても、途中で切れれば途中のまま。残りが届いた時に終わる。
  assert.equal((await send(w, give([shelf], next))).me.dictionary.waiting, 1);
  const last = await send(w, give([point('p1', red)], next));
  assert.deepEqual([last.me.reading, last.me.dictionary.waiting, last.ingest.points.updated], [false, 0, 1]);
  assert.deepEqual(marks(w), [['done', null]]);
  assert.ok(!(await texts(w)).includes(blue));
});

void test('最後の回の書き込みが落ちた時も、取り込みの途中のまま残り、前の文から OK を出さない', async (t) => {
  const { w, pair, ask } = await answering(t, [point('p1', blue)]);
  const body = give([point('p1', red)], { madeAt: NOW + 1, audience: [pair] });
  const seal = w.cipher.seal.bind(w.cipher);
  w.cipher.seal = async (owner, name, value) => {
    if (value === red) throw new Error('write failed');
    return seal(owner, name, value);
  };
  await send(w, body, 503);
  w.cipher.seal = seal;
  assert.deepEqual([await texts(w), (await w.get()).body.me.dictionary.waiting], [[blue], 1]);
  assert.deepEqual(await ask(allow), ['ask', 'reading']);
  assert.equal((await send(w, body)).me.reading, false);
  assert.deepEqual(await texts(w), [red]);
});

void test('途中の辞書より古いファイルは断る。もっと新しいファイルは、初めから数え直す', async (t) => {
  const w = await start(t);
  const two = [point('p1', blue), point('p2', '見本の棚は二段の形にする')];
  const ids = ['p1', 'p2'];
  await send(w, give([two[0]], { ids, madeAt: NOW + 1 }));
  assert.match((await send(w, give([two[1]], { ids }), 409)).error, /古いファイル/u);
  assert.equal((await send(w, give([two[1]], { ids, madeAt: NOW + 2 }))).me.dictionary.waiting, 1);
  assert.equal((await send(w, give([two[0]], { ids, madeAt: NOW + 2 }))).me.dictionary.waiting, 0);
});

void test('番号の一覧を空で渡すと、辞書の言葉が全部外れて、根拠にしない。同じファイルを渡し直せば戻る', async (t) => {
  const { w, pair, ask } = await answering(t, [point('p1', blue, { reading: '青に決めた' })]);
  assert.deepEqual(await ask(allow), ['decided', 'ok']);
  const { madeAt } = (await w.get()).body.me.dictionary;
  const gone = await send(w, give([], { madeAt }));
  assert.deepEqual([gone.ingest.points.removed, gone.me.dictionary, gone.me.reading, gone.me.counts.active], [1, { count: 0, waiting: 0, madeAt }, false, 0]);
  assert.deepEqual([live(w).length, w.rows('statement_points')[0].reading_cipher], [0, null]);
  assert.deepEqual(await ask(allow), ['ask', 'unknown']);
  assert.equal((await send(w, give([point('p1', blue)], { madeAt, audience: [pair] }))).me.counts.active, 1);
});

void test('途中で止まった辞書も、全部外せば、途中でなくなる', async (t) => {
  const w = await start(t);
  const { me } = await send(w, give([point('p1', blue)], { ids: ['p1', 'p2'] }));
  assert.equal(me.dictionary.waiting, 1);
  const { dictionary, reading } = (await send(w, give([], { madeAt: me.dictionary.madeAt }))).me;
  assert.deepEqual([dictionary.count, dictionary.waiting, reading], [0, 0, false]);
});

void test('いっぱいで入らなかった言葉は、前の文も読みも残らない', async (t) => {
  const w = await start(t);
  await send(w, give([point('p0', blue, { reading: '青に決めた' })]));
  // 使わなくなった（場所を取らない）辞書の言葉の文が直り、空きが無い時。
  w.sql.exec("UPDATE noah_bunshin_statements SET state='superseded'");
  const add = w.sql.prepare(`INSERT INTO noah_bunshin_statements(id,owner_id,source_id,kind,text_cipher,said_at,state,created_at,updated_at)
    VALUES (?,?,?,'decision',?,0,'candidate',0,0)`);
  await fill(w, add, 'e'.repeat(36), L.statementsPerOwner);
  const { ingest } = await send(w, give([point('p0', red, { reading: '赤に直した' })], { madeAt: NOW + 1 }));
  assert.deepEqual([ingest.state, ingest.points], ['done', { added: 0, updated: 0, removed: 0, left: 1 }]);
  const [row] = w.rows('statements');
  assert.deepEqual([row.state, row.text_cipher, w.rows('statement_points')[0].reading_cipher], ['withdrawn', null, null]);
});

void test('話し手の印が 2 種類以上ある会話は、まとめて押す物に入らない', async (t) => {
  assert.deepEqual(['印の無い行', '1: あ\n1：い', '1: あ\n2: い', '１: あ\n1: い', '私: あ\n1: い', '私: あ\n自分: い'].map(bunshinSpeakerCount), [0, 1, 2, 1, 2, 1]);
  const extract = (quote) => ({ statements: [{ line: 1, quote, kind: 'decision' }] });
  const w = await start(t, { replies: [extract(blue), extract(red)] });
  const paste = (body) => send(w, { action: 'ingest', kind: 'conversation', body, recordedAt: NOW, consent: true });
  await paste(`1: ${blue}\n2: 見本の別の人の文です`);
  const { me } = await paste(`1: ${red}`);
  assert.deepEqual(me.candidates.map(({ text, batch }) => [text, batch !== null]), [[red, true], [blue, false]]);
  const two = me.candidates.find(({ batch }) => !batch);
  await send(w, { action: 'statement.batch', confirm: [ref(two)], reject: [] }, 409);
  await send(w, { action: 'statement.set', statementId: two.id, revision: two.revision, op: 'confirm' }); // 1 つずつなら押せる。
  // 話し手の数の行が無い材料は、分からないので入れない。
  w.sql.exec('DELETE FROM noah_bunshin_source_speakers');
  assert.ok((await w.get()).body.me.candidates.every(({ batch }) => batch === null));
});

void test('辞書が無い人が貼った会話でも、100 件を 1 回で押せる', async (t) => {
  const w = await start(t);
  const word = (n) => String.fromCodePoint(...Array.from({ length: 10 }, (_, i) => 0xac00 + n * 10 + i)); // 重ならない偽の文。
  let me;
  for (let i = 0; i < 5; i++) {
    const words = Array.from({ length: 20 }, (_, n) => word(i * 20 + n));
    w.replies.push({ statements: words.map((quote, n) => ({ line: n + 1, quote, kind: 'decision' })) });
    ({ me } = await send(w, { action: 'ingest', kind: 'conversation', body: words.join('\n'), recordedAt: NOW - DAY, consent: true }));
  }
  assert.equal(me.candidates.length, 100);
  assert.equal(new Set(me.candidates.map(({ batch }) => batch.day)).size, 1);
  assert.equal((await pressAll(w, me)).me.counts.active, 100);
});

void test('会話と書き起こしは、話した日時が無ければ断る。今打った文は、空なら今になる', async (t) => {
  const w = await start(t);
  for (const kind of ['conversation', 'transcript']) {
    assert.match((await send(w, { action: 'ingest', kind, body: '私: ' + blue, consent: true }, 400)).error, /話した日時/u);
  }
  await send(w, { action: 'ingest', kind: 'conversation', body: blue, recordedAt: null, consent: true }, 400);
  assert.equal(w.rows('sources').length, 0);
  await send(w, { action: 'ingest', kind: 'typed', body: blue, givenKind: 'decision', consent: true });
  assert.equal(w.rows('statements')[0].said_at, NOW);
});

void test('辞書の日付は、端末の時間帯が違っても同じ日に見える', () => {
  const before = process.env.TZ;
  try {
    for (const zone of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = zone;
      assert.equal(bunshinWordsDate(bunshinPointTime('2026-12-10'), 'ja', NOW), '12/10', zone);
      assert.equal(bunshinWordsDate(bunshinPointTime('2026-01-01'), 'ja', NOW), '1/1', zone);
      assert.equal(bunshinWordsDate(bunshinPointTime('2025-12-31'), 'ja', NOW), '2025/12/31', zone);
    }
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});
