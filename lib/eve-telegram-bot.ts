export type TelegramEvent = {
  update: number;
  user: string;
  chat: string;
  message: number;
  date: number;
  label: string;
  text: string;
  forwarded: boolean;
  callback?: string;
  replyTo?: number;
  unsupported?: boolean;
};

export type TelegramButtons = { text: string; data: string }[][];

const API_ORIGIN = 'https://api.telegram.org';
const MAX_TEXT_LENGTH = 4096;
const MAX_CALLBACK_BYTES = 64;
const REQUEST_TIMEOUT_MS = 15_000;

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function positiveInteger(value: unknown): number | null {
  const parsed = integer(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function telegramId(value: unknown): string | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const raw = String(value).trim();
  if (!/^-?\d+$/.test(raw)) return null;
  const negative = raw.startsWith('-');
  const digits = raw.replace(/^-?0+/, '') || '0';
  return negative && digits !== '0' ? `-${digits}` : digits;
}

function sameId(left: unknown, right: unknown): boolean {
  const a = telegramId(left);
  const b = telegramId(right);
  return a !== null && b !== null && a !== '0' && !a.startsWith('-') && a === b;
}

function positiveId(value: string | null): value is string {
  return value !== null && value !== '0' && !value.startsWith('-');
}

function hasForwardOrigin(message: UnknownRecord): boolean {
  return 'forward_origin' in message
    || 'forward_from' in message
    || 'forward_from_chat' in message
    || 'forward_sender_name' in message
    || 'forward_date' in message
    || message.is_automatic_forward === true;
}

function messageText(message: UnknownRecord): string {
  if (typeof message.text === 'string') return message.text;
  if (typeof message.caption === 'string') return message.caption;
  return '';
}

function privateMessageContext(message: UnknownRecord, botId: string) {
  const chat = record(message.chat);
  const from = record(message.from);
  if (!chat || chat.type !== 'private' || !from) return null;
  const chatId = telegramId(chat.id);
  const userId = telegramId(from.id);
  if (!chatId || !userId || chatId !== userId || userId === botId) return null;
  if (chatId === '0' || chatId.startsWith('-')) return null;
  if (from.is_bot === true) return null;
  const messageId = positiveInteger(message.message_id);
  const date = integer(message.date);
  if (messageId === null || date === null) return null;
  return { chatId, userId, messageId, date };
}

function replyToBotMessage(message: UnknownRecord, botId: string, chatId: string): number | undefined {
  const reply = record(message.reply_to_message);
  if (!reply) return undefined;
  const replyFrom = record(reply.from);
  const replyChat = record(reply.chat);
  const replyMessageId = positiveInteger(reply.message_id);
  if (!replyFrom || !replyChat || replyChat.type !== 'private' || replyMessageId === null) return undefined;
  if (!sameId(replyChat.id, chatId) || !sameId(replyFrom.id, botId) || replyFrom.is_bot !== true) return undefined;
  return replyMessageId;
}

function parseMessage(raw: UnknownRecord, botId: string): TelegramEvent | null {
  const message = record(raw.message);
  if (!message) return null;
  const context = privateMessageContext(message, botId);
  if (!context) return null;
  const text = messageText(message);
  const forwarded = hasForwardOrigin(message);
  const replyTo = replyToBotMessage(message, botId, context.chatId);
  return {
    update: integer(raw.update_id) as number,
    user: context.userId,
    chat: context.chatId,
    message: context.messageId,
    date: context.date,
    label: 'message',
    text,
    forwarded,
    ...(replyTo === undefined ? {} : { replyTo }),
    ...(text ? {} : { unsupported: true }),
  };
}

function parseCallback(raw: UnknownRecord, botId: string): TelegramEvent | null {
  const query = record(raw.callback_query);
  if (!query) return null;
  const callbackMessage = record(query.message);
  const callbackUser = record(query.from);
  if (!callbackMessage || !callbackUser) return null;
  const chat = record(callbackMessage.chat);
  const bot = record(callbackMessage.from);
  if (!chat || chat.type !== 'private' || !bot) return null;
  const chatId = telegramId(chat.id);
  const userId = telegramId(callbackUser.id);
  const botMessageId = positiveInteger(callbackMessage.message_id);
  const date = integer(callbackMessage.date);
  const callbackId = typeof query.id === 'string' && query.id ? query.id : null;
  if (!chatId || !userId || chatId !== userId || botMessageId === null || date === null || !callbackId) return null;
  if (!sameId(bot.id, botId) || bot.is_bot !== true || callbackUser.is_bot === true) return null;
  const data = typeof query.data === 'string' ? query.data : '';
  return {
    update: integer(raw.update_id) as number,
    user: userId,
    chat: chatId,
    message: botMessageId,
    date,
    label: 'callback',
    text: data,
    forwarded: false,
    callback: callbackId,
    ...(data ? {} : { unsupported: true }),
  };
}

/** Parse only actionable events from a Telegram private chat with this bot. */
export function parseTelegramUpdate(raw: unknown, botId: string): TelegramEvent | null {
  const update = record(raw);
  const updateId = positiveInteger(update?.update_id);
  const normalizedBotId = telegramId(botId);
  if (!update || updateId === null || !positiveId(normalizedBotId)) return null;
  if (record(update.message)) return parseMessage({ ...update, update_id: updateId }, normalizedBotId);
  if (record(update.callback_query)) return parseCallback({ ...update, update_id: updateId }, normalizedBotId);
  return null;
}

function plainText(value: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > MAX_TEXT_LENGTH) {
    throw new Error('Telegram text is invalid or exceeds the limit');
  }
  return value;
}

