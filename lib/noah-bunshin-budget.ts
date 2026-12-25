import type { BunshinGenerate } from './noah-bunshin-model.ts';

/** 分身の 1 日の枠が無い時の印。モデルの失敗とは分けて扱う（材料を失敗にせず、次の日に回すため）。 */
export class BunshinBudgetOut extends Error {
  constructor() { super('bunshin model budget is used up'); }
}

/** 1 回の合図・1 回の取り込みの中で、枠が無いと分かったか。分かった後は、その回ではモデルが要る仕事を取らない。 */
export type BunshinBudgetTurn = { out: boolean };

/** 枠が無い時だけ null にする。ほかの誤りは、そのまま投げる。 */
export function bunshinNullWhenOut(error: unknown): null {
  if (error instanceof BunshinBudgetOut) return null;
  throw error;
}

/** 枠の 1 日は UTC の日付で切る。 */
export const bunshinBudgetDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** モデルを呼ぶ前に、必ず 1 回分を取る。取れない時・数えられない時は、モデルを呼ばない。 */
export function bunshinBudgeted(generate: BunshinGenerate | null, take: () => Promise<boolean>): BunshinGenerate | null {
  if (!generate) return null;
  return async (prompt) => {
    if (!await take().catch(() => false)) throw new BunshinBudgetOut();
    return generate(prompt);
  };
}
