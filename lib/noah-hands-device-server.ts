/**
 * Dove の端末の口と、期限の見回りの組み立て（作業票 350）。環境変数と D1 の読み方は lib/noah-hands-server.ts と同じ。
 * 閉じている時は、口は 404、見回りは D1 に触らない。
 */
import { database } from './fund-store';
import { createNoahHandDeviceApi, noahHandDispatchSettled, type HandDispatchAfter, type HandDispatchRef } from './noah-hands-dispatch';
import { handBrakeNoticeKey, noahHandHarm } from './noah-hands-runner';
import { noahDoveParts, noahDoveScoringOpen, noahHandsOpen, registrationNeeds } from './noah-hands-server';
import { createNoahHandsStore } from './noah-hands-store';
import { noahProposalScoring } from './noah-proposal-scoring-server';
import { noahStandingService } from './noah-standing-server';

function doveService() {
  if (!noahHandsOpen()) return null;
  const db = database(), parts = noahDoveParts(db), standing = noahStandingService();
  if (!parts || !standing.open) return null;
  const hands = createNoahHandsStore({ db });
  const after: HandDispatchAfter = {
    now: Date.now, enqueue: standing.enqueue,
    harm: async (ref) => {
      const now = Date.now();
      if (await noahHandHarm(hands, { ownerId: ref.ownerId, destination: ref.destination, id: crypto.randomUUID(), now })) await standing.handNotice(ref.ownerId, ref.agentId, 'hands:brake', handBrakeNoticeKey(ref.destination, now));
    },
    ...(noahDoveScoringOpen() ? { markSent: async (ref: HandDispatchRef) => { await noahProposalScoring()?.markSent(ref.callId); } } : {}),
  };
  return { ...parts, after, allows: 'allows' in standing ? standing.allows : undefined };
}

/** 端末へ渡す直前に、門と同じ物を読み直す。応募の手は、登録先の項目を使わない。 */
const registered = async (owner: string, destination: string) => {
  const need = await registrationNeeds([])(owner, 'earn.proposal.send', destination);
  return need.attached && !need.missing.length;
};

export async function noahHandDeviceRoute(request: Request): Promise<Response> {
  const closed = () => Response.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  try {
    const service = doveService();
    return service ? await createNoahHandDeviceApi({ open: true, store: service.store, cipher: service.cipher, registered, ...(service.allows ? { allows: service.allows } : {}), ...service.after })(request) : closed();
  } catch { return closed(); }
}

/** 本人が「送った」「送らない」を押した後。結果を Agent へ返す。本人の判断なので、害の合図にはしない。 */
export async function settleOwnerProposal(ref: HandDispatchRef, state: 'sent' | 'failed'): Promise<void> {
  const service = doveService();
  if (service) await noahHandDispatchSettled(service.after, ref, state, { first: false, harm: false, by: 'owner' });
}

export async function sweepNoahHandDispatches(): Promise<number> {
  const service = doveService();
  if (!service) return 0;
  const closed = await service.store.sweep(Date.now());
  // 待ったまま期限が来ただけの物（パソコンが眠っていた時）は、害の合図にしない。
  for (const { ref, state } of closed) await noahHandDispatchSettled(service.after, ref, state, { first: true, harm: state === 'unknown' }).catch(() => undefined);
  return closed.length;
}
