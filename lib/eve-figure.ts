/**
 * Eve の糸の形と、Eve の 4 つの工程の、決まった計算だけ（docs/precedents/rulings/eve-character.md の R-eve-character-03、eve-create-screen.md の R-eve-create-screen-04）。
 * 画面が今持っている状態だけから決める。通信も保存もしない。終わっていない工程と、できていない Agent を、できたと言わない。
 */

/** 待つ・相談の返事を待つ・作っている・できた・失敗した。 */
export type EveMoment = 'wait' | 'reply' | 'build' | 'made' | 'failed';
export type EveThread = 'ring' | 'diamond' | 'woven' | 'egg';

/** 輪・ひし形・組んだ形・たまご。失敗した時は、ほどけて輪に戻る。 */
export const EVE_THREADS: Readonly<Record<EveMoment, EveThread>> = { wait: 'ring', reply: 'diamond', build: 'woven', made: 'egg', failed: 'ring' };

export function eveMoment({ busy = false, building = false, made = false, failed = false, tap }: {
  /** Eve の返事を待っている。 */
  busy?: boolean;
  /** Agent を作っている、または試している。 */
  building?: boolean;
  /** 今の設計から、Agent ができた。 */
  made?: boolean;
  failed?: boolean;
  /** 1 回押しで作る流れの、今の様子（lib/eve-one-tap.ts の EveOneTapView）。 */
  tap?: { done: number; state: string } | null;
}): EveMoment {
  if (tap?.state === 'stopped' || tap?.state === 'full') return 'failed';
  if (tap?.state === 'running') return tap.done >= 4 && made ? 'made' : tap.done >= 2 ? 'build' : 'reply';
  if (building) return 'build';
  if (busy) return 'reply';
  if (failed) return 'failed';
  return made ? 'made' : 'wait';
}

export const EVE_WORK_STEPS = [
  { short: '聞く', long: '困りごとを聞く' },
  { short: '確かめ方', long: '確かめ方を決める' },
  { short: '部品', long: '部品を集める' },
  { short: '作って試す', long: '作って試す' },
] as const;

/**
 * 4 つの工程の、本当に終わった物と、今の場所（全部終わった時は -1）。
 * - 聞く: 設計案が届いた。
 * - 確かめ方: その設計案に、合格条件が書いてある。
 * - 部品: 外の Agent も手も要らない設計案。要る設計案は、Agent ができた後でも終わりにしない（自分用 Agent の Build は外の Agent をつながず、つながったかを画面が知らないため）。
 * - 作って試す: Agent ができて、試した結果も通った。
 */
export function eveWorkSteps({ plan, made = false, tested = false, working = false }: {
  plan?: { acceptance: string; steps: readonly { agentId: string | null }[]; hands?: readonly string[] } | null;
  made?: boolean; tested?: boolean;
  /** いま作っている、または試している。 */
  working?: boolean;
}): { done: [boolean, boolean, boolean, boolean]; current: number } {
  const done: [boolean, boolean, boolean, boolean] = [
    !!plan,
    !!plan?.acceptance.trim(),
    !!plan && plan.steps.every(step => !step.agentId) && !plan.hands?.length,
    !!plan && made && tested,
  ];
  return { done, current: plan && working ? 3 : done.indexOf(false) };
}
