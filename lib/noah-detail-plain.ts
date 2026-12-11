/**
 * Agent の詳細の、見ただけでやる事がわかる部分の式（components/noah-detail-plain.tsx）。通信しない。
 * 本人 2026-11-28「ちゃんとした大手のサイトみたいに見ただけで特に説明なくともやることがわかるような UIUX にして」。
 */
import type { NoahStep, NoahStepExample } from './noah-steps.ts';

/** 道具の受け取る項目（「zip（文字）」「service（文字・任意）」）から、型を外す。任意の物だけ「（任意）」を残す。 */
export function noahPlainNeeds(inputs: readonly string[] = []): string[] {
  return inputs.map((input) => {
    const match = /^(.*?)（([^）]*)）$/u.exec(input);
    if (!match) return input;
    return match[2].split('・').includes('任意') ? `${match[1]}（任意）` : match[1];
  });
}

/** 道具の名前（find_pros）を読める形（find pros）にする。工程の名前が日本語の札の時は、そのまま。 */
export function noahPlainToolName(label: string): string {
  return /^[A-Za-z0-9_.:-]+$/.test(label) ? label.replace(/[_.:-]+/g, ' ').trim() : label;
}

/** カードに出す「要る情報」。必須の物は名前を並べ、任意の物は数だけにする（任意が 16 個並ぶと、何が要るのか読めない）。 */
export function noahPlainNeedsLine(needs: readonly string[] = []): { required: string[]; optional: number } {
  const required = needs.filter((need) => !need.endsWith('（任意）'));
  return { required, optional: needs.length - required.length };
}

/**
 * text は提供者の文のまま。textJa はその日本語の 1 行（同梱の訳がある道具だけ）。
 * nameJa・plainJa・needsJa は、使う人に向けた言葉（lib/noah-tool-plain-ja.ts。規則に通った物がある道具だけ。仕様書 251 の 3.1）。
 * example は「頼むとこう返る」の見本（運営が本番で確かめた入力の表にある道具だけ。3.2）。
 */
export type NoahPlainUse = {
  key: string; name: string; text: string; textJa?: string; needs: string[];
  /** 道具の名前のまま（search_fonts）。「この例で試す」で道具を選ぶ時に使う。 */
  tool?: string;
  nameJa?: string; plainJa?: string; needsJa?: string[]; example?: NoahStepExample;
};

const OPTIONAL = '（任意）';

/**
 * 「要る情報」を、日本語の人の言葉にする（inputsJa は、説明の元 lib/noah-tool-plain-ja.ts が足した、欄の名前 → 人の言葉）。
 * inputsJa に無い欄は、名前のまま。任意の印は残す。
 */
export function noahPlainNeedsJa(needs: readonly string[] = [], inputsJa: Readonly<Record<string, string>> = {}): string[] {
  return needs.map((need) => {
    const optional = need.endsWith(OPTIONAL), field = optional ? need.slice(0, -OPTIONAL.length) : need;
    const word = Object.hasOwn(inputsJa, field) ? inputsJa[field] : field;
    return optional ? `${word}${OPTIONAL}` : word;
  });
}

/** 「こんな事を頼めます」に並べる物（道具の工程ごと）。道具の工程が無い時は空（説明は、上の「詳細」に出ているので繰り返さない）。 */
export function noahPlainUses(steps: readonly NoahStep[] = []): NoahPlainUse[] {
  return steps.filter((step) => step.id.startsWith('tool:')).map((step) => {
    const needs = noahPlainNeeds(step.flow?.inputs);
    const plain = step.labelJa && step.plainJa ? { tool: step.label, nameJa: step.labelJa, plainJa: step.plainJa } : {};
    return {
      key: step.id, name: noahPlainToolName(step.label), text: step.note ?? '', ...(step.noteJa ? { textJa: step.noteJa } : {}), needs,
      ...plain, ...(step.inputsJa ? { needsJa: noahPlainNeedsJa(needs, step.inputsJa) } : {}), ...(step.example ? { tool: step.label, example: step.example } : {}),
    };
  });
}

/**
 * 「この例で試す」で入力欄に入れられる見本か（仕様書 251 の 3.2）。今の入力欄の口（NoahAsk の starter）は、文字の欄 1 つだけに値を入れる。
 * 欄が 1 つで、値が文字の見本だけを返す。それ以外は null（ボタンを出さない。入れた物は、見本の文で読める）。
 */
export function noahPlainExampleField(example: NoahStepExample | undefined): { field: string; input: string } | null {
  const entries = example ? Object.entries(example.input) : [];
  return entries.length === 1 && typeof entries[0][1] === 'string' && entries[0][1].trim() ? { field: entries[0][0], input: entries[0][1] } : null;
}

/**
 * 詳細のいちばん上に、大きな表紙を出すか（仕様書 251 の 3.4）。表紙の種類は components/noah-art-motion.tsx の順（作者の表紙 → ピンの動画 → 図解 → 文字の場面）。
 * 動画（登録した動画・予告編・割り当ての動画・作者の動画）、作者の表紙、図解（pin）がある時だけ出す。
 * 文字の場面（名前と説明を描いた絵）は出さない。下をぼかして背景につなぐ形なので、文字の絵に掛けると、読めない帯になるため。
 * 詳細の骨組み（components/noah-detail-template.tsx）と、箱を上へ動かすかを決める接続できる Agent の詳細が、同じ式を使う。
 */
export function noahDetailCoverShown({ film = false, media = false, assignedVideo = false, cover = false, pin = false }: {
  film?: boolean; media?: boolean; assignedVideo?: boolean; cover?: boolean; pin?: boolean;
}): boolean {
  return film || media || assignedVideo || cover || pin;
}

/** 「開発者向けの定義」（道具の定義と工程の図）の <details> の id。「ほかに N 個」のリンクが、開いてから動く。 */
export const NOAH_DETAIL_DEFINITIONS_ID = 'noah-detail-definitions';

/** 「接続」を押すと何が起きるかの 1 行（日本語の原文。画面で訳す）。 */
export function noahDetailActionNote({ signedIn, connected, typed, need }: { signedIn: boolean; connected: boolean; typed: number; need: string | null }): string {
  if (connected) return 'つながっています。やる事を選んで頼めます。';
  if (!signedIn) return '押すと、利用開始の画面に進みます。パスキーで始められます。';
  if (typed > 0) return '押すと、つなぐ前に要る入力の欄が開きます。';
  if (need && need !== 'サインイン') return '押すと、相手の許可の画面に進みます。';
  return '押すと、すぐにつながります。';
}
