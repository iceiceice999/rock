/**
 * 受注の後の手の保存（W-noah-job-fetch-3）。表は drizzle/0104_noah_hand_after.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は NoahHandsUnavailable（503 setup-required）を投げる。
 * 2 回出さない守りは、表の一意の索引でする（返信と納品は、本人・種類・売り場・受注・番号。着金は、本人と着金・本人と受注・本人と売り場と入金の記録）。
 * 置くのは、文の暗号と、番号の HMAC だけ。相手の文・返信の文・納品物・生の番号を、暗号でない形で置かない。
 */
import { NOAH_AFTER_LIMITS as L, AFTER_KIND_HAND, markPaymentRow, type AfterItemState, type AfterKind, type AfterPayment, type AfterPaymentFields, type AfterWay, type AfterWhy } from './noah-hands-after.ts';
import { NoahHandsUnavailable, handBrakeOn } from './noah-hands-store.ts';

const missing = (error: unknown) => error instanceof Error && /no such table: noah_(?:hand_|mandates)/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahHandsUnavailable(); throw error; }
}
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const changes = (r: { meta?: { changes?: number } } | undefined) => Number(r?.meta?.changes ?? 0);
const rows = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];

export type AfterItemRef = { callId: string; ownerId: string; agentId: string; runId: string; seq: number; kind: AfterKind; source: string; order: string; item: string };
export type AfterItemRow = AfterItemRef & { way: AfterWay; why: AfterWhy | null; cipher: string | null; sha256: string; state: AfterItemState; checks: number; checkAfter: number | null; createdAt: number; expiresAt: number };
const ITEM = `i.call_id, i.owner_id, i.agent_id, c.run_id, c.seq, i.kind, i.source, i.order_key, i.item_key, i.way, i.why, i.payload_cipher, i.payload_sha256, i.state, i.checks, i.check_after, i.created_at, i.expires_at`;
const FROM_ITEM = 'FROM noah_hand_after_items i JOIN noah_hand_calls c ON c.id = i.call_id';
const itemOf = (r: Row): AfterItemRow => ({
  callId: str(r.call_id), ownerId: str(r.owner_id), agentId: str(r.agent_id), runId: str(r.run_id), seq: Number(r.seq), kind: r.kind === 'delivery' ? 'delivery' : 'reply',
  source: str(r.source), order: str(r.order_key), item: str(r.item_key), way: r.way === 'auto' ? 'auto' : 'owner', why: typeof r.why === 'string' ? r.why as AfterWhy : null,
  cipher: typeof r.payload_cipher === 'string' ? r.payload_cipher : null, sha256: str(r.payload_sha256), state: str(r.state) as AfterItemState,
  checks: Number(r.checks), checkAfter: r.check_after === null || r.check_after === undefined ? null : Number(r.check_after), createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
});
/** 手の記録（別名 c の行）の、本人・売り場に、今も掛かっているブレーキがある。at は、今の時刻を表す SQL。 */
const BRAKED = (at: string) => `EXISTS (SELECT 1 FROM noah_hand_brakes b WHERE ${handBrakeOn(at)}
        AND b.scope IN ('all', 'destination:' || c.destination, 'owner:' || c.owner_id, 'pair:' || c.owner_id || ':' || c.destination))`;
/**
 * 手の記録（別名 c の行）の委任状が、まだ生きていて、ブレーキが無い。bind は now の 1 つ。Noah が自分で送る 1 件を足す、同じ文の中で見る
 * （門を通った後、相手の文を読んでいる間・検収の間に、本人が止めた時と、ブレーキが掛かった時に、送らない）。
 * 出し直した委任状では、送らない（前の委任状は止まっている）。委任状の番号が無い行は、門からは来ない。その時も、その Agent の生きている委任状が要る。
 */
