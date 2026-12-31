import test from 'node:test';
import assert from 'node:assert/strict';
import { eveSpokenLanguage } from '../lib/eve-voice-language.ts';
import { eveVoiceContext, voicePassage } from '../lib/eve-voice-context.ts';
import { selectVoiceCandidate, tokenLogLikelihood } from '../lib/eve-voice-score.ts';

void test('Context scoring uses log probabilities of the next token with a stable softmax', () => {
  const ids = BigInt64Array.from([0n, 1n, 0n]);
  const same = tokenLogLikelihood(ids, Float32Array.from([9000, 9000, -9000, -9000, 1, 2]), 2);
  assert.ok(Math.abs(same - 2 * Math.log(0.5)) < 1e-9);
  assert.ok(tokenLogLikelihood(ids, [0, 10, 10, 0, 1, 2], 2) > same);
  assert.throws(() => tokenLogLikelihood(ids, [0, 10], 2));
});

void test('Only nearby draft text and checked local alternatives inform the choice', async () => {
  const draft = '非公開'.repeat(60) + '病院で（仮）また来週。';
  const passage = voicePassage('先生に合う予定です。', draft, draft.indexOf('（'), draft.indexOf('）') + 1, 'ja',
    ['先生に合う予定です。', '先生に会う予定です。', '先生に会う予定ではありません。', '先生に会う予定です。']);
  assert.ok(passage.before.length <= 96);
  assert.ok(passage.before.endsWith('病院で'));
  assert.equal(passage.after, 'また来週。');
  assert.equal(passage.alternatives.filter(s => s.includes('会う')).length, 1);
  assert.ok(passage.alternatives.every(s => !s.includes('ません')));
  assert.equal(await selectVoiceCandidate(passage, async span => span.includes('病院で先生に会う予定です。また来週。') ? -5 : -10), '先生に会う予定です。');
  assert.equal(await selectVoiceCandidate(passage, async span => span.includes('会う') ? -9 : -10), undefined);
  assert.equal(await selectVoiceCandidate(passage, async span => span.includes('合う') ? -10 : -5), undefined);
});

void test('Recognition alternatives can help even without a matching dictionary entry', async () => {
  const passage = voicePassage('Send the file to the new sight.', 'Please ', 7, 7, 'en', ['Send the file to the new site.']);
  assert.equal(await selectVoiceCandidate(passage, async span => span.endsWith('site.') ? -2 : -7), 'Send the file to the new site.');
});

void test('Preparing Qwen never includes text, and an unlisted reply cannot replace any words', async t => {
  const old = globalThis.Worker;
  t.after(() => { if (old) globalThis.Worker = old; else Reflect.deleteProperty(globalThis, 'Worker'); });
  const sent = [];
  let closed = 0;
  globalThis.Worker = class {
    postMessage(message) {
      sent.push(message);
      this.onmessage({ data: message.install ? { ready: true } : { text: '今日は仕事を休みたい。' } });
    }
    terminate() { closed++; }
  };
  const { signal } = new AbortController();
  await eveVoiceContext(signal, { install: true });
  assert.deepEqual(sent, [{ install: true }]);
  assert.equal(await eveVoiceContext(signal, voicePassage('今日は先生に合う。', '', 0, 0, 'ja')), undefined);
  assert.equal(closed, 2);
  await eveVoiceContext(signal, voicePassage('いいですね。', '', 0, 0, 'ja'));
  assert.equal(closed, 2);
});

void test('自動判定で聞いた文は、文字から言葉を決めて文脈補正に渡す', () => {
  for (const [text, locale, code] of [
    ['先生に合う予定です。', 'en', 'ja'], ['오늘 회의', 'ja', 'ko'], ['اجتماع اليوم', 'ja', 'ar'],
    ['今天开会', 'zh-CN', 'zh'], ['会議', 'ja', 'ja'], ['Meet the team', 'ja', 'en'], ['Reunión de hoy', 'es', 'es'], ['12:30', 'ja', 'en'],
  ]) assert.equal(eveSpokenLanguage(text, locale), code, text);
});
