import { requestUser } from './request-auth.ts';
import { skyToolCommissionMinor } from './sky-marketplace-policy.ts';
import { skyPackageKindOfManifest, skyPackageKindSellerStopMessage, skyPackageKindStopMessage, skyPackageKindStopStatus, skyPackageSaleKind, skyPackageTake, type SkyPackageSaleKind } from './sky-package-kind.ts';
import { skyCommerceStore, type CommerceOrder, type CommerceStatus } from './sky-commerce-store.ts';
import { readSkyStripeConfig, skyStripe, type SkyStripeConfig, type StripeAccount, type StripeCheckoutSession, type StripePaymentIntent } from './sky-stripe.ts';
import { AKIRA_DEMO_ENDPOINT, AKIRA_DEMO_ORIGIN, AKIRA_DEMO_PACKAGE, akiraDemoMcp, akiraDemoSecret } from './sky-akira-demo.ts';
import { esimCloudAccessStore, esimCloudRequestToken } from './esim-cloud-access.ts';
import { parseEsimCloudPolicies } from './esim-cloud-grant.ts';
import { SkyPaymentError } from './sky-payment-error.ts';
import { AKIRA_SANDBOX_MODE, akiraPayments, akiraRecipient, readAkiraSandbox } from './sky-akira-payments.ts';
import { verifyStripeSignature } from '../services/sky-billing/src/stripe-signature.ts';
import type { SkyToolPackage } from './sky-tool-package.ts';
import { includedSkyPackage } from './sky-package-entitlement.ts';
import { skyPurchaseConnection, connectSkyPurchaseAgent } from './sky-purchase-connection.ts';
import { noahAkiraPurchaseHook, type NoahAkiraPurchaseHook } from './noah-akira-purchase.ts';
import { parseAkiraRules, type AkiraRules } from './noah-akira-config.ts';
import { noahLockDay, noahLockedPriceSame, noahTitleLockFrom, type NoahTitleLock } from './noah-title-lock.ts';
import { akiraCommissionMinor } from './noah-akira.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Runtime = Record<string, unknown>;
type CommerceConfig = SkyStripeConfig | (NonNullable<ReturnType<typeof readAkiraSandbox>> & { provider: 'akira'; packageKey?: string });
const commerceMethods = new Map<string, readonly string[]>([
  ['offers', ['GET', 'POST']],
  ['seller', ['GET', 'POST']],
  ['purchases', ['GET']],
  ['checkout', ['POST']],
  ['reconcile', ['POST']],
  ['refund', ['POST']],
  ['webhook', ['POST']],
  ['agent', ['POST']],
]);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const string = (value: unknown, max = 256) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new SkyPaymentError('入力内容を確認してください。', 400);
  return value.trim();
};
function secureUrl(value: unknown) {
  const raw = string(value, 1000);
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    return url.href;
  } catch { throw new SkyPaymentError('販売条件のURLはHTTPSで入力してください。', 400); }
}
function safeReceipt(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'pay.stripe.com' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function ready(account: StripeAccount) {
  return account.charges_enabled === true && account.payouts_enabled === true && account.details_submitted === true && account.capabilities?.transfers === 'active';
}
function objectId(value: string | { id: string } | null | undefined) { return typeof value === 'string' ? value : value?.id; }
async function body(request: Request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16_384) throw new SkyPaymentError('入力が長すぎます。', 413);
  const value = JSON.parse(text) as Record<string, unknown>;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SkyPaymentError('入力形式を確認してください。', 400);
  return value;
}

