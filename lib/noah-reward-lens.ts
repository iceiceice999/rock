import { NOAH_ACCOUNTS, NOAH_TOUCH_HANDS_NOW, noahBlueprintTouch, noahBlueprints, noahEarnRule, type NoahBlueprint, type NoahEarnRule } from './noah-business.ts';

export const REWARD_VIEWS = ['no_touch', 'fast_first_yen', 'already_connected', 'registered', 'average_take', 'low_cost', 'steady', 'safe_terms'] as const;
export type RewardView = typeof REWARD_VIEWS[number];
export type RewardWeights = Partial<Record<RewardView, number>>;
export const REWARD_PRESETS = [
  { id: 'hands-off', name: '触らない順', weights: { no_touch: 5, safe_terms: 3 } },
  { id: 'first-yen', name: '早く 1 円', weights: { fast_first_yen: 5, registered: 3, already_connected: 2 } },
  { id: 'steady', name: 'こつこつ', weights: { steady: 5, average_take: 3, low_cost: 2, no_touch: 2 } },
] satisfies { id: string; name: string; weights: RewardWeights }[];

export function readRewardWeights(value: unknown): RewardWeights | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const weights: RewardWeights = {};
  for (const [key, weight] of Object.entries(value)) {
    if (!REWARD_VIEWS.includes(key as RewardView) || !Number.isInteger(weight) || weight < 0 || weight > 5) return null;
    weights[key as RewardView] = weight;
  }
  return weights;
}

export function combineRewardWeights(a: RewardWeights, b: RewardWeights): RewardWeights {
  return Object.fromEntries(REWARD_VIEWS.map(key => {
    const first = a[key] ?? 0;
    const second = b[key] ?? 0;
    const average = (first + second) / 2;
    return [key, first > second ? Math.ceil(average) : Math.floor(average)];
  }));
}

type RewardFacts = Partial<Record<'already_connected' | 'registered' | 'average_take' | 'low_cost' | 'steady', number>>;
const RULE_POINTS: Record<NoahEarnRule, number | null> = { allowed: 1, accepted: 0.5, silent: 0.3, forbidden: 0, unknown: null };
const ACCOUNTS = new Map(NOAH_ACCOUNTS.map(account => [account.id, account]));
const HANDS = new Set(NOAH_TOUCH_HANDS_NOW);
const known = (value: number | undefined) => typeof value === 'number' && value >= 0 && value <= 1 ? value : null;

export function noahRewardScores(blueprint: NoahBlueprint, today: string, facts: RewardFacts = {}): Record<RewardView, number | null> {
  const remaining = noahBlueprintTouch(blueprint, { level: 'none', hands: HANDS, route: 'own', today }).after;
  const human = blueprint.steps.filter(step => step.kind === 'human').length;
  const rules = blueprint.accounts.flatMap(id => {
    const account = ACCOUNTS.get(id);
    if (!account || account.kind !== 'marketplace') return [];
    const applicable = [...new Set(blueprint.steps.flatMap(step => {
      if (step.account !== id && (step.account || blueprint.accounts.filter(key => ACCOUNTS.get(key)?.kind === 'marketplace').length !== 1)) return [];
      if (step.capability === 'gig.apply' || step.capability === 'publish.listing') return ['apply'] as const;
      if (step.capability === 'support.reply') return ['reply'] as const;
      if (step.capability === 'gig.deliver') return ['deliver'] as const;
      return [];
    }))];
    return applicable.map(op => RULE_POINTS[noahEarnRule(account, op, 'own', today)]);
  }).filter((score): score is number => score !== null);
  return {
    no_touch: 1 / (1 + remaining),
    fast_first_yen: 1 / (1 + blueprint.steps.length + human),
    already_connected: known(facts.already_connected),
    registered: known(facts.registered),
    average_take: known(facts.average_take),
    low_cost: known(facts.low_cost),
    steady: known(facts.steady),
    safe_terms: rules.length ? Math.min(...rules) : null,
  };
}

export function rankNoahRewards(weights: RewardWeights, today: string, blueprints = noahBlueprints()) {
  return blueprints.filter(blueprint => blueprint.money.payee === 'person').map(blueprint => {
    const scores = noahRewardScores(blueprint, today);
    let total = 0, measured = 0;
    for (const key of REWARD_VIEWS) {
      const score = scores[key], weight = weights[key] ?? 0;
      if (score === null) continue;
      total += weight * score;
      measured += weight;
    }
    return { id: blueprint.id, label: blueprint.label, scores, score: measured ? total / measured : null };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
