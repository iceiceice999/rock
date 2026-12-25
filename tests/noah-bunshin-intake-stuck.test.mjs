import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_BUNSHIN_INTAKE as INTAKE } from '../lib/noah-bunshin-intake.ts';
import { NOAH_BUNSHIN_LIMITS as L } from '../lib/noah-bunshin.ts';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const minute = 60_000;
const BLUE = '見本の箱は青い色にする', SHELF = '見本の棚は二段の形にする';
const SHORT = '一覧の見出しは短い方でいい', LONG = '一覧の見出しは長い方でいい', MIDDLE = '一覧の見出しは中くらいでいい';
const twoWords = () => ({ statements: [{ line: 1, quote: BLUE, kind: 'decision' }, { line: 2, quote: SHELF, kind: 'decision' }] });
const many = (reply) => Array.from({ length: 300 }, () => reply);

async function post(w, actor, payload) {
  const { status, body } = await w.postAs(actor, payload);
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}
const create = (w, actor = OWNER) => post(w, actor, { action: 'create', consent: true });
const typed = (w, body, actor = OWNER) => post(w, actor, { action: 'ingest', kind: 'typed', body, givenKind: 'decision', recordedAt: NOW, consent: true });
const transcript = (w, body, actor = OWNER) => post(w, actor, { action: 'ingest', kind: 'transcript', body, recordedAt: NOW, consent: true });
const calls = (w) => w.rows('model_days').reduce((sum, row) => sum + row.calls, 0);
const states = (w, owner = OWNER) => w.rows('statements').filter(({ owner_id }) => owner_id === owner).map(({ state }) => state);
const changes = (w) => w.sql.prepare('SELECT total_changes() AS n').get().n;
async function ticks(w, count) {
  for (let i = 0; i < count; i++) { w.advance(minute); await w.service.tick(); }
}
/** 今ある 1 行を写して、言葉の数だけを増やす。文は行ごとに暗号にする。 */
async function fill(w, count) {
  const row = w.rows('statements')[0];
  const names = Object.keys(row);
  const add = w.sql.prepare(`INSERT INTO noah_bunshin_statements(${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`);
  for (let i = 0; i < count; i++) {
    const id = crypto.randomUUID();
    const copy = { ...row, id, text_cipher: await w.cipher.seal(row.owner_id, 'statement:' + id, SHORT) };
    add.run(...names.map((name) => copy[name]));
  }
}
async function nearlyFull(t, count, replies = many(twoWords)) {
  const w = bunshinWorld(t, { dailyModelCalls: 50, replies });
  await create(w);
  await typed(w, SHORT);
  await fill(w, count - 1);
  return w;
}
/** 種類つきの材料が、取り込みの途中で切れて残った形にする。 */
async function leaveGiven(w, actor, body, received) {
  const id = crypto.randomUUID();
  const sealed = await w.cipher.seal(actor, 'source:' + id, { lines: [{ n: 1, speaker: 'owner', text: body }], typed: body });
  w.sql.prepare(`INSERT INTO noah_bunshin_sources(id,owner_id,kind,given_kind,body_cipher,body_sha256,consent,recorded_at,received_at,state)
    VALUES (?,?,'typed','decision',?,?,1,?,?,'pending')`).run(id, actor, sealed, (id + id).replaceAll('-', '').slice(0, 64), NOW, received);
}

void test('空きが 1 つの時は、入る分だけ入れて 1 回で終わり、モデルを呼び直さない', async (t) => {
  const w = await nearlyFull(t, L.statementsPerOwner - 1);
  await transcript(w, `私: ${BLUE}\n私: ${SHELF}`);
  await ticks(w, 10);
  const source = w.rows('sources').at(-1);
  assert.deepEqual([source.state, source.statements, source.body_cipher], ['done', 1, null]);
  assert.equal(w.rows('statements').length, L.statementsPerOwner);
  assert.deepEqual([w.prompts.length, calls(w)], [1, 1]);
});

void test('空きが無い時は、モデルを呼ばずに失敗になり、本文を消す', async (t) => {
  const w = await nearlyFull(t, L.statementsPerOwner - 1);
  await transcript(w, '私: ' + 'あ'.repeat(900) + ('\n私: ' + 'い'.repeat(900)).repeat(5)); // その場では読まない長さ
  assert.equal(w.rows('sources').at(-1).state, 'pending');
  await typed(w, 'ZXCV QWERTY BNM');
  assert.equal(w.rows('statements').length, L.statementsPerOwner);
  await ticks(w, 10);
  const source = w.rows('sources').find(({ kind }) => kind === 'transcript');
  assert.deepEqual([source.state, source.attempts, source.body_cipher], ['failed', L.sourceRetries, null]);
  assert.deepEqual([w.prompts.length, calls(w)], [0, 0]);
});

void test('モデルを呼んでいる間に空きが無くなっても、呼び直しを続けない', async (t) => {
  let w = null;
  const replies = many(async () => { await fill(w, 2); return twoWords(); });
  w = await nearlyFull(t, L.statementsPerOwner - 2, replies);
  await transcript(w, `私: ${BLUE}\n私: ${SHELF}`);
  await ticks(w, 10);
  assert.equal(w.rows('sources').at(-1).state, 'failed');
  assert.deepEqual([w.prompts.length, calls(w)], [1, 1]);
});