function chatId(value: string): string {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('Telegram chat is invalid');
  }
  return value;
}

function messageId(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Telegram message is invalid');
  return value;
}

function inlineKeyboard(buttons: TelegramButtons | undefined, clearEmpty = false): UnknownRecord | undefined {
  if (buttons === undefined) return undefined;
  if (!Array.isArray(buttons)) throw new Error('Telegram buttons are invalid');
  if (buttons.length === 0) return clearEmpty ? { inline_keyboard: [] } : undefined;
  const keyboard = buttons.map((row) => {
    if (!Array.isArray(row) || row.length === 0) throw new Error('Telegram buttons are invalid');
    return row.map((button) => {
      if (!button || typeof button.text !== 'string' || button.text.length === 0
        || typeof button.data !== 'string' || button.data.length === 0
        || new TextEncoder().encode(button.data).length > MAX_CALLBACK_BYTES) {
        throw new Error('Telegram button is invalid');
      }
      return { text: button.text, callback_data: button.data };
    });
  });
  return { inline_keyboard: keyboard };
}

function timeoutSignal(): { signal: AbortSignal; wait: Promise<never>; clear: () => void } {
  const controller = new AbortController();
  let rejectTimeout: ((reason?: unknown) => void) | undefined;
  const wait = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  const timer = setTimeout(() => {
    controller.abort();
    rejectTimeout?.(failure());
  }, REQUEST_TIMEOUT_MS);
  return { signal: controller.signal, wait, clear: () => clearTimeout(timer) };
}

function failure(): Error {
  return new Error('Telegram request failed');
}

async function request(
  token: string,
  fetcher: typeof fetch,
  method: 'sendMessage' | 'editMessageText' | 'answerCallbackQuery',
  body: UnknownRecord,
  allowNotModified = false,
): Promise<UnknownRecord> {
  if (typeof token !== 'string' || token.length === 0) throw failure();
  const timeout = timeoutSignal();
  try {
    const response = await Promise.race([
      fetcher(`${API_ORIGIN}/bot${token}/${method}`, {
        method: 'POST', redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: timeout.signal,
      }),
      timeout.wait,
    ]);
    let payload: unknown;
    try {
      payload = await Promise.race([response.json(), timeout.wait]);
    } catch {
      throw failure();
    }
    const parsed = record(payload);
    if (!parsed || parsed.ok !== true || response.ok === false) {
      if (allowNotModified && typeof parsed?.description === 'string'
        && /message is not modified/i.test(parsed.description)) return { ok: true, result: true };
      throw failure();
    }
    return parsed;
  } catch (error) {
    if (error instanceof Error && error.message === 'Telegram request failed') throw error;
    throw failure();
  } finally {
    timeout.clear();
  }
}

export function telegramBot(token: string, fetcher: typeof fetch = fetch) {
  const send = async (chat: string, text: string, buttons?: TelegramButtons, replyTo?: number): Promise<number> => {
    const body: UnknownRecord = { chat_id: chatId(chat), text: plainText(text), link_preview_options: { is_disabled: true } };
    const replyMarkup = inlineKeyboard(buttons);
    if (replyMarkup) body.reply_markup = replyMarkup;
    if (replyTo !== undefined) body.reply_parameters = { message_id: messageId(replyTo) };
    const payload = await request(token, fetcher, 'sendMessage', body);
    const result = record(payload.result);
    const sentId = positiveInteger(result?.message_id);
    if (sentId === null) throw failure();
    return sentId;
  };

  const edit = async (chat: string, message: number, text: string, buttons?: TelegramButtons): Promise<void> => {
    const body: UnknownRecord = { chat_id: chatId(chat), message_id: messageId(message), text: plainText(text), link_preview_options: { is_disabled: true } };
    const replyMarkup = inlineKeyboard(buttons, true);
    if (replyMarkup) body.reply_markup = replyMarkup;
    await request(token, fetcher, 'editMessageText', body, true);
  };

  const answer = async (id: string): Promise<void> => {
    if (typeof id !== 'string' || id.length === 0) throw new Error('Telegram callback is invalid');
    await request(token, fetcher, 'answerCallbackQuery', { callback_query_id: id });
  };

  return { send, edit, answer };
}
