import {
  linuxServiceStore,
  type LinuxServiceConfig,
} from './sky-linux-service-store.ts';
import {
  linuxStripeBilling,
  requireLinuxStripeCollectable,
  LINUX_PAYOUT_LAST_CALL_MS,
  LINUX_PAYOUT_PORT_DAY_TEXT,
  LINUX_PAYOUT_RUN_INVOICES,
  LINUX_PAYOUT_RUN_MS,
  LINUX_TRANSFER_RETRY_AFTER_MS,
} from './sky-linux-billing.ts';
import { createNoahPortDay } from './noah-port-day.ts';
import { readSkyStripeConfig, SkyPaymentError } from './sky-stripe.ts';
import { skyCommerceStore } from './sky-commerce-store.ts';
import {
  LinuxServiceError,
  linuxTransferMinor,
  linuxTransferRenewable,
  type LinuxInvoice,
  type LinuxEvent,
} from './sky-linux-service.ts';
import { verifyStripeSignature } from '../services/sky-billing/src/stripe-signature.ts';
type Database = Pick<D1Database, 'prepare' | 'batch'>;
/** 送金の結果を帳簿に書く時の、最大の試行の回数。候補の数。 */
const RECORD_ATTEMPTS = 5;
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
  // 確かめは、書かない読み方だけ。その月の寄港日の行が、まだ無い時は「閉じている」。日を決めて書くのは、知らせの処理だけ。
  const payoutGuard = (now: number) => portDay.keptClosedReason(now, LINUX_PAYOUT_PORT_DAY_TEXT);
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
  /**
   * 提供元が答えた送金の結果を、帳簿に書く。別の書き込みと重なって書けなかった時だけ、読み直して書き直す
   * （同じ出来事の番号なので、2 重には入らない）。書き切れない時は、次の回に、提供元へ聞いて記録する。
   */
  async function record(event: LinuxEvent) {
    for (let left = RECORD_ATTEMPTS - 1; ; left -= 1) {
      try {
        return await apply(event);
      } catch (error) {
        if (error instanceof LinuxServiceError || left <= 0) throw error;
      }
    }
  }
  /**
   * 1 つの請求書の、1 人の作者の精算を進める（W-noah-port-day-8）。順番は、次のとおり。
   * 1. 前の頼みの結果が分からなければ、提供元へ聞く（読むだけ。寄港日の外でも、入金が返金になった後でも）。
   * 2. 入金が返金・異議になっていれば、送った物を取り消す（寄港日を待たない）。
   * 3. 寄港日の中だけ、送金を頼む。読むだけの確かめを通してから、頼みの印を付ける。
   */
  async function settleCreator(
    adapter: ReturnType<typeof billing>,
    owner: string,
    id: string,
    creatorId: string,
  ) {
    const read = async () => {
      const { w, i } = await current(owner, id);
      const a = i.allocations.find((item) => item.creatorId === creatorId);
      if (!a) throw new LinuxServiceError('作者の精算が見つかりません。');
      return { w, i, a };
    };
    const account = async () =>
      (await skyCommerceStore(db).seller(creatorId, config.mode))?.accountId ?? null;
    let { w, i, a } = await read();
    if (!['paid', 'reversed'].includes(i.state)) return;
    // 会社の取り分が 0% の分だけの精算は、この Stripe の道では送らない（W-noah-fees-2 の条件 2）。
    if (linuxTransferMinor(a) <= 0) return;
    if (!a.transferRef && a.transferRequestedAt) {
      const asked = await account();
      if (!asked)
        throw new LinuxServiceError('送金を頼んだ作者の受取先の記録がありません。提供元で照合してください。');
      const found = await adapter.findTransfer(w, i, creatorId, asked);
      if (found) {
        await record(found);
        ({ w, i, a } = await read());
      }
    }
    if (i.state === 'reversed') {
      if (a.recoveryRequired) await record(await adapter.reverse(w, i, creatorId));
      return;
    }
    if (i.state !== 'paid' || a.transferRef) return;
    // ここから先は、新しくお金を出す道。寄港日の外では、送らない。頼みの印も付けない。
    if ((await payoutGuard(Date.now())) !== null) return;
    const accountId = await account();
    if (!accountId) return;
    const renew = linuxTransferRenewable(a, Date.now());
    if (a.transferRequestedAt && !renew) {
      // 提供元に無い事は、上で確かめた。前の頼みがまだ動いている事があるので、決めた時間が過ぎるまでは待つ。
      if (Date.now() - a.transferRequestedAt < LINUX_TRANSFER_RETRY_AFTER_MS) return;
      // 同じ寄港日の中の頼み直しは、同じ冪等キー（最初の頼みから 20 時間まで。transfer の中で確かめる）。
      await record(await adapter.transfer(w, i, creatorId, accountId));
      return;
    }
    // 新しい頼み。読むだけの確かめ（寄港日の残り時間・入金の状態・受取口座）を、印より先に通す。
    if ((await payoutGuard(Date.now() + LINUX_PAYOUT_LAST_CALL_MS)) !== null) return;
    await adapter.checkTransfer(i, creatorId, accountId);
    const reserved: LinuxEvent = {
      schema: 'sky.linux-event/1',
      id: crypto.randomUUID(),
      workspaceId: w.id,
      kind: 'transfer',
      issuedAt: Date.now(),
      payload: {
        state: 'requested',
        invoiceId: i.id,
        creatorId,
        amountMinor: linuxTransferMinor(a),
        currency: 'USD',
        paymentRef: i.paymentRef,
        // 前の寄港日の頼みが、提供元に無いと確かめた時だけ、印を新しくする（冪等キーも、この寄港日の物になる）。
        ...(renew ? { renewOf: a.transferRequestedAt } : {}),
      },
    };
    const before = a.transferRequestedAt;
    let refused: unknown = null;
    try {
      await apply(reserved);
    } catch (error) {
      refused = error;
    }
    ({ w, i, a } = await read());
    // 印を付けられず、ほかの呼び出しの印も無い時は、送らずに理由を返す。
    if (refused && a.transferRequestedAt === before) throw refused;
    // 同時に来た別の呼び出しが、先に頼みの印を付けていた時は、送らない（送るのは、印を付けた 1 つだけ）。
    if (i.state !== 'paid' || a.transferRef || a.transferRequestId !== reserved.id) return;
    await record(await adapter.sendTransfer(w, i, creatorId, accountId));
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
    // 1 人の作者で止まっても、同じ請求書の、ほかの作者へ進む。止まった理由は、全員を回した後に返す。
    const failures: unknown[] = [];
    for (const { creatorId } of i.allocations) {
      try {
        await settleCreator(adapter, owner, id, creatorId);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw failures[0];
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
    /**
     * 寄港日の中の、送金の回（W-noah-port-day-8）。入金済みで、まだ送っていない分がある請求書だけを選んで、時間の上限まで回す。
     * 毎日の月締めの 1 回 100 契約の上限とは、別に動く。寄港日の外では、寄港日の表を読むだけで戻る。
     * 並び: この寄港日にまだ回していない契約を先に、請求の月の古い順。止まった請求書は後ろへ回るので、後の人を待たせない。
     * 2 重にならない守りは、頼みの印（settleCreator）。同じ時に 2 つの回が動いても、送るのは 1 回。
     */
    async payoutRun(clock: () => number = Date.now) {
      const started = clock();
      const day = await portDay.keptToday(started);
      if (!day) return { open: false, done: 0, held: 0, left: 0 };
      const rows = await db
        .prepare(`SELECT d.id AS id,d.owner_user_id AS ownerId,json_extract(i.value,'$.id') AS invoiceId
        FROM sky_linux_service_documents d,json_each(d.payload,'$.invoices') i
        WHERE d.kind='workspace' AND json_extract(i.value,'$.state')='paid'
          AND EXISTS(SELECT 1 FROM json_each(i.value,'$.allocations') a
            WHERE json_extract(a.value,'$.transferRef') IS NULL
              AND json_extract(a.value,'$.payableMinor')>COALESCE(json_extract(a.value,'$.zeroTakeMinor'),0)
              AND EXISTS(SELECT 1 FROM sky_commerce_sellers s WHERE s.user_id=json_extract(a.value,'$.creatorId') AND s.mode=? AND s.account_id IS NOT NULL))
        ORDER BY d.updated_at>=?,json_extract(i.value,'$.period'),d.updated_at,d.id LIMIT ?`)
        .bind(config.mode, day.opensAt, LINUX_PAYOUT_RUN_INVOICES)
        .all<{ id: string; ownerId: string; invoiceId: string }>();
      let done = 0,
        held = 0;
      for (const row of rows.results) {
        const now = clock();
        if (now - started >= LINUX_PAYOUT_RUN_MS || now >= day.closesAt) break;
        try {
          await reconcile(row.ownerId, row.invoiceId, true);
          done++;
        } catch {
          held++;
        }
        await db
          .prepare(`UPDATE sky_linux_service_documents SET updated_at=? WHERE id=?`)
          .bind(clock(), row.id)
          .run();
      }
      return { open: true, done, held, left: rows.results.length - done - held };
    },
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
