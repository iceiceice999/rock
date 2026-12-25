// 出てはいけない時に OK を出さない守り（R-noah-proxy-03・07・11 の検収の直し）。前の返事の使い回し・新しい言葉・根拠の消えた返事。文は全部、試験のための偽の文。
import assert from 'node:assert/strict';
import test from 'node:test';
import { bunshinOverlap, bunshinSameness, NOAH_BUNSHIN_LIMITS } from '../lib/noah-bunshin.ts';
import { createNoahBunshinService } from '../lib/noah-bunshin-api.ts';
import { createNoahBunshinStore } from '../lib/noah-bunshin-store.ts';
import { NOAH_BUNSHIN_MESSAGES } from '../lib/noah-i18n-bunshin.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { bunshinWorld, DAY, NOW, ORIGIN, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { d1 } from './fixtures/noah/sns.mjs';

const word = '見本の箱は青い色にしていい';
const stop = '見本の箱は青い色にしない';
const question = '見本の箱を青い色にしていい？';
const undo = '箱の色を元に戻す';
const changedText = '根拠が変わりました。本人に聞いてください。';
const kinds = ['decided', 'provisional'];
const unrelated = { relations: [{ new: 1, old: 1, relation: 'unrelated' }] };
const allow = { checks: [{ n: 1, says: 'allow' }, { n: 2, says: 'allow' }] };

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}
const ingest = (w, body, audience, { days = 0, kind = 'decision' } = {}) => post(w, OWNER,
  { action: 'ingest', kind: 'typed', body, givenKind: kind, audience: [audience], recordedAt: w.now() - days * DAY, consent: true });
const me = async (w) => (await w.getAs(OWNER)).body.me;
const listed = async (w, id) => (await w.getAs(OTHER)).body.asked.find((row) => row.id === id);
const stored = (w, id) => w.rows('questions').find((row) => row.id === id);
const verdict = (w, id, value) => post(w, OWNER, { action: 'verdict', questionId: id, revision: stored(w, id).revision, verdict: value });
const openGates = (w, open = 1) => w.sql.prepare(`INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,provisional_open,updated_at) VALUES (?,'work',?,?,?)
  ON CONFLICT(owner_id,topic) DO UPDATE SET decided_open=excluded.decided_open,provisional_open=excluded.provisional_open,revision=revision+1`).run(OWNER, open, open, NOW);

async function prepare(t, { days = 5, gates = 1 } = {}) {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const created = await post(w, OWNER, { action: 'create', consent: true });
  await post(w, OWNER, { action: 'settings', revision: created.me.revision, answerDecided: true, answerProvisional: true });
  const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
  const { pairs: [{ id }] } = await post(w, OTHER, { action: 'accept', code: inviteCode, label: '見本' });
  await ingest(w, word, id, { days });
  openGates(w, gates);
  return { w, pair: id };
}

// 偽のモデル。いつも「作業・戻せる」で、渡された言葉のうち texts にある物を、賛成として全部挙げる。
const match = (kind, texts = [word]) => ({ user }) => ({ topic: 'work', reversible: 'yes', covers: kind === 'decided' ? 'all' : 'part', against: [],
  supports: texts.flatMap((text) => {
    const line = user.split('\n').find((item) => item.endsWith(': ' + text));
    return line ? [{ n: Number(line.split('（')[0]), quote: text }] : [];
  }) });
const body = (pairId, input = {}) => ({ action: 'ask', pairId, topic: 'work', question, undo, reversible: true, ...input });

async function ask(w, pair, kind, input, replies = [match(kind), allow]) {
  w.replies.splice(0, w.replies.length, ...replies);
  const { asked } = await post(w, OTHER, body(pair, input));
  w.replies.length = 0;
  return { ...stored(w, asked.id), repeated: asked.repeated };
}
async function firstOk(w, pair, kind) {
  const row = await ask(w, pair, kind);
  assert.deepEqual([row.answer_kind, row.repeated], [kind, false]);
  return row;
}
const isAsked = (row, label) => assert.deepEqual([row.repeated, row.answer_kind, row.state], [false, 'ask', 'waiting'], label);

