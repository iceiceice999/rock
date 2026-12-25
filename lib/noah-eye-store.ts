/**
 * Eye の段 2 の保存（作業票 304・docs/services/noah-eye.md の 5 章）。表は drizzle/0093_noah_eye.sql。
 * アイコンの差し替えだけは、足した表 noah_eye_icons（drizzle/0105_noah_eye_icons.sql）に入れる。その表がまだ無い時も、ほかの操作は今までどおり動く。
 * 行は消さない。取り下げ・承認・却下は「今の状態が合う時だけ」state を変える 1 文。
 * 表がまだ無い時（本番で migration を当てる前）は、読む関数は空を返し、書く関数は 503 setup-required を返す。
 * 鍵そのものは受け取らない。受け取るのは指紋（key_hash）だけ。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import type { EyeAudienceName, EyeKeyMode, EyeKeyView, EyePublishInput, EyePublishedOp, EyeRowState, EyeRowView } from './eye/publish.ts';
import { EYE_PUBLISHED_LIMIT, type EyeConnectedAgents, type EyeLiveCount } from './eye/publish.ts';
import { EYE_ALL_DETAILS, eyeAgentIdValid, eyeAgentUnknown, eyeBasePage, eyeIsDetail, type EyeOpType } from './eye/ops.ts';

export class NoahEyeUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('公開の仕組みは準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: (?:main\.)?noah_eye_/u.test(error.message);
const missingIcons = (error: unknown) => error instanceof Error && /no such table: (?:main\.)?noah_eye_icons/u.test(error.message);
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
const columnsOf = (type: string) => `o.id, o.client_id, o.page, o.part_key, ${type}, o.kind, o.name, o.src, o.value, o.before_value, o.state, o.author, o.key_id, o.created_at, o.decided_at`;
/** 操作の表 2 つ。noah_eye_icons には type の列が無い（いつも icon）。 */
const OPS = { table: 'noah_eye_ops', columns: columnsOf('o.type'), part: 'o.part_key, o.type' } as const;
const ICONS = { table: 'noah_eye_icons', columns: columnsOf("'icon' AS type"), part: 'o.part_key' } as const;
type Table = typeof OPS | typeof ICONS;
/** 鍵ごとの書き込みの上限（lib/eye/publish.ts の EYE_KEY_RATE）。 */
export type EyeRate = { windowMs: number; perWindow: number; perDay: number };
const DAY = 24 * 60 * 60 * 1000;
/** だれにでも返す形。作った時刻は運営者と鍵の人の一覧（rowOf）にだけ入れ、ここでは 0 にする（R-noah-eye-07）。当てる順は、返す並びの順で決まる。 */
const publishedOf = (r: Row): EyePublishedOp => ({
  id: str(r.id), at: 0, type: str(r.type) as EyeOpType, key: str(r.part_key), page: str(r.page), kind: str(r.kind), name: str(r.name), src: str(r.src),
  ...(typeof r.value === 'string' ? { value: r.value } : {}),
});
const rowOf = (r: Row): EyeRowView => ({
  ...publishedOf(r), at: Number(r.created_at), ...(typeof r.before_value === 'string' ? { before: r.before_value } : {}),
  state: str(r.state) as EyeRowState, author: str(r.author) as 'owner' | 'key', keyId: typeof r.key_id === 'string' ? r.key_id : null,
  keyLabel: typeof r.key_label === 'string' ? r.key_label : null, clientId: typeof r.client_id === 'string' ? r.client_id : null, decidedAt: numOrNull(r.decided_at),
});
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/**
 * 送られた操作を、1 つの文で足す文（操作は JSON 1 つで渡す）。rate がある時は、数える事と足す事が同じ 1 文なので、同時に送っても上限を越えない。
 * 数えるのは、この鍵が前に足した行（この回の行は除く）と、この回で新しくなる行（送り直しは数えない）。越える時は 1 行も足さない。
 * withIcons が偽の時（足した表がまだ無い時）は、noah_eye_icons に触らない。
 */
