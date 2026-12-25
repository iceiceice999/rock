import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PEER_COMPUTE_LIMITS, PeerCutError, askPeerCompute, peerComputeClosed, peerModel, peerPromptProblem } from '../lib/eve-peer-compute.ts';
import { NOAH_MODELS, NOAH_PHONE_MODELS } from '../lib/noah-model-catalog.mjs';

const model = NOAH_PHONE_MODELS[0], now = Date.parse('2026-12-25T12:00:00+09:00'), day = 86_400_000;
const open = { env: { EVE_PEER_COMPUTE: 'on' }, review: { task: 182, decision: 'try', reviewedAt: now - day } };
const peer = (deviceId, patch = {}) => ({ deviceId, modelId: model.id, modelDigest: model.digest, ...patch });
const reply = (body, patch = {}) => ({ requestId: body.requestId, modelDigest: body.modelDigest, text: '海の水には塩が溶けているからです。', ...patch });

/** 偽の相手と、記録の代わり。sent に、相手へ渡した物を全部残す。 */
function world({ gate = open, answer = async (_device, body) => reply(body) } = {}) {
  const books = new Map(), w = { sent: [], gate, now, books };
  w.ports = {
    gate: () => w.gate,
    now: () => w.now,
    ask: async (deviceId, body, signal) => { w.sent.push({ deviceId, body }); return answer(deviceId, body, signal); },
    ledger: { async update(owner, change) { const { rows, result } = change(books.get(owner) ?? []); books.set(owner, rows); return result; } },
  };
  w.ask = (patch = {}) => askPeerCompute({ owner: 'owner-a', requestId: randomUUID(), prompt: '海の水はなぜしょっぱいですか。短く答えてください。', privateWords: ['見本太郎'], modelId: model.id, peers: [peer('peer-1'), peer('peer-2'), peer('peer-3')], ...patch }, w.ports);
  w.devices = () => w.sent.map(item => item.deviceId);
  return w;
}
const refused = reason => ({ ok: false, reason });

void test('モデルを取り込んでいない携帯に、短い答えが 1 回返る。相手に渡すのは、番号・モデル・文・長さだけ', async () => {
  const w = world(), requestId = randomUUID();
  assert.deepEqual(await w.ask({ requestId }), { ok: true, answer: '海の水には塩が溶けているからです。', draft: true });
  assert.deepEqual(w.sent, [{ deviceId: 'peer-1', body: { requestId, modelId: model.id, modelDigest: model.digest, prompt: '海の水はなぜしょっぱいですか。短く答えてください。', maxChars: PEER_COMPUTE_LIMITS.answerChars } }]);
});

void test('設定が閉じている時と、本人が測定を見て「試す」と決めた印が無い時は、送信 0 回・記録 0 件', async () => {
  const review = open.review;
  for (const [gate, reason] of [
    [{ env: {}, review }, 'closed'], [{ env: { EVE_PEER_COMPUTE: 'true' }, review }, 'closed'],
    [{ ...open, review: null }, 'not-reviewed'], [{ ...open, review: { ...review, decision: 'stop' } }, 'not-reviewed'],
    [{ ...open, review: { ...review, task: 180 } }, 'not-reviewed'], [{ ...open, review: { ...review, reviewedAt: now + 1 } }, 'not-reviewed'],
    [{ ...open, review: { ...review, reviewedAt: Number.NaN } }, 'not-reviewed'],
  ]) {
    const w = world({ gate });
    assert.deepEqual(await w.ask(), refused(reason));
    assert.deepEqual([w.sent.length, w.books.size], [0, 0]);
  }
  assert.equal(peerComputeClosed(open, now), null);
});

