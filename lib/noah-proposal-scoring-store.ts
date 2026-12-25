/**
 * 応募の採点の保存（作業票 361）。表は drizzle/0121_noah_proposal_scoring.sql。
 * - noah_proposal_scorings: 採点の途中の仕事。中身は暗号だけ。進めるのは、期限（lease_until）を取った 1 人だけ。
 * - noah_proposal_ledger: 送った案の台帳。計算は lib/noah-proposal-scoring.ts がする。ここは、読んで、変わった行を書くだけ。
 */
import { handRenewals, liveHandCall, type HandDispatchRef } from './noah-hands-dispatch.ts';
import { NoahHandsUnavailable } from './noah-hands-store.ts';
import type { Ledger, LedgerOutcome, LedgerRow } from './noah-proposal-scoring.ts';

export type ScoringState = 'drafting' | 'judging' | 'choosing';
export type ScoringJob = { callId: string; ownerId: string; agentId: string; runId: string; seq: number; source: string; posting: string; state: ScoringState; payloadCipher: string; createdAt: number };
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const changes = (r: { meta?: { changes?: number } } | undefined) => Number(r?.meta?.changes ?? 0);
const absent = (error: unknown) => error instanceof Error && /no such table: noah_(?:proposal|hand|mandates)/u.test(error.message);

const JOB = 'call_id, owner_id, agent_id, run_id, seq, source, posting, state, payload_cipher, created_at';
const jobOf = (r: Row): ScoringJob => ({
  callId: str(r.call_id), ownerId: str(r.owner_id), agentId: str(r.agent_id), runId: str(r.run_id), seq: Number(r.seq), source: str(r.source), posting: str(r.posting),
  state: str(r.state) as ScoringState, payloadCipher: str(r.payload_cipher), createdAt: Number(r.created_at),
});
export const scoringRef = (job: ScoringJob): HandDispatchRef => ({ callId: job.callId, ownerId: job.ownerId, agentId: job.agentId, runId: job.runId, seq: job.seq, destination: job.source, targetKey: job.posting });

const LEDGER = `run_id, date, venue, posting_ref, category, rubric_version, candidate_id, approach, author, mean_weighted, criteria, baseline_mean_weighted, uplift, agreement, judges, split, chosen_by, sent_at, outcome, outcome_at, income_minor, currency`;
const LEDGER_COLUMNS = LEDGER.split(', ');
const ledgerValues = (r: LedgerRow) => [
  r.runId, r.date, r.venue, r.postingRef, r.category, r.rubricVersion, r.candidateId, r.approach, r.author, r.meanWeighted, JSON.stringify(r.criteria), r.baselineMeanWeighted, r.uplift,
  r.agreement, JSON.stringify(r.judges), r.split ? 1 : 0, r.chosenBy, r.sentAt, r.outcome, r.outcomeAt, r.incomeMinor, r.currency,
];
const ledgerRow = (r: Row): LedgerRow => ({
  runId: str(r.run_id), date: str(r.date), venue: str(r.venue), postingRef: str(r.posting_ref), category: str(r.category), rubricVersion: Number(r.rubric_version), candidateId: str(r.candidate_id),
  approach: str(r.approach), author: str(r.author), meanWeighted: Number(r.mean_weighted), criteria: JSON.parse(str(r.criteria)) as Record<string, number>, baselineMeanWeighted: numOrNull(r.baseline_mean_weighted),
  uplift: numOrNull(r.uplift), agreement: numOrNull(r.agreement), judges: JSON.parse(str(r.judges)) as string[], split: Number(r.split) === 1, chosenBy: r.chosen_by === 'person' ? 'person' : 'score',
  sentAt: strOrNull(r.sent_at), outcome: str(r.outcome) as LedgerOutcome, outcomeAt: strOrNull(r.outcome_at), incomeMinor: numOrNull(r.income_minor), currency: strOrNull(r.currency),
});