function insertSql(into: Table, rate: boolean, withIcons: boolean): string {
  const tables = withIcons ? [OPS, ICONS] : [OPS];
  const typed = into === OPS;
  const counted = (since: string) => tables.map(x => `(SELECT count(*) FROM ${x.table} o WHERE o.key_id = ?4 AND o.created_at > ${since} AND o.id NOT IN (SELECT id FROM batch))`).join(' + ');
  const fresh = `(SELECT count(DISTINCT b.client_id) FROM batch b WHERE ${tables.map(x => `NOT EXISTS (SELECT 1 FROM ${x.table} o WHERE o.author = 'key' AND o.key_id = ?4 AND o.client_id = b.client_id AND o.id NOT IN (SELECT id FROM batch))`).join(' AND ')})`;
  const item = (name: string) => `json_extract(j.value, '$.${name}')`;
  return `WITH batch AS (SELECT ${item('id')} AS id, ${item('clientId')} AS client_id, ${item('page')} AS page, ${item('key')} AS part_key, ${item('type')} AS type, ${item('kind')} AS kind, ${item('name')} AS name,
      ${item('src')} AS src, ${item('value')} AS value, ${item('before')} AS before_value, ${item('state')} AS state, j.key AS n FROM json_each(?1) j)
    INSERT OR IGNORE INTO ${into.table} (id, client_id, page, part_key, ${typed ? 'type, ' : ''}kind, name, src, value, before_value, state, author, author_id, key_id, created_at)
    SELECT id, client_id, page, part_key, ${typed ? 'type, ' : ''}kind, name, src, value, before_value, state, ?2, ?3, ?4, ?5 FROM batch
     WHERE type ${typed ? '<>' : '='} 'icon'${rate ? ` AND ${counted('?6')} + ${fresh} <= ?7 AND ${counted('?8')} + ${fresh} <= ?9` : ''} ORDER BY n`;
}

