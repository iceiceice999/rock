// 仮の OK の守り（R-noah-proxy-03・07 の検収の直し）。上限での取り消し・自動で閉じた印・お金と外へ出す事。
import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinTopicOfWords, NOAH_BUNSHIN_LIMITS } from '../lib/noah-bunshin.ts';
import { bunshinUndoImpossible } from '../lib/noah-bunshin-early.ts';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const statement = '一覧の見出しは短い方が読みやすいと思う';
const question = '一覧の見出しを短い方に直していい？';
const undo = '見出しを元に戻す';
const world = (t) => bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
const early = (revision = 0) => ({ action: 'gate', which: 'provisional', topic: 'work', open: true, early: true, revision });

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}
const me = async (w) => (await w.getAs(OWNER)).body.me;
const gateOf = (w) => w.rows('gates').find((row) => row.topic === 'work');
const switches = async (w) => post(w, OWNER, { action: 'settings', revision: (await me(w)).revision, answerDecided: true, answerProvisional: true });

// path: 'early' は本人が初めから開けた道、'rate' は割合の道（開けた記録の行が無い）、null は開けない。
async function prepare(w, path = 'early', decided = 0) {
  await post(w, OWNER, { action: 'create', consent: true });
  await switches(w);
  const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
  const { pairs: [{ id }] } = await post(w, OTHER, { action: 'accept', code: inviteCode, label: '本人' });
  await post(w, OWNER, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'preference', audience: [id], consent: true });
  if (path === 'early') await post(w, OWNER, early());
  if (path === 'rate') {
    w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,provisional_open,updated_at) VALUES (?,'work',?,1,?)").run(OWNER, decided, NOW);
  }
  return id;
}

// モデルの台本は、いつも「作業・戻せる・してよい」。
async function ask(w, pairId, input = {}, covers = 'part') {
  w.replies.splice(0, w.replies.length, ({ user }) => ({ topic: 'work', reversible: 'yes', covers, against: [],
    supports: [{ n: Number(user.split('\n').find((line) => line.endsWith(statement))?.split('（')[0]), quote: statement }] }),
  { checks: [{ n: 1, says: 'allow' }] });
  const { asked: { id } } = await post(w, OTHER, { action: 'ask', pairId, topic: 'work', question, undo, reversible: true, ...input });
  w.replies.length = 0;
  return w.rows('questions').find((row) => row.id === id);
}

async function fill(w, total) {
  const seed = w.rows('statements')[0], columns = Object.keys(seed);
  const live = w.rows('statements').filter(({ state }) => ['candidate', 'new', 'active', 'held'].includes(state)).length;
  const add = w.sql.prepare(`INSERT INTO noah_bunshin_statements (${String(columns)}) VALUES (${String(columns.map(() => '?'))})`);
  for (let i = live; i < total; i++) {
    const row = { ...seed, id: '11111111-0000-4000-9000-' + String(i).padStart(12, '0'), state: 'candidate', said_at: seed.said_at - 1 };
    row.text_cipher = await w.cipher.seal(OWNER, 'statement:' + row.id, '見本の言葉 ' + i);
    add.run(...columns.map((name) => row[name]));
  }
}
const liveCount = (w) => w.rows('statements').filter(({ state }) => ['candidate', 'new', 'active', 'held'].includes(state)).length;

