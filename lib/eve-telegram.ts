import { telegramDeviceApi, type TelegramTurn as Turn } from './eve-telegram-device.ts';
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
  usage?: (owner: string) => Promise<{ used: number; limit: number } | null>;
  later: (task: Promise<void>) => void;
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
  const openResult = (owner: string, turn: Turn) => {
    if (!turn.result) throw new Error('result unavailable');
    return cipher.open<TelegramResult>(owner, 'result:' + turn.job, turn.result);
  };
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
  async function markImplicitBoundary(owner: string, row: Turn | null) {
    if (!row?.result || (row.phase !== 'done' && row.phase !== 'lost')) return;
    const previous = await openResult(owner, row);
    if (previous.implicit === false) return;
    const sealed = await cipher.seal(owner, 'result:' + row.job, { ...previous, implicit: false });
    await db.prepare(`UPDATE eve_telegram_turns SET result=?
      WHERE seq=? AND phase IN ('done','lost') AND result=?`).bind(sealed, row.seq, row.result).run();
  }
  async function latestThread(link: string) {
    return db.prepare(`SELECT * FROM eve_telegram_turns
      WHERE link=? AND phase IN ('done','lost') AND thread IS NOT NULL ORDER BY seq DESC LIMIT 1`).bind(link).first<Turn>();
  }
  async function currentContext(owner: string, turn: Turn) {
    const blank = { previous: null, thread: turn.job, expires: turn.expires_ms };
    const last = await latestThread(turn.link);
    if (!last || !last.thread || last.expires_ms <= now() || !last.result) return blank;
    const result = await openResult(owner, last);
    if (result.implicit === false) return blank;
    // Losing the Telegram edit cannot revoke a choice to keep inference local.
    // Drop an unseen answer and any buttons until explicitly recovered via /last.
    if (last.phase !== 'done') {
      if (!result.context?.local) return blank;
      const previous: Previous = { seq: last.seq, result: { text: '', context: { local: true, history: [], sources: [] } } };
      return { previous, thread: last.thread, expires: last.expires_ms };
    }
    const previous: Previous = { seq: last.seq, result };
    return { previous, thread: last.thread, expires: last.expires_ms };
  }
  async function context(owner: string, turn: Turn, event: TelegramEvent) {
    const target = event.callback ? event.message : event.replyTo;
    const blank = { previous: null, thread: turn.job, expires: turn.expires_ms };
    let thread: string | undefined;
    if (target) {
      const original = await db.prepare(`SELECT thread FROM eve_telegram_turns
        WHERE link=? AND reply_id=? AND phase='done' AND thread IS NOT NULL AND expires_ms>?`)
        .bind(turn.link, target, now()).first<{ thread: string }>();
      if (!original) return blank;
      thread = original.thread;
      const current = await latestThread(turn.link);
      if (event.callback && (!current || current.thread !== thread || current.reply_id !== target)) return blank;
      if (!event.callback && current && current.thread !== thread) await markImplicitBoundary(owner, current);
    }
    if (!thread) return currentContext(owner, turn);
    const last = await db.prepare(`SELECT * FROM eve_telegram_turns
        WHERE link=? AND phase='done' AND thread=? AND expires_ms>? ORDER BY seq DESC LIMIT 1`)
      .bind(turn.link, thread, now()).first<Turn>();
    if (!last || !last.thread || last.phase !== 'done' || last.expires_ms <= now() || !last.result) return blank;
    const result = await openResult(owner, last);
    const previous: Previous = { seq: last.seq, result };
    return { previous, thread: last.thread, expires: last.expires_ms };
  }

  async function claimButton(owner: string, linkId: string, previous: Previous | null, event: TelegramEvent) {
    if (!event.callback || !previous) return false;
    const button = previous.result.buttons?.flat().find(item => item.data === event.text);
    if (!button) return false;
    const row = await db.prepare(`SELECT * FROM eve_telegram_turns
      WHERE link=? AND seq=? AND reply_id=? AND phase='done' AND result IS NOT NULL`)
      .bind(linkId, previous.seq, event.message).first<Turn>();
    if (!row?.result) return false;
    const latest = await db.prepare(`SELECT seq FROM eve_telegram_turns
      WHERE link=? AND phase='done' AND thread IS NOT NULL ORDER BY seq DESC LIMIT 1`).bind(linkId).first<{ seq: number }>();
    if (!latest || latest.seq !== row.seq) return false;
    const current = await openResult(owner, row);
    if (!current.buttons?.flat().some(item => item.data === event.text)) return false;
    const sealed = await cipher.seal(owner, 'result:' + row.job, { ...current, buttons: [] });
    const changed = await db.prepare(`UPDATE eve_telegram_turns SET result=?
      WHERE seq=? AND phase='done' AND result=?`).bind(sealed, row.seq, row.result).run();
    return changed.meta.changes === 1;
  }

  async function deliver(turn: Turn) {
    const link = await active(turn.link);
    if (!link?.chat_id || !turn.reply_id || turn.expires_ms <= now()) return;
    const result = await openResult(link.owner, turn);
    await bot.edit(link.chat_id, turn.reply_id, result.text, result.buttons ?? []);
    await db.prepare("UPDATE eve_telegram_turns SET phase='done', lease_ms=0 WHERE seq=? AND phase=?")
      .bind(turn.seq, turn.phase).run();
  }
  async function savedAnswer(owner: string, turn: Turn, event: TelegramEvent) {
    const current = await latestThread(turn.link);
    const saved = (row: Turn, result: TelegramResult, text: string) => {
      // A copy must not replace buttons or roll an active conversation back.
      // Only recover the current lost answer, never a prior saved snapshot.
      const resume = row.phase === 'lost' && row.seq === current?.seq && result.answer && result.implicit !== false;
      return {
        result: { text, buttons: [], ...(resume && result.context ? { context: result.context } : {}) },
        expires: row.expires_ms,
        thread: resume ? row.thread : null,
      };
    };
    const target = event.replyTo;
    if (target) {
      const row = await db.prepare(`SELECT * FROM eve_telegram_turns
        WHERE link=? AND reply_id=? AND phase IN ('done','lost') AND result IS NOT NULL AND expires_ms>? LIMIT 1`)
        .bind(turn.link, target, now()).first<Turn>();
      if (!row) return null;
      try {
        const result = await openResult(owner, row);
        return result.answer === true && typeof result.text === 'string' && result.text.length > 0
          ? saved(row, result, result.text)
          : null;
      } catch { return null; }
    }
    if (!current || !current.thread || !current.result || current.expires_ms <= now()) return null;
    try {
      const currentResult = await openResult(owner, current);
      if (currentResult.implicit === false) return null;
      if (currentResult.answer === true && typeof currentResult.text === 'string' && currentResult.text.length > 0) {
        return saved(current, currentResult, currentResult.text);
      }
      const history = currentResult.context?.history;
      const last = history?.findLast(message => message.role === 'assistant');
      return last?.content ? saved(current, currentResult, last.content) : null;
    } catch { return null; }
  }
  async function processTurn(link: TelegramLink, turn: Turn) {
    const event = await cipher.open<TelegramEvent>(link.owner, 'in:' + turn.job, turn.input ?? '');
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
    const command = !event.forwarded && !event.callback ? event.text.trim().toLowerCase() : '';
    const isLast = command === '/last';
    if (isLast) {
      const saved = await savedAnswer(link.owner, turn, event);
      const result: TelegramResult = saved?.result ?? { text: 'この相談には再表示できる保存済みの回答がありません。' };
      const sealed = await cipher.seal(link.owner, 'result:' + turn.job, result);
      const expires = saved?.expires ?? turn.expires_ms;
      const pending = await db.prepare(`UPDATE eve_telegram_turns SET phase='editing', input=NULL,
        result=?, thread=?, expires_ms=?, lease_ms=? WHERE seq=? AND phase='thinking' AND expires_ms>? AND ?>? RETURNING *`)
        .bind(sealed, saved?.thread ?? null, expires, now() + 30_000, turn.seq, now(), expires, now()).first<Turn>();
      if (pending) await deliver(pending);
      return;
    }
    // A fresh thread can keep the preferred device, never prior content.
    // While waiting, a reply aimed at an older cloud answer cannot redirect
    // a private follow-up or displace the in-flight ticket.
    const reset = ['/new', '/cloud'].includes(command);
    const detached = ['/help', '/start', '/usage'].includes(command);
    const current = detached ? null : await currentContext(link.owner, turn);
    const waiting = current?.previous?.result.device;
    const stick = (waiting && waiting.until > now()) || (current?.previous?.result.context?.local && !event.callback);
    const { previous, thread, expires } = detached || reset
      ? { previous: current?.previous ?? null, thread: turn.job, expires: turn.expires_ms }
      : current && (stick || (!event.callback && !event.replyTo)) ? current : await context(link.owner, turn, event);
    const claimed = event.callback ? await claimButton(link.owner, turn.link, previous, event) : true;
    const selected = event.callback && !claimed ? null : previous;
    const result = await telegramDialog(event, turn.seq, selected, now(), async (history, sources, question, confirmed) => {
      if (expires <= now() || !await active(turn.link)) throw new Error('closed');
      return consult(link.owner, turn.job, history, sources, question, confirmed);
    }, {
      expires,
      ...(deps.usage ? { usage: async () => {
        const current = await active(turn.link);
        return current?.owner === link.owner ? deps.usage!(link.owner) : null;
      } } : {}),
    });
    const sealed = await cipher.seal(link.owner, 'result:' + turn.job, result);
    // The thread's original expiry is authoritative. A slow model response
    // must never be committed as a fresh 24-hour turn after that deadline.
    if (expires <= now()) {
      await db.prepare("UPDATE eve_telegram_turns SET phase='lost', input=NULL WHERE seq=? AND phase='thinking'")
        .bind(turn.seq).run();
      return;
    }
    const pending = await db.prepare(`UPDATE eve_telegram_turns SET phase='editing', input=NULL,
      result=?, thread=?, expires_ms=?, lease_ms=? WHERE seq=? AND phase='thinking' AND expires_ms>? AND ? > ? RETURNING *`)
      .bind(sealed, result.context ? thread : null, expires, now() + 30_000, turn.seq, now(), expires, now()).first<Turn>();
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
          lease_ms=?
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
  const device = telegramDeviceApi({
    db, botId, now, cipher, active, latestThread, openResult,
    complete: row => deps.later(deliver(row).then(() => drain(row.link)).catch(() => undefined)),
  });
  return { webhook, sweep, drain, device };
}
