/**
 * アキラ決済の、月額と使った分の行を受け取る口と、定期便の現金・作った人の分の取り込み（task 216）。
 * 設計: docs/noah/akira-payment-design.md の 4.2・4.8・6.6・R6・R11・R30・9 章（creditOpen）・12 章の J17。
 * - 番号の形は、この file だけで決める（同じ入力で同じ番号。R3）。
 * - 月額は、定期便の差し引きで払った人には足さない（R30）。前の月の締めの前は、待つ。
 * - 使った分は、本人が決めた月の上限を超えた分を請求しない（超えた分は会社が持つ）。
 * - 取り込みは、定期便の行を先に「払い済み」にしてから、帳簿に書く。途中で止まっても、次の回が続きを書く。
 *   銀行で送る予定がある人は飛ばす。試験用の帳簿（realm が test）の取り込みは、本物の定期便の行を読むだけで、変えない。
 * - 月額（plan）は eSIM の利用料（名目は esim_fee）。入口で使える月額の鍵は、eSIM の物だけ（akiraEsimPlanKey）。
 * - 使った分（accrueUsage）のうち cloud_usage は、2026-12-21 の本人決定で使わない（R-noah-fees-02）。入口は、運営の操作も 409。関数と試験は残す。
 *   agent_usage（使った人から、作った人へ渡る代金。会社の取り分 0）は、今までどおり使う（R-noah-fees-01）。
 * - creditOpen の既定は偽。開けるのは本人。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { AKIRA_CHARGE_CLOSED, akiraAccounts, akiraAmount, akiraCanCharge, akiraMonth, akiraMonthOf, type AkiraLineKind } from './noah-akira.ts';
import type { NoahAkiraStore } from './noah-akira-store.ts';
import { TeikibinClaimed } from './noah-teikibin.ts';

const REFERENCE_MAX = 200;
const PLAN_KEY = /^[a-z0-9-]{2,24}$/u;
const ESIM_PLAN_KEY = /^esim(?:-[a-z0-9]+)*$/u;
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;
const CREDIT_PER_RUN = 100;
const JST_OFFSET_MS = 9 * 3_600_000;

/** 入口で受ける月額の鍵。eSIM の利用料（esim、esim-…）だけ。ほかの月額は、2026-12-21 の決定で使わない（R-noah-fees-02）。 */
export function akiraEsimPlanKey(value: unknown): string {
  if (typeof value !== 'string' || !PLAN_KEY.test(value) || !ESIM_PLAN_KEY.test(value)) throw new NoahAgentError(AKIRA_CHARGE_CLOSED, 409);
  return value;
}

/**
 * 運営の line.add で受ける月額の行の番号。plan.accrue と同じ形（plan:<eSIM の鍵>:<本人>:<月>）だけ。
 * 同じ番号になるので、2 つの入口から同じ月の月額を 2 回足せない。
 * 中身も plan.accrue と同じにするため、鍵と、detail の本人の同意（terms・agreedAt）を返す。書くのは accruePlan だけ（契約の日に集める印を、必ず付ける）。
 */
export function akiraEsimPlanLine(input: Record<string, unknown>) {
  const key = akiraEsimPlanKey(typeof input.reference === 'string' ? input.reference.split(':')[1] : undefined);
  if (input.reference !== akiraLineReference({ kind: 'plan', planKey: key, ownerId: input.ownerId as string, month: input.month as string })) {
    throw new NoahAgentError('月額の行の番号を確かめてください。', 400);
  }
  if (input.creatorOwnerId != null || input.agentRef != null || input.titleTradeId != null) throw new NoahAgentError('月額の行に、作者や Agent は付けられません。', 400);
  const detail = (input.detail ?? {}) as Record<string, unknown>;
  if (typeof detail !== 'object' || Array.isArray(detail) || Object.keys(detail).some(name => !['planKey', 'terms', 'agreedAt'].includes(name))
    || (detail.planKey !== undefined && detail.planKey !== key)) throw new NoahAgentError('行の中身を確かめてください。', 400);
  return { planKey: key, consent: { terms: detail.terms, agreedAt: detail.agreedAt } };
}

