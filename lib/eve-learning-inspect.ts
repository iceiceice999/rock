/**
 * 学習の門（lib/eve-learning-gate.ts）へ渡す、Spider の検査の結果（W-eve-own-llm-data-2）。
 *
 * - 検査が最後まで終わり、残りが 0 件の時だけ、消した後の文と、その hash を返す。
 * - 途中で止まった時・検知が残った時は、文も hash も null。消す前の文の hash を、代わりに返さない。
 * - 通信も保存もしない。
 */
import { inspectPersonalText, PERSONAL_TEXT_INSPECTION_VERSION } from '../toolkits/spider-guard/personal-text.mjs';

export type LearningInspection = {
  spiderFindings: number;        // 消した後の文に残った検知の件数
  spiderComplete: boolean;       // 検査が最後まで終わり、残りが 0 件
  textSha256: string | null;     // 消した後の文の SHA-256（小文字の 16 進 64 文字）
  text: string | null;           // 消した後の文
  version: string;
};

export async function inspectLearningText(value: unknown): Promise<LearningInspection> {
  const { complete, findings, text } = inspectPersonalText(value);
  const result = { spiderFindings: findings, spiderComplete: complete, version: PERSONAL_TEXT_INSPECTION_VERSION };
  // 空の文は、検査が終わっていても、学習の材料にならない。
  if (!complete || text === null || !text.trim()) return { ...result, textSha256: null, text: null };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const textSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return { ...result, textSha256, text };
}
