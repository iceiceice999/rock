/**
 * 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3）の、実行する役の組み立て。lib/noah-hands-server.ts が、手を動かす役に渡す。
 * 環境変数は読まない（読むのは lib/noah-hands-server.ts だけ。要る物は引数で受ける）。
 * - 売り場の公式の口（NOAH_AFTER_DESKS）は、まだ 1 つも無い。だから今は、Noah が売り場へ自分で送る返信・納品は 0 件で、文を作って本人が送る一覧に入れるだけ。
 * - 本人の口座の着金を読む役（NOAH_AFTER_BANK）も、まだ無い。つなぐまで、入金を読み戻す手の、受注を指す頼みは unbound（門で止まる）。受注を指さない頼み（最初の入金）は、ここではつながない（lib/noah-hands-server.ts）。
 * - 納品の検収は、今ある Jev の式（lib/jev-trial.ts の jevTrialVerdict）で、設計の合格の条件と、できた物を照らす。条件を機械で読めない時は、合格にしない。
 */
import { jevTrialNeeds, jevTrialVerdict } from './jev-trial.ts';
import { NOAH_AFTER_LIMITS, afterDigester, usablePayers, venuePayers, type AfterBank, type AfterDesk, type AfterJev } from './noah-hands-after.ts';
import { createNoahHandsAfterStore } from './noah-hands-after-store.ts';
import { afterOwnerSends, createDeliverySubmitExecutor, createOrderPaymentExecutor, createReplySendExecutor } from './noah-hands-executors.ts';
import { NOAH_VENUES, mandateAcked, type HandArgs, type HandName, type ReplySendArgs } from './noah-hands.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import type { NoahHandsStore } from './noah-hands-store.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';

/** 今つながっている、売り場の公式の口（受注の後）。鍵は、売り場の表（lib/noah-hands.ts の NOAH_VENUES）の ID。足す時は、表と印に許す文がある売り場だけ。 */
export const NOAH_AFTER_DESKS: Readonly<Record<string, AfterDesk>> = Object.freeze({});
export const noahAfterDesk = (source: string): AfterDesk | null => (Object.hasOwn(NOAH_AFTER_DESKS, source) ? NOAH_AFTER_DESKS[source] : null);
/** 本人の口座の着金を読む役。まだ無い。 */
export const NOAH_AFTER_BANK: AfterBank | null = null;
/**
 * 入金を読み戻す手の、受注ごとの照合が、1 件でも「照合済み」にできる形か。口座の着金を読む役があり、振込の名義を置いた売り場が 1 つはある時だけ。
 * 名義は、実行する役（createOrderPaymentExecutor）と同じ表（venuePayers）で見る。名義の無い売り場では、実行する役も口座を読まずに返す（payer_unreadable）。
 */
export const noahPaymentConnected = (bank: AfterBank | null, payersOf: (source: string) => readonly string[] = venuePayers, sources: readonly string[] = Object.keys(NOAH_VENUES)): boolean =>
  bank !== null && sources.some((source) => usablePayers(payersOf(source)).length > 0);
/** 受注の後の手を、使える手として出してよいか（つながっていない手は、画面で「予定」）。入金を読み戻す手は、受注ごとの照合だけを見る。手の鍵と NOAH_DOVE と、受注を指さない頼みは、lib/noah-hands-server.ts が見る。 */
export const noahAfterHandConnected = (hand: HandName): boolean => hand !== 'earn.payment.readback' || noahPaymentConnected(NOAH_AFTER_BANK);
/** 知らせの符号（components/noah-standing.tsx の standingCodeText）。本人が送る返信か納品が、一覧に入った時。 */
export const NOAH_AFTER_NOTICE = 'hands:after';
/** 知らせの符号。委任状の範囲の中で、返信か納品を Noah が送った時（R-noah-job-fetch-15）。 */
export const NOAH_AFTER_SENT_NOTICE = 'hands:sent';
/** 知らせの符号。Noah が送った返信か納品が、相手に届いたかを確かめられずに終わった時。 */
export const NOAH_AFTER_UNSURE_NOTICE = 'hands:unsure';

/** 知らせの符号。設計の合格の条件を機械で読めないので、納められない時。 */
export const NOAH_AFTER_ACCEPTANCE_NOTICE = 'hands:acceptance';

const acceptanceText = (raw: unknown): string => (typeof raw === 'string' ? raw : Array.isArray(raw) && raw.every((line) => typeof line === 'string') ? raw.join('。') : '');
/**
 * 設計の合格の条件を、納品の検収（下の noahAfterJev）に使えるか。委任状の画面が、同意の前に見る。
 * 機械で読めない条件と、語が 1 つだけの条件（「表」を含む、など。「表は後日お送りします」でも通る）は、使えない。ほかの語の中に入っている語は、数えない。
 */