export type NoahProposalScoringStore = ReturnType<typeof createNoahProposalScoringStore>;
export function createNoahProposalScoringStore(deps: { db: D1Database }) {
  const { db } = deps;
  const guard = async <T>(work: () => Promise<T>): Promise<T> => {
    try { return await work(); } catch (error) { if (absent(error)) throw new NoahHandsUnavailable(); throw error; }
  };
  const renewals = handRenewals(db);
  /** 委任状が生きていて、ブレーキが無い（箱と同じ文。本人が期限を延ばした時は、延ばした委任状の下で続ける）。 */
  const liveSql = async (): Promise<string> => liveHandCall('noah_proposal_scorings', { renewed: await renewals() });
  const all = async (statement: D1PreparedStatement) => (await statement.all<Row>()).results ?? [];
  /** 送った時刻と結果だけを書く。読んだ後に別の人が変えた行は、書かない。 */
  const writeRow = async (ownerId: string, before: LedgerRow, after: LedgerRow) => changes(await db.prepare(`UPDATE noah_proposal_ledger SET sent_at = ?, outcome = ?, outcome_at = ?, income_minor = ?, currency = ?
      WHERE owner_id = ? AND run_id = ? AND sent_at IS ? AND outcome = ?`)
    .bind(after.sentAt, after.outcome, after.outcomeAt, after.incomeMinor, after.currency, ownerId, before.runId, before.sentAt, before.outcome).run()) > 0;
  /** 選んだ行を、本人ごとに台帳の形にして change に通し、変わった行だけを書く。 */
  async function changeRows(rows: Row[], change: (ledger: Ledger, row: Row) => Ledger): Promise<number> {
    let written = 0;
    for (const row of rows) {
      const before = ledgerRow(row), after = change({ version: 1, rows: [before] }, row).rows[0];
      if (after !== before && await writeRow(str(row.owner_id), before, after)) written += 1;
    }
    return written;
  }
  return {
    /** 採点を始める。手の記録が claimed の時だけ。 */
    async add(callId: string, source: string, posting: string, payloadCipher: string, now: number): Promise<boolean> {
      return guard(async () => changes(await db.prepare(`INSERT INTO noah_proposal_scorings (call_id, owner_id, agent_id, run_id, seq, source, posting, state, payload_cipher, created_at, updated_at)
        SELECT id, owner_id, agent_id, run_id, seq, ?, ?, 'drafting', ?, ?, ? FROM noah_hand_calls WHERE id = ? AND state = 'claimed' AND hand = 'earn.proposal.send'
        ON CONFLICT DO NOTHING`).bind(source, posting, payloadCipher, now, now, callId).run()) > 0);
    },
    async exists(callId: string): Promise<boolean> {
      return guard(async () => !!await db.prepare('SELECT 1 FROM noah_proposal_scorings WHERE call_id = ?').bind(callId).first());
    },
    /** 本人の採点が、今動いているか。2 つ同時に進めると、1 日の無料の枠を分け合って、どちらも終わらない。 */
    async busy(ownerId: string): Promise<boolean> {
      return guard(async () => !!await db.prepare(`SELECT 1 FROM noah_proposal_scorings WHERE owner_id = ? AND state IN ('drafting', 'judging') LIMIT 1`).bind(ownerId).first());
    },
    /** 次に進める 1 行（始めた順。先の 1 つを終わらせてから次へ進む。落ちた行は、期限が切れるまで飛ばす）。live は、委任状が生きていて、ブレーキが無いか。 */
    async next(now: number): Promise<{ job: ScoringJob; live: boolean } | null> {
      return guard(async () => {
        const r = await db.prepare(`SELECT ${JOB}, ${await liveSql()} AS live FROM noah_proposal_scorings WHERE state IN ('drafting', 'judging') AND (lease_until IS NULL OR lease_until <= ?) ORDER BY created_at, call_id LIMIT 1`).bind(now, now).first<Row>();
        return r ? { job: jobOf(r), live: Number(r.live) === 1 } : null;
      });
    },
    /** 1 段を動かす期限を取る。取れた 1 人だけ true。live が偽の時は、もう箱へ入れた行の、後の記録だけをする時。 */
    async claim(job: ScoringJob, lease: number, now: number, live = true): Promise<boolean> {
      return guard(async () => changes(await db.prepare(`UPDATE noah_proposal_scorings SET lease_until = ?, updated_at = ? WHERE call_id = ? AND state = ? AND payload_cipher = ? AND (lease_until IS NULL OR lease_until <= ?)${live ? ` AND ${await liveSql()}` : ''}`)
        .bind(lease, now, job.callId, job.state, job.payloadCipher, now, ...(live ? [now] : [])).run()) > 0);
    },
    /** 途中の中身を置く。期限を持っている人だけ。next が null の時は期限を放す。live の時は、委任状とブレーキも同じ文で見る。 */
    async save(callId: string, lease: number, input: { state: ScoringState; payloadCipher: string; next: number | null; now: number; live?: boolean }): Promise<boolean> {
      return guard(async () => changes(await db.prepare(`UPDATE noah_proposal_scorings SET state = ?, payload_cipher = ?, lease_until = ?, updated_at = ? WHERE call_id = ? AND lease_until = ? AND state IN ('drafting', 'judging')${input.live ? ` AND ${await liveSql()}` : ''}`)
        .bind(input.state, input.payloadCipher, input.next, input.now, callId, lease, ...(input.live ? [input.now] : [])).run()) > 0);
    },
    /** 本人が選んだ案を置く。選ぶのを待っている行だけ、1 回だけ進む。後は、点で選んだ時と同じ段（judging）で箱へ入れる。 */
    async choose(callId: string, payloadCipher: string, lease: number, now: number): Promise<boolean> {
      return guard(async () => changes(await db.prepare(`UPDATE noah_proposal_scorings SET state = 'judging', payload_cipher = ?, lease_until = ?, updated_at = ? WHERE call_id = ? AND state = 'choosing' AND ${await liveSql()}`)
        .bind(payloadCipher, lease, now, callId, now).run()) > 0);
    },
    async live(callId: string, now: number): Promise<boolean> {
      return guard(async () => !!await db.prepare(`SELECT 1 FROM noah_proposal_scorings WHERE call_id = ? AND ${await liveSql()}`).bind(callId, now).first());
    },
    /** 箱に、この手の記録の応募があるか。waitsOwner は、本人が送る応募か。 */
    async boxed(callId: string): Promise<{ waitsOwner: boolean } | null> {
      const r = await db.prepare('SELECT device_id FROM noah_hand_dispatches WHERE call_id = ?').bind(callId).first<Row>();
      return r ? { waitsOwner: r.device_id === null } : null;
    },
    /** 箱に入れ終えた。同じまとまりで、台帳に 1 行足す（送った後の行は書き換えない）。 */
    async finish(job: ScoringJob, lease: number, row: LedgerRow | null, now: number): Promise<void> {
      const held = `EXISTS (SELECT 1 FROM noah_proposal_scorings WHERE call_id = ? AND lease_until = ? AND state = 'judging')`;
      await guard(() => db.batch([
        ...(row ? [db.prepare(`INSERT INTO noah_proposal_ledger (owner_id, agent_id, ${LEDGER}) SELECT ?, ?, ${LEDGER_COLUMNS.map(() => '?').join(', ')} WHERE ${held}
          ON CONFLICT(owner_id, run_id) DO UPDATE SET ${LEDGER_COLUMNS.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')} WHERE noah_proposal_ledger.sent_at IS NULL`)
          .bind(job.ownerId, job.agentId, ...ledgerValues(row), job.callId, lease)] : []),
        db.prepare(`UPDATE noah_proposal_scorings SET state = 'done', payload_cipher = NULL, lease_until = NULL, updated_at = ?, finished_at = ? WHERE call_id = ? AND lease_until = ? AND state IN ('drafting', 'judging')`).bind(now, now, job.callId, lease),
      ]));
    },
    /** 送らずに閉じる。箱にまだ無い手の記録も failed にする。lease が null の時は、だれも動かしていない行だけ。手の記録を進めた時 true。 */
    async fail(job: ScoringJob, lease: number | null, now: number): Promise<boolean> {
      const held = lease === null ? `state = '${job.state}' AND (lease_until IS NULL OR lease_until <= ?)` : `state IN ('drafting', 'judging') AND lease_until = ?`;
      const [call] = await guard(() => db.batch([
        db.prepare(`UPDATE noah_hand_calls SET state = 'failed', settled_at = ? WHERE id = ? AND state = 'claimed' AND NOT EXISTS (SELECT 1 FROM noah_hand_dispatches d WHERE d.call_id = noah_hand_calls.id)
          AND EXISTS (SELECT 1 FROM noah_proposal_scorings WHERE call_id = ? AND ${held})`).bind(now, job.callId, job.callId, lease ?? now),
        db.prepare(`UPDATE noah_proposal_scorings SET state = 'failed', payload_cipher = NULL, lease_until = NULL, updated_at = ?, finished_at = ? WHERE call_id = ? AND ${held}`).bind(now, now, job.callId, lease ?? now),
      ]));
      return changes(call) > 0;
    },
    /** 選ばれないまま期限が来た行と、委任状・ブレーキで止まった行。 */
    async deadChoices(before: number, now: number, limit: number): Promise<ScoringJob[]> {
      return guard(async () => (await all(db.prepare(`SELECT ${JOB} FROM noah_proposal_scorings WHERE state = 'choosing' AND (created_at <= ? OR NOT ${await liveSql()}) ORDER BY created_at LIMIT ?`).bind(before, now, limit))).map(jobOf));
    },
    /** 本人が選ぶのを待っている行（生きている委任状の分だけ）。 */
    async choosing(ownerId: string, agentId: string, after: number, now: number, callId?: string): Promise<ScoringJob[]> {
      return guard(async () => (await all(db.prepare(`SELECT ${JOB} FROM noah_proposal_scorings WHERE owner_id = ? AND agent_id = ? AND state = 'choosing' AND created_at > ? AND ${await liveSql()}${callId === undefined ? '' : ' AND call_id = ?'} ORDER BY created_at, call_id LIMIT 30`)
        .bind(ownerId, agentId, after, now, ...(callId === undefined ? [] : [callId])))).map(jobOf));
    },
    // ---------------- 台帳 ----------------
    /** 送った事が手の記録で決まったのに、台帳に送った時刻が無い行を直す。 */
    async sent(mark: (ledger: Ledger, runId: string, at: string) => Ledger, limit: number, callId?: string): Promise<number> {
      return guard(async () => changeRows(await all(db.prepare(`SELECT l.*, c.settled_at AS settled FROM noah_proposal_ledger l JOIN noah_hand_calls c ON c.id = l.run_id AND c.owner_id = l.owner_id
        WHERE l.sent_at IS NULL AND c.state = 'sent' AND c.settled_at IS NOT NULL${callId === undefined ? '' : ' AND l.run_id = ?'} LIMIT ?`).bind(...(callId === undefined ? [] : [callId]), limit)),
      (ledger, row) => mark(ledger, str(row.run_id), new Date(Number(row.settled)).toISOString())));
    },
    /** 送ってから days 日たつ、結果のまだ無い行を change に通す。 */
    async stale(change: (ledger: Ledger) => Ledger, sentBefore: string, limit: number): Promise<number> {
      return guard(async () => changeRows(await all(db.prepare(`SELECT * FROM noah_proposal_ledger WHERE outcome IN ('pending', 'viewed') AND sent_at < ? ORDER BY sent_at LIMIT ?`).bind(sentBefore, limit)), change));
    },
    /** 本人の 1 行の結果を変える。none: その本人・その Agent の行が無い。conflict: 同時に別の所で変わった。 */
    async outcome(ownerId: string, agentId: string, callId: string, change: (ledger: Ledger) => Ledger): Promise<'none' | 'ok' | 'conflict'> {
      return guard(async () => {
        const row = await db.prepare('SELECT * FROM noah_proposal_ledger WHERE owner_id = ? AND agent_id = ? AND run_id = ?').bind(ownerId, agentId, callId).first<Row>();
        if (!row) return 'none';
        const before = ledgerRow(row), after = change({ version: 1, rows: [before] }).rows[0];
        return after === before || await writeRow(ownerId, before, after) ? 'ok' : 'conflict';
      });
    },
    async outcomes(ownerId: string, agentId: string, limit: number): Promise<{ callId: string; posting: string; sentAt: string; outcome: LedgerOutcome }[]> {
      return guard(async () => (await all(db.prepare('SELECT run_id, posting_ref, sent_at, outcome FROM noah_proposal_ledger WHERE owner_id = ? AND agent_id = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC, run_id LIMIT ?').bind(ownerId, agentId, limit)))
        .map((r) => ({ callId: str(r.run_id), posting: str(r.posting_ref), sentAt: str(r.sent_at), outcome: str(r.outcome) as LedgerOutcome })));
    },
  };
}
