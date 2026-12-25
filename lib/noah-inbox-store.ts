import { NoahAgentError } from './noah-agent-upload.ts';
import {
  NOAH_INBOX_MAX_ITEMS,
  NOAH_INBOX_MAX_KEYS,
  type NoahInboxItem,
  type NoahInboxParsedInput,
  type NoahInboxSource,
  type NoahInboxState,
  parseNoahInboxInput,
} from './noah-inbox.ts';

export class NoahInboxUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('受け取り箱は準備中です。', 503); }
}

type Row = Record<string, unknown>;
const str = (value: unknown) => typeof value === 'string' ? value : '';
const num = (value: unknown) => value === null || value === undefined ? null : Number(value);
const missing = (error: unknown) => error instanceof Error && /no such table: noah_inbox_(?:items|keys)/u.test(error.message);
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];

async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahInboxUnavailable(); throw error; }
}

const itemColumns = 'id, owner_id, source, url, title, note, host, image_key, image_type, image_text, state, created_at, updated_at, revision';
function itemOf(row: Row): NoahInboxItem {
  return {
    id: str(row.id), createdAt: Number(row.created_at), revision: Number(row.revision), source: str(row.source) as NoahInboxSource,
    url: str(row.url), title: str(row.title), note: str(row.note), host: str(row.host), image: Boolean(row.image_key), imageText: str(row.image_text),
    state: str(row.state) as NoahInboxState,
  };
}
function keyOf(row: Row) {
  return { ownerId: str(row.owner_id), keyHash: str(row.key_hash), keyRef: str(row.key_ref), label: str(row.label), createdAt: Number(row.created_at), lastUsedAt: num(row.last_used_at), revokedAt: num(row.revoked_at) };
}
function conflict() { return new NoahAgentError('他の所で変わりました。読み直してから、もう一度してください。', 409); }

type NoahInboxCreateInput = NoahInboxParsedInput & { source?: NoahInboxSource; imageKey?: string | null; imageType?: string; imageText?: string; id?: string; now?: number };

export type NoahInboxStore = ReturnType<typeof createNoahInboxStore>;