export function noahAfterAcceptanceReadable(plan: Record<string, unknown> | undefined): boolean {
  const needs = jevTrialNeeds(acceptanceText(plan?.acceptance));
  if (!needs) return false;
  const words = [...new Set(needs.flatMap((need) => (need.kind === 'include' ? [need.word] : [])))];
  return words.filter((word) => !words.some((other) => other !== word && other.includes(word))).length >= NOAH_AFTER_LIMITS.acceptanceWords;
}
/** Jev の検収。設計の合格の条件（文か、文の並び）と、できた物を、機械で照らす。設計が無い・条件が無い・読めない・語が 1 つだけの時は unknown。 */
export function noahAfterJev(agents: { get(owner: string, agentId: string): Promise<{ plan: Record<string, unknown> } | null> }): AfterJev {
  return async ({ ownerId, agentId, text }) => {
    const plan = (await agents.get(ownerId, agentId))?.plan;
    return noahAfterAcceptanceReadable(plan) ? jevTrialVerdict(acceptanceText(plan?.acceptance), text).verdict : 'unknown';
  };
}

/**
 * 本人が送る返信が、まだ待っている受注には、次の返信の下書きを作らない（印 reply_waiting）。
 * 相手の文を読む口が無い売り場では、Agent が書いた相手の文の番号が本物かを確かめられない。番号を作れば、同じ文に下書きが何件もできてしまうため。
 * 本人が答えた後（送った・送らない・期限）は、また作れる。相手の文を読める売り場では、止めない。
 */
export function noahAfterHeld(input: { db: D1Database; desk?: (source: string) => AfterDesk | null }) {
  const store = createNoahHandsAfterStore({ db: input.db }), desk = input.desk ?? noahAfterDesk;
  return async (ownerId: string, hand: HandName, args: HandArgs, now: number): Promise<string | null> => {
    if (hand !== 'earn.reply.send') return null;
    const { source, order } = args as ReplySendArgs;
    return !desk(source)?.message && await store.replyWaiting(ownerId, source, order, now) ? 'reply_waiting' : null;
  };
}

/** その返信・納品が、本人が自分で送る道へ入るか（下の実行する役と、同じ売り場の口で見る）。 */
export const noahAfterOwnerSends = afterOwnerSends({ desk: noahAfterDesk });
/** 入金を読み戻す手の、受注を指す頼みの、実行する役（lib/noah-hands-executors.ts の createPaymentReadback に渡す）。つながらない間は undefined。 */
export function noahOrderPaymentExecutor(input: { db: D1Database; key: string | undefined; desk?: (source: string) => AfterDesk | null; bank?: AfterBank | null }): HandExecutor | undefined {
  return createOrderPaymentExecutor({ store: createNoahHandsAfterStore({ db: input.db }), desk: input.desk ?? noahAfterDesk, bank: input.bank === undefined ? NOAH_AFTER_BANK : input.bank, digest: afterDigester(input.key) });
}
/** 手を動かす役に渡す、返信と納品の実行する役。つながらない物は undefined（門で unbound）。入金を読み戻す手は、ここに入れない（受注を指さない頼みの読み方を、上書きしないため）。 */
export function noahAfterExecutors(input: {
  db: D1Database; cipher: NoahSnsCipher;
  hands: NoahHandsStore;
  agents: { get(owner: string, agentId: string): Promise<{ plan: Record<string, unknown> } | null> };
  /** 本人への知らせ（同じ鍵は 1 回だけ）。immediate が false の時は、夜を避ける。 */
  notice?: (ownerId: string, agentId: string, code: string, key: string, immediate?: boolean) => Promise<void>;
  /** 続けて出る知らせを、まとめて 1 回にする役（lib/noah-standing-engine.ts の gatherNotice）。 */
  gather?: (ownerId: string, agentId: string, code: string) => Promise<void>;
  desk?: (source: string) => AfterDesk | null;
}): { 'earn.reply.send': HandExecutor; 'earn.delivery.submit': HandExecutor | undefined } {
  const store = createNoahHandsAfterStore({ db: input.db });
  const desk = input.desk ?? noahAfterDesk;
  const { notice, gather } = input;
  const send = {
    store, desk, cipher: input.cipher,
    acked: async (ownerId: string, agentId: string, source: string) => mandateAcked((await input.hands.mandate(ownerId, agentId))?.acks, source),
    ...(gather ? { notice: (ownerId: string, agentId: string) => gather(ownerId, agentId, NOAH_AFTER_NOTICE), sentNotice: (ownerId: string, agentId: string) => gather(ownerId, agentId, NOAH_AFTER_SENT_NOTICE) } : {}),
  };
  return {
    'earn.reply.send': createReplySendExecutor(send),
    'earn.delivery.submit': createDeliverySubmitExecutor({
      ...send, jev: noahAfterJev(input.agents),
      // 設計を直すと委任状も出し直しになるので、同じ委任状につき 1 回だけ知らせる。
      ...(notice ? { unreadable: async (ownerId: string, agentId: string) => {
        const mandate = await input.hands.mandate(ownerId, agentId);
        if (mandate) await notice(ownerId, agentId, NOAH_AFTER_ACCEPTANCE_NOTICE, `${NOAH_AFTER_ACCEPTANCE_NOTICE}:${mandate.id}`, false);
      } } : {}),
    }),
  };
}
