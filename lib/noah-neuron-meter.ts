/**
 * ニューロンの有料の仕組み（作業票 283。設計: docs/noah/pass-cabin-ark-20261213.md の 4 章）。
 *
 * 台帳は、今ある計算枠の台帳（lib/noah-compute-points.ts。操作・口・仕訳の 3 つの表）。1 ニューロン ＝ 1 点。新しい表は作らない。
 * - 月の基本枠: eSIM の人に、UTC の月に 1 回、grant/base（参照 base:YYYY-MM）。期限は次の月の終わり。
 * - クラウドの仕事: 受け付ける時に、1 件の最大を台帳から預かり口へ取り置く（spend）。終わった時に、使った分を運営の口へ（fee）、
 *   余りを本人へ戻す（refund）。途中で止まった仕事は全部戻す。どの操作も 1 つの batch で、番号（群・持ち主・種類・参照）で 1 回だけ。
 * - 超えた分（eSIM の人だけ）: 仕事が確定した時に、アキラ決済の明細に cloud_usage の行を足す（額は noahNeuronOverageMinor）。
 * - キャラクターのかぶりのニューロン: grant（もらった分。180 日。送れない）。月の上限は、トラのゲームと同じ式で、別に数える。
 * 無料の人の 1 日 2,400 は、今のまま台帳の外（実行器が数える）。全部、設定 NOAH_NEURON_PAID の後ろ（閉じている時は、この file を使わない）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { POOL_SYSTEM, type PoolConfig } from './noah-compute-pool-config.ts';
import { createPointsLedger } from './noah-compute-points.ts';
import { NOAH_FREE_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import {
  NOAH_NEURON_BILLING_YEN_PER_USD,
  NOAH_NEURON_MONTHLY_INCLUDED,
  NOAH_NEURON_OVERAGE_BPS,
  NOAH_NEURON_USD,
  noahNeuronBaseExpiry,
  noahNeuronBaseRef,
  noahNeuronOverageMinor,
  noahNeuronSplit,
} from './noah-neuron.ts';
import { tigerMonthLimit } from './noah-tiger-reward.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
const DAY = 86_400_000;
/** 「続けるには、月の上限を決めてください」から開く、今ある上限の画面（lib/noah-management-routes.ts の noahManagementHref('cloud', 'money')）。 */
export const NOAH_NEURON_CAP_HREF = '/noah/manage/cloud?view=money';

/** 仕事に覚えておく、ニューロンの払い方。無料の 1 日の分で動く仕事には付けない（今の動きのまま）。 */
/**
 * settled は、確定の印（lib/noah-cloud-api.ts の claimNeurons）。1 つの仕事の確定は「使った（used）」か「全部戻した（released）」の、
 * 先に決まった方が勝つ。後から来た方は、台帳にも後払いの明細にも何も書かない（取り置き 0 の仕事は台帳に跡が残らないので、印を仕事の記録に置く）。
 */
export type NoahNeuronFunding = { funding: 'ledger'; plan: 'esim' | 'free'; reserved: number; overageMax: number; settled?: 'used' | 'released' };

/** 後払いの口（アキラ決済）。閉じている・表が無い時は null で、後払いにならない。 */
export type NoahNeuronPostpay = {
  /** 今月、amountMinor を足せるか（読むだけ）。 */
  mayCharge: (user: string, amountMinor: number) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** 行を足す。同じ reference は 1 回だけ。足した額を返す（上限で削った時は少ない）。 */
  charge: (user: string, input: { reference: string; amountMinor: number; label: string; detail: Record<string, unknown> }) => Promise<{ chargedMinor: number; reason?: string }>;
  /** 今月の後払いと上限（画面に出す）。 */
  month: (user: string) => Promise<{ usedMinor: number; capMinor: number }>;
};

/** 止める時の言葉（後払いに回せない理由ごと）。 */
export class NoahNeuronStop extends NoahAgentError {
  href: string | null;
  constructor(message: string, status: number, href: string | null = null) {
    super(message, status);
    this.href = href;
  }
}

function stopFor(reason: string) {
  if (reason === 'cap_required') return new NoahNeuronStop('ニューロンが足りません。続けるには、月の上限を決めてください。', 402, NOAH_NEURON_CAP_HREF);
  if (reason === 'cap_exceeded') return new NoahNeuronStop('ニューロンが足りず、今月の後払いの上限に届きました。上限を上げるか、来月までお待ちください。', 402, NOAH_NEURON_CAP_HREF);
  if (reason === 'method_required') return new NoahNeuronStop('ニューロンが足りません。続けるには、支払い方法を登録してください。', 402, NOAH_NEURON_CAP_HREF);
  return new NoahNeuronStop('ニューロンが足りません。後払いを今は使えません。', 402);
}

