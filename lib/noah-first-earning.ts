import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudDigest, NOAH_CLOUD_LIMITS } from './noah-cloud-contract.ts';

/** お試し（eSIM の人と同じ体験）の時間の上限。候補の数字（変えるのは本人）。切れた後も、無料の画面で全部の機能を使える（R-noah-free-paid-01・03）。 */
export const FIRST_EARNING_LIMIT_MS = 150 * 60_000;
const PREPARATION_MS = 30 * 60_000;
const RUN_MS = NOAH_CLOUD_LIMITS.seconds * 1000;

/** batch は、証拠の行を書く時だけ使う（読むだけ・実行枠だけの入口は prepare だけでよい）。 */
type Db = Pick<D1Database, 'prepare'> & Partial<Pick<D1Database, 'batch'>>;
type Stage = 'preparing' | 'contracted' | 'delivered' | 'payout_pending' | 'bank_reported' | 'bank_confirmed' | 'cancelled';
type Case = { stage: Stage; revision: number; amount_yen: number | null; bank_date: string | null };
type Run = { runtime: 'free' | 'managed'; reserved_ms: number; expires_at: number; charged_ms: number | null };
export type FirstEarningBudget = { ms: number; expiresAt: number };

/**
 * 「最初の入金」の証拠（R-noah-free-paid-03）。売り場はココナラに限らない。表は noah_first_earning_receipts（drizzle/0096）。
 * order は注文を確かめた記録で、着金ではない。最初の入金になるのは payout（売り場の払い出し）と bank（銀行の着金）だけ。
 * verifiedBy は、照合した別の担当者か、アキラ決済の記録。本人の申告だけでは、行を作らない。
 */
export type NoahEarningEvidence = { venue: string; kind: 'order' | 'payout' | 'bank'; verifiedBy: string };
export type NoahEarningSource = Pick<NoahEarningEvidence, 'venue' | 'kind'>;
export const NOAH_COCONALA_VENUE = 'coconala';
/** アキラ決済の払い出しと、応援の受け取り。担当者は書けない（決済の記録からだけ作る）。 */
export const NOAH_AKIRA_VENUE = 'akira';
export const NOAH_SUPPORT_VENUE = 'akira-support';
const VENUE = /^[a-z0-9][a-z0-9-]{1,39}$/;
/** 決済の記録から 1 回に見る、受け取りの候補の数（戻した受け取りを飛ばすための余裕）。 */
const AKIRA_CANDIDATES = 10;
type Receipt = NoahEarningEvidence & { digest: string; amountYen: number | null; receivedOn: string | null };

/** 照合の番号の印。売り場ごとに分ける。payout と bank は同じ着金なので、同じ印にする（種類を変えても 2 件にならない）。 */
const evidenceDigest = (venue: string, kind: NoahEarningEvidence['kind'], reference: string) =>
  noahCloudDigest(`noah-first-earning:${venue}-${kind === 'order' ? 'order' : 'payout'}:${reference.toLowerCase()}`);
const jstDate = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const uniqueFailure = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/.test(error.message);
const RECEIPTS_READY = new WeakSet<object>();

