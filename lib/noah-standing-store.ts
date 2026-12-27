/**
 * 続けて任せる Agent の保存（作業票 290・仕様書 2 章）。表は drizzle/0083_noah_standing.sql と、列を足す 0115_noah_standing_turns.sql・0116_noah_standing_digest.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は 503 setup-required を返す。例外を外に出さない。
 * 本人の文は *_cipher（暗号）のまま出し入れする。ここでは開かない（本体と入口が開く）。
 * 数は lib/noah-standing-contract.ts の NOAH_STANDING_LIMITS から渡される（ここに数を書かない）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { handBrakeOn } from './noah-hands-store.ts';
import type { NoahStandingDigest, NoahStandingEventStatus, NoahStandingMessageKind, NoahStandingMessageState, NoahStandingPush, NoahStandingSource, NoahStandingState } from './noah-standing-contract.ts';

export class NoahStandingUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('続けて任せる機能は準備中です。', 503); }
}
/** 表（0083）か、後から足した列（0115・0116）が、まだ無い。 */
const missing = (error: unknown) => error instanceof Error && /no such table: noah_standing_|(?:no such column: (?:\w+\.)?|has no column named )(?:closed_ok|closed_checked_at|polled_at|follows|digest|pause_when_unseen)\b/u.test(error.message);
/** 「稼ぐ」の印の列（drizzle/0142_noah_standing_purpose.sql）が、まだ無い。 */
const missingPurpose = (error: unknown) => error instanceof Error && /no such column: (?:\w+\.)?purpose|no column named purpose/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahStandingUnavailable(); throw error; }
}
/** ほかの機能の表を読む（まとめの材料）。表か列がまだ無い時は null（その項目を省く）。 */
async function optional<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch (error) { if (error instanceof Error && /no such (?:table|column)/u.test(error.message)) return null; throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];
const changed = (result: { meta?: { changes?: number } } | undefined) => Number(result?.meta?.changes ?? 0) > 0;

export type StandingAgentRow = {
  ownerId: string; agentId: string; state: NoahStandingState; reason: string | null; connectionId: string; profileDigest: string;
  agentRevision: number; timeZone: string; dailyRuns: number; runningRunId: string | null; runningSince: number | null;
  runDay: string; runCount: number; failStreak: number; lastRunAt: number | null; lastOpenedAt: number; pumpedAt: number;
  approvedAt: number; createdAt: number; updatedAt: number; revision: number;
  digest: NoahStandingDigest; pauseWhenUnseen: boolean; preparing: boolean;
};
export type StandingEventRow = {
  id: string; ownerId: string; agentId: string; source: NoahStandingSource; eventKey: string; payloadCipher: string | null;
  status: NoahStandingEventStatus; reason: string | null; runId: string | null; attempts: number; notBefore: number;
  createdAt: number; claimedAt: number | null; finishedAt: number | null;
};
export type StandingTimerRow = {
  id: string; ownerId: string; agentId: string; kind: 'schedule' | 'follow_up'; setBy: 'owner' | 'agent'; dueAt: number; everyMs: number;
  untilAt: number | null; note: string; requestCipher: string | null; state: 'active' | 'paused' | 'done'; firedCount: number;
  createdRunId: string | null; createdAt: number; updatedAt: number; revision: number;
};
export type StandingMemoryRow = {
  ownerId: string; agentId: string; path: string; bodyCipher: string; bytes: number; writtenBy: 'owner' | 'agent' | 'system';
  confirmed: boolean; runId: string | null; updatedAt: number; revision: number;
};
export type StandingMessageRow = {
  id: string; ownerId: string; agentId: string; runId: string | null; dedupeKey: string; kind: NoahStandingMessageKind; code: string | null;
  contentCipher: string | null; bodySha256: string | null; answerCipher: string | null; usedRunId: string | null; askExpiresAt: number | null;
  state: NoahStandingMessageState; push: NoahStandingPush; pushAfter: number; createdAt: number; readAt: number | null;
  answeredAt: number | null; revision: number; follows: string | null;
};
const AGENT_COLUMNS = 'owner_id, agent_id, state, reason, connection_id, profile_digest, agent_revision, time_zone, daily_runs, running_run_id, running_since, run_day, run_count, fail_streak, last_run_at, last_opened_at, pumped_at, approved_at, created_at, updated_at, revision, digest, pause_when_unseen, polled_at';
const EVENT_COLUMNS = 'id, owner_id, agent_id, source, event_key, payload_cipher, status, reason, run_id, attempts, not_before, created_at, claimed_at, finished_at';
const TIMER_COLUMNS = 'id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, fired_count, created_run_id, created_at, updated_at, revision';
const MEMORY_COLUMNS = 'owner_id, agent_id, path, body_cipher, bytes, written_by, confirmed, run_id, updated_at, revision';
const MESSAGE_COLUMNS = 'id, owner_id, agent_id, run_id, dedupe_key, kind, code, content_cipher, body_sha256, answer_cipher, used_run_id, ask_expires_at, state, push, push_after, created_at, read_at, answered_at, revision, follows';
const agentOf = (r: Row): StandingAgentRow => ({
  ownerId: str(r.owner_id), agentId: str(r.agent_id), state: str(r.state) as NoahStandingState, reason: strOrNull(r.reason),
  connectionId: str(r.connection_id), profileDigest: str(r.profile_digest), agentRevision: Number(r.agent_revision), timeZone: str(r.time_zone),
  dailyRuns: Number(r.daily_runs), runningRunId: strOrNull(r.running_run_id), runningSince: numOrNull(r.running_since), runDay: str(r.run_day),
  runCount: Number(r.run_count), failStreak: Number(r.fail_streak), lastRunAt: numOrNull(r.last_run_at), lastOpenedAt: Number(r.last_opened_at),
  pumpedAt: Number(r.pumped_at), approvedAt: Number(r.approved_at), createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), revision: Number(r.revision),
  digest: r.digest === 'month' ? 'month' : 'day', pauseWhenUnseen: Number(r.pause_when_unseen) === 1, preparing: Number(r.polled_at) === -1,
});
const eventOf = (r: Row): StandingEventRow => ({
  id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), source: str(r.source) as NoahStandingSource, eventKey: str(r.event_key),
  payloadCipher: strOrNull(r.payload_cipher), status: str(r.status) as NoahStandingEventStatus, reason: strOrNull(r.reason), runId: strOrNull(r.run_id),
  attempts: Number(r.attempts), notBefore: Number(r.not_before), createdAt: Number(r.created_at), claimedAt: numOrNull(r.claimed_at), finishedAt: numOrNull(r.finished_at),
});
const timerOf = (r: Row): StandingTimerRow => ({
  id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), kind: str(r.kind) as StandingTimerRow['kind'], setBy: str(r.set_by) as StandingTimerRow['setBy'],
  dueAt: Number(r.due_at), everyMs: Number(r.every_ms), untilAt: numOrNull(r.until_at), note: str(r.note), requestCipher: strOrNull(r.request_cipher),
  state: str(r.state) as StandingTimerRow['state'], firedCount: Number(r.fired_count), createdRunId: strOrNull(r.created_run_id),
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), revision: Number(r.revision),
});
const memoryOf = (r: Row): StandingMemoryRow => ({
  ownerId: str(r.owner_id), agentId: str(r.agent_id), path: str(r.path), bodyCipher: str(r.body_cipher), bytes: Number(r.bytes),
  writtenBy: str(r.written_by) as StandingMemoryRow['writtenBy'], confirmed: Number(r.confirmed) === 1, runId: strOrNull(r.run_id),
  updatedAt: Number(r.updated_at), revision: Number(r.revision),
});
const messageOf = (r: Row): StandingMessageRow => ({
  id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), runId: strOrNull(r.run_id), dedupeKey: str(r.dedupe_key),
  kind: str(r.kind) as NoahStandingMessageKind, code: strOrNull(r.code), contentCipher: strOrNull(r.content_cipher), bodySha256: strOrNull(r.body_sha256),
  answerCipher: strOrNull(r.answer_cipher), usedRunId: strOrNull(r.used_run_id), askExpiresAt: numOrNull(r.ask_expires_at),
  state: str(r.state) as NoahStandingMessageState, push: str(r.push) as NoahStandingPush, pushAfter: Number(r.push_after), createdAt: Number(r.created_at),
  readAt: numOrNull(r.read_at), answeredAt: numOrNull(r.answered_at), revision: Number(r.revision), follows: strOrNull(r.follows),
});
/** 本人 1 人に絞る時の、WHERE の後ろ。 */
const scoped = (owner: string | undefined, column = 'owner_id') => (owner === undefined ? { sql: '', args: [] as unknown[] } : { sql: ` AND ${column} = ?`, args: [owner] as unknown[] });
/**
 * 待ちの出来事の期限を数え始める時刻: 送った時刻（created_at）と、始めてよい時刻（not_before）の、遅い方。次の日へ回した物は、次の日から数える。
 * 確かめが通らずに待たせている間（deferPending の held）は not_before が動き続けるので、待たせ始めた時の値を reason に held:<時刻> で残し、そこから数える（取った時に消える）。
 */
const HELD = 'held:';
// With two millisecond timestamps, the marker must fit the existing 40-character reason column.
const CLOSED_RECHECK = 'closed:';
const waitingSinceOf = (e = '') => `CASE WHEN ${e}reason LIKE '${HELD}%' THEN CAST(substr(${e}reason, ${HELD.length + 1}) AS INTEGER)
  WHEN ${e}reason LIKE '${CLOSED_RECHECK}%' THEN CAST(substr(${e}reason, instr(${e}reason, '/') + 1) AS INTEGER)
  ELSE max(${e}created_at, ${e}not_before) END`;
/**
 * 実行の終わりが行の版を進めるのは、on の時だけ。止まっている行の版は、本人の操作（止める・やめる・また始める・設定を変える）でだけ進む。
 * だから「また始める」は、届いた版が今の版と違えば「押した後に、本人が何かした」と分かる（lib/eve-earn-agent.ts）。
 */
const BUMP_ON = `revision = revision + (state = 'on')`;
/** 成果を書くまとまりの守り: その実行の印が、まだその Agent に付いている時だけ書く（同じ実行を 2 回受けても 1 回分）。 */
const GUARD = 'EXISTS (SELECT 1 FROM noah_standing_agents g WHERE g.owner_id = ? AND g.agent_id = ? AND g.running_run_id = ?)';

/** やめた物（paused・stopped）を除いて、任せている本人が自分を除いて上限より少ないか、自分がもう任せているか。 */
const ENTRUSTED = "NOT (s.state = 'paused' AND coalesce(s.reason, '') = 'stopped')";
const SEAT = `(EXISTS (SELECT 1 FROM noah_standing_agents s WHERE s.owner_id = ? AND ${ENTRUSTED}) OR (SELECT count(DISTINCT s.owner_id) FROM noah_standing_agents s WHERE s.owner_id <> ? AND ${ENTRUSTED}) < ?)`;
/** 受付に断られ切ったのに、終える文を書けなかった出来事の印（attempts の値）。次に取った時は、受付を呼ばずに終える。 */
export const STANDING_GAVE_UP = 1_000;
/** Agent を起こす、待ちの出来事（手の結果〔鍵の頭 hand:〕だけでは起こさない）。 */
const WAKING = "e.owner_id = a.owner_id AND e.agent_id = a.agent_id AND e.status = 'pending' AND e.event_key NOT LIKE 'hand:%'";
const AUTOMATIC_WAKE = `${WAKING} AND e.not_before <= ? AND (coalesce(e.reason, '') NOT LIKE '${CLOSED_RECHECK}%'
  OR CAST(substr(e.reason, ${CLOSED_RECHECK.length + 1}) AS INTEGER) <= ?)`;

type StandingEnrollment = {
  ownerId: string; agentId: string; connectionId: string; profileDigest: string; agentRevision: number;
  timeZone: string; dailyRuns: number; now: number; maxOwners?: number; dropEarn?: boolean;
};
type StandingOwnerPlan = {
  id: string; ownerId: string; agentId: string; dueAt: number; everyMs: number; untilAt: number | null; requestCipher: string;
  now: number; timeZone: string; dailyRuns: number; dropEarn: boolean;
  current: Pick<StandingTimerRow, 'id' | 'revision'> | null;
  goal: { cipher: string; bytes: number; maxFiles: number } | null | undefined;
} & (
  { mode: 'enable'; revision: number | null; connectionId: string; profileDigest: string; agentRevision: number; maxOwners?: number; maxAgents: number }
  | { mode: 'update'; revision: number }
);