void test('個人の情報と秘密らしい物が入った文は、1 回も送らない', async () => {
  const cases = {
    personal: ['test@example.com に送る文を作って', 'ｔｅｓｔ＠ｅｘａｍｐｌｅ．ｃｏｍ に返事', '@sample_user に返事を書いて', '090-0000-0000 にかける時の話し方', '〒000-0000 の近く', '0000 0000 0000 0000 は正しい番号？',
      '2000年1月1日生まれ。生年月日から占って', '東京都見本区の天気', '見本さんへのお礼の文', '見本様へのお礼の文', '見 本 太 郎 の紹介文', '見本\u200b太郎の紹介文', '私は薬を飲んでいます。食べてよい物は？', '死にたい', 'My name is Sample', 'https://example.com/a を要約して'],
    secret: ['パスワードは abc です', 'パ ス ワ ー ド を覚えて', 'sk-abcdefghijklmnop1234 を確かめて', 'Bearer abcdefghijklmnop', '社外秘の資料を要約して', 'my secret is here'],
  };
  for (const [reason, prompts] of Object.entries(cases)) for (const prompt of prompts) {
    const w = world();
    assert.deepEqual(await w.ask({ prompt }), refused(reason), prompt);
    assert.equal(w.sent.length, 0);
  }
  const w = world();
  assert.deepEqual(await w.ask({ privateWords: null }), refused('personal'), '本人の言葉を読めなかった時');
  assert.deepEqual(await w.ask({ prompt: ' ' }), refused('empty'));
  assert.deepEqual(await w.ask({ prompt: 'あ'.repeat(PEER_COMPUTE_LIMITS.promptChars + 1) }), refused('too-long'));
  assert.deepEqual(await w.ask({ requestId: '見本太郎-1' }), refused('bad-request'), '番号にも個人の情報を入れない');
  assert.equal(w.sent.length, 0);
});

void test('ふつうの短い質問は、止めない', () => {
  for (const prompt of ['海の水はなぜしょっぱいですか。', '「ありがとう」を英語で言うと？', '1,000 円の 8 % は？', '皆さんへの朝のあいさつを 1 文で', 'お客様への短いお礼の文', 'この製品の仕様の書き方', '薬という漢字の読み方', '12 月の季語を 3 つ'])
    assert.equal(peerPromptProblem(prompt, []), null, prompt);
});

void test('台帳に無いモデル・無検閲のモデル・hash が違う相手には、頼まない', async () => {
  const unfiltered = NOAH_MODELS.find(row => row.unfiltered);
  for (const [modelId, reason] of [[unfiltered.id, 'model-unfiltered'], [unfiltered.createdFrom.id, 'model-unfiltered'], ['qwen-abliterated:1b', 'model-unfiltered'], ['unknown:1b', 'model-not-listed']]) {
    const w = world();
    assert.deepEqual(await w.ask({ modelId, peers: [peer('peer-1', { modelId, modelDigest: unfiltered.digest })] }), refused(reason));
    assert.equal(w.sent.length, 0);
  }
  for (const row of [...NOAH_MODELS, ...NOAH_PHONE_MODELS]) assert.equal(peerModel(row.id).ok, !row.unfiltered);
  const w = world();
  const wrong = [peer('peer-1', { modelDigest: '0'.repeat(64) }), peer('peer-2', { modelId: unfiltered.id })];
  assert.deepEqual(await w.ask({ peers: wrong }), refused('no-peer'));
  assert.equal(w.books.get('owner-a').length, 0, '頼んでいないので、数えない');
  assert.equal((await w.ask({ peers: [...wrong, peer('peer-3')] })).ok, true);
  assert.deepEqual(w.devices(), ['peer-3']);
});

void test('同じ番号は 1 回だけ数え、送り直さずに同じ答えを返す。違う文には使えない', async () => {
  const w = world(), requestId = randomUUID();
  const first = await w.ask({ requestId });
  assert.deepEqual(await w.ask({ requestId }), first);
  w.now += day;
  assert.deepEqual(await w.ask({ requestId, peers: [] }), first, '日が変わっても、相手がいなくても同じ');
  assert.deepEqual(await w.ask({ requestId, prompt: '空はなぜ青いですか。' }), refused('other-input'));
  assert.deepEqual([w.sent.length, w.books.get('owner-a').length], [1, 1]);
});

void test('同じ番号を同時に頼んでも、送るのは 1 回。結果が分からないままの番号も、送り直さない', async () => {
  const w = world(), requestId = randomUUID();
  const results = await Promise.all([w.ask({ requestId }), w.ask({ requestId })]);
  assert.deepEqual(results.map(result => result.ok), [true, false]);
  assert.equal(results[1].reason, 'asking');
  assert.equal(w.sent.length, 1);
  const [row] = w.books.get('owner-a');
  w.books.set('owner-a', [{ requestId, inputSha256: row.inputSha256, day: row.day, state: 'asking' }]);
  assert.deepEqual(await w.ask({ requestId }), refused('asking'));
  assert.equal(w.sent.length, 1);
});

