/**
 * 本人が自分で始めて自分で終えた録音の文字から、困りごとの所だけを「Eve への話」の入口へ足す
 * （R-eve-need-resolution-04、W-eve-need-resolution-5）。
 *
 * 決まり:
 *  - 次の 3 つが全部そろった時だけ読む。1 つでも欠ければ 0 件を返す。
 *    1. 「Eve への話」の入口を、本人が開けている。
 *    2. 録音を、本人が自分で始め、自分で終えた（裏の録音・自動で始まった録音・途中で切れた録音は受け取らない）。
 *    3. 「この中の困りごとを Noah に読ませる」を、本人が押した。
 *  - 音は受け取らない。受け取るのは、端末の中で文字にした物だけ。
 *  - 全文は残さない。困りごとの所だけを短く切って残す。切っても半分より多く残る時は、文をやめて言葉だけにする。
 *  - ここは通信も保存も時計もしない。時刻は呼ぶ側が渡す。
 */

import { evePainTerms } from './eve-pain-intake.ts';
import { noahNeedConcepts, noahNeedIsCrisis } from './noah-need-concepts.ts';
import { noahNeedEvents, type NoahNeedEvent, type NoahNeedEventConsent } from './noah-need-sources.ts';
import { noahNeedApplyEvents, type NoahNeedRememberResult, type NoahNeedStoreState } from './noah-need-store.ts';

export type NoahNeedRecording = {
  /** 端末の中で文字にした物。音は渡さない。 */
  text: string;
  /** 本人が自分で始めた。 */
  startedByOwner: boolean;
  /** 本人が自分で終えた。 */
  endedByOwner: boolean;
  /** 「この中の困りごとを Noah に読ませる」を本人が押した。 */
  readPressed: boolean;
  /** 録音が終わった時刻（ミリ秒）。 */
  endedAt: number;
};

/** 1 つの切れ端の長さ（候補）。入口の上限 300 文字より短くする。 */
export const NOAH_NEED_RECORDING_PIECE_CHARS = 80;
/** 1 つの録音から残す切れ端の数（候補）。 */
export const NOAH_NEED_RECORDING_MAX_PIECES = 10;

/** 困っている言い方。話題だけの文（「友達と映画を見た」）は、困りごととして残さない。 */
const TROUBLE = /困(?!らな)|面倒|めんどう|めんどくさ|手間|大変|つらい|つらく|辛い|辛く|しんどい|苦し|忘れ|うっかり|(?:わか|分か)(?:らな|んな)|決(?:まら|められ|めきれ)な|迷(?:う|って)|見つからな|でき(?:な|ず)|出来(?:な|ず)|終わらな|続かな|足りな|間に合わ|時間が(?:な|かか)|不安|心配(?!な[いく]|いらな|しな)|悩|眠れな|痛[いく]|疲れ|高すぎ|損し|延滞|断れな|頼めな|うまくいかな|苦手|いらいら|イライラ|うんざり|助けて|tedious|struggl|frustrat|annoying|can['’]?t|cannot|forg[eo]t|worried|stress/iu;

const flat = (text: string) => text.replace(/\s+/gu, ' ').trim();

/** 文に分け、長い文（句点の無い文字起こしも）は、読点と空白で短く分ける。 */
function pieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/[。!?\n\r]+|\.(?=\s|$)/u)) {
    let piece = '';
    const flush = () => { if (flat(piece)) out.push(flat(piece)); piece = ''; };
    for (const clause of sentence.split(/(?<=[、,\s])/u)) {
      if (piece.length + clause.length > NOAH_NEED_RECORDING_PIECE_CHARS) flush();
      piece += clause;
      while (piece.length > NOAH_NEED_RECORDING_PIECE_CHARS) {
        const rest = piece.slice(NOAH_NEED_RECORDING_PIECE_CHARS);
        piece = piece.slice(0, NOAH_NEED_RECORDING_PIECE_CHARS);
        flush();
        piece = rest;
      }
    }
    flush();
  }
  return out;
}

/** 文の代わりに残す言葉（場面の言葉と、困りごとの言葉）。長い言葉に含まれる短い言葉は落とす。 */
function wordsOnly(piece: string): string {
  const words = [...new Set([...evePainTerms(piece), ...noahNeedConcepts(piece).words])];
  return words.filter((word) => !words.some((other) => other !== word && other.includes(word)))
    .join(' ').slice(0, NOAH_NEED_RECORDING_PIECE_CHARS).trim();
}

/** 録音の文字を「Eve への話」の出来事にする。条件がそろわない時は 0 件。 */
export function noahNeedFromRecording(recording: NoahNeedRecording, consent: NoahNeedEventConsent, now: number): NoahNeedEvent[] {
  if (consent['eve-talk'] !== true) return [];
  if (recording.startedByOwner !== true || recording.endedByOwner !== true || recording.readPressed !== true) return [];
  if (typeof recording.text !== 'string') return [];
  const text = recording.text.normalize('NFKC');
  // 命に関わる言葉のある録音は、ほかの所も困りごとの材料にしない。文字起こしの空白で切れた言葉も見る。
  if (noahNeedIsCrisis(text) || noahNeedIsCrisis(text.replace(/\s+/gu, ''))) return [];
  const whole = flat(text);
  let kept = [...new Set(pieces(text).filter((piece) => TROUBLE.test(piece)))].slice(0, NOAH_NEED_RECORDING_MAX_PIECES);
  if (kept.join('').length * 2 > whole.length) kept = kept.map(wordsOnly);
  return noahNeedEvents(
    kept.filter((piece) => piece && piece !== whole).map((piece) => ({ source: 'eve-talk', text: piece, at: recording.endedAt })),
    { 'eve-talk': true }, now,
  );
}

/** 端末の中の置き場に足す（純粋な計算）。同意は、置き場の今の値で確かめる。noahNeedStoreUpdate の中で使う。 */
export function noahNeedApplyRecording(state: NoahNeedStoreState, recording: NoahNeedRecording, now: number): NoahNeedRememberResult {
  return noahNeedApplyEvents(state, noahNeedFromRecording(recording, state.consent, now), now);
}
