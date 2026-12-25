/**
 * Eye の段 2 の保存（作業票 304・docs/services/noah-eye.md の 5 章）。表は drizzle/0093_noah_eye.sql と、表紙の差し替えの drizzle/0103_noah_eye_tools.sql。
 * 行は消さない。取り下げ・承認・却下は「今の状態が合う時だけ」state を変える 1 文。
 * 表がまだ無い時（本番で migration を当てる前）は、読む関数は空を返し、書く関数は 503 setup-required を返す。
 * 鍵そのものは受け取らない。受け取るのは指紋（key_hash）だけ。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import type { EyeAudienceName, EyeKeyMode, EyeKeyView, EyePublishInput, EyePublishedOp, EyeRowState, EyeRowView } from './eye/publish.ts';
import { EYE_PUBLISHED_LIMIT } from './eye/publish.ts';
import type { EyeOpType } from './eye/ops.ts';

export class NoahEyeUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('公開の仕組みは準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_eye_/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahEyeUnavailable(); throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];
const changes = (result: { meta?: { changes?: number } } | undefined) => Number(result?.meta?.changes ?? 0);

export type EyeKeyRow = { id: string; label: string; audience: EyeAudienceName; mode: EyeKeyMode; createdBy: string; createdAt: number; expiresAt: number; revokedAt: number | null; lastUsedAt: number | null };
export type EyeActor = { author: 'owner'; ownerId: string } | { author: 'key'; keyId: string };

const KEY_COLUMNS = 'id, label, audience, mode, created_by, created_at, expires_at, revoked_at, last_used_at';
const keyOf = (r: Row): EyeKeyRow => ({
  id: str(r.id), label: str(r.label), audience: str(r.audience) as EyeAudienceName, mode: str(r.mode) as EyeKeyMode, createdBy: str(r.created_by),
  createdAt: Number(r.created_at), expiresAt: Number(r.expires_at), revokedAt: numOrNull(r.revoked_at), lastUsedAt: numOrNull(r.last_used_at),
});
const OP_COLUMNS = 'o.id, o.client_id, o.page, o.part_key, o.type, o.kind, o.name, o.src, o.value, o.before_value, o.state, o.author, o.key_id, o.created_at, o.decided_at';
const publishedOf = (r: Row): EyePublishedOp => ({
  id: str(r.id), at: Number(r.created_at), type: str(r.type) as EyeOpType, key: str(r.part_key), page: str(r.page), kind: str(r.kind), name: str(r.name), src: str(r.src),
  ...(typeof r.value === 'string' ? { value: r.value } : {}),
});
const rowOf = (r: Row): EyeRowView => ({
  ...publishedOf(r), ...(typeof r.before_value === 'string' ? { before: r.before_value } : {}),
  state: str(r.state) as EyeRowState, author: str(r.author) as 'owner' | 'key', keyId: typeof r.key_id === 'string' ? r.key_id : null,
  keyLabel: typeof r.key_label === 'string' ? r.key_label : null, clientId: typeof r.client_id === 'string' ? r.client_id : null, decidedAt: numOrNull(r.decided_at),
});
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** 書き込みの上限（鍵だけ）。 */
export type EyeInsertLimit = { windowMs: number; perWindow: number; perDay: number };
const DAY = 24 * 60 * 60 * 1000;

