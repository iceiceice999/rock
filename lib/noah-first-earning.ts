import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import { isNoahEarningVenue } from './noah-earning-venues.ts';

/**
 * 1 人について、1 か月（日本時間）に会社が持つ速い計算の上限。候補の数字（変えるのは本人）。
 * 使い切っても、入金の前なら試しは終わらない。順番を待つ無料の計算で続け、月が替わると戻る（R-noah-free-paid-03）。
 * 準備の段の 30 分は、この中の目安で、超えても止めない（画面の文だけ）。
 */
export const FIRST_EARNING_LIMIT_MS = 150 * 60_000;
const RUN_MS = NOAH_CLOUD_LIMITS.seconds * 1000;
const JST_MS = 9 * 3_600_000;

/** batch は、証拠の行を書く時だけ使う（読むだけ・実行枠だけの入口は prepare だけでよい）。 */
type Db = Pick<D1Database, 'prepare'> & Partial<Pick<D1Database, 'batch'>>;
type Stage = 'preparing' | 'contracted' | 'delivered' | 'payout_pending' | 'bank_reported' | 'bank_confirmed' | 'cancelled';
type Case = { stage: Stage; revision: number; amount_yen: number | null; bank_date: string | null };
type Run = { runtime: 'free' | 'managed'; reserved_ms: number; expires_at: number; charged_ms: number | null };
export type FirstEarningBudget = { ms: number; expiresAt: number };

/**
 * 「最初の入金」の証拠（R-noah-free-paid-03）。売り場はココナラに限らない。表は noah_first_earning_receipts（drizzle/0102）。
 * order は注文を確かめた記録で、着金ではない。最初の入金になるのは payout（売り場の払い出し）と bank（銀行の着金）だけ。
 * verifiedBy は、照合した別の担当者か、アキラ決済の払い出しの記録。本人の申告だけでは、行を作らない。
 */
export type NoahEarningEvidence = { venue: string; kind: 'order' | 'payout' | 'bank'; verifiedBy: string };
export type NoahEarningSource = Pick<NoahEarningEvidence, 'venue' | 'kind'>;
export const NOAH_COCONALA_VENUE = 'coconala';
/** アキラ決済の払い出し。担当者は書けない（決済の記録からだけ作る）。応援も、作った人へ払い出された時に、ここに入る。 */
export const NOAH_AKIRA_VENUE = 'akira';
/** 1 人の払い出しを読む数（月に 1 つなので、10 年分）。 */
const AKIRA_PAYOUTS = 120;
type Receipt = NoahEarningEvidence & { digest: string; amountYen: number; receivedOn: string };
type Payout = { id: string; amount: number; at: number };
type LiveReceipt = { id: string; venue: string; external_digest: string; from_stage: Stage };

const jstDate = (ms: number) => new Date(ms + JST_MS).toISOString().slice(0, 10);
/** 日本時間の、その月の始まり。 */
const jstMonthStart = (ms: number) => { const day = new Date(ms + JST_MS); return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1) - JST_MS; };
const uniqueFailure = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/.test(error.message);
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
const RECEIPTS_READY = new WeakSet<object>();
const evidenceName = (venue: string, kind: NoahEarningEvidence['kind'], reference: string) =>
  `noah-first-earning:${venue}-${kind === 'order' ? 'order' : 'payout'}:${reference.toLowerCase()}`;

/**
 * 照合の番号の印。HMAC-SHA256（鍵は NOAH_FIRST_EARNING_KEY、32 文字以上）。番号は短くて総当たりできるので、鍵の無いハッシュにはしない。
 * payout と bank は同じ着金なので、同じ印にする（種類を変えても 2 件にならない）。
 */
async function evidenceDigest(key: string, venue: string, kind: NoahEarningEvidence['kind'], reference: string) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', material, new TextEncoder().encode(`v2\0${evidenceName(venue, kind, reference)}`)));
}
/** 2026-12-25 より前の、ココナラの印（鍵の無い SHA-256）。新しくは書かない。前の行と同じ番号かを比べる時だけ計算する。 */
const legacyDigest = async (kind: NoahEarningEvidence['kind'], reference: string) =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(evidenceName(NOAH_COCONALA_VENUE, kind, reference))));

