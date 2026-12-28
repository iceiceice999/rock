/**
 * 稼ぐ設計図の回の保存（作業票 415 束1）。
 *
 * 回の本文は payload_cipher の中だけに置く。ここで扱う平文は、回を
 * 探すための id/状態、工程 id、状態遷移の理由だけで、本人情報や秘密値は
 * 受け取らない。claim/mark/save は revision と lease の CAS で、同じ工程を
 * 二重に呼ぶ道を閉じる。
 */

export type EveEarnState = 'running' | 'owner' | 'preparing' | 'finished' | 'stopped';
export type EveEarnRow = {
  id: string;
  ownerId: string;
  agentId: string;
  blueprintId: string;
  combinationVersion: number;
  state: EveEarnState;
  nextAt: number;
  leaseUntil: number | null;
  revision: number;
  payloadCipher: string;
  createdAt: number;
  updatedAt: number;
  inFlight: string | null;
};

export type EveEarnSave = {
  state: EveEarnState;
  nextAt: number;
  payloadCipher: string;
  now: number;
  event: 'advanced' | 'owner' | 'stopped' | 'preparing' | 'submitted' | 'finished';
  stepId: string | null;
  reason: string;
};

type Row = Record<string, unknown>;
const RUN_COLUMNS = 'id, owner_id, agent_id, blueprint_id, combination_version, state, next_at, lease_until, revision, payload_cipher, created_at, updated_at, in_flight';
const str = (value: unknown) => typeof value === 'string' ? value : '';
const nullableStr = (value: unknown) => typeof value === 'string' ? value : null;
const changes = (value: { meta?: { changes?: number } } | undefined) => Number(value?.meta?.changes ?? 0);
const rowOf = (row: Row): EveEarnRow => ({
  id: str(row.id), ownerId: str(row.owner_id), agentId: str(row.agent_id), blueprintId: str(row.blueprint_id),
  combinationVersion: Number(row.combination_version), state: str(row.state) as EveEarnState,
  nextAt: Number(row.next_at), leaseUntil: row.lease_until === null || row.lease_until === undefined ? null : Number(row.lease_until),
  revision: Number(row.revision), payloadCipher: str(row.payload_cipher), createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at), inFlight: nullableStr(row.in_flight),
});
const eventId = (runId: string, revision: number) => `${runId}:${revision}`;
const terminal = (state: EveEarnState) => state === 'finished' || state === 'stopped';

