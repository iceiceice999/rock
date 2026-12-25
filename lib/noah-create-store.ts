/**
 * 「仕事を作る」の保存（W-noah-job-create-2）。表は drizzle-pending/0119_noah_create.sql（まだ本番の並びに入れていない。無い間、読む側は空、書く側は 503）。決まりは lib/noah-create.ts の NoahCreateStore。
 * 表がまだ無い時（本番で migration を当てる前）は、読む関数は「空」を返し、書く関数は 503 を返す。
 */
import { NOAH_CREATE_UNKNOWN } from './noah-create.ts';
import type { NoahCreatePost, NoahCreateRun, NoahCreateStage, NoahCreateStore } from './noah-create.ts';
import type { NoahCreateEndReason, NoahCreateRenewRun, NoahCreateRenewStore } from './noah-create-renew.ts';
import type { NoahCreateReplyRow, NoahCreateReplyStore } from './noah-create-reply.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

type Row = Record<string, unknown>;
type Result = { results?: Row[]; meta: { changes: number } };
type Statement = { bind(...values: unknown[]): Statement; first<T = Row>(): Promise<T | null>; all<T = Row>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type NoahCreateDb = { prepare(query: string): Statement; batch(statements: Statement[]): Promise<Result[]> };

const missing = (error: unknown) => error instanceof Error && /no such table: noah_create_/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahAgentError('「仕事を作る」は準備中です。', 503); throw error; }
}

type Progress = Pick<NoahCreateRun, 'cycle' | 'plan' | 'planBase' | 'plannedAt' | 'nextIndex' | 'metrics' | 'readAt' | 'failures' | 'emptyPlans' | 'repliesReady'>;
const progressOf = ({ cycle, plan, planBase, plannedAt, nextIndex, metrics, readAt, failures, emptyPlans, repliesReady }: NoahCreateRun): string => JSON.stringify({ cycle, plan, planBase, plannedAt, nextIndex, metrics, readAt, failures, emptyPlans, repliesReady } satisfies Progress);
const nullable = (value: unknown) => (value === null || value === undefined ? null : Number(value));
/** 文字の列。空（NULL）は null。 */
const text = (value: unknown) => (value ?? null) as string | null;
const runOf = (row: Row): NoahCreateRun => ({
  ...JSON.parse(String(row.progress_json)) as Progress,
  id: String(row.id), ownerId: String(row.owner_id), blueprintId: String(row.blueprint_id), state: row.state as NoahCreateRun['state'], stage: row.stage as NoahCreateStage,
  leaseUntil: Number(row.lease_until), nextAdvanceAt: Number(row.next_advance_at), noticePending: Number(row.notice_pending) === 1, createdAt: Number(row.created_at), revision: Number(row.revision),
  stoppedAt: nullable(row.stopped_at), stopReason: (row.stop_reason ?? null) as NoahCreateRun['stopReason'], linkLost: text(row.link_lost),
});
const postOf = (row: Row): NoahCreatePost => ({
  ownerId: String(row.owner_id), postId: String(row.post_id), runId: String(row.run_id), cycle: Number(row.cycle), state: row.state as NoahCreatePost['state'],
  draft: JSON.parse(text(row.draft_json) ?? 'null'), publishAt: Number(row.publish_at), nextAttemptAt: Number(row.next_attempt_at), attempts: Number(row.attempts),
  claimId: text(row.claim_id), claimedAt: nullable(row.claimed_at), externalId: text(row.external_id), publishedAt: nullable(row.published_at),
  reasons: JSON.parse(String(row.reasons_json)),
});
const ACTIVE = "EXISTS (SELECT 1 FROM noah_create_runs r WHERE r.id = noah_create_posts.run_id AND r.state = 'active')";
/** 出た物と、出たかもしれない物。1 日の数に入れる。 */
const MAY_BE_OUT = `(state IN ('publishing', 'published') OR (state = 'needs-owner' AND reasons_json = '${JSON.stringify([NOAH_CREATE_UNKNOWN])}'))`;

/** 芯と「また作る」の両方が読む。表が無い時は空。 */
const endedBlueprints = (db: NoahCreateDb, ownerId: string, reason: NoahCreateEndReason) => read(async () => (await db.prepare('SELECT DISTINCT blueprint_id FROM noah_create_runs WHERE owner_id = ? AND stop_reason = ?').bind(ownerId, reason).all()).results.map((row) => String(row.blueprint_id)), []);

