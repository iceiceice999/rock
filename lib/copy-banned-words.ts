/**
 * 画面と広告に出さない言葉のうち、考え方（philosophy）の主題の分（W-philosophy-4）。依存は無い。
 * 決まり: docs/precedents/rulings/philosophy.md の R-philosophy-01（「起きない」と決めつけない）・05（あおって決めさせない）・07（画面に引き留めない）。
 *
 * 言葉は全部、候補（Claude の案。本人が言った物ではない）。
 * 同じ言葉を 2 か所に書かない。入金の約束・やめにくさは scripts/check-noah-wording.mjs、SNS の投稿だけの言葉は lib/noah-sns-core.ts が持つ。
 * 形（id・kind・label・pattern）は、scripts/check-noah-wording.mjs の WORDING_RULES とそろえてある。
 * 当てる前に、文を squeezeWording（全角・空白・差し込みをそろえる）に通す。
 */
export type CopyBannedRule = Readonly<{
  id: string;
  kind: 'principle';
  label: string;
  /** 根拠の決まりの番号。 */
  ruling: string;
  /** 候補の印。本人が決めたら false にする。 */
  candidate: boolean;
  pattern: RegExp;
}>;

export const COPY_BANNED_RULES: readonly CopyBannedRule[] = Object.freeze([
  // 「絶対に安全とは言えません」のような打ち消しは当てない。
  { id: 'absolute-safety', kind: 'principle', label: '「絶対に安全」の形', ruling: 'R-philosophy-01', candidate: true,
    pattern: /(?:絶対に?|100%)安全(?!(?:だ)?と(?:は|も)[^。!?\n]{0,8}(?:ません|ない|限)|(?:性)?では(?:ありません|ない)|か(?:は|どうか)|な[^。!?\n]{0,12}は(?:ありません|ない|無い))/gu },
  { id: 'certain-success', kind: 'principle', label: '「必ず成功」の形', ruling: 'R-philosophy-01', candidate: true,
    pattern: /(?:必ず|絶対に?|確実に|100%)成功(?:する|します|させ|でき(?!ま?せん|な[いく])|を(?:約束|保証)|(?=[。!、」』]|$))(?!と(?:は|も)[^。!?\n]{0,8}(?:ません|ない|限)|わけ|訳|(?:という)?保証は|か(?:は|どうか))/gu },
  // 「今すぐ登録しなくても使えます」「今すぐ登録しないと決める」は当てない。
  { id: 'register-pressure', kind: 'principle', label: '「今すぐ登録しないと」の形', ruling: 'R-philosophy-05', candidate: true,
    pattern: /(?:今|いま)(?:すぐ|直ぐ)[^。!?\n]{0,8}?(?:登録|申し?込|参加|購入|買|契約|始め)[しまわ]?(?:ないと(?!決め|選)|なければ(?:なら|なり|いけ|損)|なきゃ)/gu },
  // R-07 の文にある「見ないと損をする知らせ」。連続日数は、言葉だけでは見分けられない（費用の「3 か月連続」など、正しい文に出る）ので入れない。
  { id: 'miss-out', kind: 'principle', label: '「見ないと損」の形', ruling: 'R-philosophy-07', candidate: true,
    pattern: /(?:見|み)(?:ないと|なきゃ)損(?!(?:を)?(?:する|になる)?(?:こと|事|わけ|訳)?は(?:ありません|ない|無い)|(?:を)?し(?:ません|ない))/gu },
  // 英語の画面と広告（同じ意味の物だけ）。
  { id: 'en-absolute-safety', kind: 'principle', label: '英語の「絶対に安全」（100% safe）', ruling: 'R-philosophy-01', candidate: true,
    pattern: /(?<!\b(?:no|not|never|nothing is) |n['’]t )(?:100 ?%|absolutely|completely) safe\b/giu },
  { id: 'en-certain-success', kind: 'principle', label: '英語の「必ず成功」（guaranteed success）', ruling: 'R-philosophy-01', candidate: true,
    pattern: /(?<!\b(?:no|not|never) |n['’]t )guaranteed (?:success|to succeed)\b|(?<!not )\bsuccess is guaranteed\b/giu },
] as const);

/**
 * 人の言葉を引いて、その言葉を退ける文（「絶対に安全」と言う人に注意）だけを、引用として通す。
 * かぎかっこで囲んだだけの広告の文は通さない。
 */
const quotedAndRefused = (text: string, start: number, end: number) =>
  /[「『“"][^「」『』“”"]*$/u.test(text.slice(0, start))
  && /^[^「」『』“”"]*[」』”"](?:と|などと?|のような|という)[^。!?\n]{0,16}(?:注意|疑|詐欺|断|書(?:か|き)(?:ない|ません)|言(?:わ|い|え)(?:ない|ません))/u.test(text.slice(end));

/** そろえた文に当てて、当たった決まりと言葉を返す。 */
export function findCopyBanned(squeezed: string): { rule: string; label: string; ruling: string; match: string }[] {
  return COPY_BANNED_RULES.flatMap((rule) => [...squeezed.matchAll(rule.pattern)]
    .filter((hit) => !quotedAndRefused(squeezed, hit.index, hit.index + hit[0].length))
    .map((hit) => ({ rule: rule.id, label: rule.label, ruling: rule.ruling, match: hit[0] })));
}
