/**
 * 投函口の箱の見回り（R-noah-registration-agent-10 の (3)、W-noah-registration-agent-1 の (e)）。毎分の合図から呼ぶ。
 * - 期限の 30 日前に、本人へ 1 回だけ知らせる（期限ごとに 1 回）。知らせの中身に、番号も種類も入れない。
 * - 期限が過ぎた封を消す。委任状が全部切れて（止めた・期限が来た）90 日たった人の封も消す。
 * - 中身を先に消し、最後に表へ印を付ける。途中で失敗した封は、印が無いので、次の回にもう一度消す。2 つの回が同時に動いても、印が付くのは 1 回だけ。
 */
import { NOAH_SEAL_NOTICE_DAYS } from './noah-identity-seal.ts';
import { NOAH_SEAL_OBJECTS, noahSealRoot, type SealBucket, type SealDb } from './noah-identity-seal-store.ts';

export const NOAH_SEAL_MANDATE_DAYS = 90;
/** 1 回の合図で進める封の数（候補）。残りは次の合図に回す。 */
export const NOAH_SEAL_KEEP_BATCH = 50;
const DAY = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const noTable = (error: unknown) => error instanceof Error && /no such table/u.test(error.message);
export const noahSealNoticeSource = (sealId: string) => `identity-seal:${sealId}`;

type Row = { id: string; owner_id: string; expires_on: string };
/** 委任状が 1 つ以上あり、生きている物が無く、最後に切れた時と、預けた時の両方から 90 日たった封（仮の決め。委任状を 1 度も出していない人の封は、期限で消える）。 */
const MANDATE_OVER = `EXISTS (SELECT 1 FROM noah_mandates m WHERE m.owner_id = s.owner_id)
  AND NOT EXISTS (SELECT 1 FROM noah_mandates m WHERE m.owner_id = s.owner_id AND MIN(COALESCE(m.revoked_at, m.expires_at), m.expires_at) > ?2)
  AND s.created_at <= ?2`;

export function createNoahIdentitySealKeeper(deps: {
  bucket: Pick<SealBucket, 'delete'>; db: SealDb;
  /** 画面外の知らせ。closed は、知らせの口が閉じている（印を付けず、次に開いた時に知らせる）。 */
  notify: (owner: string, source: string) => Promise<'closed' | 'done' | 'later'>;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const rows = async (sql: string, ...args: unknown[]) => (await deps.db.prepare(sql).bind(...args).all<Row>()).results ?? [];
  async function due(at: number): Promise<Row[]> {
    const base = 'SELECT s.id, s.owner_id, s.expires_on FROM noah_identity_seals s WHERE s.deleted_at IS NULL AND ';
    const expired = await rows(`${base} s.expires_on < ?1 ORDER BY s.expires_on, s.id LIMIT ?2`, day(at), NOAH_SEAL_KEEP_BATCH);
    // 委任状の表がまだ無い時は、期限の掃除だけをする。
    const over = await rows(`${base} s.expires_on >= ?1 AND ${MANDATE_OVER} ORDER BY s.created_at, s.id LIMIT ?3`, day(at), at - NOAH_SEAL_MANDATE_DAYS * DAY, NOAH_SEAL_KEEP_BATCH)
      .catch(error => { if (noTable(error)) return []; throw error; });
    return [...expired, ...over].slice(0, NOAH_SEAL_KEEP_BATCH);
  }
  async function sweep(at: number) {
    let removed = 0, failed = 0;
    for (const row of await due(at)) {
      try {
        const root = await noahSealRoot(row.owner_id);
        for (const name of NOAH_SEAL_OBJECTS) await deps.bucket.delete(`${root}/${row.id}/${name}`);
        const result = await deps.db.prepare('UPDATE noah_identity_seals SET deleted_at=? WHERE id=? AND owner_id=? AND deleted_at IS NULL').bind(at, row.id, row.owner_id).run();
        if (result.meta.changes === 1) removed += 1;
      } catch { failed += 1; }
    }
    return { removed, failed };
  }
  async function remind(at: number) {
    let notified = 0;
    const soon = await rows(`SELECT s.id, s.owner_id, s.expires_on FROM noah_identity_seals s WHERE s.deleted_at IS NULL AND s.expires_on >= ? AND s.expires_on <= ?
      AND NOT EXISTS (SELECT 1 FROM noah_identity_seal_notices n WHERE n.seal_id = s.id) ORDER BY s.expires_on, s.id LIMIT ?`, day(at), day(at + NOAH_SEAL_NOTICE_DAYS * DAY), NOAH_SEAL_KEEP_BATCH);
    for (const row of soon) {
      try {
        // 同じ source の 2 回目は、知らせの口の側でも送らない（同時に動いた 2 つの回と、印を付ける前に落ちた回）。
        const result = await deps.notify(row.owner_id, noahSealNoticeSource(row.id));
        if (result === 'closed') break;
        if (result !== 'done') continue;
        const marked = await deps.db.prepare('INSERT OR IGNORE INTO noah_identity_seal_notices(seal_id,owner_id,expires_on,notified_at) VALUES (?,?,?,?)').bind(row.id, row.owner_id, row.expires_on, at).run();
        if (marked.meta.changes === 1) notified += 1;
      } catch { /* 次の合図で、もう一度。 */ }
    }
    return notified;
  }
  return {
    async tick(): Promise<{ removed: number; failed: number; notified: number }> {
      const at = now();
      try {
        const swept = await sweep(at);
        return { ...swept, notified: await remind(at) };
      } catch (error) { if (noTable(error)) return { removed: 0, failed: 0, notified: 0 }; throw error; }
    },
  };
}
