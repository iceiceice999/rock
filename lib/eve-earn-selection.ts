/** 作業票 415 束 2。優先順は設計図の既存の点数だけで決める。 */
import { noahPlanBlueprints } from './noah-business.ts';
import { EVE_VERIFIED } from './eve-combination-catalog.ts';
import { EVE_EARN_LIMIT } from './eve-earn-plan.ts';
import type { EarnPayload } from './eve-earn-engine.ts';
import type { EveEarnRow } from './eve-earn-store.ts';
import type { EveStep } from './eve-combination.ts';

export type EarnHistory = EarnPayload & { row: EveEarnRow };
export const eveEarnActive = (row: EveEarnRow) => row.state !== 'finished' && row.state !== 'stopped';

/** 暗号を開くのは同じ本人・同じ運転の履歴だけ。値を移さず、本人の登録完了の印だけを使う。 */
export function eveEarnOwned(connected: readonly string[], history: readonly EarnHistory[]) {
  const owned = new Set(connected);
  for (const { combination, run } of history) {
    for (const step of combination.steps) {
      if (step.kind === 'human' && step.account && step.id === 'signup:' + step.account &&
          run.steps[step.id]?.state === 'done' && run.owner.some((answer) => answer.step === step.id)) {
        owned.add(step.account);
      }
    }
  }
  return owned;
}

/** 空いた分だけ。試した結果止めたもの、途中で失敗・結果不明になったものは再開しない。 */
export function eveEarnChoices(owned: ReadonlySet<string>, rows: readonly EveEarnRow[] = []) {
  const active = rows.filter(eveEarnActive);
  const free = EVE_EARN_LIMIT - active.length;
  if (free <= 0) return [];
  const used = new Set(rows.filter((r) => r.state !== 'finished').map((r) => r.blueprintId));
  return noahPlanBlueprints(EVE_VERIFIED, new Set(owned))
    .filter((plan) => !plan.finance && !plan.hold && plan.gaps.length === 0 && !used.has(plan.id))
    .slice(0, free);
}

/** 先に頼んだ回を優先。まだなら、作成順と回の番号で同じ登録の担当を 1 つに決める。 */
export function eveEarnRegistration(step: EveStep, row: EveEarnRow, history: readonly EarnHistory[], owned: ReadonlySet<string>) {
  if (step.kind !== 'human' || !step.account || step.id !== 'signup:' + step.account) return 'other';
  if (owned.has(step.account)) return 'reuse';
  const needs = history.filter((h) => eveEarnActive(h.row) &&
    h.combination.steps.some((s) => s.id === step.id && s.account === step.account));
  const first = needs.find((h) => h.run.steps[step.id]?.state === 'owner') ?? needs[0];
  return first && first.row.id !== row.id ? 'defer' : 'ask';
}