export function createNoahEyeStore({ db }: { db: D1Database }) {
  /** 表紙の表（0103）は、0093 より後から足す。まだ無い間も、文字と並びの変更は今までどおり動かす。 */
  let icons = false;
  const tables = async (): Promise<string[]> => {
    if (!icons) icons = !!await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'noah_eye_icons'").first<Row>();
    return icons ? ['noah_eye_ops', 'noah_eye_icons'] : ['noah_eye_ops'];
  };
  /** 2 つの表に同じ文を流し、変わった数を足す（1 つの処理として）。 */
  const update = async (sql: (table: string) => string, ...args: unknown[]) => {
    const results = await db.batch((await tables()).map(table => db.prepare(sql(table)).bind(...args)));
    return results.reduce((n, r) => n + changes(r as { meta?: { changes?: number } }), 0);
  };
  return {
    /** 指紋から鍵を探す（期限・取り消しは呼ぶ側が見る）。 */
    keyByHash: (hash: string) => read(async () => {
      const r = await db.prepare(`SELECT ${KEY_COLUMNS} FROM noah_eye_keys WHERE key_hash = ?`).bind(hash).first<Row>();
      return r ? keyOf(r) : null;
    }, null as EyeKeyRow | null),
    insertKey: (row: EyeKeyRow & { keyHash: string }) => write(async () => {
      await db.prepare('INSERT INTO noah_eye_keys (id, key_hash, label, audience, mode, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, row.keyHash, row.label, row.audience, row.mode, row.createdBy, row.createdAt, row.expiresAt).run();
    }),
    /** 鍵の一覧と、鍵ごとの変更の数（公開中・承認待ち・取り下げ・却下の全部）。 */
    listKeys: () => read(async (): Promise<EyeKeyView[]> => {
      const count = (await tables()).map(table => `(SELECT count(*) FROM ${table} o WHERE o.key_id = k.id)`).join(' + ');
      const rows = await all(db.prepare(`SELECT ${KEY_COLUMNS}, ${count} AS changes FROM noah_eye_keys k ORDER BY created_at DESC LIMIT 200`));
      return rows.map(r => { const k = keyOf(r); return { id: k.id, label: k.label, audience: k.audience, mode: k.mode, createdAt: k.createdAt, expiresAt: k.expiresAt, revokedAt: k.revokedAt, lastUsedAt: k.lastUsedAt, changes: Number(r.changes ?? 0) }; });
    }, [] as EyeKeyView[]),
    revokeKey: (id: string, by: string, at: number) => write(async () =>
      changes(await db.prepare('UPDATE noah_eye_keys SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL').bind(at, by, id).run()) > 0),
    touchKey: (id: string, at: number) => write(async () => { await db.prepare('UPDATE noah_eye_keys SET last_used_at = ? WHERE id = ?').bind(at, id).run(); }),
    /**
     * 行を足す。同じ人の同じ clientId の 2 回目は足さない（送り直しで増えない）。足した行と、前からあった行を返す。
     * limit がある時（鍵の人）は、数える事と足す事を 1 つの SQL 文でする。同時に送っても、上限を越えない。
     * 上限に当たると、その回は 1 件も足さず、limited: true を返す。もう入っている物の送り直しは、数に入れない。
     */
    insertOps: (actor: EyeActor, ops: Array<EyePublishInput & { id: string; state: EyeRowState }>, at: number, limit: EyeInsertLimit | null = null) => write(async () => {
      if (!ops.length) return { inserted: 0, limited: false, rows: [] as EyeRowView[] };
      const found = await tables();
      if (found.length < 2 && ops.some(op => op.type === 'icon')) throw new NoahEyeUnavailable();
      const who = actor.author === 'owner' ? actor.ownerId : actor.keyId, column = actor.author === 'owner' ? 'author_id' : 'key_id';
      const total = (since: string) => found.map(table => `(SELECT count(*) FROM ${table} WHERE key_id = ?4 AND created_at > ${since})`).join(' + ');
      const known = found.map(table => `EXISTS (SELECT 1 FROM ${table} x WHERE x.${column} = ?4 AND x.client_id = json_extract(f.value, '$.clientId'))`).join(' OR ');
      const fresh = `(SELECT count(DISTINCT json_extract(f.value, '$.clientId')) FROM json_each(?1) f WHERE NOT (${known}))`;
      const guard = limit ? ` AND ${total('?5')} + ${fresh} <= ?6 AND ${total('?7')} + ${fresh} <= ?8` : '';
      const statement = (table: string) => db.prepare(`INSERT OR IGNORE INTO ${table} (id, client_id, page, part_key, type, kind, name, src, value, before_value, state, author, author_id, key_id, created_at)
        SELECT json_extract(j.value, '$.id'), json_extract(j.value, '$.clientId'), json_extract(j.value, '$.page'), json_extract(j.value, '$.key'), json_extract(j.value, '$.type'), json_extract(j.value, '$.kind'),
          json_extract(j.value, '$.name'), json_extract(j.value, '$.src'), json_extract(j.value, '$.value'), json_extract(j.value, '$.before'), json_extract(j.value, '$.state'),
          ?2, CASE ?2 WHEN 'owner' THEN ?4 END, CASE ?2 WHEN 'key' THEN ?4 END, ?3
        FROM json_each(?1) j WHERE (json_extract(j.value, '$.type') = 'icon') = ${table === 'noah_eye_icons' ? 1 : 0}${guard}`)
        .bind(JSON.stringify(ops), actor.author, at, who, ...(limit ? [at - limit.windowMs, limit.perWindow, at - DAY, limit.perDay] : []));
      const results = await db.batch(found.map(statement));
      const inserted = results.reduce((n, r) => n + changes(r as { meta?: { changes?: number } }), 0);
      const clientIds = [...new Set(ops.map(op => op.clientId))];
      const rows = (await Promise.all(found.map(table => all(db.prepare(`SELECT ${OP_COLUMNS}, k.label AS key_label FROM ${table} o LEFT JOIN noah_eye_keys k ON k.id = o.key_id WHERE o.author = ? AND o.${column} = ? AND o.client_id IN (${marks(clientIds.length)})`)
        .bind(actor.author, who, ...clientIds))))).flat();
      return { inserted, limited: limit !== null && new Set(rows.map(r => r.client_id)).size < clientIds.length, rows: rows.map(rowOf) };
    }),
    /**
     * 全員に出す操作（公開中だけ。頼みは入れない）。頁そのものと、どの頁でも（`*`）の物。古い順（後の操作が勝つ）。
     * 部品と種類ごとに、いちばん新しい 1 件だけを読む。それでも上限を越える時は、新しい物を残す（新しい変更が消えない）。
     */
    published: (page: string) => read(async () => {
      const rows = (await Promise.all((await tables()).map(table => all(db.prepare(`SELECT * FROM (
          SELECT ${OP_COLUMNS}, o.rowid AS seq, row_number() OVER (PARTITION BY o.page, o.part_key, o.type ORDER BY o.created_at DESC, o.rowid DESC) AS nth
          FROM ${table} o WHERE o.state = 'published' AND o.page IN (?, '*')) WHERE nth = 1 ORDER BY created_at DESC, seq DESC LIMIT ?`)
        .bind(page, EYE_PUBLISHED_LIMIT))))).flat();
      return rows.sort((a, b) => Number(a.created_at) - Number(b.created_at) || Number(a.seq) - Number(b.seq)).slice(-EYE_PUBLISHED_LIMIT).map(publishedOf);
    }, [] as EyePublishedOp[]),
    /** その頁に公開中の数（部品と種類ごとに 1 と数える。運営者の画面に、上限と一緒に出す）。 */
    publishedCount: (page: string) => read(async () => {
      let n = 0;
      for (const table of await tables()) n += Number((await db.prepare(`SELECT count(*) AS n FROM (SELECT DISTINCT page, part_key, type FROM ${table} WHERE state = 'published' AND page IN (?, '*'))`).bind(page).first<Row>())?.n ?? 0);
      return n;
    }, 0),
    /** 運営者（keyId なし）と鍵を持つ人（その鍵の行だけ）が見る行。新しい 300 件。 */
    rows: (keyId: string | null) => read(async () => (await Promise.all((await tables()).map(table => all(db.prepare(`SELECT ${OP_COLUMNS}, k.label AS key_label, o.rowid AS seq FROM ${table} o LEFT JOIN noah_eye_keys k ON k.id = o.key_id
      ${keyId ? 'WHERE o.key_id = ?' : ''} ORDER BY o.created_at DESC, o.rowid DESC LIMIT 300`).bind(...(keyId ? [keyId] : [])))))).flat()
      .sort((a, b) => Number(b.created_at) - Number(a.created_at) || Number(b.seq) - Number(a.seq)).slice(0, 300).map(rowOf), [] as EyeRowView[]),
    /** 状態を変える（from のどれかの時だけ）。keyId があれば、その鍵の行だけ。変えた数を返す。 */
    setState: (ids: string[], from: EyeRowState[], to: EyeRowState, by: string, at: number, keyId: string | null = null) => write(() =>
      update(table => `UPDATE ${table} SET state = ?, decided_at = ?, decided_by = ? WHERE id IN (${marks(ids.length)}) AND state IN (${marks(from.length)})${keyId ? ' AND key_id = ?' : ''}`,
        to, at, by, ...ids, ...from, ...(keyId ? [keyId] : []))),
    /** 鍵 1 つの、公開中と承認待ちの行を全部取り下げる。 */
    withdrawKey: (keyId: string, by: string, at: number) => write(() =>
      update(table => `UPDATE ${table} SET state = 'withdrawn', decided_at = ?, decided_by = ? WHERE key_id = ? AND state IN ('published', 'pending')`, at, by, keyId)),
  };
}
export type NoahEyeStore = ReturnType<typeof createNoahEyeStore>;
