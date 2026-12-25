/**
 * 任せ方の保存（作業票 298・docs/services/noah-trust.md）。表は drizzle/0090_noah_trust.sql と 0103_noah_trust_notify.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は 503 setup-required を返す。例外を外に出さない。
 * 0103 の列がまだ無い時は、読む時も 503 にする（本人が決めた段を「無い」と読み違えて、既定で進めない）。
 * 状態を変える書き込みは、全部「今の状態と版が合う時だけ」の 1 文。2 回目は変わらない（changes = 0）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_TRUST_SETTING_SOURCE, type NoahTrustCategory, type NoahTrustLevel } from './noah-trust.ts';

export class NoahTrustUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('任せ方の機能は準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_trust_/u.test(error.message);
const outdated = (error: unknown) => error instanceof Error && /(?:no such column: |has no column named )(?:quiet|notified_at)\b/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; if (outdated(error)) throw new NoahTrustUnavailable(); throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error) || outdated(error)) throw new NoahTrustUnavailable(); throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];
const changed = (result: { meta?: { changes?: number } } | undefined) => Number(result?.meta?.changes ?? 0) > 0;

export type TrustRequestState = 'waiting' | 'approved' | 'denied' | 'expired' | 'used' | 'told';
export type TrustVia = 'screen' | 'device' | 'push';
export type TrustSettingRow = { ownerId: string; category: NoahTrustCategory; level: NoahTrustLevel; capMinor: number | null; quiet: boolean; revision: number; updatedAt: number };
export type TrustRequestRow = {
  id: string; ownerId: string; category: NoahTrustCategory; kind: 'ask' | 'tell'; state: TrustRequestState; source: string; sourceRef: string;
  actionKey: string; target: string; items: string[]; amountMinor: number | null; currency: string | null; decidedVia: TrustVia | null;
  createdAt: number; expiresAt: number; decidedAt: number | null; usedAt: number | null; revision: number;
  /** 鳴らさずに記録だけ残した行。 */
  quiet: boolean;
  /** 知らせを鳴らした（または、その日の上限を超えたので次の日のまとめに回した）時刻。鳴らす前に止まった行は null。 */
  notifiedAt: number | null;
};
export type TrustRequestInsert = Omit<TrustRequestRow, 'decidedVia' | 'decidedAt' | 'usedAt' | 'revision' | 'notifiedAt'>;

