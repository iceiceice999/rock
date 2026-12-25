// 新しい言葉が続けて入る道（審議 noah-proxy の W-noah-proxy-8、R-noah-proxy-04・11）。文は全部、試験のための偽の文。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_BUNSHIN_MESSAGES } from '../lib/noah-i18n-bunshin.ts';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const short = '一覧の見出しは短い方でいい';
const long = '一覧の見出しは長い方でいい';
const question = '見出しを短い方に直していい？';
const differs = { relations: [{ new: 1, old: 1, relation: 'differs' }] };
const extract = (quote) => ({ statements: [{ line: 1, quote, kind: 'decision' }] });
const match = (quote, covers = 'all') => ({ topic: 'work', reversible: 'yes', covers, supports: [{ n: 1, quote }], against: [] });
const allow = { checks: [{ n: 1, says: 'allow' }] };

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}
const typed = (w, body, days, audience, givenKind = 'decision') => post(w, OWNER,
  { action: 'ingest', kind: 'typed', body, givenKind, audience, recordedAt: NOW - days * DAY, consent: true });
const exported = (w, body, days, audience = []) => post(w, OWNER,
  { action: 'ingest', kind: 'conversation', body, audience, recordedAt: NOW - days * DAY, consent: true });

async function prepare(w, { answers = true } = {}) {
  const { me } = await post(w, OWNER, { action: 'create', consent: true });
  if (answers) await post(w, OWNER, { action: 'settings', revision: me.revision, answerDecided: true, answerProvisional: true });
  const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
  const { pairs: [{ id }] } = await post(w, OTHER, { action: 'accept', code: inviteCode, label: '見本' });
  w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,provisional_open,updated_at) VALUES (?,'work',1,1,?)").run(OWNER, NOW);
  return id;
}
const open = (t) => bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
const askedList = async (w) => (await w.getAs(OTHER)).body.asked;

async function ask(w, pairId, replies = []) {
  w.replies.splice(0, w.replies.length, ...replies);
  const { asked } = await post(w, OTHER, { action: 'ask', pairId, topic: 'work', question, undo: '見出しを元に戻す', reversible: true });
  return { ...(await askedList(w)).find((row) => row.id === asked.id), repeated: asked.repeated };
}

void test('同じ書き出しを 2 回入れても、材料も言葉も増えず、モデルも呼び直さない', async (t) => {
  const w = bunshinWorld(t, { replies: [extract(short)] });
  await post(w, OWNER, { action: 'create', consent: true });
  assert.equal((await exported(w, short, 2)).ingest.state, 'done');
  w.advance(DAY);
  assert.equal((await exported(w, short, 1)).ingest.state, 'duplicate');
  assert.deepEqual([w.rows('sources').length, w.rows('statements').length, w.prompts.length], [1, 1, 1]);
});

void test('古い書き出しを後から入れても、言った日が新しい言葉が勝つ', async (t) => {
  const w = bunshinWorld(t, { replies: [extract(short), extract(long), differs] });
  await post(w, OWNER, { action: 'create', consent: true });
  const confirm = async (body) => {
    const [candidate] = body.me.candidates;
    return post(w, OWNER, { action: 'statement.set', statementId: candidate.id, revision: candidate.revision, op: 'confirm' });
  };
  await confirm(await exported(w, short, 2));
  w.advance(DAY);
  const { me } = await confirm(await exported(w, long, 20));
  assert.deepEqual(w.rows('statements').map(({ state }) => state), ['active', 'superseded']);
  assert.equal(me.wordsUntil, NOW - 2 * DAY);
});

void test('90 日（候補）より古い言葉だけの問いで、前に決めた事の OK も仮の OK も 0', async (t) => {
  for (const [kind, covers] of [['decision', 'all'], ['decision', 'part'], ['preference', 'part']]) {
    for (const [days, answered] of [[91, false], [3, true]]) {
      const w = open(t);
      const pairId = await prepare(w);
      await typed(w, short, days, [pairId], kind);
      const row = await ask(w, pairId, [match(short, covers), allow]);
      assert.equal(row.answer.kind, !answered ? 'ask' : covers === 'all' ? 'decided' : 'provisional', `${kind} ${covers} ${days}`);
      if (!answered) assert.equal(w.rows('questions')[0].answer_reason, 'stale');
    }
  }
});

void test('古い書き出しの言葉は、「私の言葉です」を押しても新しくならず、OK を返さない', async (t) => {
  const w = open(t);
  const pairId = await prepare(w);
  w.replies.push(extract(short));
  const { me: { candidates: [candidate] } } = await exported(w, short, 200, [pairId]);
  const { me } = await post(w, OWNER, { action: 'statement.set', statementId: candidate.id, revision: candidate.revision, op: 'confirm' });
  assert.deepEqual([me.counts.active, me.counts.stale], [1, 1]);
  const row = await ask(w, pairId, [match(short), allow]);
  assert.deepEqual([row.answer.kind, w.rows('questions')[0].answer_reason], ['ask', 'stale']);
});

void test('新しい言葉を入れた後は、同じ問いにも、古い言葉を根拠にした前の OK を返さない', async (t) => {
  const w = open(t);
  const pairId = await prepare(w);
  await typed(w, short, 5, [pairId]);
  const first = await ask(w, pairId, [match(short), allow]);
  assert.deepEqual([first.answer.kind, first.answer.value, first.answer.expired], ['decided', 'ok', false]);
  assert.equal((await ask(w, pairId)).id, first.id); // 根拠が変わらない間は、前の返事のまま。
  w.replies.push(differs);
  await typed(w, long, 1, [pairId]);
  assert.equal((await askedList(w)).find((row) => row.id === first.id).answer.expired, true);
  const next = await ask(w, pairId, [{ topic: 'work', reversible: 'yes', covers: 'none', supports: [], against: [] }]);
  assert.deepEqual([next.repeated, next.answer.kind], [false, 'ask']);
  assert.ok(!w.prompts.at(-1).user.includes(short));
});

