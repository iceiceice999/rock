/**
 * 買い切りを、受け取り残高（相殺）とカードの仮売上で払う（task 219）。設計: docs/noah/akira-payment-design.md の 4.1・6.2・7 章。
 * 動くのは、設定 instantRail が 'stripe_card' で、試験の帳簿（realm が test）で、決済会社の試験の鍵がある時だけ。既定は 'akira_test' で、ここは動かない。
 *
 * - 順番は「仮売上 → 接続 → 確定 → 帳簿に入金 → 注文を paid」。帳簿に入金を書く前に、注文を paid にしない。
 * - つながらない・30 分を過ぎた時は、カードの画面を閉じるか仮売上を取り消し、預かった残高を戻す。もう確定していたら、入金を書いてから返金する。
 * - 決済会社の答えは、いつも番号で読み直して決める（R1）。結果が分からない時は、送り直さずに止まる。次の読み直しが、同じ所から続ける（R18）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraMonthOf } from './noah-akira.ts';
import { akiraLedgerMoney, akiraSameMoney, type AkiraProvider, type AkiraProviderPayment } from './noah-akira-provider.ts';
import type { AkiraCollectionRow, AkiraLineRow, AkiraStatementRow, NoahAkiraStore } from './noah-akira-store.ts';
import { HOLD_MS, type akiraPayments } from './sky-akira-payments.ts';
import type { CommerceOrder } from './sky-commerce-store.ts';
import { SkyPaymentError } from './sky-payment-error.ts';

type Akira = ReturnType<typeof akiraPayments>;
type Connect = (order: CommerceOrder) => Promise<string | null>;
/** 入金の読み直しで、まだ決まらない時。注文は、今のまま残る。 */
const waiting = () => new SkyPaymentError('支払いの確認を待っています。少し待ってから、購入履歴を開いてください。', 503);

export function noahAkiraPurchaseInput(order: CommerceOrder) {
  return {
    orderId: order.id, buyer: order.buyerUserId, seller: order.sellerUserId, amountMinor: order.amountMinor,
    commissionMinor: order.commissionMinor, label: order.name.slice(0, 120), agentRef: order.packageKey,
  };
}

