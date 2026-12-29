/**
 * 今ある買い切り（アキラ決済のテスト台帳）を、帳簿につなぐ（task 212）。
 * アキラ決済が開いていて（NOAH_AKIRA=on・設定が正しい）、表がある時だけ、つなぎを返す。それ以外は null（今までと何も変わらない）。
 * 帳簿は、注文の側が決めた結果を書くだけ。書けなくても、注文の結果は変えない（例外を外に出さない）。
 */
import type { CommerceOrder } from './sky-commerce-store.ts';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config.ts';
import { createNoahAkiraCollect } from './noah-akira-collect.ts';
import { createNoahAkiraInstant, noahAkiraPurchaseInput } from './noah-akira-instant.ts';
import { akiraStripe, readAkiraStripeConfig } from './noah-akira-stripe.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { SkyPaymentError } from './sky-payment-error.ts';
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

/** 残高とカードで払う道（task 219）。設定が stripe_card で、決済会社の試験の鍵がある時だけ。それ以外は null（今までの試験の台帳のまま）。 */
function instantOf(config: Record<string, string | undefined>, rail: string, store: ReturnType<typeof createNoahAkiraStore>, now: () => number, fetcher: typeof fetch) {
  if (rail !== 'stripe_card') return null;
  let provider;
  try { provider = akiraStripe(readAkiraStripeConfig(config, 'test'), fetcher); } catch { return null; }
  const collect = createNoahAkiraCollect(store, provider, now);
  return createNoahAkiraInstant({ store, provider, now, 
    // 買い切りの入口は、SkyPaymentError だけを画面の文にする。
    refundLine: (lineId, actor) => collect.refund(lineId, actor).catch((error: unknown) => {
      throw error instanceof NoahAgentError ? new SkyPaymentError(error.message, error.status) : error;
    }) });
}

export async function noahAkiraPurchaseHook(runtime: Record<string, unknown>, db: Database, now: () => number = Date.now, options: { demo?: boolean; fetcher?: typeof fetch } = {}) {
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
  // デモ（決まった 1 つの Agent だけ）では、設定が何でも、試験の台帳のまま。
  const instant = options.demo ? null : instantOf(config, rules.instantRail, store, now, options.fetcher ?? fetch);
  return {
    instant,
    async paid(order: CommerceOrder) {
      if (order.mode !== 'akira_test' || order.status !== 'paid') return;
      try {
        const result = await store.purchasePaid({
          ...noahAkiraPurchaseInput(order), month: akiraMonthOf(order.updatedAt),
        });
        if (!result.ok) report(result.reason ?? 'not_paid');
      } catch (error) {
        report(reasonOf(error));
      }
    },
    async refunded(order: CommerceOrder, actor: string) {
      if (order.mode !== 'akira_test' || order.status !== 'refunded') return;
      try {
        // カードで払った分は、決済会社で返してから、帳簿に書く。結果が分からない時は書かず、次の読み直しと collect.due が続ける。
        if (instant) {
          if (!(await instant.refunded(order, actor))) report('no_line');
          return;
        }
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
