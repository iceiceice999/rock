/**
 * アキラ決済と決済会社（Stripe）の通信だけ（task 213）。設計: docs/noah/akira-payment-design.md の 8 章。
 * 決済の会社の型（lib/noah-akira-provider.ts）の、1 つの実装。Stripe に固有の事は、この file の外に出さない。
 * 本番では使わない（R-noah-payments-02）。live の設定は readAkiraStripeConfig が断る。
 * - 全部の書き込みに、冪等キーを付ける（R18）。答えは、番号の形・livemode・額・通貨を確かめてから返す。
 * - 鍵は realm と同じ種類だけ（test は sk_test_/rk_test_、live は sk_live_/rk_live_）。
 * - 名前・メール・本人の ID・カードの番号を送らない・返さない・保存しない（R19）。決済会社の文を返さない。
 */
import { stripeRequest, StripeTransportError, verifyStripeSignature } from '../shared/stripe.mjs';
import { SkyPaymentError } from './sky-payment-error.ts';
import type { AkiraRealm } from './noah-akira.ts';
import { AKIRA_LEDGER_CURRENCY, type AkiraCurrency, type AkiraNotice, type AkiraNoticeVerifier, type AkiraProvider } from './noah-akira-provider.ts';
import { noahMarketPaymentMark } from './noah-market-related-parties.ts';

export const AKIRA_STRIPE_API_VERSION = '2026-08-26.dahlia';
const PROVIDER_ERROR = '決済サービスとの通信に失敗しました。時間をおいてもう一度お試しください。';
const CONFIG_ERROR = '決済の接続設定が完了していません。';

export type AkiraStripeConfig = { secretKey: string; realm: AkiraRealm; origin: string };

type Json = Record<string, unknown>;

function bad(): never {
  throw new SkyPaymentError(PROVIDER_ERROR, 502);
}

function idOf(value: unknown, ...prefixes: string[]): string {
  const id = typeof value === 'string' ? value : value && typeof value === 'object' ? (value as Json).id : null;
  if (typeof id !== 'string' || !prefixes.some(prefix => id.startsWith(prefix)) || id.length > 255 || !/^[A-Za-z0-9_]+$/u.test(id)) bad();
  return id;
}

function optionalId(value: unknown, prefix: string): string | null {
  return value === null || value === undefined ? null : idOf(value, prefix);
}