export function createNoahNeuronMeter(deps: {
  db: Database;
  config: PoolConfig;
  /** eSIM の人か（lib/noah-plan.ts の noahPlanSourceWithEsim の答えが true）。読めない時は false。 */
  isEsim: (user: string) => Promise<boolean>;
  postpay: NoahNeuronPostpay | null;
  report?: (event: string, detail: Record<string, unknown>) => void;
}) {
  const { db, config } = deps;
  const ledger = createPointsLedger(db, config);
  const q = (sql: string, ...bind: (string | number | null)[]) => db.prepare(sql).bind(...bind);
  const escrowOf = (scope: string, jobId: string) => `neuron:${scope}:${jobId}`;
  const report = deps.report ?? ((event, detail) => console.warn(JSON.stringify({ event, ...detail })));

  async function esim(user: string) {
    try { return await deps.isEsim(user); } catch { return false; }
  }

  /** eSIM の人に、今月の基本枠を 1 回だけ配る（遅れて配る。画面を開いた時か、クラウドの仕事を始めた時）。配った時だけ true。 */
  async function ensureBase(user: string, scope: string, now: number) {
    if (!(await esim(user))) return false;
    return ledger.grant({
      owner: scope, amount: NOAH_NEURON_MONTHLY_INCLUDED, source: 'base', ref: noahNeuronBaseRef(now),
      giftable: true, expiresAt: noahNeuronBaseExpiry(now), now,
    });
  }

  /** 台帳から預かり口へ取り置く（1 つの batch）。同じ仕事の送り直しは、前の取り置きをそのまま使う。 */
  async function hold(scope: string, jobId: string, amount: number, now: number) {
    const id = crypto.randomUUID(), escrow = escrowOf(scope, jobId), ref = `neuron:${jobId}`;
    const funds = ledger.fundsCond(scope, amount, now);
    const [op] = await db.batch([
      ledger.opStatement({ id, owner: scope, kind: 'spend', amount, ref, counterparty: escrow, now }, funds),
      ...ledger.debitStatements(id, scope, amount, now),
      ...ledger.creditStatements(id, ledger.escrowLot(escrow, amount, now)),
    ]);
    if (op.meta.changes === 1) return true;
    const prior = await ledger.findOp(scope, 'spend', ref);
    if (prior) {
      if (prior.amount !== amount) throw new NoahAgentError('同じ依頼IDの内容は変更できません。', 409);
      return true;
    }
    return false;
  }

  /**
   * 受け付ける時の、払い方を決めて取り置く。null は「今のまま」（無料の 1 日の分で動かす。足りなければ実行器が今の言葉で止める）。
   * - 無料の人: 1 日の分に 1 件の取り置きが入る間は null。入らない時、台帳に 1 件の最大があれば、台帳から取り置く。無ければ null。
   * - eSIM の人: 1 日の上限を使わない。台帳の残り（期限の早い口から）を取り置き、足りない分は後払いの上限の中で受け付ける。
   */
  async function admit(input: {
    user: string; scope: string; jobId: string; now: number; reserve?: number;
    freeDay: () => Promise<{ used: number; limit: number } | null>;
  }): Promise<NoahNeuronFunding | null> {
    const { user, scope, jobId, now } = input;
    const reserve = input.reserve ?? NOAH_FREE_CLOUD_LIMITS.jobNeurons;
    const paid = await esim(user);
    if (paid) await ensureBase(user, scope, now);
    if (!paid) {
      let day: { used: number; limit: number } | null = null;
      try { day = await input.freeDay(); } catch { day = null; }
      if (!day || day.used + reserve <= day.limit) return null;
      if ((await ledger.balance(scope, now)).total < reserve) return null;
      if (!(await hold(scope, jobId, reserve, now))) return null;
      return { funding: 'ledger', plan: 'free', reserved: reserve, overageMax: 0 };
    }
    const have = (await ledger.balance(scope, now)).total;
    const reserved = Math.min(have, reserve), overageMax = reserve - reserved;
    if (overageMax > 0) {
      if (!deps.postpay) throw stopFor('closed');
      const check = await deps.postpay.mayCharge(user, noahNeuronOverageMinor(overageMax));
      if (!check.ok) throw stopFor(check.reason);
    }
    if (reserved > 0 && !(await hold(scope, jobId, reserved, now)))
      throw new NoahAgentError('ニューロンの残りが変わりました。もう一度送ってください。', 409);
    return { funding: 'ledger', plan: 'esim', reserved, overageMax };
  }

  /**
   * 仕事が終わった時の確定。使った分を預かり口から運営の口へ、余りを本人へ戻す（1 つの batch）。超えた分は後払いの明細へ。
   * 何度呼んでも 1 回だけ効く（預かり口の残りが、まだ確定していない時の数の時だけ動く）。used が null なら、全部戻す。
   */
  async function settle(input: { user: string; scope: string; jobId: string; funding: NoahNeuronFunding; used: number | null; now: number }) {
    const { user, scope, jobId, funding, now } = input;
    const split = noahNeuronSplit(input.used ?? 0, funding.reserved, funding.overageMax);
    const escrow = escrowOf(scope, jobId);
    const remaining = `(SELECT remaining FROM noah_compute_point_lots WHERE id=?)`;
    const statements: D1PreparedStatement[] = [];
    if (split.fromLedger > 0) {
      const id = crypto.randomUUID();
      statements.push(
        ledger.opStatement(
          { id, owner: POOL_SYSTEM.treasury, kind: 'fee', amount: split.fromLedger, ref: escrow, counterparty: jobId, now },
          { sql: `${remaining}=?`, bind: [escrow, funding.reserved] },
        ),
        ...ledger.debitLotStatements(id, escrow, split.fromLedger),
        ...ledger.creditStatements(id, ledger.treasuryLot(split.fromLedger, now)),
      );
    }
    if (split.refund > 0) {
      // 戻す分は、払った口の一番遅い期限と、送れるか（全部送れる口だった時だけ）を引き継ぐ。途中で止まった時は、少なくとも 7 日後まで。
      const spend = await ledger.findOp(scope, 'spend', `neuron:${jobId}`);
      const origin = spend ? await q(
        `SELECT COALESCE(MAX(l.expires_at),0) AS expiresAt,COALESCE(MIN(l.giftable),0) AS giftable
        FROM noah_compute_point_entries e JOIN noah_compute_point_lots l ON l.id=e.lot_id WHERE e.op_id=? AND e.delta<0`,
        spend.id,
      ).first<{ expiresAt: number; giftable: number }>() : null;
      const id = crypto.randomUUID();
      statements.push(
        ledger.opStatement(
          { id, owner: scope, kind: 'refund', amount: split.refund, ref: `neuron:${jobId}`, counterparty: escrow, now },
          // 使った分を先に動かした後の残りが、戻す分と同じ時だけ（確定の済んだ仕事では、残りは 0）。
          { sql: `${remaining}=?`, bind: [escrow, split.refund] },
        ),
        ...ledger.debitLotStatements(id, escrow, split.refund),
        ...ledger.creditStatements(id, {
          id: `refund:${escrow}`, owner: scope, source: 'refund', amount: split.refund, giftable: !!origin?.giftable,
          expiresAt: Math.max(origin?.expiresAt ?? 0, now + 7 * DAY), now,
        }),
      );
    }
    if (statements.length) await db.batch(statements);
    let chargedMinor = 0;
    if (split.overage > 0 && deps.postpay) {
      const amountMinor = noahNeuronOverageMinor(split.overage);
      const result = await deps.postpay.charge(user, {
        reference: escrow, amountMinor, label: 'クラウドのニューロン（月の分を超えた分）',
        detail: {
          neurons: split.overage, costUsd: Number((split.overage * NOAH_NEURON_USD).toFixed(6)),
          overageBps: NOAH_NEURON_OVERAGE_BPS, yenPerUsd: NOAH_NEURON_BILLING_YEN_PER_USD, jobId,
        },
      });
      chargedMinor = result.chargedMinor;
      if (result.chargedMinor < amountMinor) report('noah_neuron_overage_not_billed', { jobId, amountMinor, chargedMinor, reason: result.reason ?? 'cap' });
    }
    return { ...split, chargedMinor };
  }

  /** キャラクターのかぶりのニューロン（作業票 281 の移し先）。運営が出す「もらった分」。足せた分を返す（月の上限・送り直しは 0）。 */
  async function grantCharacter(scope: string, run: string, amount: number, now: number) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return 0;
    const date = new Date(now);
    const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    const cap = tigerMonthLimit(now, NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons);
    const earned = `(SELECT COALESCE(SUM(amount),0) FROM noah_compute_point_ops WHERE cohort=? AND owner_scope=? AND kind='grant' AND ref LIKE 'character:%' AND created_at>=?)`;
    const got = await q(`SELECT ${earned} AS n`, config.cohort, scope, monthStart).first<{ n: number }>();
    const granted = Math.min(amount, cap - (got?.n ?? 0));
    if (granted <= 0) return 0;
    const id = crypto.randomUUID();
    const [op] = await db.batch([
      ledger.opStatement(
        { id, owner: scope, kind: 'grant', amount: granted, ref: `character:${run}`, counterparty: POOL_SYSTEM.treasury, now },
        { sql: `${earned}+?<=?`, bind: [config.cohort, scope, monthStart, granted, cap] },
      ),
      ...ledger.creditStatements(id, {
        id: `character:${scope}:${run}`, owner: scope, source: 'earned', amount: granted, giftable: false,
        expiresAt: now + config.earnedDays * DAY, now,
      }),
    ]);
    return op.meta.changes === 1 ? granted : 0;
  }

  /** アカウントのメニューに出す数。eSIM の人: 今月の分の残り・たまっている分・今月の後払い。無料の人: たまっている分。 */
  async function view(user: string, scope: string, now: number) {
    const paid = await esim(user);
    if (paid) await ensureBase(user, scope, now);
    const base = paid ? await q(
      `SELECT l.id AS id,l.remaining AS remaining FROM noah_compute_point_ops o JOIN noah_compute_point_entries e ON e.op_id=o.id
        JOIN noah_compute_point_lots l ON l.id=e.lot_id WHERE o.cohort=? AND o.owner_scope=? AND o.kind='grant' AND o.ref=? AND l.expires_at>?`,
      config.cohort, scope, noahNeuronBaseRef(now), now,
    ).first<{ id: string; remaining: number }>() : null;
    const other = await q(
      `SELECT COALESCE(SUM(remaining),0) AS total,MIN(expires_at) AS earliest FROM noah_compute_point_lots
      WHERE cohort=? AND owner_scope=? AND remaining>0 AND expires_at>? AND id<>?`,
      config.cohort, scope, now, base?.id ?? '',
    ).first<{ total: number; earliest: number | null }>();
    const postpay = paid && deps.postpay ? await deps.postpay.month(user).catch(() => null) : null;
    return {
      plan: paid ? 'esim' as const : 'free' as const,
      month: paid ? { left: base?.remaining ?? 0, included: NOAH_NEURON_MONTHLY_INCLUDED } : null,
      stored: { total: other?.total ?? 0, earliestExpiresAt: other?.total ? other.earliest ?? null : null },
      postpay,
    };
  }

  return { ensureBase, admit, settle, grantCharacter, view, audit: ledger.audit, balance: ledger.balance };
}
export type NoahNeuronMeter = ReturnType<typeof createNoahNeuronMeter>;