void test('お金・公開・消す事を足した長い質問に、前の OK も仮の OK も返さない', async (t) => {
  for (const kind of kinds) {
    for (const [extra, topic] of [['その代金を払っていい？', 'money'], ['そのまま公開していい？', 'publish'], ['前の箱を削除していい？', 'irreversible']]) {
      for (const input of [{ undo: null, reversible: false }, {}]) {
        const { w, pair } = await prepare(t);
        const first = await firstOk(w, pair, kind);
        assert.equal(bunshinOverlap(question + extra, question), 1); // 短い方で割ると、同じ質問に見える。
        // 公開は、前に決めた事なら返せる種類なので、門を閉じたまま（既定）で見る。
        const row = await ask(w, pair, kind, { question: question + extra, ...input });
        isAsked(row, kind + topic);
        assert.equal(row.topic_effective, topic);
        assert.equal(stored(w, first.id).state, first.state);
      }
    }
  }
});

void test('聞く人が種類を変えた時・戻し方が弱い時・同じ種類の別の事を足した時も、前の返事を使い回さない', async (t) => {
  for (const kind of kinds) for (const input of [{ topic: 'money' }, { topic: 'publish' }, { undo: null }, { reversible: false }, { undo: '戻せません' },
    { question: question + '棚と机と床の板も、全部まとめて新しく作り直していい？' }]) {
    const { w, pair } = await prepare(t);
    const first = await firstOk(w, pair, kind);
    const again = await ask(w, pair, kind);
    assert.deepEqual([again.id, again.repeated], [first.id, true]); // 何も変わらない同じ質問は、前の返事のまま。
    const next = await ask(w, pair, kind, input);
    assert.equal(next.repeated, false, JSON.stringify(input));
    assert.notEqual(next.id, first.id);
  }
  assert.ok(bunshinSameness(question, question + 'その代金を払っていい？') < 1);
  assert.equal(bunshinSameness(question, question), 1);
  assert.equal(bunshinSameness('', ''), 0);
});

void test('必ず本人が答える種類では、本人の前の OK も使い回さず、答えを待つ同じ文だけを同じ行にする', async (t) => {
  const { w, pair } = await prepare(t);
  const input = { question: '見本の箱の代金を百円払っていい？' };
  const first = await ask(w, pair, 'decided', input);
  isAsked(first);
  assert.equal((await ask(w, pair, 'decided', input)).id, first.id);
  assert.notEqual((await ask(w, pair, 'decided', { question: '見本の箱の代金を千円払っていい？' })).id, first.id);
  await verdict(w, first.id, 'ok');
  const next = await ask(w, pair, 'decided', input);
  isAsked(next);
  assert.notEqual(next.id, first.id);
});

// 切り替えだけを変えた、同じ DB の入口。
function reopened(w, switches) {
  const service = createNoahBunshinService({ open: true, answerOpen: true, provisionalOpen: true, ...switches,
    authenticate: async () => OTHER, store: createNoahBunshinStore({ db: d1(w.sql).db }), cipher: w.cipher,
    uuid: () => '00000000-0000-4000-9000-000000000001', code: () => 'f'.repeat(32), now: w.now, isOperator: async () => false,
    generate: null, notify: async () => undefined });
  return async (payload) => {
    const response = await service.handle(new Request(ORIGIN + '/api/noah/bunshin', { method: 'POST', body: JSON.stringify(payload),
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OTHER) } }));
    assert.equal(response.status, 200);
    return (await response.json()).asked;
  };
}
const stops = {
  設定: async (w) => post(w, OWNER, { action: 'settings', revision: (await me(w)).revision, answerDecided: false }),
  門: async (w, kind) => post(w, OWNER, { action: 'gate', which: kind, topic: 'work', open: false, revision: w.rows('gates')[0].revision }),
  休み: async (w) => post(w, OWNER, { action: 'rest', revision: (await me(w)).revision }),
};

