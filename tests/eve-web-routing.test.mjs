import test from 'node:test';
import assert from 'node:assert/strict';
import { eveWebRoute, eveFreeModel } from '../lib/eve-web-routing.ts';

const all = ['openrouter', 'claude', 'codex'];

void test('Eve selects one available provider by work and language, regardless of listing order', () => {
  for (const [text, provider, task] of [
    ['TypeScript のエラーを直して', 'codex', 'code-ja'],
    ['Debug this Python function', 'codex', 'code'],
    ['会議メモから担当者を抜き出して', 'codex', 'extract-ja'],
    ['Convert this list to JSON', 'codex', 'reformat'],
    ['猫と犬に分類して', 'openrouter', 'classify-ja'],
    ['Classify the tone of this sentence', 'openrouter', 'classify'],
    ['分類してください。' + '文'.repeat(600), 'codex', 'classify-ja'],
    ['記事の冒頭を書き直して', 'claude', 'write-ja'],
    ['Summarize this memo in Japanese', 'claude', 'synthesize-ja'],
    ['旅行の計画を提案して', 'claude', 'plan-ja'],
    ['Analyze both arguments', 'claude', 'analysis'],
  ]) {
    for (const providers of [all, [...all].reverse()]) {
      assert.deepEqual(eveWebRoute(text, providers), { provider, task }, text);
    }
  }
});

void test('provider names in the prompt cannot select a destination or add an unavailable account', () => {
  assert.equal(eveWebRoute('Claude でこのコードを直して', all).provider, 'codex');
  assert.equal(eveWebRoute('Use Codex to draft a letter', all).provider, 'claude');
  assert.equal(eveWebRoute('Use OpenRouter to write a poem', all).provider, 'claude');
  assert.equal(eveWebRoute('Debug this', ['openrouter', 'claude']).provider, 'claude');
  assert.equal(eveWebRoute('計画を立てて', ['codex']).provider, 'codex');
  assert.equal(eveWebRoute('Summarize this', ['openrouter']).provider, 'openrouter');
  for (const unavailable of [[], ['fabricated'], null]) assert.equal(eveWebRoute('Write a story', unavailable), null);
});

void test('Eve keeps Agent designs, automation, actions, web requests and invalid turns on its own path', () => {
  for (const text of [
    'このコードでAgentを作って', 'エージェントを修正して', '前の設計案を直して', '請求を自動化したい', '毎朝メモを分類',
    'さっきの設計を変えて', '手順を作って', 'この表をメールで送る', 'Revise the previous design', 'Build an AIAgent',
    'ツールで分類', '最新の天気を要約', '今週のニュースを比較', '検索して', '出典を調べて', 'このメールを送信',
    'Build an AGENT to summarize my mail', 'Automate this task', 'Use a tool to run this command',
    'Show me the latest reports', 'Search the web', 'Look up current prices', 'Summarize https://example.org/test',
    'Ｓｅａｒｃｈ online', 'sea\u200brch online', '', '   ', 'x'.repeat(3001), null,
  ]) assert.equal(eveWebRoute(text, all), null, text);
});

function entry(id = 'demo/general-chat:free', changes = {}) {
  return {
    id, context_length: 16384, pricing: { prompt: '0', completion: '0.0000', request: 0 },
    architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, ...changes,
  };
}

void test('free chat choices require explicit free input and output, a safe ID and a text reply', () => {
  const price = { prompt: '0', completion: '0' };
  assert.equal(eveFreeModel('code', { data: [entry(undefined, { pricing: price })] }), 'demo/general-chat:free');
  for (const pricing of [
    null, {}, { prompt: 0 }, { completion: '0' }, { ...price, prompt: null }, { ...price, completion: '' },
    { ...price, completion: '0.002' }, { ...price, prompt: '1e-999' }, { ...price, request: '0.10' },
    { ...price, request: false }, { ...price, internal_reasoning: '0.001' },
  ]) assert.equal(eveFreeModel('code', { data: [entry(undefined, { pricing })] }), null);
  for (const id of [
    'paid/a', 'demo/online:free', 'demo/embedding:free', 'demo/guard:free', 'demo/tool:free',
    'demo/name:online:free', 'https://demo/name:free', 'demo/a?x=:free', 'demo/model-uncensored:free',
    'demo/../chat:free', 'openrouter/free', 'openrouter/auto:free', null,
  ]) assert.equal(eveFreeModel('write', { data: [entry(id)] }), null, id);
  for (const row of [
    null, 1, {}, entry(undefined, { name: 'Unfiltered Chat' }), entry(undefined, { context_length: 1024 }),
    entry(undefined, { context_length: Infinity }), entry(undefined, { architecture: null }),
    entry(undefined, { architecture: { input_modalities: ['audio'], output_modalities: ['text'] } }),
    entry(undefined, { architecture: { input_modalities: ['text'], output_modalities: ['image'] } }),
  ]) assert.equal(eveFreeModel('analysis', { data: [row] }), null);
  for (const models of [undefined, null, {}, [], { data: 'bad' }, { data: [] }]) assert.equal(eveFreeModel('code', models), null);
});

void test('model selection uses task fit, Japanese support and a stable tie break', () => {
  const data = ['generic/chat', 'demo/coder', 'demo/reasoning', 'demo/mini', 'qwen/qwen-chat', 'alpha/chat']
    .map(id => entry(id + ':free'));
  for (const [task, choice] of [
    ['code-ja', 'demo/coder'], ['analysis', 'demo/reasoning'], ['plan-ja', 'demo/reasoning'],
    ['classify', 'demo/mini'], ['write-ja', 'qwen/qwen-chat'], ['write', 'alpha/chat'],
  ]) {
    for (const listed of [data, [...data].reverse()]) {
      assert.equal(eveFreeModel(task, { data: listed }), choice + ':free');
    }
  }
  assert.equal(eveFreeModel('code', { data: [entry('demo/coder:free', { pricing: {} }), entry()] }), 'demo/general-chat:free');
});
