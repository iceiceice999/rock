import type { EveChatMessage } from './eve-chat.ts';
import type { TelegramButtons, TelegramEvent } from './eve-telegram-bot.ts';
import { TelegramConsultError, type createTelegramConsult, type TelegramUsage } from './eve-telegram-consult.ts';
import {
  telegramAnswer,
  telegramCompare,
  telegramDraft,
  telegramHelp,
  telegramOriginals,
  telegramRejection,
  telegramUsageText,
} from './eve-telegram-content.ts';

export type TelegramConsult = ReturnType<typeof createTelegramConsult>;
type Batch = { items: string[] };
type Pending = { question: string; until: number };
type Context = {
  sources: string[];
  history: EveChatMessage[];
  confirmation?: { question: string; until: number };
  batch?: Batch;
  pending?: Pending;
};
export type TelegramResult = {
  text: string;
  buttons?: TelegramButtons;
  context?: Context;
  implicit?: false;
  answer?: true;
};
export type Previous = { seq: number; result: TelegramResult };
type Choice = [string, string];

const expired = 'この操作は期限切れです。最新の返事からやり直してください。';
const day = 86_400_000;
const confirmationLifetime = 300_000;
const batchMaxItems = 8;
const batchMaxCharacters = 1_800;

function cloneContext(value: Context | null | undefined): Context {
  const context: Context = {
    sources: Array.isArray(value?.sources) ? [...value.sources] : [],
    history: Array.isArray(value?.history) ? value.history.map(message => ({ ...message })) : [],
  };
  if (value?.confirmation) context.confirmation = { ...value.confirmation };
  if (value?.batch) context.batch = { items: [...value.batch.items] };
  if (value?.pending) context.pending = { ...value.pending };
  return context;
}

function reply(seq: number, context: Context, text: string, choices: Choice[][] = [], answer = false): TelegramResult {
  const result: TelegramResult = {
    text,
    context,
    buttons: choices.map(row => row.map(([label, action]) => ({ text: label, data: String(seq) + ':' + action }))),
  };
  if (answer) result.answer = true;
  return result;
}

function batchButtons(items: string[]): Choice[][] {
  if (!items.length) return [[['取り消す', 'cancel']]];
  return [
    [['まとめて相談', 'submit'], ['中身を確認', 'view']],
    [['直前を戻す', 'undo'], ['取り消す', 'cancel']],
  ];
}

function transientButtons(context: Context): Choice[][] {
  if (context.confirmation) return [[['今回だけ送る', 'confirm']], [['取り消す', 'cancel']]];
  if (context.pending) return [[['もう一度相談', 'retry']], [['取り消す', 'cancel']]];
  if (context.batch) return batchButtons(context.batch.items);
  return [];
}

function sourceButtons(sources: string[]): Choice[][] {
  // Keep the historical compare button in the first row for old clients.
  if (sources.length !== 2) return [];
  return [[['2件を比べて', 'compare']], [['原文を見る（枠不要）', 'originals']]];
}

function answerButtons(sources: string[]): Choice[][] {
  if (sources.length !== 2) return [];
  // Keep the historical draft row unchanged; originals is an additional row.
  return [[['1件目の下書き', 'one'], ['2件目の下書き', 'two']], [['原文を見る（枠不要）', 'originals']]];
}

function batchSummary(items: string[]): string {
  if (!items.length) return 'まとめる材料を1通ずつ送ってください。\n「まとめて相談」を押すまでAIは使いません。';
  const characters = items.join('\n').length;
  return 'まとめる材料を' + items.length + '/' + batchMaxItems + '通受け取りました（'
    + characters + '/' + batchMaxCharacters + '文字）。\n「中身を確認」で読み直し、「直前を戻す」で最後の1通を戻せます。'
    + '\n「まとめて相談」を押すまでAIは使いません。';
}

function batchView(items: string[]): string {
  return items.map((item, index) => '【' + (index + 1) + '通目】\n' + item).join('\n\n');
}

function appendBatch(context: Context, value: string): { ok: true } | { ok: false; text: string } {
  const item = value.trim();
  const items = context.batch?.items ?? [];
  if (!item) return { ok: false, text: 'まとめる文章を送ってください。内容はまだ変えていません。' };
  if (items.length >= batchMaxItems) {
    return { ok: false, text: 'まとめられるのは' + batchMaxItems + '通までです。中身を確認するか、直前を戻してください。' };
  }
  const total = items.join('\n').length + (items.length ? 1 : 0) + item.length;
  if (item.length > batchMaxCharacters || total > batchMaxCharacters) {
    return { ok: false, text: 'まとめる文章は合計' + batchMaxCharacters + '文字までです。今の内容は残しています。' };
  }
  context.batch = { items: [...items, item] };
  return { ok: true };
}