export function createNoahAkiraInstant(deps: {
  store: NoahAkiraStore; provider: AkiraProvider; now: () => number;
  /** 行の返金（lib/noah-akira-collect.ts の refund）。カードの分は決済会社で返し、確かめてから帳簿に書く。 */
  refundLine: (lineId: string, actor: string) => Promise<unknown>;
}) {
  const { store, provider } = deps;
  const lineOf = (order: CommerceOrder) => store.lineByReference('purchase', `order:${order.id}`);
  const statementOf = async (line: AkiraLineRow) => (line.statement_id ? store.statementById(line.statement_id) : null);

  /** この明細の支払いだと、額・通貨・realm・明細の番号の全部で確かめる。違えば、何も書かない。 */
  function mine(payment: AkiraProviderPayment, statement: AkiraStatementRow) {
    const same = akiraSameMoney(payment, statement.collect_minor) && payment.realm === store.realm && payment.statementId === statement.id && payment.livemode === (store.realm === 'live');
    if (!same) console.error('[noah-akira] payment_mismatch');
    return same;
  }

  /** 集金の支払いの番号。まだ無い時は、カードの画面から読む。画面がまだ終わっていない時は null。 */
  async function withPayment(collection: AkiraCollectionRow) {
    if (collection.provider_ref || !collection.session_ref) return { collection, status: null };
    const checkout = await provider.readCheckout(collection.session_ref);
    if (!checkout.paymentRef) return { collection, status: checkout.status };
    return { collection: (await store.setCollectionRefs(collection.id, { providerRef: checkout.paymentRef })) ?? collection, status: checkout.status };
  }

  /** 仮売上ができているか。残高だけで払う時と、もう確定した時も真。 */
  async function held(statement: AkiraStatementRow) {
    if (statement.collect_minor === 0 || statement.state === 'paid') return true;
    const running = await store.runningCollection(statement.id);
    if (!running) return false;
    if (running.state === 'authorized') return true;
    const { collection, status } = await withPayment(running);
    if (!collection.provider_ref) {
      if (status === 'expired') await store.settleCollection(collection.id, { outcome: 'canceled', failure: 'other' });
      return false;
    }
    const payment = await provider.readPayment(collection.provider_ref);
    if (!mine(payment, statement)) return false;
    // 確定の通信の後で止まった時は、もう succeeded になっている。
    if (payment.status === 'succeeded') return true;
    if (payment.status !== 'requires_capture' || payment.capturableMinor !== statement.collect_minor) return false;
    await store.authorizeCollection(collection.id);
    return true;
  }

  /** 確定して、帳簿に入金を書く。書き終わった時だけ戻る。 */
  async function capture(statement: AkiraStatementRow) {
    if (statement.state === 'paid') return;
    if (statement.collect_minor === 0) { await store.payByBalance(statement.id); return; }
    const running = await store.runningCollection(statement.id);
    if (!running?.provider_ref) throw waiting();
    const money = { statementId: statement.id, attempt: running.attempt, paymentRef: running.provider_ref };
    // 成功・失敗・時間切れのどれでも、次の読み直しで決める。冪等キーが同じなので、2 回呼んでも確定は 1 回。
    await provider.capturePayment({ ...money, ...akiraLedgerMoney(statement.collect_minor) }).catch(() => null);
    const payment = await provider.readPayment(running.provider_ref).catch(() => null);
    if (!payment || !mine(payment, statement) || payment.status !== 'succeeded' || payment.feeMinor === null) throw waiting();
    await store.settleCollection(running.id, { outcome: 'succeeded', feeMinor: payment.feeMinor, providerRef: payment.id, amountMinor: payment.amountMinor });
  }

  /** 払わない事になった集金を閉じる。もう確定していた時は、入金を書く（この後で返金する）。 */
  async function closeCollection(statement: AkiraStatementRow, running: AkiraCollectionRow) {
    const key = { statementId: statement.id, attempt: running.attempt };
    let { collection, status } = await withPayment(running).catch(() => { throw waiting(); });
    if (!collection.provider_ref && collection.session_ref && status !== 'expired') {
      await provider.expireCheckout({ ...key, sessionRef: collection.session_ref }).catch(() => null);
      ({ collection, status } = await withPayment(collection).catch(() => { throw waiting(); }));
      if (!collection.provider_ref && status !== 'expired') throw waiting();
    }
    if (collection.provider_ref) {
      let payment = await provider.readPayment(collection.provider_ref).catch(() => null);
      if (payment && mine(payment, statement) && payment.status !== 'succeeded' && payment.status !== 'canceled') {
        await provider.cancelPayment({ ...key, paymentRef: collection.provider_ref }).catch(() => null);
        payment = await provider.readPayment(collection.provider_ref).catch(() => null);
      }
      if (!payment || !mine(payment, statement)) throw waiting();
      if (payment.status === 'succeeded') {
        if (payment.feeMinor === null) throw waiting();
        await store.settleCollection(collection.id, { outcome: 'succeeded', feeMinor: payment.feeMinor, providerRef: payment.id, amountMinor: payment.amountMinor });
        return;
      }
      if (payment.status !== 'canceled') throw waiting();
    }
    await store.settleCollection(collection.id, { outcome: 'canceled', failure: 'other' });
  }

  /** 払わない事になった注文の片付け。明細を取り消し、預かった残高を戻し、行を閉じる。入金になっていた行は返金する。何回呼んでも同じ結果。 */
  async function cleanup(order: CommerceOrder, actor = 'akira') {
    let line = await lineOf(order);
    if (line?.state === 'billed') {
      const statement = await statementOf(line);
      if (!statement) throw new Error('Akira purchase line has no statement');
      const running = statement.state === 'paid' ? null : await store.runningCollection(statement.id);
      if (running) await closeCollection(statement, running);
      const after = await store.statementById(statement.id);
      if (after && after.state !== 'paid') await store.voidStatement(statement.id, { reason: 'purchase_not_completed', actor });
      line = await lineOf(order);
    }
    if (line?.state === 'open') await store.voidLine(line.id, 'purchase_not_completed');
    else if (line?.state === 'paid') await deps.refundLine(line.id, actor);
  }

  /** 接続して、つながった時だけ確定する。akira.settle に渡す。 */
  const connectAndCapture = (statement: AkiraStatementRow, connect: Connect): Connect => async (order) => {
    const decision = await connect(order);
    // 帳簿に入金を書き終わってから、connected を返す（この後に、注文が paid になる）。
    if (decision === 'connected') await capture((await store.statementById(statement.id)) ?? statement);
    else if (decision === 'declined') await cleanup(order);
    return decision;
  };

  return {
    /** 買うボタンを押した時。url はカードの画面。残高だけで払う時と、もう仮売上がある時は null。同じ注文で何回呼んでも、行と明細は 1 つ。 */
    async start(order: CommerceOrder): Promise<{ url: string | null }> {
      const added = await store.purchaseLine({ ...noahAkiraPurchaseInput(order), month: akiraMonthOf(order.createdAt) });
      if (!added.ok) throw new SkyPaymentError('この注文は、今は払えません。購入履歴を確認してください。', 409);
      let { line } = added, statement = await statementOf(line);
      if (!statement) {
        // 同時に 2 回押した時は、先に作られた明細を使う。
        const formed = await store.formStatement({ ownerId: order.buyerUserId, cause: 'instant', lineIds: [line.id] });
        line = (await lineOf(order)) ?? line;
        statement = formed.statement ?? await statementOf(line);
      }
      if (!statement) throw new SkyPaymentError('この額は、カードでは払えません。', 409);
      if (statement.state === 'paid' || statement.collect_minor === 0) return { url: null };
      const running = await store.runningCollection(statement.id);
      if (running) {
        const checkout = running.session_ref ? await provider.readCheckout(running.session_ref) : null;
        if (checkout?.status === 'open') {
          if (!checkout.url) throw waiting();
          return { url: checkout.url };
        }
        if (checkout && checkout.status !== 'expired') return { url: null };
        // 画面が期限切れになった時と、画面を作る前に止まった時は、次の回の集金を作る。行と明細は、作り直さない。
        await store.settleCollection(running.id, { outcome: 'canceled', failure: 'other' });
      }
      const collection = await store.startCollection(statement.id, { rail: 'stripe_card', presence: 'on_session' });
      try {
        const session = await provider.payCheckout({
          statementId: statement.id, attempt: collection.attempt, ...akiraLedgerMoney(statement.collect_minor), customer: (await store.person(order.buyerUserId)).payerRef,
          label: order.name, save: false, hold: true, returnTo: `/noah/purchases?order=${encodeURIComponent(order.id)}`,
        });
        await store.setCollectionRefs(collection.id, { sessionRef: session.sessionRef });
        return { url: session.url };
      } catch (error) {
        await store.settleCollection(collection.id, { outcome: 'canceled', failure: 'other' });
        throw error;
      }
    },

    /** 購入履歴の読み直し。作業票 219 の手順 3 の表を、上から順に見る。 */
    async sync(order: CommerceOrder, { akira, connectOrder }: { akira: Akira; connectOrder: Connect }): Promise<CommerceOrder> {
      let current = order;
      if (current.status === 'pending') {
        const late = deps.now() >= current.createdAt + HOLD_MS;
        const line = await lineOf(current), statement = line ? await statementOf(line) : null;
        if (!late && (!statement || !(await held(statement)))) return current;
        current = await akira.authorize(current);
        // 期限を過ぎた時は、settle が接続を呼ばずに期限切れにする。
        current = await akira.settle(current, statement ? connectAndCapture(statement, connectOrder) : async () => null);
      }
      if (current.status === 'expired' || current.status === 'failed' || current.status === 'refunded') await cleanup(current);
      else if (current.status === 'paid') {
        const line = await lineOf(current), statement = line?.state === 'billed' ? await statementOf(line) : null;
        if (statement) await capture(statement);
      }
      return current;
    },

    /** 注文を返金した後の、行の返金。 */
    async refunded(order: CommerceOrder, actor: string) {
      const line = await lineOf(order);
      if (line?.state === 'paid') await deps.refundLine(line.id, actor);
      return line !== null;
    },

    /**
     * 買う人が戻らなかった注文の片付け（運営の collect.due）。HOLD_MS の 2 倍を過ぎた注文だけなので、接続は呼ばれない。
     * 1 つの失敗で、ほかの注文を止めない。残った物は、次の回でもう一度見る。
     */
    async sweep(limit: number, orders: { read: (id: string) => Promise<CommerceOrder | null>; akira: Akira }) {
      const failed: string[] = [];
      let done = 0;
      for (const id of await store.stuckPurchases(deps.now() - 2 * HOLD_MS, limit)) {
        try {
          const order = await orders.read(id);
          if (!order) continue;
          await this.sync(order, { akira: orders.akira, connectOrder: async () => null });
          done++;
        } catch (error) {
          console.error('[noah-akira] instant_sweep_failed', { reason: error instanceof NoahAgentError || error instanceof SkyPaymentError ? error.message : 'internal' });
          failed.push(id);
        }
      }
      return { done, failed };
    },
  };
}
export type NoahAkiraInstant = ReturnType<typeof createNoahAkiraInstant>;