export function createNoahCreateStore(db: NoahCreateDb): NoahCreateStore {
  const posts = async (query: string, ...args: unknown[]) => read(async () => (await db.prepare(query).bind(...args).all()).results.map(postOf), []);
  const runs = async (query: string, ...args: unknown[]) => read(async () => (await db.prepare(query).bind(...args).all()).results.map(runOf), []);
  const one = async (query: string, ...args: unknown[]) => read(async () => { const row = await db.prepare(query).bind(...args).first(); return row ? runOf(row) : null; }, null);
  const changed = async (query: string, ...args: unknown[]) => write(async () => (await db.prepare(query).bind(...args).run()).meta.changes > 0);
  return {
    createRun: (run) => changed(`INSERT INTO noah_create_runs (id, owner_id, blueprint_id, state, stage, progress_json, lease_until, next_advance_at, notice_pending, stopped_at, stop_reason, link_lost, created_at, revision)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    run.id, run.ownerId, run.blueprintId, run.state, run.stage, progressOf(run), run.leaseUntil, run.nextAdvanceAt, run.noticePending ? 1 : 0, run.stoppedAt, run.stopReason, run.linkLost, run.createdAt, run.revision),
    run: (runId) => one('SELECT * FROM noah_create_runs WHERE id = ?', runId),
    latestRun: (ownerId, blueprintId) => one('SELECT * FROM noah_create_runs WHERE owner_id = ? AND blueprint_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', ownerId, blueprintId),
    liveRun: (ownerId) => one("SELECT * FROM noah_create_runs WHERE owner_id = ? AND state <> 'stopped' LIMIT 1", ownerId),
    stoppedBlueprints: (ownerId) => endedBlueprints(db, ownerId, 'account-stopped'),
    async saveRun(run) {
      const saved = await changed(`UPDATE noah_create_runs SET state = ?, stage = ?, progress_json = ?, lease_until = ?, next_advance_at = ?, notice_pending = ?, stopped_at = ?, stop_reason = ?, link_lost = ?, revision = revision + 1
        WHERE id = ? AND revision = ? AND state <> 'stopped'`, run.state, run.stage, progressOf(run), run.leaseUntil, run.nextAdvanceAt, run.noticePending ? 1 : 0, run.stoppedAt, run.stopReason, run.linkLost, run.id, run.revision);
      return saved ? { ...run, revision: run.revision + 1 } : null;
    },
    stopRun: (ownerId, runId, at) => write(async () => {
      const [stopped] = await db.batch([
        db.prepare(`UPDATE noah_create_runs SET state = 'stopped', stage = 'stopped', lease_until = 0, notice_pending = 0, stopped_at = ?, stop_reason = 'owner', revision = revision + 1 WHERE id = ? AND owner_id = ? AND state <> 'stopped'`).bind(at, runId, ownerId),
        db.prepare(`UPDATE noah_create_posts SET state = 'stopped' WHERE owner_id = ? AND run_id = ? AND state = 'scheduled'`).bind(ownerId, runId),
      ]);
      return stopped.meta.changes > 0;
    }),
    runsToAdvance: (now, limit) => runs(`SELECT * FROM noah_create_runs WHERE state = 'active' AND next_advance_at <= ? AND lease_until <= ? ORDER BY next_advance_at, rowid LIMIT ?`, now, now, limit),
    runsToNotify: (limit) => runs('SELECT * FROM noah_create_runs WHERE notice_pending = 1 LIMIT ?', limit),
    async noticeDone(runId, revision) { await changed('UPDATE noah_create_runs SET notice_pending = 0 WHERE id = ? AND revision = ?', runId, revision); },
    async addPost(post) {
      const added = await changed(`INSERT INTO noah_create_posts (owner_id, post_id, run_id, cycle, draft_json, state, publish_at, next_attempt_at, attempts, claim_id, claimed_at, external_id, published_at, reasons_json)
        SELECT ?, ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM noah_create_runs WHERE id = ? AND owner_id = ? AND state = 'active' ON CONFLICT DO NOTHING`,
      post.ownerId, post.postId, post.cycle, post.draft ? JSON.stringify(post.draft) : null, post.state, post.publishAt, post.nextAttemptAt, post.attempts, post.claimId, post.claimedAt, post.externalId, post.publishedAt, JSON.stringify(post.reasons), post.runId, post.ownerId);
      if (added) return 'added';
      const run = await one('SELECT * FROM noah_create_runs WHERE id = ?', post.runId);
      return run?.state === 'active' && run.ownerId === post.ownerId ? 'exists' : 'closed';
    },
    posts: (runId) => posts('SELECT * FROM noah_create_posts WHERE run_id = ? ORDER BY publish_at', runId),
    countPlanned: (ownerId, from, to, exceptPostId) => read(async () => Number((await db.prepare(`SELECT count(*) AS n FROM noah_create_posts
      WHERE owner_id = ? AND publish_at >= ? AND publish_at < ? AND post_id <> ? AND (state = 'scheduled' OR ${MAY_BE_OUT})`).bind(ownerId, from, to, exceptPostId).first())?.n ?? 0), 0),
    duePosts: (now, limit) => posts(`SELECT * FROM noah_create_posts WHERE state = 'scheduled' AND publish_at <= ? AND next_attempt_at <= ? AND ${ACTIVE} ORDER BY publish_at, rowid LIMIT ?`, now, now, limit),
    stalePosts: (before, limit) => posts(`SELECT * FROM noah_create_posts WHERE state = 'publishing' AND claimed_at <= ? ORDER BY claimed_at LIMIT ?`, before, limit),
    /** 印を取る所と、自分より先の数を数える所を、1 つの取引にする（同時の 2 つが、両方とも上限を通らない・両方とも落ちない）。 */
    claimPost: ({ ownerId, postId, claimId, now, dayStart }) => write(async () => {
      const [claimed, counted] = await db.batch([
        db.prepare(`UPDATE noah_create_posts SET state = 'publishing', claim_id = ?, claimed_at = ?, attempts = attempts + 1
          WHERE owner_id = ? AND post_id = ? AND state = 'scheduled' AND next_attempt_at <= ? AND ${ACTIVE} RETURNING *`).bind(claimId, now, ownerId, postId, now),
        db.prepare(`SELECT count(*) AS n FROM noah_create_posts WHERE owner_id = ? AND post_id <> ? AND claimed_at >= ? AND ${MAY_BE_OUT}`).bind(ownerId, postId, dayStart),
      ]);
      const row = claimed.results?.[0];
      return row ? { post: postOf(row), postedToday: Number(counted.results?.[0]?.n) } : null;
    }),
    settlePost: ({ ownerId, postId, claimId, patch }) => changed(`UPDATE noah_create_posts SET
        state = CASE WHEN ? = 'scheduled' AND EXISTS (SELECT 1 FROM noah_create_runs r WHERE r.id = noah_create_posts.run_id AND r.state = 'stopped') THEN 'stopped' ELSE COALESCE(?, state) END,
        next_attempt_at = COALESCE(?, next_attempt_at), external_id = COALESCE(?, external_id), published_at = COALESCE(?, published_at), reasons_json = COALESCE(?, reasons_json)
      WHERE owner_id = ? AND post_id = ? AND claim_id = ? AND state = 'publishing'`,
    patch.state ?? null, patch.state ?? null, patch.nextAttemptAt ?? null, patch.externalId ?? null, patch.publishedAt ?? null, patch.reasons ? JSON.stringify(patch.reasons) : null, ownerId, postId, claimId),
    skipPost: (ownerId, postId, reason) => changed(`UPDATE noah_create_posts SET state = 'skipped', reasons_json = ? WHERE owner_id = ? AND post_id = ? AND state = 'scheduled'`, JSON.stringify([reason]), ownerId, postId),
  };
}

/** 収入が切れた後の「また作る」の保存（W-noah-job-create-7）。決まりは lib/noah-create-renew.ts の NoahCreateRenewStore。 */
export function createNoahCreateRenewStore(db: NoahCreateDb): NoahCreateRenewStore {
  const renewed = (row: Row): NoahCreateRenewRun => ({ ...runOf(row), prevRunId: text(row.prev_run_id) });
  const one = async (query: string, ...args: unknown[]) => read(async () => { const row = await db.prepare(query).bind(...args).first(); return row ? renewed(row) : null; }, null);
  return {
    run: (runId) => one('SELECT * FROM noah_create_runs WHERE id = ?', runId),
    nextOf: (ownerId, prevRunId) => one('SELECT * FROM noah_create_runs WHERE owner_id = ? AND prev_run_id = ?', ownerId, prevRunId),
    stoppedBlueprints: (ownerId) => endedBlueprints(db, ownerId, 'account-stopped'),
    contractEndedBlueprints: (ownerId) => endedBlueprints(db, ownerId, 'contract-ended'),
    endAndStart: ({ ownerId, runId, reason, at, next }) => write(async () => {
      const ended = `EXISTS (SELECT 1 FROM noah_create_runs r WHERE r.id = ? AND r.owner_id = ? AND r.state = 'stopped' AND r.stop_reason = ?)`;
      await db.batch([
        db.prepare(`UPDATE noah_create_runs SET state = 'stopped', stage = 'stopped', lease_until = 0, notice_pending = 0, stopped_at = ?, stop_reason = ?, revision = revision + 1 WHERE id = ? AND owner_id = ? AND state <> 'stopped'`).bind(at, reason, runId, ownerId),
        db.prepare(`UPDATE noah_create_posts SET state = 'stopped' WHERE owner_id = ? AND run_id = ? AND state = 'scheduled' AND ${ended}`).bind(ownerId, runId, runId, ownerId, reason),
        ...(next ? [db.prepare(`INSERT INTO noah_create_runs (id, owner_id, blueprint_id, state, stage, progress_json, lease_until, next_advance_at, prev_run_id, created_at, revision)
          SELECT ?, ?, ?, 'active', 'planning', ?, 0, 0, ?, ?, 1
          WHERE ${ended} AND EXISTS (SELECT 1 FROM noah_create_runs r WHERE r.id = ? AND r.stopped_at = ?) AND NOT EXISTS (SELECT 1 FROM noah_create_runs r WHERE r.owner_id = ? AND r.state <> 'stopped') ON CONFLICT DO NOTHING`)
          .bind(next.id, ownerId, next.blueprintId, progressOf(next), runId, next.createdAt, runId, ownerId, reason, runId, at, ownerId)] : []),
      ]);
    }),
  };
}

/** 返事の印の保存（W-noah-job-create-2 の 4）。決まりは lib/noah-create-reply.ts の NoahCreateReplyStore。相手の文と名前は、保存しない。 */
export function createNoahCreateReplyStore(db: NoahCreateDb): NoahCreateReplyStore {
  const rowOf = (row: Row): NoahCreateReplyRow => ({
    ownerId: String(row.owner_id), replyId: String(row.reply_id), runId: String(row.run_id), state: row.state as NoahCreateReplyRow['state'], claimId: String(row.claim_id), claimedAt: Number(row.claimed_at),
    nextAttemptAt: Number(row.next_attempt_at), externalId: text(row.external_id), reasons: JSON.parse(String(row.reasons_json)),
  });
  return {
    /** 印を取る所と、自分のほかの数を数える所を、1 つの取引にする（同時の 2 つが、両方とも上限を通らない）。 */
    claim: ({ ownerId, runId, replyId, claimId, now, dayStart }) => write(async () => {
      const [claimed, counted] = await db.batch([
        db.prepare(`INSERT INTO noah_create_replies (owner_id, reply_id, run_id, state, claim_id, claimed_at, next_attempt_at)
          SELECT owner_id, ?, id, 'sending', ?, ?, ? FROM noah_create_runs WHERE id = ? AND owner_id = ? AND state = 'active'
          ON CONFLICT (owner_id, reply_id) DO UPDATE SET run_id = excluded.run_id, state = 'sending', claim_id = excluded.claim_id, claimed_at = excluded.claimed_at,
            next_attempt_at = excluded.next_attempt_at, external_id = NULL, reasons_json = '[]'
          WHERE noah_create_replies.state = 'waiting' AND noah_create_replies.next_attempt_at <= excluded.claimed_at`).bind(replyId, claimId, now, now, runId, ownerId),
        db.prepare(`SELECT count(*) AS n FROM noah_create_replies WHERE owner_id = ? AND reply_id <> ? AND claimed_at >= ? AND state IN ('sending', 'sent', 'unknown')`).bind(ownerId, replyId, dayStart),
      ]);
      return claimed.meta.changes > 0 ? { repliedToday: Number(counted.results?.[0]?.n) } : null;
    }),
    settle: ({ ownerId, replyId, claimId, patch }) => write(async () => (await db.prepare(`UPDATE noah_create_replies SET
        state = COALESCE(?, state), next_attempt_at = COALESCE(?, next_attempt_at), external_id = COALESCE(?, external_id), reasons_json = COALESCE(?, reasons_json)
      WHERE owner_id = ? AND reply_id = ? AND claim_id = ? AND state = 'sending'`)
      .bind(patch.state ?? null, patch.nextAttemptAt ?? null, patch.externalId ?? null, patch.reasons ? JSON.stringify(patch.reasons) : null, ownerId, replyId, claimId).run()).meta.changes > 0),
    rows: (runId, limit) => read(async () => (await db.prepare('SELECT * FROM noah_create_replies WHERE run_id = ? ORDER BY claimed_at DESC, rowid DESC LIMIT ?').bind(runId, limit).all()).results.map(rowOf), []),
  };
}