export function createEveEarnStore(db: D1Database, standingRevision?: number) {
  // 回だけを直接操作できないよう、常に現在の「稼ぐ」Agentに結び付ける。
  // standingRevision がある本番経路では、合図を取った直後の版にも限定する。
  const standingGuard = (runAlias = '') => {
    const owner = runAlias ? `${runAlias}.owner_id` : '?';
    const agent = runAlias ? `${runAlias}.agent_id` : '?';
    return ` AND EXISTS (
      SELECT 1 FROM noah_standing_agents a WHERE a.owner_id = ${owner} AND a.agent_id = ${agent}
      AND a.purpose = 'earn' AND a.state = 'on'${standingRevision === undefined ? '' : ' AND a.revision = ?'})`;
  };
  const guard = standingGuard();
  const proof = (ownerId: string, agentId: string) => [ownerId, agentId, ...(standingRevision === undefined ? [] : [standingRevision])];
  const all = async (statement: D1PreparedStatement) => (await statement.all<Row>()).results ?? [];
  return {
    /**
     * 同じ人・設計図の生きた回と、本人の3回上限を、INSERTの条件で同時に守る。
     * 考えた商売（invent:）だけは、順番を待つ 4 つ目として 1 つ置ける。動くのは 3 つまで（lib/eve-earn-invent.ts の eveInventWaiting）。
     */
    async create(row: EveEarnRow): Promise<boolean> {
      if (terminal(row.state)) return false;
      const invented = row.blueprintId.startsWith('invent:');
      const inserted = db.prepare(`INSERT INTO noah_standing_blueprint_runs
        (id, owner_id, agent_id, blueprint_id, combination_version, state, next_at, lease_until, revision, payload_cipher, created_at, updated_at, in_flight, pending_notice_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL
        WHERE (SELECT COUNT(*) FROM noah_standing_blueprint_runs WHERE owner_id = ? AND state NOT IN ('finished', 'stopped')) < ${invented ? `4
          AND NOT EXISTS (SELECT 1 FROM noah_standing_blueprint_runs WHERE owner_id = ? AND blueprint_id LIKE 'invent:%' AND state NOT IN ('finished', 'stopped'))` : '3'}${guard}
        ON CONFLICT DO NOTHING`).bind(
        row.id, row.ownerId, row.agentId, row.blueprintId, row.combinationVersion, row.state, row.nextAt, row.leaseUntil,
        row.revision, row.payloadCipher, row.createdAt, row.updatedAt, row.inFlight, row.ownerId, ...(invented ? [row.ownerId] : []), ...proof(row.ownerId, row.agentId),
      );
      const event = db.prepare(`INSERT INTO noah_standing_blueprint_events
        (id, run_id, owner_id, agent_id, revision, event, step_id, reason, created_at)
        SELECT ?, id, owner_id, agent_id, revision, 'started', NULL, 'created', created_at
        FROM noah_standing_blueprint_runs WHERE id = ? AND revision = ?${guard}
        ON CONFLICT DO NOTHING`).bind(eventId(row.id, row.revision), row.id, row.revision, ...proof(row.ownerId, row.agentId));
      const [result] = await db.batch([inserted, event]);
      return changes(result) > 0;
    },

    /** 終了済みの回も含め、本人と「稼ぐ」Agentの履歴を返す。 */
    async list(ownerId: string, agentId: string): Promise<EveEarnRow[]> {
      return (await all(db.prepare(`SELECT ${RUN_COLUMNS} FROM noah_standing_blueprint_runs
        WHERE owner_id = ? AND agent_id = ? ORDER BY created_at, id`).bind(ownerId, agentId))).map(rowOf);
    },

    /** lease期限切れまたは未取得の行だけを、版CASで取得する。owner回答時も next_at はここで見ない。 */
    async claim(row: EveEarnRow, now: number, leaseUntil: number): Promise<EveEarnRow | null> {
      if (terminal(row.state) || row.revision < 1 || !Number.isSafeInteger(leaseUntil) || leaseUntil <= now) return null;
      const result = await db.prepare(`UPDATE noah_standing_blueprint_runs SET lease_until = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ?
          AND (lease_until IS NULL OR lease_until <= ?) AND state NOT IN ('finished', 'stopped')${guard}`)
        .bind(leaseUntil, now, row.id, row.ownerId, row.agentId, row.revision, now, ...proof(row.ownerId, row.agentId)).run();
      return changes(result) ? { ...row, leaseUntil, revision: row.revision + 1, updatedAt: now } : null;
    },

    /** 部品を呼ぶ直前の印。lease下で in_flight だけを書き、revisionは変えない。 */
    async mark(row: EveEarnRow, stepId: string, now: number): Promise<boolean> {
      if (!stepId || !row.leaseUntil || row.leaseUntil <= now || terminal(row.state)) return false;
      const result = await db.prepare(`UPDATE noah_standing_blueprint_runs SET in_flight = ?, updated_at = ?
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND lease_until = ?
          AND lease_until > ? AND in_flight IS NULL AND state NOT IN ('finished', 'stopped')${guard}`)
        .bind(stepId, now, row.id, row.ownerId, row.agentId, row.revision, row.leaseUntil, now, ...proof(row.ownerId, row.agentId)).run();
      return changes(result) > 0;
    },

    /** 呼ぶ前に中止できた時だけ。停止後でも、自分が取った版・期限・工程の印だけを外す。 */
    async releaseUnsent(row: EveEarnRow, stepId: string, now: number): Promise<boolean> {
      if (!row.leaseUntil || row.inFlight || !stepId || terminal(row.state)) return false;
      const result = await db.prepare(`UPDATE noah_standing_blueprint_runs
        SET in_flight = NULL, lease_until = NULL, revision = revision + 1, updated_at = ?
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND lease_until = ?
          AND in_flight = ? AND state NOT IN ('finished', 'stopped')`)
        .bind(now, row.id, row.ownerId, row.agentId, row.revision, row.leaseUntil, stepId).run();
      return changes(result) > 0;
    },

    /** lease+版CASで回と出来事を1つのbatchに保存し、lease/inFlightを解放する。 */
    async save(row: EveEarnRow, input: EveEarnSave): Promise<boolean> {
      if (!row.leaseUntil || row.leaseUntil <= input.now || terminal(row.state)) return false;
      const nextRevision = row.revision + 1;
      const updated = db.prepare(`UPDATE noah_standing_blueprint_runs SET state = ?, next_at = ?, lease_until = NULL,
          revision = ?, payload_cipher = ?, updated_at = ?, in_flight = NULL,
          pending_notice_at = CASE WHEN ? = 'owner' THEN ? ELSE pending_notice_at END
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND lease_until = ?
          AND lease_until > ? AND state NOT IN ('finished', 'stopped')${guard}`)
        .bind(input.state, input.nextAt, nextRevision, input.payloadCipher, input.now, input.event, input.now,
          row.id, row.ownerId, row.agentId, row.revision, row.leaseUntil, input.now, ...proof(row.ownerId, row.agentId));
      const event = db.prepare(`INSERT INTO noah_standing_blueprint_events
          (id, run_id, owner_id, agent_id, revision, event, step_id, reason, created_at)
        SELECT ?, id, owner_id, agent_id, revision, ?, ?, ?, ?
        FROM noah_standing_blueprint_runs
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND lease_until IS NULL${guard}
        ON CONFLICT DO NOTHING`)
        .bind(eventId(row.id, nextRevision), input.event, input.stepId, input.reason, input.now,
          row.id, row.ownerId, row.agentId, nextRevision, ...proof(row.ownerId, row.agentId));
      const result = await db.batch([updated, event]);
      return changes(result[0]) > 0 && changes(result[1]) > 0;
    },

    /** 本人が提携を取り消した印を暗号内に保存。生きた回は止め、完了した履歴も消さない。 */
    async revokeApproval(row: EveEarnRow, payloadCipher: string, now: number): Promise<boolean> {
      const updated = db.prepare(`UPDATE noah_standing_blueprint_runs SET
        state = CASE WHEN state = 'finished' THEN state ELSE 'stopped' END,
        payload_cipher = ?, revision = revision + 1, updated_at = ?, lease_until = NULL, pending_notice_at = NULL
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ?
        AND in_flight IS NULL AND (lease_until IS NULL OR lease_until <= ?)${guard}`)
        .bind(payloadCipher, now, row.id, row.ownerId, row.agentId, row.revision, now, ...proof(row.ownerId, row.agentId));
      const event = db.prepare(`INSERT INTO noah_standing_blueprint_events
        (id,run_id,owner_id,agent_id,revision,event,step_id,reason,created_at)
        SELECT ?,id,owner_id,agent_id,revision,'stopped','apply','approval-revoked',? FROM noah_standing_blueprint_runs
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND payload_cipher = ?${guard} ON CONFLICT DO NOTHING`)
        .bind(eventId(row.id,row.revision+1), now, row.id,row.ownerId,row.agentId,row.revision+1, payloadCipher, ...proof(row.ownerId,row.agentId));
      const results = await db.batch([updated,event]);
      return changes(results[0]) > 0 && changes(results[1]) > 0;
    },

    /** 同じ登録を待つ回の予定を現在へ。版と未取得のleaseを照合し、工程は呼ばない。 */
    async wakeRegistration(row: EveEarnRow, now: number): Promise<boolean> {
      const result = await db.prepare(`UPDATE noah_standing_blueprint_runs SET next_at = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND owner_id = ? AND agent_id = ? AND revision = ? AND state = 'preparing'
          AND next_at > ? AND in_flight IS NULL AND (lease_until IS NULL OR lease_until <= ?)${guard}`)
        .bind(now, now, row.id, row.ownerId, row.agentId, row.revision, now, now, ...proof(row.ownerId, row.agentId)).run();
      return changes(result) > 0;
    },

    /** owner通知を送れなかった時に再取得する。run id は本文を含まない。 */
    async pendingNotice(ownerId: string, agentId: string): Promise<{ id: string; at: number } | null> {
      const row = await db.prepare(`SELECT id, pending_notice_at FROM noah_standing_blueprint_runs
        WHERE owner_id = ? AND agent_id = ? AND pending_notice_at IS NOT NULL
        ORDER BY pending_notice_at, id LIMIT 1`).bind(ownerId, agentId).first<Row>();
      return row && row.pending_notice_at !== null ? { id: str(row.id), at: Number(row.pending_notice_at) } : null;
    },

    /** 同一通知を送った後だけ、同じrunの pending 印を消す。 */
    async noticed(id: string, ownerId: string, at: number): Promise<void> {
      await db.prepare(`UPDATE noah_standing_blueprint_runs SET pending_notice_at = NULL
        WHERE id = ? AND owner_id = ? AND pending_notice_at = ?`).bind(id, ownerId, at).run();
    },
  };
}

export type EveEarnStore = ReturnType<typeof createEveEarnStore>;
