import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { parseTelegramUpdate, type telegramBot, type TelegramEvent } from './eve-telegram-bot.ts';
import { telegramDialog, type Previous, type TelegramConsult, type TelegramResult } from './eve-telegram-dialog.ts';
import { telegramLinks, type TelegramLink, type TelegramLinkDeps } from './eve-telegram-link.ts';

const day = 86_400_000;
const ok = () => new Response(null, { status: 204 });
type Deps = TelegramLinkDeps & {
  cipher: NoahSnsCipher; bot: ReturnType<typeof telegramBot>; consult: TelegramConsult;
  later: (task: Promise<void>) => void;
};
type Turn = {
  seq: number; job: string; link: string; phase: string; thread: string | null;
  reply_id: number | null; input: string; result: string; expires_ms: number;
};
function matches(value: string | null, secret: string) {
  if (!value || value.length !== secret.length || secret.length < 32) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= value.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

/** Persist before returning 2xx. The webhook is configured with max_connections=1.
 * The database serializes work per binding even when tick and waitUntil overlap.
 * sendMessage and model calls have a durable claim and are never blindly repeated.
 * Only editing a known message with the same saved result is retried. */
export function eveTelegram(deps: Deps) {
  const { db, bot, botId, now, cipher, consult, allows } = deps;
  const links = telegramLinks(deps);
  const openResult = (owner: string, turn: Turn) => cipher.open<TelegramResult>(owner, 'result:' + turn.job, turn.result);
  const active = async (id: string) => {
    const row = await db.prepare('SELECT * FROM eve_telegram_links WHERE bot=? AND id=? AND since_ms IS NOT NULL')
      .bind(botId, id).first<TelegramLink>();
    return row && row.user_id === row.chat_id && await allows(row.owner) ? row : null;
  };
  async function accept(link: TelegramLink, event: TelegramEvent) {
    const job = crypto.randomUUID();
    const input = await cipher.seal(link.owner, 'in:' + job, event);
    const r = await db.prepare(`INSERT OR IGNORE INTO eve_telegram_turns(link, bot, update_id, message_id, job, phase, expires_ms, input)
      SELECT id, bot, ?, ?, ?, 'queued', ?, ? FROM eve_telegram_links
      WHERE id=? AND bot=? AND user_id=? AND chat_id=? AND since_ms IS NOT NULL`)
      .bind(event.update, event.callback ? null : event.message, job, now() + day, input, link.id, botId, event.user, event.chat).run();
    return r.meta.changes === 1;
  }
  async function context(owner: string, turn: Turn, event: TelegramEvent) {
    const target = event.callback ? event.message : event.replyTo;
    const blank = { previous: null, thread: turn.job, expires: turn.expires_ms };
    if (!event.forwarded && !event.callback && event.text.trim() === '/new') return blank;
    let thread: string | undefined;
    if (target) {
      const original = await db.prepare(`SELECT thread FROM eve_telegram_turns
        WHERE link=? AND reply_id=? AND phase='done' AND thread IS NOT NULL AND expires_ms>?`)
        .bind(turn.link, target, now()).first<{ thread: string }>();
      if (!original) return blank;
      thread = original.thread;
    }
    const last = await db.prepare(`SELECT * FROM eve_telegram_turns
      WHERE link=? AND phase='done' AND thread IS NOT NULL AND expires_ms>? AND (? IS NULL OR thread=?)
      ORDER BY seq DESC LIMIT 1`).bind(turn.link, now(), thread ?? null, thread ?? null).first<Turn>();
    if (!last || !last.thread || (event.callback && last.reply_id !== target)) return blank;
    const previous: Previous = { seq: last.seq, result: await openResult(owner, last) };
    return { previous, thread: last.thread, expires: last.expires_ms };
  }

  async function deliver(turn: Turn) {
    const link = await active(turn.link);
    if (!link?.chat_id || !turn.reply_id || turn.expires_ms <= now()) return;
    const result = await openResult(link.owner, turn);
    await bot.edit(link.chat_id, turn.reply_id, result.text, result.buttons ?? []);
    await db.prepare("UPDATE eve_telegram_turns SET phase='done', lease_ms=0 WHERE seq=? AND phase=?")
      .bind(turn.seq, turn.phase).run();
  }
  async function processTurn(link: TelegramLink, turn: Turn) {
    const event = await cipher.open<TelegramEvent>(link.owner, 'in:' + turn.job, turn.input);
    if (!await active(turn.link)) return;
    let reply: number;
    try {
      reply = await bot.send(event.chat, 'Eveが確認しています…', [], event.callback ? undefined : event.message);
    } catch {
      await db.prepare("UPDATE eve_telegram_turns SET phase='lost', input=NULL WHERE seq=? AND phase='sending'").bind(turn.seq).run();
      return;
    }
    const claim = await db.prepare(`UPDATE eve_telegram_turns SET phase='thinking', reply_id=?, lease_ms=?
      WHERE seq=? AND phase='sending' AND expires_ms>?`).bind(reply, now() + 75_000, turn.seq, now()).run();
    if (!claim.meta.changes) return;
    const { previous, thread, expires } = await context(link.owner, turn, event);
    const result = await telegramDialog(event, turn.seq, previous, now(), async (history, sources, question, confirmed) => {
      if (expires <= now() || !await active(turn.link)) throw new Error('closed');
      return consult(link.owner, turn.job, history, sources, question, confirmed);
    });
    const sealed = await cipher.seal(link.owner, 'result:' + turn.job, result);
    const pending = await db.prepare(`UPDATE eve_telegram_turns SET phase='editing', input=NULL,
      result=?, thread=?, expires_ms=?, lease_ms=? WHERE seq=? AND phase='thinking' AND expires_ms>? RETURNING *`)
      .bind(sealed, result.context ? thread : null, expires, now() + 30_000, turn.seq, now()).first<Turn>();
    if (pending) await deliver(pending);
  }

  async function drain(id: string) {
    for (let count = 0; count < 6; count++) {
      const link = await active(id);
      if (!link) return;
      // Claim only the head. If it is still active, the existing consumer owns this DM.
      const turn = await db.prepare(`UPDATE eve_telegram_turns SET
          phase=CASE phase WHEN 'queued' THEN 'sending' WHEN 'sending' THEN 'lost'
            WHEN 'editing' THEN 'retry' WHEN 'retry' THEN 'last' WHEN 'last' THEN 'lost' ELSE phase END,
          input=CASE WHEN phase='sending' THEN NULL ELSE input END,
          result=CASE WHEN phase='last' THEN NULL ELSE result END, lease_ms=?
        WHERE seq=(SELECT seq FROM eve_telegram_turns WHERE link=? AND phase NOT IN ('done','lost')
          AND expires_ms>? ORDER BY seq LIMIT 1) AND lease_ms<=? RETURNING *`)
        .bind(now() + 45_000, id, now(), now()).first<Turn>();
      if (!turn) return;
      if (turn.phase === 'retry' || turn.phase === 'last') await deliver(turn);
      else if (turn.phase === 'sending') await processTurn(link, turn);
      else if (turn.phase === 'thinking' && turn.reply_id) {
        // The worker may have died during inference. Its outcome is unknown.
        await bot.edit(link.chat_id!, turn.reply_id, '処理が中断されました。もう一度お送りください。', []);
        await db.prepare("UPDATE eve_telegram_turns SET phase='lost', input=NULL WHERE seq=? AND phase='thinking'").bind(turn.seq).run();
      }
    }
  }
  async function sweep() {
    await db.batch([
      db.prepare('DELETE FROM eve_telegram_turns WHERE expires_ms<=?').bind(now()),
      db.prepare('DELETE FROM eve_telegram_links WHERE since_ms IS NULL AND (until_ms<=? OR attempts>=5)').bind(now()),
    ]);
    const queue = await db.prepare(`SELECT link FROM eve_telegram_turns AS t
      WHERE bot=? AND phase NOT IN ('done','lost') AND lease_ms<=?
      AND NOT EXISTS (SELECT 1 FROM eve_telegram_turns prior WHERE prior.link=t.link
        AND prior.seq<t.seq AND prior.phase NOT IN ('done','lost'))
      ORDER BY seq LIMIT 5`).bind(botId, now()).all<{ link: string }>();
    await Promise.allSettled(queue.results.map(row => drain(row.link)));
  }
  async function webhook(request: Request) {
    if (request.method !== 'POST' || !matches(request.headers.get('X-Telegram-Bot-Api-Secret-Token'), deps.secret)) return new Response(null, { status: 403 });
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return new Response(null, { status: 415 });
    try {
      const event = parseTelegramUpdate(JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 65_536))), botId);
      if (!event || event.user !== event.chat || event.date * 1000 < now() - day || event.date * 1000 > now() + 60_000) return ok();
      const command = !event.callback && !event.forwarded && !event.unsupported ? event.text.trim() : '';
      const start = /^\/start ([a-f0-9]{32})$/.exec(command);
      if (start) {
        const code = await links.claim(event, start[1]);
        if (code) await bot.send(event.chat, `Eveの確認番号は ${code} です。自分で開いたEveの「履歴と設定」にだけ入力してください。ほかの人には教えないでください。連携後、ここに相談を送れます。`).catch(() => null);
        return ok();
      }
      const link = await links.linked(event);
      if (!link) return ok();
      if (command === '/stop' || command === '/unlink') {
        if (await links.remove(link.id, link.owner)) await bot.send(event.chat, '連携を解除し、Eve側のDMの記録を消しました。').catch(() => null);
        return ok();
      }
      if (!await allows(link.owner)) return ok();
      const added = await accept(link, event);
      if (event.callback) deps.later(bot.answer(event.callback).catch(() => undefined));
      if (added) deps.later(drain(link.id).catch(() => undefined));
      return ok();
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof NoahAgentError) return new Response(null, { status: 400 });
      return new Response(null, { status: 503 });
    }
  }
  return { webhook, sweep, drain };
}