/** アキラ決済の店（lib/noah-akira-store.ts）から、後払いの口を作る。 */
export function noahNeuronAkiraPostpay(store: {
  person: (ownerId: string) => Promise<{ capMinor: number }>;
  usageOf: (ownerId: string, month: string) => Promise<number>;
  lineByReference: (kind: 'cloud_usage', reference: string) => Promise<{ amount_minor: number } | null>;
  addLine: (input: { ownerId: string; kind: 'cloud_usage'; amountMinor: number; reference: string; label: string; month: string; detail?: Record<string, unknown> }) => Promise<{ ok: boolean; reason?: string }>;
}, lines: { mayUse: (ownerId: unknown, input: { kind: unknown; amountMinor: unknown }) => Promise<{ ok: boolean; reason?: string }> }, monthOf: (ms: number) => string, now: () => number): NoahNeuronPostpay {
  return {
    async mayCharge(user, amountMinor) {
      const check = await lines.mayUse(user, { kind: 'cloud_usage', amountMinor });
      return check.ok ? { ok: true } : { ok: false, reason: check.reason ?? 'closed' };
    },
    async charge(user, input) {
      const existing = await store.lineByReference('cloud_usage', input.reference);
      if (existing) return { chargedMinor: existing.amount_minor };
      const month = monthOf(now());
      const room = Math.max(0, (await store.person(user)).capMinor - await store.usageOf(user, month));
      const charge = Math.min(input.amountMinor, room);
      // 上限を超えた分は請求しない（会社が持つ。lib/noah-akira-lines.ts の accrueUsage と同じ決まり）。
      if (charge === 0) return { chargedMinor: 0, reason: 'cap_reached' };
      const result = await store.addLine({
        ownerId: user, kind: 'cloud_usage', amountMinor: charge, reference: input.reference, label: input.label, month,
        detail: { ...input.detail, usedMinor: input.amountMinor, overCapMinor: input.amountMinor - charge },
      });
      return result.ok ? { chargedMinor: charge } : { chargedMinor: 0, reason: result.reason };
    },
    async month(user) {
      const [me, used] = await Promise.all([store.person(user), store.usageOf(user, monthOf(now()))]);
      return { usedMinor: used, capMinor: me.capMinor };
    },
  };
}
