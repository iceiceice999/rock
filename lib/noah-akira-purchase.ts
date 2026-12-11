/**
 * 今ある買い切り（アキラ決済のテスト台帳）を、帳簿につなぐ（task 212）。
 * アキラ決済が開いていて（NOAH_AKIRA=on・設定が正しい）、表がある時だけ、つなぎを返す。それ以外は null（今までと何も変わらない）。
 * 帳簿は、注文の側が決めた結果を書くだけ。書けなくても、注文の結果は変えない（例外を外に出さない）。
 */
import type { CommerceOrder } from './sky-commerce-store.ts';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config.ts';
import { akiraMonthOf } from './noah-akira.ts';
import { createNoahAkiraStore } from './noah-akira-store.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;

function report(reason: string) {
  // 注文の番号・本人の ID・額は出さない。
  console.error('[noah-akira] purchase_post_failed', { reason });
}

function reasonOf(error: unknown) {
  if (error instanceof Error && /^[A-Z_]+$/u.test(error.message)) return error.message;
  return error instanceof Error ? error.name : 'unknown';
}

export async function noahAkiraPurchaseHook(runtime: Record<string, unknown>, db: Database, now: () => number = Date.now) {
  const config = runtime as Record<string, string | undefined>;
  const flags = parseAkiraFlags(config);
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  if (!flags.open || rules.invalid) return null;
  // この作業票の買い切りは、テスト台帳だけ。realm は test に固定する。
  const store = createNoahAkiraStore({ db: db as D1Database, now, rules, realm: 'test' });
  try {
    if (!(await store.ready())) return null;
  } catch {
    return null;
  }
  return {
    async paid(order: CommerceOrder) {
      if (order.mode !== 'akira_test' || order.status !== 'paid') return;
      try {
        const result = await store.purchasePaid({
          orderId: order.id, buyer: order.buyerUserId, seller: order.sellerUserId, amountMinor: order.amountMinor,
          commissionMinor: order.commissionMinor, label: order.name.slice(0, 120), agentRef: order.packageKey,
          month: akiraMonthOf(order.updatedAt),
        });
        if (!result.ok) report(result.reason ?? 'not_paid');
      } catch (error) {
        report(reasonOf(error));
      }
    },
    async refunded(order: CommerceOrder, actor: string) {
      if (order.mode !== 'akira_test' || order.status !== 'refunded') return;
      try {
        const result = await store.purchaseRefunded({ orderId: order.id, actor });
        if (!result.ok) report(result.reason);
      } catch (error) {
        report(reasonOf(error));
      }
    },
    async receipt(order: CommerceOrder, view: 'payer' | 'creator') {
      if (order.mode !== 'akira_test' || (order.status !== 'paid' && order.status !== 'refunded')) return null;
      try {
        return await store.purchaseReceipt(order.id, view);
      } catch {
        return null;
      }
    },
  };
}

export type NoahAkiraPurchaseHook = NonNullable<Awaited<ReturnType<typeof noahAkiraPurchaseHook>>>;
