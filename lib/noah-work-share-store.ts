/**
 * 「仕事・配給」の台帳の保存（migration 0069。docs/services/noah-work-share.md）。
 * - 参加者・受けた仕事・端末へ回す塊・人の確認・会社が決めた問い・貢献の行を持つ。お金は動かさない。
 * - 端末の計算は、みんなの計算（0067。docs/services/noah-compute-pool.md）の依頼とロットになる。その状態は、あちらの表から読むだけ。
 *   書き込み（依頼・取消）は、あちらの入口を通す。配り方・検収・計算枠の精算は、あちらが持つ。
 * - 塊の結果を数えるのは、あちらの検収に通って検収番号が付き、結果が採用された端末がある物だけ。
 */
import {
  WorkShareError,
  materialPreview,
  mergeLotResults,
  readWorkPlan,
  type WorkAnswer,
  type WorkCapacityInput,
  type WorkDecision,
  type WorkLedgerRow,
  type WorkLotRun,
  type WorkLotState,
  type WorkPlan,
  type WorkPoolCapacity,
} from './noah-work-share.ts';
import { WORK_SHARE_CONSENT, type WorkKind } from './noah-work-share-view.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number | null;

type OrderRow = {
  id: string; channel: string; order_ref: string; title: string; offer_id: string; state: 'accepted' | 'reviewed' | 'delivered' | 'cancelled';
  plan_json: string; accepted_by: string; accepted_at: number; reviewed_by: string | null; reviewed_at: number | null; output_digest: string | null;
  delivered_by: string | null; delivered_at: number | null; cancelled_at: number | null; cancel_reason: string | null; revision: number;
};
type LotRow = {
  lot: number; attempt: number; request_id: string; job_id: string | null; seq: number | null;
  lot_status: string | null; receipt_id: string | null; verified_by: string | null; result_json: string | null;
  job_status: string | null; deadline: number | null;
};

export type WorkOrder = { row: OrderRow; plan: WorkPlan };
export type WorkLot = WorkLotState & { attempt: number; requestId: string; seq: number | null };

/** みんなの計算の表の状態を、塊の状態にする（期限の過ぎた依頼の残りは、送り直せる失敗として扱う）。 */
function lotState(row: LotRow, runs: readonly WorkLotRun[], now: number): WorkLot {
  let status: WorkLotState['status'];
  let resultText: string | null = null;
  if (row.job_id === null) status = 'missing';
  else if (row.lot_status === 'verified') {
    try {
      const parsed = row.result_json ? (JSON.parse(row.result_json) as { text?: unknown }) : null;
      resultText = typeof parsed?.text === 'string' ? parsed.text : null;
    } catch {
      resultText = null;
    }
    // 結果は、みんなの計算が検収の後の決まった間だけ持つ。消えた後の塊は、送り直す。
    status = resultText === null ? 'failed' : 'verified';
  } else if (row.job_status === 'cancelled') status = 'cancelled';
  else if (row.lot_status === 'open' && row.job_status === 'open' && (row.deadline ?? 0) > now) status = 'open';
  else status = 'failed';
  const verified = status === 'verified';
  return {
    lot: row.lot, attempt: row.attempt, requestId: row.request_id, jobId: row.job_id, seq: row.seq, status,
    receiptId: verified ? row.receipt_id : null,
    verifiedBy: verified ? row.verified_by : null,
    resultText: verified ? resultText : null,
    runs: verified ? [...runs] : [],
  };
}