const SETTING_COLUMNS = 'owner_id, category, level, cap_minor, quiet, revision, updated_at';
const REQUEST_COLUMNS = 'id, owner_id, category, kind, state, source, source_ref, action_key, target, items, amount_minor, currency, decided_via, created_at, expires_at, decided_at, used_at, revision, quiet, notified_at';
const INSERT_COLUMNS = 'id, owner_id, category, kind, state, source, source_ref, action_key, target, items, amount_minor, currency, created_at, expires_at, quiet, revision';
const INSERT_VALUES = '?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1';
const insertArgs = (r: TrustRequestInsert) => [r.id, r.ownerId, r.category, r.kind, r.state, r.source, r.sourceRef, r.actionKey, r.target, JSON.stringify(r.items), r.amountMinor, r.currency, r.createdAt, r.expiresAt, r.quiet ? 1 : 0];
/** 1 日の知らせの数に入れる行。 */
const COUNTED_TELL = `kind = 'tell' AND quiet = 0 AND source <> '${NOAH_TRUST_SETTING_SOURCE}'`;
const settingOf = (r: Row): TrustSettingRow => ({
  ownerId: str(r.owner_id), category: str(r.category) as NoahTrustCategory, level: str(r.level) as NoahTrustLevel,
  capMinor: numOrNull(r.cap_minor), quiet: Number(r.quiet) === 1, revision: Number(r.revision), updatedAt: Number(r.updated_at),
});
function itemsOf(value: unknown): string[] {
  try { const parsed = JSON.parse(str(value)); return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}
const requestOf = (r: Row): TrustRequestRow => ({
  id: str(r.id), ownerId: str(r.owner_id), category: str(r.category) as NoahTrustCategory, kind: str(r.kind) as 'ask' | 'tell',
  state: str(r.state) as TrustRequestState, source: str(r.source), sourceRef: str(r.source_ref), actionKey: str(r.action_key),
  target: str(r.target), items: itemsOf(r.items), amountMinor: numOrNull(r.amount_minor), currency: typeof r.currency === 'string' ? r.currency : null,
  decidedVia: typeof r.decided_via === 'string' ? r.decided_via as TrustVia : null, createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
  decidedAt: numOrNull(r.decided_at), usedAt: numOrNull(r.used_at), revision: Number(r.revision),
  quiet: Number(r.quiet) === 1, notifiedAt: numOrNull(r.notified_at),
});

export function createNoahTrustStore({ db }: { db: D1Database }) {
  return {
    /** 本人が決めた段（行がある種類だけ）。 */
    async settings(owner: string): Promise<TrustSettingRow[]> {
      return read(async () => (await all(db.prepare(`SELECT ${SETTING_COLUMNS} FROM noah_trust_settings WHERE owner_id = ?`).bind(owner))).map(settingOf), []);
    },
    async setting(owner: string, category: NoahTrustCategory): Promise<TrustSettingRow | null> {
      return read(async () => {
        const row = await db.prepare(`SELECT ${SETTING_COLUMNS} FROM noah_trust_settings WHERE owner_id = ? AND category = ?`).bind(owner, category).first<Row>();
        return row ? settingOf(row) : null;
      }, null);
    },
    /**
     * 段を保存する。revision 0 は「まだ行が無い」時だけ（足す）。1 以上は、その版の時だけ（変える）。合わない時は偽。
     * record は、守りを軽くした事の記録。段の保存と同じまとまりで書く（保存が入った時だけ入る）。
     */
    async putSetting(input: { ownerId: string; category: NoahTrustCategory; level: NoahTrustLevel; quiet: boolean; capMinor: number | null; revision: number; now: number; record?: TrustRequestInsert }): Promise<boolean> {
      const quiet = input.quiet ? 1 : 0, r = input.record;
      return write(async () => {
        const save = input.revision === 0
          ? db.prepare('INSERT INTO noah_trust_settings (owner_id, category, level, cap_minor, quiet, revision, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT(owner_id, category) DO NOTHING')
            .bind(input.ownerId, input.category, input.level, input.capMinor, quiet, input.now)
          : db.prepare('UPDATE noah_trust_settings SET level = ?, cap_minor = ?, quiet = ?, revision = revision + 1, updated_at = ? WHERE owner_id = ? AND category = ? AND revision = ?')
            .bind(input.level, input.capMinor, quiet, input.now, input.ownerId, input.category, input.revision);
        if (!r) return changed(await save.run());
        const [saved] = await db.batch([save, db.prepare(`INSERT INTO noah_trust_requests (${INSERT_COLUMNS}) SELECT ${INSERT_VALUES} WHERE EXISTS (SELECT 1 FROM noah_trust_settings WHERE owner_id = ? AND category = ? AND revision = ? AND level = ? AND quiet = ? AND updated_at = ?) ON CONFLICT(owner_id, action_key) DO NOTHING`)
          .bind(...insertArgs(r), input.ownerId, input.category, input.revision + 1, input.level, quiet, input.now)]);
        return changed(saved);
      });
    },
    /**
     * 行を足す。同じ（owner_id, action_key）がもうあれば何もしない。返すのは、その鍵の今の行と、足したかどうか。
     * 待ち（waiting）は、その人の生きている待ちが waitingMax より少ない時だけ足す。いっぱいで足せない時は null。
     */
    async insertRequest(row: TrustRequestInsert, waitingMax: number): Promise<{ row: TrustRequestRow; inserted: boolean } | null> {
      return write(async () => {
        const room = row.state === 'waiting' ? "(SELECT COUNT(*) FROM noah_trust_requests WHERE owner_id = ? AND state = 'waiting' AND expires_at > ?) < ?" : 'true';
        const result = await db.prepare(`INSERT INTO noah_trust_requests (${INSERT_COLUMNS}) SELECT ${INSERT_VALUES} WHERE ${room} ON CONFLICT(owner_id, action_key) DO NOTHING`)
          .bind(...insertArgs(row), ...(row.state === 'waiting' ? [row.ownerId, row.createdAt, waitingMax] : [])).run();
        const saved = await db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? AND action_key = ?`).bind(row.ownerId, row.actionKey).first<Row>();
        return saved ? { row: requestOf(saved), inserted: changed(result) } : null;
      });
    },
    /** 同じ動きの、いちばん新しい行と、行の数（鍵は `<base>`・`<base>.2`・`<base>.3`…。'/' は '.' の次の文字）。 */
    async latestAction(owner: string, base: string): Promise<{ row: TrustRequestRow; count: number } | null> {
      return read(async () => {
        const where = "owner_id = ? AND (action_key = ? OR (action_key > ? AND action_key < ?))", args = [owner, base, `${base}.`, `${base}/`];
        const row = await db.prepare(`SELECT ${REQUEST_COLUMNS}, (SELECT COUNT(*) FROM noah_trust_requests WHERE ${where}) AS n FROM noah_trust_requests WHERE ${where} ORDER BY created_at DESC, length(action_key) DESC, action_key DESC LIMIT 1`).bind(...args, ...args).first<Row>();
        return row ? { row: requestOf(row), count: Number(row.n) } : null;
      }, null);
    },
    async request(owner: string, id: string): Promise<TrustRequestRow | null> {
      return read(async () => {
        const row = await db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? AND id = ?`).bind(owner, id).first<Row>();
        return row ? requestOf(row) : null;
      }, null);
    },
    async byAction(owner: string, actionKey: string): Promise<TrustRequestRow | null> {
      return read(async () => {
        const row = await db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? AND action_key = ?`).bind(owner, actionKey).first<Row>();
        return row ? requestOf(row) : null;
      }, null);
    },
    /** 許可を待っている物（古い順）。期限の過ぎた物は入れない。 */
    async waiting(owner: string, now: number): Promise<TrustRequestRow[]> {
      return read(async () => (await all(db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? AND state = 'waiting' AND expires_at > ? ORDER BY created_at, id LIMIT 100`).bind(owner, now))).map(requestOf), []);
    },
    /** 新しい順に limit 件。 */
    async recent(owner: string, limit: number): Promise<TrustRequestRow[]> {
      return read(async () => (await all(db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(owner, limit))).map(requestOf), []);
    },
    /** 期限の過ぎた待ちを expired にする（本人の分だけ）。 */
    async expire(owner: string, now: number): Promise<number> {
      return read(async () => Number((await db.prepare("UPDATE noah_trust_requests SET state = 'expired', revision = revision + 1 WHERE owner_id = ? AND state = 'waiting' AND expires_at <= ?").bind(owner, now).run()).meta?.changes ?? 0), 0);
    },
    /** 答える。待ちで、版が合い、期限の前の時だけ。 */
    async decide(input: { ownerId: string; id: string; revision: number; answer: 'approve' | 'deny'; via: TrustVia; now: number }): Promise<boolean> {
      return write(async () => changed(await db.prepare("UPDATE noah_trust_requests SET state = ?, decided_via = ?, decided_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND revision = ? AND state = 'waiting' AND expires_at > ?")
        .bind(input.answer === 'approve' ? 'approved' : 'denied', input.via, input.now, input.ownerId, input.id, input.revision, input.now).run()));
    },
    /**
     * 待ちの間に、本人が待たない段へ変えた時: 待ちの行を、進めた記録（told）に変える。時刻は進めた時刻にし、知らせはこれから（notified_at は空）。
     * 読んだ版のまま待っている時だけ。ほかの所で答えた・変わった時は null。
     */
    async tellWaiting(row: TrustRequestRow, input: { sourceRef: string; quiet: boolean; now: number; expiresAt: number }): Promise<TrustRequestRow | null> {
      const moved = await write(async () => changed(await db.prepare("UPDATE noah_trust_requests SET kind = 'tell', state = 'told', source_ref = ?, quiet = ?, notified_at = NULL, created_at = ?, expires_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND revision = ? AND state = 'waiting' AND expires_at > ?")
        .bind(input.sourceRef, input.quiet ? 1 : 0, input.now, input.expiresAt, row.ownerId, row.id, row.revision, input.now).run()));
      return moved ? this.request(row.ownerId, row.id) : null;
    },
    /**
     * 許可が出て、まだ使っていない動き（期限内）。同じ 1 回の動き（source・source_ref が同じ）の行が 2 つ以上ある時は、
     * 待ち・「やめる」が残っていない時だけ、id がいちばん小さい 1 行を返す（起こすのは 1 回）。of は、その動きだけを見る時。
     */
    async approvedReady(source: string, now: number, limit: number, of?: { ownerId: string; sourceRef: string }): Promise<TrustRequestRow[]> {
      return read(async () => (await all(db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests r WHERE state = 'approved' AND source = ? AND expires_at > ?${of ? ' AND owner_id = ? AND source_ref = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM noah_trust_requests s WHERE s.owner_id = r.owner_id AND s.source = r.source AND s.source_ref = r.source_ref AND s.expires_at > ? AND (s.state IN ('waiting', 'denied') OR (s.state = 'approved' AND s.id < r.id)))
        ORDER BY random() LIMIT ?`).bind(source, now, ...(of ? [of.ownerId, of.sourceRef] : []), now, limit))).map(requestOf), []);
    },
    /** 許可を 1 回使う（approved → used）。期限の前の時だけ。2 回目は偽。複数の時は、全部が使える時だけ、全部を 1 つの文で使う。 */
    async consume(owner: string, ids: readonly string[], now: number): Promise<boolean> {
      if (!ids.length) return false;
      const usable = `owner_id = ? AND id IN (${ids.map(() => '?').join(', ')}) AND state = 'approved' AND expires_at > ?`, args = [owner, ...ids, now];
      return write(async () => changed(await db.prepare(`UPDATE noah_trust_requests SET state = 'used', used_at = ?, revision = revision + 1 WHERE ${usable} AND (SELECT COUNT(*) FROM noah_trust_requests WHERE ${usable}) = ?`)
        .bind(now, ...args, ...args, ids.length).run()));
    },
    /** その日の始まりから、この行までの「知らせる」の行の数（この行も入れる）。鳴らさない行と、段を軽くした記録は数えない。 */
    async tellRank(row: TrustRequestRow, from: number): Promise<number> {
      return read(async () => Number((await db.prepare(`SELECT COUNT(*) AS n FROM noah_trust_requests WHERE owner_id = ? AND ${COUNTED_TELL} AND created_at >= ? AND (created_at < ? OR (created_at = ? AND id <= ?))`)
        .bind(row.ownerId, from, row.createdAt, row.createdAt, row.id).first<Row>())?.n ?? 0), 0);
    },
    /** 知らせを済ませた印。 */
    async markNotified(id: string, now: number): Promise<void> {
      await write(() => db.prepare('UPDATE noah_trust_requests SET notified_at = ? WHERE id = ? AND notified_at IS NULL').bind(now, id).run());
    },
    /** 行はあるのに、知らせが済んでいない物。いつも失敗する行がほかを止めないよう、順番は決めない。 */
    async unrung(from: number, to: number, now: number, limit: number): Promise<TrustRequestRow[]> {
      return read(async () => (await all(db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE notified_at IS NULL AND quiet = 0 AND created_at >= ? AND created_at <= ? AND (state = 'told' OR (state = 'waiting' AND expires_at > ?)) ORDER BY random() LIMIT ?`).bind(from, to, now, limit))).map(requestOf), []);
    },
    /** その日の分のまとめを、全員に送り終えたか（印の行は owner_id が '*'）。 */
    async digestDone(day: string): Promise<boolean> {
      return read(async () => !!await db.prepare("SELECT 1 AS done FROM noah_trust_digests WHERE owner_id = '*' AND day = ?").bind(day).first<Row>(), true);
    },
    async markDigest(owner: string, day: string, count: number, now: number): Promise<void> {
      await write(() => db.prepare('INSERT INTO noah_trust_digests (owner_id, day, more_count, sent_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_id, day) DO NOTHING').bind(owner, day, count, now).run());
    },
    /** その日の「知らせる」の行が cap を超え、まとめをまだ送っていない人と、その数。limit 人まで。 */
    async tellOverflow(day: string, from: number, to: number, cap: number, limit: number): Promise<{ ownerId: string; count: number }[]> {
      return read(async () => (await all(db.prepare(`SELECT owner_id, COUNT(*) AS n FROM noah_trust_requests r WHERE ${COUNTED_TELL} AND created_at >= ? AND created_at < ?
        AND NOT EXISTS (SELECT 1 FROM noah_trust_digests d WHERE d.owner_id = r.owner_id AND d.day = ?) GROUP BY owner_id HAVING COUNT(*) > ? ORDER BY random() LIMIT ?`).bind(from, to, day, cap, limit)))
        .map((r) => ({ ownerId: str(r.owner_id), count: Number(r.n) })), []);
    },
  };
}
export type NoahTrustStore = ReturnType<typeof createNoahTrustStore>;
