import {
  linuxServiceStore,
  type LinuxServiceConfig,
} from './sky-linux-service-store.ts';
import { linuxStripeBilling, requireLinuxStripeCollectable, LINUX_PAYOUT_PORT_DAY_TEXT, LINUX_TRANSFER_RETRY_AFTER_MS } from './sky-linux-billing.ts';
import { createNoahPortDay } from './noah-port-day.ts';
import { readSkyStripeConfig, SkyPaymentError } from './sky-stripe.ts';
import { skyCommerceStore } from './sky-commerce-store.ts';
import {
  LinuxServiceError,
  linuxTransferMinor,
  type LinuxInvoice,
  type LinuxEvent,
} from './sky-linux-service.ts';
import { verifyStripeSignature } from '../services/sky-billing/src/stripe-signature.ts';
type Database = Pick<D1Database, 'prepare' | 'batch'>;
export function linuxPaymentHandler(
  db: Database,
  runtime: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
) {
  if (runtime.SKY_LINUX_BILLING_ENABLED !== 'true')
    throw new LinuxServiceError('月次決済はまだ準備中です。', 503);
  const config = readSkyStripeConfig(runtime),
    store = linuxServiceStore(db, runtime as LinuxServiceConfig);
  const customerJson = runtime.SKY_LINUX_CUSTOMERS_JSON ?? '{}';
  if (typeof customerJson !== 'string')
    throw new LinuxServiceError('支払い先の設定を確認できません。', 503);
  let customers: Record<string, string>;
  try {
    const parsed: unknown = JSON.parse(customerJson);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      Object.values(parsed).some((value) => typeof value !== 'string')
    )
      throw new Error();
    customers = parsed as Record<string, string>;
  } catch {
    throw new LinuxServiceError('支払い先の設定を確認できません。', 503);
  }
  // 作者への送金は、会社からの払い出しなので、月に 1 回の寄港日にだけ出す（R-noah-port-day-03、W-noah-port-day-8）。
  // 寄港日の種（NOAH_PORT_DAY_SEED）か、寄港日の表が無い所では、寄港日が来ないので、送金は出ない。
  const portDay = createNoahPortDay({ seed: runtime.NOAH_PORT_DAY_SEED, db });
  const payoutGuard = (now: number) => portDay.closedReason(now, LINUX_PAYOUT_PORT_DAY_TEXT);
  function billing(owner: string) {
    const customer = customers[owner];
    if (!/^cus_[A-Za-z0-9]+$/.test(customer ?? ''))
      throw new LinuxServiceError(
        '支払い方法と本人の結合を確認してください。',
        503,
      );
    return linuxStripeBilling(
      { secretKey: config.secretKey, mode: config.mode, customerId: customer },
      fetcher,
      payoutGuard,
    );
  }
  async function current(owner: string, id: string) {
    const doc = await store.get(owner);
    const invoice = doc?.payload.invoices.find((i) => i.id === id);
    if (!doc || !invoice)
      throw new LinuxServiceError('請求書が見つかりません。', 404);
    return { w: doc.payload, i: invoice };
  }
  async function apply(event: LinuxEvent) {
    return store.event(event);
  }
  async function reconcile(owner: string, id: string, payouts: boolean) {
    let { w, i } = await current(owner, id);
    const adapter = billing(owner),
      paid = await adapter.reconcile(w, i);
    if (paid) {
      await apply(paid);
      ({ w, i } = await current(owner, id));
    }
    if (!payouts) return { workspace: w, invoice: i };
    // 寄港日の中か。この 1 回の照合の中で、1 回だけ確かめる。
    let payoutOpen: boolean | undefined;
    for (const allocation of i.allocations) {
      if (i.state === 'reversed' && allocation.recoveryRequired) {
        await apply(await adapter.reverse(w, i, allocation.creatorId));
        continue;
      }
      if (
        i.state !== 'paid' ||
        allocation.transferRef ||
        !allocation.payableMinor
      )
        continue;
      // 会社の取り分が 0% の分だけの精算は、この Stripe の道では送らない（W-noah-fees-2 の条件 2）。
      if (linuxTransferMinor(allocation) <= 0) continue;
      // 寄港日の外では、送らない。頼みの印も付けない（次の寄港日に、最初から頼む）。
      payoutOpen ??= (await payoutGuard(Date.now())) === null;
      if (!payoutOpen) continue;
      const seller = await skyCommerceStore(db).seller(
        allocation.creatorId,
        config.mode,
      );
      if (!seller?.accountId) continue;
      if (allocation.transferRequestedAt) {
        // 前の頼みの結果が分からない。送り直さずに、先に、提供元へ結果を聞きに行く。
        const found = await adapter.findTransfer(w, i, allocation.creatorId, seller.accountId);
        if (found) {
          await apply(found);
          ({ w, i } = await current(owner, id));
          continue;
        }
        // 提供元に無い。前の頼みがまだ動いている事があるので、決めた時間が過ぎるまでは待つ。
        if (Date.now() - allocation.transferRequestedAt < LINUX_TRANSFER_RETRY_AFTER_MS) continue;
        // 無い事を確かめた後だけ、同じ冪等キーで、もう一度頼む（最初の頼みから 20 時間まで。transfer の中で確かめる）。
        await apply(
          await adapter.transfer(w, i, allocation.creatorId, seller.accountId),
        );
        ({ w, i } = await current(owner, id));
        continue;
      }
      const reserved: LinuxEvent = {
        schema: 'sky.linux-event/1',
        id: crypto.randomUUID(),
        workspaceId: w.id,
        kind: 'transfer',
        issuedAt: Date.now(),
        payload: {
          state: 'requested',
          invoiceId: i.id,
          creatorId: allocation.creatorId,
          amountMinor: linuxTransferMinor(allocation),
          currency: 'USD',
          paymentRef: i.paymentRef,
        },
      };
      await apply(reserved);
      ({ w, i } = await current(owner, id));
      // 同時に来た別の呼び出しが、先に頼みの印を付けていた時は、送らない（送るのは、印を付けた 1 つだけ）。
      if (i.allocations.find((a) => a.creatorId === allocation.creatorId)?.transferRequestId !== reserved.id) continue;
      await apply(
        await adapter.transfer(w, i, allocation.creatorId, seller.accountId),
      );
      ({ w, i } = await current(owner, id));
    }
    return current(owner, id);
  }
  return {
    async collect(owner: string, id: string) {
      let { w, i } = await current(owner, id);
      const adapter = billing(owner);
      // 会社の取り分が 0% の分がある請求書は、頼みの印を付ける前に止める（W-noah-fees-2 の条件 2）。
      requireLinuxStripeCollectable(i);
      if (!i.providerInvoiceId) {
        await apply({
          schema: 'sky.linux-event/1',
          id: crypto.randomUUID(),
          workspaceId: w.id,
          issuedAt: Date.now(),
          kind: 'collection',
          payload: {
            state: 'requested',
            invoiceId: i.id,
            amountMinor: i.amountMinor,
            currency: 'USD',
          },
        });
        ({ w, i } = await current(owner, id));
      }
      await apply(await adapter.prepare(w, i));
      ({ w, i } = await current(owner, id));
      await apply(await adapter.finalize(w, i));
      ({ w, i } = await current(owner, id));
      return { url: i.collectionUrl, invoice: i };
    },
    reconcile,
    async webhook(raw: string, signature: string | null) {
      await verifyStripeSignature(raw, signature, config.webhookSecret);
      const event = JSON.parse(raw);
      if (event.livemode !== (config.mode === 'live'))
        throw new SkyPaymentError('決済環境が一致しません。', 400);
      const object = event.data?.object;
      let providerInvoiceId: string | null = null,
        chargeId: string | null = null;
      if (
        [
          'invoice.paid',
          'invoice.payment_failed',
          'invoice.updated',
          'invoice.voided',
        ].includes(event.type)
      )
        providerInvoiceId = object?.id;
      else if (
        [
          'charge.refunded',
          'charge.dispute.created',
          'charge.dispute.closed',
        ].includes(event.type)
      )
        chargeId =
          typeof object?.charge === 'string' ? object.charge : object?.id;
      else return { received: true, ignored: true };
      if (providerInvoiceId && !/^in_[A-Za-z0-9]+$/.test(providerInvoiceId))
        return { received: true, ignored: true };
      if (chargeId && !/^ch_[A-Za-z0-9]+$/.test(chargeId))
        return { received: true, ignored: true };
      const row = await db
        .prepare(`SELECT d.owner_user_id AS ownerId,j.value AS invoice FROM sky_linux_service_documents d,json_each(d.payload,'$.invoices') j
        WHERE d.kind='workspace' AND (json_extract(j.value,'$.providerInvoiceId')=? OR json_extract(j.value,'$.paymentRef')=?) LIMIT 1`)
        .bind(providerInvoiceId, chargeId)
        .first<{ ownerId: string; invoice: string }>();
      if (row)
        await reconcile(
          row.ownerId,
          (JSON.parse(row.invoice) as LinuxInvoice).id,
          true,
        );
      return { received: true };
    },
  };
}
