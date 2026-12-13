/**
 * 任せ方の保存（作業票 293・docs/services/noah-trust.md）。表は drizzle/0090_noah_trust.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は 503 setup-required を返す。例外を外に出さない。
 * 状態を変える書き込みは、全部「今の状態と版が合う時だけ」の 1 文。2 回目は変わらない（changes = 0）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import type { NoahTrustCategory, NoahTrustLevel } from './noah-trust.ts';

export class NoahTrustUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('任せ方の機能は準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_trust_/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahTrustUnavailable(); throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];
const changed = (result: { meta?: { changes?: number } } | undefined) => Number(result?.meta?.changes ?? 0) > 0;

export type TrustRequestState = 'waiting' | 'approved' | 'denied' | 'expired' | 'used' | 'told';
export type TrustVia = 'screen' | 'device' | 'push';
export type TrustSettingRow = { ownerId: string; category: NoahTrustCategory; level: NoahTrustLevel; capMinor: number | null; revision: number; updatedAt: number };
export type TrustRequestRow = {
  id: string; ownerId: string; category: NoahTrustCategory; kind: 'ask' | 'tell'; state: TrustRequestState; source: string; sourceRef: string;
  actionKey: string; target: string; items: string[]; amountMinor: number | null; currency: string | null; decidedVia: TrustVia | null;
  createdAt: number; expiresAt: number; decidedAt: number | null; usedAt: number | null; revision: number;
};
export type TrustRequestInsert = Omit<TrustRequestRow, 'decidedVia' | 'decidedAt' | 'usedAt' | 'revision'>;

const SETTING_COLUMNS = 'owner_id, category, level, cap_minor, revision, updated_at';
const REQUEST_COLUMNS = 'id, owner_id, category, kind, state, source, source_ref, action_key, target, items, amount_minor, currency, decided_via, created_at, expires_at, decided_at, used_at, revision';
const settingOf = (r: Row): TrustSettingRow => ({
  ownerId: str(r.owner_id), category: str(r.category) as NoahTrustCategory, level: str(r.level) as NoahTrustLevel,
  capMinor: numOrNull(r.cap_minor), revision: Number(r.revision), updatedAt: Number(r.updated_at),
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
     */
    async putSetting(input: { ownerId: string; category: NoahTrustCategory; level: NoahTrustLevel; capMinor: number | null; revision: number; now: number }): Promise<boolean> {
      return write(async () => {
        if (input.revision === 0) {
          return changed(await db.prepare('INSERT INTO noah_trust_settings (owner_id, category, level, cap_minor, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(owner_id, category) DO NOTHING')
            .bind(input.ownerId, input.category, input.level, input.capMinor, input.now).run());
        }
        return changed(await db.prepare('UPDATE noah_trust_settings SET level = ?, cap_minor = ?, revision = revision + 1, updated_at = ? WHERE owner_id = ? AND category = ? AND revision = ?')
          .bind(input.level, input.capMinor, input.now, input.ownerId, input.category, input.revision).run());
      });
    },
    /** 行を足す。同じ（owner_id, action_key）がもうあれば何もしない。返すのは、その鍵の今の行と、足したかどうか。 */
    async insertRequest(row: TrustRequestInsert): Promise<{ row: TrustRequestRow; inserted: boolean }> {
      return write(async () => {
        const result = await db.prepare(`INSERT INTO noah_trust_requests (id, owner_id, category, kind, state, source, source_ref, action_key, target, items, amount_minor, currency, created_at, expires_at, revision)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT(owner_id, action_key) DO NOTHING`)
          .bind(row.id, row.ownerId, row.category, row.kind, row.state, row.source, row.sourceRef, row.actionKey, row.target, JSON.stringify(row.items), row.amountMinor, row.currency, row.createdAt, row.expiresAt).run();
        const saved = await db.prepare(`SELECT ${REQUEST_COLUMNS} FROM noah_trust_requests WHERE owner_id = ? AND action_key = ?`).bind(row.ownerId, row.actionKey).first<Row>();
        if (!saved) throw new Error('trust-request-missing');
        return { row: requestOf(saved), inserted: changed(result) };
      });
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
    /** 許可を 1 回使う（approved → used）。期限の前の時だけ。2 回目は偽。 */
    async consume(owner: string, id: string, now: number): Promise<boolean> {
      return write(async () => changed(await db.prepare("UPDATE noah_trust_requests SET state = 'used', used_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND state = 'approved' AND expires_at > ?")
        .bind(now, owner, id, now).run()));
    },
    /** その時間の中に作った tell の行の数。 */
    async countTells(owner: string, from: number, to: number): Promise<number> {
      return read(async () => Number((await db.prepare("SELECT COUNT(*) AS n FROM noah_trust_requests WHERE owner_id = ? AND kind = 'tell' AND created_at >= ? AND created_at < ?").bind(owner, from, to).first<Row>())?.n ?? 0), 0);
    },
    /** その時間の中で、tell の行が limit を超えた人と、その数。 */
    async tellOverflow(from: number, to: number, limit: number): Promise<{ ownerId: string; count: number }[]> {
      return read(async () => (await all(db.prepare("SELECT owner_id, COUNT(*) AS n FROM noah_trust_requests WHERE kind = 'tell' AND created_at >= ? AND created_at < ? GROUP BY owner_id HAVING COUNT(*) > ? ORDER BY owner_id LIMIT 500").bind(from, to, limit)))
        .map((r) => ({ ownerId: str(r.owner_id), count: Number(r.n) })), []);
    },
  };
}
export type NoahTrustStore = ReturnType<typeof createNoahTrustStore>;
