import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEveLiveVoice,
  EVE_LIVE_VOICE_WHISPER_OPTIONS,
} from '../lib/eve-live-voice.ts';
import { EveWhisper } from '../lib/eve-whisper.ts';
import { startEveDictation } from '../lib/eve-dictation.ts';
import { NOAH_VOICE_TEXT } from '../lib/noah-wish-voice.ts';

function fixture(overrides = {}) {
  const events = { partial: [], text: [], phase: [], speaking: [], notice: [], downloads: 0 };
  const voice = createEveLiveVoice({
    onPartial: value => events.partial.push(value),
    onText: value => events.text.push(value),
    onPhase: value => events.phase.push(value),
    onSpeaking: value => events.speaking.push(value),
    onNotice: value => events.notice.push(value),
    onDownloadRequired: () => { events.downloads += 1; },
    supportsWhisper: () => true,
    ...overrides,
  });
  return { voice, events };
}

const waitForRestart = () => new Promise(resolve => setTimeout(resolve, 180));

void test('prefers local speech, forwards partial text, and opens a fresh turn after final text', async () => {
  const turns = [];
  const { voice, events } = fixture({ startLocal: async (signal, handlers) => {
    const turn = { signal, handlers, stops: 0 };
    turns.push(turn);
    return () => { turn.stops += 1; };
  } });
  await voice.start();
  assert.deepEqual(events.phase, ['preparing', 'listening']);
  turns[0].handlers.heard('来週の', false);
  turns[0].handlers.heard('来週の予定を調べて', true);
  assert.deepEqual(events.partial, ['来週の', '']);
  assert.deepEqual(events.text, ['来週の予定を調べて']);
  assert.equal(turns[0].stops, 1);
  turns[0].handlers.ended();
  await waitForRestart();
  assert.equal(turns.length, 2);
  voice.stop();
  assert.equal(turns[1].signal.aborted, true);
  assert.equal(events.phase.at(-1), 'stopped');
});

void test('does not turn unfinished partial speech into text when recognition ends', async () => {
  const turns = [];
  const { voice, events } = fixture({ startLocal: async (_signal, handlers) => {
    const turn = { handlers };
    turns.push(turn);
    return () => {};
  } });
  await voice.start();
  turns[0].handlers.heard('まだ途中', false);
  turns[0].handlers.ended(NOAH_VOICE_TEXT.failed, 'timeout');
  await waitForRestart();
  assert.deepEqual(events.text, []);
  assert.deepEqual(events.partial, ['まだ途中', '']);
  assert.equal(turns.length, 2);
  voice.stop();
});

void test('local no-speech and the listen limit end as idle turns so the caller can reopen listening', async () => {
  let mic;
  class Recognition {
    processLocally = false;
    lang = '';
    continuous = false;
    interimResults = false;
    onresult = null;
    onerror = null;
    onend = null;
    static async available() { return 'available'; }
    constructor() { mic = this; }
    start() {}
    stop() { this.onend?.(); }
    abort() {}
  }
  const ended = [];
  const controller = new AbortController();
  await startEveDictation({ SpeechRecognition: Recognition }, controller.signal, {
    heard() {},
    ended: (...args) => ended.push(args),
  }, 30_000, 'ja');
  mic.onerror({ error: 'no-speech' });
  assert.deepEqual(ended, [[NOAH_VOICE_TEXT.failed, 'ended']]);
  controller.abort();

  const timeoutResult = Promise.withResolvers();
  await startEveDictation({ SpeechRecognition: Recognition }, new AbortController().signal, {
    heard() {},
    ended: (message, reason) => timeoutResult.resolve([message, reason]),
  }, 10, 'ja');
  assert.deepEqual(await timeoutResult.promise, [NOAH_VOICE_TEXT.failed, 'timeout']);
});

void test('drops Eve echo and hushes local speech as soon as a person interrupts', async () => {
  const spoken = [];
  let cancels = 0;
  const synth = {
    speak(text, done) { spoken.push({ text, done }); },
    cancel() { cancels += 1; },
  };
  let handlers;
  const { voice, events } = fixture({
    synth,
    startLocal: async (_signal, current) => { handlers = current; return () => {}; },
  });
  await voice.start();
  voice.say('はい。何を手伝いましょうか。');
  handlers.heard('何を手伝いましょうか', false);
  assert.deepEqual(events.partial, []);
  assert.equal(cancels, 0);
  handlers.heard('献立を作って', false);
  assert.deepEqual(events.partial, ['献立を作って']);
  assert.deepEqual(events.speaking, [true, false]);
  assert.equal(cancels, 1);
  handlers.heard('献立を作って', true);
  assert.deepEqual(events.text, ['献立を作って']);
  assert.equal(spoken[0].text, 'はい。何を手伝いましょうか。');
  voice.stop();
});

