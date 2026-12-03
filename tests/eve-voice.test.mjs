import assert from 'node:assert/strict';
import test from 'node:test';
import { EVE_ECHO_TAIL_MS, createEveVoice, eveIsEcho, eveLocalSynth, eveSpokenForm } from '../lib/eve-voice.ts';
import { startMiniLocalSpeech } from '../lib/mini-local-speech.ts';

const state = (phase, extra = {}) => ({ phase, request: '', result: '', message: '', ...extra });
function fakeSynth() {
  const said = [];
  let done = null, cancels = 0;
  return {
    said,
    get cancels() { return cancels; },
    finish() { const end = done; done = null; end?.(); },
    synth: { speak(text, end) { said.push(text); done = end; }, cancel() { cancels += 1; const end = done; done = null; end?.(); } },
  };
}

void test('Eve says each state in at most two sentences, and only the first sentence of a result', () => {
  assert.equal(eveSpokenForm(state('disabled', { message: '声の待ち受けは停止中です。' })), '');
  assert.equal(eveSpokenForm(state('listening')), 'はい。何を手伝いましょうか。');
  assert.equal(eveSpokenForm(state('review', { request: '週末の献立を3日分作って' })), '「週末の献立を3日分作って」でよいですか。よければ、確認を押してください。');
  assert.equal(eveSpokenForm(state('review')), '');
  assert.equal(eveSpokenForm(state('result', { result: '月曜は鮭の塩焼きです。火曜は親子丼です。水曜はカレーです。' })), 'できました。月曜は鮭の塩焼きです。');
  assert.equal(eveSpokenForm(state('result')), 'できました。');
  // 呼びかけの言葉は、Eve 自身には言わせない（マイクが拾うと、自分で起きてしまう）。
  for (const phase of ['standby', 'stopping', 'unknown', 'listening', 'review', 'creating', 'running', 'result'])
    assert.doesNotMatch(eveSpokenForm(state(phase, { request: '依頼', result: '成果', message: 'Hey Eveと呼びかけてください。Thanks Eveで止められます。' })), /eve|イヴ|イブ/iu);
  assert.equal(eveSpokenForm(state('standby', { message: 'Hey Eveと呼びかけてください。' })), '待っています。');
  const long = eveSpokenForm(state('review', { request: 'あ'.repeat(200) }));
  assert.ok(long.length < 100);
  for (const phase of ['listening', 'review', 'creating', 'running', 'result'])
    assert.ok((eveSpokenForm(state(phase, { request: '依頼。', result: '成果。' })).match(/。/gu) ?? []).length <= 3);
});

void test('speech that matches what Eve is saying is her own echo, not a request', () => {
  assert.equal(eveIsEcho('何を手伝いましょうか', 'はい。何を手伝いましょうか。'), true);
  assert.equal(eveIsEcho('はい、何を　手伝い', 'はい。何を手伝いましょうか。'), true);
  assert.equal(eveIsEcho('献立を作って', 'はい。何を手伝いましょうか。'), false);
  assert.equal(eveIsEcho('は', 'はい。何を手伝いましょうか。'), false);
  // 聞き取りが 1 字 2 字ずれていても、こだまとして扱う。
  assert.equal(eveIsEcho('何を手伝いましょうかー', 'はい。何を手伝いましょうか。'), true);
  assert.equal(eveIsEcho('はい何を手伝いますか', 'はい。何を手伝いましょうか。'), true);
  assert.equal(eveIsEcho('今日の献立を3日分作って', 'はい。何を手伝いましょうか。'), false);
  assert.equal(eveIsEcho('手伝いはいらないので止めて', 'はい。何を手伝いましょうか。'), false);
});

void test('Eve stops talking the moment a person speaks, and never repeats the same announcement', () => {
  const h = fakeSynth();
  let at = 1_000;
  const voice = createEveVoice({ synth: h.synth, now: () => at });
  assert.equal(voice.announce(state('listening')), true);
  assert.equal(voice.speaking, true);
  assert.equal(voice.announce(state('listening')), false);
  assert.deepEqual(h.said, ['はい。何を手伝いましょうか。']);
  // Eve 自身の声の聞き取りでは、止まらない。
  assert.equal(voice.partial('何を手伝い'), false);
  assert.equal(voice.speaking, true);
  // 人の声が聞こえたら、すぐ止まる。
  assert.equal(voice.partial('献立を'), true);
  assert.equal(voice.speaking, false);
  assert.equal(h.cancels, 1);
  assert.equal(voice.partial('献立を作って'), false);
  assert.equal(voice.final('献立を作って'), '献立を作って');
  // 次の状態は言う。前の読み上げの終わりの知らせが遅れて来ても、今の読み上げを止めない。
  assert.equal(voice.announce(state('review', { request: '献立を作って' })), true);
  assert.equal(voice.speaking, true);
  h.finish();
  assert.equal(voice.speaking, false);
  at += 10;
});