export function noahFirstEarningStore(db: Db) {
  function firstEarning(scope: string) {
    return db.prepare('SELECT stage, revision, amount_yen, bank_date FROM noah_first_earnings WHERE owner_scope = ?')
      .bind(scope).first<Case>();
  }

  /** 証拠の表（0096）があるか。無い間は、今までどおりココナラの照合だけを使う。 */
  async function receiptsReady() {
    if (!db.batch) return false;
    if (RECEIPTS_READY.has(db)) return true;
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_first_earning_receipts'").bind().first<{ name: string }>();
    if (row) RECEIPTS_READY.add(db);
    return !!row;
  }

  /** 着金を確かめた印。注文の照合を通らない売り場では、注文の欄にも着金の印を入れる（表の決まりを満たすため）。 */
  const confirmCase = (scope: string, item: Receipt, now: number, revision: number) => db.prepare(`UPDATE noah_first_earnings
      SET stage='bank_confirmed', order_digest=COALESCE(order_digest, ?), payout_digest=?, amount_yen=?, bank_date=?, reviewed_by=?, revision=revision+1, updated_at=?
      WHERE owner_scope=? AND revision=? AND stage NOT IN ('bank_confirmed','cancelled')`)
    .bind(item.digest, item.digest, item.amountYen, item.receivedOn, item.verifiedBy, now, scope, revision);

  /** 進捗の更新と証拠の行を、1 つの batch で書く。証拠の行は、更新できる進捗がある時だけ作る（0 行なら、証拠も残らない）。 */
  async function confirmWithReceipt(scope: string, item: Receipt, now: number, revision: number) {
    const guard = db.prepare(`INSERT INTO noah_first_earning_receipts
        (id, owner_scope, venue, kind, external_digest, amount_yen, received_on, verified_by, verified_at)
        SELECT ?, owner_scope, ?, ?, ?, ?, ?, ?, ? FROM noah_first_earnings
         WHERE owner_scope=? AND revision=? AND stage NOT IN ('bank_confirmed','cancelled')`)
      .bind(crypto.randomUUID(), item.venue, item.kind, item.digest, item.amountYen, item.receivedOn, item.verifiedBy, now, scope, revision);
    const [, updated] = await db.batch!([guard, confirmCase(scope, item, now, revision)]);
    return updated.meta.changes === 1;
  }

  /**
   * アキラ決済で確かめた着金（本番の払い出しで、別の人か決済会社が記録した物）と、支払いの済んだ応援を、最初の入金に数える。
   * 参加の登録が済んでいて、まだ確かめていない人だけ。同じ受け取りは 1 回だけ。担当者が戻した受け取りは、もう 1 回数えない。
   */
  async function recordAkira(owner: string, scope: string, now: number) {
    const row = await firstEarning(scope);
    if (!row || row.stage === 'bank_confirmed' || row.stage === 'cancelled' || !await receiptsReady()) return;
    const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('noah_akira_payouts','noah_supports','noah_akira_lines')").bind().all<{ name: string }>();
    const present = new Set((tables.results ?? []).map(item => item.name));
    type Received = { id: string; amount: number; at: number };
    const payouts = present.has('noah_akira_payouts') ? await db.prepare(`SELECT id, net_minor AS amount, settled_at AS at FROM noah_akira_payouts
      WHERE realm='live' AND owner_id=? AND state='paid' AND paid_by<>owner_id ORDER BY settled_at, id LIMIT ?`).bind(owner, AKIRA_CANDIDATES).all<Received>() : null;
    const supports = present.has('noah_supports') && present.has('noah_akira_lines') ? await db.prepare(`SELECT s.id, s.amount_minor AS amount, s.settled_at AS at
      FROM noah_supports s JOIN noah_akira_lines l ON l.id=s.line_id
      WHERE s.creator_owner_id=? AND s.state='charged' AND s.settled_at IS NOT NULL AND l.realm='live' AND l.state='paid' ORDER BY s.settled_at, s.id LIMIT ?`).bind(owner, AKIRA_CANDIDATES).all<Received>() : null;
    const found = [
      ...(payouts?.results ?? []).map(item => ({ ...item, venue: NOAH_AKIRA_VENUE })),
      ...(supports?.results ?? []).map(item => ({ ...item, venue: NOAH_SUPPORT_VENUE })),
    ].sort((a, b) => a.at - b.at);
    for (const item of found) {
      const digest = await evidenceDigest(item.venue, 'payout', item.id);
      const seen = await db.prepare('SELECT 1 AS seen FROM noah_first_earning_receipts WHERE venue=? AND external_digest=? LIMIT 1').bind(item.venue, digest).first<{ seen: number }>();
      if (seen) continue;
      try {
        await confirmWithReceipt(scope, { venue: item.venue, kind: 'payout', verifiedBy: 'akira-ledger', digest, amountYen: item.amount, receivedOn: jstDate(item.at) }, now, row.revision);
      } catch (error) { if (!uniqueFailure(error)) throw error; }
      return;
    }
  }

  /** 確かめた着金の出どころ。0096 の前に確かめた物は、ココナラの銀行の着金。 */
  async function sourceOf(scope: string): Promise<NoahEarningSource> {
    const row = await receiptsReady() ? await db.prepare(`SELECT venue, kind FROM noah_first_earning_receipts
      WHERE owner_scope=? AND kind IN ('payout','bank') AND voided_at IS NULL ORDER BY verified_at DESC LIMIT 1`).bind(scope).first<NoahEarningSource>() : null;
    return row ?? { venue: NOAH_COCONALA_VENUE, kind: 'bank' };
  }

  async function status(scope: string) {
    const row = await firstEarning(scope);
    if (!row) return null;
    const usage = await db.prepare('SELECT COALESCE(SUM(COALESCE(charged_ms, reserved_ms)), 0) AS used FROM noah_first_earning_runs WHERE owner_scope = ?').bind(scope).first<{ used: number }>();
    const used = usage?.used ?? 0;
    const limit = row.stage === 'preparing' ? PREPARATION_MS : FIRST_EARNING_LIMIT_MS;
    const stopped = row.stage === 'cancelled' || row.stage === 'bank_confirmed';
    return {
      stage: row.stage, revision: row.revision, usedMs: used, limitMs: FIRST_EARNING_LIMIT_MS,
      availableMs: stopped ? 0 : Math.max(0, limit - used),
      amountYen: row.amount_yen, bankDate: row.bank_date,
      source: row.stage === 'bank_confirmed' ? await sourceOf(scope) : null,
      offerPaidPlan: row.stage === 'bank_confirmed' && row.amount_yen !== null,
    };
  }

  async function enroll(scope: string, reviewer: string, now: number) {
    await db.prepare("INSERT OR IGNORE INTO noah_first_earnings (owner_scope, stage, updated_at, reviewed_by) VALUES (?, 'preparing', ?, ?)")
      .bind(scope, now, reviewer).run();
  }

  async function transition(scope: string, actor: string, review: boolean, action: string, value: Record<string, unknown>, now: number) {
    const revision = value.revision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) throw new NoahAgentError('画面を読み直してください。', 409);
    let change: string, before: string, args: Array<string | number>;
    // ココナラの照合の段（注文・着金）で、同じ batch に足す証拠の行と、取り消す証拠の種類。
    let evidence: { kind: 'order' | 'bank'; digest: string } | null = null;
    let withdraw: 'order' | 'received' | null = null;
    const proof = async (kind: NoahEarningEvidence['kind'], venue = NOAH_COCONALA_VENUE) => {
      const ref = value.reference;
      if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{6,100}$/.test(ref)) throw new NoahAgentError('取引または照合の識別番号を確認してください。');
      return evidenceDigest(venue, kind, ref);
    };
    const received = () => {
      const { amountYen: amount, bankDate: date } = value;
      const parsed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
      if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000
        || typeof date !== 'string' || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date
        || parsed < 0 || date > jstDate(now)) throw new NoahAgentError('口座に入った金額と日付を確認してください。');
      return { amount, date };
    };
    if (review && action === 'receipt') return recordReceipt(scope, actor, value, revision, now, proof, received);
    if (review && action === 'contract') {
      change = "stage = 'contracted', order_digest = ?, reviewed_by = ?";
      before = "stage = 'preparing'";
      evidence = { kind: 'order', digest: await proof('order') };
      args = [evidence.digest, actor];
    } else if (!review && action === 'deliver') {
      change = "stage = 'delivered'";
      before = "stage = 'contracted'";
      args = [];
    } else if (review && action === 'payoutPending') {
      change = "stage = 'payout_pending', reviewed_by = ?";
      before = "stage = 'delivered'";
      args = [actor];
    } else if (!review && action === 'reportBank') {
      const { amount, date } = received();
      change = "stage = 'bank_reported', amount_yen = ?, bank_date = ?";
      before = "stage = 'payout_pending'";
      args = [amount, date];
    } else if (review && action === 'verifyBank') {
      if (actor === scope || value.checked !== true) throw new NoahAgentError('別の担当者が取引と銀行着金を照合してください。', 403);
      change = "stage = 'bank_confirmed', payout_digest = ?, reviewed_by = ?";
      before = "stage = 'bank_reported'";
      evidence = { kind: 'bank', digest: await proof('bank') };
      args = [evidence.digest, actor];
    } else if (action === 'returnBank') {
      change = "stage = 'payout_pending', amount_yen = NULL, bank_date = NULL, payout_digest = NULL";
      before = review ? "stage IN ('bank_reported','bank_confirmed')" : "stage = 'bank_reported'";
      withdraw = 'received';
      args = [];
    } else if (review && action === 'cancel') {
      change = "stage = 'cancelled', amount_yen = NULL, bank_date = NULL, reviewed_by = ?";
      before = "stage NOT IN ('bank_confirmed','cancelled')";
      withdraw = 'order';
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
      // 証拠の行は、上の更新が効いた時（revision が 1 つ進んだ時）だけ書く・取り消す。
      const extra = (evidence || withdraw) && await receiptsReady() ? [
        ...(evidence ? [db.prepare(`INSERT INTO noah_first_earning_receipts (id, owner_scope, venue, kind, external_digest, amount_yen, received_on, verified_by, verified_at)
          SELECT ?, owner_scope, ?, ?, ?, ${evidence.kind === 'order' ? 'NULL, NULL' : 'amount_yen, bank_date'}, ?, ? FROM noah_first_earnings
           WHERE owner_scope = ? AND revision = ? AND ${evidence.kind === 'order' ? 'order_digest' : 'payout_digest'} = ?`)
          .bind(crypto.randomUUID(), NOAH_COCONALA_VENUE, evidence.kind, evidence.digest, actor, now, scope, revision + 1, evidence.digest)] : []),
        ...(withdraw ? [db.prepare(`UPDATE noah_first_earning_receipts SET voided_at = ? WHERE owner_scope = ? AND voided_at IS NULL
          AND kind ${withdraw === 'order' ? "= 'order'" : "IN ('payout','bank')"}
          AND EXISTS (SELECT 1 FROM noah_first_earnings WHERE owner_scope = ? AND revision = ? AND stage = ?)`)
          .bind(now, scope, scope, revision + 1, withdraw === 'order' ? 'cancelled' : 'payout_pending')] : []),
      ] : [];
      const result = extra.length ? (await db.batch!([update, ...extra]))[0] : await update.run();
      if (result.meta.changes !== 1) throw new NoahAgentError('進捗が変わりました。画面を読み直してください。', 409);
    } catch (error) {
      if (uniqueFailure(error)) throw new NoahAgentError('この識別番号は記録済みです。', 409);
      throw error;
    }
  }

  /**
   * 売り場を問わない、照合済みの着金 1 件で「最初の入金」にする（W-noah-free-paid-1）。確かめるのは、本人とは別の担当者。
   * 同じ着金の送り直しは、同じ中身なら何も変えずに受ける。中身が違う・ほかの人の記録にある番号は断る。
   */
  async function recordReceipt(
    scope: string, actor: string, value: Record<string, unknown>, revision: number, now: number,
    proof: (kind: NoahEarningEvidence['kind'], venue: string) => Promise<string>, received: () => { amount: number; date: string },
  ) {
    const venue = typeof value.venue === 'string' ? value.venue.normalize('NFKC').trim().toLowerCase() : '';
    if (!VENUE.test(venue)) throw new NoahAgentError('売り場の名前は、半角の英小文字・数字・ハイフンで 2〜40 文字にしてください。');
    if (venue === NOAH_AKIRA_VENUE || venue === NOAH_SUPPORT_VENUE) throw new NoahAgentError('アキラ決済の受け取りは、決済の記録から自動で数えます。');
    const kind = value.kind;
    if (kind !== 'payout' && kind !== 'bank') throw new NoahAgentError('売り場の払い出しか、銀行の着金を選んでください。');
    if (actor === scope || value.checked !== true) throw new NoahAgentError('別の担当者が取引と着金を照合してください。', 403);
    if (!await receiptsReady()) throw new NoahAgentError('着金の証拠の保存先を準備しています。', 503);
    const { amount, date } = received();
    const digest = await proof(kind, venue);
    const already = async () => {
      const row = await db.prepare('SELECT owner_scope, amount_yen, received_on FROM noah_first_earning_receipts WHERE venue=? AND external_digest=? AND voided_at IS NULL')
        .bind(venue, digest).first<{ owner_scope: string; amount_yen: number | null; received_on: string | null }>();
      if (!row) return false;
      if (row.owner_scope === scope && row.amount_yen === amount && row.received_on === date) return true;
      throw new NoahAgentError('この識別番号は記録済みです。', 409);
    };
    if (await already()) return;
    try {
      if (!await confirmWithReceipt(scope, { venue, kind, verifiedBy: actor, digest, amountYen: amount, receivedOn: date }, now, revision)) throw new NoahAgentError('進捗が変わりました。画面を読み直してください。', 409);
    } catch (error) {
      if (!uniqueFailure(error)) throw error;
      if (!await already()) throw new NoahAgentError('この識別番号は記録済みです。', 409);
    }
  }

  async function reserve(scope: string, jobId: string, runtime: Run['runtime'], now: number): Promise<FirstEarningBudget | null> {
    const row = await firstEarning(scope);
    if (!row) return null;
    // A single SQLite write checks used plus reserved time and allocates the
    // remaining tail even when it is shorter than the usual per-run deadline.
    await db.prepare(`WITH remaining AS (
      SELECT (CASE f.stage WHEN 'preparing' THEN ? ELSE ? END)
        - COALESCE((SELECT SUM(COALESCE(charged_ms, reserved_ms)) FROM noah_first_earning_runs WHERE owner_scope = f.owner_scope), 0) AS ms
      FROM noah_first_earnings f WHERE f.owner_scope = ? AND f.stage NOT IN ('cancelled','bank_confirmed')
    )
    INSERT OR IGNORE INTO noah_first_earning_runs (owner_scope, job_id, runtime, reserved_ms, expires_at)
      SELECT ?, ?, ?, MIN(ms, ?), ? FROM remaining WHERE ms > 0`)
      .bind(PREPARATION_MS, FIRST_EARNING_LIMIT_MS, scope, scope, jobId, runtime, RUN_MS, now + RUN_MS).run();
    const run = await db.prepare('SELECT runtime, reserved_ms, expires_at, charged_ms FROM noah_first_earning_runs WHERE owner_scope = ? AND job_id = ?')
      .bind(scope, jobId).first<Run>();
    if (run?.runtime === runtime && run.charged_ms === null && run.expires_at > now) {
      return { ms: run.reserved_ms, expiresAt: run.expires_at };
    }
    if (!run && row.stage === 'bank_confirmed') throw new NoahAgentError('初回利用を完了しました。着金と次のプランは「初回の売上」で確認できます。', 429);
    if (!run && row.stage === 'preparing') throw new NoahAgentError('準備に使えるAI枠の上限です。契約確認後は、制作・修正用の枠を使えます。', 429);
    if (!run && row.stage === 'cancelled') throw new NoahAgentError('この案件は停止中です。', 429);
    if (!run) throw new NoahAgentError('無料AI枠の上限です。成果の閲覧、納品、振込確認は引き続きできます。', 429);
    throw new NoahAgentError('この実行枠は再利用できません。既存の依頼の状況を確認してください。', 409);
  }

  async function settle(scope: string, jobId: string, activeMs: unknown) {
    if (typeof activeMs !== 'number' || !Number.isSafeInteger(activeMs) || activeMs < 0) return;
    await db.prepare('UPDATE noah_first_earning_runs SET charged_ms = ? WHERE owner_scope = ? AND job_id = ? AND charged_ms IS NULL AND reserved_ms >= ?')
      .bind(activeMs, scope, jobId, activeMs).run();
  }

  /** この依頼に、お試しの枠を取り置いてあるか（枠が切れた後の依頼は、取り置き無しで、ふつうの無料の枠を使う）。 */
  const reserved = async (scope: string, jobId: string) => !!await db.prepare('SELECT 1 AS held FROM noah_first_earning_runs WHERE owner_scope = ? AND job_id = ?').bind(scope, jobId).first();

  return { recordAkira, reserved, status, enrolled: async (scope: string) => !!await firstEarning(scope), enroll, transition, reserve, settle };
}
