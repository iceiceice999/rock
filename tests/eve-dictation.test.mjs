import test from 'node:test';
import assert from 'node:assert/strict';
import { installEveDictation, startEveDictation } from '../lib/eve-dictation.ts';

const standard = { langs: ['ja-JP'], processLocally: true };
const dictation = { ...standard, quality: 'dictation' };
const part = (transcript, isFinal = false) => ({ isFinal, 0: { transcript } });

function fixture(check = () => 'available') {
  const checks = [], installs = [], engines = [], offered = [], heard = [], ended = [];
  const controller = new AbortController();
  let finishing = 0;
  class Engine {
    static async available(options) { checks.push(options); return check(options); }
    static async install(options) { installs.push(options); return true; }
    processLocally = false;
    quality = 'command';
    unspokenPunctuation = false;
    phrases = [];
    started = 0;
    stopped = 0;
    aborted = 0;
    constructor() { engines.push(this); }
    start() { this.started++; }
    stop() { this.stopped++; }
    abort() { this.aborted++; }
  }
  const browser = { SpeechRecognition: Engine, SpeechRecognitionPhrase: class {
    constructor(phrase, boost) { this.phrase = phrase; this.boost = boost; }
  } };
  const handlers = {
    heard: (text, final) => heard.push([text, final]),
    ended: message => ended.push(message),
    offerInstall: quality => offered.push(quality),
    finishing: () => { finishing++; },
  };
  return { browser, checks, installs, engines, offered, heard, ended, controller, finishing: () => finishing,
    start: ms => startEveDictation(browser, controller.signal, handlers, ms) };
}

void test('Eve は端末内の日本語の書き取りを優先し、句読点と固有名詞のヒントを使う', async () => {
  const f = fixture();
  await f.start();
  const [mic] = f.engines;
  assert.deepEqual(f.checks, [dictation]);
  assert.deepEqual([mic.lang, mic.quality, mic.processLocally, mic.unspokenPunctuation, mic.continuous, mic.interimResults, mic.started],
    ['ja-JP', 'dictation', true, true, true, true, 1]);
  assert.deepEqual(mic.phrases.map(p => p.phrase), ['Eve', 'Noah', 'GPT', 'ChatGPT', 'Claude', 'GitHub', 'Codex']);
  assert.ok(mic.phrases.every(p => p.boost > 0 && p.boost <= 3));
  f.controller.abort();
  assert.equal(mic.aborted, 1);
  assert.deepEqual(f.ended, []);
});

void test('短い間を置いた後の言い直しと、停止後の語尾の確定を重ねずに受け取る', async () => {
  const f = fixture();
  const stop = await f.start();
  const [mic] = f.engines;
  const first = part('Eve、', true);
  mic.onresult({ results: [first] });
  mic.onresult({ results: [first, part('来週の')] });
  mic.onresult({ results: [first, part('来週の予定')] });
  stop();
  stop();
  assert.deepEqual([mic.stopped, mic.aborted, f.finishing()], [1, 0, 1]);
  assert.deepEqual(f.ended, []);
  mic.onresult({ results: [first, part('来週の予定を調べて。', true)] });
  mic.onend();
  stop();
  assert.deepEqual(f.heard, [['Eve、', true], ['Eve、来週の', false], ['Eve、来週の予定', false], ['Eve、来週の予定を調べて。', true]]);
  assert.deepEqual(f.ended, [undefined]);
});

void test('書き取り用の追加データは提案にとどめ、導入済みの標準データだけで始められる', async () => {
  const f = fixture(options => options.quality ? 'downloadable' : 'available');
  await f.start();
  assert.deepEqual(f.checks, [dictation, standard]);
  assert.deepEqual(f.offered, ['dictation']);
  assert.deepEqual(f.installs, []);
  const [mic] = f.engines;
  assert.deepEqual([mic.started, mic.quality, mic.processLocally], [1, 'command', true]);
  mic.onend();
  assert.match(f.ended[0], /聞き取れません/u);
  assert.equal(await installEveDictation(f.browser, f.offered[0]), true);
  assert.deepEqual(f.installs, [dictation]);
  assert.equal(mic.started, 1);
});