export type StandingEnqueueOutcome = 'inserted' | 'duplicate' | 'merged' | 'off';
export type StandingNewMessage = {
  id: string; ownerId: string; agentId: string; runId: string | null; dedupeKey: string; kind: NoahStandingMessageKind; code: string | null;
  contentCipher: string | null; bodySha256: string | null; askExpiresAt: number | null; state: NoahStandingMessageState; push: NoahStandingPush; pushAfter: number; createdAt: number;
  /** 前の知らせの id。同じ本人・同じ Agent の report でなければ、続きにしない（null で書く）。 */
  follows?: string | null;
};
/**
 * 「稼ぐ」の印の Agent の出来事が、失敗で消える時に書く知らせ。出来事を消す文と同じまとまりで書くので、知らせだけが抜ける事が無い（受入 13）。
 * notice は消えた事の知らせ（always が無い時は、on で、まだ止まらない時だけ）。paused は、失敗が limit 回続いて止まる時の知らせ。印の無い Agent では、どれも何もしない。
 */
export type StandingLostNotice = { notice: StandingNewMessage; always?: true; paused: StandingNewMessage; limit: number };
export type StandingSettleInput = {
  ownerId: string; agentId: string; runId: string; now: number;
  memory: { path: string; cipher: string; bytes: number; writtenBy: 'agent' | 'system'; confirmed: boolean }[];
  memoryFiles: number;
  followUp: { id: string; dueAt: number; note: string; max: number } | null;
  ask: StandingNewMessage | null;
  report: StandingNewMessage | null;
  /** 入力に入れた答え（実行を始めた時より前に答えた ask）。 */
  answersBefore: number;
};

