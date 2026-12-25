// モデルを選んだ理由の1行。例題で測った結果か、決めた順かを、必ず言葉で分ける（R-eve-engine-router-04）。
import { SHELF_PLACEMENT_BADGE } from './eve-shelf-select.ts';
export type EngineBasis = 'measured' | 'preference';
export const ENGINE_BASIS_TEXT: Readonly<Record<EngineBasis, string>> = Object.freeze({
  measured: '例題で測った結果で選択',
  preference: '決めた順で選択（例題では測っていない）',
});
export const engineReason = (basis: EngineBasis, detail = '') =>
  ENGINE_BASIS_TEXT[basis] + (detail ? '。' + detail : '');

// ---- 画面に出す理由の行（W-eve-engine-router-7・R-eve-engine-router-07）。
// 出どころは 3 つ: 例題で測った結果・決めた順・本人が選んだ。どれでもない物は、選ばない。
// 文は、ここに並べた物だけを使う（訳は lib/noah-i18n-engineering-eve.ts）。数は {n} に入れる。

/** 本人が選んだ時の文。測った結果でも、決めた順でもない（測ったように見せない）。 */
export const ENGINE_OWNER_TEXT = '本人が選んだモデルを使用（例題の結果で選んだ物ではない）';
/** 掲載枠で先にした時に、理由の行へ必ず入れる言葉（モデルの棚の R-eve-model-shelf-04。知らせずに優先しない）。言葉は、棚の札の 1 つだけを読む。 */
export const ENGINE_SPONSORED_WORD = SHELF_PLACEMENT_BADGE;
export const ENGINE_REASON_TEXTS = Object.freeze({
  /** 測った数字が無いモデルどうしを、決めた順で選んだ。 */
  preference: ENGINE_BASIS_TEXT.preference,
  /** 例題に通ったモデルの中で、使う計算が一番少ない物を選んだ。 */
  least: ENGINE_BASIS_TEXT.measured + '。例題に通った {n} 件のうち、使う計算が一番少ない物',
  /** モデルの棚が、例題の結果で選んだ。 */
  shelf: ENGINE_BASIS_TEXT.measured,
  /** モデルの棚が、同じ幅の候補の中で、掲載枠の提供元を先にした。 */
  sponsored: ENGINE_BASIS_TEXT.measured + '。品質と費用が同じ幅の候補のうち、' + ENGINE_SPONSORED_WORD + 'の提供元を優先',
  owner: ENGINE_OWNER_TEXT,
  /** ビルドの時に測って選ぶ（まだ選んでいないので、モデルの名前は出さない）。 */
  atBuild: 'ビルドの時に例題で測り、通った物の中で、使う計算が一番少ない物を選択',
  /** 候補の全部が例題に通らなかった。測っていない物として選び直さない。 */
  none: '例題に通ったモデルがありません。',
});
export type EngineReasonKind = keyof typeof ENGINE_REASON_TEXTS;
/** 理由の行の出どころ。none は「選ばなかった」。 */
export type EngineSource = EngineBasis | 'owner' | 'none';
export const ENGINE_REASON_SOURCE: Readonly<Record<EngineReasonKind, EngineSource>> = Object.freeze({
  preference: 'preference', least: 'measured', shelf: 'measured', sponsored: 'measured', owner: 'owner', atBuild: 'measured', none: 'none',
});
export type EngineReasonLine = { kind: EngineReasonKind; source: EngineSource; text: string; values: { n: number } };
/** 理由の行を 1 つ作る。text は訳す前の文（{n} つき）、values は差し込む数。 */
export function engineReasonLine(kind: EngineReasonKind, n = 0): EngineReasonLine {
  if (!Object.hasOwn(ENGINE_REASON_TEXTS, kind)) throw Error('理由の種類を確認してください。');
  const count = Number.isSafeInteger(n) && n > 0 ? n : 0;
  return { kind, source: ENGINE_REASON_SOURCE[kind], text: ENGINE_REASON_TEXTS[kind], values: { n: count } };
}
/** 日本語の 1 行（記録と試験に使う）。画面は、text と values を訳して出す。 */
export const engineReasonJa = (line: EngineReasonLine) => line.text.replaceAll('{n}', String(line.values.n));