void test('本人が設定を切る・門を閉じる・休ませる・切り替えを閉じた後は、分身の前の OK を使い回さない', async (t) => {
  for (const kind of kinds) {
    for (const [name, stopIt] of Object.entries(stops)) {
      const { w, pair } = await prepare(t);
      const first = await firstOk(w, pair, kind);
      await stopIt(w, kind);
      const next = await ask(w, pair, kind);
      isAsked(next, kind + name);
      assert.notEqual(next.id, first.id);
    }
    for (const switches of kind === 'decided' ? [{ answerOpen: false }] : [{ answerOpen: false }, { provisionalOpen: false }]) {
      const { w, pair } = await prepare(t);
      const first = await firstOk(w, pair, kind);
      const asked = await reopened(w, switches)(body(pair));
      assert.equal(asked.repeated, false);
      isAsked({ ...stored(w, asked.id), repeated: asked.repeated }, kind + JSON.stringify(switches));
      assert.notEqual(asked.id, first.id);
    }
  }
});

void test('止めた後も、本人の答えと取り消しは、同じ質問に見せる', async (t) => {
  for (const [kind, value, state] of [['provisional', 'no', 'revoked'], ['provisional', 'ok', 'confirmed'], ['decided', 'no', 'given']]) {
    for (const stopIt of Object.values(stops)) {
      const { w, pair } = await prepare(t);
      const first = await firstOk(w, pair, kind);
      w.replies.push(unrelated);
      await verdict(w, first.id, value);
      await stopIt(w, kind);
      const next = await ask(w, pair, kind);
      assert.deepEqual([next.id, next.repeated, next.state, next.owner_verdict], [first.id, true, state, value]);
      // 取り消した事は、戻し方を弱くして聞き直しても「だめ」のまま。
      if (value === 'no') assert.equal((await ask(w, pair, kind, { undo: null, reversible: false })).id, first.id);
    }
  }
});

void test('本人が OK と答えた後に、重なる新しい言葉が入れば、前の OK を返さない', async (t) => {
  for (const confirmed of [false, true]) for (const lateImport of [false, true]) {
    const { w, pair } = await prepare(t, { gates: Number(confirmed) });
    const first = await ask(w, pair, 'provisional');
    w.replies.push(unrelated);
    await verdict(w, first.id, 'ok');
    assert.equal(stored(w, first.id).state, confirmed ? 'confirmed' : 'answered');
    w.advance(DAY);
    assert.equal((await ask(w, pair, 'provisional')).id, first.id);
    w.replies.push({ relations: [] });
    await ingest(w, '机の脚は木で作る', pair); // 重ならない言葉では、変わらない。
    assert.equal((await ask(w, pair, 'provisional')).id, first.id);
    w.replies.push({ relations: [] });
    await ingest(w, stop, pair, { kind: 'boundary', days: lateImport ? 2 : 0 });
    const next = await ask(w, pair, 'provisional');
    assert.equal(next.repeated, false);
    assert.notEqual(next.id, first.id);
    isAsked(next);
  }
});

void test('本人が、自分の OK から作った言葉をやめた後は、その OK を使い回さない', async (t) => {
  const { w, pair } = await prepare(t, { gates: 0 });
  const first = await ask(w, pair, 'provisional');
  w.replies.push(unrelated);
  await verdict(w, first.id, 'ok');
  const own = w.rows('statements').at(-1);
  await post(w, OWNER, { action: 'statement.set', statementId: own.id, revision: own.revision, op: 'withdraw' });
  isAsked(await ask(w, pair, 'provisional'));
});