void test('asks before preparing missing Whisper weights and starts only after explicit permission', async () => {
  const offlineCalls = [];
  let missingReleases = 0;
  const missing = fixture({
    startLocal: async () => { throw Error(NOAH_VOICE_TEXT.unprepared); },
    whisper: {
      async prepare(_signal, install) { offlineCalls.push(install); throw Error('weights missing'); },
      release() { missingReleases += 1; },
      async listen() { assert.fail('Whisper must not listen without weights'); },
    },
  });
  await missing.voice.start();
  assert.deepEqual(offlineCalls, [false]);
  assert.equal(missing.events.downloads, 1);
  assert.match(missing.events.notice[0], /約1\.1 GB/u);
  assert.equal(missing.events.phase.at(-1), 'stopped');
  assert.equal(missingReleases, 1);

  const allowedCalls = [];
  let whisperHandlers;
  let passedOptions;
  let allowedReleases = 0;
  const allowed = fixture({
    allowWhisperDownload: true,
    startLocal: async () => { throw Error(NOAH_VOICE_TEXT.unsupported); },
    whisper: {
      async prepare(_signal, install, progress) { allowedCalls.push(install); progress?.(48); progress?.(100); },
      release() { allowedReleases += 1; },
      async listen(_signal, handlers, _limit, language, _context, _progress, _device, listenOptions) {
        whisperHandlers = handlers;
        passedOptions = [language, listenOptions];
        return () => {};
      },
    },
  });
  await allowed.voice.start();
  assert.deepEqual(allowedCalls, [true]);
  assert.equal(allowed.events.downloads, 0);
  assert.deepEqual(passedOptions, ['auto', EVE_LIVE_VOICE_WHISPER_OPTIONS]);
  assert.ok(allowed.events.notice.some(message => /50%/u.test(message)));
  whisperHandlers.heard('端末内の認識', true);
  assert.deepEqual(allowed.events.text, ['端末内の認識']);
  allowed.voice.stop();
  assert.equal(allowedReleases, 1);
});

void test('microphone denial stops without trying Whisper or offering a model download', async () => {
  let whisperCalls = 0;
  const { voice, events } = fixture({
    whisper: {
      async prepare() { whisperCalls += 1; },
      async listen() { whisperCalls += 1; return () => {}; },
    },
    startLocal: async (_signal, handlers) => {
      handlers.ended('マイクの使用を許可してから、もう一度お試しください。');
      return () => {};
    },
  });
  await voice.start();
  assert.equal(whisperCalls, 0);
  assert.equal(events.downloads, 0);
  assert.match(events.notice[0], /マイク.*許可/u);
  assert.equal(events.phase.at(-1), 'stopped');
});

void test('looks up the local TTS voice again when browser voices load after session start', async () => {
  const voices = [];
  const spoken = [];
  class Utterance {
    constructor(text) { this.text = text; this.voice = null; this.lang = ''; this.onend = null; this.onerror = null; }
  }
  const browser = {
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: {
      getVoices: () => voices,
      speak: utterance => spoken.push(utterance),
      cancel() {},
    },
  };
  const { voice, events } = fixture({ browser, startLocal: async () => () => {} });
  await voice.start();
  voice.say('声の候補がまだ無い時は黙る。');
  assert.equal(spoken.length, 0);
  voices.push({ lang: 'ja-JP', localService: true, voiceURI: 'local-ja' });
  voice.say('声の候補が届いた。');
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].voice.voiceURI, 'local-ja');
  assert.deepEqual(events.speaking, [true]);
  voice.stop();
  assert.deepEqual(events.speaking, [true, false]);
});

void test('Whisper fallback uses silence after speech to end the utterance and releases the mic', async t => {
  const original = new Map();
  const replace = (key, value) => {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  };
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  let tracksStopped = 0;
  let recorderStops = 0;
  let frameNumber = 0;
  replace('navigator', { mediaDevices: { async getUserMedia() {
    return { getTracks: () => [{ stop() { tracksStopped += 1; } }] };
  } } });
  replace('document', { hidden: false });
  replace('OfflineAudioContext', class { async decodeAudioData() {
    return { getChannelData: () => new Float32Array(3200).fill(0.1) };
  } });
  replace('AudioContext', class {
    state = 'running';
    createAnalyser() {
      return { fftSize: 0, getFloatTimeDomainData: frame => frame.fill(frameNumber++ < 4 ? 0.02 : 0) };
    }
    createMediaStreamSource() { return { connect() {} }; }
    async resume() {}
    async close() { this.state = 'closed'; }
  });
  replace('MediaRecorder', class {
    static isTypeSupported() { return false; }
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() {
      recorderStops += 1;
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['local audio']) });
      void this.onstop?.();
    }
  });
  const whisper = new EveWhisper();
  whisper.prepare = async () => {};
  whisper.request = async () => ({ text: '端末内Whisperの文' });
  const heard = [];
  const ended = Promise.withResolvers();
  const stop = await whisper.listen(new AbortController().signal, {
    heard: (text, final) => heard.push([text, final]),
    ended: ended.resolve,
  }, 5_000, 'auto', false, undefined, '', { autoEndSilenceMs: 850, speechOnsetMs: 200 });
  await Promise.race([
    ended.promise,
    new Promise((_, reject) => setTimeout(() => reject(Error('VAD did not end the utterance')), 2_500)),
  ]);
  stop();
  assert.deepEqual(heard, [['端末内Whisperの文', true]]);
  assert.equal(recorderStops, 1);
  assert.equal(tracksStopped, 1);
  whisper.release();
});
