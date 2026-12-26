// node --test test.mjs。ネットワークを使わず、推論を模擬。上限判定には実際の SQLite 文を使う。
import assert from 'node:assert/strict';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test, after, before } from 'node:test';
import worker, { DailyLimit } from './worker.mjs';

const HEAR = 'https://avoado.si/api/eve/voice/v1/hear';
const RUN = 'https://avoado.si/api/eve/voice/v1/run';
const task = { instruction: '日本語で一行に要約して。', input: '紅茶が足りないので買う。' };
const result = '紅茶を買う。';
const response = text => ({ choices: [{ finish_reason: 'stop', message: { content: text } }] });
const voice = (size = 4000) => new Uint8Array(size).fill(0xf7);
const missing = typeof crypto.subtle.timingSafeEqual !== 'function';
before(() => { if (missing) Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual }); });
after(() => { if (missing) delete crypto.subtle.timingSafeEqual; });

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const state = { storage: { sql: { exec(query, ...args) {
    const rows = db.prepare(query).all(...args);
    return { toArray: () => rows };
  } } } };
  let meter = new DailyLimit(state);
  const token = randomBytes(32).toString('hex');
  const calls = [], signals = [];
  const env = {
    DEVICE_SHA256: createHash('sha256').update(token).digest('hex'),
    LIMIT: { getByName(name) { return { fetch(url, init) {
      signals.push({ name, url, init });
      return meter.fetch(new Request(url, init));
    } }; } },
    AI: { async run(model, body) {
      calls.push({ model, body });
      return model.includes('whisper') ? { text: task.instruction } : response(result);
    } },
  };
  function send(url, body, headers = {}) {
    return worker.fetch(new Request(url, {
      method: 'POST', headers: {
        'Content-Type': url === HEAR ? 'application/octet-stream' : 'application/json',
        Authorization: 'Bearer ' + token, ...headers,
      }, body, duplex: 'half',
    }), env);
  }
  return {
    env, db, calls, signals, send, reset() { meter = new DailyLimit(state); },
    hear: (bytes = voice(), headers) => send(HEAR, bytes, headers),
    run: (fields = task, headers) => send(RUN, JSON.stringify(fields), headers),
  };
}

async function check(expect, status, text) {
  const res = await expect;
  assert.equal(res.status, status);
  assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.equal(res.headers.get('content-encoding'), 'identity');
  const bytes = await res.arrayBuffer();
  assert.equal(res.headers.get('content-length'), String(bytes.byteLength));
  assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(bytes), text);
}

test('配備先、保存と鍵の既定。プレビューや公開経路を追加しない', () => {
  const config = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.name, 'eve-cardputer-voice');
  assert.equal(config.main, 'worker.mjs');
  assert.equal(config.preview_urls, false);
  assert.equal(config.workers_dev, false);
  assert.equal(config.observability.enabled, false);
  assert.equal(config.ai.binding, 'AI');
  assert.deepEqual(config.durable_objects.bindings, [{ name: 'LIMIT', class_name: 'DailyLimit' }]);
  assert.equal(config.exports.DailyLimit.storage, 'sqlite');
  for (const key of ['routes', 'route', 'vars', 'secrets', 'triggers', 'd1_databases', 'kv_namespaces']) assert.ok(!(key in config));
});

test('認証を本文より先に判定し、鍵未設定・不一致のどちらでも音声と文章を扱わない', async t => {
  const w = setup(t);
  for (const Authorization of ['', 'Bearer ' + '0'.repeat(64), 'Bearer ' + 'a'.repeat(63),
    'Bearer ' + 'A'.repeat(64), 'Bearer ' + 'g'.repeat(64), 'Basic ' + 'f'.repeat(64)]) {
    await check(w.hear(voice(), { Authorization }), 401, 'UNAUTHORIZED');
    await check(w.send(RUN, '{', { Authorization }), 401, 'UNAUTHORIZED');
  }
  for (const key of [undefined, true, '', 'z'.repeat(64)]) {
    w.env.DEVICE_SHA256 = key;
    await check(w.hear(), 503, 'CLOSED');
    await check(w.run(), 503, 'CLOSED');
  }
  assert.equal(w.calls.length + w.signals.length, 0);
});

