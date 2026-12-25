/**
 * 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3）の、実行する役の組み立て。lib/noah-hands-server.ts が、手を動かす役に渡す。
 * 環境変数は読まない（読むのは lib/noah-hands-server.ts だけ。要る物は引数で受ける）。
 * - 売り場の公式の口（NOAH_AFTER_DESKS）は、まだ 1 つも無い。だから今は、Noah が売り場へ自分で送る返信・納品は 0 件で、文を作って本人が送る一覧に入れるだけ。
 * - 本人の口座の着金を読む役（NOAH_AFTER_BANK）も、まだ無い。つなぐまで、入金を読み戻す手は unbound（門で止まる）。
 * - 納品の検収は、今ある Jev の式（lib/jev-trial.ts の jevTrialVerdict）で、設計の合格の条件と、できた物を照らす。条件を機械で読めない時は、合格にしない。
 */
import { jevTrialVerdict } from './jev-trial.ts';
import { afterDigester, type AfterBank, type AfterDesk, type AfterJev } from './noah-hands-after.ts';
import { createNoahHandsAfterStore } from './noah-hands-after-store.ts';
import { createDeliverySubmitExecutor, createPaymentReadbackExecutor, createReplySendExecutor } from './noah-hands-executors.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import type { NoahHandsStore } from './noah-hands-store.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';

/** 今つながっている、売り場の公式の口（受注の後）。鍵は、売り場の表（lib/noah-hands.ts の NOAH_VENUES）の ID。足す時は、表と印に許す文がある売り場だけ。 */
export const NOAH_AFTER_DESKS: Readonly<Record<string, AfterDesk>> = Object.freeze({});
export const noahAfterDesk = (source: string): AfterDesk | null => (Object.hasOwn(NOAH_AFTER_DESKS, source) ? NOAH_AFTER_DESKS[source] : null);
/** 本人の口座の着金を読む役。まだ無い。 */
export const NOAH_AFTER_BANK: AfterBank | null = null;
/** 知らせの符号（components/noah-standing.tsx の standingCodeText）。本人が送る返信か納品が、一覧に入った時。 */
export const NOAH_AFTER_NOTICE = 'hands:after';

/** Jev の検収。設計の合格の条件（文か、文の並び）と、できた物を、機械で照らす。設計が無い・条件が無い・読めない時は unknown。 */
export function noahAfterJev(agents: { get(owner: string, agentId: string): Promise<{ plan: Record<string, unknown> } | null> }): AfterJev {
  return async ({ ownerId, agentId, text }) => {
    const plan = (await agents.get(ownerId, agentId))?.plan;
    const raw = plan?.acceptance;
    const acceptance = typeof raw === 'string' ? raw : Array.isArray(raw) && raw.every((line) => typeof line === 'string') ? raw.join('。') : '';
    return acceptance.trim() ? jevTrialVerdict(acceptance, text).verdict : 'unknown';
  };
}

/** 手を動かす役に渡す、3 つの実行する役。つながらない物は undefined（門で unbound）。 */
export function noahAfterExecutors(input: {
  db: D1Database; cipher: NoahSnsCipher;
  /** 番号の印の鍵（手の鍵。16 進 64 文字）。 */
  key: string | undefined;
  hands: NoahHandsStore;
  agents: { get(owner: string, agentId: string): Promise<{ plan: Record<string, unknown> } | null> };
  /** 本人への知らせ（すぐ 1 回）。 */
  notice?: (ownerId: string, agentId: string, code: string, key: string) => Promise<void>;
  desk?: (source: string) => AfterDesk | null;
  bank?: AfterBank | null;
}): { 'earn.payment.readback': HandExecutor | undefined; 'earn.reply.send': HandExecutor; 'earn.delivery.submit': HandExecutor | undefined } {
  const store = createNoahHandsAfterStore({ db: input.db });
  const desk = input.desk ?? noahAfterDesk;
  const notice = input.notice;
  const send = {
    store, desk, cipher: input.cipher,
    acked: async (ownerId: string, agentId: string, source: string) => !!(await input.hands.mandate(ownerId, agentId))?.acks.some((a) => a.destination === source),
    ...(notice ? { notice: (ownerId: string, agentId: string, key: string) => notice(ownerId, agentId, NOAH_AFTER_NOTICE, key) } : {}),
  };
  return {
    'earn.payment.readback': createPaymentReadbackExecutor({ store, desk, bank: input.bank === undefined ? NOAH_AFTER_BANK : input.bank, digest: afterDigester(input.key) }),
    'earn.reply.send': createReplySendExecutor(send),
    'earn.delivery.submit': createDeliverySubmitExecutor({ ...send, jev: noahAfterJev(input.agents) }),
  };
}