function object(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

/** この実装が扱うのは円だけ。ほかの通貨の額を、円として送らない。 */
function yenOnly(currency: AkiraCurrency) {
  if (currency !== AKIRA_LEDGER_CURRENCY) throw new SkyPaymentError('この通貨の支払いは、まだ扱えません。', 409);
}

/** 実費の額。円でない印が付いた額（決済会社の残高がドルの時など）は、読めない事にする。円として足さない。通貨の印が無い額も、円と読まない。 */
function yenFee(value: unknown): number | null {
  const transaction = object(value);
  const fee = transaction?.fee;
  if (transaction?.currency !== AKIRA_LEDGER_CURRENCY) return null;
  return typeof fee === 'number' && Number.isSafeInteger(fee) && fee >= 0 ? fee : null;
}

export const verifyAkiraStripeNotice: AkiraNoticeVerifier = async (raw, headers, secret) => {
  await verifyStripeSignature(raw, headers.get('stripe-signature'), secret);
};

/** Stripe の通知を、どの会社でも同じ形に直す。支払い方法の登録（statement の無い checkout）と返金の通知は使わない。 */
export function readAkiraStripeNotice(event: unknown): AkiraNotice | null {
  const input = object(event);
  if (!input || typeof input.livemode !== 'boolean' || typeof input.type !== 'string') return null;
  const { livemode, type } = input as { livemode: boolean; type: string };
  const value = object(object(input.data)?.object) ?? {};
  if (type.startsWith('checkout.session.') || type.startsWith('payment_intent.')) {
    const statementId = type.startsWith('checkout.') ? value.client_reference_id : object(value.metadata)?.akira_statement;
    return typeof statementId === 'string' ? { kind: 'payment', livemode, statementId } : null;
  }
  if (type === 'charge.dispute.created' || type === 'charge.dispute.closed') {
    return typeof value.id === 'string' ? { kind: type === 'charge.dispute.closed' ? 'dispute_closed' : 'dispute_opened', livemode, disputeRef: value.id } : null;
  }
  return null;
}

const FAILURES = new Set(['authentication_required', 'card_declined', 'expired_card']);

/** 決めた印だけを返す（決済会社の文を保存しない）。 */
export function akiraFailureCode(intent: Json): string {
  const error = object(intent.last_payment_error);
  const code = typeof error?.code === 'string' ? error.code : typeof error?.decline_code === 'string' ? error.decline_code : '';
  if (intent.status === 'requires_action') return 'authentication_required';
  return FAILURES.has(code) ? code : 'other';
}

/** 環境の値から、この実装の設定を作る。本物のお金（live）では作らない。開ける前に、契約した会社の実装へ替える（R-noah-payments-02・06）。 */
export function readAkiraStripeConfig(env: Record<string, unknown>, realm: AkiraRealm): AkiraStripeConfig {
  if (realm === 'live') throw new SkyPaymentError(CONFIG_ERROR, 503);
  const secretKey = env.SKY_STRIPE_SECRET_KEY;
  const origin = env.SKY_PAYMENT_ORIGIN;
  if (typeof secretKey !== 'string' || typeof origin !== 'string') throw new SkyPaymentError(CONFIG_ERROR, 503);
  return { secretKey, realm, origin };
}

export function akiraStripe(config: AkiraStripeConfig, fetcher: typeof fetch = fetch) {
  if (!new RegExp(`^(?:sk|rk)_${config.realm}_[A-Za-z0-9]+$`, 'u').test(config.secretKey)) throw new SkyPaymentError(CONFIG_ERROR, 503);
  let origin: string;
  try {
    const url = new URL(config.origin);
    if (url.protocol !== 'https:' && !/^(?:localhost|127\.0\.0\.1)$/u.test(url.hostname)) throw new Error();
    origin = url.origin;
  } catch {
    throw new SkyPaymentError(CONFIG_ERROR, 503);
  }
  const live = config.realm === 'live';

  async function call(path: string, method: 'GET' | 'POST', parameters: Json = {}, idempotencyKey?: string, declined = false): Promise<Json> {
    try {
      return await stripeRequest({
        path, method, secretKey: config.secretKey, apiVersion: AKIRA_STRIPE_API_VERSION, parameters,
        ...(idempotencyKey ? { idempotencyKey } : {}), fetchImpl: fetcher,
      }) as Json;
    } catch (error) {
      // 送金で、決済会社がはっきり断った時（400 番台）だけ、呼んだ側に「断られた」と伝える（task 214 の手順 7 の 5）。
      if (declined && error instanceof StripeTransportError && typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
        throw new SkyPaymentError('決済会社が送金を断りました。', 422);
      }
      return bad();
    }
  }

  function checkLive(value: Json) {
    if (value.livemode !== live) bad();
  }

  function checkoutUrl(value: unknown) {
    if (typeof value !== 'string') bad();
    let url: URL;
    try { url = new URL(value); } catch { return bad(); }
    if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com' || url.username || url.password) bad();
    return url.href;
  }

  function returnUrl(path: string) {
    if (!path.startsWith('/') || path.startsWith('//')) throw new SkyPaymentError('戻り先を確かめてください。', 400);
    return new URL(path, origin).href;
  }

  function metadataOf(value: Json): { statementId: string | null; realm: AkiraRealm | null; attempt: number | null } {
    const metadata = object(value.metadata) ?? {};
    const statementId = typeof metadata.akira_statement === 'string' ? metadata.akira_statement : null;
    const realm = metadata.akira_realm === 'test' || metadata.akira_realm === 'live' ? metadata.akira_realm : null;
    const attempt = typeof metadata.akira_attempt === 'string' && /^\d{1,2}$/u.test(metadata.akira_attempt) ? Number(metadata.akira_attempt) : null;
    return { statementId, realm, attempt };
  }

  function paymentOf(intent: Json) {
    idOf(intent.id, 'pi_');
    checkLive(intent);
    if (intent.currency !== 'jpy') bad();
    const amountMinor = intent.amount;
    if (typeof amountMinor !== 'number' || !Number.isSafeInteger(amountMinor)) bad();
    const charge = object(intent.latest_charge);
    const refunded = charge?.amount_refunded;
    const meta = metadataOf(intent);
    return {
      id: intent.id as string,
      status: typeof intent.status === 'string' ? intent.status : 'unknown',
      amountMinor,
      receivedMinor: typeof intent.amount_received === 'number' ? intent.amount_received : 0,
      capturableMinor: typeof intent.amount_capturable === 'number' ? intent.amount_capturable : 0,
      currency: 'jpy' as const,
      livemode: intent.livemode as boolean,
      statementId: meta.statementId,
      realm: meta.realm,
      attempt: meta.attempt,
      feeMinor: yenFee(charge?.balance_transaction),
      refundedMinor: typeof refunded === 'number' ? refunded : 0,
      disputed: charge?.disputed === true,
      chargeRef: charge ? optionalId(charge.id, 'ch_') : null,
      failure: ['requires_payment_method', 'requires_action', 'canceled'].includes(intent.status as string) ? akiraFailureCode(intent) : null,
    };
  }

  function transferOf(transfer: Json) {
    idOf(transfer.id, 'tr_');
    checkLive(transfer);
    if (transfer.currency !== 'jpy' || typeof transfer.amount !== 'number' || !Number.isSafeInteger(transfer.amount)) bad();
    return {
      id: transfer.id as string, currency: 'jpy' as const, amountMinor: transfer.amount, destination: optionalId(transfer.destination, 'acct_'),
      reversed: transfer.reversed === true,
    };
  }

  return {
    id: 'stripe',
    realm: config.realm,
    setupReturnToken: '{CHECKOUT_SESSION_ID}',
    acceptsSetupRef: (value: string) => /^cs_[A-Za-z0-9_]{1,250}$/u.test(value),
    readNotice: readAkiraStripeNotice,

    async ensureCustomer(ownerScope: string) {
      const customer = await call('/v1/customers', 'POST', { metadata: { akira_owner: ownerScope } }, `akira-customer:${config.realm}:${ownerScope}`);
      checkLive(customer);
      return idOf(customer.id, 'cus_');
    },

    async setupCheckout(input: { customer: string; ownerScope: string; round: number; returnTo: string }) {
      const session = await call('/v1/checkout/sessions', 'POST', {
        mode: 'setup', customer: idOf(input.customer, 'cus_'), currency: 'jpy', 'payment_method_types[0]': 'card', locale: 'ja',
        metadata: { akira_purpose: 'method' },
        success_url: returnUrl(input.returnTo), cancel_url: returnUrl(input.returnTo),
      }, `akira-setup:${config.realm}:${input.ownerScope}:${input.round}`);
      checkLive(session);
      return { sessionRef: idOf(session.id, 'cs_'), url: checkoutUrl(session.url) };
    },

    async readSetup(sessionId: string) {
      const session = await call(`/v1/checkout/sessions/${idOf(sessionId, 'cs_')}`, 'GET', { 'expand[0]': 'setup_intent.payment_method' });
      checkLive(session);
      const intent = object(session.setup_intent);
      const method = object(intent?.payment_method);
      const card = object(method?.card);
      const complete = session.status === 'complete' && intent?.status === 'succeeded' && !!method;
      const brand = typeof card?.brand === 'string' ? card.brand.replace(/^./u, letter => letter.toUpperCase()).slice(0, 20) : 'Card';
      const last4 = typeof card?.last4 === 'string' && /^\d{4}$/u.test(card.last4) ? card.last4 : '';
      return {
        complete,
        customer: optionalId(session.customer, 'cus_'),
        methodRef: complete ? idOf(method!.id, 'pm_') : null,
        label: complete ? `${brand} ${last4}`.trim() : null,
        paymentMark: complete ? await noahMarketPaymentMark(card?.fingerprint) : null,
      };
    },

    async createPayment(input: { statementId: string; attempt: number; currency: AkiraCurrency; amountMinor: number; customer: string; methodRef: string }) {
      yenOnly(input.currency);
      const intent = await call('/v1/payment_intents', 'POST', {
        amount: input.amountMinor, currency: 'jpy', customer: idOf(input.customer, 'cus_'), payment_method: idOf(input.methodRef, 'pm_'),
        confirm: false, metadata: { akira_statement: input.statementId, akira_realm: config.realm, akira_attempt: String(input.attempt) },
      }, `akira-collect:${input.statementId}:${input.attempt}`);
      const payment = paymentOf(intent);
      if (payment.amountMinor !== input.amountMinor || payment.statementId !== input.statementId) bad();
      return payment.id;
    },

    async confirmOffSession(input: { paymentRef: string; statementId: string; attempt: number }) {
      await call(`/v1/payment_intents/${idOf(input.paymentRef, 'pi_')}/confirm`, 'POST', { off_session: true }, `akira-confirm:${input.statementId}:${input.attempt}`);
    },

    /**
     * 今すぐ払う（Checkout）。bank が真の時は、銀行振込（顧客の残高への振込。task 217 の手順 11）。
     * 振込は、決済会社の顧客が要る。カードの保存はしない。入金は、後から届く（通知と読み直しで決める）。
     */
    async payCheckout(input: { statementId: string; attempt: number; currency: AkiraCurrency; amountMinor: number; customer: string | null; label: string; save: boolean; returnTo: string; bank?: boolean; hold?: boolean }) {
      yenOnly(input.currency);
      if (input.bank && !input.customer) throw new SkyPaymentError(CONFIG_ERROR, 503);
      const session = await call('/v1/checkout/sessions', 'POST', {
        mode: 'payment', ...(input.customer ? { customer: idOf(input.customer, 'cus_') } : {}), locale: 'ja',
        client_reference_id: input.statementId,
        line_items: [{ quantity: 1, price_data: { currency: 'jpy', unit_amount: input.amountMinor, product_data: { name: input.label.slice(0, 120) } } }],
        ...(input.bank ? {
          'payment_method_types[0]': 'customer_balance',
          payment_method_options: { customer_balance: { funding_type: 'bank_transfer', bank_transfer: { type: 'jp_bank_transfer' } } },
        } : {}),
        payment_intent_data: {
          metadata: { akira_statement: input.statementId, akira_realm: config.realm, akira_attempt: String(input.attempt) },
          ...(input.hold ? { capture_method: 'manual' } : {}),
          ...(input.save && !input.bank ? { setup_future_usage: 'off_session' } : {}),
        },
        success_url: returnUrl(input.returnTo), cancel_url: returnUrl(input.returnTo),
      }, `akira-checkout:${input.statementId}:${input.attempt}`);
      checkLive(session);
      return { sessionRef: idOf(session.id, 'cs_'), url: checkoutUrl(session.url) };
    },

    /** 仮売上を確定する（買い切り。task 219）。答えは、呼んだ側が readPayment で読み直して決める。 */
    async capturePayment(input: { paymentRef: string; statementId: string; attempt: number; currency: AkiraCurrency; amountMinor: number }) {
      yenOnly(input.currency);
      await call(`/v1/payment_intents/${idOf(input.paymentRef, 'pi_')}/capture`, 'POST', { amount_to_capture: input.amountMinor }, `akira-capture:${input.statementId}:${input.attempt}`);
    },

    /** 待っている振込を取り消す（本人の pay.cancel）。答えは、呼んだ側が readPayment で読み直して決める。 */
    async cancelPayment(input: { paymentRef: string; statementId: string; attempt: number }) {
      await call(`/v1/payment_intents/${idOf(input.paymentRef, 'pi_')}/cancel`, 'POST', {}, `akira-cancel:${input.statementId}:${input.attempt}`);
    },

    /** まだ払い方を選んでいない Checkout を閉じる（pay.cancel で、PaymentIntent がまだ無い時）。 */
    async expireCheckout(input: { sessionRef: string; statementId: string; attempt: number }) {
      await call(`/v1/checkout/sessions/${idOf(input.sessionRef, 'cs_')}/expire`, 'POST', {}, `akira-expire:${input.statementId}:${input.attempt}`);
    },

    async readPayment(paymentRef: string) {
      return paymentOf(await call(`/v1/payment_intents/${idOf(paymentRef, 'pi_')}`, 'GET', { 'expand[0]': 'latest_charge.balance_transaction' }));
    },

    async readCheckout(sessionId: string) {
      const session = await call(`/v1/checkout/sessions/${idOf(sessionId, 'cs_')}`, 'GET', { 'expand[0]': 'payment_intent' });
      checkLive(session);
      const intent = object(session.payment_intent);
      return {
        status: typeof session.status === 'string' ? session.status : 'unknown',
        paymentRef: intent ? idOf(intent.id, 'pi_') : optionalId(session.payment_intent, 'pi_'),
        statementId: typeof session.client_reference_id === 'string' ? session.client_reference_id : null,
        url: session.status === 'open' && typeof session.url === 'string' ? checkoutUrl(session.url) : null,
      };
    },

    async refund(input: { lineId: string; paymentRef: string; currency: AkiraCurrency; amountMinor: number }) {
      yenOnly(input.currency);
      const refund = await call('/v1/refunds', 'POST', { payment_intent: idOf(input.paymentRef, 'pi_'), amount: input.amountMinor }, `akira-refund:${input.lineId}`);
      idOf(refund.id, 're_');
      if (refund.amount !== input.amountMinor || refund.currency !== 'jpy') bad();
      return { refundRef: refund.id as string, status: typeof refund.status === 'string' ? refund.status : 'unknown' };
    },

    /** 受取先の準備ができているか（sky-commerce の ready と同じ 4 つの印）。 */
    async accountReady(accountId: string) {
      const account = await call(`/v1/accounts/${idOf(accountId, 'acct_')}`, 'GET');
      const capabilities = object(account.capabilities);
      return account.charges_enabled === true && account.payouts_enabled === true && account.details_submitted === true && capabilities?.transfers === 'active';
    },

    /** 払い出しの送金（task 214 の手順 7）。transfer_group と冪等キーは akira-payout:<番号>:<回>。 */
    async transfer(input: { payoutId: string; attempt: number; currency: AkiraCurrency; amountMinor: number; destination: string }) {
      yenOnly(input.currency);
      const group = `akira-payout:${input.payoutId}:${input.attempt}`;
      const transfer = await call('/v1/transfers', 'POST', {
        amount: input.amountMinor, currency: 'jpy', destination: idOf(input.destination, 'acct_'), transfer_group: group,
        metadata: { akira_payout: input.payoutId, akira_realm: config.realm },
      }, group, true);
      return transferOf(transfer);
    },

    /** 送金を transfer_group で探す（分からない時の読み直し。送り直さない）。 */
    async findTransfers(input: { payoutId: string; attempt: number }) {
      const list = await call('/v1/transfers', 'GET', { transfer_group: `akira-payout:${input.payoutId}:${input.attempt}`, limit: 2 });
      if (!Array.isArray(list.data)) bad();
      return (list.data as unknown[]).map(item => transferOf(object(item) ?? {}));
    },

    async readTransfer(transferRef: string) {
      return transferOf(await call(`/v1/transfers/${idOf(transferRef, 'tr_')}`, 'GET'));
    },

    /** 不審請求を番号で読み直す。手数料は balance_transactions の fee の合計（読めなければ null）。円の印の無い額は null。番号は du_ と dp_ の 2 つの形がある。 */
    async readDispute(disputeId: string) {
      const dispute = await call(`/v1/disputes/${idOf(disputeId, 'du_', 'dp_')}`, 'GET', { 'expand[0]': 'payment_intent' });
      checkLive(dispute);
      const transactions = Array.isArray(dispute.balance_transactions) ? dispute.balance_transactions : null;
      let feeMinor: number | null = null;
      if (transactions && transactions.length) {
        const fees = transactions.map(yenFee);
        if (fees.every(fee => fee !== null)) feeMinor = (fees as number[]).reduce((a, b) => a + b, 0);
      }
      const intent = object(dispute.payment_intent);
      return {
        id: dispute.id as string,
        status: typeof dispute.status === 'string' ? dispute.status : 'unknown',
        currency: AKIRA_LEDGER_CURRENCY,
        amountMinor: typeof dispute.amount === 'number' && dispute.currency === AKIRA_LEDGER_CURRENCY ? dispute.amount : null,
        paymentRef: intent ? idOf(intent.id, 'pi_') : optionalId(dispute.payment_intent, 'pi_'),
        statementId: intent ? metadataOf(intent).statementId : null,
        feeMinor,
      };
    },
  } satisfies AkiraProvider;
}

export type AkiraStripe = ReturnType<typeof akiraStripe>;
