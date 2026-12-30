/**
 * アキラ決済の集金の進め方（task 213）。支払い方法の登録・後払いの集金・今すぐ払う・期限とやり直し・通知・返金・不審請求。
 * 決済会社の答えは、いつも番号で読み直して決める（戻りの URL・通知の本文・画面の値を信じない。R1）。
 * 請求の番号は、確定の前に保存する。結果が分からない時は、送り直さずに unknown にする（R18）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { AKIRA_LEDGER_CURRENCY, akiraLedgerMoney, akiraSameMoney, type AkiraNotice, type AkiraNoticeVerifier, type AkiraProvider, type AkiraProviderPayment } from './noah-akira-provider.ts';
import { verifyAkiraStripeNotice } from './noah-akira-stripe.ts';
import type { AkiraCollectionRow, NoahAkiraStore } from './noah-akira-store.ts';

export const AKIRA_COLLECT_LIMITS = Object.freeze({ duePerRun: 100, webhookBytes: 262_144 });

// お金の画面（task 215）。管理の中の 1 枚。
const MONEY_PAGE = '/noah/manage/cloud?view=money';

/** 不審請求の知らせを、帳簿に書けなかった。collectDue は不審請求を読み直さないので、入口が 5xx を返して、決済の会社に送り直させる。 */
class AkiraDisputeNotWritten extends Error {}

