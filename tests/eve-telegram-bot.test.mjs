import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTelegramUpdate, telegramBot } from '../lib/eve-telegram-bot.ts';

const botId = '9001';

function messageUpdate(overrides = {}) {
  return {
    update_id: 10,
    message: {
      message_id: 20,
      date: 1_735_689_600,
      from: { id: 42, is_bot: false },
      chat: { id: 42, type: 'private' },
      text: 'hello',
      ...overrides,
    },
  };
}

function callbackUpdate(overrides = {}) {
  return {
    update_id: 11,
    callback_query: {
      id: 'callback-1',
      from: { id: 42, is_bot: false },
      data: 'stop',
      message: {
        message_id: 30,
        date: 1_735_689_601,
        from: { id: Number(botId), is_bot: true },
        chat: { id: 42, type: 'private' },
      },
      ...overrides,
    },
  };
}

void test('parses a private message with date and reply routing', () => {
  const event = parseTelegramUpdate(messageUpdate({ reply_to_message: {
    message_id: 19,
    from: { id: Number(botId), is_bot: true },
    chat: { id: 42, type: 'private' },
  } }), botId);
  assert.deepEqual(event, {
    update: 10,
    user: '42',
    chat: '42',
    message: 20,
    date: 1_735_689_600,
    label: 'message',
    text: 'hello',
    forwarded: false,
    replyTo: 19,
  });
});

void test('keeps forwarded text as material and marks textless media unsupported', () => {
  const forwarded = parseTelegramUpdate(messageUpdate({
    text: undefined,
    caption: 'photo caption',
    forward_origin: { type: 'user' },
  }), botId);
  assert.equal(forwarded?.text, 'photo caption');
  assert.equal(forwarded?.forwarded, true);
  assert.equal(forwarded?.unsupported, undefined);
  const media = parseTelegramUpdate(messageUpdate({ text: undefined, photo: [{ file_id: 'file' }] }), botId);
  assert.equal(media?.text, '');
  assert.equal(media?.unsupported, true);
});

void test('ignores non-private, cross-user, edited, and bot-authored messages', () => {
  assert.equal(parseTelegramUpdate(messageUpdate({ chat: { id: -100, type: 'supergroup' } }), botId), null);
  assert.equal(parseTelegramUpdate(messageUpdate({ chat: { id: 43, type: 'private' } }), botId), null);
  assert.equal(parseTelegramUpdate({ update_id: 1, edited_message: messageUpdate().message }, botId), null);
  assert.equal(parseTelegramUpdate(messageUpdate({ from: { id: Number(botId), is_bot: true } }), botId), null);
  assert.equal(parseTelegramUpdate(messageUpdate({ message_id: 0 }), botId), null);
  assert.equal(parseTelegramUpdate(messageUpdate({ chat: { id: 0, type: 'private' }, from: { id: 0 } }), botId), null);
  assert.equal(parseTelegramUpdate(messageUpdate({ chat: { id: -42, type: 'private' }, from: { id: -42 } }), botId), null);
});

void test('accepts only callbacks from this bot and preserves the original date', () => {
  assert.deepEqual(parseTelegramUpdate(callbackUpdate(), botId), {
    update: 11,
    user: '42',
    chat: '42',
    message: 30,
    date: 1_735_689_601,
    label: 'callback',
    text: 'stop',
    forwarded: false,
    callback: 'callback-1',
  });
  assert.equal(parseTelegramUpdate(callbackUpdate({ message: {
    ...callbackUpdate().callback_query.message,
    from: { id: 9002, is_bot: true },
  } }), botId), null);
  assert.equal(parseTelegramUpdate(callbackUpdate({ from: { id: 43, is_bot: false } }), botId), null);
  const empty = parseTelegramUpdate(callbackUpdate({ data: '' }), botId);
  assert.equal(empty?.callback, 'callback-1');
  assert.equal(empty?.unsupported, true);
});

function response(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

void test('sends plain text, inline buttons, and a reply exactly once', async () => {
  const calls = [];
  const bot = telegramBot('secret-token', async (url, init) => {
    calls.push({ url, init });
    return response({ ok: true, result: { message_id: 55 } });
  });
  assert.equal(await bot.send('42', '<do not parse>', [[{ text: 'Stop', data: 'stop' }]], 20), 55);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.telegram.org/botsecret-token/sendMessage');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    chat_id: '42',
    text: '<do not parse>',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: 'Stop', callback_data: 'stop' }]] },
    reply_parameters: { message_id: 20 },
  });
  assert.equal(JSON.parse(calls[0].init.body).parse_mode, undefined);
});

void test('rejects zero/negative message IDs and text or callback data over the limits before sending', async () => {
  let calls = 0;
  const bot = telegramBot('secret-token', async () => {
    calls += 1;
    return response({ ok: true, result: { message_id: 1 } });
  });
  await assert.rejects(bot.send('0', 'ok'), /invalid/);
  await assert.rejects(bot.send('-42', 'ok'), /invalid/);
  await assert.rejects(bot.send('@channel', 'ok'), /invalid/);
  await assert.rejects(bot.edit('@channel', 55, 'ok'), /invalid/);
  await assert.rejects(bot.send('42', 'ok', undefined, 0), /invalid/);
  await assert.rejects(bot.send('42', 'x'.repeat(4097)), /invalid|limit/);
  await assert.rejects(bot.send('42', 'ok', [[{ text: 'x', data: 'あ'.repeat(22) }]]), /invalid/);
  assert.equal(calls, 0);
});

void test('edits, answers callbacks, and treats not-modified edits as success', async () => {
  const methods = [];
  const bodies = [];
  const bot = telegramBot('secret-token', async (url, init) => {
    methods.push(url.split('/').at(-1));
    bodies.push(JSON.parse(init.body));
    if (url.endsWith('/editMessageText')) {
      return response({ ok: false, description: 'Bad Request: message is not modified' }, { status: 400 });
    }
    return response({ ok: true, result: true });
  });
  await bot.edit('42', 55, 'same', []);
  await bot.answer('callback-1');
  assert.deepEqual(methods, ['editMessageText', 'answerCallbackQuery']);
  assert.deepEqual(bodies[0].reply_markup, { inline_keyboard: [] });
  assert.deepEqual(bodies[1], { callback_query_id: 'callback-1' });
});

void test('does not expose token/body and makes no ambiguous retry', async () => {
  let calls = 0;
  const bot = telegramBot('secret-token', async () => {
    calls += 1;
    throw new Error('secret-token private body should not escape');
  });
  await assert.rejects(bot.send('42', 'private body'), (error) => {
    assert.equal(error.message, 'Telegram request failed');
    assert.equal(error.message.includes('secret-token'), false);
    assert.equal(error.message.includes('private body'), false);
    return true;
  });
  assert.equal(calls, 1);
});

void test('passes an abort signal for the timeout path', async () => {
  let signal;
  const bot = telegramBot('secret-token', async (_url, init) => {
    signal = init.signal;
    return response({ ok: true, result: { message_id: 1 } });
  });
  await bot.send('42', 'ok');
  assert.equal(signal instanceof AbortSignal, true);
  assert.equal(signal.aborted, false);
});
