/**
 * アキラ決済の払い出し（task 214）。設計: docs/noah/akira-payment-design.md の 4.4・5.3・5.5・6.4・8 章。
 * - 払う前に、受け取り残高を預かり口（hold:payout:<番号>）へ移す。同じお金を 2 回使わせない（R16）。
 * - Noah の払い出しの手数料は 0 円。受け取る人が持つのは、外の実費だけ。分担が実費を超えた分は戻す（RQ15・J18）。
 * - 同意の無い人からは、分担を取らない（繰り越す）。口座の番号は、どこにも持たない（R19）。
 * - 送金が分からない時は、送り直さない。transfer_group で読み直して決める（R18）。
 * - 率・額の数字は、この file に書かない。全部 rules から読む。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { AKIRA_TEST_CSV,
  akiraAccounts, akiraAllocate, akiraMonth, akiraMonthOf, akiraPayoutFailedMoves, akiraPayoutHoldMoves, akiraPayoutPaidMoves,
  akiraPayoutPlan, akiraMonthStart,
} from './noah-akira.ts';
import { akiraLedgerMoney, akiraSameMoney, type AkiraProvider } from './noah-akira-provider.ts';
import type { NoahAkiraStore } from './noah-akira-store.ts';

type Rail = 'akira_test' | 'stripe_connect' | 'bank_manual';
export type AkiraPayoutRow = {
  id: string; realm: string; owner_id: string; month: string; amount_minor: number; cost_share_minor: number; net_minor: number;
  rail: Rail; destination_ref: string | null; state: 'pending' | 'requested' | 'paid' | 'failed' | 'held' | 'unknown'; attempt: number;
  provider_ref: string | null; paid_by: string | null; note: string; consent_terms: string | null; actual_fee_minor: number | null;
  created_at: number; settled_at: number | null;
};

/** 送金を頼んでから、決済会社に記録が無ければ「届いていない」と決めるまでの待ち時間（通信の決まり。監査の J11 と同じ）。 */
const UNKNOWN_WAIT_MS = 10 * 60_000;
const PAGE = 200;