export function skyCommerce(
  db: Database,
  config: CommerceConfig,
  fetcher: typeof fetch = fetch,
  serviceOfferProfiles?: string,
  connection?: ReturnType<typeof skyPurchaseConnection>,
  // アキラ決済の帳簿（task 212）。テスト台帳の確定と返金を書く。無ければ、今までどおり。
  ledger?: NoahAkiraPurchaseHook | null,
  // アキラ決済の決まり（NOAH_AKIRA_RULES）。テスト台帳の注文の会社の取り分を、帳簿と同じ率で作る（作業票 220 の手順 3）。
  akiraRules: AkiraRules = parseAkiraRules(undefined),
  // 名義が売り買いで替わった後のロック（作業票 417 の E4）。無ければ、かからない。
  titleLock?: NoahTitleLock,
) {
  const store = skyCommerceStore(db);
  const local = 'provider' in config;
  const demo = 'provider' in config ? config.packageKey : undefined;
  const mode = local ? AKIRA_SANDBOX_MODE : config.mode;
  const akira = akiraPayments(store);
  const stripeProvider = 'secretKey' in config ? skyStripe(config, fetcher) : null;
  function stripe() {
    if (!stripeProvider) throw new SkyPaymentError('決済操作を確認できません。', 409);
    return stripeProvider;
  }
  function canConnect(manifest: SkyToolPackage) {
    return manifest.adapter.connectionType === 'mcp_streamable_http' &&
      Boolean(connection && manifest.adapter.endpointUrl === connection.endpoint);
  }
  async function sellerReady(seller: Awaited<ReturnType<typeof store.seller>>) {
    if (!seller?.accountId) return false;
    return local ? seller.accountId === akiraRecipient(seller.id) : ready(await stripe().retrieveAccount(seller.accountId));
  }

  async function validPackage(packageKey: string) {
    if (demo && packageKey !== demo) throw new SkyPaymentError('このAgentはテスト販売の対象外です。', 404);
    const item = await store.package(packageKey);
    if (!item?.installable) throw new SkyPaymentError('このツールは現在販売されていません。', 409);
    return { ...item, definition: JSON.parse(item.manifest) as SkyToolPackage };
  }
  async function isIncludedInActiveServiceOffer(userId: string, packageKey: string) {
    try { return await includedSkyPackage(db, userId, packageKey, serviceOfferProfiles); }
    catch { throw new SkyPaymentError('SIM/eSIMのPackage構成を検証できません。購入を保留してください。', 503); }
  }
  /**
   * Stripe の道で売ってよい Package か（R-noah-fees-01、W-noah-fees-2 の条件 1・2）。
   * 利用者が作った Agent の買い切りは、会社の取り分が 0% で、決済の実費は受け取る側が持つ。
   * Stripe の道は、会社が実費を持つ形なので、利用者の Agent を扱わない。Agent でない Tool だけを、今までどおり 10% で扱う。
   * 見分けは、出品者が書けない印（lib/sky-package-kind.ts）。印が読めない時は、率を決めずに止めて、理由を返す。
   */
  async function stripeSaleTake(manifestText: string, seller: boolean) {
    const answer = await skyPackageKindOfManifest(db, manifestText);
    // 売る側の画面は、409 を「販売条件の版が食い違った」と読む。この断りは版の話ではないので、売る側には 403 で返す。
    const refused = (status: 409 | 503) => (seller && status === 409 ? 403 : status);
    if (answer.kind === null)
      throw new SkyPaymentError((seller ? skyPackageKindSellerStopMessage : skyPackageKindStopMessage)(answer.reason), refused(skyPackageKindStopStatus(answer.reason)));
    if (answer.kind !== 'tool')
      throw new SkyPaymentError(seller
        ? '利用者が作ったAgentの買い切りは、この決済（Stripe）では販売できません。会社の手数料は0%で、決済の会社の実費は受け取る側が持つ決まりのためです。「マーケットで販売する」を外す保存はできます。'
        : 'このAgentの買い切りは、この決済（Stripe）では扱っていません。利用者が作ったAgentの売上は、会社の手数料が0%で、決済の会社の実費は受け取る側が持つ決まりのためです。', refused(409));
    return skyPackageTake(answer);
  }
  async function purchaseView(order: CommerceOrder, seller = false) {
    const manifest = await store.access(order);
    const connectionState = seller ? null : await store.connectionDecision(order.id);
    const connected = !!manifest && connectionState === 'connected';
    return {
      id: order.id, packageKey: order.packageKey, name: order.name, amountMinor: order.amountMinor,
      commissionMinor: order.commissionMinor, currency: order.currency, status: order.status,
      refundedMinor: order.refundedMinor,
      createdAt: order.createdAt, receiptUrl: order.receiptUrl,
      checkoutUrl: !seller && order.status === 'pending' ? order.checkoutUrl : null,
      termsUrl: order.termsUrl, refundPolicy: order.refundPolicy,
      access: Boolean(manifest) && !seller, endpointUrl: !seller && manifest ? manifest.adapter.endpointUrl : null,
      connected, connectionFailed: order.status === 'failed' && connectionState === 'declined',
      releaseManifestSha256: !seller && manifest?.source.artifact?.runtime ? order.manifestSha256 : null,
      receipt: ledger ? await ledger.receipt(order, seller ? 'creator' : 'payer') : null,
    };
  }
  function assertIntent(order: CommerceOrder, intent: StripePaymentIntent) {
    if (intent.livemode !== (config.mode === 'live') || intent.metadata?.order_id !== order.id ||
      intent.amount !== order.amountMinor || intent.currency !== order.currency ||
      intent.application_fee_amount !== order.commissionMinor ||
      objectId(intent.transfer_data?.destination) !== order.accountId ||
      intent.transfer_data?.amount != null ||
      (order.paymentIntentId && intent.id !== order.paymentIntentId))
      throw new SkyPaymentError('支払い情報が注文と一致しません。', 409);
  }
  async function verifyIntent(order: CommerceOrder, intent: StripePaymentIntent) {
    assertIntent(order, intent);
    if (intent.status !== 'succeeded' || intent.amount_received !== order.amountMinor) return null;
    const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
    if (!charge || charge.paid !== true || charge.amount !== order.amountMinor || charge.currency !== order.currency ||
      !Number.isSafeInteger(charge.amount_refunded) || charge.amount_refunded! < 0 || charge.amount_refunded! > order.amountMinor ||
      charge.livemode !== (config.mode === 'live') || objectId(charge.payment_intent) !== intent.id)
      throw new SkyPaymentError('入金の確認がまだ完了していません。時間をおいて確認してください。', 409);
    return charge;
  }
  async function connectOrder(order: CommerceOrder) {
    let decision = await store.connectionDecision(order.id);
    if (!decision) {
      const item = await store.package(order.packageKey);
      const eligible = item?.installable === 1 && item.manifestSha256 === order.manifestSha256 &&
        item.userId === order.sellerUserId;
      const manifest = eligible ? JSON.parse(item.manifest) as SkyToolPackage : null;
      let connected = false;
      if (connection && manifest?.adapter.connectionType === 'mcp_streamable_http' && manifest.adapter.endpointUrl === connection.endpoint) {
        try { await connectSkyPurchaseAgent(connection, order); connected = true; }
        catch { /* A failed connection cannot authorize capture. */ }
      }
      decision = await store.decideConnection(order.id, connected);
    }
    return decision;
  }
  async function settleConnectedOrder(order: CommerceOrder, intent: StripePaymentIntent) {
    assertIntent(order, intent);
    if (intent.capture_method !== 'manual' || intent.metadata?.akira_connect !== 'required')
      throw new SkyPaymentError('接続後に確定する決済情報が一致しません。', 409);
    if (intent.status !== 'requires_capture' || order.status !== 'pending') return intent;
    if (intent.amount_capturable !== order.amountMinor || intent.amount_received !== 0)
      throw new SkyPaymentError('仮売上の金額が注文と一致しません。', 409);

    const decision = await connectOrder(order);
    if (decision === 'declined') return stripe().cancelPaymentIntent(intent.id, order.id);
    if (decision !== 'connected') throw new SkyPaymentError('接続結果を照合できません。', 503);
    return stripe().capturePaymentIntent(intent.id, order.id, order.amountMinor);
  }
  async function sync(order: CommerceOrder, eventId = `check:${crypto.randomUUID()}`, providedSession?: StripeCheckoutSession) {
    // 残高とカードで払う道（task 219）。設定 instantRail が stripe_card の時だけ。
    if (local && ledger?.instant) return ledger.instant.sync(order, { akira, connectOrder });
    if (local) {
      const settled = await akira.settle(order, connectOrder);
      if (ledger) await ledger.paid(settled); // 確定した注文だけを書く。失敗しても、注文の結果は変えない。
      return settled;
    }
    if (!providedSession && !order.sessionId) return order;
    const session = providedSession ?? await stripe().retrieveCheckout(order.sessionId!);
    if (session.mode !== 'payment' || session.livemode !== (config.mode === 'live') ||
      session.client_reference_id !== order.id || session.metadata?.order_id !== order.id ||
      session.amount_total !== order.amountMinor || session.currency !== order.currency ||
      (order.sessionId && session.id !== order.sessionId))
      throw new SkyPaymentError('支払い情報が注文と一致しません。', 409);
    await store.attachSession(order.id, session.id, session.url ?? null);
    const intentId = objectId(session.payment_intent);
    let intent = intentId ? await stripe().retrievePaymentIntent(intentId) : null;
    if (intent && intent.id !== intentId) throw new SkyPaymentError('支払い情報が注文と一致しません。', 409);
    const connectFirst = session.metadata?.akira_connect === 'required' || intent?.metadata?.akira_connect === 'required' || intent?.capture_method === 'manual';
    if (intent && connectFirst) {
      if (session.status !== 'complete' || session.metadata?.akira_connect !== 'required')
        throw new SkyPaymentError('Stripeでの仮売上を確認できません。', 409);
      intent = await settleConnectedOrder(order, intent);
      if (intent.id !== intentId) throw new SkyPaymentError('支払い情報が注文と一致しません。', 409);
      // Capture responses can return a charge ID without the expanded evidence.
      if (intent.status === 'succeeded' && typeof intent.latest_charge === 'string')
        intent = await stripe().retrievePaymentIntent(intent.id);
    }
    let next: CommerceStatus = 'pending';
    let receipt: string | null = null;
    let refundedMinor = order.refundedMinor;
    if (intent) {
      const charge = await verifyIntent(order, intent);
      if (charge) {
        receipt = safeReceipt(charge.receipt_url);
        refundedMinor = charge.amount_refunded!;
        if (charge.refunded || charge.amount_refunded === order.amountMinor) next = 'refunded';
        else if (charge.disputed) next = 'disputed';
        else if ((charge.amount_refunded ?? 0) > 0) next = 'partially_refunded';
        else if (connectFirst ? await store.connectionDecision(order.id) === 'connected' : session.payment_status === 'paid') next = 'paid';
      }
    }
    if (next === 'pending' && session.status === 'expired') next = 'expired';
    if (next === 'pending' && connectFirst && intent?.status === 'canceled') next = 'failed';
    return store.record(order, next, eventId, intent?.id ?? null, receipt, refundedMinor);
  }
  /** お金の側の種類（Stripe の道だけ。テスト台帳の道は、率が変わらないので見ない）。 */
  const saleKind = async (manifestText: string) => skyPackageSaleKind(await skyPackageKindOfManifest(db, manifestText));
  return {
    async offers() {
      return (await this.offerBoard()).offers;
    },
    /** 売り場に出す販売条件。Stripe の道で買えない物（利用者の Agent・決められない物）は、値段を出さずに、番号と種類だけを unsold に分ける。 */
    async offerBoard() {
      const unsold: { packageKey: string; saleKind: SkyPackageSaleKind }[] = [];
      const offers = demo ? [await store.offer(demo, mode)].filter(offer => offer?.active && offer.packageKey === demo) : await store.offers(mode);
      const visible = await Promise.all(offers.map(async (offer) => {
        if (!offer) return null;
        const item = await store.package(offer.packageKey);
        if (!item?.installable || item.manifestSha256 !== offer.manifestSha256 ||
            (local && !canConnect(JSON.parse(item.manifest) as SkyToolPackage))) return null;
        const kind = local ? null : await saleKind(item.manifest);
        if (kind && kind !== 'tool') {
          unsold.push({ packageKey: offer.packageKey, saleKind: kind });
          return null;
        }
        return { packageKey: offer.packageKey, amountMinor: offer.amountMinor, currency: offer.currency,
          revision: offer.revision, termsUrl: offer.termsUrl, refundPolicy: offer.refundPolicy, ...(kind ? { saleKind: kind } : {}) };
      }));
      return { offers: visible.filter(Boolean), ...(unsold.length ? { unsold } : {}) };
    },
    async seller(userId: string) {
      const [seller, packages, offers, sales] = await Promise.all([
        store.seller(userId, mode), store.packages(userId), store.offers(mode, userId), store.orders(userId, mode, true),
      ]);
      return {
        seller: { connected: Boolean(seller?.accountId), ready: await sellerReady(seller) },
        packages: await Promise.all(packages.map(async (item) => { const definition = JSON.parse(item.manifest) as SkyToolPackage;
          return { packageKey: item.packageKey, name: definition.name, installable: Boolean(item.installable) && (!local || canConnect(definition)), pricingModel: definition.pricing.model,
            // 売る人の画面が販売設定に出す物だけ、お金の側の種類を付ける。
            ...(!local && item.installable && definition.pricing.model === 'external_contract' ? { saleKind: await saleKind(item.manifest) } : {}) }; })),
        offers, sales: await Promise.all(sales.map((order) => purchaseView(order, true))),
      };
    },
    async onboard(userId: string, email: unknown) {
      const existing = await store.seller(userId, mode);
      if (local) {
        const seller = existing ?? await store.reserveSeller(userId, mode);
        await store.attachAccount(seller.id, akiraRecipient(seller.id));
        return { registered: true as const };
      }
      if (existing?.accountId) return stripe().createAccountLink(existing.accountId);
      const contact = string(email, 254);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contact)) throw new SkyPaymentError('Stripeに登録するメールを確認してください。', 400);
      const seller = existing ?? await store.reserveSeller(userId, mode);
      if (!seller.accountId) {
        if (Date.now() - seller.createdAt > 20 * 60 * 60 * 1000)
          throw new SkyPaymentError('受取先の登録結果をStripeで確認してください。新しい口座は作成しません。', 409);
        const account = await stripe().createAccount(`sky-seller:${seller.id}`, contact);
        await store.attachAccount(seller.id, account.id);
      }
      const attached = (await store.seller(userId, mode))!;
      return stripe().createAccountLink(attached.accountId!);
    },
    async saveOffer(userId: string, input: Record<string, unknown>) {
      if (!Number.isSafeInteger(input.expectedRevision) || (input.expectedRevision as number) < 0 ||
        (input.expectedRevision as number) >= Number.MAX_SAFE_INTEGER)
        throw new SkyPaymentError('販売条件の版が必要です。画面を再読み込みして確認してください。', 400);
      const packageKey = string(input.packageKey);
      const item = await validPackage(packageKey);
      if (local && !canConnect(item.definition)) throw new SkyPaymentError('このAgentは自動接続のテスト対象に設定されていません。', 409);
      if (item.userId !== userId) throw new SkyPaymentError('自分のツールだけ販売設定できます。', 403);
      if (item.definition.pricing.model !== 'external_contract')
        throw new SkyPaymentError('買い切り販売は外部契約のPackageで登録してください。定額・従量商品には対応していません。', 409);
      if (typeof input.active !== 'boolean' || !Number.isSafeInteger(input.amountMinor) ||
        (input.amountMinor as number) < 50 || (input.amountMinor as number) > 99_999_999 || input.currency !== 'jpy')
        throw new SkyPaymentError('価格は50〜99,999,999円で入力してください。', 400);
      // 名義が替わった後の期間は、替わる前の値段でだけ売れる。止める保存は、いつでも通す。
      const lockedUntil = input.active ? await titleLock?.(item.definition.id) : null;
      if (lockedUntil && !await noahLockedPriceSame(db, { toolId: item.definition.id, ownerId: userId, mode, amountMinor: input.amountMinor as number, currency: 'jpy' }))
        throw new SkyPaymentError(`名義が替わったばかりの Agent は、${noahLockDay(lockedUntil)} まで値段を変えられません。前と同じ値段なら、売れます。`, 409);
      // Stripe の道で、売り始める保存だけを確かめる。止める保存（active=false）は、いつでも通す。
      if (!local && input.active) await stripeSaleTake(item.manifest, true);
      const termsUrl = secureUrl(input.termsUrl);
      const refundPolicy = string(input.refundPolicy, 2000);
      const seller = await store.seller(userId, mode);
      if (!seller?.accountId || !await sellerReady(seller))
        throw new SkyPaymentError('先に売上の受取先登録を完了してください。', 409);
      const offer = await store.saveOffer({ packageKey, sellerUserId: userId, mode, manifestSha256: item.manifestSha256,
        amountMinor: input.amountMinor as number, currency: 'jpy', active: input.active ? 1 : 0, termsUrl, refundPolicy }, input.expectedRevision as number);
      if (!offer) throw new SkyPaymentError('販売条件が更新されています。最新版を確認してから再保存してください。', 409);
      return offer;
    },
    async checkout(userId: string, input: Record<string, unknown>) {
      const packageKey = string(input.packageKey);
      const item = await validPackage(packageKey);
      const managed = canConnect(item.definition);
      if (local && !managed) throw new SkyPaymentError('このAgentは自動接続のテスト対象に設定されていません。', 409);
      if (await isIncludedInActiveServiceOffer(userId, packageKey))
        throw new SkyPaymentError('このPackageは有効なSIM/eSIM利用権に含まれています。別購入は不要です。Cloud実行等に別料金がかかる場合は、依頼前に見積を確認してください。', 409);
      const offer = await store.offer(packageKey, mode);
      if (!offer?.active || offer.manifestSha256 !== item.manifestSha256 || offer.sellerUserId !== item.userId)
        throw new SkyPaymentError('このツールの販売は停止中です。', 409);
      if (input.offerRevision !== offer.revision)
        throw new SkyPaymentError('価格または販売条件が更新されました。画面を更新して確認してください。', 409);
      if (item.userId === userId) throw new SkyPaymentError('自分の出品は購入できません。', 409);
      const seller = await store.seller(item.userId, mode);
      if (!seller?.accountId || !await sellerReady(seller))
        throw new SkyPaymentError('提供者の決済準備がまだ完了していません。', 409);
      let order = await store.activeOrder(userId, packageKey, mode);
      if (order?.sessionId || (local && (order?.paymentIntentId || (order && ledger?.instant)))) order = await sync(order);
      if (order && ['expired','failed','refunded'].includes(order.status)) order = null;
      if (!order) {
        // 新しい注文だけを確かめる。この変更の前に作った未払いの注文は、注文に写した額のまま払える（W-noah-fees-2 の条件 3）。
        const take = local ? null : await stripeSaleTake(item.manifest, false);
        const now = Date.now();
        const id = crypto.randomUUID();
        order = await store.reserveOrder({ id, buyerUserId: userId, sellerUserId: item.userId, mode,
          packageKey, manifestSha256: item.manifestSha256, name: item.definition.name, amountMinor: offer.amountMinor,
          commissionMinor: local ? akiraCommissionMinor(offer.amountMinor, akiraRules) : skyToolCommissionMinor(offer.amountMinor), currency: offer.currency,
          refundedMinor: 0,
          accountId: seller.accountId, offerRevision: offer.revision, termsUrl: offer.termsUrl, refundPolicy: offer.refundPolicy,
          status: 'pending', createdAt: now, updatedAt: now });
        // 決めた率と根拠の控え。この呼び出しが作った注文にだけ書く。書けなくても、注文の結果は変えない（払う額は、注文の行にある）。
        // 書けなかった事は、黙って捨てずに、控えの中身と一緒に運営の記録に残す（後から足せるように）。
        if (take && order.id === id) {
          const kept = order.id;
          await store.noteOrderTake(kept, take).catch((error: unknown) => {
            console.error('[sky-commerce] fee_rule_note_failed', { orderId: kept, kind: take.kind, bps: take.bps, basis: take.basis,
              reason: error instanceof Error ? error.name : 'unknown' });
          });
        }
      }
      if (order.status === 'paid') return { owned: true, orderId: order.id };
      if (order.status !== 'pending') throw new SkyPaymentError('この購入は確認中です。購入履歴を確認してください。', 409);
      if (order.offerRevision !== offer.revision || order.accountId !== seller.accountId)
        throw new SkyPaymentError('以前の支払いが残っています。購入履歴から状況を確認してください。', 409);
      if (local) {
        if (ledger?.instant) {
          const started = await ledger.instant.start(order);
          // カードの画面へ。戻った後は、購入履歴の読み直しが続きを進める。
          if (started.url) return { url: started.url, orderId: order.id };
        }
        const authorized = await akira.authorize(order);
        if (authorized.status === 'paid') return { owned: true, orderId: authorized.id };
        if (authorized.status !== 'pending') throw new SkyPaymentError('テスト注文の状態を確認してください。', 409);
        return { authorized: true as const, orderId: authorized.id };
      }
      if (order.sessionId && order.checkoutUrl) return { url: order.checkoutUrl, orderId: order.id };
      if (Date.now() - order.createdAt > 20 * 60 * 60 * 1000)
        throw new SkyPaymentError('この注文の決済結果を確認できません。提供者へ注文番号を伝えてください。', 409);
      const session = await stripe().createCheckout({ id: order.id, packageKey, name: order.name, amountMinor: order.amountMinor,
        currency: order.currency, commissionMinor: order.commissionMinor, accountId: order.accountId,
        connectBeforeCapture: managed }, `sky-checkout:${order.id}`);
      await store.attachSession(order.id, session.id, session.url ?? null);
      if (!session.url) throw new SkyPaymentError('支払い画面を取得できませんでした。購入履歴から確認してください。', 503);
      return { url: session.url, orderId: order.id };
    },
    async purchases(userId: string) {
      return Promise.all((await store.orders(userId, mode)).filter(order => !demo || order.packageKey === demo).map((order) => purchaseView(order)));
    },
    async reconcile(userId: string, orderId: string) {
      const order = await store.order(orderId);
      if (!order || order.mode !== mode || (demo && order.packageKey !== demo) || order.buyerUserId !== userId)
        throw new SkyPaymentError('購入が見つかりません。', 404);
      return purchaseView(await sync(order));
    },
    async agent(userId: string, orderId: string, name: string, args: unknown) {
      const order = await store.order(orderId);
      if (!order || order.mode !== mode || (demo && order.packageKey !== demo) || order.buyerUserId !== userId)
        throw new SkyPaymentError('購入が見つかりません。', 404);
      const manifest = await store.access(order);
      if (!connection || manifest?.adapter.connectionType !== 'mcp_streamable_http' || manifest.adapter.endpointUrl !== connection.endpoint ||
        await store.connectionDecision(order.id) !== 'connected')
        throw new SkyPaymentError('この購入でAgentを実行できません。', 403);
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new SkyPaymentError('Agentの入力を確認してください。', 400);
      try { return await connectSkyPurchaseAgent(connection, order, { name, args: args as Record<string, unknown> }); }
      catch { throw new SkyPaymentError('Agentとの接続を確認できませんでした。', 502); }
    },
    async refund(userId: string, orderId: string) {
      let order = await store.order(orderId);
      if (!order || order.mode !== mode || order.sellerUserId !== userId)
        throw new SkyPaymentError('売上が見つかりません。', 404);
      if (local) {
        const refunded = await akira.refund(order);
        if (ledger) await ledger.refunded(refunded, userId);
        return purchaseView(refunded, true);
      }
      order = await sync(order);
      if (order.status === 'refunded') return purchaseView(order, true);
      if (!order.paymentIntentId || !['paid','partially_refunded','refund_pending'].includes(order.status))
        throw new SkyPaymentError('この支払いは返金できません。現在の状態を確認してください。', 409);
      const refundRequest = await store.refundRequestedAt(order.id);
      if (order.status === 'refund_pending' && (!refundRequest || Date.now() - refundRequest.createdAt > 20 * 60 * 60 * 1000))
        throw new SkyPaymentError('返金の結果をStripeで確認してください。自動で再送しません。', 409);
      if (order.status !== 'refund_pending') order = await store.record(order, 'refund_pending', `refund-request:${order.id}`, order.paymentIntentId, order.receiptUrl);
      if (order.status !== 'refund_pending') throw new SkyPaymentError('支払い状態が変わりました。売上を再確認してください。', 409);
      const result = await stripe().refund(order.paymentIntentId!, `sky-refund:${order.id}`);
      if (result.status === 'failed' || result.status === 'canceled')
        throw new SkyPaymentError('返金が完了していません。Stripeで確認してください。', 409);
      return purchaseView(await sync(order), true);
    },
    async webhook(raw: string, signature: string | null) {
      if (!('webhookSecret' in config)) throw new SkyPaymentError('通知の操作は利用できません。', 404);
      await verifyStripeSignature(raw, signature, config.webhookSecret);
      const event = JSON.parse(raw) as { id: string; type: string; livemode: boolean; data: { object: Record<string, unknown> } };
      if (typeof event.id !== 'string' || event.livemode !== (config.mode === 'live'))
        throw new SkyPaymentError('決済通知の環境が一致しません。', 400);
      const object = event.data?.object;
      if (!object) throw new SkyPaymentError('決済通知を確認できません。', 400);
      let session: StripeCheckoutSession | undefined;
      let payment: StripePaymentIntent | undefined;
      let orderId: string | undefined;
      if (['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type)) {
        session = await stripe().retrieveCheckout(string(object.id));
        orderId = session.metadata?.order_id;
      } else if (event.type === 'charge.refunded' || event.type.startsWith('charge.dispute.')) {
        const chargeId = event.type === 'charge.refunded' ? string(object.id) : string(object.charge);
        const charge = await stripe().retrieveCharge(chargeId);
        const intentId = objectId(charge.payment_intent);
        if (intentId) {
          payment = await stripe().retrievePaymentIntent(intentId);
          orderId = payment.metadata?.order_id;
        }
      } else return { received: true };
      if (!orderId) return { received: true };
      const order = await store.order(orderId);
      if (!order || order.mode !== mode) return { received: true };
      if (payment) {
        // Refund/dispute notifications may arrive before Checkout is linked to the order.
        const charge = await verifyIntent(order, payment);
        if (charge && (charge.refunded || (charge.amount_refunded ?? 0) > 0 || charge.disputed)) {
          const status = charge.refunded || charge.amount_refunded === order.amountMinor ? 'refunded'
            : charge.disputed ? 'disputed' : 'partially_refunded';
          await store.record(order, status,
            event.id, payment.id, safeReceipt(charge.receipt_url), charge.amount_refunded!);
        }
        return { received: true };
      }
      await sync(order, event.id, session);
      return { received: true };
    },
  };
}

