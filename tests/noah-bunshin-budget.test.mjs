import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinBudgeted, BunshinBudgetOut } from '../lib/noah-bunshin-budget.ts';
import { createNoahBunshinStore } from '../lib/noah-bunshin-store.ts';
import { NOAH_BUNSHIN_CLOUD_LIMITS, NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { d1 } from './fixtures/noah/sns.mjs';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const statement = '一覧の見出しは短い方でいい';
const question = '一覧の見出しを短い方に直していい？';
const quote = [{ n: 1, quote: statement }];
const yes = () => [{ topic: 'work', reversible: 'yes', covers: 'all', supports: quote, against: [] }, { checks: [{ n: 1, says: 'allow' }] }];
const today = '2026-12-24';

async function post(w, payload) {
  const result = await w.post(payload);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
}
const typed = (w, pairId, body = statement) => post(w, { action: 'ingest', kind: 'typed', body, givenKind: 'decision', audience: [pairId], consent: true });
const transcript = (body, recordedAt = NOW) => ({ action: 'ingest', kind: 'transcript', body, recordedAt, consent: true });

/** 段階 2 まで開いた組。枠さえあれば、分身は OK を返せる。 */
async function prepare(w) {
  const created = await post(w, { action: 'create', consent: true });
  await post(w, { action: 'settings', answerDecided: true, revision: created.me.revision });
  const { inviteCode } = await post(w, { action: 'invite', label: '聞く相手' });
  w.as(OTHER);
  const { pairs: [{ id }] } = await post(w, { action: 'accept', code: inviteCode, label: '本人' });
  w.as(OWNER);
  await typed(w, id);
  w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,updated_at) VALUES (?,'work',1,?)").run(OWNER, NOW);
  return id;
}
async function ask(w, pairId, text = question) {
  w.as(OTHER);
  const { asked: { id } } = await post(w, { action: 'ask', pairId, topic: 'work', question: text, undo: '見出しを元に戻す', reversible: true });
  w.as(OWNER);
  return w.rows('questions').find((row) => row.id === id);
}
const days = (w) => w.rows('model_days').map(({ day, calls }) => [day, calls]);

void test('分身の枠は、無料の Agent の枠と別の名前で持つ', () => {
  assert.ok(Number.isSafeInteger(NOAH_BUNSHIN_CLOUD_LIMITS.dailyModelCalls) && NOAH_BUNSHIN_CLOUD_LIMITS.dailyModelCalls > 0);
  assert.equal(NOAH_FREE_CLOUD_LIMITS.dailyJobs, 60);
  assert.equal('dailyModelCalls' in NOAH_FREE_CLOUD_LIMITS, false);
});

void test('枠があれば OK を返せる質問も、枠が無ければ本人に聞き、モデルを呼ばない。次の日に枠が戻る', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, dailyModelCalls: 2, replies: [...yes(), ...yes()] });
  const pairId = await prepare(w);
  const first = await ask(w, pairId);
  assert.deepEqual([first.answer_kind, first.answer_value, w.prompts.length], ['decided', 'ok', 2]);
  const other = '短い見出しの一覧でいいですか';
  const out = await ask(w, pairId, other);
  assert.notEqual(out.id, first.id);
  assert.deepEqual([out.answer_kind, out.answer_value, out.answer_reason, out.state, out.topic_effective], ['ask', null, 'unknown', 'waiting', 'work']);
  assert.equal(w.prompts.length, 2);
  assert.ok(w.notices.some(({ who, source }) => who === OWNER && source === 'bunshin-ask:' + out.id));
  // 同じ質問には、モデルを使わずに前の返事をそのまま返す。
  assert.equal((await ask(w, pairId)).id, first.id);
  assert.deepEqual(days(w), [[today, 2]]);
  w.advance(DAY);
  const next = await ask(w, pairId, '見出しは短い方がいいのかな');
  assert.deepEqual([next.answer_kind, next.answer_value], ['decided', 'ok']);
  assert.deepEqual(days(w), [[today, 2], ['2026-12-25', 2]]);
});

void test('1 回目と 2 回目の間で枠が切れても、OK に倒さない', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, dailyModelCalls: 1, replies: yes() });
  const row = await ask(w, await prepare(w));
  assert.deepEqual([row.answer_kind, row.answer_reason, w.prompts.length], ['ask', 'unknown', 1]);
});

