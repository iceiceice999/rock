/**
 * 学習の入口の設定（環境変数）を読む（task 248。設計: docs/noah/model-shelf-design-20261211.md の 8.1）。
 *
 * EVE_LEARNING_GATE が 'true' の時だけ、同意の節・API・判定の保存が動く。既定は閉。
 * 値の形が違う時は、閉じた側に倒し、warnings に書く（lib/eve-shelf-flags.ts と同じ形）。
 * 環境変数そのものを読むのは lib/*-server.ts だけ。ここは、渡された値を解釈する純関数。開けるのは本人（AGENTS.md §6）。
 */

export type EveLearningFlags = {
  /** EVE_LEARNING_GATE: 学習の同意の節と API と、判定の保存を動かす。 */
  gate: boolean;
  /** 読めなかった値の説明。運営の画面に出す。 */
  warnings: string[];
};

export function parseEveLearningFlags(env: Record<string, string | undefined>): EveLearningFlags {
  const warnings: string[] = [];
  const value = env.EVE_LEARNING_GATE;
  if (value !== undefined && value !== '' && value !== 'true' && value !== 'false') warnings.push('EVE_LEARNING_GATE は true か false です。閉じた物として扱います。');
  return { gate: value === 'true', warnings };
}
