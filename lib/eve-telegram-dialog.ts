import type { EveChatMessage } from './eve-chat.ts';
import type { TelegramButtons, TelegramEvent } from './eve-telegram-bot.ts';
import { TelegramConsultError, type createTelegramConsult } from './eve-telegram-consult.ts';

export type TelegramConsult = ReturnType<typeof createTelegramConsult>;
type Context = {
  sources: string[]; history: EveChatMessage[];
  confirmation?: { question: string; until: number };
};
export type TelegramResult = { text: string; buttons?: TelegramButtons; context?: Context };
export type Previous = { seq: number; result: TelegramResult };
type Choice = [string, string];
const help = 'そのまま話しかけるか、短い案内を2件転送してください。貼り付けるときは「/add 本文」。別の相談は /new、前の相談の続きはその返事に返信してください。/stop で連携を解除し、Eve側のDMの記録を消します。';
const expired = { text: 'この操作は期限切れです。最新の返事からやり直してください。' };
const compare = 'この2件の違いを、時間・場所・費用・参加条件・持ち物に沿って比べて。記載がなければ不明とし、選択は私に残して。';
const draft = (n: number) => `資料${n}の相手にそのまま送れる問い合わせの下書き。前置きなしで、本文だけを2文で書いて。これまでに伝えた希望を反映し、資料に沿って条件を具体的に質問して。送信や申込みはしないで。`;
const drafts: Choice[][] = [[['1件目の下書き', 'one'], ['2件目の下書き', 'two']]];
const compareButton: Choice[][] = [[['2件を比べて', 'compare']]];
function reply(seq: number, context: Context, text: string, choices: Choice[][] = []): TelegramResult {
  return { text, context, buttons: choices.map(row => row.map(([label, action]) => ({ text: label, data: `${seq}:${action}` }))) };
}

/** Only a fresh, server-rendered button may confirm the exact saved question. No tool execution. */
export async function telegramDialog(
  event: TelegramEvent, seq: number, previous: Previous | null, now: number,
  ask: (history: EveChatMessage[], sources: string[], question: string, confirmed: boolean) => Promise<string>,
): Promise<TelegramResult> {
  if (event.unsupported) return { text: '今は文章と写真などの説明文を読めます。内容を短い文章にして送ってください。' };
  const command = !event.forwarded && !event.callback ? event.text.trim() : '';
  const fresh: Context = { sources: [], history: [] };
  if (command === '/new') return reply(seq, fresh, '新しい相談です。' + help);
  if (command === '/help' || command === '/start') return { text: help };
  if ((event.callback || event.replyTo) && !previous?.result.context) return expired;
  const context = previous?.result.context ?? fresh;
  const { sources, history } = context;
  const next: Context = { sources, history };
  const button = event.callback && previous?.result.buttons?.flat().find(b => b.data === event.text);
  if (event.callback && !button) return expired;
  const choice = button ? button.data.split(':')[1] : '';
  if (event.forwarded || /^\/add(?:\s|$)/u.test(command)) {
    const source = event.forwarded ? event.text.trim() : command.slice(4).trim();
    if (!source || source.length > 1800) return { text: '資料は1件につき1〜1,800文字で送ってください。' };
    if (sources.length >= 2) return { text: 'この相談にはすでに2件あります。別の組み合わせは /new から始められます。' };
    next.sources = [...sources, source];
    const titles = next.sources.map((s, i) => `${i + 1}. ${Array.from(s.replace(/\s+/gu, ' ')).slice(0, 55).join('')}`).join('\n');
    return reply(seq, next, titles + (sources.length ? '\n\n比べる条件を書いて送るか、下のボタンを押してください。' : '\n\nあと1件転送するか、この資料について質問してください。'),
      sources.length ? compareButton : []);
  }
  let question = command;
  if (choice === 'compare') question = compare;
  if (choice === 'one' || choice === 'two') question = draft(choice === 'one' ? 1 : 2);
  if (choice === 'confirm') {
    if (!context.confirmation || context.confirmation.until <= now) return expired;
    question = context.confirmation.question;
  }
  if (!question || question.startsWith('/')) return { text: help };
  try {
    const text = await ask(history, sources, question, choice === 'confirm');
    next.history = [...history.slice(-6), { role: 'user', content: question }, { role: 'assistant', content: text }];
    return reply(seq, next, text, sources.length === 2 ? drafts : []);
  } catch (error) {
    if (error instanceof TelegramConsultError && error.confirmationRequired && choice !== 'confirm') {
      next.confirmation = { question, until: now + 300_000 };
      return reply(seq, next, `この相談と資料をEveのクラウドに送りますか？（5分間有効）\n\n${question.slice(0, 600)}`, [[['今回だけ送る', 'confirm']]]);
    }
    return reply(seq, next, error instanceof TelegramConsultError ? error.message : '返事を受け取れませんでした。時間をおいてもう一度お試しください。');
  }
}