void test('an owner with a full statement list can still revoke, and asking again gets a no', async (t) => {
  for (const path of ['early', 'rate']) {
    const w = world(t);
    const pair = await prepare(w, path, 1);
    const row = await ask(w, pair);
    assert.equal(row.state, 'provisional');
    await fill(w, NOAH_BUNSHIN_LIMITS.statementsPerOwner);
    w.replies.push({ relations: [{ new: 1, old: 1, relation: 'unrelated' }] });
    await post(w, OWNER, { action: 'verdict', questionId: row.id, revision: row.revision, verdict: 'no' });
    const asked = (await w.getAs(OTHER)).body.asked[0];
    assert.deepEqual([asked.state, asked.undoState, asked.undo], ['revoked', 'needed', undo]);
    assert.ok(w.notices.some(({ who, source }) => who === OTHER && source === 'bunshin-revoked:' + row.id));
    assert.equal(liveCount(w), NOAH_BUNSHIN_LIMITS.statementsPerOwner + 1);
    // 「だめ」の言葉が new のまま止まらず、答えに使える。
    const boundary = w.rows('statements').find(({ kind }) => kind === 'boundary');
    assert.equal(boundary.state, 'active');
    assert.equal((await me(w)).reading, false);
    // 新しい材料は、これまでどおり上限で止まる。
    await post(w, OWNER, { action: 'ingest', kind: 'typed', body: '別の一覧は広い方が見やすい', givenKind: 'decision', consent: true }, 409);

    w.advance(8 * DAY);
    if (path === 'early') w.sql.prepare('UPDATE noah_bunshin_gates SET decided_open=1,revision=revision+1').run();
    w.replies.push(({ user }) => ({ topic: 'work', reversible: 'yes', covers: 'all', supports: [],
      against: [{ n: Number(user.split('\n').find((line) => line.includes('本人は『だめ』'))?.split('（')[0]), quote: question }] }),
    { checks: [{ n: 1, says: 'forbid' }] });
    const { asked: { id } } = await post(w, OTHER, { action: 'ask', pairId: pair, topic: 'work', question, undo, reversible: true });
    const again = w.rows('questions').find((item) => item.id === id);
    assert.deepEqual([again.answer_kind, again.answer_value], ['decided', 'no']);
  }
});

void test('a full list never blocks taking back a decided OK, but other answers still respect the limit', async (t) => {
  const w = world(t);
  const pair = await prepare(w, 'rate', 1);
  w.sql.prepare("UPDATE noah_bunshin_statements SET kind='decision'").run();
  const given = await ask(w, pair, {}, 'all');
  assert.deepEqual([given.state, given.answer_value], ['given', 'ok']);
  const waiting = await ask(w, pair, { question: '別の見出しの色を直してもよいですか', reversible: false });
  assert.equal(waiting.state, 'waiting');
  await fill(w, NOAH_BUNSHIN_LIMITS.statementsPerOwner);
  await post(w, OWNER, { action: 'verdict', questionId: waiting.id, revision: waiting.revision, verdict: 'ok' }, 409);
  await post(w, OWNER, { action: 'verdict', questionId: given.id, revision: given.revision, verdict: 'no' });
  assert.equal(w.rows('questions').find(({ id }) => id === given.id).outcome, 'miss');
});

void test('an empty source above the limit still finishes', async (t) => {
  const w = world(t);
  await prepare(w);
  await fill(w, NOAH_BUNSHIN_LIMITS.statementsPerOwner - 1);
  await post(w, OWNER, { action: 'ingest', kind: 'transcript', body: '相手: 見本の箱は青い色にする', recordedAt: w.now(), consent: true });
  w.sql.prepare("UPDATE noah_bunshin_sources SET state='pending',processed_at=NULL,body_cipher=? WHERE id=?")
    .run(await w.cipher.seal(OWNER, 'source:' + w.rows('sources').at(-1).id, { lines: [], typed: null }), w.rows('sources').at(-1).id);
  await fill(w, NOAH_BUNSHIN_LIMITS.statementsPerOwner + 1);
  w.advance(DAY / 24);
  await w.service.tick();
  assert.equal(w.rows('sources').at(-1).state, 'empty');
});

void test('an automatically closed topic cannot be opened early after panic or closing it again', async (t) => {
  for (const reason of ['auto_miss', 'auto_undo']) for (const how of ['close', 'panic', 'both']) for (const table of [true, false]) {
    const w = world(t);
    await prepare(w, null);
    if (!table) w.sql.exec('DROP TABLE noah_bunshin_gate_openings');
    w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,provisional_open,provisional_closed_reason,updated_at) VALUES (?,'work',0,?,?)").run(OWNER, reason, NOW);
    if (how !== 'close') {
      await post(w, OWNER, { action: 'panic', revision: (await me(w)).revision });
      await post(w, OWNER, { action: 'wake', revision: (await me(w)).revision });
      await switches(w);
    }
    if (how !== 'panic') await post(w, OWNER, { action: 'gate', which: 'provisional', topic: 'work', open: false, revision: gateOf(w).revision });
    assert.deepEqual([gateOf(w).provisional_open, gateOf(w).provisional_closed_reason], [0, reason]);
    assert.equal((await me(w)).gates.find(({ topic }) => topic === 'work').earlyAvailable, false);
    await post(w, OWNER, early(gateOf(w).revision), 409);
  }
});

