import test from 'node:test';
import assert from 'node:assert/strict';
import { EveWhisper, hasVoice, voiceEdit } from '../lib/eve-whisper.ts';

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

void test('Whisper requests unprocessed mono audio, prefers PCM, and releases the mic on abort', async t => {
  const created = [];
  let stopped = 0;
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
