/**
 * 道具の、使う人に向けた言葉（data/noah-tool-plain-ja.json の 1 行）の、決まった規則の確かめ（仕様書 251 の 3.1）。通信しない。
 * 言葉を書いた担当が使った確かめ（python の check.py）と同じ決まり。字数は、文字（コードポイント）で数える。
 * 担当 H の出力を Claude が確かめる時と、試験（tests/noah-tool-plain-ja.test.mjs）の両方で使う。
 */

export type NoahToolPlainEntry = { name?: unknown; line?: unknown; inputs?: unknown };
export type NoahToolPlainTool = { inputs: readonly { field: string; required: boolean }[] };

/** ひらがな・カタカナ・漢字（check.py の [぀-ヿ一-鿿] と同じ範囲）。 */
const JAPANESE = /[぀-ヿ一-鿿]/u;
/** AI に向けた言い方。name と line に入れない。 */
export const NOAH_TOOL_PLAIN_AI_WORDS = ['いつも使', '必ず使', '記憶から', '前に必ず', '呼び出し', 'あなたは', 'アシスタント', 'LLM', 'このツール', 'ツールを使', 'エージェントは'] as const;
/** お金や成果の約束。line に入れない。 */
export const NOAH_TOOL_PLAIN_PROMISE_WORDS = ['必ず', '絶対', '保証', '稼げ', '儲か'] as const;

const length = (text: string) => Array.from(text).length;
/** 「（例: …）」「（例：…）」の中は、欄の名前の確かめから外す（例の中の値は、英字のままでよい）。 */
const withoutExamples = (text: string) => text.replace(/（例[:：][^）]*）/gu, '');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 規則に当たれば、理由の文を返す。通れば null。 */
export function noahToolPlainProblem(entry: NoahToolPlainEntry, tool: NoahToolPlainTool): string | null {
  const { name, line, inputs } = entry;
  // 1. 名前
  if (typeof name !== 'string' || !name || length(name) > 20 || !JAPANESE.test(name)) return `name が空・20 字超・日本語なし: ${JSON.stringify(name)}`;
  // 2. 1 行
  if (typeof line !== 'string' || !line || length(line) > 70 || !line.endsWith('。')) return `line が空・70 字超・「。」で終わらない（${typeof line === 'string' ? length(line) : 0} 字）`;
  // 3. AI に向けた言い方
  const ai = NOAH_TOOL_PLAIN_AI_WORDS.find((word) => (name + line).includes(word));
  if (ai) return `AI に向けた言い方「${ai}」`;
  // 4. 約束の言葉
  const promise = NOAH_TOOL_PLAIN_PROMISE_WORDS.find((word) => line.includes(word));
  if (promise) return `約束の言葉「${promise}」`;
  // 5. 入れる物の言葉
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) return 'inputs が無い';
  const fields = new Map(tool.inputs.map(({ field, required }) => [field, required]));
  const words = Object.entries(inputs as Record<string, unknown>);
  for (const [key, value] of words) {
    if (!fields.has(key)) return `inputs に、道具に無い欄 ${key}`;
    if (typeof value !== 'string' || !value || length(value) > 30) return `inputs.${key} が空か 30 字超`;
  }
  for (const [field, required] of fields) if (required && !Object.hasOwn(inputs, field)) return `必須の欄 ${field} の言葉が無い`;
  // 6. 欄の名前が、そのまま言葉に入っていない（3 字以上の名前だけ。英数字と _ に挟まれていない所で当たる物）
  const text = withoutExamples([name, line, ...words.map(([, value]) => value as string)].join(' '));
  for (const field of fields.keys()) {
    if (length(field) >= 3 && new RegExp(`(?<![A-Za-z0-9_])${escape(field)}(?![A-Za-z0-9_])`, 'u').test(text)) return `欄の名前 ${field} が、そのまま言葉に入っている`;
  }
  return null;
}