void test('仮の OK も、根拠の言葉が置き換わった後は使い回さない', async (t) => {
  const w = open(t);
  const pairId = await prepare(w);
  await typed(w, short, 5, [pairId]);
  const first = await ask(w, pairId, [match(short, 'part'), allow]);
  assert.equal(first.answer.kind, 'provisional');
  w.replies.push(differs);
  await typed(w, long, 1, [pairId]);
  const next = await ask(w, pairId, [{ topic: 'work', reversible: 'yes', covers: 'none', supports: [], against: [] }]);
  assert.deepEqual([next.repeated, next.answer.kind], [false, 'ask']);
});

void test('取り込みの途中と、根拠が 90 日（候補）を越えた後は、同じ問いに前の OK を返さない', async (t) => {
  for (const reading of [true, false]) {
    const w = open(t);
    const pairId = await prepare(w);
    await typed(w, short, reading ? 5 : 89, [pairId]);
    assert.equal((await ask(w, pairId, [match(short), allow])).answer.value, 'ok');
    if (reading) w.sql.prepare("UPDATE noah_bunshin_sources SET state='pending',processed_at=NULL WHERE owner_id=?").run(OWNER);
    else w.advance(2 * DAY);
    const next = await ask(w, pairId, [match(short), allow]);
    assert.deepEqual([next.repeated, next.answer.kind], [false, 'ask']);
    assert.equal(w.rows('questions')[1].answer_reason, reading ? 'reading' : 'stale');
  }
});

void test('返事の日付は、その相手に使ってよい言葉の一番新しい日で、後から変わらない。言葉が無い時と練習中は出さない', async (t) => {
  const w = open(t);
  const pairId = await prepare(w);
  assert.equal((await w.getAs(OWNER)).body.me.wordsUntil, null);
  assert.equal((await ask(w, pairId)).answer.wordsUntil, null);
  w.advance(8 * DAY);
  await typed(w, short, 5, [pairId]);
  await typed(w, '机の色は青にしておく', 1, []); // だれにも見せない言葉の日付は、聞く人に出さない。
  const row = await ask(w, pairId, [match(short), allow]);
  assert.equal(row.answer.wordsUntil, NOW - 5 * DAY);
  assert.equal((await w.getAs(OWNER)).body.me.wordsUntil, NOW - DAY);
  await typed(w, '棚の高さは低めにしておく', 0, [pairId]);
  assert.equal((await askedList(w)).find(({ id }) => id === row.id).answer.wordsUntil, NOW - 5 * DAY);

  const practice = open(t);
  const other = await prepare(practice, { answers: false });
  await typed(practice, short, 5, [other]);
  const waiting = await ask(practice, other, [match(short), allow]);
  assert.deepEqual([waiting.shadow, waiting.answer.wordsUntil], [true, null]);
});

void test('設定の画面と返事に日付が出て、自動ではつながらない事と、渡す 3 つの道が残る', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const said = new Date(2026, 11, 23, 12).getTime();
  const now = new Date(2026, 11, 25, 12).getTime();
  const limits = { sourceChars: 20_000, questionChars: 400, undoChars: 200, noteChars: 200, labelChars: 40 };
  const me = (wordsUntil) => ({ state: 'on', restReason: null, revision: 1, counts: { active: 1, held: 0, aging: 0, stale: 0 }, wordsUntil,
    candidates: [], statements: [], check: null, lag: { count: 0, medianMs: null, p95Ms: null }, rates: [], waiting: [] });
  const reply = (wordsUntil) => ({ id, label: '見本', topic: 'work', question: '見本の質問', state: 'given', createdAt: now, revision: 1,
    answer: { kind: 'decided', value: 'ok', reasonText: '前に決めた事です: 進めてよい。', quotes: [], wordsUntil }, ownerVerdict: null, ownerNote: null });
  const text = async (file, wordsUntil, locale) => {
    const page = screen({ now, locale, fetch: () => ({ body: { open: true, ownerScope: 'fresh-words', pairs: [], limits,
      asked: [reply(wordsUntil)], me: me(wordsUntil) } }) }).mount(file);
    await page.tick(0);
    return page.text();
  };
  const settings = 'components/noah-bunshin-settings.tsx', inbox = 'components/noah-bunshin-inbox.tsx';
  for (const file of [settings, inbox]) {
    assert.match(await text(file, said), /12\/23 までの言葉で答えています。/);
    assert.doesNotMatch(await text(file, null), /までの言葉で答えています/);
    assert.match(await text(file, new Date(2025, 11, 23, 12).getTime()), /2025\/12\/23 までの言葉/);
  }
  const page = await text(settings, said);
  for (const part of ['自動ではつながりません。', 'ここに貼るか書いてください', 'この文を、そのまま 1 つの言葉として入れる', 'もう 1 問答える']) assert.ok(page.includes(part), part);
  for (const key of ['{date} までの言葉で答えています。', '自動ではつながりません。あなたがここに渡した言葉だけが入ります。']) assert.equal(NOAH_BUNSHIN_MESSAGES[key].length, 5);
  assert.match(await text(settings, said, 'en'), /Nothing connects automatically/);
});