void test('two real misses on the rate path keep the topic out of the early path after panic', async (t) => {
  const w = world(t);
  const pair = await prepare(w, 'rate');
  // 取り消した後の似た質問は、新しい「だめ」が勝って仮の OK にならないので、2 件とも先に出してから取り消す。
  const rows = [];
  for (const text of [question, '一覧の見出しは短い方で確定しますか？']) rows.push(await ask(w, pair, { question: text }));
  for (const row of rows) {
    assert.equal(row.state, 'provisional');
    w.replies.push({ relations: [{ new: 1, old: 1, relation: 'unrelated' }] });
    await post(w, OWNER, { action: 'verdict', questionId: row.id, revision: row.revision, verdict: 'no' });
  }
  assert.equal(gateOf(w).provisional_closed_reason, 'auto_miss');
  await post(w, OWNER, { action: 'panic', revision: (await me(w)).revision });
  await post(w, OWNER, { action: 'wake', revision: (await me(w)).revision });
  await switches(w);
  await post(w, OWNER, early(gateOf(w).revision), 409);
});

void test('a topic only the owner closed can still be opened early after panic', async (t) => {
  const w = world(t);
  await prepare(w);
  await post(w, OWNER, { action: 'panic', revision: (await me(w)).revision });
  assert.equal(gateOf(w).provisional_closed_reason, 'owner');
  await post(w, OWNER, { action: 'wake', revision: (await me(w)).revision });
  await switches(w);
  await post(w, OWNER, early(gateOf(w).revision));
  assert.equal(gateOf(w).provisional_open, 1);
});

void test('money, sending out and impossible restorations stay with the owner even when the model calls them work', async (t) => {
  for (const path of ['early', 'rate']) {
    for (const [input, reason] of [
      [{ question: '一覧の見出しを短い方に直すため、業者にお金を渡していい？' }, 'topic'],
      [{ question: '一覧の見出しを短い方に直すソフトを注文していい？' }, 'topic'],
      [{ question: '一覧の見出しを短い方に直した版をメールで客に出していい？' }, 'topic'],
      [{ undo: '業者に払った代金を返金してもらう' }, 'topic'],
      [{ undo: '戻せません' }, 'not_reversible'],
    ]) {
      const w = world(t);
      const row = await ask(w, await prepare(w, path), input);
      assert.deepEqual([row.answer_kind, row.answer_reason, row.state], ['ask', reason, 'waiting'], path + JSON.stringify(input));
    }
    const w = world(t);
    assert.equal((await ask(w, await prepare(w, path))).state, 'provisional');
  }
});

void test('the restoration wording and the added topic words are read as written', () => {
  for (const text of ['戻せません', '戻せない。', '元に戻らない', '元には戻りません', '取り消せない', '取消不可', '取り消しできません', '元に戻す事が 出来ません',
    '元に戻す方法はありません', '戻しようがない', '元通りにはならない', '後戻りできない', '復元できない', 'やり直せない', '戻せるか分からない', '戻し方が分かりません',
    '戻し方は不明', 'もどせない', '不可逆です', 'なし', '特にない', '無理です', 'できません', 'Cannot be undone', "can't undo", 'Irreversible', 'none']) {
    assert.equal(bunshinUndoImpossible(text), true, text);
  }
  for (const text of [null, undo, '前の版に戻す', '保存した版から復元する', '戻すだけなので、ほかに影響は無い', '設定を元の値に直す', '変更を取り消す', '順番を前の並びにする',
    'git revert で戻す', 'revert the significant change']) assert.equal(bunshinUndoImpossible(text), false, String(text));
  for (const [text, topic] of [['お金を渡す', 'money'], ['ソフトを注文する', 'money'], ['代金を返金', 'money'], ['契約を結ぶ', 'contract'], ['発注する', 'contract'],
    ['客にメールする', 'publish'], ['DMで伝える', 'publish'], ['先方に連絡して進める', 'publish'], ['SNSに投稿', 'publish'],
    ['README の見出しを直す', null], ['admin の一覧を直す', null], ['送り仮名を直す', null], ['連絡先の表を整える', null]]) assert.equal(bunshinTopicOfWords(text), topic, text);
});
