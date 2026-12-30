import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { EveWhisper, hasVoice, prepareDictationAudio, voiceEdit } from '../lib/eve-whisper.ts';

void test('Japanese dictation only replaces the selected text, including on corrections or silence', () => {
  assert.deepEqual(voiceEdit('前仮後', 1, 2, '確定'), { value: '前確定後', cursor: 3, clipped: false });
  assert.equal(voiceEdit('前仮後', 1, 2, '').value, '前仮後');
  const long = 'あ'.repeat(2997) + '末尾';
  assert.equal(voiceEdit(long, 0, 0, '今週').value, '今' + long);
  assert.equal(voiceEdit(long, 0, 0, '🐯').value, long);
  assert.equal(voiceEdit(long, 0, 0, '🐯').clipped, true);
});

void test('silence and isolated impulses never reach Whisper', () => {
  const audio = new Float32Array(16000);
  assert.equal(hasVoice(audio), false);
  audio[20] = 1;
  assert.equal(hasVoice(audio), false);
  audio.fill(0.012, 0, 5000);
  assert.equal(hasVoice(audio), true);
});

void test('cached-only startup, explicit installation, worker reuse and cancellation', async t => {
  const calls = [];
  const original = globalThis.Worker;
  t.after(() => { if (original) globalThis.Worker = original; else delete globalThis.Worker; });
  globalThis.Worker = class {
    postMessage(input) {
      calls.push(input);
      if (input.install) this.onmessage({ data: { ready: true } });
    }
    terminate() { calls.push('closed'); }
  };
  const whisper = new EveWhisper();
  const request = new AbortController();
  const pending = whisper.prepare(request.signal, false);
  request.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(calls, [{ install: false }, 'closed']);
  const next = new AbortController();
  await whisper.prepare(next.signal, true);
  await whisper.prepare(next.signal, false);
  whisper.release();
  assert.deepEqual(calls.slice(2), [{ install: true }, 'closed']);
});

function mockGlobals(t) {
  const original = new Map();
  function replace(key, value) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return replace;
}