export function createNoahAkiraPayout(store: NoahAkiraStore, deps: {
  db: D1Database; now: () => number; uuid?: () => string;
  /** 決済の会社（型は lib/noah-akira-provider.ts）。鍵の名前 stripe は、前からの呼び名。 */
  stripe: AkiraProvider | null;
}) {
  const { db } = deps;
  const rules = store.rules;
  const realm = store.realm;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  // ---------------------------------------------------------------------------
  // 道と実費（手順 1・2）
  // ---------------------------------------------------------------------------

  /** 払い出しの道。受取先の準備ができていれば送金、運営が決めた人は銀行振込、ほかは無し。 */
  async function payoutRail(ownerId: string): Promise<{ rail: Rail; destination: string | null } | null> {
    let seller: { account_id: string | null } | null = null;
    try {
      seller = await one<{ account_id: string | null }>(
        'SELECT account_id FROM sky_commerce_sellers WHERE user_id=? AND mode=? AND account_id IS NOT NULL ORDER BY created_at DESC LIMIT 1',
        ownerId, realm,
      );
    } catch {
      seller = null; // 受取先の表が無い環境（試験の台など）。
    }
    if (seller?.account_id) {
      if (deps.stripe) {
        const ready = await deps.stripe.accountReady(seller.account_id).catch(() => false);
        if (ready) return { rail: 'stripe_connect', destination: seller.account_id };
      } else if (realm === 'test') {
        // 決済会社の鍵が無い試験の環境だけ、通信しない試験の道で払う（手順 14）。
        return { rail: 'akira_test', destination: null };
      }
    }
    if ((await store.person(ownerId)).manualPayout) return { rail: 'bank_manual', destination: null };
    return null;
  }

  /** akiraPayoutPlan に渡す、外の実費の 2 つの数（手順 2）。 */
  function payoutCostInput(rail: Rail) {
    if (rail === 'bank_manual') return { fixedCostMinor: rules.payoutBankFeeMinor, costBps: 0 };
    return { fixedCostMinor: rules.payoutStripeMonthlyMinor + rules.payoutStripePerPayoutMinor, costBps: rules.payoutStripeBps };
  }

  const minimumOf = (own: number | null) => Math.max(rules.payoutMinMinor, own ?? 0);

  /** 今の残高を払い出した時の実数（手順 4）。道が無い人は null。 */
  async function payoutQuote(ownerId: string) {
    const route = await payoutRail(ownerId);
    if (!route) return null;
    const me = await store.person(ownerId);
    const balanceMinor = await store.balance(akiraAccounts.person(ownerId));
    const plan = akiraPayoutPlan({
      balanceNowMinor: balanceMinor, balanceAtCutoffMinor: balanceMinor, minMinor: minimumOf(me.payoutMinMinor),
      ...payoutCostInput(route.rail), bearer: rules.payoutBearer,
    });
    const amountMinor = Math.max(0, balanceMinor);
    const cost = akiraPayoutPlan({ balanceNowMinor: amountMinor, balanceAtCutoffMinor: amountMinor, minMinor: 1, ...payoutCostInput(route.rail), bearer: rules.payoutBearer });
    return {
      rail: route.rail, amountMinor, costMinor: plan.action === 'pay' ? plan.costShareMinor : cost.costShareMinor,
      netMinor: plan.action === 'pay' ? plan.netMinor : Math.max(0, amountMinor - cost.costShareMinor), minMinor: minimumOf(me.payoutMinMinor),
    };
  }

  // ---------------------------------------------------------------------------
  // 下書きと実行（手順 5・6）
  // ---------------------------------------------------------------------------

  function closedMonth(month: unknown) {
    const value = akiraMonth(month);
    if (value >= akiraMonthOf(now())) throw new NoahAgentError('月が終わってから締めてください。', 409);
    return value;
  }

  function nextMonthStart(month: string) {
    const [year, mon] = month.split('-').map(Number);
    const next = mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, '0')}`;
    return akiraMonthStart(next);
  }

  async function decideOne(ownerId: string, cutoff: number) {
    const route = await payoutRail(ownerId);
    const me = await store.person(ownerId);
    const account = akiraAccounts.person(ownerId);
    const base = { ownerId, ownerRef: ownerId.slice(0, 12), rail: route?.rail ?? null, destination: route?.destination ?? null };
    const carry = (reason: string) => ({ ...base, action: 'carry' as const, amountMinor: 0, costShareMinor: 0, netMinor: 0, reason });
    if (!route) return carry('destination_required');
    const balanceNowMinor = await store.balance(account);
    const balanceAtCutoffMinor = await store.balance(account, cutoff);
    const plan = akiraPayoutPlan({
      balanceNowMinor, balanceAtCutoffMinor, minMinor: minimumOf(me.payoutMinMinor), ...payoutCostInput(route.rail), bearer: rules.payoutBearer,
    });
    if (plan.action === 'carry') return carry(Math.min(balanceNowMinor, balanceAtCutoffMinor) <= 0 ? 'no_balance' : 'below_minimum');
    if (plan.costShareMinor > 0 && me.payoutTerms !== rules.payoutTerms) return carry('consent_required');
    return { ...base, action: 'pay' as const, amountMinor: plan.amountMinor, costShareMinor: plan.costShareMinor, netMinor: plan.netMinor, reason: null, consent: plan.costShareMinor > 0 ? me.payoutTerms : null };
  }

  /** 残高が正の人を、口の名前の順に 1 頁（200 人）。 */
  async function positivePeople(after: string) {
    const rows = await all<{ account: string }>(
      `SELECT account FROM (
        SELECT m.to_account AS account, SUM(m.amount_minor) AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
          WHERE e.realm=? AND e.state='posted' AND m.to_account LIKE 'person:%' GROUP BY m.to_account
        UNION ALL
        SELECT m.from_account, -SUM(m.amount_minor) FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
          WHERE e.realm=? AND e.state='posted' AND m.from_account LIKE 'person:%' GROUP BY m.from_account
      ) WHERE account > ? GROUP BY account HAVING SUM(delta) > 0 ORDER BY account LIMIT ?`,
      realm, realm, `person:${after}`, PAGE + 1,
    );
    const owners = rows.slice(0, PAGE).map(row => row.account.slice('person:'.length));
    return { owners, next: rows.length > PAGE ? owners[owners.length - 1] : null };
  }

  async function payoutPreview(monthInput: unknown, after = '') {
    const month = closedMonth(monthInput);
    const cutoff = nextMonthStart(month);
    const page = await positivePeople(after);
    const people = [];
    for (const ownerId of page.owners) people.push(await decideOne(ownerId, cutoff));
    const paying = people.filter(row => row.action === 'pay');
    return {
      month, next: page.next,
      people: people.map(({ ownerRef, action, amountMinor, costShareMinor, netMinor, rail, reason }) => ({ ownerRef, action, amountMinor, costShareMinor, netMinor, rail, reason })),
      payCount: paying.length, carryCount: people.length - paying.length,
      totalMinor: paying.reduce((sum, row) => sum + row.amountMinor, 0),
      portDay: await store.portDay.noticeForMonth(month, now()),
    };
  }

  /**
   * 会社からお金を出す操作は、寄港日の中だけ（R-noah-port-day-03）。寄港日の種が無い環境では、portDayOnly を切っていても開けない。
   * 台帳の外で済んだ振込の記録（payoutPaid）と、送った結果の読み直し（payoutCheck）は、お金を出さないので、止めない。
   */
  async function needPortDay(text: string) {
    if (!rules.portDayOnly && (await store.portDay.state()) === 'ready') return;
    const closed = await store.portDay.closedReason(now(), text);
    if (closed) throw new NoahAgentError(closed.message, closed.status);
  }

  async function payoutRun(monthInput: unknown, input: { actor: string; after?: string }) {
    if (!rules.payoutOpen) throw new NoahAgentError('払い出しは、まだ開いていません。', 409);
    const month = closedMonth(monthInput);
    // お金が実際に動くのは寄港日だけ（2026-12-13。設計 5.1）。下書き（payoutPreview）は、いつでも見られる。
    await needPortDay('払い出しは、寄港日にだけ実行できます。');
    const audit = await store.audit();
    if (audit.J1 !== 0 || audit.J2 !== 0 || audit.J3 !== 0) throw new NoahAgentError('帳簿の確かめが合いません。払い出しを止めました。', 409);
    const cutoff = nextMonthStart(month);
    const page = await positivePeople(input.after ?? '');
    let made = 0;
    let skipped = 0;
    for (const ownerId of page.owners) {
      const row = await decideOne(ownerId, cutoff);
      if (row.action !== 'pay' || !row.rail) continue;
      const id = uuid();
      const account = akiraAccounts.person(ownerId);
      // 「今の残高が額以上」の時だけ、行を入れる。同じ人・同じ月の行がもうあれば、入らない（一意の決まり）。
      const inserted = await run(
        `INSERT OR IGNORE INTO noah_akira_payouts (id, realm, owner_id, month, amount_minor, cost_share_minor, net_minor, rail, destination_ref, state, attempt, consent_terms, created_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ? WHERE (${BALANCE_OF}) >= ?`,
        id, realm, ownerId, month, row.amountMinor, row.costShareMinor, row.netMinor, row.rail, row.destination, row.consent ?? null, now(),
        realm, account, realm, account, row.amountMinor,
      );
      if (inserted !== 1) { skipped++; continue; }
      const hold = akiraPayoutHoldMoves({ realm, payee: ownerId, payoutId: id, amountMinor: row.amountMinor });
      await store.post({ kind: 'payout_hold', reference: `payout:${id}:1`, ...hold, actor: input.actor });
      made++;
    }
    // 途中で止まった払い出し（行はあるが、預かりが書けていない）を、続きから書く。
    for (const payout of await all<AkiraPayoutRow>("SELECT * FROM noah_akira_payouts WHERE realm=? AND month=? AND state='pending'", realm, month)) {
      const hold = akiraPayoutHoldMoves({ realm, payee: payout.owner_id, payoutId: payout.id, amountMinor: payout.amount_minor });
      await store.post({ kind: 'payout_hold', reference: `payout:${payout.id}:${payout.attempt}`, ...hold, actor: input.actor });
    }
    return { month, made, skipped, next: page.next };
  }

  // ---------------------------------------------------------------------------
  // 送金・記録・失敗（手順 7・8・10・14）
  // ---------------------------------------------------------------------------

  async function load(payoutId: unknown) {
    if (typeof payoutId !== 'string' || payoutId.length < 8 || payoutId.length > 64) throw new NoahAgentError('見つかりません。', 404);
    const row = await one<AkiraPayoutRow>('SELECT * FROM noah_akira_payouts WHERE realm=? AND id=?', realm, payoutId);
    if (!row) throw new NoahAgentError('見つかりません。', 404);
    return row;
  }

  async function markPaid(payout: AkiraPayoutRow, input: { providerRef: string; actor: string; actualFeeMinor?: number }) {
    const changed = await run(
      `UPDATE noah_akira_payouts SET state='paid', provider_ref=?, paid_by=?, settled_at=?, actual_fee_minor=COALESCE(actual_fee_minor, ?)
        WHERE realm=? AND id=? AND state IN ('pending', 'requested', 'unknown')`,
      input.providerRef, input.actor, now(), input.actualFeeMinor ?? null, realm, payout.id,
    );
    const latest = await load(payout.id);
    if (changed !== 1 && latest.state !== 'paid') throw new NoahAgentError('この払い出しは、今は記録できません。', 409);
    const done = akiraPayoutPaidMoves({
      realm, payoutId: payout.id, rail: payout.rail, amountMinor: payout.amount_minor, netMinor: payout.net_minor,
      costShareMinor: payout.cost_share_minor, actualFeeMinor: input.actualFeeMinor ?? 0,
    });
    await store.post({ kind: 'payout_paid', reference: `payout:${payout.id}:${payout.attempt}`, ...done, actor: input.actor });
    // 銀行振込で、分担が実額より多い時は、差をその場で戻す（手順 8 の 3）。
    if (payout.rail === 'bank_manual' && input.actualFeeMinor !== undefined && payout.cost_share_minor > input.actualFeeMinor) {
      await returnShare(payout, payout.cost_share_minor - input.actualFeeMinor, input.actor);
    }
    return load(payout.id);
  }

  async function returnShare(payout: Pick<AkiraPayoutRow, 'id' | 'owner_id'>, amountMinor: number, actor: string) {
    await store.post({
      kind: 'credit', reference: `payout-cost-return:${payout.id}`, actor, note: '払い出しの実費の分担を戻す',
      moves: [{ seq: 1, kind: 'credit', from: akiraAccounts.company, to: akiraAccounts.person(payout.owner_id), amountMinor, lineId: null }],
      totalMinor: amountMinor,
    });
  }

  async function payoutFail(payoutId: unknown, input: { reason: string; actor: string }) {
    const payout = await load(payoutId);
    if (payout.state === 'failed') return payout;
    const changed = await run(
      "UPDATE noah_akira_payouts SET state='failed', note=? WHERE realm=? AND id=? AND state IN ('requested', 'unknown', 'pending')",
      String(input.reason ?? '').slice(0, 200), realm, payout.id,
    );
    if (changed !== 1) throw new NoahAgentError('この払い出しは、今は取りやめられません。', 409);
    const back = akiraPayoutFailedMoves({ realm, payee: payout.owner_id, payoutId: payout.id, amountMinor: payout.amount_minor });
    await store.post({ kind: 'payout_failed', reference: `payout:${payout.id}:${payout.attempt}`, ...back, actor: input.actor });
    return load(payout.id);
  }

  async function payoutRetry(payoutId: unknown, input: { actor: string }) {
    const payout = await load(payoutId);
    if (payout.state !== 'failed') throw new NoahAgentError('やり直せるのは、失敗した払い出しだけです。', 409);
    const account = akiraAccounts.person(payout.owner_id);
    const attempt = payout.attempt + 1;
    const changed = await run(
      `UPDATE noah_akira_payouts SET state='pending', attempt=?, note='' WHERE realm=? AND id=? AND state='failed' AND (${BALANCE_OF}) >= amount_minor`,
      attempt, realm, payout.id, realm, account, realm, account,
    );
    if (changed !== 1) throw new NoahAgentError('受け取り残高が足りないので、やり直せません。', 409);
    const hold = akiraPayoutHoldMoves({ realm, payee: payout.owner_id, payoutId: payout.id, amountMinor: payout.amount_minor });
    await store.post({ kind: 'payout_hold', reference: `payout:${payout.id}:${attempt}`, ...hold, actor: input.actor });
    return load(payout.id);
  }

  async function payoutHold(payoutId: unknown, held: boolean) {
    const payout = await load(payoutId);
    const changed = await run(
      'UPDATE noah_akira_payouts SET state=? WHERE realm=? AND id=? AND state=?', held ? 'held' : 'pending', realm, payout.id, held ? 'pending' : 'held',
    );
    if (changed !== 1) throw new NoahAgentError('今の状態では、この操作はできません。', 409);
    return load(payout.id);
  }

  /** 分からない送金を読み直す（送り直さない。手順 7 の 4）。 */
  async function payoutCheck(payoutId: unknown, input: { actor: string }) {
    const payout = await load(payoutId);
    if (payout.state !== 'unknown' && payout.state !== 'requested') return { payout, needsReview: false };
    if (!deps.stripe || payout.rail !== 'stripe_connect') throw new NoahAgentError('決済の接続設定が完了していません。', 409);
    let found;
    try {
      found = await deps.stripe.findTransfers({ payoutId: payout.id, attempt: payout.attempt });
    } catch {
      return { payout, needsReview: false };
    }
    if (found.length === 1 && akiraSameMoney(found[0], payout.net_minor) && found[0].destination === payout.destination_ref) {
      return { payout: await markPaid(payout, { providerRef: found[0].id, actor: input.actor }), needsReview: false };
    }
    if (found.length === 0) {
      const asked = payout.settled_at ?? payout.created_at;
      if (now() - asked > UNKNOWN_WAIT_MS) return { payout: await payoutFail(payout.id, { reason: 'transfer_missing', actor: input.actor }), needsReview: false };
      return { payout, needsReview: false };
    }
    return { payout, needsReview: true };
  }

  async function payoutSend(payoutId: unknown, input: { actor: string }) {
    let payout = await load(payoutId);
    if (payout.state === 'unknown') {
      const checked = await payoutCheck(payout.id, input);
      payout = checked.payout;
      if (payout.state !== 'pending') return payout;
    }
    if (payout.state === 'paid') return payout;
    if (payout.state !== 'pending') throw new NoahAgentError('今の状態では、送金できません。', 409);
    if (payout.rail === 'bank_manual') throw new NoahAgentError('銀行振込は、運営が振り込んだ後に記録してください。', 409);
    // 寄港日に作った払い出しを、寄港日の外で送らない。残った分は、次の寄港日に続きから送れる。
    await needPortDay('送金は、寄港日にだけできます。');
    if (payout.rail === 'akira_test') {
      if (realm !== 'test') throw new NoahAgentError('試験の道は、本物のお金では使えません。', 409);
      return markPaid(payout, { providerRef: `akira_test:${payout.id}:${payout.attempt}`, actor: input.actor });
    }
    if (!deps.stripe || !payout.destination_ref) throw new NoahAgentError('決済の接続設定が完了していません。', 409);
    // 送金を頼んだ時刻を settled_at に置く（paid の前は空の列。読み直しの 10 分は、この時刻から数える）。
    const changed = await run(
      "UPDATE noah_akira_payouts SET state='requested', settled_at=? WHERE realm=? AND id=? AND state='pending'", now(), realm, payout.id,
    );
    if (changed !== 1) throw new NoahAgentError('今の状態では、送金できません。', 409);
    let transfer;
    try {
      transfer = await deps.stripe.transfer({ payoutId: payout.id, attempt: payout.attempt, ...akiraLedgerMoney(payout.net_minor), destination: payout.destination_ref });
    } catch (error) {
      if (error instanceof Error && 'status' in error && (error as { status: number }).status === 422) {
        return payoutFail(payout.id, { reason: 'declined', actor: input.actor });
      }
      await run("UPDATE noah_akira_payouts SET state='unknown' WHERE realm=? AND id=? AND state='requested'", realm, payout.id);
      return load(payout.id);
    }
    if (!akiraSameMoney(transfer, payout.net_minor) || transfer.destination !== payout.destination_ref) {
      await run("UPDATE noah_akira_payouts SET state='unknown' WHERE realm=? AND id=? AND state='requested'", realm, payout.id);
      return load(payout.id);
    }
    return markPaid(payout, { providerRef: transfer.id, actor: input.actor });
  }

  /** 運営の銀行振込の記録（手順 8）。振込の番号と、銀行に払った手数料の実額を必ず入れる。 */
  async function payoutPaid(payoutId: unknown, input: { ref: unknown; feeMinor: unknown; actor: string }) {
    const payout = await load(payoutId);
    const ref = typeof input.ref === 'string' ? input.ref.trim() : '';
    if (ref.length < 3 || ref.length > 120) throw new NoahAgentError('振込の番号を確かめてください。', 400);
    if (typeof input.feeMinor !== 'number' || !Number.isSafeInteger(input.feeMinor) || input.feeMinor < 0 || input.feeMinor > 99_999) {
      throw new NoahAgentError('振込の手数料の実額を確かめてください。', 400);
    }
    if (payout.rail !== 'bank_manual') throw new NoahAgentError('銀行振込の払い出しではありません。', 409);
    if (payout.state === 'paid' && payout.provider_ref === `bank:${ref}`) return payout;
    if (payout.state !== 'pending') throw new NoahAgentError('今の状態では、記録できません。', 409);
    const used = await one<{ id: string }>('SELECT id FROM noah_akira_payouts WHERE realm=? AND provider_ref=?', realm, `bank:${ref}`);
    if (used) throw new NoahAgentError('この振込の番号は、もう使われています。', 409);
    return markPaid(payout, { providerRef: `bank:${ref}`, actor: input.actor, actualFeeMinor: input.feeMinor });
  }

  /** 運営が、銀行振込で払う人を決める（手順 1 の payout.manual）。 */
  async function setManual(ownerId: unknown, manual: unknown) {
    if (typeof ownerId !== 'string' || !ownerId.trim() || ownerId.length > 256) throw new NoahAgentError('本人の番号を確かめてください。', 400);
    if (typeof manual !== 'boolean') throw new NoahAgentError('銀行振込にするかを確かめてください。', 400);
    await store.saveSettings(ownerId, {});
    await run('UPDATE noah_akira_people SET manual_payout=?, updated_at=? WHERE realm=? AND owner_id=?', manual ? 1 : 0, now(), realm, ownerId);
    return { ownerRef: ownerId.slice(0, 12), manual };
  }

  // ---------------------------------------------------------------------------
  // Stripe の送金の実額と、戻す額（手順 9）
  // ---------------------------------------------------------------------------

  async function payoutFee(input: { month: unknown; actualMinor: unknown; note: unknown; actor: string }) {
    const month = akiraMonth(input.month);
    if (typeof input.actualMinor !== 'number' || !Number.isSafeInteger(input.actualMinor) || input.actualMinor < 0 || input.actualMinor > 99_999_999) {
      throw new NoahAgentError('実額を確かめてください。', 400);
    }
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (Array.from(note).length < 10) throw new NoahAgentError('理由を 10 字以上で書いてください。', 400);
    const actualMinor = input.actualMinor;
    const reference = `connect-fee:${month}`;
    const existing = await one<{ total_minor: number }>("SELECT total_minor FROM noah_akira_entries WHERE realm=? AND kind='adjust' AND reference=?", realm, reference);
    if (existing && existing.total_minor !== actualMinor) throw new NoahAgentError('この月の実額は、もう書いてあります。', 409);
    if (actualMinor > 0) {
      await store.post({
        kind: 'adjust', reference, actor: input.actor, note: note.slice(0, 200), totalMinor: actualMinor,
        moves: [{ seq: 1, kind: 'payout_fee', from: akiraAccounts.company, to: akiraAccounts.psp('stripe_connect'), amountMinor: actualMinor, lineId: null }],
      });
    }
    const paid = await connectPaidIn(month);
    const sharesMinor = paid.reduce((sum, row) => sum + row.cost_share_minor, 0);
    let returnedMinor = 0;
    let returned = 0;
    if (sharesMinor > actualMinor) {
      const parts = akiraAllocate(sharesMinor - actualMinor, paid.map(row => row.cost_share_minor));
      for (const [index, row] of paid.entries()) {
        if (parts[index] <= 0) continue;
        await returnShare(row, parts[index], input.actor);
        returnedMinor += parts[index];
        returned++;
      }
    }
    return { sharesMinor, actualMinor, returnedMinor, returned };
  }

  /** その月（日本時間）に paid になった、送金の払い出し（番号の順）。 */
  function connectPaidIn(month: string) {
    return all<AkiraPayoutRow>(
      "SELECT * FROM noah_akira_payouts WHERE realm=? AND rail='stripe_connect' AND state='paid' AND settled_at>=? AND settled_at<? ORDER BY id",
      realm, akiraMonthStart(month), nextMonthStart(month),
    );
  }

  /** 監査の J18（手順 13）。分担が、外の実費と戻した額を超えて残っている数。 */
  async function auditJ18() {
    const returned = async (id: string) => Number((await one<{ total: number }>(
      "SELECT COALESCE(SUM(total_minor), 0) AS total FROM noah_akira_entries WHERE realm=? AND kind='credit' AND reference=? AND state='posted'",
      realm, `payout-cost-return:${id}`,
    ))?.total ?? 0);
    let count = 0;
    for (const row of await all<AkiraPayoutRow>("SELECT * FROM noah_akira_payouts WHERE realm=? AND rail='bank_manual' AND state='paid' AND actual_fee_minor IS NOT NULL", realm)) {
      if (row.cost_share_minor - (row.actual_fee_minor ?? 0) - await returned(row.id) >= 1) count++;
    }
    for (const fee of await all<{ reference: string; total_minor: number }>("SELECT reference, total_minor FROM noah_akira_entries WHERE realm=? AND kind='adjust' AND reference LIKE 'connect-fee:%' AND state='posted'", realm)) {
      const rows = await connectPaidIn(fee.reference.slice('connect-fee:'.length));
      let left = rows.reduce((sum, row) => sum + row.cost_share_minor, 0) - fee.total_minor;
      for (const row of rows) left -= await returned(row.id);
      if (left >= 1) count++;
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // 一覧・CSV・突き合わせ（手順 11・12）
  // ---------------------------------------------------------------------------

  async function mine(ownerId: string) {
    const rows = await all<AkiraPayoutRow>('SELECT * FROM noah_akira_payouts WHERE realm=? AND owner_id=? ORDER BY created_at DESC LIMIT 12', realm, ownerId);
    const out = [];
    for (const row of rows) {
      const back = await one<{ total: number }>(
        "SELECT COALESCE(SUM(total_minor), 0) AS total FROM noah_akira_entries WHERE realm=? AND kind='credit' AND reference=? AND state='posted'",
        realm, `payout-cost-return:${row.id}`,
      );
      out.push({ id: row.id, month: row.month, amountMinor: row.amount_minor, costShareMinor: row.cost_share_minor, returnedMinor: Number(back?.total ?? 0), netMinor: row.net_minor, state: row.state });
    }
    return out;
  }

  async function list(monthInput: unknown, after = '') {
    const month = akiraMonth(monthInput);
    const rows = await all<AkiraPayoutRow>('SELECT * FROM noah_akira_payouts WHERE realm=? AND month=? AND id>? ORDER BY id LIMIT ?', realm, month, after, PAGE + 1);
    return {
      month,
      payouts: rows.slice(0, PAGE).map(row => ({
        id: row.id, ownerRef: row.owner_id.slice(0, 12), rail: row.rail, state: row.state, attempt: row.attempt, amountMinor: row.amount_minor,
        costShareMinor: row.cost_share_minor, netMinor: row.net_minor, actualFeeMinor: row.actual_fee_minor,
      })),
      next: rows.length > PAGE ? rows[PAGE - 1].id : null,
    };
  }

  /**
   * 銀行振込の、まだ振り込んでいない行の CSV。口座の番号は出さない（持っていない）。振り込むための表なので、寄港日にだけ出す。
   * 試験用の帳簿の表は、見出しと全部の行の先頭に「試験用。振り込まない」を付ける（同じ人が、本物の定期便の CSV にも出るため）。本物の帳簿の表は変えない。設定（NOAH_AKIRA）が閉じている間も、中身は前のまま（file の名前と運営の画面には、試験用と出る）。
   */
  async function exportCsv(monthInput: unknown) {
    const month = akiraMonth(monthInput);
    // 設定が閉じていて、種か表がまだ無い環境では、今までどおり出す（閉じている間は、払い出しの行を作れない）。
    if (store.settingOpen || (await store.portDay.state()) === 'ready') await needPortDay('振込の表は、寄港日に出します。');
    const rows = await all<AkiraPayoutRow>("SELECT * FROM noah_akira_payouts WHERE realm=? AND month=? AND rail='bank_manual' AND state='pending' ORDER BY id", realm, month);
    const lines = ['payout_id,owner_ref,net_minor', ...rows.map(row => `${row.id},${row.owner_id.slice(0, 12).replace(/[",\r\n]/gu, '_')},${row.net_minor}`)];
    return `${(realm === 'live' || !store.settingOpen ? lines : lines.map((line, index) => `${index ? AKIRA_TEST_CSV : 'test_only'},${line}`)).join('\n')}\n`;
  }

  /** 決済会社の記録と、帳簿を比べる（J12）。読むだけ。1 回に 200 件まで。 */
  async function reconcile(monthInput: unknown) {
    const month = akiraMonth(monthInput);
    if (!deps.stripe) throw new NoahAgentError('決済の接続設定が完了していません。', 409);
    const mismatched: { kind: string; ref: string; field: string }[] = [];
    let checked = 0;
    const start = akiraMonthStart(month);
    const end = nextMonthStart(month);
    const collections = await all<{ provider_ref: string; amount_minor: number; fee_minor: number | null }>(
      "SELECT provider_ref, amount_minor, fee_minor FROM noah_akira_collections WHERE realm=? AND state='succeeded' AND rail IN ('stripe_card', 'stripe_bank') AND settled_at>=? AND settled_at<? AND provider_ref IS NOT NULL ORDER BY id LIMIT ?",
      realm, start, end, PAGE,
    );
    for (const row of collections) {
      checked++;
      const payment = await deps.stripe.readPayment(row.provider_ref).catch(() => null);
      if (!payment) { mismatched.push({ kind: 'collection', ref: row.provider_ref, field: 'missing' }); continue; }
      if (payment.status !== 'succeeded') mismatched.push({ kind: 'collection', ref: row.provider_ref, field: 'status' });
      if (!akiraSameMoney(payment, row.amount_minor)) mismatched.push({ kind: 'collection', ref: row.provider_ref, field: 'amount' });
      if (payment.feeMinor !== row.fee_minor) mismatched.push({ kind: 'collection', ref: row.provider_ref, field: 'fee' });
    }
    const payouts = await all<AkiraPayoutRow>(
      "SELECT * FROM noah_akira_payouts WHERE realm=? AND rail='stripe_connect' AND state='paid' AND settled_at>=? AND settled_at<? ORDER BY id LIMIT ?",
      realm, start, end, Math.max(0, PAGE - checked),
    );
    for (const row of payouts) {
      checked++;
      const transfer = await deps.stripe.readTransfer(row.provider_ref as string).catch(() => null);
      if (!transfer) { mismatched.push({ kind: 'payout', ref: row.provider_ref as string, field: 'missing' }); continue; }
      if (!akiraSameMoney(transfer, row.net_minor)) mismatched.push({ kind: 'payout', ref: row.provider_ref as string, field: 'amount' });
      if (transfer.destination !== row.destination_ref) mismatched.push({ kind: 'payout', ref: row.provider_ref as string, field: 'destination' });
      if (transfer.reversed) mismatched.push({ kind: 'payout', ref: row.provider_ref as string, field: 'status' });
    }
    return { month, checked, mismatched };
  }

  return {
    payoutRail, payoutCostInput, payoutQuote, payoutPreview, payoutRun, payoutSend, payoutCheck, payoutPaid, payoutFail, payoutRetry,
    payoutHold, setManual, payoutFee, auditJ18, mine, list, exportCsv, reconcile,
  };
}

export type NoahAkiraPayout = ReturnType<typeof createNoahAkiraPayout>;

/** 人の口の今の残高（posted の取引だけ）。引数は realm・口・realm・口の順。 */
const BALANCE_OF = `SELECT COALESCE((SELECT SUM(m.amount_minor) FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
    WHERE e.realm=? AND e.state='posted' AND m.to_account=?), 0)
  - COALESCE((SELECT SUM(m.amount_minor) FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id
    WHERE e.realm=? AND e.state='posted' AND m.from_account=?), 0)`;
