/**
 * Agent の手の登録で、身分証の番号を出すかを決める（R-noah-registration-agent-07、W-noah-registration-agent-3・9・10）。
 * 番号を求める登録先の時に、預けた番号の封と、本人が先に出した 1 回分の許可を選ぶ。番号そのものは、ここでは読めない。
 * null は、番号を入れずに本人へ画面を渡す: 段が「たずねる」・封が無い・期限切れ・許可が無い・根拠が古い。許可は、選んだ時に、この仕事の物になる（ほかの仕事には渡らない）。
 */
import type { NoahSealPermit } from './noah-identity-permit.ts';
import type { NoahIdentitySealStore } from './noah-identity-seal-store.ts';
import { sealDeliverable } from './noah-registration-profile.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
import type { NoahTrustDecision } from './noah-trust.ts';

export function createNumberChooser(deps: {
  seals: Pick<NoahIdentitySealStore, 'available' | 'list' | 'permits'>; stage: (owner: string) => Promise<NoahTrustDecision>; now?: () => number;
}) {
  return async (owner: string, provider: ConfiguredRegistration, job: string): Promise<{ sealId: string; permit: NoahSealPermit } | null> => {
    const now = (deps.now ?? Date.now)();
    if (!deps.seals.available || !sealDeliverable(provider, now)) return null;
    const stage = await deps.stage(owner).catch(() => 'ask' as const);
    if (stage !== 'tell' && stage !== 'trust') return null;
    const today = new Date(now).toISOString().slice(0, 10);
    for (const seal of (await deps.seals.list(owner)).filter((item) => item.expiresOn >= today)) {
      const permit = await deps.seals.permits.claim(owner, { sealId: seal.id, destination: provider.id, revision: provider.revision, job });
      if (permit) return { sealId: seal.id, permit };
    }
    return null;
  };
}