test('ホスト・パス・オリジン・メソッド・書式と実測サイズを限定する', async t => {
  const w = setup(t);
  for (const url of [RUN + '/', RUN + '?a=b', RUN.replace('/api/eve/voice', ''),
    RUN.replace('avoado.si', 'other.invalid'), HEAR.replace('https:', 'http:')]) {
    await check(w.send(url, JSON.stringify(task)), 400, 'BAD_REQUEST');
  }
  await check(worker.fetch(new Request(HEAR), w.env), 400, 'BAD_REQUEST');
  await check(w.run(task, { Origin: 'https://avoado.si' }), 400, 'BAD_REQUEST');
  await check(w.run(task, { 'Content-Type': 'text/plain' }), 400, 'BAD_REQUEST');
  await check(w.hear(voice(), { 'Content-Type': 'audio/wav' }), 400, 'BAD_REQUEST');
  await check(w.hear(voice(), { 'Content-Encoding': 'gzip' }), 400, 'BAD_REQUEST');
  for (const size of [0, 1, 3600, 3999, 4001, 63999, 64001, 64400]) await check(w.hear(voice(size)), 400, 'BAD_REQUEST');
  for (const size of ['1', 'abc', '99999999']) await check(w.hear(voice(), { 'Content-Length': size }), 400, 'BAD_REQUEST');
  let cancelled = false;
  const stream = new ReadableStream({ pull(c) { c.enqueue(voice(32000)); }, cancel() { cancelled = true; } });
  await check(w.hear(stream), 400, 'BAD_REQUEST');
  assert.ok(cancelled);
  for (const body of [null, ' ', '{', '[]', 'null', '{}', '{"instruction":"hey"}', ' '.repeat(1025),
    JSON.stringify({ ...task, tools: [] }), JSON.stringify({ input: 'hello', model: 'fake' }), new Uint8Array([0xff])]) {
    await check(w.send(RUN, body), 400, 'BAD_REQUEST');
  }
  assert.equal(w.signals.length + w.calls.length, 0);
});

test('無音・直流・瞬間的な雑音ではモデルを起動しない。VADが無音なら返事を退ける', async t => {
  const w = setup(t);
  const click = new Uint8Array(4000);
  click.set([0x77, 0x77, 0x77, 0x77, 0xff, 0xff, 0xff]);
  for (const data of [new Uint8Array(4000), voice().fill(0x77), click]) await check(w.hear(data), 422, 'NO_SPEECH');
  assert.equal(w.signals.length + w.calls.length, 0);
  for (const detail of [{ text: '' }, { transcription_info: { duration_after_vad: 0 } },
    { segments: [] }, { segments: [{ no_speech_prob: 0.8 }] }]) {
    w.env.AI.run = async () => ({ text: '架空の声', ...detail });
    await check(w.hear(), 422, 'NO_SPEECH');
  }
});

test('IMA ADPCM の下位から上位への復号、符号、飽和、WAV ヘッダー、8 秒の上限', async t => {
  const w = setup(t);
  for (const size of [4000, 64000]) {
    const audio = voice(size);
    audio.set([0x10, 0x32, 0x54, 0x76, 0x98, 0xba, 0xdc, 0xfe]);
    audio.fill(0x77, 8, 24);
    audio.fill(0xff, 24, 40);
    await check(w.hear(audio), 200, task.instruction);
    const { model, body } = w.calls.at(-1);
    assert.equal(model, '@cf/openai/whisper-large-v3-turbo');
    assert.deepEqual([body.task, body.language, body.vad_filter, body.condition_on_previous_text], ['transcribe', 'ja', true, false]);
    const wav = Buffer.from(body.audio, 'base64');
    assert.equal(wav.length, 44 + 4 * size);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
    assert.equal(wav.readUInt32LE(16), 16);
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt32LE(28), 32000);
    assert.equal(wav.readUInt16LE(32), 2);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.toString('ascii', 36, 40), 'data');
    assert.equal(wav.readUInt32LE(40), 4 * size);
    assert.deepEqual(Array.from({ length: 16 }, (_, i) => wav.readInt16LE(44 + 2 * i)),
      [0,1,4,8,15,27,47,88,82,66,41,10,-28,-84,-181,-380]);
    assert.equal(wav.readInt16LE(44 + 47 * 2), 32767);
    assert.equal(wav.readInt16LE(44 + 79 * 2), -32768);
  }
});

