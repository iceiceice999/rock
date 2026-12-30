/**
 * 手の保存（作業票 293）。表は drizzle/0094_noah_hands.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は 503 setup-required を返す。
 * 手の記録は足すだけ。書き換えるのは state と settled_at だけ（表の trigger も、それ以外を拒む）。
 * 2 回出さない守りは、表の一意の索引（同じ実行の同じ番・同じ本人と手と相手と対象）でする。
 * 応募は、それに加えて（本人・売り場・募集の番号）の鍵を、claimed を足すのと同じまとまりで取る（lib/noah-hand-applications.ts。表は drizzle/0140）。
 * 委任状は、範囲の行（仕事の種類・金額の上限。lib/noah-hand-terms.ts）を付けて返す。どちらの表も、まだ無い時は、前と同じに動く。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_HANDS_LIMITS, NOAH_HAND_NAMES, NOAH_HAND_LEDGER, NOAH_INSIDE_HANDS, NOAH_MANDATE_TEXT_VERSION, NOAH_MANDATE_UNTIL_REVOKED, handArgsDigest, handDayLimit, isHandLevel, isHandName, type HandMandate, type HandName } from './noah-hands.ts';
import { noahTrustDay, noahTrustDayStart } from './noah-trust.ts';
import type { HandCallState, HandDecision, HandPostingRecord } from './noah-hand-gate.ts';
import { applicationClaim, applicationKey, applicationUse, applicationsMissing, type HandApplicationUse } from './noah-hand-applications.ts';
import { attachMandateScopes, type ScopedMandate } from './noah-hand-terms.ts';

export class NoahHandsUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('手の機能は準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_(?:mandates|hand_|standing_)/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahHandsUnavailable(); throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];
const changed = (result: { meta?: { changes?: number } } | undefined) => Number(result?.meta?.changes ?? 0) > 0;
const parse = (text: unknown, fallback: unknown) => { try { return JSON.parse(str(text)); } catch { return fallback; } };
const SEND_HANDS = NOAH_HAND_NAMES.filter((h) => NOAH_HAND_LEDGER[h].kind === 'send');
const IDENTITY_HANDS = NOAH_HAND_NAMES.filter((h) => NOAH_HAND_LEDGER[h].kind === 'identity');
const inList = (names: readonly string[]) => names.map((n) => `'${n.replace(/'/gu, "''")}'`).join(', ');
/** 実行の印が、まだその Agent に付いている時だけ書く（受け終えた実行の手を、後から足さない）。 */
const RUNNING = 'EXISTS (SELECT 1 FROM noah_standing_agents g WHERE g.owner_id = ? AND g.agent_id = ? AND g.running_run_id = ?)';

/**
 * ブレーキが、今も掛かっているか（表の別名 b の行）。外していない行のうち、自動で掛けた売り場の全員のブレーキだけは、掛けた時刻から venueRestMs で外れる。
 * 運営が掛けた物・本人だけの物（pair:）・本人の全部（owner:）・全体（all）は、外すまで続く。now は、今の時刻を表す SQL（? か、列の名前）。
 */
export const handBrakeOn = (now: string) => `b.cleared_at IS NULL AND NOT (b.set_by = 'auto' AND substr(b.scope, 1, 12) = 'destination:' AND b.set_at <= ${now} - ${String(NOAH_HANDS_LIMITS.venueRestMs)})`;

