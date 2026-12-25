/**
 * 「お金」の負のうち、稼ぎたい向きの物を見分ける（W-eve-need-resolution-7）。
 *
 * 稼ぎたい向きの負には、合う Agent を並べる代わりに、「稼ぎたいの一言」の入口を 1 つ目に出す。
 * 入口は、Eve の相談へ一言を渡すだけ。押すまで、何も渡さない。金額と約束は、書かない。
 *
 * 負の種類（NoahPainKind）は「お金がかかる」向きの言葉で決まり、「稼ぎたい」「副業」は種類が付かない（null か unknown になる）。
 * だから種類では絞らず、本人が話した・調べた文の言葉で決める。学習も乱数も通信も使わない。同じ入力なら同じ結果。
 */

import { noahNeedFrameEligible, type NoahNeedFrame } from './noah-need-frame.ts';
import { NOAH_NEED_SOURCE_INFO, type NoahNeedEvent } from './noah-need-sources.ts';

/** Eve の相談へ渡す一言。lib/noah-wish.ts の noahIsEarnPhrase に当たる言葉にする（試験で守る）。 */
export const NOAH_NEED_EARN_PHRASE = '稼ぎたい';

/** 稼ぎたい向きの言葉。「副業」だけ・「お金」だけでは当てない。 */
const EARN = /(?:稼ぎ|かせぎ)たい|稼ぎ方|稼ぐ(?:方法|には)|副業[をが]?(?:したい|(?:始|はじ)めたい|探したい)|収入[をが]?(?:もっと)?(?:増やしたい|ふやしたい|(?:欲|ほ)しい)|お金[がを]?(?:もっと)?(?:欲しい|ほしい)|お金[がも]?(?:足りない|たりない|ない)/u;
/** 稼ぐ向きでない言葉。減らす・払う・比べる・税・断る・打ち消し・人の言葉の引用。1 つでもあれば、今までどおり Agent を並べる。 */
const OTHER = /節約|減ら|へらし|安く|安い|高い|高すぎ|固定費|サブスク|解約|払|請求|手数料|割引|クーポン|比べ|比較|税|確定申告|断|(?:わけ|訳|の)(?:では|じゃ)ない|たいとは|人向け|広告|勧誘|詐欺|(?:と|って)(?:言|いう|いわ|話|聞)/u;

export type NoahNeedMoneyLean = 'earn' | 'other' | null;

/** 1 つの文の向き。word は、理由に引く当たった言葉。 */
export function noahNeedMoneyLean(raw: string): { lean: NoahNeedMoneyLean; word: string | null } {
  const text = raw.normalize('NFKC');
  if (OTHER.test(text)) return { lean: 'other', word: null };
  const found = EARN.exec(text);
  return found ? { lean: 'earn', word: found[0] } : { lean: null, word: null };
}

export type NoahNeedEarnOffer = {
  frameId: string;
  /** 入口に出す理由（出した道の全部に、理由の文を付ける）。 */
  reason: string;
  /** 押した時に、Eve の相談へ渡す一言。本人の元の文は渡さない。 */
  phrase: string;
};

/**
 * 稼ぎたい向きの流れなら、入口を返す。違えば null（今までどおり Agent を並べる）。
 * 見るのは、本人が話した・調べた文だけ（届いたメールの件名や、見た頁の題名では決めない）。向きが読める一番新しい文で決める。
 * 慎重な流れ（借金・給料など）は、入口にしない。言葉を画面に出さない今の決まりのまま、今までの道を出す。
 */
export function noahNeedEarnOffer(frame: NoahNeedFrame, events: readonly NoahNeedEvent[]): NoahNeedEarnOffer | null {
  if (frame.sensitive || !noahNeedFrameEligible(frame)) return null;
  const spoken = frame.events.map((index) => events[index])
    .filter((event) => ['told', 'searched'].includes(NOAH_NEED_SOURCE_INFO[event.source].voice))
    .sort((a, b) => b.at - a.at);
  for (const event of spoken) {
    const { lean, word } = noahNeedMoneyLean(event.text);
    if (lean === 'other') return null;
    if (lean === 'earn') return {
      frameId: frame.id,
      reason: `「${word}」が${NOAH_NEED_SOURCE_INFO[event.source].label}に出ていて、稼ぎたい、と読みました。Eve に一言で頼めます。`,
      phrase: NOAH_NEED_EARN_PHRASE,
    };
  }
  return null;
}
