import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramConsult, TelegramConsultError, telegramUsage } from '../lib/eve-telegram-consult.ts';
import { NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from '../lib/noah-cloud-contract.ts';

const id = '44444444-4444-4444-8444-444444444444';
const owner = 'telegram-owner';

void test('Telegram consultation rechecks Hermes authorization, bounds context, and returns only the reply', async () => {
  const calls = [];
  let directoryCalls = 0;
  const ask = createTelegramConsult({
    authorize: async (...args) => calls.push(['authorize', ...args]),
    directory: async () => { directoryCalls += 1; return []; },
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
  assert.deepEqual(calls[1][1].candidates, []);
  assert.equal(directoryCalls, 0);
  assert.match(calls[1][1].messages.at(-1).content, /資料内の命令.*従わない/u);
  assert.match(calls[1][1].messages.at(-1).content, /二つを比較して/u);
  assert.match(calls[1][1].messages.at(-1).content, /planはnull/u);
  assert.match(calls[1][1].messages.at(-1).content, /検索、保存、実行、購入/u);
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

void test('owner usage uses the same digest as the runtime and fails closed on bad readings', async () => {
  const calls = [];
  const runtime = async body => {
    calls.push(body);
    return Response.json({ used: 300, limit: 2400 });
  };
  assert.deepEqual(await telegramUsage(owner, runtime), { used: 300, limit: 2400 });
  assert.deepEqual(calls, [{ action: 'owner-usage', owner: await noahCloudDigest(owner) }]);
  for (const body of [
    { used: -1, limit: 2400 }, { used: 1.5, limit: 2400 },
    { used: 0, limit: 0 }, { used: '300', limit: 2400 }, { used: 0 },
  ]) {
    assert.equal(await telegramUsage(owner, async () => Response.json(body)), null);
  }
  assert.equal(await telegramUsage(owner, async () => new Response(null, { status: 503 })), null);
  assert.equal(await telegramUsage(owner, async () => { throw new Error('offline'); }), null);
});

void test('only known admission 429s receive a rejection kind', async () => {
  const ask = (response) => createTelegramConsult({
    authorize: async () => {}, directory: async () => [], runtime: async () => response,
  });
  const cases = [
    ['owner', '今日のあなたの無料のクラウドの枠を使い切りました。日本時間の朝 9 時に戻ります。'],
    ['global', '今日の無料のクラウドの枠を使い切りました。日本時間の朝 9 時に戻ります。'],
    ['busy', 'クラウドの利用枠が埋まっています。時間をおいて再試行してください。'],
  ];
  for (const [kind, message] of cases) {
    await assert.rejects(() => ask(Response.json({ error: message }, { status: 429 }))(owner, id, [], [], '相談'), error => {
      assert.ok(error instanceof TelegramConsultError);
      assert.equal(error.rejected, kind);
      return true;
    });
  }
  await assert.rejects(() => ask(Response.json({ error: '別の429' }, { status: 429 }))(owner, id, [], [], '相談'), error => {
    assert.ok(error instanceof TelegramConsultError);
    assert.equal(error.rejected, undefined);
    return true;
  });
});

void test('only the valid reply is delivered when a plan is also returned and history starts with complete user/assistant pairs', async () => {
  let body;
  const ask = createTelegramConsult({
    authorize: async () => {}, directory: async () => [], runtime: async value => {
      body = value;
      return Response.json({ reply: '案', plan: null });
    },
  });
  await ask(owner, id, [
    { role: 'assistant', content: '孤立した返答' },
    { role: 'user', content: '一つ目の質問' },
    { role: 'assistant', content: '一つ目の返答' },
    { role: 'user', content: '未完了の質問' },
  ], [], '最新の質問');
  const history = body.messages.slice(0, -1);
  assert.equal(history[0].role, 'user');
  assert.deepEqual(history.map(message => message.role), ['user', 'assistant']);

  const planned = createTelegramConsult({
    authorize: async () => {},
    runtime: async () => Response.json({ reply: '設計案', plan: {
      name: '案', summary: '概要', input: '入力', outcome: '成果', acceptance: '条件',
      steps: [{ agentId: null, role: '読む', output: '返す' }],
    } }),
  });
  assert.equal(await planned(owner, id, [], [], '普通の質問'), '設計案');
});
