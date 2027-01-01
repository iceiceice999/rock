import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfirmGame, makeGame, runGame } from '../lib/eve-game-engine.ts';
import { createGameSelection } from '../lib/eve-game-selection.ts';

const owner = 'owner-v1:' + '1'.repeat(64);
const other = 'owner-v1:' + '2'.repeat(64);
const cheap = '@cf/openai/gpt-oss-20b';
const reasoning = '@cf/openai/gpt-oss-120b';
const candidates = [cheap, reasoning];
const input = { owner, target: 'ios', genre: 'jump', idea: '空を飛ぶ試作' };
const stage = { index: 0, target: input.target, genre: input.genre };
const replies = ['空の道|ミナ|木の実|3', '5|1801|2|左へ|右へ|前へ|帰る|登る|下る', 'BOUNDARY'];
const access = { owner, allowed: () => true, remaining: () => true, refused() {} };

function memoryStorage() {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

function teach(selection, model, validity, elapsedMs, scope = stage) {
  for (const valid of validity) selection.record({ ...scope, model, valid, elapsedMs });
}

void test('history compares formats first and time second within the exact scope', () => {
  const storage = memoryStorage();
  const selection = createGameSelection(owner, storage);
  teach(selection, cheap, [true, false, true], 10);
  teach(selection, reasoning, [true, true, true], 20);
  assert.equal(createGameSelection(owner, storage).pick(stage, candidates, cheap), reasoning);
  for (const change of [{index:1},{target:'android'},{genre:'rpg'}]) {
    assert.equal(selection.pick({ ...stage, ...change }, candidates, cheap), undefined);
  }
  assert.equal(createGameSelection(other, storage).pick(stage, candidates, cheap), undefined);
  assert.equal(selection.pick(stage, [cheap], cheap), undefined);
  const next = { ...stage, index: 1 };
  teach(selection, cheap, [true, true, true], 70, next);
  teach(selection, reasoning, [true, true, true], 80, next);
  assert.equal(selection.pick(next, candidates, reasoning), cheap);
});

void test('no selection from sparse, expired, malformed or unauthorized history', () => {
  const storage = memoryStorage();
  const selection = createGameSelection(owner, storage);
  teach(selection, cheap, [false, false], 100);
  teach(selection, reasoning, [true, true, true], 140);
  assert.equal(selection.pick(stage, candidates, cheap), undefined);
  teach(selection, 'unapproved-model', [true, true, true], 0);
  teach(selection, cheap, [true], -1);
  const [key, data] = [...storage.values][0];
  const rows = JSON.parse(data);
  assert.equal(rows.length, 5);
  storage.setItem(key, JSON.stringify(rows.map(row => ({ ...row, recordedAt: 1 }))));
  assert.equal(selection.pick(stage, candidates, cheap), undefined);
  storage.setItem(key, '['.repeat(32_001));
  assert.equal(selection.pick(stage, candidates, cheap), undefined);
  teach(selection, cheap, Array(40).fill(true), 100);
  assert.equal(JSON.parse(storage.getItem(key)).length, 12);
  assert.ok(!storage.getItem(key).includes(input.idea));
});

void test('format failure waits for manual retry and prefers a different eligible model', async () => {
  const checkpoint = { answers: [], models: [] };
  const calls = [];
  const progress = [];
  await assert.rejects(makeGame(input, candidates, async model => {
    calls.push(model);
    return 'malformed';
  }, step => progress.push(step), checkpoint), /出力形式/u);
  assert.deepEqual(calls, [cheap]);
  assert.deepEqual(checkpoint.answers, []);
  const result = await makeGame(input, candidates, async model => {
    const reply = replies[calls.length - 1];
    calls.push(model);
    return reply;
  }, step => progress.push(step), checkpoint);
  assert.deepEqual(calls, [cheap, reasoning, reasoning, cheap]);
  assert.equal(progress[1].basis, 'retry');
  assert.equal(checkpoint.lastInvalid, undefined);
  assert.equal(result.test, 'boundary');
});

void test('runGame selects from scoped history without adding history to its requests', async () => {
  const selection = createGameSelection(owner, memoryStorage());
  teach(selection, cheap, [false, false, true], 100);
  teach(selection, reasoning, [true, true, true], 110);
  const progress = [];
  const posts = [];
  const request = async (_url, init) => {
    if (init.method !== 'POST') return Response.json({ ownerScope: owner, models: candidates });
    const payload = JSON.parse(init.body);
    assert.deepEqual(Object.keys(payload), ['id','model','game','messages','confirm']);
    assert.equal(payload.game,true);
    return Response.json({ ownerScope: owner, reply: replies[posts.push(payload.model) - 1] });
  };
  await runGame(input, access, { answers: [], models: [], selection }, step => progress.push(step),
    new AbortController().signal, true, request);
  assert.deepEqual(posts, [reasoning, reasoning, cheap]);
  assert.equal(progress[0].basis, 'history');
});

void test('refusal, confirmation, authentication, quota and abort leave no fallback sample', async () => {
  for (const {data, code, pattern} of [
    {data:{ refused: true, reply: 'no' }, code:200, pattern:/引き受けなかった/u},
    {data:{ reply: 'I cannot help with that request.' }, code:200, pattern:/引き受けなかった/u},
    {data:{ confirmationRequired: true }, code:409, pattern:ConfirmGame},
    {data:{ error: '利用枠がありません' }, code:429, pattern:/利用枠/u},
    {data:{ error: '認証が必要です' }, code:401, pattern:/認証/u},
    {data:null, code:0, pattern:/aborted/u},
  ]) {
    let count = 0;
    const controller = new AbortController();
    const storage = memoryStorage();
    const checkpoint = { answers: [], models: [], selection: createGameSelection(owner, storage) };
    await assert.rejects(runGame(input, access, checkpoint, () => {}, controller.signal, false, async (_url, init) => {
      if (init.method !== 'POST') return Response.json({ ownerScope: owner, models: candidates });
      count += 1;
      if (!code) {
        controller.abort();
        controller.signal.throwIfAborted();
      }
      return Response.json({ ...data, ownerScope: owner }, { status: code });
    }), pattern);
    assert.equal(count, 1);
    assert.deepEqual(checkpoint.answers, []);
    assert.equal(checkpoint.lastInvalid, undefined);
    assert.equal(storage.values.size, 0);
  }
});