test('聞いた指示で別の入力を処理。推論に認証や番号を含めず、外部の道具は渡さない', async t => {
  const w = setup(t);
  await check(w.hear(), 200, task.instruction);
  assert.equal(w.calls.length, 1);
  await check(w.run(task, { 'Content-Type': 'application/json; charset=utf-8' }), 200, result);
  assert.equal(w.calls.length, 2);
  const { model, body } = w.calls[1];
  assert.equal(model, '@cf/openai/gpt-oss-20b');
  assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages', 'reasoning_effort', 'stream']);
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 512);
  assert.deepEqual(body.messages.map(entry => entry.role), ['system', 'user']);
  assert.deepEqual(JSON.parse(body.messages[1].content), task);
  assert.equal(JSON.stringify(w.calls).includes(w.env.DEVICE_SHA256), false);
  assert.deepEqual(w.signals, Array(2).fill({ name: 'daily', url: 'https://limit.internal/take', init: { method: 'POST' } }));
});

test('表示可能な日本語だけを切り捨てずに使う。48字と600バイトの境界、不可視文字、壊れた応答', async t => {
  const w = setup(t);
  const limit = '漢'.repeat(48);
  await check(w.run({ instruction: limit, input: 'abc123 カナ・全角Ａ、々「東京」！￥…％' }), 200, result);
  const bad = ['', '　', null, 123, 'い'.repeat(49), 'a'.repeat(49), 'a\r', '\n日本語', 'abc\u200d',
    'あ\u202e裏', '猫🐱', '消\u0000', '漢\ufe0f', '漢\u0301', '\ud800'];
  for (const s of bad) {
    for (const field of ['instruction', 'input']) await check(w.run({ ...task, [field]: s }), 422, 'INVALID_TEXT');
  }
  assert.equal(w.signals.length, 1);
  for (const text of [limit, '漢'.repeat(49), '見え\u202cない', '🌟']) {
    w.env.AI.run = async () => ({ text });
    if (text === limit) await check(w.hear(), 200, text);
    else await check(w.hear(), 422, 'INVALID_TEXT');
  }
  for (const text of ['漢'.repeat(200), 'a'.repeat(600)]) {
    w.env.AI.run = async () => response(text);
    await check(w.run(), 200, text);
  }
  for (const badOutput of [response('漢'.repeat(200) + 'a'), response('x\ny'), response('a'.repeat(601)),
    response('🙂'), { choices: [{ finish_reason: 'length', message: { content: '未完' } }] },
    { choices: [{ finish_reason: 'stop', message: { content: '回答', tool_calls: [{}] } }] }, {}]) {
    w.env.AI.run = async () => badOutput;
    await check(w.run(), 422, 'INVALID_TEXT');
  }
});

test('推論時の失敗も消費。上限確認の失敗・構成不備では推論せず、例外内容も返さない', async t => {
  const w = setup(t);
  let attempts = 0;
  w.env.AI.run = async () => { attempts++; throw Error('非公開の文'); };
  await check(w.run(), 503, 'UNAVAILABLE');
  assert.equal(w.db.prepare('SELECT calls FROM daily').get().calls, 1);
  w.env.LIMIT.getByName = () => ({ fetch: () => new Response('private', { status: 200 }) });
  await check(w.hear(), 503, 'CLOSED');
  delete w.env.LIMIT;
  await check(w.run(), 503, 'UNAVAILABLE');
  assert.equal(attempts, 1);
  delete w.env.AI;
  await check(w.hear(), 503, 'CLOSED');
});

test('UTC 日ごとに音声と実行を合わせて20回。並行呼出し、再起動、日付の逆行を含めて1行だけ', async t => {
  const date = Date.UTC(2026, 11, 27, 23, 59, 59);
  t.mock.method(Date, 'now', () => date);
  const w = setup(t);
  const answers = await Promise.all(Array.from({ length: 32 }, (_, i) => (i & 1 ? w.hear() : w.run())));
  assert.equal(answers.filter(r => r.status === 200).length, 20);
  assert.equal(answers.filter(r => r.status === 429).length, 12);
  w.reset();
  await check(w.run(), 429, 'LIMIT');
  await check(w.hear(), 429, 'LIMIT');
  assert.equal(w.calls.length, 20);
  Date.now.mock.mockImplementation(() => date + 1000);
  await check(w.run(), 200, result);
  Date.now.mock.mockImplementation(() => date);
  await check(w.hear(), 429, 'LIMIT');
  assert.equal(w.calls.length, 21);
  assert.deepEqual(w.db.prepare('SELECT * FROM daily').all().map(row => ({ ...row })),
    [{ slot: 1, day: Math.floor((date + 1000) / 86400000), calls: 1 }]);
});