void test('従来のブラウザでは標準データだけを確認し、未導入ならマイクを開かない', async () => {
  const f = fixture(() => 'downloadable');
  f.browser.webkitSpeechRecognition = class extends f.browser.SpeechRecognition {
    constructor() { super(); delete this.quality; delete this.phrases; delete this.unspokenPunctuation; }
  };
  delete f.browser.SpeechRecognition;
  await assert.rejects(f.start(), /日本語/u);
  assert.deepEqual(f.checks, [standard]);
  assert.deepEqual(f.offered, ['command']);
  assert.deepEqual(f.installs, []);
  assert.equal(await installEveDictation(f.browser, 'command'), true);
  assert.deepEqual(f.installs, [standard]);
  assert.equal(f.engines[0].started, 0);
  f.browser.webkitSpeechRecognition.install = async () => { throw Error('blocked'); };
  assert.equal(await installEveDictation(f.browser, 'command'), false);
});

void test('端末内の処理を指定できない場合や未対応の言語で外部の認識を始めない', async () => {
  for (const mode of ['missing', 'ignored', 'unavailable']) {
    const f = fixture(() => 'unavailable');
    f.browser.SpeechRecognition = class extends f.browser.SpeechRecognition {
      constructor() {
        super();
        if (mode === 'missing') delete this.processLocally;
        if (mode === 'ignored') Object.defineProperty(this, 'processLocally', { get: () => false, set() {} });
      }
    };
    await assert.rejects(f.start(), /端末/u);
    assert.equal(f.engines[0].started, 0);
    assert.deepEqual(f.offered, []);
    assert.deepEqual(f.installs, []);
  }
});

void test('ヒントの非対応が後で判明しても、音声認識を端末内でもう一度だけ始める', async () => {
  const f = fixture();
  await f.start();
  const [first] = f.engines;
  const lateEnd = first.onend;
  first.onerror({ error: 'phrases-not-supported' });
  lateEnd();
  assert.equal(first.aborted, 1);
  assert.deepEqual(f.ended, []);
  const next = f.engines[1];
  assert.deepEqual([next.phrases, next.quality, next.processLocally, next.started], [[], 'dictation', true, 1]);
  next.onerror({ error: 'phrases-not-supported' });
  assert.equal(f.engines.length, 2);
  assert.equal(f.ended.length, 1);
});

void test('マイクの拒否後は再開せず、同じ認識の遅れたイベントも無視する', async () => {
  const f = fixture();
  await f.start();
  const [mic] = f.engines;
  const late = mic.onresult;
  mic.onerror({ error: 'not-allowed' });
  late({ results: [part('別の相談', true)] });
  assert.equal(f.engines.length, 1);
  assert.match(f.ended[0], /マイク.*許可/u);
  assert.deepEqual(f.heard, []);
});

void test('準備中に中止したら、判定が遅れて返ってきてもマイクを開かない', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  const pending = f.start();
  f.controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  finish('available');
  assert.equal(f.engines[0].started, 0);
  assert.deepEqual(f.ended, []);
});

void test('端末内データの確認が終わらなければ、8 秒で入力を戻し、マイクを開かない', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(() => new Promise(() => {}));
  const pending = f.start();
  t.mock.timers.tick(8000);
  await assert.rejects(pending, /日本語/u);
  assert.equal(f.engines[0].started, 0);
  assert.deepEqual(f.installs, []);
});

void test('停止を押してから相談を離れた場合は、確定待ちと再試行も取り消す', async () => {
  const f = fixture();
  const stop = await f.start();
  const [mic] = f.engines;
  const { onresult, onerror, onend } = mic;
  stop();
  f.controller.abort();
  onerror({ error: 'phrases-not-supported' });
  onresult({ results: [part('別の相談', true)] });
  onend();
  assert.equal(f.engines.length, 1);
  assert.deepEqual([mic.stopped, mic.aborted], [1, 1]);
  assert.deepEqual(f.ended, []);
  assert.deepEqual(f.heard, []);
});

void test('30 秒でマイクを止め、終了通知がなくても確定待ちを打ち切る', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  await f.start();
  const [mic] = f.engines;
  t.mock.timers.tick(29_999);
  assert.equal(mic.stopped, 0);
  t.mock.timers.tick(1);
  assert.deepEqual([mic.stopped, f.finishing()], [1, 1]);
  assert.deepEqual(f.ended, []);
  mic.onresult({ results: [part('最後の一言', true)] });
  t.mock.timers.tick(2000);
  assert.equal(mic.aborted, 1);
  assert.deepEqual(f.ended, [undefined]);
  assert.deepEqual(f.heard, [['最後の一言', true]]);
});
