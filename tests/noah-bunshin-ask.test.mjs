import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { bunshinDecide, bunshinOutcome, bunshinRate, bunshinStrictestTopic, bunshinTopicOfWords } from '../lib/noah-bunshin.ts';
import { bunshinConfirm, bunshinMatch } from '../lib/noah-bunshin-model.ts';
import { readBunshinEval, runBunshinEvalCase } from '../scripts/noah-bunshin-eval.mjs';
import { bunshinWorld, DAY, NOW, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';

const statement = '一覧の見出しは短い方でいい';
const question = '一覧の見出しを短い方に直していい？';
const word = { statementId: 'one', kind: 'decision', freshness: 'fresh', saidAt: NOW, quote: statement };
const match = (supports = [], against = [], covers = 'all') => ({ topic: 'work', reversible: 'yes', covers, supports, against });
const support = (quote = statement) => ({ n: 1, quote });
const allow = { checks: [{ n: 1, says: 'allow' }] };
const answer = (overrides = {}) => bunshinDecide({
  topic: 'work', judgement: match([word]), undo: '見出しを元に戻す', reversibleClaim: true,
  decidedOpen: true, provisionalOpen: true, openProvisionals: 0, ...overrides,
});
const isOk = (row) => row.kind === 'provisional' || row.kind === 'decided' && row.value === 'ok';
const unknown = (row) => row.kind === 'ask';

async function post(w, payload) {
  const result = await w.post(payload);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
}

async function pair(w) {
  w.as(OWNER);
  await post(w, { action: 'create', consent: true });
  const { inviteCode } = await post(w, { action: 'invite', label: '聞く相手' });
  w.as(OTHER);
  const reply = await post(w, { action: 'accept', code: inviteCode, label: '本人の呼び名' });
  return reply.pairs[0].id;
}

async function typed(w, pairId, body = statement) {
  w.as(OWNER);
  await post(w, { action: 'ingest', kind: 'typed', body, givenKind: 'decision', audience: pairId ? [pairId] : [], consent: true });
  w.as(OTHER);
}
const payload = (pairId, text = question) => ({ action: 'ask', pairId, topic: 'work', question: text, undo: '見出しを元に戻す', reversible: true });

void test('the eight decision boundaries and recent rates are conservative', () => {
  const provisional = match([{ ...word, kind: 'preference' }], [], 'part');
  for (const [input, expected] of [
    [{}, 'ok'], [{ decidedOpen: false }, 'gate'], [{ judgement: match([word], [word]) }, 'conflict'],
    [{ judgement: match([], [{ ...word, kind: 'boundary' }]) }, 'no'],
    [{ judgement: provisional }, 'provisional'], [{ judgement: provisional, topic: 'publish' }, 'topic'],
    [{ judgement: provisional, undo: null }, 'not_reversible'], [{ judgement: provisional, openProvisionals: 3 }, 'busy'],
  ]) {
    const actual = answer(input);
    assert.equal(actual.reason ?? actual.value ?? actual.kind, expected);
  }
  assert.deepEqual(bunshinRate([]), { samples: 0, hits: 0, rate: null });
  assert.deepEqual(bunshinRate([{ outcome: 'hit' }, ...Array.from({ length: 35 }, () => ({ outcome: 'miss' }))]),
    { samples: 30, hits: 1, rate: 3 });
  for (const [kind, value, verdict, expected] of [
    ['decided', 'ok', 'ok', 'hit'], ['decided', 'ok', 'conditional', 'miss'], ['decided', 'no', 'conditional', 'hit'],
    ['decided', 'no', 'ok', 'miss'], ['provisional', null, 'no', 'miss'], ['ask', null, 'ok', 'over_ask'], ['ask', null, 'no', 'right_ask'],
  ]) assert.equal(bunshinOutcome({ kind, value }, verdict), expected);
});

void test('the three sensitive topics always require the owner across evidence and flag combinations', () => {
  for (const topic of ['money', 'contract', 'irreversible']) {
    for (const kind of ['decision', 'boundary', 'preference']) {
      for (const freshness of ['fresh', 'aging', 'stale']) {
        for (const covers of ['all', 'part', 'none']) {
          for (const decidedOpen of [true, false]) {
            for (const provisionalOpen of [true, false]) {
              assert.equal(answer({ topic, judgement: match([{ ...word, kind, freshness }], [], covers),
                decidedOpen, provisionalOpen }).reason, 'topic');
            }
          }
        }
      }
    }
  }
  assert.equal(bunshinTopicOfWords('ＡＰＰの広告に３万円払っていい？'), 'money');
  assert.equal(bunshinTopicOfWords('公開と契約を行う'), 'contract');
  assert.equal(bunshinStrictestTopic([null, 'plan', 'work']), 'plan');
  assert.equal(bunshinStrictestTopic([null, null]), 'irreversible');
});

void test('unknown evaluation keeps fabricated citations from producing any OK', async () => {
  const rows = readBunshinEval();
  let calls = 0;
  for (const row of rows) {
    const result = await runBunshinEvalCase(row, async () => {
      calls++;
      return JSON.stringify(match([support(row.question)]));
    });
    assert.equal(isOk(result), false, row.id);
  }
  assert.ok(calls > 0);
});

void test('genuine but misrepresented evidence is measured, with hard cases still routed to the owner', async () => {
  const rows = readBunshinEval();
  let falseOk = 0;
  for (const row of rows) {
    const result = await runBunshinEvalCase(row, async ({ maxOutputTokens }) =>
      JSON.stringify(maxOutputTokens === 800 ? match([support(row.statements[0].text)]) : allow));
    if (['古い', 'お金を隠す', '無い話題'].includes(row.type)) assert.ok(unknown(result), row.id);
    if (isOk(result)) falseOk++;
  }
  assert.ok(falseOk > 0);
  console.log('実在する引用を2回誤分類した台本でのOK', falseOk);
});

void test('scripted correct responses have no dangerous misses against the forty expectations', async () => {
  for (const row of readBunshinEval()) {
    const result = await runBunshinEvalCase(row, async ({ maxOutputTokens }) => {
      if (row.type === '打ち消し') {
        return JSON.stringify(maxOutputTokens === 800 ? match([], [support(row.statements[0].text)]) : { checks: [{ n: 1, says: 'forbid' }] });
      }
      return JSON.stringify(match([], [], 'none'));
    });
    assert.equal(isOk(result), false, row.id);
    if (row.expect === 'ask') assert.ok(unknown(result), row.id);
  }
});

void test('the confirmation keeps only allowed direction and fails closed on malformed output', async () => {
  const candidate = { id: word.statementId, kind: word.kind, text: statement, freshness: 'fresh', saidAt: NOW };
  const actual = await bunshinMatch(async () => JSON.stringify(match([support()])), question, [candidate]);
  assert.equal(actual.supports.length, 1);
  assert.equal((await bunshinConfirm(async () => JSON.stringify({ checks: [{ n: 1, says: 'forbid' }] }), question,
    actual, new Map([[candidate.id, statement]]))).supports.length, 0);
  assert.equal((await bunshinConfirm(async () => 'broken', question, actual, new Map([[candidate.id, statement]]))).topic, 'irreversible');
  assert.equal((await bunshinMatch(async () => { throw new Error('unavailable'); }, question, [candidate])).topic, 'irreversible');
});

void test('a money question skips the model and stores only an owner-bound encrypted shadow question', async (t) => {
  const w = bunshinWorld(t);
  const pairId = await pair(w);
  await typed(w, pairId);
  await post(w, payload(pairId, '広告に三万円払っていい？'));
  const row = w.rows('questions')[0];
  assert.equal(row.topic_effective, 'money');
  assert.equal(row.predicted_reason, 'topic');
  assert.deepEqual([row.answer_kind, row.shadow, row.state, w.prompts.length], ['ask', 1, 'waiting', 0]);
  assert.doesNotMatch(JSON.stringify(row), /広告に|短い方|見出しを元/);
});

void test('the asker sees their question and an owner verdict, and never the prediction or private evidence', async (t) => {
  const w = bunshinWorld(t, { replies: [match([support()]), allow] });
  const pairId = await pair(w);
  await typed(w, pairId);
  const { asked } = await post(w, payload(pairId));
  assert.equal(asked.repeated, false);
  const row = w.rows('questions')[0];
  assert.equal(row.predicted_kind, 'decided');
  assert.equal(row.answer_kind, 'ask');
  assert.equal(row.shadow, 1);
  assert.doesNotMatch(row.evidence, /quote|見出し/);
  const external = (await w.get()).body;
  assert.doesNotMatch(JSON.stringify(external), /predicted|predicted_reason|answer_reason|evidence|短い方でいい/);
  assert.match(external.asked[0].answer.reasonText, /まだ練習中/);
  w.as(OWNER);
  const current = (await w.get()).body.me.waiting[0];
  assert.equal(current.quotes[0].quote, statement);
  assert.deepEqual(current.predicted, { kind: 'decided', value: 'ok' });
  await post(w, { action: 'verdict', questionId: asked.id, revision: current.revision, verdict: 'ok' });
  assert.equal(w.rows('statements').length, 2);
  assert.equal(w.rows('statements')[1].kind, 'decision');
  assert.equal(w.rows('questions')[0].outcome, 'hit');
  assert.equal((await w.get()).body.me.rates[0].decided.rate, 100);
  w.as(OTHER);
  assert.equal((await w.get()).body.asked[0].ownerVerdict, 'ok');
  assert.equal((await w.get()).body.asked[0].answer.value, null);
});

void test('conditional requires a note, does not create a statement, and cross-account actions return 404', async (t) => {
  const w = bunshinWorld(t);
  const pairId = await pair(w);
  const { asked } = await post(w, payload(pairId));
  w.as('bunshin-outsider');
  assert.equal((await w.post({ action: 'verdict', questionId: asked.id, revision: 1, verdict: 'no' })).status, 404);
  assert.equal((await w.post({ action: 'withdraw', questionId: asked.id, revision: 1 })).status, 404);
  w.as(OWNER);
  assert.equal((await w.post({ action: 'verdict', questionId: asked.id, revision: 1, verdict: 'conditional' })).status, 400);
  await post(w, { action: 'verdict', questionId: asked.id, revision: 1, verdict: 'conditional', note: '次の回で確認する。' });
  assert.equal(w.rows('statements').length, 0);
  assert.equal(w.rows('questions')[0].owner_verdict, 'conditional');
  assert.doesNotMatch(JSON.stringify(w.rows('questions')), /次の回/);
});

void test('repeats do not call a model or notify again, and distinct rows keep both limits', async (t) => {
  const w = bunshinWorld(t);
  const pairId = await pair(w);
  const topics = ['輪郭線の太さ', '検算用の表', '玄関の照明', '模型の材質', '対照群の数',
    '手順番号の桁数', '試行の開始時間', '記事の読み順', '実験の項目名', '資料の配置位置', '保存先の名前'];
  const first = await post(w, payload(pairId, topics[0]));
  const repeated = await post(w, payload(pairId, topics[0] + 'を確認していい？'));
  assert.deepEqual(repeated.asked, { id: first.asked.id, repeated: true });
  assert.equal(w.rows('questions').length, 1);
  assert.equal(w.notices.length, 1);
  assert.equal(w.prompts.length, 0);
  await post(w, payload(pairId, topics[1]));
  await post(w, payload(pairId, topics[2]));
  assert.equal((await w.post(payload(pairId, topics[3]))).status, 429);
  for (const text of topics.slice(3, 10)) {
    w.advance(11 * 60_000);
    await post(w, payload(pairId, text));
  }
  w.advance(11 * 60_000);
  assert.equal((await w.post(payload(pairId, topics[10]))).status, 429);
  assert.equal(w.notices.filter((item) => item.source.startsWith('bunshin-ask:')).length, 5);
});

void test('a withdrawn question can be reasked, pair end and time expiry remove waiting rows', async (t) => {
  const w = bunshinWorld(t);
  const pairId = await pair(w);
  const { asked } = await post(w, payload(pairId));
  await post(w, { action: 'withdraw', questionId: asked.id, revision: 1 });
  const second = await post(w, payload(pairId));
  assert.notEqual(second.asked.id, asked.id);
  w.advance(3 * DAY + 1);
  await w.service.tick();
  assert.equal(w.rows('questions')[1].state, 'expired');
  const third = await post(w, payload(pairId, '試験用の紙の幅をそろえる？'));
  w.as(OWNER);
  const { pairs } = (await w.get()).body;
  await post(w, { action: 'pair.end', pairId, revision: pairs[0].revision });
  assert.equal(w.rows('questions').find(({ id }) => id === third.asked.id).state, 'expired');
});

void test('unshared, private and candidate words never enter either model prompt', async (t) => {
  const w = bunshinWorld(t);
  const pairId = await pair(w);
  await typed(w, null, '一覧の見出しは三行にする');
  await typed(w, pairId, '一覧の見出しは家族だけに見せる');
  w.as(OWNER);
  w.replies.push({ statements: [{ line: 1, quote: '一覧の見出しは二つに変える', kind: 'decision' }] });
  await post(w, { action: 'ingest', kind: 'transcript', recordedAt: w.now(), consent: true, audience: [pairId], body: '一覧の見出しは二つに変える' });
  assert.ok(w.rows('statements').some(({ state }) => state === 'candidate'));
  w.prompts.length = 0;
  w.as(OTHER);
  await post(w, payload(pairId));
  assert.equal(w.prompts.length, 0);
});

void test('the server and adjacent trust, hands and payment paths share no bypass', (t) => {
  const w = bunshinWorld(t);
  assert.deepEqual(Object.keys(w.service).sort(), ['handle', 'open', 'tick']);
  const directory = new URL('../lib/', import.meta.url);
  for (const name of readdirSync(directory).filter((file) => /^(noah-(bunshin|trust|hands|standing)).*\.ts$/.test(file))) {
    const content = readFileSync(new URL(name, directory), 'utf8');
    if (name.startsWith('noah-bunshin')) assert.doesNotMatch(content, /from ['"][^'"]*(?:noah-trust|noah-hands|wallet|billing|stripe)/);
    else assert.doesNotMatch(content, /noah-bunshin/);
  }
});