void test('相手が途中で切れたら、同じ番号で別の端末へ 1 回だけ頼み直す。数えるのは 1 回', async () => {
  const w = world({ answer: async (deviceId, body) => { if (deviceId === 'peer-1') throw new PeerCutError(); return reply(body); } });
  assert.equal((await w.ask({ peers: [peer('peer-1'), peer('peer-1'), peer('peer-2')] })).ok, true);
  assert.deepEqual(w.devices(), ['peer-1', 'peer-2']);
  assert.equal(w.sent[0].body.requestId, w.sent[1].body.requestId);
  assert.equal(w.books.get('owner-a').length, 1);

  const down = world({ answer: async () => { throw new PeerCutError(); } }), requestId = randomUUID();
  assert.deepEqual(await down.ask({ requestId }), refused('peer-cut'));
  assert.deepEqual(await down.ask({ requestId }), refused('peer-cut'));
  assert.deepEqual(down.devices(), ['peer-1', 'peer-2'], '3 台目には頼まない');
  const alone = world({ answer: async () => { throw new PeerCutError(); } });
  assert.deepEqual(await alone.ask({ peers: [peer('peer-1')] }), refused('peer-cut'));
  assert.equal(alone.sent.length, 1, '同じ端末には頼み直さない');
});

void test('黙った相手は時間切れにして、別の端末へ頼む', async () => {
  const cut = [];
  const w = world({ answer: async (deviceId, body, signal) => {
    if (deviceId !== 'peer-1') return reply(body);
    signal.addEventListener('abort', () => cut.push(deviceId));
    return new Promise(() => {});
  } });
  assert.equal((await w.ask({ timeoutMs: 20 })).ok, true);
  assert.deepEqual([w.devices(), cut], [['peer-1', 'peer-2'], ['peer-1']]);
});

void test('断られた時・合わない答え・本人が止めた時・途中で設定が閉じた時は、別の端末へ回さない', async () => {
  const answers = [
    ['peer-failed', async () => { throw new Error('refused'); }],
    ['bad-answer', async (_device, body) => reply(body, { modelDigest: '0'.repeat(64) })],
    ['bad-answer', async (_device, body) => reply(body, { requestId: randomUUID() })],
    ['bad-answer', async (_device, body) => reply(body, { text: '' })],
    ['bad-answer', async (_device, body) => reply(body, { text: 'あ'.repeat(PEER_COMPUTE_LIMITS.answerChars + 1) })],
    ['bad-answer', async () => null],
  ];
  for (const [reason, answer] of answers) {
    const w = world({ answer });
    assert.deepEqual(await w.ask(), refused(reason));
    assert.equal(w.sent.length, 1);
  }
  const stop = new AbortController();
  const stopped = world({ answer: async () => { stop.abort(); return new Promise(() => {}); } });
  assert.deepEqual(await stopped.ask({ signal: stop.signal }), refused('stopped'));
  assert.equal(stopped.sent.length, 1);
  const closing = world({ answer: async () => { closing.gate = { ...open, env: {} }; throw new PeerCutError(); } });
  assert.deepEqual(await closing.ask(), refused('closed'));
  assert.equal(closing.sent.length, 1);
});

void test('1 人が 1 日に頼めるのは 20 回（候補）まで。同時に頼んでも超えない。次の日（日本の日付）と、ほかの人は別に数える', async () => {
  const w = world();
  const results = await Promise.all(Array.from({ length: PEER_COMPUTE_LIMITS.perDay + 3 }, () => w.ask()));
  assert.equal(PEER_COMPUTE_LIMITS.perDay, 20);
  assert.equal(results.filter(result => result.ok).length, 20);
  assert.deepEqual(results.at(-1), refused('daily-limit'));
  assert.equal(w.sent.length, 20);
  assert.equal((await w.ask({ owner: 'owner-b' })).ok, true);
  w.now = Date.parse('2026-12-25T23:59:59+09:00');
  assert.deepEqual(await w.ask(), refused('daily-limit'));
  w.now += 1_000;
  assert.equal((await w.ask()).ok, true);
});