void test('枠が 0 でも、本人の答え・取り下げ・種類つきの言葉は動く', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, dailyModelCalls: 0 });
  const pairId = await prepare(w);
  assert.equal(w.rows('statements')[0].state, 'active');
  const waiting = await ask(w, pairId);
  await post(w, { action: 'verdict', questionId: waiting.id, verdict: 'no', revision: waiting.revision });
  const answered = w.rows('questions').find(({ id }) => id === waiting.id);
  assert.deepEqual([answered.state, answered.owner_verdict], ['answered', 'no']);
  assert.equal(w.rows('statements').at(-1).kind, 'boundary');

  // 比べる相手がある言葉は次の日まで new。相手が無い言葉は、その後ろにあっても使えるようになる。
  assert.equal(w.rows('statements').at(-1).state, 'new');
  await typed(w, pairId, 'ZXCV QWERTY BNM');
  assert.equal(w.rows('statements').at(-1).state, 'active');

  const asked = await ask(w, pairId, '来週の集まりは水曜に動かしていい？');
  assert.deepEqual([asked.answer_kind, asked.answer_reason], ['ask', 'reading']);
  w.as(OTHER);
  await post(w, { action: 'withdraw', questionId: asked.id, revision: asked.revision });
  assert.equal(w.rows('questions').find(({ id }) => id === asked.id).state, 'withdrawn');
  assert.deepEqual([w.prompts.length, days(w)], [0, []]);
});

void test('枠が無くても、仮の OK を本人が取り消せて、聞いた人が戻した事を書ける', async (t) => {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true, dailyModelCalls: 2,
    replies: [{ ...yes()[0], covers: 'part' }, yes()[1]] });
  const pairId = await prepare(w);
  w.sql.exec("UPDATE noah_bunshin_owners SET answer_provisional=1; UPDATE noah_bunshin_gates SET provisional_open=1");
  const row = await ask(w, pairId);
  assert.equal(row.state, 'provisional');
  await post(w, { action: 'verdict', questionId: row.id, verdict: 'no', revision: row.revision });
  const revoked = w.rows('questions')[0];
  assert.deepEqual([revoked.state, revoked.undo_state], ['revoked', 'needed']);
  w.as(OTHER);
  await post(w, { action: 'undo', questionId: row.id, result: 'undone', revision: revoked.revision });
  assert.equal(w.rows('questions')[0].undo_state, 'undone');
  assert.equal(w.prompts.length, 2);
});

void test('同時に来ても上限を超えず、読めなかった材料は失敗にならずに次の日に取り込む', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 3 });
  await post(w, { action: 'create', consent: true });
  const bodies = Array.from({ length: 8 }, (_, i) => `私: ${i} 番の資料は青い表紙にする`);
  await Promise.all(bodies.map((body) => post(w, transcript(body))));
  assert.equal(w.prompts.length, 3);
  assert.deepEqual(days(w), [[today, 3]]);
  for (let i = 0; i < 4; i++) await w.service.tick();
  const waiting = w.rows('sources').filter(({ state }) => state === 'pending');
  assert.equal(waiting.length, 5);
  assert.ok(waiting.every(({ attempts, body_cipher }) => attempts === 0 && body_cipher));
  assert.equal(w.prompts.length, 3);
  for (let i = 0; i < 3; i++) { w.advance(DAY); await w.service.tick(); }
  assert.deepEqual(w.rows('sources').map(({ state }) => state), Array(8).fill('empty'));
  assert.equal(w.prompts.length, 8);
  assert.ok(days(w).every(([, calls]) => calls <= 3));
});

void test('比べ直しの途中で枠が切れた言葉は、次の日の tick で使えるようになる', async (t) => {
  const w = bunshinWorld(t, { dailyModelCalls: 1, replies: [{ statements: [{ line: 1, quote: '一覧の見出しは長い方にする', kind: 'decision' }] },
    { relations: [{ new: 1, old: 1, relation: 'differs' }] }] });
  await post(w, { action: 'create', consent: true });
  await post(w, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'decision', consent: true });
  w.advance(1000);
  await post(w, transcript('私: 一覧の見出しは長い方にする', w.now()));
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['active', 'new']);
  w.advance(DAY);
  await w.service.tick();
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['superseded', 'active']);
});

void test('1,000 件が同時に取りに来ても、取れるのは上限まで。表が無い時は 1 件も取れない', async (t) => {
  const w = bunshinWorld(t);
  const store = createNoahBunshinStore({ db: d1(w.sql).db });
  const taken = await Promise.all(Array.from({ length: 1000 }, () => store.takeModelCall(today, 7, NOW)));
  assert.equal(taken.filter(Boolean).length, 7);
  assert.deepEqual(days(w), [[today, 7]]);
  w.sql.exec('DROP TABLE noah_bunshin_model_days');
  assert.equal(await store.takeModelCall(today, 7, NOW), false);
});

void test('数えられない時は呼ばず、モデル自身の失敗は枠切れと混ぜない', async () => {
  let calls = 0;
  const generate = async () => { calls++; throw new Error('model down'); };
  assert.equal(bunshinBudgeted(null, async () => true), null);
  await assert.rejects(bunshinBudgeted(generate, async () => { throw new Error('d1 down'); })({}), BunshinBudgetOut);
  assert.equal(calls, 0);
  await assert.rejects(bunshinBudgeted(generate, async () => true)({}), /model down/);
});