void test('保留中の 2 つに関係する 3 つ目は、本人が答えるまでモデルを呼ばず、答えた後の合図で比べる', async (t) => {
  const differs = ({ user }) => ({ relations: [1, 2].filter((n) => user.includes(`O${n}:`)).map((old) => ({ new: 1, old, relation: 'differs' })) });
  const w = bunshinWorld(t, { dailyModelCalls: 50, replies: many(differs) });
  await create(w);
  await typed(w, SHORT);
  await typed(w, LONG);
  assert.deepEqual(states(w), ['held', 'held']);
  const before = calls(w);
  w.advance(1_000);
  await typed(w, MIDDLE);
  await ticks(w, 30);
  assert.deepEqual(states(w), ['held', 'held', 'new']);
  assert.deepEqual([calls(w), w.prompts.length], [before, before]);

  const { me: { check } } = (await w.getAs(OWNER)).body;
  await post(w, OWNER, { action: 'check.answer', checkId: check.id, answer: 'new', revision: check.revision });
  await ticks(w, 1);
  assert.equal(calls(w), before + 1);
  assert.equal(states(w).includes('new'), false);
});

/** 進まない 50 人の後ろに、比べる相手の無い言葉を 1 つ持つ 51 人目を置く。 */
async function behindFifty(t, options, last = OTHER) {
  const w = bunshinWorld(t, options);
  for (let i = 0; i < INTAKE.tickMax; i++) {
    await create(w, 'stuck-' + i);
    for (const body of options.bodies) await typed(w, body, 'stuck-' + i);
    assert.equal(states(w, 'stuck-' + i).at(-1), 'new');
  }
  await create(w, last);
  await typed(w, SHORT, last);
  w.sql.prepare("UPDATE noah_bunshin_statements SET state='new',usable_at=NULL,updated_at=? WHERE owner_id=?").run(NOW + 5_000, last);
  return w;
}
void test('枠切れで進まない 50 人がいても、51 人目の言葉が使えるようになる', async (t) => {
  const w = await behindFifty(t, { dailyModelCalls: 0, bodies: [SHORT, LONG] });
  const revisions = w.rows('statements').filter(({ owner_id }) => owner_id !== OTHER).map(({ revision }) => revision);
  await ticks(w, 2);
  assert.deepEqual(states(w, OTHER), ['active']);
  assert.deepEqual(w.rows('statements').filter(({ owner_id }) => owner_id !== OTHER).map(({ revision }) => revision), revisions,
    '見ただけの言葉の版は変えない');
});
void test('保留の答えを待つ 50 人がいても、51 人目の言葉が使えるようになる', async (t) => {
  const w = await behindFifty(t, { dailyModelCalls: 10_000, bodies: [SHORT, LONG, MIDDLE],
    replies: many({ relations: [{ new: 1, old: 1, relation: 'differs' }] }) });
  const before = calls(w);
  await ticks(w, 2);
  assert.deepEqual(states(w, OTHER), ['active']);
  assert.equal(calls(w), before);
});

void test('枠が無い合図は、待ちが 100 件あっても印を書き続けず、種類つきの材料だけを進める', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 0 });
  for (let i = 0; i < 100; i++) {
    await create(w, 'waiting-' + i);
    await transcript(w, `私: ${i} 番の資料は青い表紙`, 'waiting-' + i);
  }
  await create(w, OTHER);
  await leaveGiven(w, OTHER, SHORT, NOW + 30_000);
  await ticks(w, 1);
  assert.equal(w.rows('sources').at(-1).state, 'done');
  assert.deepEqual(states(w, OTHER), ['active']);

  const before = changes(w);
  await ticks(w, 10);
  assert.ok(changes(w) - before <= 10 * 2, `${changes(w) - before} 行を書いた`); // 枠を確かめる 1 件の、印を取る・外す
  assert.equal(w.rows('sources').filter(({ state, attempts }) => state === 'pending' && attempts === 0).length, 100);
  assert.equal(w.prompts.length, 0);
});

void test('枠が無い合図は、全員を見られる数の比べ直しでは 1 行も書かず、枠が戻れば比べる', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 1, replies: many({ relations: [{ new: 1, old: 1, relation: 'same' }] }) });
  await create(w, OTHER);
  await typed(w, SHORT, OTHER);
  await typed(w, LONG, OTHER); // 今日の 1 回を使う
  await create(w);
  await typed(w, SHORT);
  await typed(w, LONG);
  assert.deepEqual([states(w), calls(w)], [['active', 'new'], 1]);
  const before = changes(w);
  await ticks(w, 10);
  assert.equal(changes(w), before);
  w.advance(DAY);
  await w.service.tick();
  assert.deepEqual([states(w), calls(w)], [['superseded', 'active'], 2]);
});

void test('読めなかった材料は印を外すので、印の期限を待たずに次の合図で取り直す', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 50, replies: [new Error('model down'), { statements: [{ line: 1, quote: BLUE, kind: 'decision' }] }] });
  await create(w);
  await transcript(w, '私: ' + BLUE);
  assert.deepEqual([w.rows('sources')[0].state, w.rows('sources')[0].attempts], ['pending', 1]);
  assert.ok(minute < INTAKE.claimMs);
  await ticks(w, 1);
  assert.deepEqual([w.rows('sources')[0].state, w.prompts.length], ['done', 2]);
});

void test('比べ直しは、合図の始めから 150 秒を過ぎたら新しく始めず、残りを次の合図に回す', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 50, replies: many(() => { w.advance(minute); return { relations: [] }; }) });
  const owners = Array.from({ length: 5 }, (_, i) => 'slow-' + i);
  for (const owner of owners) {
    await create(w, owner);
    await typed(w, SHORT, owner);
    await typed(w, LONG, owner);
  }
  w.sql.prepare("UPDATE noah_bunshin_statements SET state='new',usable_at=NULL WHERE rowid % 2 = 0").run();
  const left = () => w.rows('statements').filter(({ state }) => state === 'new').length;
  assert.equal(left(), 5);
  await w.service.tick();
  assert.equal(left(), 2); // 0・60・120 秒に始めた 3 人だけ
  await w.service.tick();
  assert.equal(left(), 0);
});