function clearTransient(context: Context) {
  delete context.batch;
  delete context.pending;
  delete context.confirmation;
}

function statusForContext(seq: number, context: Context, text: string): TelegramResult {
  return reply(seq, context, text, transientButtons(context));
}

function answerHistory(history: EveChatMessage[], question: string, text: string): EveChatMessage[] {
  return [
    ...history.slice(-6),
    { role: 'user', content: question },
    { role: 'assistant', content: text },
  ];
}

function sourceValue(event: TelegramEvent, command: string): string {
  return event.forwarded ? event.text.trim() : command.slice(4).trim();
}

/** Only a fresh, server-rendered button may confirm the exact saved question. No tool execution. */
export async function telegramDialog(
  event: TelegramEvent,
  seq: number,
  previous: Previous | null,
  now: number,
  ask: (history: EveChatMessage[], sources: string[], question: string, confirmed: boolean) => Promise<string>,
  options: { expires: number; usage?: () => Promise<TelegramUsage | null> } = { expires: now + day },
): Promise<TelegramResult> {
  const base = cloneContext(previous?.result.context);
  const contextExpires = options.expires;
  if (event.unsupported) return statusForContext(seq, base, '今は文章と写真などの説明文を読めます。内容を短い文章にして送ってください。');

  const command = !event.forwarded && !event.callback ? event.text.trim() : '';
  const commandLower = command.toLowerCase();
  if (commandLower === '/new') {
    const fresh = { sources: [], history: [] } satisfies Context;
    return reply(seq, fresh, '新しい相談です。\n\n' + telegramHelp, [[['何通かまとめる', 'batch']]]);
  }
  if (commandLower === '/help' || commandLower === '/start') return { text: telegramHelp };
  if (commandLower === '/usage') {
    let usage: TelegramUsage | null = null;
    try { usage = options.usage ? await options.usage() : null; } catch { usage = null; }
    return { text: telegramUsageText(usage) };
  }

  if ((event.callback || event.replyTo) && !previous?.result.context) return { text: expired };
  const button = event.callback && previous?.result.buttons?.flat().find(item => item.data === event.text);
  if (event.callback && !button) return statusForContext(seq, base, expired);
  const choice = button ? button.data.split(':')[1] : '';

  if (commandLower === '/cancel' || choice === 'cancel') {
    const hadTransient = Boolean(base.batch || base.pending || base.confirmation);
    clearTransient(base);
    return statusForContext(seq, base, hadTransient
      ? 'まとめる相談・保留中の相談を取り消しました。AIは使っていません。'
      : '取り消す相談はありません。\n\n' + telegramHelp);
  }

  // All actual consultation attempts use this one path. It is also the only
  // place that turns a successful model reply into answer:true.
  const runAsk = async (context: Context, question: string, confirmed: boolean): Promise<TelegramResult> => {
    const next = cloneContext(context);
    clearTransient(next);
    try {
      const text = await ask(context.history, context.sources, question, confirmed);
      const answer = telegramAnswer(text, question);
      next.history = answerHistory(context.history, question, answer);
      return reply(seq, next, answer, answerButtons(context.sources), true);
    } catch (error) {
      const rejected = error instanceof TelegramConsultError ? error.rejected : undefined;
      if (rejected) {
        next.pending = { question, until: contextExpires };
        return statusForContext(seq, next, telegramRejection(rejected, question, now, contextExpires));
      }
      if (error instanceof TelegramConsultError && error.confirmationRequired && !confirmed) {
        next.confirmation = { question, until: Math.min(now + confirmationLifetime, contextExpires) };
        const review = 'この質問と直近の会話、資料' + next.sources.length + '件をEveのクラウドに送りますか？'
          + '（最長5分間有効）\n\n';
        // Never have the user approve an unseen tail of a question.
        if (review.length + question.length > 4096) {
          delete next.confirmation;
          return reply(seq, next, '質問が確認画面に収まりません。少し短くして送ってください。');
        }
        return statusForContext(seq, next, review + question);
      }
      // Unknown failures never offer an automatic retry. A known held request
      // is also not silently retained after an unknown outcome.
      return reply(seq, next, error instanceof TelegramConsultError
        ? error.message : '返事を受け取れませんでした。時間をおいてもう一度お試しください。');
    }
  };

  // A quota rejection is an exact pending question. Its original sources and
  // history stay in the surrounding context, so ordinary input cannot mix in.
  if (base.pending) {
    if (choice === 'retry') {
      if (base.pending.until <= now) return statusForContext(seq, base, expired);
      return runAsk(base, base.pending.question, false);
    }
    return statusForContext(seq, base, '保留中の質問があります。今回のメッセージは追加していません。取り消すには /cancel、別の相談は /new から始められます。');
  }

  // No later note or forwarded source can change an approval in progress.
  if (base.confirmation) {
    if (base.confirmation.until <= now) {
      delete base.confirmation;
      return reply(seq, base, '送信の確認期限が切れました。AIには送っていません。質問をもう一度送ってください。');
    }
    if (choice === 'confirm') return runAsk(base, base.confirmation.question, true);
    return statusForContext(seq, base, '送信の確認待ちです。今回のメッセージは追加していません。内容を変えるには /cancel を送ってください。\n\n' + base.confirmation.question);
  }

  // Forwarded text and /add remain ordinary sources even while /batch is open.
  // In particular, a forwarded body beginning with /stop is data, not a stop.
  if (event.forwarded || /^\/add(?:\s|$)/u.test(command)) {
    const source = sourceValue(event, command);
    if (!source || source.length > 1_800) return statusForContext(seq, base, '資料は1件につき1〜1,800文字で送ってください。');
    if (base.sources.length >= 2) return statusForContext(seq, base, 'この相談にはすでに2件あります。別の組み合わせは /new から始められます。');
    const next = cloneContext(base);
    next.sources = [...base.sources, source];
    const titles = next.sources.map((value, index) => String(index + 1) + '. '
      + Array.from(value.replace(/\s+/gu, ' ')).slice(0, 55).join('')).join('\n');
    if (base.batch) return statusForContext(seq, next, titles + '\n\n資料を追加しました。\n' + batchSummary(base.batch.items));
    const text = titles + (base.sources.length
      ? '\n\n比べる条件を書いて送るか、下のボタンを押してください。'
      : '\n\nあと1件転送するか、この資料について質問してください。');
    return reply(seq, next, text, sourceButtons(next.sources));
  }

  const startBatch = (initial = '') => {
    if (base.batch) return statusForContext(seq, base, 'すでにまとめる相談を受け付けています。内容を確認してから続けてください。');
    const next = cloneContext(base);
    next.batch = { items: [] };
    if (initial) {
      const added = appendBatch(next, initial);
      if (!added.ok) return statusForContext(seq, next, added.text);
    }
    return reply(seq, next, batchSummary(next.batch.items), batchButtons(next.batch.items));
  };
  if (choice === 'batch') return startBatch();
  if (/^\/batch(?:\s|$)/u.test(commandLower)) return startBatch(command.slice('/batch'.length).trim());

  if (base.batch) {
    if (choice === 'view') return reply(seq, base, batchView(base.batch.items), batchButtons(base.batch.items));
    if (choice === 'undo') {
      base.batch.items = base.batch.items.slice(0, -1);
      return reply(seq, base, base.batch.items.length ? batchSummary(base.batch.items) : '最後の材料を戻しました。まとめる材料を送ってください。', batchButtons(base.batch.items));
    }
    if (choice === 'submit') {
      if (!base.batch.items.length) return reply(seq, base, batchSummary([]), batchButtons([]));
      return runAsk(base, base.batch.items.join('\n'), false);
    }
    if (command.startsWith('/')) {
      return reply(seq, base, telegramHelp + '\n\nそのコマンドはまとめる材料には追加していません。', batchButtons(base.batch.items));
    }
    const added = appendBatch(base, event.text);
    return statusForContext(seq, base, added.ok ? batchSummary(base.batch.items) : added.text);
  }

  if (choice === 'originals') {
    if (!base.sources.length) return statusForContext(seq, base, '原文を表示できる資料がありません。');
    const choices: Choice[][] = [[['2件を比べて', 'compare']]];
    if (base.sources.length === 2 && base.history.length) choices.push(answerButtons(base.sources)[0]);
    return reply(seq, base, telegramOriginals(base.sources), choices);
  }

  let question = command;
  if (choice === 'compare') question = telegramCompare;
  if (choice === 'one' || choice === 'two') question = telegramDraft(choice === 'one' ? 1 : 2);
  if (!question || question.startsWith('/')) return statusForContext(seq, base, telegramHelp);
  return runAsk(base, question, false);
}
