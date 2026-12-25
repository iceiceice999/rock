import { NOAH_HANDS_LIMITS, type HandLevel, type NoahVenue } from './noah-hands.ts';
import { EVE_EARN_NEEDS, type EveEarnFacts, type EveEarnPlan } from './eve-earn-plan.ts';
import { ownerScopeFor, readOwnerScope } from './owner-intent.ts';

export type EarnState =
  | { kind: 'closed' | 'setup' | 'running' }
  | { kind: 'stopped'; reason: string };

export function earnState(open: boolean, run?: Extract<EarnState, { kind: 'stopped' }> | { kind: 'running' }): EarnState {
  if (!open) return { kind: 'closed' };
  return run ?? { kind: 'setup' };
}

/** The preview requires one configured owner scope plus the existing operator check. */
export async function earnButtonOpen(setting: string | undefined, owner: string | null, operator: (owner: string) => Promise<boolean>) {
  const scope = readOwnerScope(setting?.trim());
  return Boolean(scope && owner && scope === await ownerScopeFor(owner) && await operator(owner));
}

export async function earnSheet(facts: EveEarnFacts, plan: EveEarnPlan, venue: NoahVenue) {
  const job = plan.options.find(option => option.kind === 'job');
  const level: HandLevel = 'contact';
  const body = {
    work: job?.what ?? '仕事を受ける',
    tasks: ['公開の仕事を探す', '条件に合う仕事を選ぶ', '応募文の下書きを作る'],
    dailyLimit: NOAH_HANDS_LIMITS.sendsPerDayDefault,
    days: 30,
    registrationLevel: level,
    registration: EVE_EARN_NEEDS.filter(field => field === 'email' || field === 'phone' || field === 'address')
      .map(field => ({ field, present: facts.reuse === 'ok' ? facts.has[field] : null })),
    venue: { id: venue.id, label: venue.label, readReady: venue.readReady, send: venue.send === 'api-confirm' ? 'confirm' as const : 'owner' as const },
    stop: '停止すると新しい応募の準備を止めます。',
  };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
  return { ...body, version: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') };
}

export type EarnSheet = Awaited<ReturnType<typeof earnSheet>>;
