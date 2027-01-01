import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { telegramDeviceAnswer, telegramDeviceMessages, type TelegramResult } from './eve-telegram-dialog.ts';
import type { TelegramLink, TelegramLinkDeps } from './eve-telegram-link.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';

export type TelegramTurn = {
  seq: number; job: string; link: string; phase: string; thread: string | null;
  reply_id: number | null; input: string | null; result: string | null; expires_ms: number;
};

type DeviceDeps = Pick<TelegramLinkDeps, 'db' | 'botId' | 'now'> & {
  cipher: NoahSnsCipher;
  active: (id: string) => Promise<TelegramLink | null>;
  latestThread: (link: string) => Promise<TelegramTurn | null>;
  openResult: (owner: string, turn: TelegramTurn) => Promise<TelegramResult>;
  complete: (row: TelegramTurn) => void;
};

const respond = (value: object, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const conflict = () => respond({}, 409);
const empty = () => respond({ job: null });
const actions = new Set(['claim', 'finish', 'fail', 'poolRead', 'poolStart', 'poolFinish', 'poolLocalFinish', 'poolFail']);

// No browser token or runner may read a DM. Only the latest explicit request
// can be claimed. Tickets, questions and results live inside the sealed turn.
export function telegramDeviceApi({ db, botId, now, cipher, active, latestThread, openResult, complete }: DeviceDeps) {
  return async function device(request: Request, authenticate: (request: Request) => Promise<string>) {
    try {
      if (request.method !== 'POST') return respond({}, 405);
      if (request.headers.get('origin') !== new URL(request.url).origin ||
        request.headers.get('sec-fetch-site') === 'cross-site') return respond({}, 403);
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return respond({}, 415);
      const owner = await authenticate(request);
      if (!owner || owner.startsWith('noah-browser:')) return respond({}, 401);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return conflict();
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 24_576)));
      if (!data || !actions.has(data.action) || typeof data.version !== 'string' || data.version.length > 128) return respond({}, 400);
      const { action, version, ticket, reply, receipt } = data;
      if (receipt !== undefined && (action !== 'claim' || typeof receipt !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(receipt))) return respond({}, 400);
      const read = action === 'claim' || action === 'poolRead';
      const finish = action === 'finish' || action === 'poolFinish' || action === 'poolLocalFinish';
      const keys = ['action', 'version', 'receipt', ...(!read ? ['ticket'] : []), ...(finish ? ['reply'] : [])];
      if (Object.keys(data).some(key => !keys.includes(key)) || (!read && typeof ticket !== 'string') ||
        (finish && (typeof reply !== 'string' || !reply.trim() || reply.length > (action === 'finish' ? 1600 : 4000) ||
          !reply.isWellFormed() || Array.from(reply as string).some(ch => ch < ' ' && !'\t\r\n'.includes(ch))))) return respond({}, 400);
      const link = await active(version);
      if (!link || link.owner !== owner) return conflict();
      const row = await latestThread(link.id);
      if (!row?.reply_id || row.phase !== 'done' || row.expires_ms <= now() || !row.result) return read ? empty() : conflict();
      const saved = await openResult(owner, row);
      const job = saved.device;
      if (!job || saved.implicit === false || !saved.context || job.until <= now() ||
        (job.kind !== 'local') !== action.startsWith('pool')) return read ? empty() : conflict();
      // Check for a newer DM again in the same write. A revoke cascades
      // through this row. Read-only /help, /usage and /last never replace it.
      async function change(turn: TelegramTurn, result: TelegramResult, deliver = false) {
        const sealed = await cipher.seal(owner, 'result:' + turn.job, result);
        const at = now();
        if (!job || job.until <= at) return null;
        return db.prepare("UPDATE eve_telegram_turns SET result=?, phase=?, lease_ms=? "
          + "WHERE seq=? AND link=? AND bot=? AND phase='done' AND result=? AND expires_ms>? "
          + "AND NOT EXISTS (SELECT 1 FROM eve_telegram_turns newer WHERE newer.link=? AND newer.seq>? "
          + "AND (newer.thread IS NOT NULL OR newer.phase NOT IN ('done','lost'))) RETURNING *")
          .bind(sealed, deliver ? 'editing' : 'done', deliver ? at + 30_000 : 0,
            turn.seq, turn.link, botId, turn.result, at, turn.link, turn.seq).first<TelegramTurn>();
      }
      if (action === 'claim' && job.kind === 'local') {
        // Only the tab still waiting for this particular lost HTTP response
        // may recover the original ticket. Other tabs get no content.
        if (job.ticket && (!receipt || job.receipt !== receipt)) return empty();
        const id = job.ticket ?? crypto.randomUUID();
        if (!await change(row, { ...saved, device: { ...job, ticket: id, receipt } })) return empty();
        return respond({ job: { ticket: id, messages: telegramDeviceMessages(saved.context, job.question) } });
      }
      if (action === 'poolRead' && job.kind !== 'local') {
        const { kind, source, requestId, submitted } = job;
        return respond({ job: { ticket: job.ticket, kind, source, requestId, submitted } });
      }
      if (!job.ticket || ticket !== job.ticket) return conflict();
      if (action === 'poolStart' && job.kind !== 'local') {
        if (job.submitted || !await change(row, { ...saved, device: { ...job, submitted: true } })) return conflict();
        return respond({ ok: true });
      }
      if (action === 'poolFinish' && job.kind !== 'local' && !job.submitted) return conflict();
      if (action === 'poolLocalFinish' && job.kind !== 'local' && job.submitted) return conflict();
      const label = action === 'poolLocalFinish' ? '自分の端末で整理しました。\n\n'
        : action === 'poolFinish' ? 'みんなの計算で整理しました。\n\n' : '';
      const result = telegramDeviceAnswer(row.seq, saved, finish ? label + reply.trim() : null);
      let changed = await change(row, result, true);
      // A simultaneous /usage or /last can transiently occupy the queue.
      // Retry only the conditional save, with the same ticket and answer.
      // Invalidation, a competing writer or a different thread ends the wait.
      for (const delay of [120, 350, 900, 1800]) {
        if (changed) break;
        const latest = await latestThread(link.id);
        if (latest?.seq !== row.seq || latest.phase !== 'done' || latest.result !== row.result || job.until <= now()) return conflict();
        await new Promise(resolve => setTimeout(resolve, delay));
        if ((await active(link.id))?.owner !== owner) return conflict();
        changed = await change(row, result, true);
      }
      if (!changed) return conflict();
      complete(changed);
      return respond({ ok: true });
    } catch (error) {
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return respond({}, 401);
      return respond({}, error instanceof NoahAgentError ? error.status : error instanceof SyntaxError ? 400 : 503);
    }
  };
}
