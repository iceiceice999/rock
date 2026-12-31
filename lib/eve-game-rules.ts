// Fixed, trusted game mechanics. Model output supplies content, never executable code.
export const SCENE_QUESTIONS = ['最初にどうする？', '次の一手は？', '最後はどうする？'] as const;
export const PORT_END = '雲の港に到着';
export const TREASURE_END = 'を見つけた！';
export const RHYTHM_MIN = 40;
export const RHYTHM_MAX = 60;

export function gameRules(seed: number, prize: string) {
  return {
    version: 2,
    questions: SCENE_QUESTIONS,
    // Stable left/right IDs, never compare translated labels.
    route: SCENE_QUESTIONS.map((_, i) => (seed >> i) & 1),
    threshold: 2,
    endings: [PORT_END, prize + TREASURE_END],
    window: [RHYTHM_MIN, RHYTHM_MAX],
  };
}