void test('an echo is dropped while Eve speaks and just after, and a real request passes', () => {
  const h = fakeSynth();
  let at = 0;
  const voice = createEveVoice({ synth: h.synth, now: () => at });
  voice.announce(state('listening'));
  assert.equal(voice.final('はい 何を手伝いましょうか'), null);
  assert.equal(voice.speaking, true);
  h.finish();
  at += EVE_ECHO_TAIL_MS - 1;
  assert.equal(voice.final('何を手伝いましょうか'), null);
  at += 2;
  assert.equal(voice.final('何を手伝いましょうか'), '何を手伝いましょうか');
  assert.equal(voice.final('  '), null);
  // 話している最中の本物の依頼は、Eve を止めて、そのまま渡す。
  voice.announce(state('running'));
  assert.equal(voice.final('やっぱり止めて'), 'やっぱり止めて');
  assert.equal(voice.speaking, false);
  // 待ち受けを止めたら、同じ状態をもう一度言える。
  voice.stop();
  assert.equal(voice.announce(state('running')), true);
});

void test('without a local voice Eve stays silent and requests still pass', () => {
  const voice = createEveVoice({ synth: null });
  assert.equal(voice.announce(state('listening')), false);
  assert.equal(voice.partial('献立を'), false);
  assert.equal(voice.final('献立を作って'), '献立を作って');
});

void test('only an on-device Japanese voice is used; a remote voice is never a fallback', () => {
  class Utterance { constructor(text) { this.text = text; this.voice = null; this.lang = ''; this.onend = null; this.onerror = null; } }
  const engine = (voices) => { const spoken = []; let cancels = 0; return { spoken, get cancels() { return cancels; }, getVoices: () => voices, speak(u) { spoken.push(u); }, cancel() { cancels += 1; } }; };
  assert.equal(eveLocalSynth(undefined, Utterance), null);
  assert.equal(eveLocalSynth(engine([]), Utterance), null);
  assert.equal(eveLocalSynth(engine([{ lang: 'ja-JP', localService: false }, { lang: 'en-US', localService: true }]), Utterance), null);
  const local = { lang: 'ja-JP', localService: true, name: 'on-device' };
  const e = engine([{ lang: 'ja-JP', localService: false }, local]);
  const synth = eveLocalSynth(e, Utterance);
  let ended = 0;
  synth.speak('できました。', () => { ended += 1; });
  assert.equal(e.spoken.length, 1);
  assert.equal(e.spoken[0].voice, local);
  assert.equal(e.spoken[0].lang, 'ja-JP');
  e.spoken[0].onend();
  e.spoken[0].onerror();
  assert.equal(ended, 1);
  synth.cancel();
  assert.equal(e.cancels, 2);
});

void test('the local recognizer forwards interim speech only when a partial listener is given', async () => {
  const made = [];
  class Recognition {
    processLocally = false; lang = ''; continuous = false; interimResults = false; onresult = null; onerror = null; onend = null;
    static async available(options) { assert.deepEqual(options, { langs: ['ja-JP'], processLocally: true }); return 'available'; }
    constructor() { made.push(this); }
    start() {} abort() {}
  }
  const event = { resultIndex: 0, results: [{ isFinal: false, 0: { transcript: '献立を' } }, { isFinal: true, 0: { transcript: '献立を作って' } }] };
  const heard = [], partial = [];
  const first = new AbortController();
  await startMiniLocalSpeech(Recognition, first.signal, (text) => heard.push(text), () => {});
  assert.equal(made[0].interimResults, false);
  assert.equal(made[0].processLocally, true);
  made[0].onresult(event);
  assert.deepEqual([heard, partial], [['献立を作って'], []]);
  first.abort();
  const second = new AbortController();
  await startMiniLocalSpeech(Recognition, second.signal, (text) => heard.push(text), () => {}, (text) => partial.push(text));
  assert.equal(made[1].interimResults, true);
  made[1].onresult(event);
  assert.deepEqual([heard, partial], [['献立を作って', '献立を作って'], ['献立を']]);
  second.abort();
});
