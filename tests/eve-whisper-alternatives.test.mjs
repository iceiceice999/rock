import test from 'node:test';
import assert from 'node:assert/strict';
import { LogitsProcessorList, Tensor } from '@huggingface/transformers';
import { whisperAlternatives } from '../lib/eve-whisper-alternatives.ts';
import { EveWhisper } from '../lib/eve-whisper.ts';

// Use the real processor chain. The last step predicts EOS and confirms the preceding token.
function observe(vocab, sequence, custom = {}) {
  const eos = vocab.length;
  const { list, texts } = whisperAlternatives({
    all_special_ids: [eos, eos + 1], eos_token_id: eos,
    decode: ids => ids.map(id => vocab[id]).join(''), ...custom,
  });
  const chain = new LogitsProcessorList();
  chain.extend(list);
  const ids = [BigInt(eos + 1)];
  for (const [best, second, gap = 0.1, actual = best] of [...sequence, [eos]]) {
    const scores = new Float32Array(eos + 3).fill(-Infinity);
    scores[best] = 5;
    if (second !== undefined) scores[second] = 5 - gap;
    const saved = scores.slice();
    const tensor = new Tensor('float32', scores, [1, scores.length]);
    assert.equal(chain([ids], tensor), tensor);
    assert.deepEqual(scores, saved);
    ids.push(BigInt(actual));
  }
  return { texts, chain };
}

void test('only close runner-ups are substituted, ranked by margin, one per transcript', () => {
  const { texts } = observe(['合', '会', 'う', '日', '火', 'は', 'が', '今', '昨', '週', '月'], [
    [0, 1, 0.2], [2], [3, 4, 0.9], [5, 6, 0.1], [7, 8, 0.4], [9, 10, 1.1],
  ]);
  assert.deepEqual(texts('合う日は今週'), ['合う日が今週', '会う日は今週', '合う日は昨週']);
  assert.deepEqual(texts('合う日が今週'), []); // Never guess offsets after a different decode.
});

void test('controls, invalid text, changed lengths, numbers and identical decodes never become suggestions', () => {
  for (const token of [' ', 'a', '', 'ab', ' a', '1', '!', '\uFFFD', '\uDFFF', '\u200B']) {
    assert.deepEqual(observe(['a', token], [[0, 1]]).texts('a'), []);
  }
  for (const special of [2, 3, 4]) {
    assert.deepEqual(observe(['a', 'b'], [[0, special]]).texts('a'), []);
  }
  assert.deepEqual(observe(['a', 'b'], [[0, 1]], { all_special_ids: [1, 2] }).texts('a'), []);
  assert.deepEqual(observe(['a', 'b'], [[0, 1, 3]]).texts('a'), []);
  assert.deepEqual(observe(['a', 'b'], [[0, 1, 0.1, 1]]).texts('b'), []);
  assert.deepEqual(observe(['a', 'b'], [[0, 1]], { decode() { throw Error(); } }).texts('a'), []);
});

void test('single-window alignment is required, including after processors suppress a first token', () => {
  const { chain, texts } = observe([' He', ' We', 're', 'll'], [[1, 0, 0.1, 0], [2, 3]]);
  assert.deepEqual(texts('Here'), ['Hell']);
  chain([[5n]], new Tensor('float32', new Float32Array(6), [1, 6]));
  assert.deepEqual(texts('Here'), []);
});

void test('the chat receives extra Whisper choices only when context is enabled for that recording', async t => {
  function mock(key, value) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : Reflect.deleteProperty(globalThis, key));
  }
  const requests = [], heard = [];
  mock('Worker', class {
    postMessage(input) {
      if ('install' in input) return this.onmessage({ data: { ready: true } });
      requests.push(input.context);
      this.onmessage({ data: { text: '合う', alternatives: ['会う'] } });
    }
    terminate() {}
  });
  mock('document', { hidden: false });
  mock('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  mock('OfflineAudioContext', class {
    async decodeAudioData() { return { getChannelData: () => new Float32Array(3200).fill(0.1) }; }
  });
  mock('MediaRecorder', class {
    start() { this.state = 'recording'; }
    stop() { void this.onstop(); }
  });
  const whisper = new EveWhisper();
  t.after(() => whisper.release());
  for (const context of [undefined, true, false]) {
    const { promise, resolve } = Promise.withResolvers();
    const stop = await whisper.listen(new AbortController().signal, {
      heard: (...args) => heard.push(args), ended: resolve,
    }, undefined, 'ja', context);
    stop();
    assert.equal(await promise, undefined);
  }
  assert.deepEqual(requests, [false, true, false]);
  assert.deepEqual(heard, [['合う', true], ['合う', true, ['会う']], ['合う', true]]);
});