export function createNoahAkiraCollect(store: NoahAkiraStore, provider: AkiraProvider, now: () => number, options: {
  /** 途中で止まった買い切りの片付け（task 219 の手順 6）。無い時は、何もしない。 */
  sweepInstant?: ((limit: number) => Promise<{ done: number; failed: string[] }>) | null;
} = {}) {
  const rules = store.rules;
  const dayMs = 86_400_000;

  // ---------------------------------------------------------------------------
  // 支払い方法
  // ---------------------------------------------------------------------------

  async function startMethod(ownerId: string, input: { agreed: unknown; terms: unknown; capMinor: unknown; ownerScope: string }) {
    if (input.capMinor === undefined || typeof input.capMinor !== 'number' || !Number.isSafeInteger(input.capMinor)
      || input.capMinor < 0 || input.capMinor > rules.capMaxMinor) {
      throw new NoahAgentError('月の上限を確かめてください。', 400);
    }
    if (input.agreed !== true || input.terms !== rules.payerTerms) {
      throw new NoahAgentError('同意の文が新しくなりました。画面を更新して、もう一度確かめてください。', 409);
    }
    await store.saveSettings(ownerId, { capMinor: input.capMinor });
    const me = await store.person(ownerId);
    const customer = me.payerRef ?? await provider.ensureCustomer(input.ownerScope);
    if (!me.payerRef) await store.setPayer(ownerId, customer);
    const session = await provider.setupCheckout({
      customer, ownerScope: input.ownerScope, round: Math.floor(now() / 3_600_000),
      returnTo: `${MONEY_PAGE}&akira_setup=${provider.setupReturnToken}`,
    });
    return { url: session.url };
  }

  /** 戻った後に、登録の結果を読み直す。customer が保存した物と同じ時だけ保存する。 */
  async function finishMethod(ownerId: string, sessionId: string) {
    const me = await store.person(ownerId);
    if (!me.payerRef) return false;
    const setup = await provider.readSetup(sessionId);
    if (!setup.complete || setup.customer !== me.payerRef || !setup.methodRef || !setup.label) return false;
    return store.setMethod(ownerId, {
      payerRef: me.payerRef, methodRef: setup.methodRef, paymentMark: setup.paymentMark,
      label: setup.label, terms: rules.payerTerms,
    });
  }

  // ---------------------------------------------------------------------------
  // 読み直して決める（手順 3 の表）
  // ---------------------------------------------------------------------------

  async function decide(collection: AkiraCollectionRow, payment: AkiraProviderPayment | null) {
    const statement = await store.statementById(collection.statement_id);
    if (!statement) return null;
    if (!payment) return store.settleCollection(collection.id, { outcome: 'unknown' });
    if (!akiraSameMoney(payment, statement.collect_minor) || payment.realm !== store.realm || payment.statementId !== statement.id) {
      console.error('[noah-akira] payment_mismatch');
      return store.settleCollection(collection.id, { outcome: 'unknown', providerRef: payment.id });
    }
    // 銀行振込は、入金が後から届く。振込を待つ間（requires_action・processing）は、失敗にしない（task 217 の手順 11 の 3）。
    if (collection.rail === 'stripe_bank' && (payment.status === 'requires_action' || payment.status === 'processing')) {
      if (payment.id !== collection.provider_ref) await store.setCollectionRefs(collection.id, { providerRef: payment.id });
      return { collection: (await store.collectionById(collection.id)) ?? collection, statement, duplicate: true };
    }
    if (payment.status === 'succeeded') {
      if (payment.feeMinor === null) return store.settleCollection(collection.id, { outcome: 'unknown', providerRef: payment.id });
      return store.settleCollection(collection.id, { outcome: 'succeeded', feeMinor: payment.feeMinor, providerRef: payment.id, amountMinor: payment.amountMinor });
    }
    // 買い切りの仮売上（task 219）。確定は、接続の後に買い切りの側がする。ここでは、番号だけを残して待つ。
    if (payment.status === 'requires_capture') {
      if (payment.id !== collection.provider_ref) await store.setCollectionRefs(collection.id, { providerRef: payment.id });
      return { collection: (await store.collectionById(collection.id)) ?? collection, statement, duplicate: true };
    }
    if (payment.failure) {
      return store.settleCollection(collection.id, { outcome: 'failed', failure: payment.failure, providerRef: payment.id });
    }
    return store.settleCollection(collection.id, { outcome: 'unknown', providerRef: payment.id });
  }

  async function readSafely(paymentRef: string) {
    try {
      return await provider.readPayment(paymentRef);
    } catch {
      return null;
    }
  }

  /** 進行中の集金を読み直す（off_session は請求の番号、on_session は Checkout の番号から）。 */
  async function reread(collection: AkiraCollectionRow) {
    let current = collection;
    if (!current.provider_ref && current.session_ref) {
      let checkout;
      try {
        checkout = await provider.readCheckout(current.session_ref);
      } catch {
        return store.settleCollection(current.id, { outcome: 'unknown' });
      }
      if (checkout.status === 'expired') return store.settleCollection(current.id, { outcome: 'canceled', failure: 'other' });
      if (checkout.status !== 'complete' || !checkout.paymentRef) return { collection: current, statement: await store.statementById(current.statement_id), duplicate: true };
      current = (await store.setCollectionRefs(current.id, { providerRef: checkout.paymentRef })) ?? current;
    }
    if (!current.provider_ref) return store.settleCollection(current.id, { outcome: 'unknown' });
    const payment = await readSafely(current.provider_ref);
    // 本人が画面にいる集金は、カードを入れている途中かもしれない。失敗の印でも、Checkout が終わるまで決めない。
    if (current.presence === 'on_session' && payment?.failure && current.session_ref) {
      const checkout = await provider.readCheckout(current.session_ref).catch(() => null);
      if (checkout?.status === 'open') return { collection: current, statement: await store.statementById(current.statement_id), duplicate: true };
    }
    return decide(current, payment);
  }

  // ---------------------------------------------------------------------------
  // 後払いの集金と、今すぐ払う
  // ---------------------------------------------------------------------------

  /** 運営が明細を 1 つ選んで、登録したカードへ請求する。後払いの明細は、寄港日の外では請求しない（R-noah-port-day-01）。返金は止めない。 */
  async function collectByOperator(statementId: string) {
    const statement = await store.statementById(statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    if (rules.portDayOnly && statement.cause !== 'instant') {
      const closed = await store.portDay.closedReason(now(), '後払いの請求は、寄港日にだけできます。');
      if (closed) throw new NoahAgentError(closed.message, closed.status);
      const port = await store.portDay.today(now());
      if (port) await store.anchorDue(statement.id, port.opensAt);
    }
    return collectStatement(statementId);
  }

  async function collectStatement(statementId: string) {
    const statement = await store.statementById(statementId);
    if (!statement) throw new NoahAgentError('見つかりません。', 404);
    if (!['open', 'past_due'].includes(statement.state) || statement.collect_minor < rules.minChargeMinor) {
      throw new NoahAgentError('この明細は、今は集金できません。', 409);
    }
    const me = await store.person(statement.owner_id);
    if (!me.methodRef || !me.payerRef) {
      await store.markPastDue(statement.id);
      return { needs: 'pay_now' as const };
    }
    // 同意の文が新しくなった後、まだ同意していない人のカードへは、請求しない。明細はそのまま待つ（本人の「今すぐ払う」はできる）。
    if (me.payerTerms !== rules.payerTerms) return { needs: 'consent' as const };
    const collection = await store.startCollection(statement.id, { rail: 'stripe_card', presence: 'off_session' });
    let paymentRef: string;
    try {
      paymentRef = await provider.createPayment({
        statementId: statement.id, attempt: collection.attempt, ...akiraLedgerMoney(statement.collect_minor), customer: me.payerRef, methodRef: me.methodRef,
      });
    } catch {
      return store.settleCollection(collection.id, { outcome: 'unknown' });
    }
    // 確定の前に、必ず番号を保存する。
    const saved = (await store.setCollectionRefs(collection.id, { providerRef: paymentRef })) ?? collection;
    try {
      await provider.confirmOffSession({ paymentRef, statementId: statement.id, attempt: collection.attempt });
    } catch {
      // 成功・失敗・時間切れのどれでも、次に読み直す。
    }
    return decide(saved, await readSafely(paymentRef));
  }

  /** 払い方の一覧。集金の額が bankFromMinor 以上の時だけ、銀行振込も出す（task 217 の手順 11 の 1）。 */
  function payMethods(collectMinor: number): ('card' | 'bank')[] {
    return rules.bankFromMinor !== null && collectMinor >= rules.bankFromMinor ? ['card', 'bank'] : ['card'];
  }

  async function payNow(ownerId: string, statementId: string, options: { method?: unknown; ownerScope?: string } = {}) {
    const method = options.method ?? 'card';
    if (method !== 'card' && method !== 'bank') throw new NoahAgentError('払い方を確かめてください。');
    let statement = await store.statementById(statementId);
    if (!statement || statement.owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    const running = await store.runningCollection(statement.id);
    if (running) {
      await reread(running);
      statement = await store.statementById(statement.id);
      if (!statement) throw new NoahAgentError('見つかりません。', 404);
      if (await store.runningCollection(statement.id)) throw new NoahAgentError('前の支払いの確認が終わってから、もう一度お試しください。', 409);
    }
    const methods = payMethods(statement.collect_minor);
    if (statement.state === 'paid') return { paid: true, url: null, methods };
    if (!['open', 'past_due'].includes(statement.state) || statement.collect_minor < rules.minChargeMinor) {
      throw new NoahAgentError('この明細は、今は払えません。', 409);
    }
    if (!methods.includes(method)) throw new NoahAgentError('この明細は、銀行振込では払えません。', 409);
    const bank = method === 'bank';
    let me = await store.person(ownerId);
    if (bank && !me.payerRef) {
      // 振込は、決済会社の顧客に結び付く。登録の時と同じ印（ownerScope）で、顧客を 1 つだけ作る。
      if (!options.ownerScope) throw new NoahAgentError('決済の接続設定が完了していません。', 409);
      await store.setPayer(ownerId, await provider.ensureCustomer(options.ownerScope));
      me = await store.person(ownerId);
    }
    const collection = await store.startCollection(statement.id, { rail: bank ? 'stripe_bank' : 'stripe_card', presence: 'on_session' });
    try {
      const session = await provider.payCheckout({
        statementId: statement.id, attempt: collection.attempt, ...akiraLedgerMoney(statement.collect_minor), customer: me.payerRef,
        label: 'Noah のご利用', save: !bank && !me.methodRef && !!me.payerRef, returnTo: `${MONEY_PAGE}&statement=${statement.id}`, bank,
      });
      await store.setCollectionRefs(collection.id, { sessionRef: session.sessionRef });
      return { paid: false, url: session.url, methods };
    } catch (error) {
      await store.settleCollection(collection.id, { outcome: 'canceled', failure: 'other' });
      throw error;
    }
  }

  /**
   * 待っている銀行振込を、本人が取り消す（POST pay.cancel。task 217 の手順 11 の 4）。
   * 道が stripe_bank で requested の集金だけ。決済会社で取り消し、読み直して canceled を確かめてから閉じる。
   */
  async function cancelPay(ownerId: string, statementId: string) {
    const statement = await store.statementById(statementId);
    if (!statement || statement.owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    let running = await store.runningCollection(statement.id);
    if (!running || running.rail !== 'stripe_bank' || running.state !== 'requested') {
      throw new NoahAgentError('取り消せる振込はありません。', 409);
    }
    const unsure = () => new NoahAgentError('振込の状態を確かめています。時間をおいて、もう一度お試しください。', 409);
    if (!running.provider_ref && running.session_ref) {
      // まだ払い方を選んでいない時は、Checkout を閉じる。もう選んでいれば、PaymentIntent の番号を読む。
      const checkout = await provider.readCheckout(running.session_ref).catch(() => null);
      if (!checkout) throw unsure();
      if (checkout.paymentRef) {
        running = (await store.setCollectionRefs(running.id, { providerRef: checkout.paymentRef })) ?? running;
      } else {
        if (checkout.status === 'open') await provider.expireCheckout({ sessionRef: running.session_ref, statementId: statement.id, attempt: running.attempt }).catch(() => null);
        const after = await provider.readCheckout(running.session_ref).catch(() => null);
        if (after?.status !== 'expired') throw unsure();
        return store.settleCollection(running.id, { outcome: 'canceled', failure: 'canceled_by_payer' });
      }
    }
    if (!running.provider_ref) throw unsure();
    await provider.cancelPayment({ paymentRef: running.provider_ref, statementId: statement.id, attempt: running.attempt }).catch(() => null);
    const payment = await readSafely(running.provider_ref);
    if (payment?.status === 'canceled' && payment.statementId === statement.id) {
      return store.settleCollection(running.id, { outcome: 'canceled', failure: 'canceled_by_payer', providerRef: payment.id });
    }
    // 取り消しの前に入金が届いていた時などは、いつもの読み直しで決める。
    if (payment?.status === 'succeeded') return decide(running, payment);
    throw unsure();
  }

  /** 戻った後の GET ?statement= で、進行中の集金を読み直す。 */
  async function refreshStatement(statementId: string) {
    const running = await store.runningCollection(statementId);
    if (running && running.rail !== 'akira_test') await reread(running);
  }

  // ---------------------------------------------------------------------------
  // 期限とやり直し（運営の collect.due。cron は足さない）
  // ---------------------------------------------------------------------------

  async function collectDue() {
    const limit = AKIRA_COLLECT_LIMITS.duePerRun;
    // 先に、買う人が戻らなかった買い切りを片付ける（後払いの期限切れとして扱わないため）。
    const instant = options.sweepInstant ? await options.sweepInstant(limit) : null;
    // 後払いの請求・失敗した請求のやり直し・利用を止める事は、寄港日にだけする（設計 5.1・W-noah-port-day-7）。
    // 寄港日の外では、結果の分からない集金を読み直すだけ（送り直さない）。
    const port = rules.portDayOnly ? await store.portDay.today(now()) : null;
    const work = await store.dueWork(limit, { charge: !rules.portDayOnly || port !== null, since: port?.opensAt ?? null });
    const result = { ...(instant ? { instant: { done: instant.done, failed: instant.failed.length } } : {}), reread: 0, collected: 0, retried: 0, restricted: 0, needsConsent: work.waitingConsent, failed: [] as { statement: string; step: string; reason: string }[] };
    let budget = limit;
    /** 1 つの明細の失敗で、ほかの人の集金を止めない。理由を記録して次へ進む。明細はそのまま残るので、次の回でやり直せる。 */
    const each = async (step: string, statement: string, work: () => Promise<void>) => {
      if (budget-- <= 0) return;
      try {
        await work();
      } catch (error) {
        const reason = error instanceof NoahAgentError || (error instanceof Error && error.message.startsWith('Akira ')) ? error.message : 'internal';
        console.error('[noah-akira] collect_failed', { step, statement, reason });
        result.failed.push({ statement, step, reason });
      }
    };
    const charge = async (statementId: string, counter: 'collected' | 'retried') => {
      const done = await collectStatement(statementId);
      if (done && 'needs' in done && done.needs === 'consent') return false; // 読んだ後に版が変わった人。数は、次の回に入る。
      result[counter]++;
      return true;
    };
    for (const collection of work.unknown) await each('reread', collection.statement_id, async () => {
      await reread(collection);
      result.reread++;
    });
    // eSIM の月額は、契約の日に。明細は 1 行に 1 枚（同時に 2 回動いても、2 枚目は作れない）。
    const contract = await store.contractWork(limit);
    result.needsConsent += contract.waitingConsent;
    for (const statement of contract.open) await each('contract', statement.id, async () => {
      if (await store.runningCollection(statement.id)) return;
      if (statement.collect_minor === 0) await store.payByBalance(statement.id);
      else await charge(statement.id, 'collected');
    });
    for (const line of contract.lines) await each('contract', line.id, async () => {
      const { statement } = await store.formStatement({ ownerId: line.owner_id, cause: 'instant', lineIds: [line.id] });
      if (!statement) return;
      if (statement.collect_minor === 0) await store.payByBalance(statement.id);
      else await charge(statement.id, 'collected');
    });
    for (const statement of work.open) await each('collect', statement.id, async () => {
      if (await store.runningCollection(statement.id)) return;
      if (port) {
        // この寄港日に、もう 1 回請求した人は、残りを次の寄港日に回す。
        if (await store.chargedSince(statement.owner_id, port.opensAt)) return;
        await store.anchorDue(statement.id, port.opensAt);
      }
      await charge(statement.id, 'collected');
    });
    const at = now();
    for (const statement of work.pastDue) await each('retry', statement.id, async () => {
      const done = statement.off_session;
      const wait = rules.retryDays[done - 1];
      if (statement.first_failed !== null && done >= 1 && wait !== undefined && at >= statement.first_failed + wait * dayMs
        && !(await store.runningCollection(statement.id))) {
        // 同意を待っている人は、請求していないので、止めもしない。
        if (!(await charge(statement.id, 'retried'))) return;
      }
      const latest = await store.statementById(statement.id);
      if (latest && latest.state === 'past_due' && at > latest.due_at) {
        await store.restrict(latest.owner_id, 'past_due');
        result.restricted++;
      }
    });
    return result;
  }

  // ---------------------------------------------------------------------------
  // 返金（運営の refund）
  // ---------------------------------------------------------------------------

  async function refund(lineId: string, actor: string) {
    const plan = await store.refundPlan(lineId);
    if (!plan) throw new NoahAgentError('見つかりません。', 404);
    if (plan.line.state === 'refunded') return store.refundLine(lineId, actor);
    if (plan.line.state !== 'paid' || !plan.paid) throw new NoahAgentError('この支払いは返金できません。', 409);
    const cardPart = plan.paid.row.cardPartMinor;
    if (cardPart > 0) {
      if (plan.paid.rail === 'akira_test') throw new NoahAgentError('試験の集金は、試験の道で返金してください。', 409);
      const paymentRef = plan.collection?.provider_ref;
      if (!paymentRef) throw new NoahAgentError('返金の結果を確かめています。', 409);
      let result;
      try {
        result = await provider.refund({ lineId, paymentRef, ...akiraLedgerMoney(cardPart) });
      } catch {
        throw new NoahAgentError('返金の結果を確かめています。', 409);
      }
      if (result.status !== 'succeeded') throw new NoahAgentError('返金の結果を確かめています。', 409);
    }
    return store.refundLine(lineId, actor);
  }

  // ---------------------------------------------------------------------------
  // 通知
  // ---------------------------------------------------------------------------

  async function statementCollections(statementId: string) {
    const running = await store.runningCollection(statementId);
    if (running) await reread(running);
  }

  /** 決済の会社の知らせ。会社ごとの形は provider.readNotice が直す。中身は信じず、番号で読み直して決める。同じ物が 2 回来ても、順番が入れ替わっても同じ結果。 */
  async function handleEvent(event: unknown) {
    const notice = provider.readNotice(event);
    if (!notice || notice.livemode !== (store.realm === 'live')) return;
    if (notice.kind === 'payment') {
      // 登録の結果の知らせは、readNotice が外す。利用者が戻った時の GET で、本人の分だけ読み直す（知らせの customer を信じない）。
      if (await store.statementById(notice.statementId)) await statementCollections(notice.statementId);
      return;
    }
    try {
      await handleDispute(notice);
    } catch (error) {
      throw new AkiraDisputeNotWritten('Akira dispute was not written', { cause: error });
    }
    // 返金は運営の操作（refund）が、決済会社の答えを読み直して書く。知らせでは書かない。
  }

  /** その不審請求の始まりの行が、もう帳簿にあるか。 */
  async function disputeWritten(statementId: string, disputeRef: string) {
    let after: string | undefined;
    do {
      const found = await store.listMoves(`hold:dispute:${statementId}`, after);
      if (found.items.some(row => row.entry_kind === 'dispute_open' && row.reference === `dispute:${disputeRef}` && row.state === 'posted')) return true;
      after = found.next ?? undefined;
    } while (after);
    return false;
  }

  async function handleDispute(notice: Extract<AkiraNotice, { disputeRef: string }>) {
    const dispute = await provider.readDispute(notice.disputeRef);
    if (!dispute.statementId || !(await store.statementById(dispute.statementId))) return;
    // 不審請求の知らせが、入金の知らせより先に来る事がある。先に集金を読み直して、入金を書く。
    // それでも入金が決まらない時（実費が読めないなど）は、帳簿が断る。誤りを入口まで伝えて、送り直しを待つ。
    await statementCollections(dispute.statementId);
    // 帳簿と違う通貨の手数料は、足さない（確かめ待ちの印 fee_unconfirmed が付く）。
    const feeMinor = dispute.currency === AKIRA_LEDGER_CURRENCY ? dispute.feeMinor : null;
    const opened = { statementId: dispute.statementId, disputeRef: dispute.id, feeMinor, actor: provider.id };
    const outcome = dispute.status === 'won' || dispute.status === 'lost' ? dispute.status : null;
    if (notice.kind === 'dispute_opened' || !outcome) {
      // 同じ不審請求の行がもうあれば、書けている（1 回目の後に手数料が変わると、帳簿は「違う内容」と断る）。送り直させない。
      await store.disputeOpened(opened).catch(async (error: unknown) => {
        if (!(await disputeWritten(opened.statementId, opened.disputeRef))) throw error;
      });
    }
    if (notice.kind === 'dispute_closed' && outcome) {
      await store.disputeOpened(opened).catch(() => null);
      await store.disputeClosed({ statementId: dispute.statementId, disputeRef: dispute.id, outcome, actor: provider.id });
    }
  }

  return { startMethod, finishMethod, collectStatement, payNow, payMethods, cancelPay, collectByOperator, refreshStatement, collectDue, refund, reread, handleEvent };
}

export type NoahAkiraCollect = ReturnType<typeof createNoahAkiraCollect>;

/** 通知の入口（POST /api/noah/akira/webhook）。署名の失敗は 400。不審請求を帳簿に書けなかった時は 503（会社が送り直す）。ほかの知らせは { received: true }（入金は collectDue が読み直す）。 */
export function createNoahAkiraWebhook(deps: {
  collect: () => NoahAkiraCollect | null;
  /** 決済が開いているか。開いているのに決済の会社の部品が無い時は、知らせを捨てずに 503 で送り直させる（R-noah-payments-06）。 */
  open?: () => boolean;
  secret: string | null;
  /** 知らせの署名の確かめ方。決済の会社ごとに違う（今は Stripe の形）。 */
  verify?: AkiraNoticeVerifier;
}) {
  const verify = deps.verify ?? verifyAkiraStripeNotice;
  const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  return async (request: Request) => {
    if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > AKIRA_COLLECT_LIMITS.webhookBytes) return json({ error: '通知が長すぎます。' }, 413);
    const raw = new TextDecoder().decode(bytes);
    if (!deps.secret) return json({ error: '見つかりません。' }, 404);
    try {
      await verify(raw, request.headers, deps.secret);
    } catch {
      return json({ error: '決済通知の署名を確認できません。' }, 400);
    }
    const collect = deps.collect();
    if (!collect) {
      if (!deps.open?.()) return json({ received: true });
      console.error('[noah-akira] webhook_no_provider');
      return json({ error: '通知を記録できませんでした。もう一度送ってください。' }, 503);
    }
    try {
      await collect.handleEvent(JSON.parse(raw));
    } catch (error) {
      console.error('[noah-akira] webhook_failed');
      if (error instanceof AkiraDisputeNotWritten) return json({ error: '通知を記録できませんでした。もう一度送ってください。' }, 503);
    }
    return json({ received: true });
  };
}