export function createNoahEyeStore({ db }: { db: D1Database }) {
  /** 操作の表の両方に同じ文を流し、変えた数を足す。足した表がまだ無い時は、今ある表だけ。 */
  async function onBoth(make: (table: Table) => D1PreparedStatement): Promise<number> {
    try { return (await db.batch([make(OPS), make(ICONS)])).reduce((n, r) => n + changes(r as { meta?: { changes?: number } }), 0); }
    catch (error) { if (!missingIcons(error)) throw error; return changes(await make(OPS).run()); }
  }
  /** 両方の表から読む（足した表がまだ無い時は、今ある表だけ）。 */
  const readBoth = async (make: (table: Table) => D1PreparedStatement): Promise<Row[]> => (await Promise.all([all(make(OPS)), read(() => all(make(ICONS)), [] as Row[])])).flat();
  const newestFirst = (rows: Row[]) => rows.sort((a, b) => Number(b.created_at) - Number(a.created_at));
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
      const count = (table: Table) => `(SELECT count(*) FROM ${table.table} o WHERE o.key_id = k.id)`;
      const list = (n: string) => all(db.prepare(`SELECT ${KEY_COLUMNS}, ${n} AS changes FROM noah_eye_keys k ORDER BY created_at DESC LIMIT 200`));
      const rows = await list(`${count(OPS)} + ${count(ICONS)}`).catch(error => { if (missingIcons(error)) return list(count(OPS)); throw error; });
      return rows.map(r => { const k = keyOf(r); return { id: k.id, label: k.label, audience: k.audience, mode: k.mode, createdAt: k.createdAt, expiresAt: k.expiresAt, revokedAt: k.revokedAt, lastUsedAt: k.lastUsedAt, changes: Number(r.changes ?? 0) }; });
    }, [] as EyeKeyView[]),
    revokeKey: (id: string, by: string, at: number) => write(async () =>
      changes(await db.prepare('UPDATE noah_eye_keys SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL').bind(at, by, id).run()) > 0),
    touchKey: (id: string, at: number) => write(async () => { await db.prepare('UPDATE noah_eye_keys SET last_used_at = ? WHERE id = ?').bind(at, id).run(); }),
    /**
     * 行を足す。同じ人の同じ clientId の 2 回目は足さない（送り直しで増えない）。足した行と、前からあった行を返す。
     * rate（鍵を持つ人だけ）を越える時は、1 行も足さず refused: true。
     * アイコンの表がまだ無い時は、アイコンの行だけを断り（数は iconsRefused）、ほかの型の行は足す。アイコンだけを送った時は 503 setup-required。
     */
    insertOps: (actor: EyeActor, ops: Array<EyePublishInput & { id: string; state: EyeRowState }>, at: number, rate: EyeRate | null = null) => write(async () => {
      if (!ops.length) return { inserted: 0, rows: [] as EyeRowView[], refused: false, iconsRefused: 0 };
      const limited = rate !== null && actor.author === 'key', icons = ops.some(op => op.type === 'icon');
      const others = ops.filter(op => op.type !== 'icon');
      let kept = ops;
      const rest = [actor.author, actor.author === 'owner' ? actor.ownerId : null, actor.author === 'key' ? actor.keyId : null, at,
        ...(limited ? [at - rate.windowMs, rate.perWindow, at - DAY, rate.perDay] : [])];
      const insert = (table: Table, withIcons: boolean) => db.prepare(insertSql(table, limited, withIcons)).bind(JSON.stringify(kept), ...rest);
      let results: unknown[];
      try { results = await db.batch(icons ? [insert(OPS, true), insert(ICONS, true)] : [insert(OPS, limited)]); }
      catch (error) {
        if (!missingIcons(error) || !others.length) throw error;
        kept = others;
        results = [await insert(OPS, false).run()];
      }
      const inserted = results.reduce<number>((n, r) => n + changes(r as { meta?: { changes?: number } }), 0);
      const clientIds = [...new Set(kept.map(op => op.clientId))], who = actor.author === 'owner' ? actor.ownerId : actor.keyId;
      const rows = await readBoth(table => db.prepare(`SELECT ${table.columns}, k.label AS key_label FROM ${table.table} o LEFT JOIN noah_eye_keys k ON k.id = o.key_id
        WHERE o.author = '${actor.author}' AND ${actor.author === 'owner' ? 'o.author_id' : 'o.key_id'} = ? AND o.client_id IN (SELECT value FROM json_each(?))`).bind(who, JSON.stringify(clientIds)));
      return { inserted, rows: rows.map(rowOf), refused: limited && new Set(rows.map(r => str(r.client_id))).size < clientIds.length, iconsRefused: ops.length - kept.length };
    }),
    /**
     * 全員に出す操作（公開中だけ。頼みは入れない）。頁そのものと、どの頁でも（`*`）の物。部品と種類ごとに、いちばん新しい 1 件だけ。
     * 上限（EYE_PUBLISHED_LIMIT）を越える時は、新しい物を残す。返す順は古い順（後の操作が勝つ）。
     * agent は、ブラウザが画面の印から読んだ Agent の番号（住所の ? の後ろではない）。ある時は、その番号の頁・「全部の詳細」・`*` だけを返すので、上限をほかの Agent と分け合わない。
     * 空の文字（番号がまだ無い画面）と、形の合わない番号の時は、番号の付いた頁を返さない。agent を渡さない時は、詳細の住所の下の、番号の付いた頁の全部を返す。
     * 番号の無い、前の形の行は返さない（R-noah-eye-20）。'$' は、文字の並びで '#' のすぐ次。
     */
    published: (page: string, agent: string | null = null) => read(async () => { const base = eyeBasePage(page), detail = eyeIsDetail(page), own = agent !== null && eyeAgentIdValid(agent) && eyeIsDetail(`${base}#${agent}`) ? `${base}#${agent}` : null;
      const range = detail && agent === null, pages = own ? [own, EYE_ALL_DETAILS] : detail ? [EYE_ALL_DETAILS] : [page]; return newestFirst(await readBoth(table => db.prepare(`SELECT * FROM (SELECT ${table.columns}, o.rowid AS n,
        ROW_NUMBER() OVER (PARTITION BY ${table.part} ORDER BY o.created_at DESC, o.rowid DESC) AS newest FROM ${table.table} o WHERE o.state = 'published' AND (o.page IN (${marks(pages.length)}, '*')${range ? ' OR (o.page >= ? AND o.page < ?)' : ''}))
      WHERE newest = 1 ORDER BY created_at DESC, n DESC LIMIT ?`).bind(...pages, ...(range ? [base + '#', base + '$'] : []), EYE_PUBLISHED_LIMIT))).slice(0, EYE_PUBLISHED_LIMIT).reverse().map(publishedOf); }, [] as EyePublishedOp[]),
    /** 公開中の数（部品と種類ごとに 1 つ）: 全部の数と、いちばん多い頁に出る数。運営者の画面に、上限と並べて出す。 */
    liveCount: () => read(async (): Promise<EyeLiveCount> => {
      const rows = await readBoth(table => db.prepare(`SELECT page, count(*) AS n FROM (SELECT DISTINCT o.page, ${table.part} FROM ${table.table} o WHERE o.state = 'published') GROUP BY page`));
      const pages = new Map<string, number>();
      // 上限は住所ごとに数える（published と同じ）。番号の無い詳細の行は、だれにも出ないので数えない。全部の詳細に効く物は、どの詳細の住所にも出る。
      let everyDetail = 0;
      for (const r of rows) {
        const page = str(r.page), base = eyeBasePage(page), n = Number(r.n);
        if (eyeAgentUnknown(page)) continue;
        if (page === EYE_ALL_DETAILS) everyDetail += n; else pages.set(base, (pages.get(base) ?? 0) + n);
      }
      const shared = pages.get('*') ?? 0; pages.delete('*');
      const most = Math.max(everyDetail, ...[...pages].map(([page, n]) => n + (eyeIsDetail(page) ? everyDetail : 0)));
      return { total: shared + everyDetail + [...pages.values()].reduce((n, x) => n + x, 0), fullest: shared + most, limit: EYE_PUBLISHED_LIMIT };
    }, { total: 0, fullest: 0, limit: EYE_PUBLISHED_LIMIT } as EyeLiveCount),
    /** 運営者（keyId なし）と鍵を持つ人（その鍵の行だけ）が見る行。新しい 300 件。 */
    rows: (keyId: string | null) => read(async () => newestFirst(await readBoth(table => db.prepare(`SELECT ${table.columns}, k.label AS key_label FROM ${table.table} o LEFT JOIN noah_eye_keys k ON k.id = o.key_id
      ${keyId ? 'WHERE o.key_id = ?' : ''} ORDER BY o.created_at DESC, o.rowid DESC LIMIT 300`).bind(...(keyId ? [keyId] : [])))).slice(0, 300).map(rowOf), [] as EyeRowView[]),
    /** 状態を変える（from のどれかの時だけ）。keyId があれば、その鍵の行だけ。変えた数を返す。 */
    setState: (ids: string[], from: EyeRowState[], to: EyeRowState, by: string, at: number, keyId: string | null = null) => write(() =>
      onBoth(table => db.prepare(`UPDATE ${table.table} SET state = ?, decided_at = ?, decided_by = ? WHERE id IN (${marks(ids.length)}) AND state IN (${marks(from.length)})${keyId ? ' AND key_id = ?' : ''}`)
        .bind(to, at, by, ...ids, ...from, ...(keyId ? [keyId] : [])))),
    /** 鍵 1 つの、公開中と承認待ちの行を全部取り下げる。 */
    withdrawKey: (keyId: string, by: string, at: number) => write(() =>
      onBoth(table => db.prepare(`UPDATE ${table.table} SET state = 'withdrawn', decided_at = ?, decided_by = ? WHERE key_id = ? AND state IN ('published', 'pending')`).bind(at, by, keyId))),
    /**
     * Noah の全体で、今つながっている Agent（系列ごと）。名前・つないだ人の数・最後に動いた時刻だけ。だれがつないだかは読む側にも返さない。
     * 公開の系列だけ（本人だけの Agent は、名前も出さない）。表がまだ無い時は空。
     */
    connectedAgents: async (limit = 200): Promise<EyeConnectedAgents> => {
      try {
        const rows = await all(db.prepare(`WITH live AS (SELECT c.family_key AS id, c.owner_id, (SELECT MAX(a.finished_at) FROM noah_asks a WHERE a.owner_id = c.owner_id AND a.connection_id = c.id) AS ran FROM noah_connections c WHERE c.state = 'connected')
          SELECT live.id, MAX(k.name) AS name, count(DISTINCT live.owner_id) AS people, MAX(live.ran) AS ran, count(*) OVER () AS total
          FROM live JOIN noah_intake_families f ON f.id = live.id JOIN noah_intake_candidates k ON k.id = f.representative_id
          GROUP BY live.id ORDER BY people DESC, ran DESC, live.id LIMIT ?`).bind(limit));
        return { total: Number(rows[0]?.total ?? 0), agents: rows.map(r => ({ id: str(r.id), name: str(r.name), people: Number(r.people), lastRunAt: numOrNull(r.ran) })) };
      } catch (error) {
        if (error instanceof Error && /no such table/u.test(error.message)) return { total: 0, agents: [] };
        throw error;
      }
    },
  };
}
export type NoahEyeStore = ReturnType<typeof createNoahEyeStore>;
