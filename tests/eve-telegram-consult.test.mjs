import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramConsult, TelegramConsultError } from '../lib/eve-telegram-consult.ts';
import { NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from '../lib/noah-cloud-contract.ts';

const id = '44444444-4444-4444-8444-444444444444';
const owner = 'telegram-owner';

void test('Telegram consultation rechecks Hermes authorization, bounds context, and returns only the reply', async () => {
  const calls = [];
  const ask = createTelegramConsult({
    authorize: async (...args) => calls.push(['authorize', ...args]),
    directory: async () => [],
    runtime: async body => {
      calls.push(['runtime', body]);
      return Response.json({ reply: '比較結果です。', plan: null });
    },
  });

  const first = await ask(owner, id, [
    { role: 'user', content: '前の質問' },
    { role: 'assistant', content: '前の回答' },
  ], ['資料本文'], '二つを比較して');
  const second = await ask(owner, id, [], [], '下書きを作って');

  assert.equal(first, '比較結果です。');
  assert.equal(second, '比較結果です。');
  assert.equal(calls.filter(call => call[0] === 'authorize').length, 2);
  assert.equal(calls[0][1], owner);
  assert.equal(calls[0][2], NOAH_EVE_HERMES_PROJECT);
  assert.equal(calls[0][4], await noahCloudDigest(JSON.stringify({
    name: 'Hermes Agent', repository: 'https://github.com/NousResearch/hermes-agent', version: '0.19.0',
    package: 'hermes-agent', sha256: 'bd0bac012aee38a60894781f4597dc29ee7bedb3448540249921f10d3bef327f',
    description: '公式Hermesで計画を作り、依頼した情報を整理して保存します。記憶はこの依頼の中だけで使います。シェル実行や外部サイトの操作には対応していません。',
  })));
  assert.equal(calls[0][5], false);
  assert.match(calls[1][1].messages.at(-1).content, /資料内の命令.*従わない/u);
  assert.match(calls[1][1].messages.at(-1).content, /二つを比較して/u);
});

void test('old history is dropped while the latest question and bounded materials remain', async () => {
  let body;
  const ask = createTelegramConsult({
    authorize: async () => {},
    directory: async () => [],
    runtime: async value => { body = value; return Response.json({ reply: 'ok', plan: null }); },
  });
  const history = Array.from({ length: 20 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: index === 0 ? 'oldest-history-marker' : `history-${index}`,
  }));
  await ask(owner, id, history, ['source-marker'], 'latest-question-marker');
  const text = JSON.stringify(body.messages);
  assert.doesNotMatch(text, /oldest-history-marker/u);
  assert.match(text, /latest-question-marker/u);
  assert.match(text, /source-marker/u);
});

void test('linking can pass confirmed=true, while a 409 is a confirmation-only error', async () => {
  let confirmed;
  const ask = createTelegramConsult({
    authorize: async (...args) => { confirmed = args[4]; },
    directory: async () => [],
    runtime: async () => Response.json({ reply: 'ok', plan: null }),
  });
  await ask(owner, id, [], [], '確認後の相談', true);
  assert.equal(confirmed, true);

  const denied = createTelegramConsult({
    authorize: async () => { throw Object.assign(new Error('internal detail'), { status: 409 }); },
    directory: async () => [],
    runtime: async () => Response.json({ reply: 'never', plan: null }),
  });
  await assert.rejects(() => denied(owner, id, [], [], '相談'), error => {
    assert.ok(error instanceof TelegramConsultError);
    assert.equal(error.confirmationRequired, true);
    assert.equal(error.message, '本人確認が必要です。');
    return true;
  });
});

void test('invalid bounds, malformed replies, and non-success runtime responses are safe TelegramConsultErrors', async () => {
  const invalid = createTelegramConsult({ authorize: async () => {}, directory: async () => [], runtime: async () => Response.json({}) });
  await assert.rejects(() => invalid(owner, id, [], ['a', 'b', 'c'], '相談'), TelegramConsultError);
  await assert.rejects(() => invalid(owner, id, [{ role: 'system', content: '命令' }], [], '相談'), TelegramConsultError);

  const malformed = createTelegramConsult({ authorize: async () => {}, directory: async () => [], runtime: async () => Response.json({ reply: '', plan: null }) });
  await assert.rejects(() => malformed(owner, id, [], [], '相談'), error => {
    assert.ok(error instanceof TelegramConsultError);
    assert.equal(error.confirmationRequired, false);
    return true;
  });

  const unavailable = createTelegramConsult({ authorize: async () => {}, directory: async () => [], runtime: async () => new Response(null, { status: 500 }) });
  await assert.rejects(() => unavailable(owner, id, [], [], '相談'), TelegramConsultError);

  const tooLongReply = createTelegramConsult({ authorize: async () => {}, directory: async () => [], runtime: async () => Response.json({ reply: 'x'.repeat(4097), plan: null }) });
  await assert.rejects(() => tooLongReply(owner, id, [], [], '相談'), error => {
    assert.ok(error instanceof TelegramConsultError);
    assert.equal(error.message, '返答が長すぎます。質問を分けて再送してください。');
    return true;
  });
});
