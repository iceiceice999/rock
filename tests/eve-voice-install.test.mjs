// 端末内の聞き取りのデータを入れる口（lib/mini-local-speech.ts）。本人が押した時だけ入れ、自動では入れない。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { installMiniLocalSpeech, miniLocalSpeechState, startMiniLocalSpeech } from '../lib/mini-local-speech.ts';

function fakeRecognizer(state) {
  const calls = { available: 0, install: 0, started: 0 };
  class Recognizer {
    constructor() { this.processLocally = false; this.lang = ''; this.continuous = false; this.interimResults = false; this.onresult = null; this.onerror = null; this.onend = null; }
    start() { calls.started++; }
    abort() {}
  }
  Recognizer.available = async ({ langs, processLocally }) => { calls.available++; assert.deepEqual(langs, ['ja-JP']); assert.equal(processLocally, true); return state.value; };
  Recognizer.install = async ({ langs, processLocally }) => { calls.install++; assert.deepEqual(langs, ['ja-JP']); assert.equal(processLocally, true); state.value = 'available'; return true; };
  return { Recognizer, calls };
}

void test('状態を読むだけでは、入れない・聞かない', async () => {
  const state = { value: 'downloadable' };
  const { Recognizer, calls } = fakeRecognizer(state);
  assert.equal(await miniLocalSpeechState(Recognizer), 'downloadable');
  assert.equal(calls.install, 0);
  assert.equal(calls.started, 0);
  assert.equal(await miniLocalSpeechState(undefined), 'unsupported');
});

void test('データが無い時、聞き取りを始めても自動では入れず、止まる', async () => {
  const state = { value: 'downloadable' };
  const { Recognizer, calls } = fakeRecognizer(state);
  await assert.rejects(startMiniLocalSpeech(Recognizer, new AbortController().signal, () => {}, () => {}), /自動ダウンロードはしていません/);
  assert.equal(calls.install, 0);
  assert.equal(calls.started, 0);
});

void test('本人が押して入れた後は、端末内だけで聞き取りを始められる', async () => {
  const state = { value: 'downloadable' };
  const { Recognizer, calls } = fakeRecognizer(state);
  assert.equal(await installMiniLocalSpeech(Recognizer), 'installed');
  assert.equal(calls.install, 1);
  const controller = new AbortController();
  const close = await startMiniLocalSpeech(Recognizer, controller.signal, () => {}, () => {});
  assert.equal(calls.started, 1);
  close();
  assert.equal(await installMiniLocalSpeech(undefined), 'unsupported');
  const failing = class extends Recognizer {};
  failing.install = async () => { throw new Error('blocked'); };
  assert.equal(await installMiniLocalSpeech(failing), 'failed');
});