export function createNoahWorkShareStore(db: Database) {
  const q = (sql: string, ...binds: Bind[]) => db.prepare(sql).bind(...binds);

  async function member(scope: string) {
    return q('SELECT human_capacity, joined_at, updated_at, left_at, consent_version FROM noah_work_members WHERE owner_scope = ?', scope)
      .first<{ human_capacity: number; joined_at: number; updated_at: number; left_at: number | null; consent_version: string }>();
  }

  /** みんなの計算に登録して、止めていない端末の数（その人の分）。cohort はみんなの計算の群（既定 main）。 */
  async function devices(scope: string, cohort: string | null) {
    if (!cohort) return 0;
    const row = await q(`SELECT count(*) AS n FROM noah_compute_pool_hosts h JOIN noah_compute_devices d ON d.id = h.device_id
      WHERE h.owner_scope = ? AND h.cohort = ? AND d.revoked_at IS NULL`, scope, cohort).first<{ n: number }>();
    return row?.n ?? 0;
  }

  async function join(scope: string, human: number, now: number) {
    await q(`INSERT INTO noah_work_members (owner_scope, consent_version, human_capacity, joined_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(owner_scope) DO UPDATE SET consent_version = excluded.consent_version, human_capacity = excluded.human_capacity,
        updated_at = excluded.updated_at, left_at = NULL,
        joined_at = CASE WHEN noah_work_members.left_at IS NULL THEN noah_work_members.joined_at ELSE excluded.joined_at END`,
    scope, WORK_SHARE_CONSENT, human, now, now).run();
  }

  async function leave(scope: string, now: number) {
    const result = await q('UPDATE noah_work_members SET left_at = ?, updated_at = ? WHERE owner_scope = ? AND left_at IS NULL', now, now, scope).run();
    if (!result.meta.changes) throw new WorkShareError('MEMBER_MISSING', '参加していません。', 404);
  }

  /** 受注の前の空き容量（参加者ごとの人の空きと、みんなの計算の今の様子）。 */
  async function capacity(operator: string | null, pool: WorkPoolCapacity): Promise<WorkCapacityInput> {
    const rows = await q(`SELECT m.owner_scope AS scope, m.human_capacity,
        (SELECT count(*) FROM noah_work_tasks t JOIN noah_work_orders o ON o.id = t.order_id
          WHERE t.member_scope = m.owner_scope AND t.answer IS NULL AND o.state = 'accepted') AS open_tasks
      FROM noah_work_members m WHERE m.left_at IS NULL AND m.consent_version = ? ORDER BY m.owner_scope LIMIT 5000`, WORK_SHARE_CONSENT)
      .all<{ scope: string; human_capacity: number; open_tasks: number }>();
    return {
      members: rows.results.map((row) => ({ scope: row.scope, humanFree: Math.max(0, row.human_capacity - row.open_tasks) })),
      pool,
      operator,
    };
  }

  async function isMember(scope: string) {
    return !!(await q('SELECT 1 AS ok FROM noah_work_members WHERE owner_scope = ? AND left_at IS NULL', scope).first());
  }

  /** 受けた仕事・塊（検証を通るまでの入力つき）・人の確認の割当を、1 回の書き込みで残す。同じ売り場の同じ取引は、取り消していない物の中で 1 件だけ。 */
  async function insertOrder(plan: WorkPlan, requestId: string, lots: readonly { lot: number; source: string }[]) {
    try {
      await db.batch([
        q(`INSERT INTO noah_work_orders (id, channel, order_ref, title, offer_id, state, plan_json, accepted_by, accepted_at)
          VALUES (?, ?, ?, ?, ?, 'accepted', ?, ?, ?)`,
        plan.orderId, plan.channel, plan.orderRef, plan.posting.title, plan.offer.id, JSON.stringify(plan), plan.acceptedBy, plan.acceptedAt),
        q(`INSERT INTO noah_work_lots (order_id, lot, attempt, request_id, source)
          SELECT ?, json_extract(value, '$.lot'), 1, ?, json_extract(value, '$.source') FROM json_each(?)`, plan.orderId, requestId, JSON.stringify(lots)),
        q(`INSERT INTO noah_work_tasks (task_id, member_scope, order_id, item_id)
          SELECT json_extract(value, '$.taskId'), json_extract(value, '$.member'), ?, json_extract(value, '$.itemId') FROM json_each(?)`,
        plan.orderId, JSON.stringify(plan.assignments)),
      ]);
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed: noah_work_orders\.channel/u.test(error.message))
        throw new WorkShareError('ORDER_DUPLICATE', 'この売り場の取引番号は記録済みです。', 409);
      throw error;
    }
  }

  /** 送り直しに使う、まだ検証を通っていない塊の入力。 */
  async function lotSources(orderId: string) {
    const rows = await q('SELECT lot, source FROM noah_work_lots WHERE order_id = ? AND source IS NOT NULL', orderId).all<{ lot: number; source: string }>();
    return new Map(rows.results.map((row) => [row.lot, row.source]));
  }

  /** 検証を通った塊の入力を消す（lots を省くと、その仕事の全部の塊）。 */
  async function clearSources(orderId: string, lots?: readonly number[]) {
    if (lots && !lots.length) return;
    await (lots
      ? q('UPDATE noah_work_lots SET source = NULL WHERE order_id = ? AND lot IN (SELECT value FROM json_each(?)) AND source IS NOT NULL', orderId, JSON.stringify(lots))
      : q('UPDATE noah_work_lots SET source = NULL WHERE order_id = ? AND source IS NOT NULL', orderId)).run();
  }

  /**
   * 送り直す塊を、次の回の依頼番号に移す（前の回の依頼は、そのまま期限切れ・取消として残る）。
   * 今の回の番号が一致する塊だけを動かす（同時に 2 人が送り直しても、二重に動かさない）。
   */
  async function nextAttempt(orderId: string, lots: readonly { lot: number; attempt: number }[], attempt: number, requestId: string) {
    const result = await q(`UPDATE noah_work_lots SET attempt = ?, request_id = ?, job_id = NULL, seq = NULL
      WHERE order_id = ? AND EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value, '$.lot') = noah_work_lots.lot
        AND json_extract(j.value, '$.attempt') = noah_work_lots.attempt)
      AND EXISTS (SELECT 1 FROM noah_work_orders WHERE id = ? AND state = 'accepted')`,
    attempt, requestId, orderId, JSON.stringify(lots), orderId).run();
    if (result.meta.changes !== lots.length) throw new WorkShareError('LOT_CHANGED', '塊の状態が変わりました。読み直してください。', 409);
  }

  /** みんなの計算が受け付けた依頼の番号と、塊ごとのロットの番号を書く。 */
  async function setLotsJob(orderId: string, requestId: string, jobId: string, lots: readonly { lot: number; seq: number }[]) {
    await q(`UPDATE noah_work_lots SET job_id = ?, seq = (SELECT json_extract(j.value, '$.seq') FROM json_each(?) j WHERE json_extract(j.value, '$.lot') = noah_work_lots.lot)
      WHERE order_id = ? AND request_id = ? AND job_id IS NULL AND lot IN (SELECT json_extract(value, '$.lot') FROM json_each(?))`,
    jobId, JSON.stringify(lots), orderId, requestId, JSON.stringify(lots)).run();
  }

  async function order(orderId: string): Promise<WorkOrder> {
    const row = await q(`SELECT id, channel, order_ref, title, offer_id, state, plan_json, accepted_by, accepted_at, reviewed_by, reviewed_at, output_digest,
      delivered_by, delivered_at, cancelled_at, cancel_reason, revision FROM noah_work_orders WHERE id = ?`, orderId).first<OrderRow>();
    if (!row) throw new WorkShareError('ORDER_MISSING', '受けた仕事が見つかりません。', 404);
    return { row, plan: readWorkPlan(row.plan_json) };
  }

  async function lotStates(orderId: string, now: number): Promise<WorkLot[]> {
    const [rows, runs] = await Promise.all([
      q(`SELECT l.lot, l.attempt, l.request_id, l.job_id, l.seq, pl.status AS lot_status, pl.receipt_id, pl.verified_by, pl.result_json,
          pj.status AS job_status, pj.deadline
        FROM noah_work_lots l
        LEFT JOIN noah_compute_pool_jobs pj ON pj.id = l.job_id
        LEFT JOIN noah_compute_pool_lots pl ON pl.job_id = l.job_id AND pl.seq = l.seq
        WHERE l.order_id = ? ORDER BY l.lot`, orderId).all<LotRow>(),
      // 結果が採用された端末（みんなの計算が accepted にした回だけ。外れた・期限後の結果は入らない）。
      q(`SELECT l.lot, r.id AS run_id, r.device_id, r.owner_scope
        FROM noah_work_lots l JOIN noah_compute_pool_runs r ON r.job_id = l.job_id AND r.seq = l.seq AND r.status = 'accepted'
        WHERE l.order_id = ? ORDER BY l.lot, r.id`, orderId).all<{ lot: number; run_id: string; device_id: string; owner_scope: string }>(),
    ]);
    const byLot = new Map<number, WorkLotRun[]>();
    for (const run of runs.results)
      byLot.set(run.lot, [...(byLot.get(run.lot) ?? []), { runId: run.run_id, deviceId: run.device_id, provider: run.owner_scope }]);
    return rows.results.map((row) => lotState(row, byLot.get(row.lot) ?? [], now));
  }

  async function answers(orderId: string): Promise<WorkAnswer[]> {
    const rows = await q('SELECT task_id, member_scope, answer FROM noah_work_tasks WHERE order_id = ? AND answer IS NOT NULL ORDER BY answered_at, task_id', orderId)
      .all<{ task_id: string; member_scope: string; answer: string }>();
    return rows.results.map((row) => ({ taskId: row.task_id, member: row.member_scope, option: row.answer }));
  }

  async function decisions(orderId: string): Promise<WorkDecision[]> {
    const rows = await q('SELECT task_id, option, decided_by FROM noah_work_decisions WHERE order_id = ? ORDER BY decided_at, task_id', orderId)
      .all<{ task_id: string; option: string; decided_by: string }>();
    return rows.results.map((row) => ({ taskId: row.task_id, option: row.option, by: row.decided_by }));
  }

  /** 割り当てた人の最初の答えだけを残す。受けた仕事が検収の前の時だけ。 */
  async function answer(scope: string, taskId: string, option: string, now: number) {
    const result = await q(`UPDATE noah_work_tasks SET answer = ?, answered_at = ? WHERE task_id = ? AND member_scope = ? AND answer IS NULL
      AND EXISTS (SELECT 1 FROM noah_work_orders o WHERE o.id = noah_work_tasks.order_id AND o.state = 'accepted')`, option, now, taskId, scope).run();
    if (!result.meta.changes) throw new WorkShareError('TASK_CLOSED', 'この確認は、もう答えられません。読み直してください。', 409);
  }

  async function task(scope: string, taskId: string) {
    return q('SELECT order_id, item_id, answer FROM noah_work_tasks WHERE task_id = ? AND member_scope = ?', taskId, scope)
      .first<{ order_id: string; item_id: string; answer: string | null }>();
  }

  async function decide(orderId: string, taskId: string, option: string, by: string, now: number) {
    try {
      const result = await q(`INSERT INTO noah_work_decisions (task_id, order_id, option, decided_by, decided_at)
        SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM noah_work_orders WHERE id = ? AND state = 'accepted')`, taskId, orderId, option, by, now, orderId).run();
      if (!result.meta.changes) throw new WorkShareError('ORDER_STATE', '検収の前の仕事だけ、問いを決められます。', 409);
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed: noah_work_decisions/u.test(error.message))
        throw new WorkShareError('DECISION_DUPLICATE', 'この問いは、もう決めてあります。', 409);
      throw error;
    }
  }

  async function markReviewed(orderId: string, revision: number, by: string, outputDigest: string, now: number) {
    const result = await q(`UPDATE noah_work_orders SET state = 'reviewed', reviewed_by = ?, reviewed_at = ?, output_digest = ?, revision = revision + 1
      WHERE id = ? AND revision = ? AND state = 'accepted'`, by, now, outputDigest, orderId, revision).run();
    if (!result.meta.changes) throw new WorkShareError('ORDER_CHANGED', '受けた仕事の状態が変わりました。読み直してください。', 409);
  }

  /** 状態を変えた書き込みと同じ取引で、貢献の行を書く。状態が変わらなかった時は、行も書かない。 */
  function ledgerInsert(orderId: string, nextRevision: number, state: 'delivered' | 'cancelled', rows: readonly WorkLedgerRow[], now: number) {
    return q(`INSERT INTO noah_work_contributions (reference, order_id, kind, member_scope, device_id, units, unit_rate_minor, recorded_at)
      SELECT json_extract(value, '$.reference'), ?, json_extract(value, '$.kind'), json_extract(value, '$.member'), json_extract(value, '$.deviceId'),
        json_extract(value, '$.units'), NULL, ?
      FROM json_each(?) WHERE EXISTS (SELECT 1 FROM noah_work_orders WHERE id = ? AND state = ? AND revision = ?)`,
    orderId, now, JSON.stringify(rows), orderId, state, nextRevision);
  }

  /** 仕事を閉じた（納品・取消）時は、残っている塊の入力も同じ取引で消す。 */
  const closeSources = (orderId: string, state: 'delivered' | 'cancelled', nextRevision: number) =>
    q(`UPDATE noah_work_lots SET source = NULL WHERE order_id = ? AND source IS NOT NULL
      AND EXISTS (SELECT 1 FROM noah_work_orders WHERE id = ? AND state = ? AND revision = ?)`, orderId, orderId, state, nextRevision);

  async function deliver(orderId: string, revision: number, by: string, rows: readonly WorkLedgerRow[], now: number) {
    const [updated] = await db.batch([
      q(`UPDATE noah_work_orders SET state = 'delivered', delivered_by = ?, delivered_at = ?, revision = revision + 1
        WHERE id = ? AND revision = ? AND state = 'reviewed'`, by, now, orderId, revision),
      ledgerInsert(orderId, revision + 1, 'delivered', rows, now),
      closeSources(orderId, 'delivered', revision + 1),
    ]);
    if (!updated.meta.changes) throw new WorkShareError('ORDER_CHANGED', '受けた仕事の状態が変わりました。読み直してください。', 409);
  }

  async function cancel(orderId: string, revision: number, by: string, reason: string, rows: readonly WorkLedgerRow[], now: number) {
    const [updated] = await db.batch([
      q(`UPDATE noah_work_orders SET state = 'cancelled', cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, revision = revision + 1
        WHERE id = ? AND revision = ? AND state IN ('accepted', 'reviewed')`, by, now, reason, orderId, revision),
      ledgerInsert(orderId, revision + 1, 'cancelled', rows, now),
      closeSources(orderId, 'cancelled', revision + 1),
    ]);
    if (!updated.meta.changes) throw new WorkShareError('ORDER_CHANGED', '受けた仕事の状態が変わりました。読み直してください。', 409);
  }

  /** 参加者が見る、自分に割り当てられた確認。答える前の確認には、納品物の頭の部分（材料）を付ける。 */
  async function memberTasks(scope: string, now: number) {
    const rows = await q(`SELECT t.task_id, t.item_id, t.answer, t.answered_at, o.id AS order_id, o.title, o.state, o.plan_json
      FROM noah_work_tasks t JOIN noah_work_orders o ON o.id = t.order_id
      WHERE t.member_scope = ? ORDER BY o.accepted_at DESC, t.task_id LIMIT 50`, scope)
      .all<{ task_id: string; item_id: string; answer: string | null; answered_at: number | null; order_id: string; title: string; state: OrderRow['state']; plan_json: string }>();
    const materials = new Map<string, { text: string; shownRows: number; totalRows: number } | null>();
    const tasks = [];
    for (const row of rows.results) {
      const plan = readWorkPlan(row.plan_json);
      const item = plan.human.items.find((value) => value.itemId === row.item_id);
      if (!item) continue;
      const open = row.state === 'accepted' && row.answer === null;
      if (open && !materials.has(row.order_id)) {
        let material: { text: string; shownRows: number; totalRows: number } | null = null;
        try {
          const merged = mergeLotResults(plan, await lotStates(row.order_id, now));
          material = merged ? materialPreview(merged.csv) : null;
        } catch {
          material = null;
        }
        materials.set(row.order_id, material);
      }
      tasks.push({
        taskId: row.task_id,
        orderId: row.order_id,
        title: row.title,
        deliverable: plan.offer.deliverable,
        question: item.question,
        options: item.options,
        answer: row.answer,
        answeredAt: row.answered_at,
        state: row.answer !== null ? 'answered' as const : row.state !== 'accepted' ? 'closed' as const : materials.get(row.order_id) ? 'ready' as const : 'preparing' as const,
        material: open ? materials.get(row.order_id) ?? null : null,
      });
    }
    return tasks;
  }

  /** 参加者が見る、自分の貢献（仕事ごと・種類ごと・端末ごと）。単価は未定なので額は出さない。 */
  async function memberLedger(scope: string) {
    const rows = await q(`SELECT c.order_id, o.title, o.state, c.kind, c.device_id, SUM(c.units) AS units, MAX(c.recorded_at) AS recorded_at
      FROM noah_work_contributions c JOIN noah_work_orders o ON o.id = c.order_id
      WHERE c.member_scope = ? GROUP BY c.order_id, c.kind, c.device_id ORDER BY MAX(c.recorded_at) DESC, c.order_id, c.kind LIMIT 300`, scope)
      .all<{ order_id: string; title: string; state: OrderRow['state']; kind: WorkKind; device_id: string | null; units: number; recorded_at: number }>();
    return rows.results.map((row) => ({
      orderId: row.order_id, title: row.title, state: row.state, kind: row.kind,
      device: row.device_id ? row.device_id.slice(0, 8) : null, units: row.units, recordedAt: row.recorded_at,
    }));
  }

  /** 運営が見る、1 件の仕事の台帳の行（参加者は仮名の印、端末は番号の頭 8 文字）。 */
  async function orderLedger(orderId: string) {
    const rows = await q(`SELECT reference, kind, member_scope, device_id, units, unit_rate_minor, recorded_at FROM noah_work_contributions
      WHERE order_id = ? ORDER BY kind, member_scope, reference LIMIT 1000`, orderId)
      .all<{ reference: string; kind: WorkKind; member_scope: string; device_id: string | null; units: number; unit_rate_minor: number | null; recorded_at: number }>();
    return rows.results;
  }

  async function recentOrders(limit: number) {
    const rows = await q(`SELECT o.id, o.state, o.revision,
        (SELECT count(*) FROM noah_work_tasks t WHERE t.order_id = o.id) AS tasks,
        (SELECT count(*) FROM noah_work_tasks t WHERE t.order_id = o.id AND t.answer IS NOT NULL) AS answered
      FROM noah_work_orders o ORDER BY o.accepted_at DESC LIMIT ?`, limit).all<{ id: string; state: OrderRow['state']; revision: number; tasks: number; answered: number }>();
    return rows.results;
  }

  return {
    member, devices, join, leave, capacity, isMember, insertOrder, lotSources, clearSources, nextAttempt, setLotsJob, order, lotStates, answers, decisions,
    answer, task, decide, markReviewed, deliver, cancel, memberTasks, memberLedger, orderLedger, recentOrders,
  };
}

export type NoahWorkShareStore = ReturnType<typeof createNoahWorkShareStore>;