const MANDATE_COLUMNS = 'id, owner_id, agent_id, design_digest, hands, level, destinations, future, sends_per_day, signups_per_month, mode, acks, text_version, agreed_at, expires_at, revoked_at';
const CALL_COLUMNS = 'id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at';
export function mandateOf(r: Row): HandMandate {
  const hands = parse(r.hands, []);
  const destinations = parse(r.destinations, []);
  const acks = parse(r.acks, []);
  return {
    id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), designDigest: str(r.design_digest),
    hands: Array.isArray(hands) ? hands.filter(isHandName) : [],
    level: isHandLevel(r.level) ? r.level : 'none',
    destinations: Array.isArray(destinations) ? destinations.filter((d): d is string => typeof d === 'string') : [],
    future: r.future === 'auto' ? 'auto' : 'ask',
    sendsPerDay: Number(r.sends_per_day), signupsPerMonth: Number(r.signups_per_month), mode: r.mode === 'confirm' ? 'confirm' : 'auto',
    acks: Array.isArray(acks) ? acks.filter((a): a is { destination: string; version: string } => typeof a?.destination === 'string' && typeof a?.version === 'string') : [],
    textVersion: str(r.text_version), agreedAt: Number(r.agreed_at), expiresAt: Number(r.expires_at), revokedAt: numOrNull(r.revoked_at),
    permanent: Number(r.expires_at) === NOAH_MANDATE_UNTIL_REVOKED,
  };
}
export type HandCallRow = {
  id: string; ownerId: string; agentId: string; runId: string; seq: number; hand: string; destination: string; targetKey: string | null;
  argsDigest: string; mandateId: string | null; decision: HandDecision; reason: string | null; state: HandCallState; createdAt: number; settledAt: number | null;
  /** 返信と納品だけ: その 1 件の今の段（noah_hand_after_items の state）。recent だけが入れる。 */
  after?: string;
};
/**
 * 本人が送らなかった返信・納品の理由。手の記録の reason は、足した後に書き換えられない（表の trigger）ので、1 件の段（declined・expired）から読む。
 * どちらも、売り場の失敗ではない（害の合図に数えない）。
 */
export const HAND_UNSENT_REASON: Readonly<Record<string, string>> = Object.freeze({ declined: 'owner_declined', expired: 'expired_unsent' });
const callOf = (r: Row): HandCallRow => ({
  id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), runId: str(r.run_id), seq: Number(r.seq), hand: str(r.hand),
  destination: str(r.destination), targetKey: strOrNull(r.target_key), argsDigest: str(r.args_digest), mandateId: strOrNull(r.mandate_id),
  decision: str(r.decision) as HandDecision, reason: strOrNull(r.reason), state: str(r.state) as HandCallState,
  createdAt: Number(r.created_at), settledAt: numOrNull(r.settled_at),
});
/** 受注の後の、外へ出す 2 つの手（返信・納品）。1 件が noah_hand_after_items に入る前に止まった物は、外へ出していない。 */
export const AFTER_SEND_HANDS: readonly HandName[] = ['earn.reply.send', 'earn.delivery.submit'];
const lacks = (error: unknown, table: string) => error instanceof Error && error.message.includes(`no such table: ${table}`);
const ITEMS = 'noah_hand_after_items', DISPATCHES = 'noah_hand_dispatches', SCORINGS = 'noah_proposal_scorings';
/** 後から足した表（0095・0121・0141）が、まだ無い時は、その表を外して、もう一度読む。work には、今ある表の名前だけを渡す。 */
async function withTables<T>(names: readonly string[], work: (tables: readonly string[]) => Promise<T>): Promise<T> {
  let tables = names;
  for (;;) {
    try { return await work(tables); }
    catch (error) {
      const absent = tables.find((name) => lacks(error, name));
      if (!absent) throw error;
      tables = tables.filter((name) => name !== absent);
    }
  }
}
export type HandNewCall = Omit<HandCallRow, 'settledAt' | 'after'>;
export type HandBrakeRow = { id: string; scope: string; reason: string; setBy: 'operator' | 'auto'; setAt: number; clearedAt: number | null };