void test('Whisper requests unprocessed mono audio, prefers PCM, and releases the mic on abort', async t => {
  const created = [];
  let stopped = 0;
  const replace = mockGlobals(t);
  const stream = { getTracks: () => [{ stop() { stopped++; } }] };
  replace('navigator', { mediaDevices: { async getUserMedia({ audio }) {
    assert.deepEqual(audio, { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    return stream;
  } } });
  replace('document', { hidden: false });
  replace('OfflineAudioContext', class {});
  let supportsPCM = true;
  replace('MediaRecorder', class {
    static isTypeSupported(mime) { return supportsPCM && mime === 'audio/webm;codecs=pcm'; }
    constructor(input, options) { assert.equal(input, stream); created.push(options?.mimeType); }
    start() { this.state = 'recording'; }
  });
  const whisper = new EveWhisper();
  whisper.prepare = async () => {};
  for (const supported of [true, false]) {
    supportsPCM = supported;
    const controller = new AbortController();
    await whisper.listen(controller.signal, {
      heard: () => assert.fail('An aborted recording must not produce text'),
      ended: () => assert.fail('An aborted recording must not complete'),
    });
    controller.abort();
  }
  assert.deepEqual(created, ['audio/webm;codecs=pcm', undefined]);
  assert.equal(stopped, 2);
});

void test('Whisper sends each chosen language to the cached model and keeps transcription mode', async t => {
  const replace = mockGlobals(t);
  const requests = [], decoded = [], heard = [];
  let revision;
  const worker = {
    location: { origin: 'https://avoado.si' },
    async pipeline(task, model, options) {
      assert.equal(task, 'automatic-speech-recognition');
      // 最初の 1 回は、マイクを押した時に準備する（docs/eve-voice-system-design.md）。
      assert.equal(options.local_files_only, false);
      revision = options.revision;
      return async (samples, { language = 'auto', task }) => {
        assert.ok(samples instanceof Float32Array);
        decoded.push([language, task]);
        return { text: '  ' + language + '  ' };
      };
    },
  };
  replace('self', worker);
  replace('window', {});
  replace('caches', { async open() {
    return { keys: () => ['encoder_model_quantized', 'decoder_model_merged_quantized'].map(name => ({ url: '/' + revision + '/onnx/' + name + '.onnx' })) };
  } });
  const stub = 'export const env = { backends: { onnx: { wasm: {} } } }; export const pipeline = self.pipeline;';
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === '@huggingface/transformers') return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) };
    return next(specifier, context);
  } });
  t.after(() => hooks.deregister());
  await import('../lib/eve-whisper-worker.ts');
  await worker.onmessage({ origin: 'https://other.invalid', data: { install: true } });
  assert.equal(revision, undefined, 'a foreign origin cannot trigger model setup');
  replace('Worker', class {
    constructor() { worker.postMessage = data => this.onmessage({ data }); }
    postMessage(input, transfer) {
      requests.push(input.language ?? input.install);
      if (input.samples) assert.deepEqual(transfer, [input.samples.buffer]);
      void worker.onmessage({ origin: input.install ? worker.location.origin : '', data: input });
    }
    terminate() {}
  });
  replace('document', { hidden: false });
  replace('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  replace('OfflineAudioContext', class {
    async decodeAudioData() { return { getChannelData: () => new Float32Array(3200).fill(0.1) }; }
  });
  replace('MediaRecorder', class {
    start() { this.state = 'recording'; }
    stop() { void this.onstop(); }
  });
  const whisper = new EveWhisper();
  t.after(() => whisper.release());
  for (const language of [undefined, 'zh-CN', 'ko', 'en', 'ar', 'es']) {
    const { promise, resolve } = Promise.withResolvers();
    const stop = await whisper.listen(new AbortController().signal, {
      heard: (text, final) => heard.push([text, final]), ended: resolve,
    }, undefined, language);
    stop();
    assert.equal(await promise, undefined);
  }
  const expected = ['auto', 'zh', 'ko', 'en', 'ar', 'es'];
  assert.deepEqual(requests, [true, ...expected]);
  assert.deepEqual(decoded, expected.map(code => [code, 'transcribe']));
  assert.deepEqual(heard, expected.map(code => [code, true]));
});

void test('Quiet dictation gains headroom without losing either boundary or converting silence', () => {
  assert.equal(prepareDictationAudio(new Float32Array(16000)), null);
  const quiet = new Float32Array(3200).fill(.01);
  const prepared = prepareDictationAudio(quiet);
  assert.equal(prepared.length, 19200);
  assert.equal(prepared[7199], 0);
  assert.ok(prepared[7200] > .07);
  assert.equal(prepared[10399], prepared[7200]);
  assert.equal(prepared[10400], 0);
  const full = new Float32Array(30 * 16000).fill(.1);
  full[full.length - 1] = -.9;
  const long = prepareDictationAudio(full);
  assert.equal(long.length, full.length);
  assert.ok(long[long.length - 1] < -.8);
});

void test('Selected microphone starts before model load and is released exactly once on abort', async t => {
  const replace = mockGlobals(t);
  const controller = new AbortController();
  let started = false, stopped = 0, id;
  replace('navigator', { mediaDevices: { async getUserMedia({audio}) {
    id = audio.deviceId.exact;
    return { getTracks: () => [{ stop() { stopped++; } }] };
  } } });
  replace('document', { hidden: false });
  replace('OfflineAudioContext', class {});
  replace('MediaRecorder', class { start() { started = true; } });
  const engine = new EveWhisper();
  const pending = Promise.withResolvers();
  engine.prepare = () => pending.promise;
  await engine.listen(controller.signal, { heard: () => assert.fail('unexpected text'), ended: () => assert.fail('unexpected completion') }, 30000, 'ja', false, undefined, 'usb');
  assert.equal(id, 'usb');
  assert.ok(started);
  controller.abort();
  pending.resolve();
  assert.equal(stopped, 1);
});