type UsageKind = 'cloud_usage' | 'agent_usage';
export type AkiraPlanDeduction = 'none' | 'wait' | 'deducted' | 'not_deducted';

/** 定期便の側の口（無い・閉じている時は null）。 */
export type AkiraTeikibinPort = {
  planDeductionFor: (owner: string, month: string) => Promise<AkiraPlanDeduction>;
  markPaid: (actor: string, month: string, code: string, payoutRef: string) => Promise<unknown>;
  /** 銀行で送る予定がある人の受け取り番号（spec-124 の 7.3 章）。取り込みは、この人たちを飛ばす。省いても、markPaid の側が断るので、2 重にはならない。 */
  claimedCodes?: (month: string) => Promise<string[]>;
} | null;

function ownerOf(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) throw new NoahAgentError('本人の番号を確かめてください。', 400);
  return value;
}

function dayOf(value: unknown) {
  if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00+09:00`))) throw new NoahAgentError('日を確かめてください。', 400);
  return value;
}

/** 行の番号（手順 1）。 */
export function akiraLineReference(input:
  | { kind: 'plan'; planKey: string; ownerId: string; month: string }
  | { kind: 'cloud_usage'; ownerId: string; day: string }
  | { kind: 'agent_usage'; agentKey: string; ownerId: string; day: string }) {
  let reference: string;
  if (input.kind === 'plan') {
    if (!PLAN_KEY.test(input.planKey)) throw new NoahAgentError('月額の鍵を確かめてください。', 400);
    reference = `plan:${input.planKey}:${ownerOf(input.ownerId)}:${akiraMonth(input.month)}`;
  } else if (input.kind === 'cloud_usage') {
    reference = `cloud:${ownerOf(input.ownerId)}:${dayOf(input.day)}`;
  } else {
    if (typeof input.agentKey !== 'string' || !input.agentKey.trim()) throw new NoahAgentError('Agent の番号を確かめてください。', 400);
    reference = `usage:${input.agentKey}:${ownerOf(input.ownerId)}:${dayOf(input.day)}`;
  }
  if (reference.length > REFERENCE_MAX) throw new NoahAgentError('番号が長すぎます。', 400);
  return reference;
}

/** eSIM の月額の鍵（esim・esim-…）。契約の日に請求し、寄港日を待たない（W-noah-port-day-7。設計 5.1）。 */
export const akiraContractPlan = (planKey: unknown) => typeof planKey === 'string' && /^esim(?:-|$)/u.test(planKey);

/** その月（日本時間）の契約の日の 0 時。契約した月は、契約した時刻。短い月は、月の最後の日。 */
export function akiraContractDueAt(month: string, agreedAt: number): number {
  if (akiraMonthOf(agreedAt) >= month) return agreedAt;
  const [year, mon] = month.split('-').map(Number);
  const day = Math.min(new Date(agreedAt + JST_OFFSET_MS).getUTCDate(), new Date(Date.UTC(year, mon, 0)).getUTCDate());
  return Date.UTC(year, mon - 1, day) - JST_OFFSET_MS;
}

const todayOf = (ms: number) => new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 10);

export function createNoahAkiraLines(store: NoahAkiraStore, deps: { db: D1Database; now: () => number; teikibin: AkiraTeikibinPort }) {
  const { db } = deps;
  const rules = store.rules;
  const realm = store.realm;
  const now = () => deps.now();
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];

  async function teikibinReady() {
    if (!deps.teikibin) return false;
    try {
      await one('SELECT 1 FROM noah_teikibin_lines LIMIT 1');
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 月額（手順 2・3）
  // ---------------------------------------------------------------------------

  async function accruePlan(input: { ownerId: unknown; planKey: unknown; month: unknown; amountMinor: unknown; label: unknown; consent?: { terms?: unknown; agreedAt?: unknown } | null }) {
    const ownerId = ownerOf(input.ownerId);
    const month = akiraMonth(input.month);
    const current = akiraMonthOf(now());
    const [year, mon] = current.split('-').map(Number);
    const previous = mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, '0')}`;
    if (month > current) throw new NoahAgentError('先の月の月額は、まだ足せません。', 409);
    if (month !== current && month !== previous) throw new NoahAgentError('今の月か、前の月だけ足せます。', 409);
    const reference = akiraLineReference({ kind: 'plan', planKey: String(input.planKey), ownerId, month });
    const consent = input.consent;
    if (!consent || typeof consent.terms !== 'string' || !consent.terms || typeof consent.agreedAt !== 'number') {
      return { ok: false as const, reason: 'consent_required' as const };
    }
    if (await teikibinReady()) {
      const deduction = await deps.teikibin!.planDeductionFor(ownerId, month);
      if (deduction === 'deducted') return { ok: false as const, reason: 'paid_by_teikibin' as const };
      if (deduction === 'wait') return { ok: false as const, reason: 'teikibin_not_closed' as const };
    }
    if (akiraContractPlan(input.planKey)) {
      // 後払いの明細・しきい値・上限に混ぜない、その行だけの明細にする（instant）。足せるかどうかの確かめは、ほかの月額と同じ。
      if (!(await store.lineByReference('plan', reference))) {
        const check = await mayUse(ownerId, { kind: 'plan', amountMinor: input.amountMinor });
        if (!check.ok) return { ok: false as const, reason: check.reason };
      }
      return store.addLine({
        ownerId, kind: 'plan', amountMinor: input.amountMinor as number, reference, label: input.label as string, month, instant: true,
        detail: { planKey: input.planKey, terms: consent.terms, agreedAt: consent.agreedAt, contractDueAt: akiraContractDueAt(month, consent.agreedAt) },
      });
    }
    return store.addLine({
      ownerId, kind: 'plan', amountMinor: input.amountMinor as number, reference, label: input.label as string, month,
      detail: { planKey: input.planKey, terms: consent.terms, agreedAt: consent.agreedAt },
    });
  }

  // ---------------------------------------------------------------------------
  // 使った分（手順 4）と、使う前の確かめ（手順 5）
  // ---------------------------------------------------------------------------

  async function accrueUsage(input: { ownerId: unknown; kind: unknown; day: unknown; usedMinor: unknown; label: unknown; agentRef?: unknown; creatorOwnerId?: unknown; detail?: unknown }) {
    const ownerId = ownerOf(input.ownerId);
    if (input.kind !== 'cloud_usage' && input.kind !== 'agent_usage') throw new NoahAgentError('行の種類を確かめてください。', 400);
    const kind = input.kind as UsageKind;
    const day = dayOf(input.day);
    if (day >= todayOf(now())) throw new NoahAgentError('その日が終わってから足してください。', 409);
    const usedMinor = akiraAmount(input.usedMinor);
    if (kind === 'agent_usage' && (typeof input.agentRef !== 'string' || typeof input.creatorOwnerId !== 'string')) {
      throw new NoahAgentError('Agent と作った人を確かめてください。', 400);
    }
    if (kind === 'cloud_usage' && (input.agentRef !== undefined || input.creatorOwnerId !== undefined)) {
      throw new NoahAgentError('クラウドの行には、Agent を付けません。', 400);
    }
    const reference = kind === 'cloud_usage'
      ? akiraLineReference({ kind, ownerId, day })
      : akiraLineReference({ kind, agentKey: input.agentRef as string, ownerId, day });
    const month = day.slice(0, 7);
    const existing = await store.lineByReference(kind, reference);
    if (existing) {
      return store.addLine({
        ownerId, kind, amountMinor: existing.amount_minor, reference, label: existing.label, month,
        ...(kind === 'agent_usage' ? { agentRef: input.agentRef as string, creatorOwnerId: input.creatorOwnerId as string } : {}),
        detail: JSON.parse(existing.detail || '{}') as Record<string, unknown>,
      });
    }
    const me = await store.person(ownerId);
    // 寄港日まで請求を待つ間は、まだ払っていない額の合計も、同じ上限までにする（W-noah-port-day-7）。
    const waiting = rules.portDayOnly ? await store.capUnpaid(ownerId) : 0;
    const room = Math.max(0, me.capMinor - Math.max(await store.usageOf(ownerId, month), waiting));
    const charge = Math.min(usedMinor, room);
    if (charge === 0) return { ok: false as const, reason: 'cap_reached' as const, overCapMinor: usedMinor };
    const extra = input.detail && typeof input.detail === 'object' && !Array.isArray(input.detail) ? input.detail as Record<string, unknown> : {};
    const result = await store.addLine({
      ownerId, kind, amountMinor: charge, reference, label: input.label as string, month,
      ...(kind === 'agent_usage' ? { agentRef: input.agentRef as string, creatorOwnerId: input.creatorOwnerId as string } : {}),
      detail: { ...extra, usedMinor, overCapMinor: usedMinor - charge },
    });
    if (!result.ok) console.error('[noah-akira] usage_not_billed', { reason: result.reason });
    return result;
  }

  /** 使う前の確かめ（読むだけ。6.6 の表）。 */
  async function mayUse(ownerIdInput: unknown, input: { kind: unknown; amountMinor: unknown }) {
    const ownerId = ownerOf(ownerIdInput);
    const kind = input.kind as AkiraLineKind;
    if (!['plan', 'cloud_usage', 'agent_usage', 'purchase'].includes(kind)) throw new NoahAgentError('行の種類を確かめてください。', 400);
    const me = await store.person(ownerId);
    const usage = kind === 'cloud_usage' || kind === 'agent_usage' ? await store.usageOf(ownerId, akiraMonthOf(now())) : 0;
    return akiraCanCharge({
      open: true, restricted: me.restricted, kind, capMinor: me.capMinor, usageThisMonthMinor: usage,
      unpaidMinor: await store.unpaid(ownerId), amountMinor: akiraAmount(input.amountMinor), hasMethod: me.hasMethod,
      balanceMinor: await store.balance(akiraAccounts.person(ownerId)), offsetAllowed: me.offset, ...(rules.portDayOnly ? { capUnpaidMinor: await store.capUnpaid(ownerId) } : {}),
    });
  }

  // ---------------------------------------------------------------------------
  // 取り込み（手順 6・8）
  // ---------------------------------------------------------------------------

  const creditMove = (ownerId: string, amountMinor: number) => ({
    moves: [{ seq: 1, kind: 'credit' as const, from: akiraAccounts.company, to: akiraAccounts.person(ownerId), amountMinor, lineId: null }],
    totalMinor: amountMinor,
  });

  async function creditTeikibin(monthInput: unknown, actor: string) {
    if (!rules.creditOpen) throw new NoahAgentError('受け取り残高への取り込みは、まだ開いていません。', 409);
    if (!(await teikibinReady())) throw new NoahAgentError('定期便が開いていません。', 409);
    const month = akiraMonth(monthInput);
    if (!(await one("SELECT month FROM noah_teikibin_months WHERE month=? AND state='closed'", month))) {
      throw new NoahAgentError('定期便で、その月を締めてから取り込んでください。', 409);
    }
    // 試験用の帳簿（realm が test）は、本物の定期便の行を読むだけ。振込済みにしない（すると、その人は送る人の表から消えて、お金を受け取らないままになる）。
    const real = realm === 'live';
    // 銀行で送る予定がある人は、入れない（銀行と残高の 2 重を防ぐ。spec-124 の 7.3 章）。
    const claimed = new Set(real ? (await deps.teikibin!.claimedCodes?.(month)) ?? [] : []);
    let credited = 0, skipped = 0, changed = 0, after = '';
    for (;;) {
      // まだこの帳簿に入れていない行だけを、受け取り番号の順に読む。入れた行・予定の行が多くても、残りの人まで進む。
      const rows = await all<{ code: string; owner_id: string; cash_minor: number; payout_state: string }>(
        `SELECT p.code, p.owner_id, l.cash_minor, l.payout_state FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id
          WHERE l.month=? AND l.cash_minor >= 1 AND (l.payout_state='pending'${real ? " OR (l.payout_state='paid' AND l.payout_ref = 'akira:' || l.month || ':' || p.code)" : ''})
            AND NOT EXISTS (SELECT 1 FROM noah_akira_entries e WHERE e.realm=? AND e.kind='credit' AND e.state='posted' AND e.reference = 'teikibin:' || l.month || ':' || p.code)
            AND p.code > ? ORDER BY p.code LIMIT ?`,
        month, realm, after, CREDIT_PER_RUN,
      );
      for (const row of rows) {
        if (credited >= CREDIT_PER_RUN) break;
        if (row.payout_state === 'pending' && claimed.has(row.code)) { skipped++; continue; }
        // 先に定期便の行を払い済みにする（運営の銀行振込と重ならない）。読んでから書く間に予定が入った人は、markPaid が断るので、飛ばす。
        if (real && row.payout_state === 'pending') {
          try { await deps.teikibin!.markPaid(actor, month, row.code, `akira:${month}:${row.code}`); }
          catch (error) {
            if (error instanceof TeikibinClaimed) { skipped++; continue; }
            // 読んでから書く間に、銀行の印か保留が入った人も飛ばす。行がまだ振込待ちなら、別の理由（額の誤りなど）なので、止めて知らせる。
            const line = await one<{ payout_state: string }>('SELECT l.payout_state FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE l.month=? AND p.code=?', month, row.code);
            if (!(error instanceof NoahAgentError) || !line || !['paid', 'held'].includes(line.payout_state)) throw error;
            changed++;
            continue;
          }
        }
        await store.post({ kind: 'credit', reference: `teikibin:${month}:${row.code}`, ...creditMove(row.owner_id, row.cash_minor), note: '定期便の現金', actor });
        credited++;
      }
      if (credited >= CREDIT_PER_RUN || rows.length < CREDIT_PER_RUN) break;
      after = rows.at(-1)!.code;
    }
    return { month, credited, ...(skipped ? { claimed: skipped } : {}), ...(changed ? { changed } : {}) };
  }

  async function creditCreatorShare(input: { ownerId: unknown; entryId: unknown; note: unknown; actor: string }) {
    if (!rules.creditOpen) throw new NoahAgentError('受け取り残高への取り込みは、まだ開いていません。', 409);
    if (!(await teikibinReady())) throw new NoahAgentError('定期便が開いていません。', 409);
    const ownerId = ownerOf(input.ownerId);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (Array.from(note).length < 10) throw new NoahAgentError('理由を 10 字以上で書いてください。', 400);
    if (typeof input.entryId !== 'string' || !input.entryId.trim() || input.entryId.length > 120) throw new NoahAgentError('記録の番号を確かめてください。', 400);
    const entry = await one<{ kind: string; amount_minor: number; voided_at: number | null }>('SELECT kind, amount_minor, voided_at FROM noah_teikibin_entries WHERE id=?', input.entryId);
    if (!entry) throw new NoahAgentError('見つかりません。', 404);
    if (entry.kind !== 'creator_share' || entry.voided_at !== null) throw new NoahAgentError('作った人の分の記録ではありません。', 409);
    const posted = await store.post({ kind: 'credit', reference: `creator-share:${input.entryId}`, ...creditMove(ownerId, entry.amount_minor), note: note.slice(0, 200), actor: input.actor });
    return { reference: posted.reference, amountMinor: entry.amount_minor };
  }

  /** 監査の J17。定期便の行が akira: の番号で払い済みなのに、帳簿に credit の取引が無い数。表が無い時は null。 */
  async function auditJ17() {
    if (!(await teikibinReady())) return null;
    const row = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id
        WHERE l.payout_state='paid' AND l.payout_ref = 'akira:' || l.month || ':' || p.code
          AND NOT EXISTS (SELECT 1 FROM noah_akira_entries e WHERE e.realm=? AND e.kind='credit' AND e.state='posted' AND e.reference = 'teikibin:' || l.month || ':' || p.code)`,
      realm,
    );
    return Number(row?.n ?? 0);
  }

  return { accruePlan, accrueUsage, mayUse, creditTeikibin, creditCreatorShare, auditJ17 };
}

export type NoahAkiraLines = ReturnType<typeof createNoahAkiraLines>;
