import { randomInt } from 'node:crypto';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { noahCloudDigest } from './noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import type { TelegramEvent } from './eve-telegram-bot.ts';

export type TelegramLink = {
  id: string; owner: string; bot: string; user_id: string | null; chat_id: string | null;
  since_ms: number | null; until_ms: number; attempts: number;
};
export type TelegramLinkDeps = {
  db: D1Database; botId: string; username: string; secret: string; now: () => number;
  allows: (owner: string) => Promise<boolean>;
};
const body = (value: object, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const conflict = () => body({ error: '連携の状態が変わりました。開き直してください。' }, 409);
const view = (row: TelegramLink | null, now: number) => {
  if (!row || (row.since_ms === null && (row.until_ms <= now || row.attempts >= 5))) return { state: 'none' };
  return {
    state: row.since_ms !== null ? 'linked' : row.user_id ? 'confirm' : 'waiting',
    version: row.id, ...(row.since_ms === null ? { expiresAt: row.until_ms } : {}),
    ...(row.user_id ? { label: 'Telegram ID 末尾 ' + row.user_id.slice(-4) } : {}),
  };
};
const codeHash = (secret: string, id: string, code: string) => noahCloudDigest(['eve-dm-v1', secret, id, code].join('\0'));

export function telegramLinks({ db, botId, username, secret, now, allows }: TelegramLinkDeps) {
  const current = (owner: string) => db.prepare('SELECT * FROM eve_telegram_links WHERE owner=?').bind(owner).first<TelegramLink>();
  const remove = async (id: string, owner: string) => {
    // D1 counts cascaded turns too. Only the deleted link identifies a successful revoke.
    const deleted = await db.prepare('DELETE FROM eve_telegram_links WHERE owner=? AND id=? RETURNING id')
      .bind(owner, id).first<{ id: string }>();
    return deleted?.id === id;
  };
  const linked = (e: TelegramEvent) => db.prepare(`SELECT * FROM eve_telegram_links
    WHERE bot=? AND user_id=? AND chat_id=? AND since_ms IS NOT NULL AND since_ms<?`)
    .bind(botId, e.user, e.chat, (e.date + 1) * 1000).first<TelegramLink>();

  async function linkApi(request: Request, authenticate: (request: Request) => Promise<string>) {
    try {
      if (!['GET', 'POST'].includes(request.method)) return body({}, 405);
      const post = request.method === 'POST';
      if (post && (request.headers.get('origin') !== new URL(request.url).origin ||
        request.headers.get('sec-fetch-site') === 'cross-site')) return body({}, 403);
      const owner = await authenticate(request);
      if (!owner || owner.startsWith('noah-browser:')) return body({}, 401);
      const ownerScope = await ownerScopeFor(owner);
      if (post && request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return conflict();
      const available = await allows(owner);
      const status = async (url?: string) => body({ available, ownerScope, ...view(await current(owner), now()), ...(url ? { url } : {}) });
      if (!post) return status();
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return body({}, 415);
      const data = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 512)));
      if (!data || typeof data !== 'object') return body({}, 400);
      const { action, version, code } = data;
      if (action === 'revoke' && typeof version === 'string') return await remove(version, owner) ? status() : conflict();
      if (!available) return body({ available: false }, 404);
      if (action === 'begin') {
        const token = crypto.randomUUID().replaceAll('-', ''), id = crypto.randomUUID();
        const made = await db.prepare(`INSERT INTO eve_telegram_links(id,owner,bot,token_hash,until_ms) VALUES(?,?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET id=excluded.id, bot=excluded.bot, token_hash=excluded.token_hash,
          until_ms=excluded.until_ms, user_id=NULL, chat_id=NULL, code_hash=NULL, attempts=0
          WHERE eve_telegram_links.since_ms IS NULL`).bind(id, owner, botId, await noahCloudDigest(token), now() + 600_000).run();
        if (!made.meta.changes) return conflict();
        const row = await current(owner);
        return row?.id === id ? body({ available, ownerScope, ...view(row, now()), url: `https://t.me/${username}?start=${token}` }) : conflict();
      }
      if (action !== 'confirm' || typeof version !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code)) return body({}, 400);
      // One conditional write counts wrong guesses too. Concurrent guesses cannot defeat the limit.
      const hash = await codeHash(secret, version, code);
      const row = await db.prepare(`UPDATE eve_telegram_links SET
        since_ms=CASE WHEN code_hash=? THEN ? END, attempts=attempts+1,
        code_hash=CASE WHEN code_hash=? OR attempts>=4 THEN NULL ELSE code_hash END
        WHERE id=? AND owner=? AND bot=? AND since_ms IS NULL AND code_hash IS NOT NULL
        AND until_ms>? AND attempts<5 RETURNING since_ms`).bind(hash, now(), hash, version, owner, botId, now()).first<{ since_ms: number | null }>();
      if (!row) return conflict();
      if (row.since_ms === null) return body({ error: '確認番号が違います。5回間違えた場合は最初からやり直してください。' }, 400);
      return status();
    } catch (error) {
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return body({}, 401);
      return body({}, error instanceof SyntaxError ? 400 : 503);
    }
  }

  // /start is a single-use claim, never permission to read the owner's data or run Eve.
  async function claim(event: TelegramEvent, token: string) {
    if (event.user !== event.chat || event.forwarded || event.callback || !/^[a-f0-9]{32}$/.test(token)) return null;
    const hash = await noahCloudDigest(token);
    const link = await db.prepare('SELECT * FROM eve_telegram_links WHERE bot=? AND token_hash=? AND until_ms>?')
      .bind(botId, hash, now()).first<TelegramLink>();
    if (!link || !await allows(link.owner)) return null;
    const number = String(randomInt(1_000_000)).padStart(6, '0');
    await db.prepare('DELETE FROM eve_telegram_links WHERE bot=? AND user_id=? AND since_ms IS NULL AND until_ms<=?')
      .bind(botId, event.user, now()).run();
    const taken = await db.prepare(`UPDATE OR IGNORE eve_telegram_links SET token_hash=NULL, user_id=?, chat_id=?, code_hash=?
      WHERE id=? AND token_hash=? AND until_ms>? AND since_ms IS NULL`)
      .bind(event.user, event.chat, await codeHash(secret, link.id, number), link.id, hash, now()).run();
    return taken.meta.changes ? number : null;
  }
  return { linkApi, linked, remove, claim };
}
