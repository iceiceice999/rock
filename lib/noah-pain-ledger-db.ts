/**
 * 負の台帳の D1 の側（W-noah-data-commons-1。表は drizzle/0103_noah_pain_records.sql）。1 件 1 行なので、同時に押しても記録が落ちない。
 *
 *  - 同じ人・同じ型・同じ道・同じ日（日本時間）は 1 行。最後の答えと、最後の同意が残る。
 *  - 1 人が 1 日に記録できるのは 50 道まで（候補）。数える事と書く事を、1 つの SQL でする（同時に押しても越えない）。
 *  - R2 の古い記録は 1 回だけ写す。写した記録は、公開の同意なし（NULL）。R2 の物は消さない。
 *  - 数えるのは SQL の中。記録が増えても、読むのは組ごとの数だけ。
 */
import type { EvePainRecord } from './eve-agent-ecosystem.ts';
import type { NoahPainGroup } from './noah-open-data.ts';

export const NOAH_PAIN_ROUTES_PER_DAY = 50;
const COPY_CHUNK = 500;
type Db = Pick<D1Database, 'prepare' | 'batch'>;
export type NoahPainStoredRecord = EvePainRecord & { at: number };
export type NoahPainCounts = { groups: NoahPainGroup[]; people: Map<string, number> };

export const noahPainTableMissing = (error: unknown) => /no such table: (?:main\.)?noah_pain_(?:records|copies)/iu.test(error instanceof Error ? error.message : String(error));
/** 日本時間の日付。 */
export const noahPainDay = (at: number) => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);

const validRecord = (row: NoahPainStoredRecord) => /^[0-9a-f]{64}$/u.test(row.person) && /^[a-z][a-z0-9-]{0,47}$/u.test(row.want) && /^[\x21-\x7e]{3,400}$/u.test(row.routeKey)
  && typeof row.accepted === 'boolean' && ['external-record', 'machine-check', 'owner-accept'].includes(row.evidence)
  && Number.isSafeInteger(row.expectedMinor) && row.expectedMinor >= 0 && row.expectedMinor <= 100_000_000 && Number.isSafeInteger(row.at) && row.at > 0;

export function createNoahPainDb(db: Db) {
  /** R2 の記録を写す。写し終えた印があれば何もしない。2 つの画面が同時に写しても、行は増えない。 */
  async function copyOnce(source: string, read: () => Promise<readonly NoahPainStoredRecord[]>, now: number) {
    if (await db.prepare('SELECT 1 AS done FROM noah_pain_copies WHERE source = ?').bind(source).first()) return;
    // 同じ日に 2 件ある時は、新しい方を残す。もう D1 にある行は、新しい記録なので変えない。
    const rows = (await read()).filter(validRecord).sort((a, b) => b.at - a.at)
      .map((row) => ({ p: row.person, w: row.want, r: row.routeKey, d: noahPainDay(row.at), a: row.accepted ? 1 : 0, e: row.evidence, m: row.expectedMinor, t: row.at }));
    const statements = [];
    for (let from = 0; from < rows.length; from += COPY_CHUNK) statements.push(db.prepare(`INSERT INTO noah_pain_records (person, want, route_key, day, accepted, evidence, expected_minor, at, open_consent_version)
      SELECT value ->> 'p', value ->> 'w', value ->> 'r', value ->> 'd', value ->> 'a', value ->> 'e', value ->> 'm', value ->> 't', NULL FROM json_each(?) WHERE true ORDER BY key
      ON CONFLICT (person, want, route_key, day) DO NOTHING`).bind(JSON.stringify(rows.slice(from, from + COPY_CHUNK))));
    statements.push(db.prepare('INSERT INTO noah_pain_copies (source, copied_at, rows) VALUES (?, ?, ?) ON CONFLICT (source) DO NOTHING').bind(source, now, rows.length));
    await db.batch(statements);
  }

  /** 1 件を記録する。1 日の上限に当たった時は false。 */
  async function record(row: NoahPainStoredRecord, openConsentVersion: string | null): Promise<boolean> {
    const day = noahPainDay(row.at);
    const saved = await db.prepare(`INSERT INTO noah_pain_records (person, want, route_key, day, accepted, evidence, expected_minor, at, open_consent_version)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
      WHERE (SELECT COUNT(*) FROM noah_pain_records WHERE person = ?1 AND day = ?4) < ?10
        OR EXISTS (SELECT 1 FROM noah_pain_records WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND day = ?4)
      ON CONFLICT (person, want, route_key, day) DO UPDATE SET accepted = excluded.accepted, evidence = excluded.evidence,
        expected_minor = excluded.expected_minor, at = excluded.at, open_consent_version = excluded.open_consent_version`)
      .bind(row.person, row.want, row.routeKey, day, row.accepted ? 1 : 0, row.evidence, row.expectedMinor, row.at, openConsentVersion, NOAH_PAIN_ROUTES_PER_DAY).run();
    return (saved.meta.changes ?? 0) > 0;
  }

  /** その人の全部の行を、みんなの表から外す。記録そのものは残る。 */
  async function withdraw(person: string): Promise<number> {
    return (await db.prepare('UPDATE noah_pain_records SET open_consent_version = NULL WHERE person = ? AND open_consent_version IS NOT NULL').bind(person).run()).meta.changes ?? 0;
  }

  /** 型と道の組ごとに数える。人数が min に満たない組は落とす。allowed がある時は、その型と道だけ。 */
  async function counts(options: { min: number; consentedOnly: boolean; allowed: { wants: string[]; routes: string[] } | null }): Promise<NoahPainCounts> {
    const where = [options.consentedOnly ? 'open_consent_version IS NOT NULL' : 'true',
      ...(options.allowed ? ['want IN (SELECT value FROM json_each(?2))', 'route_key IN (SELECT value FROM json_each(?3))'] : [])].join(' AND ');
    const values = [options.min, ...(options.allowed ? [JSON.stringify(options.allowed.wants), JSON.stringify(options.allowed.routes)] : [])];
    const [groups, people] = await db.batch([
      db.prepare(`SELECT want, route_key AS routeKey, COUNT(DISTINCT person) AS people, COUNT(DISTINCT CASE WHEN accepted = 1 THEN person END) AS solvedPeople,
        COUNT(*) AS runs, SUM(accepted) AS accepted, MIN(expected_minor) AS expectedMinor,
        CASE WHEN SUM(evidence = 'external-record') > 0 THEN 'external-record' WHEN SUM(evidence = 'machine-check') > 0 THEN 'machine-check' ELSE 'owner-accept' END AS evidence, MIN(at) AS firstAt, MAX(at) AS lastAt
        FROM noah_pain_records WHERE ${where} GROUP BY want, route_key HAVING COUNT(DISTINCT person) >= ?1`).bind(...values),
      db.prepare(`WITH kept AS (SELECT want, route_key FROM noah_pain_records WHERE ${where} GROUP BY want, route_key HAVING COUNT(DISTINCT person) >= ?1)
        SELECT want, COUNT(DISTINCT person) AS people FROM noah_pain_records WHERE ${where} AND (want, route_key) IN (SELECT want, route_key FROM kept) GROUP BY want`).bind(...values),
    ]);
    return { groups: groups.results as NoahPainGroup[], people: new Map((people.results as { want: string; people: number }[]).map((row) => [row.want, row.people])) };
  }
  return { copyOnce, record, withdraw, counts };
}