export type NoahStandingStore = ReturnType<typeof createNoahStandingStore>;
export function createNoahStandingStore(deps: { db: D1Database | null | undefined }) {
  const db = () => { if (!deps.db) throw new NoahStandingUnavailable(); return deps.db; };
  const readDb = () => deps.db ?? null;
  const insertMessageSql = (guarded: boolean, noOpenAsk: boolean, extra = '') => `INSERT INTO noah_standing_messages (id, owner_id, agent_id, run_id, dedupe_key, kind, code, content_cipher, body_sha256, ask_expires_at, state, push, push_after, created_at, follows)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT p.id FROM noah_standing_messages p WHERE p.id = ? AND p.owner_id = ? AND p.agent_id = ? AND p.kind = 'report') WHERE 1 = 1${guarded ? ` AND ${GUARD}` : ''}${noOpenAsk ? " AND NOT EXISTS (SELECT 1 FROM noah_standing_messages o WHERE o.owner_id = ? AND o.agent_id = ? AND o.kind = 'ask' AND o.state IN ('new', 'read'))" : ''}${extra}
    ON CONFLICT(owner_id, agent_id, dedupe_key) DO NOTHING`;
  const messageArgs = (m: StandingNewMessage) => [m.id, m.ownerId, m.agentId, m.runId, m.dedupeKey, m.kind, m.code, m.contentCipher, m.bodySha256, m.askExpiresAt, m.state, m.push, m.pushAfter, m.createdAt, m.follows ?? null, m.ownerId, m.agentId];

  /** 失敗で消える出来事の知らせ（「稼ぐ」の印の Agent だけ）を、消す文と同じまとまりに入れる文。実行の印を外す文より前に置く。happened は、本当に消えた時だけ真になる条件。 */
  const lostNotices = (d: D1Database, g: string[], lost: StandingLostNotice, happened = { sql: '', args: [] as unknown[] }) => {
    const earn = (state: string) => ` AND EXISTS (SELECT 1 FROM noah_standing_agents l WHERE l.owner_id = ? AND l.agent_id = ? AND l.purpose = 'earn'${state})${happened.sql}`;
    return [
      d.prepare(insertMessageSql(true, false, earn(lost.always ? '' : " AND l.state = 'on' AND l.fail_streak + 1 < ?"))).bind(...messageArgs(lost.notice), ...g, g[0], g[1], ...(lost.always ? [] : [lost.limit]), ...happened.args),
      d.prepare(insertMessageSql(true, false, earn(" AND l.state = 'on' AND l.fail_streak + 1 >= ?"))).bind(...messageArgs(lost.paused), ...g, g[0], g[1], lost.limit, ...happened.args),
    ];
  };
  /** 失敗が続いた「稼ぐ」の印の Agent を、同じまとまりで止める文（失敗の数を足した後に置く）。 */
  const lostPause = (d: D1Database, g: string[], limit: number, now: number) => d.prepare(`UPDATE noah_standing_agents SET state = 'paused', reason = 'failures', updated_at = ?, revision = revision + 1
    WHERE owner_id = ? AND agent_id = ? AND purpose = 'earn' AND state = 'on' AND fail_streak >= ?`).bind(now, g[0], g[1], limit);

  /** 止めた後で「始まらなかった」と分かった出来事は、待ちへ戻さず終える。 */
  const skipStoppedRun = (d: D1Database, runId: string, now: number) =>
    d.prepare(`UPDATE noah_standing_events AS e SET status = 'skipped', reason = 'stopped', payload_cipher = NULL, finished_at = ?
      WHERE e.run_id = ? AND e.status = 'claimed' AND EXISTS (SELECT 1 FROM noah_standing_agents a
        WHERE a.owner_id = e.owner_id AND a.agent_id = e.agent_id AND a.running_run_id = e.run_id AND a.state = 'paused' AND a.reason = 'stopped')`).bind(now, runId);

  const enrollment = (d: D1Database, input: StandingEnrollment, guard: { sql: string; args: string[] } = { sql: '1 = 1', args: [] }) =>
    d.prepare(`INSERT INTO noah_standing_agents (owner_id, agent_id, state, reason, connection_id, profile_digest, agent_revision, time_zone, daily_runs, last_opened_at, approved_at, created_at, updated_at, revision)
        SELECT ?, ?, 'on', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1 WHERE ${guard.sql} AND (? IS NULL OR ${SEAT})
        ON CONFLICT(owner_id, agent_id) DO UPDATE SET state = 'on', reason = NULL, connection_id = excluded.connection_id, profile_digest = excluded.profile_digest,
          agent_revision = excluded.agent_revision, time_zone = excluded.time_zone, daily_runs = excluded.daily_runs, fail_streak = 0,
          last_opened_at = excluded.last_opened_at, digest = 'day', approved_at = excluded.approved_at, updated_at = excluded.updated_at, revision = noah_standing_agents.revision + 1${input.dropEarn ? ', purpose = NULL' : ''}
        WHERE noah_standing_agents.state <> 'on'`)
        .bind(input.ownerId, input.agentId, input.connectionId, input.profileDigest, input.agentRevision, input.timeZone, input.dailyRuns, input.now, input.now, input.now, input.now, ...guard.args, input.maxOwners ?? null, input.ownerId, input.ownerId, input.maxOwners ?? null);

  const api = {
    /** 表と D1 があるか。 */
    async available(): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => { await d.prepare('SELECT 1 FROM noah_standing_agents LIMIT 1').first(); await d.prepare('SELECT 1 FROM noah_standing_messages LIMIT 1').first(); return true; }, false);
    },
    // ---------------- 続けて任せている Agent ----------------
    async agent(ownerId: string, agentId: string): Promise<StandingAgentRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${AGENT_COLUMNS} FROM noah_standing_agents WHERE owner_id = ? AND agent_id = ?`).bind(ownerId, agentId).first<Row>(); return row ? agentOf(row) : null; }, null);
    },
    async agents(ownerId: string): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${AGENT_COLUMNS} FROM noah_standing_agents WHERE owner_id = ? ORDER BY created_at, agent_id`).bind(ownerId))).map(agentOf), []);
    },
    /** 画面の設定・予定・目標は同じ読み取り時点の値を返す。 */
    async ownerPlans(ownerId: string, agentId?: string): Promise<{ agent: StandingAgentRow; schedule: StandingTimerRow | null; goalCipher: string | null }[]> {
      const d = readDb();
      if (!d) return [];
      const f = scoped(agentId, 'a.agent_id');
      const columns = (names: string, table: string, prefix: string) => names.split(', ').map(name => `${table}.${name} AS ${prefix}${name}`).join(', ');
      return read(async () => (await all(d.prepare(`SELECT ${columns(AGENT_COLUMNS, 'a', '')}, ${columns(TIMER_COLUMNS, 's', 'timer_')}, g.body_cipher AS goal_cipher
          FROM noah_standing_agents a
          LEFT JOIN noah_standing_timers s ON s.owner_id = a.owner_id AND s.agent_id = a.agent_id AND s.kind = 'schedule' AND s.set_by = 'owner' AND s.state <> 'done'
          LEFT JOIN noah_standing_memory g ON g.owner_id = a.owner_id AND g.agent_id = a.agent_id AND g.path = 'goal'
          WHERE a.owner_id = ?${f.sql} ORDER BY a.created_at, a.agent_id`).bind(ownerId, ...f.args))).map(row => ({
        agent: agentOf(row),
        schedule: row.timer_id ? timerOf(Object.fromEntries(TIMER_COLUMNS.split(', ').map(name => [name, row[`timer_${name}`]]))) : null,
        goalCipher: strOrNull(row.goal_cipher),
      })), []);
    },
    /** 任せている数（やめた物〔paused・stopped〕は数えない）。 */
    async countEntrusted(ownerId: string): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare(`SELECT count(*) AS n FROM noah_standing_agents WHERE owner_id = ? AND NOT (state = 'paused' AND coalesce(reason, '') = 'stopped')`).bind(ownerId).first<Row>())?.n ?? 0), 0);
    },
    /** 続けて任せられる人の数の中に入れるか（もう任せている人は、いつも入る）。 */
    async seat(ownerId: string, maxOwners: number, { strict = false } = {}): Promise<boolean> {
      const check = async () => !!(await db().prepare(`SELECT 1 AS ok WHERE ${SEAT}`).bind(ownerId, ownerId, maxOwners).first());
      // 未受付の理由を満員と返す操作では、DB が使えないことと空席なしを分ける。
      if (strict) return write(check);
      if (!readDb()) return false;
      return read(check, false);
    },
    /** on で作る。もう行があり、on でない時は、作り直す（印・回数は残す）。もう on の時は false。dropEarn は、「稼ぐ」の印の行を、別の依頼で始める時だけ（印を外す）。 */
    async enableAgent(input: StandingEnrollment): Promise<boolean> {
      return write(async () => changed(await enrollment(db(), input).run()));
    },
    /** 登録または更新と、本人の予定・目標を一緒に保存する。条件が違えば、仮の予定も置かない。 */
    async saveOwnerPlan(input: StandingOwnerPlan): Promise<boolean> {
      return write(async () => {
        const d = db(), key = [input.ownerId, input.agentId];
        const live = "owner_id = ? AND agent_id = ? AND kind = 'schedule' AND set_by = 'owner' AND state <> 'done'";
        // 仮置きの印は、このトランザクション内だけにある。過去の同じ予定番号を持つ再送は通さない。
        const stagedTimer = "id = ? AND owner_id = ? AND agent_id = ? AND state = 'done' AND note = 'saving-owner-plan'";
        const placed = { sql: `EXISTS (SELECT 1 FROM noah_standing_timers WHERE ${stagedTimer})`, args: [input.id, ...key] };
        const agent = 'SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ?';
        const enrollmentGuard = input.mode === 'enable' && input.revision === null
          ? `NOT EXISTS (${agent})`
          : `EXISTS (${agent} AND a.revision = ? AND a.running_run_id IS NULL AND ${input.mode === 'enable' ? "a.state <> 'on'" : "coalesce(a.reason, '') <> 'stopped'"})`;
        const capacity = input.mode === 'enable'
          ? `AND (EXISTS (${agent} AND NOT (a.state = 'paused' AND coalesce(a.reason, '') = 'stopped'))
              OR (SELECT count(*) FROM noah_standing_agents s WHERE s.owner_id = ? AND ${ENTRUSTED}) < ?)
            AND (? IS NULL OR ${SEAT})`
          : '';
        const capacityArgs = input.mode === 'enable'
          ? [...key, input.ownerId, input.maxAgents, input.maxOwners ?? null, input.ownerId, input.ownerId, input.maxOwners ?? null]
          : [];
        const staged = d.prepare(`INSERT INTO noah_standing_timers (id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, created_at, updated_at)
          SELECT ?, ?, ?, 'schedule', 'owner', ?, ?, ?, 'saving-owner-plan', ?, 'done', ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM noah_standing_timers WHERE id = ?)
            AND (SELECT id FROM noah_standing_timers WHERE ${live}) IS ?
            AND (SELECT revision FROM noah_standing_timers WHERE ${live}) IS ?
            AND ${enrollmentGuard} ${capacity}
            ${input.goal ? "AND ((SELECT count(*) FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ?) < ? OR EXISTS (SELECT 1 FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ? AND path = 'goal'))" : ''}`)
          .bind(input.id, ...key, input.dueAt, input.everyMs, input.untilAt, input.requestCipher, input.now, input.now, input.id,
            ...key, input.current?.id ?? null, ...key, input.current?.revision ?? null, ...key,
            ...(input.revision === null ? [] : [input.revision]), ...capacityArgs, ...(input.goal ? [...key, input.goal.maxFiles, ...key] : []));
        const settings = input.mode === 'enable' ? enrollment(d, input, placed)
          : d.prepare(`UPDATE noah_standing_agents SET daily_runs = ?, time_zone = ?, updated_at = ?, revision = revision + 1
              ${input.dropEarn ? ', purpose = NULL' : ''} WHERE owner_id = ? AND agent_id = ? AND ${placed.sql}`)
            .bind(input.dailyRuns, input.timeZone, input.now, ...key, ...placed.args);
        const statements = [staged, settings];
        if (input.goal === null) {
          statements.push(d.prepare(`DELETE FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ? AND path = 'goal' AND ${placed.sql}`).bind(...key, ...placed.args));
        } else if (input.goal) {
          statements.push(d.prepare(`INSERT INTO noah_standing_memory (owner_id, agent_id, path, body_cipher, bytes, written_by, confirmed, updated_at)
              SELECT ?, ?, 'goal', ?, ?, 'owner', 1, ? WHERE ${placed.sql}
              ON CONFLICT(owner_id, agent_id, path) DO UPDATE SET body_cipher = excluded.body_cipher, bytes = excluded.bytes, written_by = 'owner',
                confirmed = 1, run_id = NULL, updated_at = excluded.updated_at, revision = noah_standing_memory.revision + 1`)
            .bind(...key, input.goal.cipher, input.goal.bytes, input.now, ...placed.args));
        }
        // 一度きりの予定は、出来事だけを残して timer 自体が done になっている場合がある。
        // 新しい予定を有効にする前に、その Agent の旧予定で起きた待ちを片付ける。
        statements.push(
          d.prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'schedule-changed', payload_cipher = NULL, finished_at = ?
            WHERE owner_id = ? AND agent_id = ? AND source = 'schedule' AND status = 'pending' AND event_key LIKE 'timer:%' AND ${placed.sql}`)
            .bind(input.now, ...key, ...placed.args),
          d.prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE ${live} AND ${placed.sql}`).bind(input.now, ...key, ...placed.args),
          d.prepare(`UPDATE noah_standing_timers SET state = 'active', note = '' WHERE ${stagedTimer}`).bind(...placed.args),
        );
        return changed((await d.batch(statements))[0]);
      });
    },
    /** 本人の操作（revision を比べる）。合わなければ false。 */
    async updateAgent(ownerId: string, agentId: string, revision: number, patch: Partial<Pick<StandingAgentRow, 'state' | 'reason' | 'connectionId' | 'profileDigest' | 'agentRevision' | 'timeZone' | 'dailyRuns' | 'failStreak' | 'approvedAt'>>, now: number, opts: { notRunning?: boolean; dropEarn?: boolean } = {}): Promise<boolean> {
      return write(async () => {
        const sets: string[] = [], args: unknown[] = [];
        const columns: [keyof typeof patch, string][] = [['state', 'state'], ['reason', 'reason'], ['connectionId', 'connection_id'], ['profileDigest', 'profile_digest'], ['agentRevision', 'agent_revision'], ['timeZone', 'time_zone'], ['dailyRuns', 'daily_runs'], ['failStreak', 'fail_streak'], ['approvedAt', 'approved_at']];
        for (const [key, column] of columns) if (patch[key] !== undefined) { sets.push(`${column} = ?`); args.push(patch[key]); }
        if (opts.dropEarn) sets.push('purpose = NULL'); // 「稼ぐ」の印の行の、依頼の文が変わった時だけ
        sets.push('updated_at = ?', 'revision = revision + 1'); args.push(now);
        return changed(await db().prepare(`UPDATE noah_standing_agents SET ${sets.join(', ')} WHERE owner_id = ? AND agent_id = ? AND revision = ?${opts.notRunning ? ' AND running_run_id IS NULL' : ''}`)
          .bind(...args, ownerId, agentId, revision).run());
      });
    },
    /** 本人の停止と、停止した設定の予定・出来事の片付けを同じまとまりで行う。 */
    async stopAgent(ownerId: string, agentId: string, revision: number, now: number): Promise<boolean> {
      return write(async () => {
        const d = db(), key = [ownerId, agentId];
        const stopped = "EXISTS (SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.revision = ? AND a.state = 'paused' AND a.reason = 'stopped' AND a.updated_at = ?)";
        const guard = [...key, revision + 1, now];
        const [agent] = await d.batch([
          d.prepare("UPDATE noah_standing_agents SET state = 'paused', reason = 'stopped', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND revision = ?")
            .bind(now, ...key, revision),
          d.prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND state <> 'done' AND ${stopped}`)
            .bind(now, ...key, ...guard),
          d.prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'stopped', payload_cipher = NULL, finished_at = ?
            WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND ${stopped}`).bind(now, ...key, ...guard),
        ]);
        return changed(agent);
      });
    },
    /** 本体が止める・確かめを求める（revision は比べない。on の時だけ）。 */
    async systemState(ownerId: string, agentId: string, state: 'paused' | 'attention', reason: string, now: number, earnRevision?: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET state = ?, reason = ?, updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND state = 'on'${earnRevision === undefined ? '' : " AND purpose = 'earn' AND revision = ?"}`)
        .bind(state, reason, now, ownerId, agentId, ...(earnRevision === undefined ? [] : [earnRevision])).run()));
    },
    /** 実行中の印を取る（仕様書 5.3 の 5）。本人 1 人につき、同時に 1 つ。 */
    async claimRunning(ownerId: string, agentId: string, runId: string, now: number, revision?: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET running_run_id = ?, running_since = ?, polled_at = ?, updated_at = ?, revision = revision + 1
         WHERE owner_id = ? AND agent_id = ? AND state = 'on' AND running_run_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM noah_standing_agents o WHERE o.owner_id = ? AND o.running_run_id IS NOT NULL)
           AND (? IS NULL OR revision = ?)`)
        .bind(runId, now, revision === undefined ? now : -1, now, ownerId, agentId, ownerId, revision ?? null, revision ?? null).run()));
    },
    /** 入力の準備と、送信したかもしれない段階を分ける。本人が設定を変えたり止めたりしたら送信しない。 */
    async beginDispatch(ownerId: string, agentId: string, runId: string, revision: number, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET polled_at = ? WHERE owner_id = ? AND agent_id = ?
        AND running_run_id = ? AND polled_at = -1 AND revision = ? AND state = 'on'`).bind(now, ownerId, agentId, runId, revision).run()));
    },
    /** まだ送信していない実行だけを、本人と番号を照合し、回数を変えずに一括で戻す。取った時刻は残す（同じ本人の、ほかの Agent の後ろに並ぶ）。始める途中で機械が止まった時の、後からの片付けに使う。 */
    async returnPreparation(ownerId: string, agentId: string, runId: string, now: number): Promise<void> {
      await write(async () => {
        const d = db(), g = [ownerId, agentId, runId];
        const preparing = "SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.running_run_id = ? AND a.polled_at = -1";
        const stopped = " AND a.state = 'paused' AND a.reason = 'stopped'";
        await d.batch([
          d.prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'stopped', payload_cipher = NULL, finished_at = ?
            WHERE owner_id = ? AND agent_id = ? AND run_id = ? AND status = 'claimed' AND EXISTS (${preparing}${stopped})`).bind(now, ...g, ...g),
          d.prepare(`UPDATE noah_standing_events SET status = 'pending', run_id = NULL, reason = NULL
            WHERE owner_id = ? AND agent_id = ? AND run_id = ? AND status = 'claimed' AND EXISTS (${preparing})`).bind(...g, ...g),
          d.prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, polled_at = 0, updated_at = ?, ${BUMP_ON}
            WHERE owner_id = ? AND agent_id = ? AND running_run_id = ? AND polled_at = -1`).bind(now, ...g),
        ]);
      });
    },
    /** 印を外す。state を渡した時は、同じ文で状態も変える（on の時だけ）。 */
    async releaseRunning(ownerId: string, agentId: string, runId: string, now: number, patch: { failStreakDelta?: number; attention?: string } = {}): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, fail_streak = fail_streak + ?,
          state = CASE WHEN ? IS NOT NULL AND state = 'on' THEN 'attention' ELSE state END,
          reason = CASE WHEN ? IS NOT NULL AND state = 'on' THEN ? ELSE reason END,
          updated_at = ?, ${BUMP_ON}
        WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`)
        .bind(patch.failStreakDelta ?? 0, patch.attention ?? null, patch.attention ?? null, patch.attention ?? null, now, ownerId, agentId, runId).run()));
    },
    /** 受け付けた: 今日（UTC）の回数を 1 足す。 */
    async markStarted(ownerId: string, agentId: string, runId: string, day: string, now: number): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_standing_agents SET run_count = CASE WHEN run_day = ? THEN run_count + 1 ELSE 1 END, run_day = ?, last_run_at = ?, updated_at = ?
        WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`).bind(day, day, now, now, ownerId, agentId, runId).run());
    },
    /** 失敗が続いた数を見て止める。止めた時は true。 */
    async pauseOnFailures(ownerId: string, agentId: string, limit: number, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET state = 'paused', reason = 'failures', updated_at = ?, revision = revision + 1
        WHERE owner_id = ? AND agent_id = ? AND state = 'on' AND fail_streak >= ?`).bind(now, ownerId, agentId, limit).run()));
    },
    /**
     * 始める候補: on・印なし・時の来た待ちの出来事がある Agent。手の結果（鍵の頭 hand:。作業票 293）だけでは起こさない（次に起きた時に届く）。
     * 全員の合図（ownerId を省いた時）は、閉じても続く人（closed_ok = 1）だけを、本人 1 人につき 1 つ。ほかの実行が動いている人は入れない。
     * 並びは「その人が最後に動いた時刻」の古い順（まだ動いていない人が先）。同じなら、出来事が来た順。一度動いた人は、待っている人の後ろに並び直す。
     * 枠が毎日足りなくても、同じ人ばかりが先にならない。
     * 混雑のやり直しが triesBefore 回を越えた物は、ほかの待っている物の後ろにする（ほかの人の番を使わない）。
     * ふつうの Agent の待ちは、そこまでやり直さない（returnFailedStart の maxAttempts）ので、「稼ぐ」の Agent の混雑のやり直しだけに当たる。
     * 同じ本人の中では、始める途中で失敗して待ちに戻した Agent（待ちの行に、取った時刻 claimed_at が残る）を、ほかの Agent の後ろにする。
     * waitingSince までに待ち始めた物（期限が切れた物）は、候補にしない（claimEvents と同じ。始められない物が、同じ本人のほかの Agent の番を使わないように）。
     * retrySeat は、後ろに回した物の先頭の 1 つを置く順番（1 回に始める数を渡すと、その最後の 1 つの番になる）。ほかの人が来続けても、番がまったく来ない事が無いように。
     */
    async candidates(now: number, limit: number, ownerId?: string, triesBefore = Number.MAX_SAFE_INTEGER, retrySeat = 1e9, waitingSince = -1): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      const columns = AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ');
      if (ownerId !== undefined) return read(async () => (await all(d.prepare(`SELECT ${columns}, min(e.created_at) AS oldest FROM noah_standing_agents a JOIN noah_standing_events e ON ${WAKING} AND e.not_before <= ? AND ${waitingSinceOf('e.')} > ?
        WHERE a.state = 'on' AND a.running_run_id IS NULL AND a.owner_id = ?
        GROUP BY a.owner_id, a.agent_id ORDER BY oldest, a.owner_id, a.agent_id LIMIT ?`).bind(now, waitingSince, ownerId, limit))).map(agentOf), []);
      return read(async () => (await all(d.prepare(`WITH waiting AS (SELECT ${columns}, min(e.created_at) AS oldest, max(coalesce(e.claimed_at, 0)) AS tried,
          (max(e.attempts) > ? OR min(coalesce(e.reason, '') LIKE '${CLOSED_RECHECK}%') = 1) AS retrying FROM noah_standing_agents a JOIN noah_standing_events e ON ${AUTOMATIC_WAKE} AND ${waitingSinceOf('e.')} > ?
          WHERE a.closed_ok = 1 AND a.state = 'on' AND NOT EXISTS (SELECT 1 FROM noah_standing_agents r WHERE r.owner_id = a.owner_id AND r.running_run_id IS NOT NULL)
          GROUP BY a.owner_id, a.agent_id),
        turns AS (SELECT w.*, row_number() OVER (PARTITION BY w.owner_id ORDER BY w.retrying, w.tried, w.oldest, coalesce(w.last_run_at, 0), w.agent_id) AS nth,
          coalesce((SELECT max(l.last_run_at) FROM noah_standing_agents l WHERE l.owner_id = w.owner_id), 0) AS turn FROM waiting w),
        places AS (SELECT t.*, row_number() OVER (PARTITION BY t.retrying ORDER BY t.turn, t.oldest, t.owner_id) AS place FROM turns t WHERE t.nth = 1)
        SELECT ${AGENT_COLUMNS} FROM places ORDER BY CASE WHEN retrying = 0 THEN place WHEN place = 1 THEN ? - 0.5 ELSE 1e9 + place END LIMIT ?`).bind(triesBefore, now, now, waitingSince, retrySeat, limit))).map(agentOf), []);
    },
    /** 閉じても続く人のうち、時の来た待ちがある人の数（1 回に始める数を決める）。数える物は candidates と同じ（期限が切れた物は入れない）。 */
    async waitingOwners(now: number, waitingSince = -1): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare(`SELECT count(DISTINCT a.owner_id) AS n FROM noah_standing_agents a JOIN noah_standing_events e ON ${AUTOMATIC_WAKE} AND ${waitingSinceOf('e.')} > ?
        WHERE a.closed_ok = 1 AND a.state = 'on'`).bind(now, now, waitingSince).first<Row>())?.n ?? 0), 0);
    },
    /** 閉じても続く人かを、確かめ直す本人（on で、待ちの出来事があり、最後に確かめた時刻が checkedBefore 以前。古い順）。 */
    async closedToCheck(checkedBefore: number, limit: number): Promise<string[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT a.owner_id, min(a.closed_checked_at) AS checked FROM noah_standing_agents a
        WHERE a.state = 'on' AND a.closed_checked_at <= ? AND EXISTS (SELECT 1 FROM noah_standing_events e WHERE ${WAKING})
        GROUP BY a.owner_id ORDER BY checked, a.owner_id LIMIT ?`).bind(checkedBefore, limit))).map((r) => str(r.owner_id)), []);
    },
    /** 閉じても続く人かを書く（本人の Agent の全部）。closed が null の時は読めなかったので、確かめた時刻だけを進める。 */
    async setClosed(ownerId: string, closed: boolean | null, now: number, minAgeMs = 0): Promise<void> {
      const value = closed === null ? null : closed ? 1 : 0;
      await write(async () => db().prepare(`UPDATE noah_standing_agents SET closed_ok = coalesce(?, closed_ok), closed_checked_at = ?
        WHERE owner_id = ? AND (closed_ok <> coalesce(?, closed_ok) OR closed_checked_at <= ?)`).bind(value, now, ownerId, value, now - minAgeMs).run());
    },
    /** Read failure backs off only the global wake. Events still keep their age and are eligible in the owner's pump. */
    async delayAutomaticCheck(ownerId: string, now: number, retryAt: number): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_standing_events SET reason = '${CLOSED_RECHECK}' || ? || '/' || ${waitingSinceOf()}
        WHERE owner_id = ? AND status = 'pending' AND not_before <= ? AND event_key NOT LIKE 'hand:%'`).bind(retryAt, ownerId, now).run());
    },
    /** 実行中の印がある Agent（最後に見た時刻の古い順）。 */
    async running(limit: number, ownerId?: string, preparingBefore?: number): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId);
      return read(async () => (await all(d.prepare(`SELECT ${AGENT_COLUMNS} FROM noah_standing_agents WHERE running_run_id IS NOT NULL AND (polled_at <> -1 OR ? IS NULL OR running_since <= ?)${s.sql} ORDER BY polled_at, running_since, owner_id, agent_id LIMIT ?`).bind(preparingBefore ?? null, preparingBefore ?? null, ...s.args, limit))).map(agentOf), []);
    },
    /** 実行中の仕事を見る前に、見た時刻を書く（途中で止まっても、次の合図は、まだ見ていない物から）。 */
    async markPolled(ownerId: string, agentId: string, runId: string, now: number): Promise<void> {
      await write(async () => db().prepare('UPDATE noah_standing_agents SET polled_at = ? WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?').bind(now, ownerId, agentId, runId).run());
    },
    /** 画面からの「進めて」の間隔の守り。動かしてよい時だけ true（pumped_at を今にする）。 */
    async pump(ownerId: string, now: number, minMs: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET pumped_at = ? WHERE owner_id = ?
        AND (SELECT coalesce(max(p.pumped_at), 0) FROM noah_standing_agents p WHERE p.owner_id = ?) <= ?`).bind(now, ownerId, ownerId, now - minMs).run()));
    },
    async markOpened(ownerId: string, agentId: string, now: number): Promise<void> {
      await write(async () => db().prepare("UPDATE noah_standing_agents SET last_opened_at = ?, digest = 'day' WHERE owner_id = ? AND agent_id = ?").bind(now, ownerId, agentId).run());
    },
    /** 開かれない Agent（仕様書 5.6）。もう月 1 回にした物は、「見ない時は止めて」の時だけ入る。 */
    async idleAgents(now: number, idleMs: number, reports: number, ownerId?: string): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId, 'a.owner_id');
      return read(async () => (await all(d.prepare(`SELECT ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')} FROM noah_standing_agents a
        WHERE a.state = 'on' AND (a.digest = 'day' OR a.pause_when_unseen = 1) AND a.last_opened_at <= ? AND a.created_at <= ?${s.sql}
          AND (SELECT count(*) FROM noah_standing_messages m WHERE m.owner_id = a.owner_id AND m.agent_id = a.agent_id AND m.kind = 'report' AND m.state <> 'dropped' AND m.created_at > a.last_opened_at) >= ?
        LIMIT 100`).bind(now - idleMs, now - idleMs, ...s.args, reports))).map(agentOf), []);
    },
    /** 知らせを月 1 回のまとめにする（止めない）。その間に本人が開いた・「見ない時は止めて」を選んだ時は、変えない。 */
    async startMonthly(ownerId: string, agentId: string, openedBefore: number, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_agents SET digest = 'month', updated_at = ? WHERE owner_id = ? AND agent_id = ? AND state = 'on' AND digest = 'day' AND pause_when_unseen = 0 AND last_opened_at <= ?`)
        .bind(now, ownerId, agentId, openedBefore).run()));
    },
    /** 「見ない時は止めて」を変える（本人の操作だけ）。 */
    async setPauseWhenUnseen(ownerId: string, agentId: string, on: boolean, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare('UPDATE noah_standing_agents SET pause_when_unseen = ?, updated_at = ? WHERE owner_id = ? AND agent_id = ?').bind(on ? 1 : 0, now, ownerId, agentId).run()));
    },
    /** 月 1 回のまとめを送る番の Agent と、前のまとめの時刻。month は、どの土地でももう始まっている月（その月に送った物は入れない）。 */
    async digestDue(month: string, sentBefore: number, limit: number, ownerId?: string): Promise<{ agent: StandingAgentRow; lastAt: number | null }[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId, 'a.owner_id');
      const last = "(SELECT max(m.created_at) FROM noah_standing_messages m WHERE m.owner_id = a.owner_id AND m.agent_id = a.agent_id AND m.dedupe_key LIKE 'digest:%')";
      return read(async () => (await all(d.prepare(`SELECT ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')}, ${last} AS last_digest FROM noah_standing_agents a
        WHERE a.state = 'on' AND a.digest = 'month'${s.sql} AND coalesce(${last}, 0) <= ?
          AND NOT EXISTS (SELECT 1 FROM noah_standing_messages p WHERE p.owner_id = a.owner_id AND p.agent_id = a.agent_id AND p.dedupe_key = ?)
        ORDER BY a.owner_id, a.agent_id LIMIT ?`).bind(...s.args, sentBefore, `digest:${month}`, limit))).map((r) => ({ agent: agentOf(r), lastAt: numOrNull(r.last_digest) })), []);
    },
    /**
     * まとめの材料（今ある表から数えるだけ）。表がまだ無い物は null。
     * incomeYen は、確かめた着金の証拠（noah_first_earning_receipts）だけ。本人の合計で、Agent ごとには分かれていない。
     * venues は、この Agent の相手のうち、now の時に、ブレーキが掛かっている物の ID（時間で外れた物は入れない。lib/noah-hands-store.ts の handBrakeOn）。permitUntil は、生きている委任状の期限。
     */
    async digestFacts(ownerId: string, agentId: string, ownerScope: string, since: number, now: number): Promise<{ runs: number | null; incomeYen: number | null; venues: string[] | null; permitUntil: number | null }> {
      const d = db();
      const runs = await optional(async () => Number((await d.prepare(`SELECT count(DISTINCT run_id) AS n FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND status = 'done' AND finished_at > ?`).bind(ownerId, agentId, since).first<Row>())?.n ?? 0));
      const incomeYen = await optional(async () => Number((await d.prepare(`SELECT coalesce(sum(amount_yen), 0) AS n FROM noah_first_earning_receipts WHERE owner_scope = ? AND kind IN ('payout', 'bank') AND voided_at IS NULL AND verified_at > ?`).bind(ownerScope, since).first<Row>())?.n ?? 0));
      const mandate = await optional(async () => d.prepare('SELECT destinations, expires_at FROM noah_mandates WHERE owner_id = ? AND agent_id = ? AND revoked_at IS NULL').bind(ownerId, agentId).first<Row>());
      const venues = await optional(async () => {
        const pair = `pair:${ownerId}:`;
        const scopes = new Set((await all(d.prepare(`SELECT b.scope FROM noah_hand_brakes b WHERE ${handBrakeOn('?')} AND (b.scope IN ('all', ?) OR b.scope LIKE 'destination:%' OR substr(b.scope, 1, length(?)) = ?)`).bind(now, `owner:${ownerId}`, pair, pair))).map((r) => str(r.scope)));
        if (!scopes.size) return [];
        const used = (await all(d.prepare('SELECT DISTINCT destination FROM noah_hand_calls WHERE owner_id = ? AND agent_id = ?').bind(ownerId, agentId))).map((r) => str(r.destination));
        let listed: unknown = [];
        try { listed = JSON.parse(str(mandate?.destinations) || '[]'); } catch { /* 読めない一覧は、使った相手だけで見る。 */ }
        const destinations = [...new Set([...(Array.isArray(listed) ? listed.filter((v): v is string => typeof v === 'string') : []), ...used])].sort();
        return destinations.filter((id) => scopes.has('all') || scopes.has(`owner:${ownerId}`) || scopes.has(`destination:${id}`) || scopes.has(`${pair}${id}`));
      });
      return { runs, incomeYen, venues, permitUntil: numOrNull(mandate?.expires_at) };
    },
    // ---------------- 出来事の箱 ----------------
    /**
     * 1 行足す（1 つの文）。その Agent が on の時だけ。同じ鍵は足さない。schedule は、待ちの schedule がもうあれば足さない（ためない）。
     */
    async enqueueEvent(input: { id: string; ownerId: string; agentId: string; source: NoahStandingSource; eventKey: string; payloadCipher: string; now: number; notBefore?: number; timer?: Pick<StandingTimerRow, 'id' | 'revision'> }): Promise<StandingEnqueueOutcome> {
      return write(async () => {
        const d = db();
        const inserted = changed(await d.prepare(`INSERT INTO noah_standing_events (id, owner_id, agent_id, source, event_key, payload_cipher, status, attempts, not_before, created_at)
          SELECT ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?
          WHERE EXISTS (SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.state = 'on')
            ${input.timer ? "AND EXISTS (SELECT 1 FROM noah_standing_timers t WHERE t.owner_id = ? AND t.agent_id = ? AND t.id = ? AND t.revision = ? AND t.state = 'active')" : ''}
            AND (? <> 'schedule' OR NOT EXISTS (SELECT 1 FROM noah_standing_events p WHERE p.owner_id = ? AND p.agent_id = ? AND p.source = 'schedule' AND p.status = 'pending'))
          ON CONFLICT(owner_id, agent_id, event_key) DO NOTHING`)
          .bind(input.id, input.ownerId, input.agentId, input.source, input.eventKey, input.payloadCipher, input.notBefore ?? 0, input.now, input.ownerId, input.agentId,
            ...(input.timer ? [input.ownerId, input.agentId, input.timer.id, input.timer.revision] : []), input.source, input.ownerId, input.agentId).run());
        if (inserted) return 'inserted';
        if (await d.prepare('SELECT 1 FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND event_key = ?').bind(input.ownerId, input.agentId, input.eventKey).first()) return 'duplicate';
        const on = await d.prepare(`SELECT 1 FROM noah_standing_agents WHERE owner_id = ? AND agent_id = ? AND state = 'on'`).bind(input.ownerId, input.agentId).first();
        return on ? 'merged' : 'off';
      });
    },
    /** 時の来た待ちの出来事を、読むだけ（取らない）。並びと数は claimEvents と同じ。 */
    async pendingEvents(ownerId: string, agentId: string, now: number, limit: number, waitingSince = -1): Promise<StandingEventRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${EVENT_COLUMNS} FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND not_before <= ? AND ${waitingSinceOf()} > ? ORDER BY created_at, id LIMIT ?`).bind(ownerId, agentId, now, waitingSince, limit))).map(eventOf), []);
    },
    /** claimRunning が取った実行の印がある間だけ、待ちの出来事を古い順に取る。waitingSince までに待ち始めた物（期限が切れた物）は取らない。知らせて消すのは、片付けの段だけ。
     * 待たせていた印（held:・closed:）は、ここで消える。数え始めの時刻は not_before に写すので、始められずに待ちへ戻しても、期限は延びない。 */
    async claimEvents(ownerId: string, agentId: string, runId: string, now: number, limit: number, waitingSince = -1, earnOnly = false): Promise<StandingEventRow[]> {
      return write(async () => {
        const d = db();
        await d.prepare(`UPDATE noah_standing_events SET status = 'claimed', run_id = ?, claimed_at = ?, reason = NULL,
            not_before = CASE WHEN reason LIKE '${HELD}%' OR reason LIKE '${CLOSED_RECHECK}%' THEN ${waitingSinceOf()} ELSE not_before END
          WHERE id IN (SELECT id FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND not_before <= ? AND ${waitingSinceOf()} > ?${earnOnly ? " AND (source = 'schedule' OR (source = 'owner_message' AND (event_key GLOB 'earn:*' OR event_key GLOB 'earn-resume:*' OR event_key GLOB 'earn-switch:*' OR event_key GLOB 'earn-button:*')))" : ''} ORDER BY created_at, id LIMIT ?)
            AND ${GUARD}`)
          .bind(runId, now, ownerId, agentId, now, waitingSince, limit, ownerId, agentId, runId).run();
        return (await all(d.prepare(`SELECT ${EVENT_COLUMNS} FROM noah_standing_events WHERE owner_id = ? AND agent_id = ?
          AND run_id = ? AND status = 'claimed' AND ${GUARD} ORDER BY created_at, id`).bind(ownerId, agentId, runId, ownerId, agentId, runId))).map(eventOf);
      });
    },
    /**
     * 始めていない実行を、1 つのまとまりで片付ける: 知らせ・出来事を待ちに戻す・実行の印を外す。どれかだけが書ける事は無い。その実行の印が、もう付いていない時は、知らせない。
     * 本人がやめていた時は、待ちに戻さずに skipped（stopped）にする。notBefore が null の時は、待つ時刻を変えない（待ちの期限も延ばさない）。
     * reset: attempts を 0 に戻す（次の日へ回す時。次の日も同じ回数だけ試す）。送った時刻は変えないので、待った順番が残る。待ちの期限は、始めてよくなる時刻から数える（waitingSinceOf）。
     * bump: attempts を 1 足す。giveUpAfter を越える物は、消さずに STANDING_GAVE_UP にする（次に取った時に、受付を呼ばずに終える）。
     * later: 取った時刻を残す（同じ本人の、ほかの Agent の後ろに並ぶ。candidates の tried）。
     * attention: 印を外す文で、on の時だけ「確かめが要ります」にする。知らせも、on の時だけ書く。
     */
    async returnRun(ownerId: string, agentId: string, runId: string, now: number, how: { notBefore?: number | null; reset?: boolean; bump?: boolean; giveUpAfter?: number; later?: boolean; attention?: string; notice?: StandingNewMessage } = {}): Promise<void> {
      await write(async () => {
        const d = db(), g = [ownerId, agentId, runId];
        const attempts = how.reset ? '0' : how.bump ? `CASE WHEN attempts + 1 > ? THEN ${STANDING_GAVE_UP} ELSE attempts + 1 END` : 'attempts';
        await d.batch([
          ...(how.notice ? [d.prepare(insertMessageSql(true, false, how.attention ? " AND EXISTS (SELECT 1 FROM noah_standing_agents l WHERE l.owner_id = ? AND l.agent_id = ? AND l.state = 'on')" : '')).bind(...messageArgs(how.notice), ...g, ...(how.attention ? [ownerId, agentId] : []))] : []),
          skipStoppedRun(d, runId, now),
          d.prepare(`UPDATE noah_standing_events SET status = 'pending', run_id = NULL, ${how.later ? '' : 'claimed_at = NULL, '}reason = NULL, not_before = coalesce(?, not_before), attempts = ${attempts} WHERE run_id = ? AND status = 'claimed'`)
            .bind(how.notBefore ?? null, ...(!how.reset && how.bump ? [how.giveUpAfter ?? STANDING_GAVE_UP] : []), runId),
          d.prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, polled_at = 0, reason = CASE WHEN ? IS NOT NULL AND state = 'on' THEN ? ELSE reason END, state = CASE WHEN ? IS NOT NULL AND state = 'on' THEN 'attention' ELSE state END, updated_at = ?, ${BUMP_ON}
            WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`).bind(how.attention ?? null, how.attention ?? null, how.attention ?? null, now, ...g),
        ]);
      });
    },
    /** 組めなかった実行を終える: 知らせ・出来事を skipped にする・実行の印を外す（1 つのまとまり）。 */
    async skipRun(ownerId: string, agentId: string, runId: string, reason: string, now: number, notice: StandingNewMessage): Promise<void> {
      const g = [ownerId, agentId, runId];
      await write(async () => db().batch([
        db().prepare(insertMessageSql(true, false)).bind(...messageArgs(notice), ...g),
        db().prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = ?, payload_cipher = NULL, finished_at = ? WHERE run_id = ? AND status = 'claimed'`).bind(reason, now, runId),
        db().prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, updated_at = ?, ${BUMP_ON} WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`).bind(now, ...g),
      ]));
    },
    /**
     * 受付に断られた実行を、1 つのまとまりで片付ける: 出来事を待ちに戻す（maxAttempts を越えた物は failed。本人がやめていた物は skipped）・実行の印を外す・failed があれば失敗の数を 1 足す。failed にした数を返す。
     * notBefore が null の時は、終えない出来事を、試した数も待つ時刻も変えずに戻す（受付に聞いていない時）。
     * lost は、「稼ぐ」の印の Agent かもしれない時だけ渡す。消えた時の知らせと、失敗が続いた時に止める文も、同じまとまりに入る（印の列がまだ無い時は、渡さない時と同じ）。
     */
    async returnFailedStart(ownerId: string, agentId: string, runId: string, notBefore: number | null, now: number, maxAttempts: number, lost?: StandingLostNotice): Promise<number> {
      const d = db(), g = [ownerId, agentId, runId], happened = "EXISTS (SELECT 1 FROM noah_standing_events v WHERE v.run_id = ? AND v.status = 'failed')";
      const run = async (told: StandingLostNotice | undefined) => {
        const [, failed] = await d.batch([
          skipStoppedRun(d, runId, now),
          d.prepare(`UPDATE noah_standing_events SET status = 'failed', reason = 'not-started', payload_cipher = NULL, attempts = attempts + 1, finished_at = ? WHERE run_id = ? AND status = 'claimed' AND attempts + 1 > ?`).bind(now, runId, maxAttempts),
          d.prepare(`UPDATE noah_standing_events SET status = 'pending', run_id = NULL, claimed_at = NULL, reason = NULL, not_before = coalesce(?, not_before), attempts = attempts + ? WHERE run_id = ? AND status = 'claimed'`).bind(notBefore, notBefore === null ? 0 : 1, runId),
          ...(told ? lostNotices(d, g, told, { sql: ` AND ${happened}`, args: [runId] }) : []),
          d.prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, fail_streak = fail_streak + ${happened}, updated_at = ?, ${BUMP_ON} WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`).bind(runId, now, ...g),
          ...(told ? [lostPause(d, g, told.limit, now)] : []),
        ]);
        return Number(failed?.meta?.changes ?? 0);
      };
      return write(async () => {
        try { return await run(lost); } catch (error) { if (lost && missingPurpose(error)) return run(undefined); throw error; }
      });
    },
    /** その実行の出来事を終える（本文を消す）。 */
    async finishEvents(runId: string, status: 'skipped' | 'failed' | 'unknown' | 'done', reason: string | null, now: number): Promise<number> {
      return write(async () => (await db().prepare(`UPDATE noah_standing_events SET status = ?, reason = ?, payload_cipher = NULL, finished_at = ? WHERE run_id = ? AND status = 'claimed'`)
        .bind(status, reason, now, runId).run()).meta.changes);
    },
    /** 1 日の上限: 待ちの schedule を skipped（daily-cap）にし、ほかの待ちは notBefore まで待たせる。 */
    async capPending(ownerId: string, agentId: string, notBefore: number, now: number): Promise<void> {
      await write(async () => {
        const d = db();
        await d.batch([
          d.prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'daily-cap', payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND source = 'schedule'`).bind(now, ownerId, agentId),
          d.prepare(`UPDATE noah_standing_events SET not_before = ?, reason = NULL WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND not_before < ?`).bind(notBefore, ownerId, agentId, notBefore),
        ]);
      });
    },
    /**
     * 待ちの出来事を、消さずに notBefore まで待たせる。失敗に数えない。試した数も変えない。
     * ふつうは、みんなの分の枠が無い時。期限も、始めてよくなる時刻から数え直す（枠が戻るまで待たせた物を、始められる前に消さない）。
     * held は、「稼ぐ」の確かめが通らない時（設定が閉じている・読めない）。期限は延ばさない（待たせ始めた時から数える）。
     */
    async deferPending(ownerId: string, agentId: string, notBefore: number, how: { held?: boolean } = {}): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_standing_events SET not_before = ?, reason = ${how.held ? `'${HELD}' || ${waitingSinceOf()}` : 'NULL'} WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND not_before < ?`).bind(notBefore, ownerId, agentId, notBefore).run());
    },
    /** やめた: 待ちの出来事を skipped にする。 */
    async skipPending(ownerId: string, agentId: string, reason: string, now: number): Promise<number> {
      return write(async () => (await db().prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = ?, payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND agent_id = ? AND status = 'pending'`)
        .bind(reason, now, ownerId, agentId).run()).meta.changes);
    },
    /** 待ちが期限を過ぎた（数え方は waitingSinceOf）、閉じても続く人の on の Agent（知らせる相手。閉じている間は進まない人は、次に開いた時にまとめるので入れない）。 */
    async expiredAgents(waitingSince: number, limit: number, ownerId?: string): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId, 'a.owner_id');
      return read(async () => (await all(d.prepare(`SELECT ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')} FROM noah_standing_agents a
        WHERE a.closed_ok = 1 AND a.state = 'on'${s.sql} AND EXISTS (SELECT 1 FROM noah_standing_events e WHERE ${WAKING} AND ${waitingSinceOf('e.')} <= ?)
        ORDER BY a.owner_id, a.agent_id LIMIT ?`).bind(...s.args, waitingSince, limit))).map(agentOf), []);
    },
    /**
     * 期限を過ぎた事を知らせる「稼ぐ」の印の Agent（1 回に limit まで）。見るだけの合図（schedule）と手の結果だけが過ぎた物・本人が止めている物は入れない。
     * 開いている間だけ進む人と、確かめが要る状態の物も入れる。印の列がまだ無い時は空。
     */
    async expiredEarnAgents(waitingSince: number, limit: number, ownerId?: string): Promise<StandingAgentRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId, 'a.owner_id');
      try {
        return (await all(d.prepare(`SELECT ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')} FROM noah_standing_agents a
          WHERE a.purpose = 'earn' AND a.state <> 'paused'${s.sql} AND EXISTS (SELECT 1 FROM noah_standing_events e WHERE ${WAKING} AND e.source <> 'schedule' AND ${waitingSinceOf('e.')} <= ?)
          ORDER BY a.owner_id, a.agent_id LIMIT ?`).bind(...s.args, waitingSince, limit))).map(agentOf);
      } catch (error) { if (missing(error) || missingPurpose(error)) return []; throw error; }
    },
    /**
     * 待ちのまま期限を過ぎた出来事を skipped（expired）にする。期限の数え方は expiredAgents と同じ（waitingSinceOf。枠が戻るまで待たせた物を、始められる前に消さない）。返すのは、消した数。
     * exceptEarn は、「稼ぐ」の印の Agent の分を残す（まだ知らせていない物を、黙って消さない）。印の列がある時だけ渡す。except は、知らせを書けなかった Agent（その分だけを残す）。
     */
    async expirePending(waitingSince: number, now: number, which: { ownerId?: string; agentId?: string; exceptEarn?: boolean; except?: { ownerId: string; agentId: string }[] } = {}): Promise<number> {
      const o = scoped(which.ownerId), g = scoped(which.agentId, 'agent_id');
      if (!readDb()) return 0;
      const except = which.exceptEarn ? " AND NOT EXISTS (SELECT 1 FROM noah_standing_agents p WHERE p.owner_id = noah_standing_events.owner_id AND p.agent_id = noah_standing_events.agent_id AND p.purpose = 'earn')" : '';
      const kept = which.except?.length ? { sql: ` AND NOT EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value, '$.ownerId') = noah_standing_events.owner_id AND json_extract(j.value, '$.agentId') = noah_standing_events.agent_id)`, args: [JSON.stringify(which.except.map(({ ownerId, agentId }) => ({ ownerId, agentId })))] } : { sql: '', args: [] };
      return read(async () => Number((await db().prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'expired', payload_cipher = NULL, finished_at = ? WHERE status = 'pending' AND ${waitingSinceOf()} <= ?${o.sql}${g.sql}${except}${kept.sql}`)
        .bind(now, waitingSince, ...o.args, ...g.args, ...kept.args).run()).meta.changes), 0);
    },
    /** 1 つの Agent の、期限を過ぎた待ちを、知らせと同じまとまりで消す。起こす物が過ぎている時だけ知らせる（もう片付いていれば、何も書かない）。消した数を返す。 */
    async expireTold(waitingSince: number, now: number, notice: StandingNewMessage): Promise<number> {
      const key = [notice.ownerId, notice.agentId];
      return write(async () => {
        const [, gone] = await db().batch([
          db().prepare(insertMessageSql(false, false, ` AND EXISTS (SELECT 1 FROM noah_standing_events e WHERE e.owner_id = ? AND e.agent_id = ? AND e.status = 'pending' AND e.event_key NOT LIKE 'hand:%' AND ${waitingSinceOf('e.')} <= ?)`)).bind(...messageArgs(notice), ...key, waitingSince),
          db().prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'expired', payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND ${waitingSinceOf()} <= ?`).bind(now, ...key, waitingSince),
        ]);
        return Number(gone?.meta?.changes ?? 0);
      });
    },
    async events(ownerId: string, agentId: string): Promise<StandingEventRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${EVENT_COLUMNS} FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? ORDER BY created_at, id`).bind(ownerId, agentId))).map(eventOf), []);
    },
    // ---------------- 実行と「稼ぐ」の目的 ----------------
    // 実行を始めた時の目的の番号（その目的を置いた予定の番号）を、その実行が取った出来事の reason に残す。時刻では決めない。
    // 受付が分かるまでは、頭に ~ を付ける。受付が分かった時と、結果が返った時に外す。失敗した実行の reason は、理由の符号に変わる。「稼ぐ」の Agent の行だけに書く。
    async markRunGoal(runId: string, goal: string): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_standing_events SET reason = ? WHERE run_id = ? AND status = 'claimed'`).bind(goal, runId).run());
    },
    /** 今の実行の、目的の番号（~ が付いている時は、受け付けたかがまだ分からない）。目的の無い実行は null。 */
    async runGoal(runId: string): Promise<string | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => strOrNull((await d.prepare(`SELECT reason FROM noah_standing_events WHERE run_id = ? AND status = 'claimed' AND reason IS NOT NULL LIMIT 1`).bind(runId).first<Row>())?.reason), null);
    },
    /** その目的で始まった実行が、今動いているか、結果を返したか。 */
    async goalBegun(ownerId: string, agentId: string, goal: string): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!await d.prepare(`SELECT 1 FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND reason = ? AND status IN ('claimed', 'done') LIMIT 1`).bind(ownerId, agentId, goal).first(), false);
    },
    /** 本人の返事・本人の一言・手の結果・新着を最後に受け取った実行の後に、自分で置いた予定（follow_up）で動いた実行の数。exceptRunId の実行は数えない。 */
    async followUpRuns(ownerId: string, agentId: string, exceptRunId = ''): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare(`SELECT count(DISTINCT run_id) AS n FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND source = 'follow_up' AND run_id <> ? AND status IN ('claimed', 'done', 'failed', 'unknown')
        AND claimed_at > coalesce((SELECT max(f.claimed_at) FROM noah_standing_events f WHERE f.owner_id = ? AND f.agent_id = ? AND f.source NOT IN ('schedule', 'follow_up') AND f.status IN ('claimed', 'done', 'failed', 'unknown')), -1)`)
        .bind(ownerId, agentId, exceptRunId, ownerId, agentId).first<Row>())?.n ?? 0), 0);
    },
    /** 待ちの出来事のうち、いちばん早く始められる時刻。待ちが無い時は null。 */
    async pendingFrom(ownerId: string, agentId: string): Promise<number | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => numOrNull((await d.prepare(`SELECT min(not_before) AS at FROM noah_standing_events WHERE owner_id = ? AND agent_id = ? AND status = 'pending'`).bind(ownerId, agentId).first<Row>())?.at), null);
    },
    // ---------------- 予定 ----------------
    /** 時の来た予定。閉じても続く人の分を先にする（ほかの人の分は、本人が開いた時の「進めて」でも進む）。 */
    async dueTimers(now: number, limit: number, ownerId?: string): Promise<StandingTimerRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId);
      return read(async () => (await all(d.prepare(`SELECT ${TIMER_COLUMNS} FROM noah_standing_timers WHERE state = 'active' AND due_at <= ?${s.sql}
        ORDER BY coalesce((SELECT a.closed_ok FROM noah_standing_agents a WHERE a.owner_id = noah_standing_timers.owner_id AND a.agent_id = noah_standing_timers.agent_id), 0) DESC, due_at, id LIMIT ?`).bind(now, ...s.args, limit))).map(timerOf), []);
    },
    /** 予定を進める（revision を見て書く）。 */
    async advanceTimer(id: string, revision: number, patch: { dueAt: number; state: 'active' | 'done' }, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_timers SET due_at = ?, state = ?, fired_count = fired_count + 1, updated_at = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND state = 'active'`)
        .bind(patch.dueAt, patch.state, now, id, revision).run()));
    },
    async timer(ownerId: string, id: string): Promise<StandingTimerRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${TIMER_COLUMNS} FROM noah_standing_timers WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? timerOf(row) : null; }, null);
    },
    /** 本人が決めた予定（done でない物）。 */
    async ownerSchedule(ownerId: string, agentId: string): Promise<StandingTimerRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${TIMER_COLUMNS} FROM noah_standing_timers WHERE owner_id = ? AND agent_id = ? AND kind = 'schedule' AND set_by = 'owner' AND state <> 'done' ORDER BY created_at DESC LIMIT 1`).bind(ownerId, agentId).first<Row>(); return row ? timerOf(row) : null; }, null);
    },
    /** 本人が決めた予定の、いちばん新しい物（終わった物も。やめた Agent の、前の依頼を読む時）。 */
    async lastOwnerSchedule(ownerId: string, agentId: string): Promise<StandingTimerRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${TIMER_COLUMNS} FROM noah_standing_timers WHERE owner_id = ? AND agent_id = ? AND kind = 'schedule' AND set_by = 'owner' ORDER BY state = 'done', created_at DESC, updated_at DESC LIMIT 1`).bind(ownerId, agentId).first<Row>(); return row ? timerOf(row) : null; }, null);
    },
    /** 本人が決めた予定を置く（今のは done にしてから新しく作る）。 */
    async replaceOwnerSchedule(input: { id: string; ownerId: string; agentId: string; dueAt: number; everyMs: number; untilAt: number | null; requestCipher: string; now: number }): Promise<void> {
      await write(async () => {
        const d = db();
        await d.batch([
          d.prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND kind = 'schedule' AND set_by = 'owner' AND state <> 'done'`).bind(input.now, input.ownerId, input.agentId),
          d.prepare(`INSERT INTO noah_standing_timers (id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, created_at, updated_at) VALUES (?, ?, ?, 'schedule', 'owner', ?, ?, ?, '', ?, 'active', ?, ?)`)
            .bind(input.id, input.ownerId, input.agentId, input.dueAt, input.everyMs, input.untilAt, input.requestCipher, input.now, input.now),
        ]);
      });
    },
    /**
     * 本人が決めた予定を、読んだ時のままの時だけ置き換える（「稼ぐ」の目的を置く・替える時）。expected は、読んだ時の予定の番号（無かった時は null）。
     * 2 つの画面が同時に押した時・その間に本人が変えた時・やめた時は、何も変えずに false。生きている予定は 1 つ（一意の索引）なので、
     * 新しい行を終わった形で入れてから、前の予定を終え、入れた行を動かす（1 つのまとまり）。
     */
    async swapOwnerSchedule(input: { button?: true; id: string; ownerId: string; agentId: string; dueAt: number; everyMs: number; untilAt: number | null; requestCipher: string; now: number }, expected: string | null): Promise<boolean> {
      return write(async () => {
        const d = db(), key = [input.ownerId, input.agentId], live = `owner_id = ? AND agent_id = ? AND kind = 'schedule' AND set_by = 'owner' AND state <> 'done'`;
        const placed = 'EXISTS (SELECT 1 FROM noah_standing_timers n WHERE n.id = ?)';
        const [inserted] = await d.batch([
          d.prepare(`INSERT INTO noah_standing_timers (id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, created_at, updated_at)
            SELECT ?, ?, ?, 'schedule', 'owner', ?, ?, ?, ${input.button ? "'earn-button'" : "''"}, ?, 'done', ?, ? WHERE (SELECT o.id FROM noah_standing_timers o WHERE ${live}) IS ?`)
            .bind(input.id, ...key, input.dueAt, input.everyMs, input.untilAt, input.requestCipher, input.now, input.now, ...key, expected),
          d.prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE ${live} AND ${placed}`).bind(input.now, ...key, input.id),
          d.prepare(`UPDATE noah_standing_timers SET state = 'active' WHERE id = ?`).bind(input.id),
        ]);
        return changed(inserted);
      });
    },
    /** Agent が置いた、動いている予定。 */
    async followUps(ownerId: string, agentId?: string): Promise<StandingTimerRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(agentId, 'agent_id');
      return read(async () => (await all(d.prepare(`SELECT ${TIMER_COLUMNS} FROM noah_standing_timers WHERE owner_id = ? AND set_by = 'agent' AND state = 'active'${s.sql} ORDER BY due_at, id`).bind(ownerId, ...s.args))).map(timerOf), []);
    },
    /** Agent が置いた予定を取り消す（本人の操作。revision を比べる）。 */
    async cancelFollowUp(ownerId: string, id: string, revision: number, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND revision = ? AND set_by = 'agent' AND state <> 'done'`)
        .bind(now, ownerId, id, revision).run()));
    },
    /** やめた: その Agent の予定を全部 done にする。 */
    async endTimers(ownerId: string, agentId: string, now: number): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND state <> 'done'`).bind(now, ownerId, agentId).run());
    },
    // ---------------- 記憶 ----------------
    async memory(ownerId: string, agentId: string): Promise<StandingMemoryRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${MEMORY_COLUMNS} FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ? ORDER BY updated_at, path`).bind(ownerId, agentId))).map(memoryOf), []);
    },
    async memoryOne(ownerId: string, agentId: string, path: string): Promise<StandingMemoryRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${MEMORY_COLUMNS} FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ? AND path = ?`).bind(ownerId, agentId, path).first<Row>(); return row ? memoryOf(row) : null; }, null);
    },
    /** 本人か Noah が書く（数の上限を守る。今ある path の書き換えはする）。 */
    async putMemory(input: { ownerId: string; agentId: string; path: string; cipher: string; bytes: number; writtenBy: 'owner' | 'system'; maxFiles: number; now: number }): Promise<boolean> {
      return write(async () => changed(await db().prepare(`INSERT INTO noah_standing_memory (owner_id, agent_id, path, body_cipher, bytes, written_by, confirmed, run_id, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, 1, NULL, ? WHERE (SELECT count(*) FROM noah_standing_memory m WHERE m.owner_id = ? AND m.agent_id = ?) < ?
          OR EXISTS (SELECT 1 FROM noah_standing_memory m WHERE m.owner_id = ? AND m.agent_id = ? AND m.path = ?)
        ON CONFLICT(owner_id, agent_id, path) DO UPDATE SET body_cipher = excluded.body_cipher, bytes = excluded.bytes, written_by = excluded.written_by, confirmed = 1, run_id = NULL, updated_at = excluded.updated_at, revision = noah_standing_memory.revision + 1`)
        .bind(input.ownerId, input.agentId, input.path, input.cipher, input.bytes, input.writtenBy, input.now, input.ownerId, input.agentId, input.maxFiles, input.ownerId, input.agentId, input.path).run()));
    },
    async deleteMemory(ownerId: string, agentId: string, path?: string): Promise<number> {
      return write(async () => (await (path === undefined
        ? db().prepare('DELETE FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ?').bind(ownerId, agentId)
        : db().prepare('DELETE FROM noah_standing_memory WHERE owner_id = ? AND agent_id = ? AND path = ?').bind(ownerId, agentId, path)).run()).meta.changes);
    },
    async confirmNote(ownerId: string, agentId: string, path: string, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_memory SET confirmed = 1, updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND path = ? AND path LIKE 'notes/%'`)
        .bind(now, ownerId, agentId, path).run()));
    },
    // ---------------- 知らせ ----------------
    /** 1 行足す（同じ dedupe_key は 1 行）。足した時 true。 */
    async insertMessage(message: StandingNewMessage): Promise<boolean> {
      return write(async () => changed(await db().prepare(insertMessageSql(false, false)).bind(...messageArgs(message)).run()));
    },
    async messages(ownerId: string, limit: number, agentId?: string): Promise<StandingMessageRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(agentId, 'agent_id');
      return read(async () => (await all(d.prepare(`SELECT ${MESSAGE_COLUMNS} FROM noah_standing_messages WHERE owner_id = ?${s.sql} ORDER BY created_at DESC, id DESC LIMIT ?`).bind(ownerId, ...s.args, limit))).map(messageOf), []);
    },
    async message(ownerId: string, id: string): Promise<StandingMessageRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${MESSAGE_COLUMNS} FROM noah_standing_messages WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? messageOf(row) : null; }, null);
    },
    /** その Agent の、いちばん新しい report の本文の SHA-256。 */
    async lastReportSha(ownerId: string, agentId: string): Promise<string | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => strOrNull((await d.prepare(`SELECT body_sha256 FROM noah_standing_messages WHERE owner_id = ? AND agent_id = ? AND kind = 'report' ORDER BY created_at DESC, id DESC LIMIT 1`).bind(ownerId, agentId).first<Row>())?.body_sha256), null);
    },
    /** 答えがあり、まだどの実行も読み終えていない ask（答えた順）。 */
    async openAnswers(ownerId: string, agentId: string): Promise<StandingMessageRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${MESSAGE_COLUMNS} FROM noah_standing_messages WHERE owner_id = ? AND agent_id = ? AND kind = 'ask' AND state = 'answered' AND used_run_id IS NULL ORDER BY answered_at, id`).bind(ownerId, agentId))).map(messageOf), []);
    },
    /** 答える（revision を比べる。期限の前で、まだ答えていない時だけ）。 */
    async answerAsk(ownerId: string, id: string, revision: number, answerCipher: string, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_messages SET state = 'answered', answer_cipher = ?, answered_at = ?, revision = revision + 1
        WHERE owner_id = ? AND id = ? AND revision = ? AND kind = 'ask' AND state IN ('new', 'read') AND ask_expires_at > ?`)
        .bind(answerCipher, now, ownerId, id, revision, now).run()));
    },
    /** 読んだ: その Agent の new の report・notice を read に。開いた時刻を今にし、知らせの間隔を day に戻す。 */
    async markRead(ownerId: string, agentId: string, now: number): Promise<number> {
      return write(async () => {
        const d = db();
        const [read] = await d.batch([
          d.prepare(`UPDATE noah_standing_messages SET state = 'read', read_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND state = 'new' AND kind IN ('report', 'notice')`).bind(now, ownerId, agentId),
          d.prepare("UPDATE noah_standing_agents SET last_opened_at = ?, digest = 'day' WHERE owner_id = ? AND agent_id = ?").bind(now, ownerId, agentId),
        ]);
        return Number(read?.meta?.changes ?? 0);
      });
    },
    async unread(ownerId: string): Promise<Record<string, number>> {
      const d = readDb(); if (!d) return {};
      return read(async () => Object.fromEntries((await all(d.prepare(`SELECT agent_id, count(*) AS n FROM noah_standing_messages WHERE owner_id = ? AND state = 'new' GROUP BY agent_id`).bind(ownerId))).map((r) => [str(r.agent_id), Number(r.n)])), {});
    },
    /** 鳴らす時の来た知らせ。 */
    async duePushes(now: number, limit: number, ownerId?: string): Promise<StandingMessageRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId);
      return read(async () => (await all(d.prepare(`SELECT ${MESSAGE_COLUMNS} FROM noah_standing_messages WHERE push = 'pending' AND push_after <= ?${s.sql} ORDER BY push_after, created_at, id LIMIT ?`).bind(now, ...s.args, limit))).map(messageOf), []);
    },
    /** pending の時だけ、push を変える（鳴らす前に sent を取る。結果が分からない通知を送り直さない）。 */
    async setPush(id: string, from: NoahStandingPush, to: NoahStandingPush): Promise<boolean> {
      return write(async () => changed(await db().prepare('UPDATE noah_standing_messages SET push = ? WHERE id = ? AND push = ?').bind(to, id, from).run()));
    },
    /** 鳴らした report の数（since 以後に鳴らしてよくなった物）。agentId を省くと本人の全部。 */
    async sentReports(ownerId: string, since: number, agentId?: string): Promise<number> {
      const d = readDb(); if (!d) return 0;
      const s = scoped(agentId, 'agent_id');
      return read(async () => Number((await d.prepare(`SELECT count(*) AS n FROM noah_standing_messages WHERE owner_id = ? AND kind = 'report' AND push = 'sent' AND push_after >= ?${s.sql}`).bind(ownerId, since, ...s.args).first<Row>())?.n ?? 0), 0);
    },
    /** 同じ符号の知らせを、since より後にもう鳴らしたか。 */
    async rangNotice(ownerId: string, agentId: string, code: string, since: number): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!(await d.prepare(`SELECT 1 FROM noah_standing_messages WHERE owner_id = ? AND agent_id = ? AND kind = 'notice' AND code = ? AND push = 'sent' AND created_at > ? LIMIT 1`).bind(ownerId, agentId, code, since).first()), false);
    },
    /** 期限の過ぎた ask。 */
    async expiredAsks(now: number, ownerId?: string): Promise<StandingMessageRow[]> {
      const d = readDb(); if (!d) return [];
      const s = scoped(ownerId);
      return read(async () => (await all(d.prepare(`SELECT ${MESSAGE_COLUMNS} FROM noah_standing_messages WHERE kind = 'ask' AND state IN ('new', 'read') AND ask_expires_at <= ?${s.sql} ORDER BY ask_expires_at LIMIT 100`).bind(now, ...s.args))).map(messageOf), []);
    },
    async expireAsk(id: string, revision: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_standing_messages SET state = 'expired', push = CASE WHEN push = 'pending' THEN 'none' ELSE push END, revision = revision + 1 WHERE id = ? AND revision = ? AND state IN ('new', 'read')`).bind(id, revision).run()));
    },
    // ---------------- 成果を書く・失敗を書く ----------------
    /**
     * 返ってきた成果を 1 つのまとまり（batch）で書く。どの文も「その実行の印が、まだ付いている」時だけ書き、最後の文で印を外す。
     * 同じ実行を 2 回受けても、2 回目は何も変えない。書いた時 true。
     */
    async settleReturned(input: StandingSettleInput): Promise<boolean> {
      return write(async () => {
        const d = db(), g = [input.ownerId, input.agentId, input.runId];
        const statements: D1PreparedStatement[] = [];
        for (const m of input.memory) {
          statements.push(d.prepare(`INSERT INTO noah_standing_memory (owner_id, agent_id, path, body_cipher, bytes, written_by, confirmed, run_id, updated_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${GUARD}
              AND ((SELECT count(*) FROM noah_standing_memory m WHERE m.owner_id = ? AND m.agent_id = ?) < ? OR EXISTS (SELECT 1 FROM noah_standing_memory m WHERE m.owner_id = ? AND m.agent_id = ? AND m.path = ?))
            ON CONFLICT(owner_id, agent_id, path) DO UPDATE SET body_cipher = excluded.body_cipher, bytes = excluded.bytes, written_by = excluded.written_by, confirmed = excluded.confirmed,
              run_id = excluded.run_id, updated_at = excluded.updated_at, revision = noah_standing_memory.revision + 1`)
            .bind(input.ownerId, input.agentId, m.path, m.cipher, m.bytes, m.writtenBy, m.confirmed ? 1 : 0, input.runId, input.now, ...g, input.ownerId, input.agentId, input.memoryFiles, input.ownerId, input.agentId, m.path));
        }
        if (input.followUp) {
          statements.push(d.prepare(`INSERT INTO noah_standing_timers (id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, created_run_id, created_at, updated_at)
            SELECT ?, ?, ?, 'follow_up', 'agent', ?, 0, NULL, ?, NULL, 'active', ?, ?, ? WHERE ${GUARD}
              AND (SELECT count(*) FROM noah_standing_timers t WHERE t.owner_id = ? AND t.agent_id = ? AND t.set_by = 'agent' AND t.state = 'active') < ?
            ON CONFLICT DO NOTHING`)
            .bind(input.followUp.id, input.ownerId, input.agentId, input.followUp.dueAt, input.followUp.note, input.runId, input.now, input.now, ...g, input.ownerId, input.agentId, input.followUp.max));
        }
        if (input.ask) statements.push(d.prepare(insertMessageSql(true, true)).bind(...messageArgs(input.ask), ...g, input.ownerId, input.agentId));
        if (input.report) statements.push(d.prepare(insertMessageSql(true, false)).bind(...messageArgs(input.report), ...g));
        statements.push(d.prepare(`UPDATE noah_standing_messages SET used_run_id = ? WHERE owner_id = ? AND agent_id = ? AND kind = 'ask' AND state = 'answered' AND used_run_id IS NULL AND answered_at <= ? AND ${GUARD}`)
          .bind(input.runId, input.ownerId, input.agentId, input.answersBefore, ...g));
        statements.push(d.prepare(`UPDATE noah_standing_events SET status = 'done', payload_cipher = NULL, finished_at = ? WHERE run_id = ? AND status = 'claimed' AND ${GUARD}`).bind(input.now, input.runId, ...g));
        statements.push(d.prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, fail_streak = 0, last_run_at = ?, updated_at = ?, ${BUMP_ON} WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`)
          .bind(input.now, input.now, ...g));
        const results = await d.batch(statements);
        return changed(results[results.length - 1]);
      });
    },
    /** 失敗・分からない: 出来事を終え、失敗の数を 1 足し、印を外す（1 つのまとまり）。書いた時 true。lost は、「稼ぐ」の印の Agent かもしれない時だけ渡す（印の列がまだ無い時は、渡さない時と同じ）。 */
    async failRun(ownerId: string, agentId: string, runId: string, status: 'failed' | 'unknown', now: number, lost?: StandingLostNotice): Promise<boolean> {
      const d = db(), g = [ownerId, agentId, runId];
      const run = async (told: StandingLostNotice | undefined) => {
        const results = await d.batch([
          d.prepare(`UPDATE noah_standing_events SET status = ?, reason = ?, payload_cipher = NULL, finished_at = ? WHERE run_id = ? AND status = 'claimed' AND ${GUARD}`).bind(status, status === 'unknown' ? 'unknown-run' : 'run-failed', now, runId, ...g),
          ...(told ? lostNotices(d, g, told) : []),
          d.prepare(`UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL, fail_streak = fail_streak + 1, updated_at = ?, ${BUMP_ON} WHERE owner_id = ? AND agent_id = ? AND running_run_id = ?`).bind(now, ...g),
          ...(told ? [lostPause(d, g, told.limit, now)] : []),
        ]);
        return changed(results[told ? results.length - 2 : results.length - 1]);
      };
      return write(async () => {
        try { return await run(lost); } catch (error) { if (lost && missingPurpose(error)) return run(undefined); throw error; }
      });
    },
    // ---------------- 「稼ぐ」の印（W-eve-earn-phrase-3。drizzle/0142_noah_standing_purpose.sql） ----------------
    // 印の列 purpose を読み書きするのは、この 4 つと、dropEarn（印の行だと分かった後だけ渡す）。上の関数は、この列を読まない（列がまだ無い本番でも、今までと同じに動く）。
    /** 印の列があるか。表か列がまだ無い時は false。 */
    async purposeReady(): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      try { await d.prepare(`SELECT ${AGENT_COLUMNS}, purpose FROM noah_standing_agents LIMIT 1`).first(); return true; }
      catch (error) { if (missing(error) || missingPurpose(error)) return false; throw error; }
    },
    /**
     * 本人の、「稼ぐ」の印の Agent（1 人に 1 つ。一意の索引 noah_standing_agents_earn）。無い時と、列が無い時は null。
     * agentId（「稼ぐ」の Agent の、決まった番号）を渡すと、印の Agent が無い時に、その番号の行も読む。その時は own が真
     * （本人が、「続けて任せる」の画面から、自分の依頼で任せた物。本人の依頼・回数・止めた事を、「稼ぎたい」の側が変えない）。
     */
    async earnAgent(ownerId: string, agentId?: string): Promise<(StandingAgentRow & { own: boolean; button?: true }) | null> {
      const d = readDb(); if (!d) return null;
      try {
        const row = await d.prepare(`SELECT ${AGENT_COLUMNS}, purpose,
          EXISTS (SELECT 1 FROM noah_standing_timers t WHERE t.owner_id = a.owner_id AND t.agent_id = a.agent_id
            AND t.kind = 'schedule' AND t.set_by = 'owner' AND t.note = 'earn-button') AS button
          FROM noah_standing_agents a WHERE owner_id = ? AND (purpose = 'earn' OR agent_id = ?) ORDER BY purpose IS NULL LIMIT 1`).bind(ownerId, agentId ?? '').first<Row>();
        return row ? { ...agentOf(row), own: row.purpose !== 'earn', ...(row.button && row.purpose === 'earn' ? { button: true as const } : {}) } : null;
      } catch (error) { if (missing(error) || missingPurpose(error)) return null; throw error; }
    },
    /**
     * 「稼ぐ」の印を付けて on にする（1 つの文）。
     * enabled: 作った。または、reopen の時に、止まっていた同じ Agent を on に戻した（回数は残す）。on: もう「稼ぐ」の印で on だった。
     * goal は、置く目的（予定の行）。印と同じまとまり（batch）で置くので、目的の無いまま on の行は、ほかの送信から見えない。予定がもうあれば置かない。
     * reopen は、本人が「また始める」を押した時だけ渡す（revision は、押した時に画面が見ていた版。eventKey は、その押しの出来事の番号）。
     * event は、その押しの出来事。行を開ける文と同じまとまりで入れるので、行だけ開いて出来事が無い（押した事が消える）場面が無い。
     * 行がその版のままで、その番号の出来事がまだ無い時だけ開ける。その間に本人が止めた・やめた物と、もう受け取った押しでは、行も予定も変えない。
     * goal と reopen がある時は、止まっている行の、今ある予定と待ちの予定の合図を、先に片付ける（本人の別の依頼・読めない目的を、稼ぐ目的に替える）。
     * paused: 止まっている（reopen を渡さない時と、開けてよい版でない時）。other: 本人が、自分の依頼で動かしている。
     * crowded: 続けて任せられる人の数（maxOwners）がいっぱい（enableAgent と同じ数え方。もう任せている人は、いつも入る。省いた時は数えない）。この 4 つの時は、行も予定も、何も変えない。
     * taken: その本人に、ほかの「稼ぐ」の Agent がもうある（一意の索引に当たった）。誤りにしない。呼ぶ側は earnAgent で、今ある物を使う。
     */
    async enableEarnAgent(input: { ownerId: string; agentId: string; connectionId: string; profileDigest: string; agentRevision: number; timeZone: string; dailyRuns: number; now: number; maxOwners?: number; reopen?: { revision: number; eventKey: string; event?: { id: string; payloadCipher: string } } | null; goal?: { button?: true; id: string; dueAt: number; everyMs: number; untilAt: number | null; requestCipher: string } | null }): Promise<'enabled' | 'on' | 'paused' | 'other' | 'crowded' | 'taken'> {
      try {
        const d = db(), key = [input.ownerId, input.agentId], goal = input.goal, reopen = input.reopen ?? null, statements: D1PreparedStatement[] = [];
        const seat = [input.maxOwners ?? null, input.ownerId, input.ownerId, input.maxOwners ?? null]; // enableAgent と同じ守り。片付ける文にも掛ける（入れない時に、予定だけが消えないように）。
        const fresh = 'NOT EXISTS (SELECT 1 FROM noah_standing_events k WHERE k.owner_id = ? AND k.agent_id = ? AND k.event_key = ?)';
        if (goal && reopen) {
          const halted = `EXISTS (SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.state <> 'on' AND a.revision = ?) AND ${fresh} AND (? IS NULL OR ${SEAT})`;
          const haltedArgs = [...key, reopen.revision, ...key, reopen.eventKey, ...seat];
          statements.push(d.prepare(`UPDATE noah_standing_timers SET state = 'done', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND agent_id = ? AND state <> 'done' AND ${halted}`).bind(input.now, ...key, ...haltedArgs));
          statements.push(d.prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = 'replaced', payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND source IN ('schedule', 'follow_up') AND ${halted}`).bind(input.now, ...key, ...haltedArgs));
        }
        const mark = statements.push(d.prepare(`INSERT INTO noah_standing_agents (owner_id, agent_id, state, reason, connection_id, profile_digest, agent_revision, time_zone, daily_runs, last_opened_at, approved_at, created_at, updated_at, revision, purpose)
          SELECT ?, ?, 'on', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'earn' WHERE ? IS NULL OR ${SEAT}
          ON CONFLICT(owner_id, agent_id) DO UPDATE SET purpose = 'earn', state = 'on', reason = NULL, connection_id = excluded.connection_id, profile_digest = excluded.profile_digest,
            agent_revision = excluded.agent_revision, time_zone = excluded.time_zone, daily_runs = excluded.daily_runs, fail_streak = 0,
            last_opened_at = excluded.last_opened_at, digest = 'day', approved_at = excluded.approved_at, updated_at = excluded.updated_at, revision = noah_standing_agents.revision + 1
          WHERE noah_standing_agents.state <> 'on' AND noah_standing_agents.revision = ? AND ${fresh}`)
          .bind(input.ownerId, input.agentId, input.connectionId, input.profileDigest, input.agentRevision, input.timeZone, input.dailyRuns, input.now, input.now, input.now, input.now, ...seat, reopen?.revision ?? -1, ...key, reopen?.eventKey ?? '')) - 1;
        // 上の文が、この押しで行を開けた時だけ入る（開けると、版が 1 つ進む）。
        if (reopen?.event) {
          statements.push(d.prepare(`INSERT INTO noah_standing_events (id, owner_id, agent_id, source, event_key, payload_cipher, status, attempts, not_before, created_at)
            SELECT ?, ?, ?, 'owner_message', ?, ?, 'pending', 0, 0, ?
            WHERE EXISTS (SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.state = 'on' AND a.purpose = 'earn' AND a.revision = ?)
            ON CONFLICT(owner_id, agent_id, event_key) DO NOTHING`)
            .bind(reopen.event.id, ...key, reopen.eventKey, reopen.event.payloadCipher, input.now, ...key, reopen.revision + 1));
        }
        if (goal) {
          statements.push(d.prepare(`INSERT INTO noah_standing_timers (id, owner_id, agent_id, kind, set_by, due_at, every_ms, until_at, note, request_cipher, state, created_at, updated_at)
            SELECT ?, ?, ?, 'schedule', 'owner', ?, ?, ?, ${goal.button ? "'earn-button'" : "''"}, ?, 'active', ?, ?
            WHERE EXISTS (SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ? AND a.agent_id = ? AND a.state = 'on' AND a.purpose = 'earn')
              AND NOT EXISTS (SELECT 1 FROM noah_standing_timers o WHERE o.owner_id = ? AND o.agent_id = ? AND o.kind = 'schedule' AND o.set_by = 'owner' AND o.state <> 'done')`)
            .bind(goal.id, ...key, goal.dueAt, goal.everyMs, goal.untilAt, goal.requestCipher, input.now, input.now, ...key, ...key));
        }
        if (changed((await d.batch(statements))[mark])) return 'enabled';
        const row = await api.earnAgent(input.ownerId, input.agentId);
        if (row && row.agentId !== input.agentId) return 'taken';
        if (!row || (reopen && row.state !== 'on' && row.revision === reopen.revision && input.maxOwners !== undefined && !await api.seat(input.ownerId, input.maxOwners))) return 'crowded';
        return row.state !== 'on' ? 'paused' : row.own ? 'other' : 'on';
      } catch (error) {
        if (error instanceof Error && /UNIQUE constraint failed/u.test(error.message)) return 'taken';
        if (missing(error) || missingPurpose(error)) throw new NoahStandingUnavailable();
        throw error;
      }
    },
    /** 待ちの予定の合図だけを skipped にする（目的を替えた時に、前の目的の依頼で動かさない）。本人の伝言・返事・届いた物は、そのまま残す。 */
    async skipPendingSchedule(ownerId: string, agentId: string, reason: string, now: number): Promise<number> {
      return write(async () => (await db().prepare(`UPDATE noah_standing_events SET status = 'skipped', reason = ?, payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND agent_id = ? AND status = 'pending' AND source = 'schedule'`)
        .bind(reason, now, ownerId, agentId).run()).meta.changes);
    },
  };
  return api;
}