export function noahFirstEarningStore(db: Db, options: { evidenceKey?: string | null } = {}) {
  function firstEarning(scope: string) {
    return db.prepare('SELECT stage, revision, amount_yen, bank_date FROM noah_first_earnings WHERE owner_scope = ?')
      .bind(scope).first<Case>();
  }
  function requireKey() {
    const key = options.evidenceKey;
    if (!key || key.length < 32) throw new NoahAgentError('照合の番号を守る鍵（NOAH_FIRST_EARNING_KEY）がまだありません。', 503);
    return key;
  }

  /** 証拠の表（0102）があるか。無い間は、今までどおりココナラの照合だけを使う。 */
  async function receiptsReady() {
    if (!db.batch) return false;
    if (RECEIPTS_READY.has(db)) return true;
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_first_earning_receipts'").bind().first<{ name: string }>();
    if (row) RECEIPTS_READY.add(db);
    return !!row;
  }

  /** 前の形の印で、同じ番号がもう使われているか（ココナラだけ）。ほかの人の記録なら断る。 */
  async function refuseLegacy(scope: string, kind: NoahEarningEvidence['kind'], reference: string) {
    const digest = await legacyDigest(kind, reference);
    const row = await db.prepare(`SELECT owner_scope FROM noah_first_earnings WHERE ${kind === 'order' ? 'order_digest' : 'payout_digest'} = ? AND NOT (owner_scope = ? AND stage <> 'bank_confirmed')`)
      .bind(digest, scope).first<{ owner_scope: string }>();
    if (row) throw new NoahAgentError('この識別番号は記録済みです。', 409);
  }

  /** 進捗の更新と証拠の行を、1 つの batch で書く。証拠の行は、更新できる進捗がある時だけ作る（0 行なら、証拠も残らない）。 */
  async function confirmWithReceipt(scope: string, item: Receipt, now: number, revision: number) {
    const [, updated] = await db.batch!([
      db.prepare(`INSERT INTO noah_first_earning_receipts
          (id, owner_scope, venue, kind, external_digest, amount_yen, received_on, verified_by, verified_at, from_stage)
          SELECT ?, owner_scope, ?, ?, ?, ?, ?, ?, ?, stage FROM noah_first_earnings
           WHERE owner_scope=? AND revision=? AND stage NOT IN ('bank_confirmed','cancelled')`)
        .bind(crypto.randomUUID(), item.venue, item.kind, item.digest, item.amountYen, item.receivedOn, item.verifiedBy, now, scope, revision),
      // 注文の照合を通らない売り場では、注文の欄にも着金の印を入れる（表の決まりを満たすため。取り消す時に空へ戻す）。
      db.prepare(`UPDATE noah_first_earnings
          SET stage='bank_confirmed', order_digest=COALESCE(order_digest, ?), payout_digest=?, amount_yen=?, bank_date=?, reviewed_by=?, revision=revision+1, updated_at=?
          WHERE owner_scope=? AND revision=? AND stage NOT IN ('bank_confirmed','cancelled')`)
        .bind(item.digest, item.digest, item.amountYen, item.receivedOn, item.verifiedBy, now, scope, revision),
    ]);
    return updated.meta.changes === 1;
  }

  const liveReceipt = (scope: string) => db.prepare(`SELECT id, venue, external_digest, from_stage FROM noah_first_earning_receipts
    WHERE owner_scope=? AND kind IN ('payout','bank') AND voided_at IS NULL LIMIT 1`).bind(scope).first<LiveReceipt>();

  /** 着金の証拠を取り消し、その証拠の前の段へ戻す。番号も放すので、正しい人に付け直せる。行は消さず、取り消した時刻を残す。 */
  async function undoReceipt(scope: string, receipt: LiveReceipt, now: number, revision: number) {
    // 本人の報告の額と日付は、着金と一緒に消える。だから、報告の段からの物は、振込待ちへ戻す。
    const target: Stage = receipt.from_stage === 'bank_reported' ? 'payout_pending' : receipt.from_stage;
    const [updated] = await db.batch!([
      db.prepare(`UPDATE noah_first_earnings SET stage=?, amount_yen=NULL, bank_date=NULL, payout_digest=NULL,
          order_digest=CASE WHEN order_digest=payout_digest THEN NULL ELSE order_digest END, revision=revision+1, updated_at=?
          WHERE owner_scope=? AND revision=? AND stage='bank_confirmed'`).bind(target, now, scope, revision),
      db.prepare(`UPDATE noah_first_earning_receipts SET voided_at=? WHERE id=? AND voided_at IS NULL
          AND EXISTS (SELECT 1 FROM noah_first_earnings WHERE owner_scope=? AND revision=? AND stage=?)`).bind(now, receipt.id, scope, revision + 1, target),
    ]);
    return updated.meta.changes === 1;
  }

  /**
   * アキラ決済の払い出しで、作った人へ実際に渡った物（本番の realm。別の人か決済会社が paid にした物）を、最初の入金に数える。
   * 額は、決済の実費を引いた後の額。応援は、払い出しが済むまで数えない。同じ払い出しは 1 回だけ。担当者が戻した物は、もう 1 回数えない。
   * 数えた払い出しが、後から paid でなくなった時は、印を取り消す。
   */
  async function recordAkira(owner: string, scope: string, now: number) {
    const row = await firstEarning(scope);
    if (!row || row.stage === 'cancelled' || !options.evidenceKey || !await receiptsReady()) return;
    const key = requireKey();
    const table = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_payouts'").bind().first<{ name: string }>();
    if (!table) return;
    const counted = row.stage === 'bank_confirmed' ? await liveReceipt(scope) : null;
    if (row.stage === 'bank_confirmed' && counted?.venue !== NOAH_AKIRA_VENUE) return;
    const paid = (await db.prepare(`SELECT id, net_minor AS amount, settled_at AS at FROM noah_akira_payouts
      WHERE realm='live' AND owner_id=? AND state='paid' AND paid_by<>owner_id ORDER BY settled_at, id LIMIT ?`).bind(owner, AKIRA_PAYOUTS).all<Payout>()).results ?? [];
    const digests = await Promise.all(paid.map(item => evidenceDigest(key, NOAH_AKIRA_VENUE, 'payout', item.id)));
    if (counted) {
      if (!digests.includes(counted.external_digest)) await undoReceipt(scope, counted, now, row.revision);
      return;
    }
    for (const [index, item] of paid.entries()) {
      const seen = await db.prepare('SELECT 1 AS seen FROM noah_first_earning_receipts WHERE venue=? AND external_digest=? LIMIT 1').bind(NOAH_AKIRA_VENUE, digests[index]).first<{ seen: number }>();
      if (seen) continue;
      try {
        await confirmWithReceipt(scope, { venue: NOAH_AKIRA_VENUE, kind: 'payout', verifiedBy: 'akira-ledger', digest: digests[index], amountYen: item.amount, receivedOn: jstDate(item.at) }, now, row.revision);
      } catch (error) { if (!uniqueFailure(error)) throw error; }
      return;
    }
  }

  /** 確かめた着金の出どころ。0102 の前に確かめた物は、ココナラの銀行の着金。 */
  async function sourceOf(scope: string): Promise<NoahEarningSource> {
    const row = await receiptsReady() ? await db.prepare(`SELECT venue, kind FROM noah_first_earning_receipts
      WHERE owner_scope=? AND kind IN ('payout','bank') AND voided_at IS NULL LIMIT 1`).bind(scope).first<NoahEarningSource>() : null;
    return row ?? { venue: NOAH_COCONALA_VENUE, kind: 'bank' };
  }

  async function status(scope: string, now: number) {
    const row = await firstEarning(scope);
    if (!row) return null;
    // 実行枠の始まりは expires_at − RUN_MS。月をまたいだ実行は、始めた月の分に数える。
    const usage = await db.prepare('SELECT COALESCE(SUM(COALESCE(charged_ms, reserved_ms)), 0) AS used FROM noah_first_earning_runs WHERE owner_scope = ? AND expires_at >= ?')
      .bind(scope, jstMonthStart(now) + RUN_MS).first<{ used: number }>();
    const used = usage?.used ?? 0;
    const stopped = row.stage === 'cancelled' || row.stage === 'bank_confirmed';
    return {
      stage: row.stage, revision: row.revision, usedMs: used, limitMs: FIRST_EARNING_LIMIT_MS,
      availableMs: stopped ? 0 : Math.max(0, FIRST_EARNING_LIMIT_MS - used),
      amountYen: row.amount_yen, bankDate: row.bank_date,
      source: row.stage === 'bank_confirmed' ? await sourceOf(scope) : null,
      offerPaidPlan: row.stage === 'bank_confirmed' && row.amount_yen !== null,
    };
  }

  async function enroll(scope: string, reviewer: string, now: number) {
    await db.prepare("INSERT OR IGNORE INTO noah_first_earnings (owner_scope, stage, updated_at, reviewed_by) VALUES (?, 'preparing', ?, ?)")
      .bind(scope, now, reviewer).run();
  }

  function referenceOf(value: Record<string, unknown>) {
    const ref = value.reference;
    if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{6,100}$/.test(ref)) throw new NoahAgentError('取引または照合の識別番号を確認してください。');
    return ref;
  }
  function receivedOf(value: Record<string, unknown>, now: number) {
    const { amountYen: amount, bankDate: date } = value;
    const parsed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000
      || typeof date !== 'string' || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date
      || parsed < 0 || date > jstDate(now)) throw new NoahAgentError('口座に入った金額と日付を確認してください。');
    return { amount, date };
  }

  async function transition(scope: string, actor: string, review: boolean, action: string, value: Record<string, unknown>, now: number) {
    const revision = value.revision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) throw new NoahAgentError('画面を読み直してください。', 409);
    const moved = () => new NoahAgentError('進捗が変わりました。画面を読み直してください。', 409);
    if (review && action === 'receipt') return recordReceipt(scope, actor, value, revision, now);
    if (review && action === 'returnBank' && await receiptsReady()) {
      const row = await firstEarning(scope), receipt = await liveReceipt(scope);
      if (row?.stage === 'bank_confirmed' && receipt) {
        if (row.revision !== revision || !await undoReceipt(scope, receipt, now, revision)) throw moved();
        return;
      }
    }
    let change: string, before: string, args: Array<string | number>;
    // ココナラの照合の段（注文・着金）で、同じ batch に足す証拠の行と、停止した時に取り消す注文の証拠。
    let evidence: { kind: 'order' | 'bank'; digest: string } | null = null;
    const proof = async (kind: 'order' | 'bank') => {
      const ref = referenceOf(value);
      await refuseLegacy(scope, kind, ref);
      evidence = { kind, digest: await evidenceDigest(requireKey(), NOAH_COCONALA_VENUE, kind, ref) };
      return evidence.digest;
    };
    if (review && action === 'contract') {
      change = "stage = 'contracted', order_digest = ?, reviewed_by = ?";
      before = "stage = 'preparing'";
      args = [await proof('order'), actor];
    } else if (!review && action === 'deliver') {
      change = "stage = 'delivered'";
      before = "stage = 'contracted'";
      args = [];
    } else if (review && action === 'payoutPending') {
      change = "stage = 'payout_pending', reviewed_by = ?";
      before = "stage = 'delivered'";
      args = [actor];
    } else if (!review && action === 'reportBank') {
      const { amount, date } = receivedOf(value, now);
      change = "stage = 'bank_reported', amount_yen = ?, bank_date = ?";
      before = "stage = 'payout_pending'";
      args = [amount, date];
    } else if (review && action === 'verifyBank') {
      if (actor === scope || value.checked !== true) throw new NoahAgentError('別の担当者が取引と銀行着金を照合してください。', 403);
      change = "stage = 'bank_confirmed', payout_digest = ?, reviewed_by = ?";
      before = "stage = 'bank_reported'";
      args = [await proof('bank'), actor];
    } else if (action === 'returnBank') {
      change = "stage = 'payout_pending', amount_yen = NULL, bank_date = NULL, payout_digest = NULL";
      before = review ? "stage IN ('bank_reported','bank_confirmed')" : "stage = 'bank_reported'";
      args = [];
    } else if (review && action === 'cancel') {
      change = "stage = 'cancelled', amount_yen = NULL, bank_date = NULL, reviewed_by = ?";
      before = "stage NOT IN ('bank_confirmed','cancelled')";
      args = [actor];
    } else if (review && action === 'restart') {
      change = "stage = 'preparing', order_digest = NULL, reviewed_by = ?";
      before = "stage = 'cancelled'";
      args = [actor];
    } else {
      throw new NoahAgentError('この操作は利用できません。', 403);
    }
    try {
      const update = db.prepare(`UPDATE noah_first_earnings SET ${change}, revision = revision + 1, updated_at = ? WHERE owner_scope = ? AND revision = ? AND ${before}`)
        .bind(...args, now, scope, revision);
      const extra: D1PreparedStatement[] = [];
      // 証拠の行は、上の更新が効いた時（revision が 1 つ進んだ時）だけ書く・取り消す。
      const item = evidence as { kind: 'order' | 'bank'; digest: string } | null;
      if ((item || action === 'cancel') && await receiptsReady()) {
        if (item) extra.push(db.prepare(`INSERT INTO noah_first_earning_receipts (id, owner_scope, venue, kind, external_digest, amount_yen, received_on, verified_by, verified_at, from_stage)
          SELECT ?, owner_scope, ?, ?, ?, ${item.kind === 'order' ? 'NULL, NULL' : 'amount_yen, bank_date'}, ?, ?, ? FROM noah_first_earnings
           WHERE owner_scope = ? AND revision = ? AND ${item.kind === 'order' ? 'order_digest' : 'payout_digest'} = ?`)
          .bind(crypto.randomUUID(), NOAH_COCONALA_VENUE, item.kind, item.digest, actor, now, item.kind === 'order' ? 'preparing' : 'bank_reported', scope, revision + 1, item.digest));
        else extra.push(db.prepare(`UPDATE noah_first_earning_receipts SET voided_at = ? WHERE owner_scope = ? AND voided_at IS NULL AND kind = 'order'
          AND EXISTS (SELECT 1 FROM noah_first_earnings WHERE owner_scope = ? AND revision = ? AND stage = 'cancelled')`).bind(now, scope, scope, revision + 1));
      }
      const result = extra.length ? (await db.batch!([update, ...extra]))[0] : await update.run();
      if (result.meta.changes !== 1) throw moved();
    } catch (error) {
      if (uniqueFailure(error)) throw new NoahAgentError('この識別番号は記録済みです。', 409);
      throw error;
    }
  }

  /**
   * 売り場を問わない、照合済みの着金 1 件で「最初の入金」にする（W-noah-free-paid-1）。確かめるのは、本人とは別の担当者。
   * 受注の無い稼ぎ方（広告の収益など）も、契約と納品の段を通らずに、これ 1 件で終わる。
   * 同じ着金の送り直しは、同じ中身なら何も変えずに受ける。中身が違う・ほかの人の記録にある番号は断る。
   */
  async function recordReceipt(scope: string, actor: string, value: Record<string, unknown>, revision: number, now: number) {
    const { venue, kind } = value;
    if (venue === NOAH_AKIRA_VENUE) throw new NoahAgentError('アキラ決済の受け取りは、払い出しの記録から自動で数えます。');
    if (!isNoahEarningVenue(venue)) throw new NoahAgentError('売り場を一覧から選んでください。');
    if (kind !== 'payout' && kind !== 'bank') throw new NoahAgentError('売り場の払い出しか、銀行の着金を選んでください。');
    if (actor === scope || value.checked !== true) throw new NoahAgentError('別の担当者が取引と着金を照合してください。', 403);
    const reference = referenceOf(value), { amount, date } = receivedOf(value, now);
    if (!await receiptsReady()) throw new NoahAgentError('着金の証拠の保存先を準備しています。', 503);
    const digest = await evidenceDigest(requireKey(), venue, kind, reference);
    const already = async () => {
      const row = await db.prepare('SELECT owner_scope, amount_yen, received_on FROM noah_first_earning_receipts WHERE venue=? AND external_digest=? AND voided_at IS NULL')
        .bind(venue, digest).first<{ owner_scope: string; amount_yen: number | null; received_on: string | null }>();
      if (!row) return false;
      if (row.owner_scope === scope && row.amount_yen === amount && row.received_on === date) return true;
      throw new NoahAgentError('この識別番号は記録済みです。', 409);
    };
    if (await already()) return;
    if (venue === NOAH_COCONALA_VENUE) await refuseLegacy(scope, kind, reference);
    try {
      if (!await confirmWithReceipt(scope, { venue, kind, verifiedBy: actor, digest, amountYen: amount, receivedOn: date }, now, revision)) {
        // 同時に送られた同じ着金が先に入っていれば、そのまま受ける。
        if (!await already()) throw new NoahAgentError('進捗が変わりました。画面を読み直してください。', 409);
      }
    } catch (error) {
      if (!uniqueFailure(error)) throw error;
      if (!await already()) throw new NoahAgentError('この識別番号は記録済みです。', 409);
    }
  }

  async function reserve(scope: string, jobId: string, runtime: Run['runtime'], now: number): Promise<FirstEarningBudget | null> {
    const row = await firstEarning(scope);
    if (!row) return null;
    // A single SQLite write checks this month's used plus reserved time and allocates the
    // remaining tail even when it is shorter than the usual per-run deadline.
    await db.prepare(`WITH remaining AS (
      SELECT ? - COALESCE((SELECT SUM(COALESCE(charged_ms, reserved_ms)) FROM noah_first_earning_runs WHERE owner_scope = f.owner_scope AND expires_at >= ?), 0) AS ms
      FROM noah_first_earnings f WHERE f.owner_scope = ? AND f.stage NOT IN ('cancelled','bank_confirmed')
    )
    INSERT OR IGNORE INTO noah_first_earning_runs (owner_scope, job_id, runtime, reserved_ms, expires_at)
      SELECT ?, ?, ?, MIN(ms, ?), ? FROM remaining WHERE ms > 0`)
      .bind(FIRST_EARNING_LIMIT_MS, jstMonthStart(now) + RUN_MS, scope, scope, jobId, runtime, RUN_MS, now + RUN_MS).run();
    const run = await db.prepare('SELECT runtime, reserved_ms, expires_at, charged_ms FROM noah_first_earning_runs WHERE owner_scope = ? AND job_id = ?')
      .bind(scope, jobId).first<Run>();
    if (run?.runtime === runtime && run.charged_ms === null && run.expires_at > now) {
      return { ms: run.reserved_ms, expiresAt: run.expires_at };
    }
    if (!run && row.stage === 'bank_confirmed') throw new NoahAgentError('初回利用を完了しました。着金と次のプランは「初回の売上」で確認できます。', 429);
    if (!run && row.stage === 'cancelled') throw new NoahAgentError('この案件は停止中です。', 429);
    if (!run) throw new NoahAgentError('今月の無料AI枠の上限です。月が替わると戻ります。成果の閲覧、納品、振込確認は引き続きできます。', 429);
    throw new NoahAgentError('この実行枠は再利用できません。既存の依頼の状況を確認してください。', 409);
  }

  async function settle(scope: string, jobId: string, activeMs: unknown) {
    if (typeof activeMs !== 'number' || !Number.isSafeInteger(activeMs) || activeMs < 0) return;
    await db.prepare('UPDATE noah_first_earning_runs SET charged_ms = ? WHERE owner_scope = ? AND job_id = ? AND charged_ms IS NULL AND reserved_ms >= ?')
      .bind(activeMs, scope, jobId, activeMs).run();
  }

  /** この依頼に、速い計算の枠を取り置いてあるか（使い切った後の依頼は、取り置き無しで、順番を待つ無料の計算を使う）。 */
  const reserved = async (scope: string, jobId: string) => !!await db.prepare('SELECT 1 AS held FROM noah_first_earning_runs WHERE owner_scope = ? AND job_id = ?').bind(scope, jobId).first();

  /**
   * 最初の入金の前の「試し」の様子（読むだけ）。open＝試しの間、ended＝入金が確かめられた（at はその時刻）、none＝試しに入っていないか、停止した。
   * 本人の申告（bank_reported）は、まだ確かめていないので open のまま。
   */
  async function trial(scope: string): Promise<{ state: 'none' | 'open' } | { state: 'ended'; at: number }> {
    const row = await db.prepare('SELECT stage, updated_at FROM noah_first_earnings WHERE owner_scope = ?').bind(scope).first<{ stage: Stage; updated_at: number }>();
    if (!row || row.stage === 'cancelled') return { state: 'none' };
    return row.stage === 'bank_confirmed' ? { state: 'ended', at: row.updated_at } : { state: 'open' };
  }

  return { recordAkira, reserved, status, trial, enrolled: async (scope: string) => !!await firstEarning(scope), enroll, transition, reserve, settle };
}