export type NoahHandsStore = ReturnType<typeof createNoahHandsStore>;
export function createNoahHandsStore(deps: { db: D1Database | null | undefined }) {
  const db = () => { if (!deps.db) throw new NoahHandsUnavailable(); return deps.db; };
  const readDb = () => deps.db ?? null;
  const insertCall = (c: HandNewCall, extra: string) => db().prepare(`INSERT INTO noah_hand_calls (${CALL_COLUMNS})
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL WHERE ${RUNNING}${extra}
    ON CONFLICT DO NOTHING`);
  const callArgs = (c: HandNewCall) => [c.id, c.ownerId, c.agentId, c.runId, c.seq, c.hand, c.destination, c.targetKey, c.argsDigest, c.mandateId, c.decision, c.reason, c.state, c.createdAt, c.ownerId, c.agentId, c.runId];
  /** 委任状に、範囲の行を付ける。範囲の表が無いと分かった後は、読みに行かない。 */
  let scopesMissing = false;
  async function scoped(d: D1Database, list: HandMandate[]): Promise<ScopedMandate[]> {
    if (scopesMissing) return list;
    const out = await attachMandateScopes(d, list);
    scopesMissing = out.missing;
    return out.mandates;
  }

  return {
    async available(): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => { await d.prepare('SELECT 1 FROM noah_hand_calls LIMIT 1').first(); await d.prepare('SELECT 1 FROM noah_mandates LIMIT 1').first(); return true; }, false);
    },
    // ---------------- 委任状 ----------------
    /** 止めていない委任状。無ければ、いちばん新しい委任状（止めた物。門が revoked を返すため）。どちらも無ければ null。前の版の文への同意は使えないので、無い物と同じに読む。 */
    async mandate(ownerId: string, agentId: string): Promise<ScopedMandate | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => {
        const row = await d.prepare(`SELECT ${MANDATE_COLUMNS} FROM noah_mandates WHERE owner_id = ? AND agent_id = ? AND text_version = ? ORDER BY (revoked_at IS NULL) DESC, agreed_at DESC, id DESC LIMIT 1`).bind(ownerId, agentId, NOAH_MANDATE_TEXT_VERSION).first<Row>();
        return row ? (await scoped(d, [mandateOf(row)]))[0] : null;
      }, null);
    },
    /** 止めていないのに使えない委任状（期限切れ・前の版の文への同意）の id。本人が止めた物は返さない。 */
    async lapsedMandate(ownerId: string, agentId: string, now: number): Promise<string | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => strOrNull((await d.prepare('SELECT id FROM noah_mandates WHERE owner_id = ? AND agent_id = ? AND revoked_at IS NULL AND (expires_at <= ? OR text_version <> ?) LIMIT 1')
        .bind(ownerId, agentId, now, NOAH_MANDATE_TEXT_VERSION).first<Row>())?.id), null);
    },
    async mandates(ownerId: string): Promise<ScopedMandate[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => scoped(d, (await all(d.prepare(`SELECT ${MANDATE_COLUMNS} FROM noah_mandates WHERE owner_id = ? ORDER BY agreed_at DESC, id DESC LIMIT 50`).bind(ownerId))).map(mandateOf)), []);
    },
    /**
     * 同意する。前の委任状に止めた時刻を入れてから、新しい物を足す（1 つのまとまり）。
     * also は、同じまとまりで続けて流す文（委任状の範囲の行。lib/noah-hand-terms.ts の mandateScopeStatement）。
     */
    async agree(m: Omit<HandMandate, 'revokedAt'>, also: D1PreparedStatement[] = []): Promise<void> {
      await write(async () => {
        const d = db();
        await d.batch([
          d.prepare('UPDATE noah_mandates SET revoked_at = ? WHERE owner_id = ? AND agent_id = ? AND revoked_at IS NULL').bind(m.agreedAt, m.ownerId, m.agentId),
          d.prepare(`INSERT INTO noah_mandates (${MANDATE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`)
            .bind(m.id, m.ownerId, m.agentId, m.designDigest, JSON.stringify(m.hands), m.level, JSON.stringify(m.destinations), m.future, m.sendsPerDay, m.signupsPerMonth, m.mode, JSON.stringify(m.acks), m.textVersion, m.agreedAt, m.expiresAt),
          ...also,
        ]);
      });
    },
    /** 止める。止めた時 true。 */
    async revoke(ownerId: string, agentId: string, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare('UPDATE noah_mandates SET revoked_at = ? WHERE owner_id = ? AND agent_id = ? AND revoked_at IS NULL').bind(now, ownerId, agentId).run()));
    },
    // ---------------- 手を持つ実行 ----------------
    async markRun(input: { runId: string; ownerId: string; agentId: string; mandateId: string; designDigest: string; now: number }): Promise<void> {
      await write(async () => db().prepare('INSERT INTO noah_hand_runs (run_id, owner_id, agent_id, mandate_id, design_digest, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(run_id) DO NOTHING')
        .bind(input.runId, input.ownerId, input.agentId, input.mandateId, input.designDigest, input.now).run());
    },
    async run(ownerId: string, agentId: string, runId: string): Promise<{ mandateId: string; designDigest: string } | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => {
        const row = await d.prepare('SELECT mandate_id, design_digest FROM noah_hand_runs WHERE run_id = ? AND owner_id = ? AND agent_id = ?').bind(runId, ownerId, agentId).first<Row>();
        return row ? { mandateId: str(row.mandate_id), designDigest: str(row.design_digest) } : null;
      }, null);
    },
    // ---------------- 手の記録 ----------------
    /** 同じ本人・同じ手・同じ相手・同じ対象の、skipped でない行の state。 */
    async previous(ownerId: string, hand: string, destination: string, targetKey: string): Promise<HandCallState | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => strOrNull((await d.prepare(`SELECT state FROM noah_hand_calls WHERE owner_id = ? AND hand = ? AND destination = ? AND target_key = ? AND state <> 'skipped' LIMIT 1`)
        .bind(ownerId, hand, destination, targetKey).first<Row>())?.state) as HandCallState | null, null);
    },
    /** 直前の 24 時間に出した、その手（応募・返信・納品のどれか。省くと応募）だけの数と、直前の 30 日の新しい登録の数（本人と Agent ごと。skipped は数えない）。返信と納品は、応募の数に入れない。 */
    async counts(ownerId: string, agentId: string, since: { sendsSince: number; signupsSince: number }, hand: HandName = 'earn.proposal.send'): Promise<{ sendsToday: number; signupsThisMonth: number }> {
      const d = readDb(); if (!d) return { sendsToday: 0, signupsThisMonth: 0 };
      return read(async () => {
        const row = await d.prepare(`SELECT
            (SELECT count(*) FROM noah_hand_calls WHERE owner_id = ? AND agent_id = ? AND state <> 'skipped' AND hand = ? AND created_at > ?) AS sends,
            (SELECT count(*) FROM noah_hand_calls WHERE owner_id = ? AND agent_id = ? AND state <> 'skipped' AND hand IN (${inList(IDENTITY_HANDS)}) AND created_at > ?) AS signups`)
          .bind(ownerId, agentId, hand, since.sendsSince, ownerId, agentId, since.signupsSince).first<Row>();
        return { sendsToday: Number(row?.sends ?? 0), signupsThisMonth: Number(row?.signups ?? 0) };
      }, { sendsToday: 0, signupsThisMonth: 0 });
    },
    /**
     * 動かす前に claimed の行を足す。足した時だけ true（その時だけ実行する役を呼ぶ）。
     * 守り（同じ 1 つの文）: 実行の印がまだ付いている・同じ実行の同じ番が無い・同じ対象の行が無い・直前の 24 時間と 30 日の数の内（本人と Agent ごと）・
     * その委任状が止めていなくて期限の内・その範囲（全体・相手・本人・組）に外していないブレーキが無い（止める操作と同時に来ても、ここで閉じる）。
     * 応募は、同じまとまりで（本人・売り場・募集の番号）の鍵も取る。鍵をもう持っている時・同じ募集に応募できる人数に達した時・
     * その売り場の 24 時間の数に達した時は、行を足さない（数は lib/noah-hand-caps.ts の表。鍵の表がまだ無い時は、この段を飛ばす）。
     */
    async claim(call: HandNewCall, guard: { mandateId: string; now: number; brakeScopes: string[]; sendsPerDay: number; signupsPerMonth: number; sendsSince: number; signupsSince: number }): Promise<boolean> {
      return write(async () => {
        const kind = isHandName(call.hand) ? NOAH_HAND_LEDGER[call.hand as HandName].kind : 'read';
        let extra = ` AND EXISTS (SELECT 1 FROM noah_mandates m WHERE m.id = ? AND m.owner_id = ? AND m.revoked_at IS NULL AND m.expires_at > ?)
          AND NOT EXISTS (SELECT 1 FROM noah_hand_brakes b WHERE ${handBrakeOn('?')} AND b.scope IN (${guard.brakeScopes.map(() => '?').join(', ')}))`;
        const args: unknown[] = [guard.mandateId, call.ownerId, guard.now, guard.now, ...guard.brakeScopes];
        if (kind === 'send') {
          extra += ` AND (SELECT count(*) FROM noah_hand_calls c WHERE c.owner_id = ? AND c.agent_id = ? AND c.state <> 'skipped' AND c.hand = ? AND c.created_at > ?) < ?`;
          args.push(call.ownerId, call.agentId, call.hand, guard.sendsSince, handDayLimit(call.hand as HandName, guard.sendsPerDay));
        } else if (kind === 'identity') {
          extra += ` AND (SELECT count(*) FROM noah_hand_calls c WHERE c.owner_id = ? AND c.agent_id = ? AND c.state <> 'skipped' AND c.hand IN (${inList(IDENTITY_HANDS)}) AND c.created_at > ?) < ?`;
          args.push(call.ownerId, call.agentId, guard.signupsSince, guard.signupsPerMonth);
        }
        const key = call.hand === 'earn.proposal.send' && call.targetKey ? applicationKey(call.destination, call.targetKey) : null;
        if (key) {
          const d = db();
          const taking = applicationClaim(d, { ownerId: call.ownerId, callId: call.id, key, now: guard.now });
          try {
            const [row] = await d.batch([insertCall(call, extra + taking.where).bind(...callArgs(call), ...args, ...taking.args), taking.after]);
            return changed(row);
          } catch (error) { if (!applicationsMissing(error)) throw error; }
        }
        return changed(await insertCall(call, extra).bind(...callArgs(call), ...args).run());
      });
    },
    /** 応募の鍵と、売り場ごとの数の今の様子（門に渡す）。鍵の表がまだ無い時・売り場の表に無い相手は null。 */
    async application(ownerId: string, destination: string, posting: string, now: number): Promise<HandApplicationUse | null> {
      const d = readDb(); const key = applicationKey(destination, posting);
      if (!d || !key) return null;
      return read(() => applicationUse(d, ownerId, key, now), null);
    },
    /** 動かさなかった（skip・ask）行を足す。同じ実行の同じ番があれば、足さない。 */
    async record(call: HandNewCall): Promise<boolean> {
      return write(async () => changed(await insertCall(call, '').bind(...callArgs(call)).run()));
    },
    async bySeq(runId: string, seq: number): Promise<HandCallRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${CALL_COLUMNS} FROM noah_hand_calls WHERE run_id = ? AND seq = ?`).bind(runId, seq).first<Row>(); return row ? callOf(row) : null; }, null);
    },
    /** claimed の行の state を進める（1 回だけ）。進めた時 true。 */
    async settle(id: string, state: 'sent' | 'failed' | 'unknown', now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare(`UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ? AND state = 'claimed'`).bind(state, now, id).run()));
    },
    /**
     * もう動いていない実行で claimed のまま残った行（受ける途中で落ちた）を unknown にする。送り直さない。
     * 本人のパソコンへ渡して結果を待っている行（作業票 350 の箱）と、案を比べている途中の行（作業票 361）も、外す。返信・納品のうち、本人が送るのを待っている行・送っている途中の行・売り場の記録で確かめている行も、外す（進めるのは lib/noah-hands-after-store.ts）。
     * どの表も、まだ無い時は、その条件を付けない。
     * 今の実行の行と、まだ実行の印が付いている実行の行は、外す（動いている手を先に unknown にしない）。
     */
    async staleToUnknown(ownerId: string, exceptRunId: string, now: number): Promise<number> {
      const d = readDb(); if (!d) return 0;
      const mark = async (extra: string) => Number((await d.prepare(`UPDATE noah_hand_calls SET state = 'unknown', settled_at = ? WHERE owner_id = ? AND state = 'claimed' AND run_id <> ?
          AND run_id NOT IN (SELECT a.running_run_id FROM noah_standing_agents a WHERE a.running_run_id IS NOT NULL)${extra}`).bind(now, ownerId, exceptRunId).run()).meta?.changes ?? 0);
      return read(async () => {
        // 案を比べるのは 72 時間まで。4 日たっても残る行は、進める役が閉じている（設定を途中で閉じた時）ので、ほかと同じに unknown にする。
        const waiting: Record<string, string> = {
          [DISPATCHES]: "SELECT call_id FROM noah_hand_dispatches WHERE state IN ('waiting', 'taken')",
          [SCORINGS]: `SELECT call_id FROM noah_proposal_scorings WHERE state IN ('drafting', 'judging', 'choosing') AND created_at > ${Math.trunc(now) - 4 * 86_400_000}`,
          [ITEMS]: "SELECT call_id FROM noah_hand_after_items WHERE state IN ('sending', 'waiting_owner') OR (state = 'unknown' AND check_after IS NOT NULL)",
        };
        return withTables(Object.keys(waiting), (tables) => mark(tables.map((name) => ` AND id NOT IN (${waiting[name]})`).join('')));
      }, 0);
    },
    // ---------------- 読んだ募集 ----------------
    /** 読んだ募集を置く（同じ募集は、判定と時刻を新しくする）。 */
    async putPostings(input: { ownerId: string; agentId: string; source: string; now: number; postings: { posting: string; propose: boolean; floorYen: number | null }[] }): Promise<void> {
      if (!input.postings.length) return;
      await write(async () => {
        const d = db();
        await d.batch(input.postings.map((p) => d.prepare(`INSERT INTO noah_hand_postings (owner_id, agent_id, source, posting, decision, floor_yen, read_at) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(owner_id, agent_id, source, posting) DO UPDATE SET decision = excluded.decision, floor_yen = excluded.floor_yen, read_at = excluded.read_at`)
          .bind(input.ownerId, input.agentId, input.source, p.posting, p.propose ? 'propose' : 'skip', p.floorYen, input.now)));
      });
    },
    async posting(ownerId: string, agentId: string, source: string, posting: string): Promise<HandPostingRecord | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => {
        const row = await d.prepare('SELECT decision, floor_yen, read_at FROM noah_hand_postings WHERE owner_id = ? AND agent_id = ? AND source = ? AND posting = ?').bind(ownerId, agentId, source, posting).first<Row>();
        return row ? { decision: row.decision === 'propose' ? 'propose' : 'skip', floorYen: numOrNull(row.floor_yen), readAt: Number(row.read_at) } : null;
      }, null);
    },
    /** 本人の 1 行（本人で絞る）。 */
    async call(ownerId: string, id: string): Promise<HandCallRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${CALL_COLUMNS} FROM noah_hand_calls WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? callOf(row) : null; }, null);
    },
    async recent(ownerId: string, limit: number, agentId?: string): Promise<HandCallRow[]> {
      const d = readDb(); if (!d) return [];
      const where = agentId === undefined ? '' : ' AND agent_id = ?';
      const list = async (after: string) => (await all(d.prepare(`SELECT ${CALL_COLUMNS}${after} FROM noah_hand_calls WHERE owner_id = ?${where} ORDER BY created_at DESC, run_id DESC, seq DESC LIMIT ?`)
        .bind(ownerId, ...(agentId === undefined ? [] : [agentId]), limit))).map((r): HandCallRow => {
        const call = callOf(r), stage = str(r.after_state);
        return stage ? { ...call, reason: call.reason ?? (call.state === 'failed' ? HAND_UNSENT_REASON[stage] ?? null : null), after: stage } : call;
      });
      return read(async () => {
        try { return await list(`, (SELECT i.state FROM ${ITEMS} i WHERE i.call_id = noah_hand_calls.id) AS after_state`); }
        catch (error) { if (lacks(error, ITEMS)) return list(''); throw error; }
      }, []);
    },
    /** 1 日のまとめの中身: 今日（UTC）より前で、最後に外へ送り終えた日と、手ごとの数（読む手は数えない）。無ければ null。 */
    async lastSends(ownerId: string, now: number, agentId?: string): Promise<{ day: string; counts: { hand: string; count: number }[] } | null> {
      const d = readDb(); if (!d) return null;
      const where = `owner_id = ?${agentId === undefined ? '' : ' AND agent_id = ?'} AND state = 'sent' AND hand IN (${inList([...SEND_HANDS, ...IDENTITY_HANDS])})`, args = [ownerId, ...(agentId === undefined ? [] : [agentId])];
      return read(async () => {
        const last = numOrNull((await d.prepare(`SELECT MAX(settled_at) AS at FROM noah_hand_calls WHERE ${where} AND settled_at < ?`).bind(...args, noahTrustDayStart(now)).first<Row>())?.at);
        if (last === null) return null;
        const from = noahTrustDayStart(last);
        return {
          day: noahTrustDay(last),
          counts: (await all(d.prepare(`SELECT hand, COUNT(*) AS n FROM noah_hand_calls WHERE ${where} AND settled_at >= ? AND settled_at < ? GROUP BY hand ORDER BY n DESC, hand`).bind(...args, from, from + 86_400_000))).map((r) => ({ hand: str(r.hand), count: Number(r.n) })),
        };
      }, null);
    },
    /**
     * 同じ本人・同じ相手の、動かした行の新しい順の state（n 件まで。害の合図が読む）。数えるのは、外へ出した物の結果だけ:
     * - 箱で待ったまま、送らずに閉じた応募（期限切れ・取り止め）と、本人が「送らない」と答えた応募（端末の無い行）は、失敗ではないので、飛ばす。
     * - 入金を読み戻す手のうち、受注を指さない頼み（Noah の中の記録だけを読む。lib/noah-hands.ts の handReadsInside）は、相手の害ではないので、飛ばす。手の記録に引数は無いので、引数の印で見分ける。
     * - 返信と納品のうち、1 件（noah_hand_after_items）が無いまま failed・unknown になった物は、外へ出していないので、飛ばす（検収で落ちた・応募の記録が無い・表が無い・数の上限）。
     * - 本人が送らなかった返信・納品（送らないと決めた・期限が来た）は、売り場の失敗ではないので、飛ばす。売り場が受け付けなかった後に回った物（send_failed）は、数える。
     * - まだ確かめている途中（手の記録は claimed・1 件は unknown）の物は、unknown と数える。
     * hands を渡すと、その手の行だけを見る（ほかの手の結果は、数えないし、続きを切りもしない）。省くと、全部の手。どちらの表も、まだ無い時は、その条件を付けない。
     */
    async streak(ownerId: string, destination: string, n: number, hands?: readonly HandName[]): Promise<HandCallState[]> {
      const d = readDb(); if (!d) return [];
      const after = inList(AFTER_SEND_HANDS), only = hands ? ` AND c.hand IN (${inList(hands)})` : '';
      const inside = await Promise.all(NOAH_INSIDE_HANDS.map((hand) => handArgsDigest(hand, { source: destination })));
      return read(() => withTables([DISPATCHES, ITEMS], async (tables) => {
        const items = tables.includes(ITEMS);
        const where = `${items ? `(c.state <> 'claimed' OR i.state = 'unknown')
          AND NOT (c.hand IN (${after}) AND c.state IN ('failed', 'unknown') AND i.call_id IS NULL)
          AND NOT (coalesce(i.state, '') IN ('declined', 'expired') AND coalesce(i.why, '') <> 'send_failed')`
          : `c.state <> 'claimed' AND NOT (c.hand IN (${after}) AND c.state IN ('failed', 'unknown'))`}
          AND NOT (c.hand IN (${inList(NOAH_INSIDE_HANDS)}) AND c.args_digest IN (${inside.map(() => '?').join(', ')}))${tables.includes(DISPATCHES)
          ? " AND NOT (c.state = 'failed' AND EXISTS (SELECT 1 FROM noah_hand_dispatches b WHERE b.call_id = c.id AND (b.state = 'expired' OR b.device_id IS NULL)))" : ''}`;
        return (await all(d.prepare(`SELECT ${items ? "CASE WHEN c.state = 'claimed' THEN 'unknown' ELSE c.state END" : 'c.state'} AS state FROM noah_hand_calls c${items ? ` LEFT JOIN ${ITEMS} i ON i.call_id = c.id` : ''}
          WHERE c.owner_id = ? AND c.destination = ? AND c.decision = 'run'${only} AND ${where}
          ORDER BY coalesce(c.settled_at, c.created_at) DESC, c.created_at DESC LIMIT ?`).bind(ownerId, destination, ...inside, n))).map((r) => str(r.state) as HandCallState);
      }), []);
    },
    // ---------------- ブレーキ ----------------
    /** 今も掛かっているブレーキ（now で、時間が過ぎた自動の物を外して読む）。 */
    async brakes(now: number): Promise<HandBrakeRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT b.id, b.scope, b.reason, b.set_by, b.set_at, b.cleared_at FROM noah_hand_brakes b WHERE ${handBrakeOn('?')} ORDER BY b.set_at, b.id LIMIT 500`).bind(now)))
        .map((r) => ({ id: str(r.id), scope: str(r.scope), reason: str(r.reason), setBy: r.set_by === 'auto' ? 'auto' as const : 'operator' as const, setAt: Number(r.set_at), clearedAt: numOrNull(r.cleared_at) })), []);
    },
    /**
     * 掛ける。もう掛かっていれば何もしない。掛けた時 true。
     * 先に、同じ範囲の、時間が過ぎて外れた行に外した時刻を書く（もう一度掛けられるように）。運営が掛ける時は、時間で外れる行も置き換える（運営が掛けた物が、時間で外れないように）。
     */
    async setBrake(input: { id: string; scope: string; reason: string; setBy: 'operator' | 'auto'; now: number }): Promise<boolean> {
      return write(async () => {
        const d = db();
        const [, set] = await d.batch([
          d.prepare(`UPDATE noah_hand_brakes AS b SET cleared_at = ? WHERE b.scope = ? AND b.cleared_at IS NULL
            AND (NOT (${handBrakeOn('?')}) OR (? = 'operator' AND b.set_by = 'auto' AND substr(b.scope, 1, 12) = 'destination:'))`).bind(input.now, input.scope, input.now, input.setBy),
          d.prepare('INSERT INTO noah_hand_brakes (id, scope, reason, set_by, set_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(input.id, input.scope, input.reason, input.setBy, input.now),
        ]);
        return changed(set);
      });
    },
    async clearBrake(scope: string, now: number): Promise<boolean> {
      return write(async () => changed(await db().prepare('UPDATE noah_hand_brakes SET cleared_at = ? WHERE scope = ? AND cleared_at IS NULL').bind(now, scope).run()));
    },
  };
}
