/**
 * 決まった規則の確かめ役（task 128 の 3 章の 3。2026-12-04）。
 *
 * 札付け役（モデル）とは別に、道具の定義の語と札の対応を、決まった規則で照らす。
 * `labelNoahFamily` の確かめ役の差し込み口（`NoahLabelFamilyModel` と同じ形）に入り、
 * 確かめ役に渡す資料（`buildNoahFamilyVerifierPrompt` の伏せ字にした定義と札の候補）だけを読んで、
 * 3 観点（input・output・noInventedWords）に答える。モデル・通信・鍵は使わない。
 *
 * 語の照合は、今ある根拠の検査（`verifyNoahCardProposal`）の語の表と照合の決まりをそのまま使う。
 * 新しい語や言い換えは足さない。違うのは、どこを根拠として読むかだけ:
 * - input: 受け取る素材のどれもが、入力の定義（inputSchema の項目名・title・description・format）に文字どおりある。
 *   説明の文だけを根拠にしない（説明の文から受け取る物を読むのは、先に通った根拠の検査の役目）。
 * - output: 出す素材が、出力の定義（outputSchema）か、説明の「返す」動詞から後の節に文字どおりある。
 *   「result」などの語が文のどこかにあるだけでは足りない。
 * - noInventedWords: 札の語が全部、確かめ役が見た伏せ字の定義に文字どおりあり、受け取る物と出す物が別で、説明が空でない。
 *
 * 採るかどうかは `labelNoahFamily` が決める（先に根拠の検査を通り、3 観点のうち 2 つ以上が真）。この確かめ役は、
 * 根拠の検査に落ちた札を通す事はできない。
 */

import { verifyNoahCardProposal, type NoahLabelToolInput } from './noah-agent-labels.ts';
import {
  NOAH_LABEL_VERIFIER_REPLY_SCHEMA,
  type NoahLabelFamilyModel,
  type NoahLabelVerifierJudgment,
} from './noah-label-operator.ts';
import { NOAH_MATERIALS, type NoahMaterial } from './noah-shelf.ts';

export const NOAH_LABEL_RULE_VERIFIER_VERSION = 'noah-label-rule-verifier/1' as const;

const DATA_START = '<redacted-verification-data>';
const DATA_END = '</redacted-verification-data>';
/** 根拠の検査（noah-agent-labels.ts の descriptionEvidence）と同じ、打ち消しの文。 */
const NEGATED = /\b(?:not|never|without)\b|返さない|出力しない|受け取らない/iu;
/** 何が返るかを言い切る動詞。英語は、その動詞から後の節だけを読む。 */
const RETURN_VERB = /\b(?:returns?|produces?|outputs?|responds?\s+with)\b/iu;
/** 日本語の文は区切れないので、返す・出力を言い切る文を丸ごと読む。 */
const RETURN_VERB_JA = /返す|返します|返却|出力/u;

type Card = { consumes: readonly NoahMaterial[]; produces: NoahMaterial };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isMaterial = (value: unknown): value is NoahMaterial => typeof value === 'string' && Object.hasOwn(NOAH_MATERIALS, value);

/** 説明のうち、返す動詞から後の節だけ。打ち消しの文は読まない。 */
export function noahExplicitReturnClauses(description: string): string {
  const clauses: string[] = [];
  for (const sentence of description.split(/[。！？.!?;；\n]+/u)) {
    if (!sentence.trim() || NEGATED.test(sentence)) continue;
    const verb = RETURN_VERB.exec(sentence);
    if (verb) clauses.push(sentence.slice(verb.index).trim());
    else if (RETURN_VERB_JA.test(sentence)) clauses.push(sentence.trim());
  }
  return clauses.join('. ');
}

function validCard(card: unknown): card is Card {
  if (!object(card) || !Array.isArray(card.consumes) || card.consumes.length < 1 || !isMaterial(card.produces)) return false;
  const consumes = card.consumes as unknown[];
  return consumes.every(isMaterial) && new Set(consumes).size === consumes.length && !consumes.includes(card.produces);
}

/** 1 つの道具の札に、3 観点で答える。tool は確かめ役が見る（伏せ字にした）定義。 */
export function noahRuleVerifierJudgment(tool: NoahLabelToolInput, toolName: string, card: unknown): NoahLabelVerifierJudgment {
  const none = { toolName, input: false, output: false, noInventedWords: false };
  if (!validCard(card) || typeof tool.description !== 'string') return none;
  const fromFields = verifyNoahCardProposal({ ...tool, description: '' }, card);
  const input = card.consumes.every((material) => (fromFields.evidence.consumes[material] ?? []).length > 0);
  const fromReturn = verifyNoahCardProposal({ ...tool, description: noahExplicitReturnClauses(tool.description) }, card);
  const output = fromReturn.evidence.produces.length > 0;
  const noInventedWords = tool.description.trim().length > 0 && verifyNoahCardProposal(tool, card).ok;
  return { toolName, input, output, noInventedWords };
}

/** 確かめ役に渡す資料（1 行の JSON）を、資料の印の行の間から取り出す。形が違えば投げる（操作は確かめ役なしとして記録する）。 */
export function noahVerifierPromptData(prompt: string): { tools: NoahLabelToolInput[]; proposals: { toolName: string; proposal: unknown }[] } {
  const lines = prompt.split('\n');
  const start = lines.indexOf(DATA_START);
  if (start < 0 || lines[start + 2] !== DATA_END || lines.length !== start + 3) throw new Error('rule_verifier_prompt_invalid');
  const data: unknown = JSON.parse(lines[start + 1]);
  if (!object(data) || !Array.isArray(data.tools) || !Array.isArray(data.proposals)) throw new Error('rule_verifier_prompt_invalid');
  const tools = data.tools.filter((tool): tool is NoahLabelToolInput => object(tool) && typeof tool.name === 'string' && typeof tool.description === 'string');
  const proposals = data.proposals.filter((item): item is { toolName: string; proposal: unknown } => object(item) && typeof item.toolName === 'string');
  if (tools.length !== data.tools.length || proposals.length !== data.proposals.length) throw new Error('rule_verifier_prompt_invalid');
  return { tools, proposals };
}

/**
 * `labelNoahFamily` の確かめ役に入れる関数。返すのは `noah-label-verifier-reply/1` の JSON の文字列。
 * 名前で道具が見つからない札（伏せ字になった名前など）は、3 観点とも偽にする。
 */
export function createNoahRuleVerifier(): NoahLabelFamilyModel {
  return async (prompt) => {
    const { tools, proposals } = noahVerifierPromptData(prompt);
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const judgments = proposals.map(({ toolName, proposal }) => {
      const tool = byName.get(toolName);
      return tool ? noahRuleVerifierJudgment(tool, toolName, proposal) : { toolName, input: false, output: false, noInventedWords: false };
    });
    return JSON.stringify({ schema: NOAH_LABEL_VERIFIER_REPLY_SCHEMA, judgments });
  };
}