export function createNoahInboxStore(deps: { db: D1Database | null | undefined; now?: () => number }) {
  const clock = deps.now ?? Date.now;
  const db = () => { if (!deps.db) throw new NoahInboxUnavailable(); return deps.db; };
  const readDb = () => deps.db ?? null;
  const api = {
    async available(): Promise<boolean> {
      const d = readDb();
      if (!d) return false;
      return read(async () => {
        await d.prepare('SELECT 1 FROM noah_inbox_items LIMIT 1').first();
        await d.prepare('SELECT 1 FROM noah_inbox_keys LIMIT 1').first();
        return true;
      }, false);
    },
    async list(ownerId: string, cursor: string | null = null, limit = 50): Promise<{ items: NoahInboxItem[]; nextCursor: string | null }> {
      const d = readDb();
      if (!d) return { items: [], nextCursor: null };
      let beforeAt: number | null = null, beforeId = '';
      if (cursor) {
        const [at, id] = cursor.split(':', 2);
        if (/^\d+$/u.test(at) && id) { beforeAt = Number(at); beforeId = id; }
      }
      return read(async () => {
        const condition = beforeAt === null ? 'owner_id = ?' : 'owner_id = ? AND (created_at < ? OR (created_at = ? AND id < ?))';
        const args = beforeAt === null ? [ownerId, limit] : [ownerId, beforeAt, beforeAt, beforeId, limit];
        const rows = await all(d.prepare(`SELECT ${itemColumns} FROM noah_inbox_items WHERE ${condition} ORDER BY created_at DESC, id DESC LIMIT ?`).bind(...args));
        const items = rows.map(itemOf);
        const last = items.at(-1);
        return { items, nextCursor: items.length === limit && last ? `${last.createdAt}:${last.id}` : null };
      }, { items: [], nextCursor: null });
    },
    async detail(ownerId: string, id: string): Promise<NoahInboxItem | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${itemColumns} FROM noah_inbox_items WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? itemOf(row) : null; }, null);
    },
    async count(ownerId: string): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare('SELECT count(*) AS total FROM noah_inbox_items WHERE owner_id = ?').bind(ownerId).first<{ total: number }>())?.total ?? 0), 0);
    },
    async create(ownerId: string, input: NoahInboxCreateInput): Promise<NoahInboxItem> {
      return (await api.createOnce(ownerId, input)).item;
    },
    /** 同じ id の 2 件目は入れず、先に入った物を返す。同時に届いた時も、主キーが 1 件に保つ。 */
    async createOnce(ownerId: string, input: NoahInboxCreateInput): Promise<{ item: NoahInboxItem; created: boolean }> {
      return write(async () => {
        const d = db();
        const now = input.now ?? clock(), id = input.id ?? crypto.randomUUID();
        const source = input.source ?? 'paste';
        const inserted = await d.prepare(`INSERT INTO noah_inbox_items (${itemColumns})
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE (SELECT count(*) FROM noah_inbox_items WHERE owner_id = ?) < ?
          ON CONFLICT(id) DO NOTHING`)
          .bind(id, ownerId, source, input.url, input.title || input.host || '受け取った物', input.note, input.host, input.imageKey ?? null, input.imageType ?? '', input.imageText ?? '', input.state, now, now, 1, ownerId, NOAH_INBOX_MAX_ITEMS).run();
        const created = inserted.meta.changes > 0;
        const row = await d.prepare(`SELECT ${itemColumns} FROM noah_inbox_items WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>();
        if (!row && !created) throw new NoahAgentError('受け取り箱がいっぱいです。古い物を消してください。', 409);
        if (!row) throw new Error('inbox insert missing');
        return { item: itemOf(row), created };
      });
    },
    async update(ownerId: string, id: string, revision: number, patch: { title?: string; note?: string; state?: NoahInboxState; imageText?: string }): Promise<NoahInboxItem> {
      return write(async () => {
        const sets: string[] = ['updated_at = ?', 'revision = revision + 1'];
        const args: unknown[] = [clock()];
        if (patch.title !== undefined) { sets.push('title = ?'); args.push(patch.title.slice(0, 120)); }
        if (patch.note !== undefined) { sets.push('note = ?'); args.push(patch.note.slice(0, 2_000)); }
        if (patch.state !== undefined) { sets.push('state = ?'); args.push(patch.state); }
        if (patch.imageText !== undefined) { sets.push('image_text = ?'); args.push(patch.imageText.slice(0, 2_000)); }
        const result = await db().prepare(`UPDATE noah_inbox_items SET ${sets.join(', ')} WHERE owner_id = ? AND id = ? AND revision = ? AND delete_pending = 0`).bind(...args, ownerId, id, revision).run();
        if (!result.meta.changes) throw conflict();
        const row = await db().prepare(`SELECT ${itemColumns} FROM noah_inbox_items WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>();
        if (!row) throw conflict();
        return itemOf(row);
      });
    },
    async claimRemove(ownerId: string, id: string, revision: number): Promise<{ imageKey: string | null }> {
      return write(async () => {
        const d = db();
        await d.prepare('UPDATE noah_inbox_items SET delete_pending = 1, updated_at = ? WHERE owner_id = ? AND id = ? AND revision = ? AND delete_pending = 0').bind(clock(), ownerId, id, revision).run();
        const row = await d.prepare('SELECT image_key, revision, delete_pending FROM noah_inbox_items WHERE owner_id = ? AND id = ?').bind(ownerId, id).first<Row>();
        if (!row || Number(row.revision) !== revision || Number(row.delete_pending) !== 1) throw conflict();
        return { imageKey: (row.image_key as string | null) ?? null };
      });
    },
    async finalizeRemove(ownerId: string, id: string, revision: number): Promise<void> {
      return write(async () => {
        const result = await db().prepare('DELETE FROM noah_inbox_items WHERE owner_id = ? AND id = ? AND revision = ? AND delete_pending = 1').bind(ownerId, id, revision).run();
        if (!result.meta.changes) throw conflict();
      });
    },
    async image(ownerId: string, id: string): Promise<{ key: string; type: string } | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => {
        const row = await d.prepare('SELECT image_key, image_type FROM noah_inbox_items WHERE owner_id = ? AND id = ?').bind(ownerId, id).first<Row>();
        return row?.image_key ? { key: str(row.image_key), type: str(row.image_type) || 'application/octet-stream' } : null;
      }, null);
    },
    async createKey(ownerId: string, keyHash: string, label: string, keyRef = crypto.randomUUID()): Promise<void> {
      return write(async () => {
        const inserted = await db().prepare(`INSERT INTO noah_inbox_keys (owner_id, key_hash, key_ref, label, created_at, last_used_at, revoked_at, rate_window_started_at, rate_count)
          SELECT ?, ?, ?, ?, ?, NULL, NULL, NULL, 0
          WHERE (SELECT count(*) FROM noah_inbox_keys WHERE owner_id = ? AND revoked_at IS NULL) < ?`)
          .bind(ownerId, keyHash, keyRef, label.slice(0, 80), clock(), ownerId, NOAH_INBOX_MAX_KEYS).run();
        if (!inserted.meta.changes) throw new NoahAgentError('ショートカットの鍵は 3 個までです。使わない鍵を止めてください。', 409);
      });
    },
    async listKeys(ownerId: string) {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare('SELECT owner_id, key_hash, key_ref, label, created_at, last_used_at, revoked_at FROM noah_inbox_keys WHERE owner_id = ? ORDER BY created_at').bind(ownerId))).map(keyOf), []);
    },
    async revokeKey(ownerId: string, keyRef: string): Promise<boolean> {
      return write(async () => (await db().prepare('UPDATE noah_inbox_keys SET revoked_at = ? WHERE owner_id = ? AND key_ref = ? AND revoked_at IS NULL').bind(clock(), ownerId, keyRef).run()).meta.changes > 0);
    },
    async consumeKey(keyHash: string, at = clock()): Promise<{ ownerId: string; keyHash: string } | 'rate-limited' | null> {
      return write(async () => {
        const row = await db().prepare('SELECT owner_id, key_hash FROM noah_inbox_keys WHERE key_hash = ? AND revoked_at IS NULL').bind(keyHash).first<Row>();
        if (!row) return null;
        const saved = str(row.key_hash);
        // Hashes are compared in constant time after lookup; the raw nsk_ value never reaches D1.
        const a = new TextEncoder().encode(saved), b = new TextEncoder().encode(keyHash);
        let same = a.length === b.length ? 1 : 0;
        for (let i = 0; i < Math.max(a.length, b.length); i += 1) same &= (a[i % Math.max(a.length, 1)] ?? 0) === (b[i % Math.max(b.length, 1)] ?? 0) ? 1 : 0;
        if (!same) return null;
        const resetBefore = at - 3_600_000;
        const result = await db().prepare(`UPDATE noah_inbox_keys
          SET last_used_at = ?,
              rate_window_started_at = CASE WHEN rate_window_started_at IS NULL OR rate_window_started_at <= ? THEN ? ELSE rate_window_started_at END,
              rate_count = CASE WHEN rate_window_started_at IS NULL OR rate_window_started_at <= ? THEN 1 ELSE rate_count + 1 END
          WHERE key_hash = ? AND revoked_at IS NULL
            AND (rate_window_started_at IS NULL OR rate_window_started_at <= ? OR rate_count < 60)`).bind(at, resetBefore, at, resetBefore, saved, resetBefore).run();
        if (!result.meta.changes) return 'rate-limited';
        return { ownerId: str(row.owner_id), keyHash: saved };
      });
    },
    async authorizeKey(keyHash: string): Promise<{ ownerId: string; keyHash: string } | null> {
      const result = await api.consumeKey(keyHash);
      return result === 'rate-limited' ? null : result;
    },
    /** SNS のエンジンが使う、本人確認済みの受け取り箱への追加だけの入口。 */
    async receive(input: { ownerId: string; source: string; title: string; note: string; links: string[] }): Promise<{ ref: string }> {
      const parsed = parseNoahInboxInput({ url: input.links[0] ?? '', title: input.title, text: input.note });
      const item = await api.create(input.ownerId, { ...parsed, source: input.source as NoahInboxSource });
      return { ref: item.id };
    },
  };
  return api;
}
