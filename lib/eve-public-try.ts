/**
 * Small, public examples for Eve's shareable entry point.
 *
 * Only a fixed key (and an optional display language) is accepted from the
 * URL. The text fields stay in the browser and are handed to the existing Eve
 * composer only after the person presses the handoff button.
 */

export const EVE_PUBLIC_TRY_KEYS = ['work-note', 'game-idea'] as const;
export type EvePublicTryKey = (typeof EVE_PUBLIC_TRY_KEYS)[number];
export const EVE_PUBLIC_TRY_PATH = '/eve/try';

export function evePublicTryHref(key: EvePublicTryKey): string {
  return `${EVE_PUBLIC_TRY_PATH}?try=${encodeURIComponent(key)}`;
}

export type EvePublicTryChoice = Readonly<{
  id: string;
  label: string;
  example: string;
  receive: string;
  check: string;
  instruction: string;
}>;

export type EvePublicTrySpec = Readonly<{
  key: EvePublicTryKey;
  title: string;
  description: string;
  inputLabel: string;
  input: string;
  inputPreview: string;
  conditionLabel: string;
  condition: string;
  choices: readonly EvePublicTryChoice[];
}>;

const specs: Record<EvePublicTryKey, EvePublicTrySpec> = {
  'work-note': {
    key: 'work-note',
    title: '明日、何から始める？',
    description: '進め方を選ぶと、仕上がりの例と依頼文が変わります。',
    inputLabel: '元メモ（必要なら後で変更）',
    input: '顧客Aの見積もりを確認する。田中さんが資料を更新。金曜までに返す。',
    inputPreview: '顧客Aの見積もりを確認し、田中さんの更新資料を金曜までに返す。',
    conditionLabel: '希望の条件（必要なら後で変更）',
    condition: '担当や期限が不明なら「確認」と示す',
    choices: [
      { id: 'review-5', label: '5分で確認', example: '更新された見積書を開く → 変更額に印を付ける → 確認先を一人決める', receive: '変更点と確認先が見える短いメモ', check: '3つの操作と確認先が見える', instruction: '更新された見積書を開き、変更額に印を付け、確認先を一人決めてください。' },
      { id: 'start-15', label: '15分で着手', example: '田中さんの資料を開く → 差分を1つ選ぶ → 返信文の下書きを始める', receive: '次に始める一手と、渡す相手', check: '最初の一手と次に渡すものが分かる', instruction: '田中さんの資料を開き、差分を1つ選んで、返信文の下書きを始めてください。' },
      { id: 'draft-30', label: '30分で下書き', example: '見積もりの差分を3行にする → 不明点を2つ分ける → 返事の下書きを置く', receive: '人に見せられる返事の下書き', check: '差分と不明点が分かれている', instruction: '見積もりの差分を3行にし、不明点を分けて、返事の下書きを作ってください。' },
    ],
  },
  'game-idea': {
    key: 'game-idea',
    title: '小さなゲームのアイデアを、遊べる仕様にする',
    description: '操作を一つ選ぶと、仕上がりの例と依頼文が変わります。',
    inputLabel: 'ゲームのアイデア（必要なら後で変更）',
    input: '落ちてくる星を集める。集めた数が増えるほど速くなる。',
    inputPreview: '落ちてくる星を集め、集めた数に応じて速くする。',
    conditionLabel: '希望の条件（必要なら後で変更）',
    condition: 'ルールを読まずに1回遊び方が分かる',
    choices: [
      { id: 'tap-one-hand', label: '片手タップ', example: '画面をタップ → 星を1つ集める → 1回ミスしてやり直す', receive: '親指だけで遊べる1画面の仕様', check: '開始・成功・やり直しが分かる', instruction: '画面をタップして星を集める1画面にし、成功とやり直しまでの流れを整理してください。' },
      { id: 'arrow-keys', label: '左右キー', example: '左キーで避ける → 右キーで近づく → 星を3つ集める', receive: '左右キーだけで遊べる操作仕様', check: '2つのキーと終了条件が分かる', instruction: '左右キーだけで星を集める操作・画面・終了条件を整理してください。' },
    ],
  },
};

/** Return a public try only when the URL contains no chat or arbitrary data. */
export function evePublicTryFromSearch(search: string): EvePublicTryKey | null {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { return null; }
  const allowed = new Set(['try', 'lang']);
  if ([...params.keys()].some(key => !allowed.has(key)) || params.getAll('try').length !== 1) return null;
  const value = params.get('try');
  return value && (EVE_PUBLIC_TRY_KEYS as readonly string[]).includes(value)
    ? value as EvePublicTryKey
    : null;
}

export function evePublicTrySpec(key: EvePublicTryKey): EvePublicTrySpec {
  return specs[key];
}

export function evePublicTryChoice(key: EvePublicTryKey, choiceId?: string): EvePublicTryChoice {
  const choices = specs[key].choices;
  return choices.find(choice => choice.id === choiceId) ?? choices[0];
}

/**
 * Build a local request from a fixed example. This is not an Eve response and
 * never implies that a game or Agent has been run. Empty edited fields stay
 * empty so they cannot silently turn back into the sample text.
 */
export function evePublicTryDraft(key: EvePublicTryKey, input: string, condition: string, choiceId?: string): string | null {
  const source = input.trim();
  const requirement = condition.trim();
  if (!source || !requirement) return null;
  const choice = evePublicTryChoice(key, choiceId);
  if (key === 'work-note') {
    return [
      '仕事のメモから、明日の最初の一手を決めてください。',
      '',
      `メモ：${source}`,
      `希望：${requirement}`,
      '',
      `出してほしいもの：${choice.receive}`,
      choice.instruction,
    ].join('\n');
  }
  return [
    '小さなゲームのアイデアを、遊べる仕様にしてください。',
    '',
    `アイデア：${source}`,
    `希望：${requirement}`,
    '',
    `出してほしいもの：${choice.receive}`,
    choice.instruction,
  ].join('\n');
}