const SENDABLE = `EXISTS (SELECT 1 FROM noah_mandates m JOIN (SELECT ? AS at) n WHERE m.owner_id = c.owner_id AND m.agent_id = c.agent_id AND m.id = coalesce(c.mandate_id, m.id)
      AND m.revoked_at IS NULL AND m.expires_at > n.at AND NOT ${BRAKED('n.at')})`;
/**
 * 同じ本人・同じ受注（別名 c の手の記録の本人。bind は 売り場・受注）に、まだ片付いていない返信がある: 本人が送るのを待っている・送っている途中・届いたかを確かめている。Noah が自分で返信する 1 件を足す、同じ文の中で見る。
 * どの Agent の物でも数える。委任状を出し直して一覧から消えた下書きも数える（相手の話に、本人がまだ答えていない事は、変わらないため）。片付くのは、本人の答え・届いた印・期限（72 時間）。
 */
const REPLY_OPEN = `EXISTS (SELECT 1 FROM noah_hand_after_items p WHERE p.owner_id = c.owner_id AND p.kind = 'reply' AND p.source = ? AND p.order_key = ?
      AND (p.state IN ('sending', 'waiting_owner') OR (p.state = 'unknown' AND p.payload_cipher IS NOT NULL)))`;
/** 1 件（表の別名 i の行）の委任状が、まだ生きている。bind は now の 1 つ。 */
const MANDATED = 'EXISTS (SELECT 1 FROM noah_hand_calls l JOIN noah_mandates m ON m.id = l.mandate_id AND m.owner_id = l.owner_id WHERE l.id = i.call_id AND l.owner_id = i.owner_id AND m.revoked_at IS NULL AND m.expires_at > ?)';
/** 本人が送るのを待っている返信（表の別名 i の行。本人は ? か列の名前）。bind は、（本人・）売り場・受注・now・now。 */
const DRAFTS = (owner: string) => `SELECT 1 AS found FROM noah_hand_after_items i WHERE i.owner_id = ${owner} AND i.kind = 'reply' AND i.source = ? AND i.order_key = ? AND i.state = 'waiting_owner' AND i.expires_at > ? AND ${MANDATED}`;
/**
 * 生きている委任状があり、その売り場に掛かっているブレーキが無い。bind は now の 1 つ。見るのは、本人の一覧に出す前だけ。
 * 本人の答え（ownerReport）を受ける時は見ない: 本人が売り場でもう送った事は、委任状を止めた後でも・ブレーキの間でも、起きた事なので、そのまま受ける。
 */
const LIVE = `EXISTS (SELECT 1 FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id AND m.owner_id = c.owner_id JOIN (SELECT ? AS at) n
    WHERE c.id = noah_hand_after_items.call_id AND c.owner_id = noah_hand_after_items.owner_id AND m.revoked_at IS NULL AND m.expires_at > n.at
      AND NOT ${BRAKED('n.at')})`;

export type { AfterPayment } from './noah-hands-after.ts';
const PAYMENT = 'id, owner_id, agent_id, source, order_key, gross_yen, fee_yen, bank_yen, paid_on, posted_on, reconciled_at';
const paymentOf = (r: Row): AfterPayment => markPaymentRow({
  id: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), source: str(r.source), order: str(r.order_key), grossYen: Number(r.gross_yen), feeYen: Number(r.fee_yen),
  bankYen: Number(r.bank_yen), paidOn: str(r.paid_on), postedOn: str(r.posted_on), reconciledAt: Number(r.reconciled_at),
});

/** 1 件の終わりの段と、手の記録（noah_hand_calls）の state の対。本人が送らなかった物は、送っていないので failed。 */
const CALL_STATE = Object.freeze({ sent: 'sent', failed: 'failed', declined: 'failed', expired: 'failed', unknown: 'unknown' } as const);
/** 1 つの問い合わせに入れる印の数（D1 が 1 つの文で受ける値の数の上限 100 より、小さくする）。 */
const DIGESTS_PER_QUERY = 50;

