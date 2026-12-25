/**
 * Agent の手と、本人の任せ方（docs/services/noah-trust.md）をつなぐ。門（lib/noah-hand-gate.ts）を通った手だけが、ここへ来る。
 * 任せ方は、委任状が通した動きを、聞く・知らせる・黙って進めるのどれにするかだけを決める。委任状の無い動きを通す力は無い。
 * 許可は、同じ Agent の、同じ引数の手にだけ使える（鍵に引数の SHA-256 を入れる）。引数そのものは渡さない。
 */
import { NOAH_HAND_LEDGER, NOAH_HAND_TRUST, handArgsDigest, handTrustCategories, type HandArgs, type HandLevel, type HandName, type ProposalSendArgs } from './noah-hands.ts';
import { noahTrustTarget } from './noah-trust.ts';
import type { NoahTrustPass } from './noah-trust-api.ts';
import type { TrustRequestRow } from './noah-trust-store.ts';

export const NOAH_HANDS_TRUST_SOURCE = 'noah-hands';
export type HandTrustInput = { ownerId: string; agentId: string; runId: string; seq: number; hand: HandName; args: HandArgs; destination: string; level: HandLevel };
/** unreadable は、任せ方を読めずに止めた時に呼ぶ（本人が「やめる」と答えた時は呼ばない）。 */
export type HandTrust = (input: HandTrustInput, unreadable?: () => void) => Promise<'run' | 'wait' | 'stop'>;

/** 任せ方を読む役。読めない時は進めない（本人が決めた段を飛ばさない）。 */
export function createHandTrust(service: { pass: NoahTrustPass }): HandTrust {
  return async (input, unreadable) => {
    const { hand, args, level } = input;
    try {
      const { decision } = await service.pass(input.ownerId, handTrustCategories(hand, level), {
        source: NOAH_HANDS_TRUST_SOURCE, sourceRef: `${input.agentId}:${input.runId}:${input.seq}`,
        // 段も鍵に入れる。登録先の段が変わった時は、本人が見た動きと違うので、新しく決め直す。
        actionKey: `hand:${input.agentId}:${level}:${await handArgsDigest(hand, args)}`,
        // 相手の ID が、値と紛れる形（6 桁以上の数字）の時は、手の名前にする。
        target: noahTrustTarget(input.destination) ?? NOAH_HAND_LEDGER[hand].label,
        items: NOAH_HAND_TRUST[hand].includes('send') ? [hand === 'earn.delivery.submit' ? 'file' : 'message'] : level === 'document' ? ['identityDocument'] : [],
        ...(hand === 'earn.proposal.send' ? { amountMinor: (args as ProposalSendArgs).priceYen, currency: 'JPY' } : {}),
      });
      return decision;
    } catch { unreadable?.(); return 'stop'; }
  };
}

/** 本人が許可した後に、その手を頼んだ Agent を起こす出来事。手の許可でない行は null。 */
export function handApprovedEvent(ownerId: string, row: TrustRequestRow, now: number) {
  if (row.source !== NOAH_HANDS_TRUST_SOURCE) return null;
  return {
    ownerId, agentId: row.sourceRef.split(':')[0], source: 'owner_reply' as const, eventKey: `trust:${row.id}`,
    payload: { at: now, text: `本人が許可しました（送り先: ${row.target}）。前と同じ引数の use: をもう一度書くと、1 回だけ進みます。` },
  };
}