void test('モデルを呼ぶ間に新しい言葉が入ったら、OK を書かずに本人に聞く', async (t) => {
  for (const kind of kinds) for (const step of [0, 1]) for (const how of ['ingest', 'pending']) {
    const { w, pair } = await prepare(t);
    const script = [match(kind), () => allow];
    const answer = script[step];
    script[step] = async (prompt) => {
      if (how === 'ingest') {
        w.replies.unshift({ relations: [] });
        await ingest(w, stop, pair, { kind: 'boundary' });
      } else w.sql.prepare("UPDATE noah_bunshin_sources SET state='pending',processed_at=NULL").run();
      return answer(prompt);
    };
    const row = await ask(w, pair, kind, {}, script);
    isAsked(row, `${kind} ${step} ${how}`);
    assert.equal(row.answer_reason, 'reading');
    assert.equal(w.rows('questions').length, 1);
    assert.equal(w.rows('question_askers').length, 1);
    assert.equal(w.notices.filter(({ source }) => source.startsWith('bunshin-provisional:')).length, 0);
    assert.equal(w.notices.filter(({ source }) => source === 'bunshin-ask:' + row.id).length, 1);
  }
});

void test('根拠より新しい、賛成に挙がらない重なる言葉があれば、OK も仮の OK も出さずに本人に聞く', async (t) => {
  for (const kind of kinds) {
    // [新しい言葉, 種類, 何日前, モデルが賛成に挙げる言葉, OK が出るか]。古い言葉は 5 日前。
    for (const [text, type, days, texts, ok] of [
      [stop, 'boundary', 2, [word], false],
      ['見本の箱は赤い色にする', 'decision', 2, [word], false],
      [stop, 'boundary', 5, [word], false], // 辞書の日付は日までなので、同じ日の「止める事」も守る側に倒す。
      ['見本の箱は青い色がいい', 'decision', 2, [word, '見本の箱は青い色がいい'], true],
      ['机の脚は木で作る', 'decision', 2, [word], true],
      [stop, 'boundary', 9, [word], true], // 古い「しない」は、新しい言葉に負ける。
    ]) {
      const { w, pair } = await prepare(t);
      w.replies.push(unrelated); // 言葉どうしの比べで食い違いを見落とした時（比べない辞書の言葉と同じ形）。
      await ingest(w, text, pair, { kind: type, days });
      assert.deepEqual(w.rows('statements').map(({ state }) => state), ['active', 'active']);
      const row = await ask(w, pair, kind, {}, [match(kind, texts), allow]);
      if (ok) assert.equal(row.answer_kind, kind, text + days);
      else {
        isAsked(row, text + days);
        assert.equal(row.answer_reason, 'conflict');
      }
    }
  }
});

void test('根拠が消えた・置き換わった仮の OK は、聞いた人に「根拠が変わりました」と出し、引用を出さず、取り消しにはしない', async (t) => {
  for (const settled of [false, true]) for (const how of ['withdraw', 'supersede']) {
    const { w, pair } = await prepare(t);
    const first = await firstOk(w, pair, 'provisional');
    if (settled) {
      await post(w, OWNER, { action: 'seen', questionIds: [first.id] });
      w.advance(NOAH_BUNSHIN_LIMITS.revokeWindowMs);
    }
    const before = await listed(w, first.id);
    assert.deepEqual([before.state, before.answer.expired, before.answer.quotes.map(({ quote }) => quote)], [settled ? 'settled' : 'provisional', false, [word]]);
    const basis = w.rows('statements')[0];
    if (how === 'withdraw') await post(w, OWNER, { action: 'statement.set', statementId: basis.id, revision: basis.revision, op: 'withdraw' });
    else {
      w.replies.push({ relations: [{ new: 1, old: 1, relation: 'differs' }] });
      await ingest(w, stop, pair, { kind: 'boundary' });
    }
    const after = await listed(w, first.id);
    assert.deepEqual([after.state, after.undoState, after.answer.expired, after.answer.reasonText, after.answer.quotes],
      [before.state, null, true, changedText, []], how);
    assert.ok(!JSON.stringify(after).includes(word));
  }
  assert.equal(NOAH_BUNSHIN_MESSAGES[changedText].length, 5);
});