export type NoahHandsAfterStore = ReturnType<typeof createNoahHandsAfterStore>;
export function createNoahHandsAfterStore(deps: { db: D1Database | null | undefined }) {
  const db = () => { if (!deps.db) throw new NoahHandsUnavailable(); return deps.db; };
  const readDb = () => deps.db ?? null;
  /**
   * 1 件を進める文と、手の記録を進める文を、同じ 1 つのまとまりで流す（1 件だけ・手の記録だけが進んだ形を残さない）。1 件を進めた時 true。
   * 手の記録は、claimed の物だけが 1 回だけ進む（もう決まっている物は、変えない）。where は、1 件を進める文と同じ条件。
   */
  async function settle(callId: string, to: keyof typeof CALL_STATE, now: number, item: D1PreparedStatement, where: string, args: unknown[]): Promise<boolean> {
    const [, moved] = await db().batch([
      db().prepare(`UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ? AND state = 'claimed' AND EXISTS (SELECT 1 FROM noah_hand_after_items WHERE call_id = ? AND ${where})`).bind(CALL_STATE[to], now, callId, callId, ...args),
      item,
    ]);
    return changes(moved) > 0;
  }

  return {
    /** 表（0104）が 2 つともあるか（1 つの問い合わせで見る）。 */
    async available(): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => { await d.prepare('SELECT (SELECT 1 FROM noah_hand_after_items LIMIT 1) AS items, (SELECT 1 FROM noah_hand_payments LIMIT 1) AS payments').first(); return true; }, false);
    },
    /** その本人が、その売り場のその募集に、応募を送った記録があるか（受注の番号は、この記録がある番号だけ）。 */
    async proposalSent(ownerId: string, source: string, order: string): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!await d.prepare(`SELECT 1 AS found FROM noah_hand_calls WHERE owner_id = ? AND hand = 'earn.proposal.send' AND destination = ? AND target_key = ? AND state = 'sent' LIMIT 1`)
        .bind(ownerId, source, order).first(), false);
    },
    // ---------------- 返信と納品 ----------------
    /** 直前の 24 時間に、その本人のその Agent が出した数（種類ごと。送らなかった物・本人が送らないと決めた物も数える）。 */
    async count(ownerId: string, agentId: string, kind: AfterKind, since: number): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare('SELECT count(*) AS n FROM noah_hand_after_items WHERE owner_id = ? AND agent_id = ? AND kind = ? AND created_at > ?').bind(ownerId, agentId, kind, since).first<Row>())?.n ?? 0), 0);
    },
    /**
     * 1 件を足す。手の記録が claimed で、その手の行の時だけ。同じ鍵（本人・種類・売り場・受注・番号）がもう在れば、足さない（false）。
     * 数の上限も、同じ 1 つの文で見る（同時に来ても、上限を超えて入らない）。
     * Noah が自分で送る 1 件（sending）は、足す時に、生きている委任状があり、ブレーキが無い時だけ（SENDABLE）。at は、足す時の時刻（省くと now）。
     * それが返信なら、同じ受注に、まだ片付いていない返信が無い事も見る（REPLY_OPEN。値段の話が本人待ちの間に、次の文へ「承知しました」と出さない）。
     * single は、本人が送る返信の下書きを、同じ受注に 1 つだけにする時（相手の文を読む口が無い売り場）。待っている返信（replyWaiting と同じ条件）が無い時だけ足す。2 つの Agent が同時に頼んでも、下書きは 1 つ。
     */
    async add(input: { callId: string; kind: AfterKind; source: string; order: string; item: string; way: AfterWay; why: AfterWhy | null; payloadCipher: string; payloadSha256: string; state: 'sending' | 'waiting_owner'; now: number; perDay: number; at?: number; single?: boolean }): Promise<boolean> {
      const sending = input.state === 'sending', alone = sending && input.kind === 'reply', single = !sending && input.kind === 'reply' && input.single === true;
      return write(async () => changes(await db().prepare(`INSERT INTO noah_hand_after_items (call_id, owner_id, agent_id, kind, source, order_key, item_key, way, why, payload_cipher, payload_sha256, state, checks, check_after, created_at, expires_at)
        SELECT c.id, c.owner_id, c.agent_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ? FROM noah_hand_calls c WHERE c.id = ? AND c.state = 'claimed' AND c.hand = ? AND c.destination = ?
          AND (SELECT count(*) FROM noah_hand_after_items n WHERE n.owner_id = c.owner_id AND n.agent_id = c.agent_id AND n.kind = ? AND n.created_at > ?) < ?${sending ? ` AND ${SENDABLE}` : ''}${alone ? ` AND NOT ${REPLY_OPEN}` : ''}${single ? ` AND NOT EXISTS (${DRAFTS('c.owner_id')})` : ''}
        ON CONFLICT DO NOTHING`).bind(input.kind, input.source, input.order, input.item, input.way, input.why, input.payloadCipher, input.payloadSha256, input.state, input.now, input.now + L.ownerWaitMs,
        input.callId, AFTER_KIND_HAND[input.kind], input.source, input.kind, input.now - 86_400_000, input.perDay, ...(sending ? [input.at ?? input.now] : []), ...(alone ? [input.source, input.order] : []), ...(single ? [input.source, input.order, input.now, input.now] : [])).run()) > 0);
    },
    /** その手の記録で、今、Noah が自分で送ってよいか（add が入らなかった理由を分ける時に見る。条件は add と同じ）。 */
    async sendable(callId: string, at: number): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!await d.prepare(`SELECT 1 AS found FROM noah_hand_calls c WHERE c.id = ? AND ${SENDABLE}`).bind(callId, at).first(), false);
    },
    /** その手の記録の本人に、その受注の、まだ片付いていない返信があるか（条件は add と同じ）。 */
    async replyOpen(callId: string, source: string, order: string): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!await d.prepare(`SELECT 1 AS found FROM noah_hand_calls c WHERE c.id = ? AND ${REPLY_OPEN}`).bind(callId, source, order).first(), false);
    },
    /** 終わりの状態へ進める（1 回だけ）。手の記録も進める。文の暗号は消す。進めた時 true。 */
    async finish(callId: string, from: readonly AfterItemState[], to: 'sent' | 'failed' | 'declined' | 'expired', now: number): Promise<boolean> {
      const where = `state IN (${from.map(() => '?').join(', ')})`;
      return write(async () => settle(callId, to, now, db().prepare(`UPDATE noah_hand_after_items SET state = ?, payload_cipher = NULL, check_after = NULL, finished_at = ?, why = CASE WHEN state = 'unknown' THEN NULL ELSE why END WHERE call_id = ? AND ${where}`).bind(to, now, callId, ...from), where, [...from]));
    },
    /** 結果が分からない物にする（送り直さない）。checkAfter に、売り場の記録で確かめてよい時刻を置く。 */
    async markUnknown(callId: string, checkAfter: number | null): Promise<boolean> {
      return write(async () => changes(await db().prepare(`UPDATE noah_hand_after_items SET state = 'unknown', check_after = ? WHERE call_id = ? AND state = 'sending'`).bind(checkAfter, callId).run()) > 0);
    },
    /** 本人が送る一覧へ回す（Noah は、もう送らない）。why に理由の印を置く。 */
    async toOwner(callId: string, from: readonly AfterItemState[], why: AfterWhy): Promise<boolean> {
      return write(async () => changes(await db().prepare(`UPDATE noah_hand_after_items SET state = 'waiting_owner', why = ?, check_after = NULL WHERE call_id = ? AND payload_cipher IS NOT NULL AND state IN (${from.map(() => '?').join(', ')})`)
        .bind(why, callId, ...from).run()) > 0);
    },
    /** 確かめた回数を進める。3 回目の後は、もう確かめない（checkAfter が null）。その時は、手の記録を unknown にし、確かめ終えた時刻を finished_at に置く（下の venueDown が数える）。absent は、今回の返事が「無い」だったか（why に置き、次の確かめで見る）。 */
    async checked(callId: string, checks: number, checkAfter: number | null, now: number, absent = false): Promise<boolean> {
      const where = "state = 'unknown' AND checks < ?", done = checkAfter === null;
      return write(async () => {
        const next = db().prepare(`UPDATE noah_hand_after_items SET checks = ?, check_after = ?, finished_at = ?, why = ? WHERE call_id = ? AND ${where}`).bind(checks, checkAfter, done ? now : null, absent && !done ? 'not_delivered' : null, callId, checks);
        return done ? settle(callId, 'unknown', now, next, where, [checks]) : changes(await next.run()) > 0;
      });
    },
    /**
     * 売り場そのものが止まっていそうか。直近の時間の中に、違う本人 venueDownOwners 人以上で「3 回確かめても分からない」が起き、その間に、その売り場で Noah が自分で送って届いた物が 0 の時だけ true。
     * 本人が自分で送って「送った」と答えた物は、数えない（売り場の口が動いている証拠にならない）。Noah の送信が通らずに本人へ回り、本人が送った物（way は auto のまま、why に理由の印が残る）も、数えない。
     * 1 人の 1 件は、売り場が止まった証拠にならない。expires_at の条件は、古い行を読まないため（届いた時刻が中に入る行は、期限もその後にある）。
     */
    async venueDown(source: string, now: number): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      const since = now - L.venueDownWindowMs;
      return read(async () => {
        const r = await d.prepare(`SELECT
            (SELECT count(DISTINCT owner_id) FROM noah_hand_after_items WHERE state = 'unknown' AND expires_at > ? AND source = ? AND checks >= ? AND finished_at > ?) AS owners,
            (SELECT count(*) FROM noah_hand_after_items WHERE state = 'sent' AND way = 'auto' AND why IS NULL AND expires_at > ? AND source = ? AND finished_at > ?) AS sent`)
          .bind(since, source, L.checkDelaysMs.length, since, since, source, since).first<Row>();
        return Number(r?.owners ?? 0) >= L.venueDownOwners && Number(r?.sent ?? 0) === 0;
      }, false);
    },
    async item(callId: string): Promise<AfterItemRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const r = await d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.call_id = ?`).bind(callId).first<Row>(); return r ? itemOf(r) : null; }, null);
    },
    /** 本人が送るのを待っている物（生きている委任状の分だけ。止めた後・ブレーキの間は出さない）。 */
    async ownerWaiting(ownerId: string, agentId: string, now: number): Promise<AfterItemRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await rows(d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.owner_id = ? AND i.agent_id = ? AND i.state = 'waiting_owner' AND i.expires_at > ?
        AND ${LIVE.replaceAll('noah_hand_after_items', 'i')} ORDER BY i.created_at, i.call_id LIMIT ?`).bind(ownerId, agentId, now, now, L.ownerRows))).map(itemOf), []);
    },
    /** その受注に、本人が送るのを待っている返信が、もう在るか（本人の一覧に出ている物だけ）。 */
    async replyWaiting(ownerId: string, source: string, order: string, now: number): Promise<boolean> {
      const d = readDb(); if (!d) return false;
      return read(async () => !!await d.prepare(`${DRAFTS('?')} LIMIT 1`)
        .bind(ownerId, source, order, now, now).first(), false);
    },
    /** 本人の「送った」「送らない」。待っている本人の行だけ、1 回だけ進む。手の記録も進める。進めた時、その行。 */
    async ownerReport(ownerId: string, agentId: string, callId: string, result: 'sent' | 'declined', now: number): Promise<AfterItemRow | null> {
      return write(async () => {
        const d = db();
        const r = await d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.call_id = ? AND i.owner_id = ? AND i.agent_id = ?`).bind(callId, ownerId, agentId).first<Row>();
        if (!r) return null;
        const where = "owner_id = ? AND agent_id = ? AND state = 'waiting_owner' AND expires_at > ?", args = [ownerId, agentId, now];
        const moved = await settle(callId, result, now, d.prepare(`UPDATE noah_hand_after_items SET state = ?, payload_cipher = NULL, check_after = NULL, finished_at = ? WHERE call_id = ? AND ${where}`).bind(result, now, callId, ...args), where, args);
        return moved ? itemOf(r) : null;
      });
    },
    /** 見回りで見る物: 期限を過ぎた待ち・送っている途中のまま残った物・確かめる時刻が来た物。 */
    async due(now: number): Promise<{ expired: AfterItemRow[]; stale: AfterItemRow[]; checks: AfterItemRow[]; lapsed: AfterItemRow[] }> {
      const d = readDb(); const none = { expired: [], stale: [], checks: [], lapsed: [] };
      if (!d) return none;
      return read(async () => ({
        expired: (await rows(d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.state = 'waiting_owner' AND i.expires_at <= ? ORDER BY i.expires_at LIMIT ?`).bind(now, L.sweepRows))).map(itemOf),
        stale: (await rows(d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.state = 'sending' AND i.created_at <= ? ORDER BY i.created_at LIMIT ?`).bind(now - L.sendingStaleMs, L.sweepRows))).map(itemOf),
        checks: (await rows(d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.state = 'unknown' AND i.check_after IS NOT NULL AND i.check_after <= ? AND i.checks < 3 ORDER BY i.check_after LIMIT ?`).bind(now, L.sweepRows))).map(itemOf),
        // 確かめ切れなかった物は、期限の後に、文の暗号だけを消す（結果が分からない、という記録は残す）。
        lapsed: (await rows(d.prepare(`SELECT ${ITEM} ${FROM_ITEM} WHERE i.state = 'unknown' AND i.payload_cipher IS NOT NULL AND i.expires_at <= ? ORDER BY i.expires_at LIMIT ?`).bind(now, L.sweepRows))).map(itemOf),
      }), none);
    },
    /** 送っている途中のまま残った行（受ける途中で落ちた）を、結果が分からない物にする。送り直さない。 */
    async staleToUnknown(callId: string, now: number): Promise<boolean> {
      return write(async () => changes(await db().prepare(`UPDATE noah_hand_after_items SET state = 'unknown', check_after = ? WHERE call_id = ? AND state = 'sending' AND created_at <= ?`).bind(now, callId, now - L.sendingStaleMs).run()) > 0);
    },
    async dropLapsed(callId: string, now: number): Promise<boolean> {
      const where = "state = 'unknown' AND expires_at <= ?";
      return write(async () => settle(callId, 'unknown', now, db().prepare(`UPDATE noah_hand_after_items SET payload_cipher = NULL, check_after = NULL, finished_at = coalesce(finished_at, ?) WHERE call_id = ? AND ${where}`).bind(now, callId, now), where, [now]));
    },
    // ---------------- 照合が済んだ着金 ----------------
    async payment(ownerId: string, source: string, order: string): Promise<AfterPayment | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const r = await d.prepare(`SELECT ${PAYMENT} FROM noah_hand_payments WHERE owner_id = ? AND source = ? AND order_key = ?`).bind(ownerId, source, order).first<Row>(); return r ? paymentOf(r) : null; }, null);
    },
    /** もう別の受注に付いた着金の印と、もう使った売り場の入金の記録の印。どちらも、その本人の分だけを見る。 */
    async used(ownerId: string, source: string, input: { deposits: readonly string[]; payout: string }): Promise<{ deposits: Set<string>; payout: boolean }> {
      const d = readDb(); const none = { deposits: new Set<string>(), payout: false };
      if (!d) return none;
      return read(async () => {
        const taken = new Set<string>();
        // 渡された印は、全部確かめる（途中で切ると、もう付いた着金を「空いている」と数えてしまう）。1 つの問い合わせに入れる数だけを分ける。
        for (let i = 0; i < input.deposits.length; i += DIGESTS_PER_QUERY) {
          const part = input.deposits.slice(i, i + DIGESTS_PER_QUERY);
          for (const r of await rows(d.prepare(`SELECT deposit_digest FROM noah_hand_payments WHERE owner_id = ? AND deposit_digest IN (${part.map(() => '?').join(', ')})`).bind(ownerId, ...part))) taken.add(str(r.deposit_digest));
        }
        return { deposits: taken, payout: !!await d.prepare('SELECT 1 AS found FROM noah_hand_payments WHERE owner_id = ? AND source = ? AND payout_digest = ? LIMIT 1').bind(ownerId, source, input.payout).first() };
      }, none);
    },
    /**
     * 照合が済んだ着金を 1 つ足す。受注・着金・売り場の記録のどれかが、もう在れば足さない（false）。
     * 数の守り: 鍵（NOAH_HANDS_KEY）が替わった時と、銀行が着金の番号を付け替えた時は、同じ着金の印が別の値になり、一意の索引では止まらない。
     * だから、足す文の中で、もう付いた行の数を数える。同じ本人・同じ額の行が、銀行が今回返した着金の数より少ない時だけ足す（鍵にも番号にも頼らない）。
     * 数えるのは 2 通り: 同じ日の数（onDay。行は、どの売り場の物も数える）と、照らした期間 from 〜 until の全部の数（inRange。番号と一緒に、日付も動いた時のため。
     * 行は、振込の名義が同じ売り場 sources の物を数える）。着金の数は、照らす候補になった物だけを渡す（少ない方に倒す）。
     */
    async addPayment(p: Omit<AfterPaymentFields, 'reconciledAt'> & { payoutDigest: string; depositDigest: string; callId: string; now: number; seen: { onDay: number; from: string; until: string; inRange: number; sources: readonly string[] } }): Promise<boolean> {
      return write(async () => changes(await db().prepare(`INSERT INTO noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT count(*) FROM noah_hand_payments s WHERE s.owner_id = ? AND s.bank_yen = ? AND s.posted_on = ?) < ?
          AND (SELECT count(*) FROM noah_hand_payments r WHERE r.owner_id = ? AND r.bank_yen = ? AND r.posted_on BETWEEN ? AND ? AND r.source IN (${p.seen.sources.map(() => '?').join(', ')})) < ?
        ON CONFLICT DO NOTHING`)
        .bind(p.id, p.ownerId, p.agentId, p.source, p.order, p.payoutDigest, p.depositDigest, p.grossYen, p.feeYen, p.bankYen, p.paidOn, p.postedOn, p.callId, p.now,
          p.ownerId, p.bankYen, p.postedOn, p.seen.onDay, p.ownerId, p.bankYen, p.seen.from, p.seen.until, ...p.seen.sources, p.seen.inRange).run()) > 0);
    },
    /** 本人の、照合が済んだ着金（新しい順）。本人の画面と、成果・採点へ渡す所が読む。 */
    async payments(ownerId: string, options: { agentId?: string; since?: number; limit?: number } = {}): Promise<AfterPayment[]> {
      const d = readDb(); if (!d) return [];
      const where = `${options.agentId === undefined ? '' : ' AND agent_id = ?'}${options.since === undefined ? '' : ' AND reconciled_at > ?'}`;
      const args = [ownerId, ...(options.agentId === undefined ? [] : [options.agentId]), ...(options.since === undefined ? [] : [options.since]), Math.min(Math.max(options.limit ?? L.paymentRows, 1), 500)];
      return read(async () => (await rows(d.prepare(`SELECT ${PAYMENT} FROM noah_hand_payments WHERE owner_id = ?${where} ORDER BY reconciled_at DESC, id DESC LIMIT ?`).bind(...args))).map(paymentOf), []);
    },
  };
}