export async function handleSkyCommerce(request: Request, action: string, db: Database, runtime: Runtime, fetcher: typeof fetch = fetch, agentFetcher: typeof fetch = fetch) {
  const methods = commerceMethods.get(action);
  if (!methods) return json({ error: '操作が見つかりません。' }, 404);
  if (!methods.includes(request.method))
    return Response.json({ error: 'この操作には対応していません。' }, {
      status: 405,
      headers: { 'Cache-Control': 'no-store', Allow: methods.join(', ') },
    });
  try {
    const demoSecret = akiraDemoSecret(runtime);
    let config: CommerceConfig;
    try {
      const local = readAkiraSandbox(runtime);
      config = demoSecret && new URL(request.url).origin === AKIRA_DEMO_ORIGIN
        ? { mode: 'test', origin: AKIRA_DEMO_ORIGIN, provider: 'akira', packageKey: AKIRA_DEMO_PACKAGE }
        : local ? { ...local, provider: 'akira' } : readSkyStripeConfig(runtime);
    }
    catch (error) {
      if (request.method === 'GET')
        return json({ configured: false, mode: null, offers: [], packages: [], seller: null, sales: [], purchases: [] });
      throw error;
    }
    const hosted = 'provider' in config && config.packageKey && demoSecret;
    if (hosted && (action === 'seller' || action === 'refund' || action === 'webhook' ||
      (action === 'offers' && request.method !== 'GET'))) return json({ error: '操作が見つかりません。' }, 404);
    const connection = hosted
      ? skyPurchaseConnection({ SKY_AKIRA_AGENT_ENDPOINT: AKIRA_DEMO_ENDPOINT, SKY_AKIRA_AGENT_SECRET: hosted },
        async (input, init) => {
          const request = new Request(input, init);
          return request.url === AKIRA_DEMO_ENDPOINT
            ? akiraDemoMcp(request, hosted) : new Response(null, { status: 403 });
        })
      : skyPurchaseConnection(runtime, agentFetcher);
    const commerce = skyCommerce(
      db,
      config,
      fetcher,
      typeof runtime.ROCKSTAR_SERVICE_OFFER_PROFILES === 'string'
        ? runtime.ROCKSTAR_SERVICE_OFFER_PROFILES
        : undefined,
      connection,
      await noahAkiraPurchaseHook(runtime, db, Date.now, { demo: Boolean(hosted), fetcher }),
      parseAkiraRules(runtime.NOAH_AKIRA_RULES),
      noahTitleLockFrom(db, runtime as Record<string, string | undefined>),
    );
    if (action === 'webhook' && request.method === 'POST') {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).length > 262_144) throw new SkyPaymentError('通知が長すぎます。', 413);
      return json(await commerce.webhook(raw, request.headers.get('stripe-signature')));
    }
    const local = 'provider' in config;
    const publicConfig = { configured: true, mode: config.mode, ...(local ? { provider: 'akira' as const } : {}), ...(hosted ? { identity: 'esim' as const } : {}) };
    if (local && (new URL(request.url).origin !== config.origin ||
      (request.method === 'POST' && request.headers.get('origin') !== config.origin))) throw new Error('ORIGIN');
    if (request.method === 'GET' && action === 'offers')
      return json({ ...publicConfig, ...await commerce.offerBoard() });
    if (new URL(request.url).origin !== config.origin) throw new Error('ORIGIN');
    // Live commerce uses the existing trusted Sites gateway; do not expose a direct untrusted Worker origin.
    if (config.mode === 'live' && (!new URL(request.url).hostname.endsWith('.chatgpt.site') ||
      !request.headers.get('x-dispatched-app')?.startsWith('site---'))) throw new Error('UNAUTHORIZED');
    let userId: string;
    if (hosted) {
      // This path writes only the fixed demo's simulated orders. Keep all
      // ordinary commerce and the generic eSIM route/scope map independent.
      if (!parseEsimCloudPolicies(runtime.ESIM_CLOUD_ACCESS_POLICIES_JSON).length) {
        return json({ error: 'eSIMでのテスト購入は、本番の回線照合設定を待っています。', code: 'akira_esim_unavailable' }, 503);
      }
      const token = esimCloudRequestToken(request);
      const needsEsim = () => json({
        error: 'このブラウザーで有効なNöah用eSIMの接続を確認できません。', code: 'akira_esim_required',
      }, 401);
      if (!token) return needsEsim();
      try { userId = (await esimCloudAccessStore(db, runtime).authenticateContext(token, 'noah')).owner; }
      catch (error) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') return needsEsim();
        throw error;
      }
    } else userId = await requestUser(request);
    if (request.method === 'GET' && action === 'seller') return json({ ...publicConfig, ...await commerce.seller(userId) });
    if (request.method === 'GET' && action === 'purchases') return json({ ...publicConfig, purchases: await commerce.purchases(userId) });
    const input = await body(request);
    if (action === 'seller' && input.action === 'onboard') return json(await commerce.onboard(userId, input.email));
    if (action === 'offers') return json({ offer: await commerce.saveOffer(userId, input) });
    if (action === 'checkout') return json(await commerce.checkout(userId, input));
    if (action === 'reconcile') return json({ purchase: await commerce.reconcile(userId, string(input.orderId)) });
    if (action === 'refund') return json({ purchase: await commerce.refund(userId, string(input.orderId)) });
    if (action === 'agent') return json({ result: await commerce.agent(userId, string(input.orderId), string(input.tool, 128), input.args) });
    return json({ error: '操作が見つかりません。' }, 404);
  } catch (error) {
    if (error instanceof SkyPaymentError) return json({ error: error.message }, error.status);
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてから利用してください。' }, 401);
    if (error instanceof Error && error.message === 'ORIGIN') return json({ error: 'Skyの画面から操作してください。' }, 403);
    if (error instanceof Error && error.message === 'STRIPE_SIGNATURE_INVALID') return json({ error: '決済通知の署名を確認できません。' }, 400);
    if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
    return json({ error: '決済サービスに接続できません。時間をおいて確認してください。' }, 503);
  }
}
