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
