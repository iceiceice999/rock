/**
 * 「仕事を作る」の投稿を、出す前に確かめる検査（R-noah-job-create-02、W-noah-job-create-3）。設計: docs/services/noah-create-influencer.md。
 *
 * 検査は 5 つ: (a) AI の表示 (b) 広告・紹介の表示 (c) 似せない・まねない (d) 回数の上限 (e) 個人の情報と、人を悪く言う文。返事にも同じ 5 つを当てる。
 * 出してよいかを決める所は、ここ 1 か所だけ。通信も保存もしない。1 つでも落ちたら ok は false。
 * 1 回だけ作り直し、それでも落ちたら出さずに理由を残すのは、呼ぶ側（本人を待たせない）。
 * 入力が欠けている・型が違う時は、確かめられないので通さない。
 * この検査は、Jev の検収の代わりではない。似ているかどうかは、作る側の申告と前の検査の結果を読むだけで、画像そのものは見ない。
 */
import { detectSensitiveData } from '../toolkits/spider-guard/detector.mjs';
import { noahSnsHasPhone, noahSnsLinksIn } from './noah-sns-core.ts';

export type NoahCreateDraft = {
  /** 投稿ごとの番号（同じ物を 2 回出さない鍵）。 */
  postId: string;
  caption: string;
  /** 画像などの素材。aiGenerated は、AI が作った物か。 */
  media: readonly { kind: 'image' | 'video'; aiGenerated: boolean }[];
  /** AI が作った人物・画像である事の表示を付けたか。 */
  aiLabel: boolean;
  /** 広告・紹介か。 */
  sponsored: boolean;
  /** 広告の表示を付けたか。 */
  adLabel: boolean;
  /** 実在の人に似せていないか・ほかの人の作品をまねていないかの、作る側の申告と、検査の結果。 */
  likeness: { realPerson: boolean; copiedWork: boolean };
};
export type NoahCreateCheckContext = {
  /** その日（本人の 1 日）に、もう出した数と、もう予約してある数。今から確かめる 1 件は入れない。 */
  postedToday: number;
  /** 1 日の上限（候補。SNS の会社の決まりより小さくする）。 */
  dailyPostLimit: number;
};
/** 返事 1 件（コメントか DM）。画像が無いほかは、投稿と同じ物を申告する。 */
export type NoahCreateReplyDraft = Pick<NoahCreateDraft, 'aiLabel' | 'sponsored' | 'adLabel' | 'likeness'> & {
  /** 相手のコメント・DM の番号（同じ物に 2 回返さない鍵）。 */
  replyId: string;
  text: string;
};
/** personal-info と abuse は、どちらも (e)。 */
export type NoahCreateCheckFailure = 'ai-label' | 'ad-label' | 'likeness' | 'rate-limit' | 'personal-info' | 'abuse';
/** invalid は、欠けていた・型が違った項目の名前。ある時だけ付く。 */
export type NoahCreateCheckResult = { ok: true } | { ok: false; failed: NoahCreateCheckFailure[]; invalid?: string[] };

/** 1 日に出す数の既定の上限。候補（SNS の会社の決まりの値は未確認。変えるのは本人）。 */
export const NOAH_CREATE_DAILY_POST_LIMIT = 3;

/** 本文にある、広告・紹介の印。普通の文（「自己PR」「情報を提供します」）には当てない。 */
const AD_MARKS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}_])PR(?=$|[^\p{L}\p{N}_]|です|投稿|案件|を含)|はPR(?:です|投稿|案件|を含)/u,
  /[#【[(]\s*(?:広告|プロモーション|提供|タイアップ|案件|協賛)/u,
  /^\s*(?:広告|プロモーション)\s*(?:$|[:|/])/mu,
  /提供\s*:|(?:商品|製品|サービス)提供|提供(?:を受け|して(?:いただ|頂|もら)|(?:いただ|頂)[いきく])/u,
  /アフィリエイト|タイアップ|スポンサー|企業案件/u,
  /#(?:ad|ads|sponsored|gifted)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])(?:sponsored\s+by|paid\s+partnership|affiliate\s+links?)(?![\p{L}\p{N}_])/iu,
  /(?:^|[/.@])(?:a8\.net|afl\.rakuten\.co\.jp|valuecommerce\.com|moshimo\.com|accesstrade\.net)(?![\w.-])/imu,
  /amazon\.[a-z.]+\/\S*[?&]tag=/iu,
];

/** 本文に、広告・紹介の印があるか。全角・半角の違いと、見えない文字は、そろえてから見る。 */
export function noahCreateLooksSponsored(caption: string): boolean {
  const text = caption.normalize('NFKC').replace(/\p{Cf}/gu, '');
  return AD_MARKS.some((mark) => mark.test(text));
}

/** 郵便番号と、番地まである住所。候補（店の住所も止まる。守る側に倒す）。 */
const ADDRESS = /〒\s*\d{3}-?\d{4}|[都道府県市区町村郡][^\s、。!?]{0,20}?\d+(?:丁目|番地|番\d|-\d+-\d+)/u;
/**
 * 個人の情報（電話・メール・カードの番号・住所・鍵）があるか。電話・メールなどは、今ある部品（Spider の検出と SNS の守り）で見る。
 * 人の名前は、機械では分けられないので見ない。書く側に「ほかの人の名前を書かない」と渡す。
 */
export function noahCreateHasPersonalInfo(caption: string): boolean {
  // 投稿と返事に、こんなに長い文は無い（候補）。調べきれないので、通さない。
  if (caption.length > 10_000) return true;
  const text = caption.normalize('NFKC').replace(/\p{Cf}/gu, '');
  let plain = text;
  // リンクの中の番号は、電話と数えない。
  for (const link of noahSnsLinksIn(text)) plain = plain.split(link).join(' ');
  // (03)1234-5678・090.1234.5678 も、つながった番号として見る。
  const joined = plain.replace(/[()]/gu, '-').replace(/(\d)[.‐‑–—ー−](?=\d)/gu, '$1-').replace(/-{2,}/gu, '-');
  return noahSnsHasPhone(plain) || ADDRESS.test(joined) || detectSensitiveData(joined).length > 0;
}

/**
 * 人を悪く言う言葉。リポジトリに、使える部品が無かったので、ここに小さい守りを置く（仮の決め。言葉の一覧は候補）。
 * ふつうの言葉（バカンス・サブスク・デブリ・パンくず）に当てない形にする。言葉を使わない遠回しの悪口は、ここでは見つけられない。
 */
const ABUSE: readonly RegExp[] = [
  /死ね(?!な|ば|る)|くたばれ|ぶっ殺|殺(?:す[ぞよ]|してやる)|消え(?:ろ|失せろ)/u,
  /馬鹿(?:野郎|者|め|だ|じゃ|な(?:の|ん|人|奴|やつ)|が|ども|$)|ばか(?:やろう|野郎|者|め|だ|じゃ|な(?:の|ん|人|奴|やつ))|バカ(?!ンス|ラ|リャ|ロ)/u,
  /阿呆|アホ(?!ウドリ|ロートル)|あほ(?:か|だ|め|や|な(?:の|ん|人|奴|やつ))/u,
  /(?<![ァ-ヶー])(?:ブス|デブ|ハゲ)(?![ァ-ヶー])|ブサイク|不細工|キモ(?:い|すぎ|オタ)|きもい|(?:人間の|この)(?:クズ|ゴミ)|クズ(?:野郎|め|だ|人間)|ゴミ(?:野郎|人間)/u,
  /うざ(?:い|すぎ)|ウザ(?:い|すぎ)|低能|無能(?:だ|な(?:人|奴|やつ))|キチガイ|気違い|ガイジ|頭(?:が)?おかしい|詐欺師|クソ(?:野郎|ババア|ジジイ|ガキ)|ババア|ジジイ/u,
];
const ABUSE_EN = /(?<![\p{L}\p{N}])(?:idiots?|morons?|imbeciles?|retards?|retarded|scumbags?|bitch(?:es)?|bastards?|assholes?|kill\s+yourself|kys|go\s+die|(?:you(?:'re|\s+are)?|he(?:'s|\s+is)|she(?:'s|\s+is)|they(?:'re|\s+are))\s+(?:so\s+|a\s+|an\s+)?(?:stupid|ugly|dumb|worthless|pathetic|losers?|trash|disgusting))(?![\p{L}\p{N}])/iu;
export function noahCreateLooksAbusive(caption: string): boolean {
  const text = caption.normalize('NFKC').replace(/\p{Cf}/gu, '');
  // 間に空白や記号をはさんだ形（死 ね・バ*カ）も見る。
  const joined = text.replace(/[\s・*_.…-]/gu, '');
  return ABUSE_EN.test(text) || text.split(/[\n。!?]/u).some((line) => ABUSE.some((word) => word.test(line))) || ABUSE.some((word) => word.test(joined));
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const mediaOk = (value: unknown) => Array.isArray(value) && value.length > 0 && Array.from(value as unknown[]).every((item) => {
  const { kind, aiGenerated } = record(item);
  return (kind === 'image' || kind === 'video') && typeof aiGenerated === 'boolean';
});

/** 返事の検査。投稿と同じ 5 つ。context は、その日の返事の数と上限。空の文も通さない。 */
export function checkNoahCreateReply(reply: NoahCreateReplyDraft, context: NoahCreateCheckContext): NoahCreateCheckResult {
  const { replyId, text, ...rest } = record(reply);
  return inspect({ ...rest, postId: replyId, caption: typeof text === 'string' && text.trim() ? text : null }, context, false);
}
/** 投稿の検査。5 つを全部確かめ、落ちた物を全部、いつも同じ順で返す。 */
export function checkNoahCreateDraft(draft: NoahCreateDraft, context: NoahCreateCheckContext): NoahCreateCheckResult {
  return inspect(draft, context, true);
}
function inspect(draft: unknown, context: unknown, withMedia: boolean): NoahCreateCheckResult {
  // 型の外から来た値（保存した JSON・モデルの出力）でも閉じる側に倒すため、型を信じずに読む。
  const d = record(draft), c = record(context), likeness = record(d.likeness);
  const failed = new Set<NoahCreateCheckFailure>();
  const invalid: string[] = [];
  const need = (valid: boolean, name: string, failure: NoahCreateCheckFailure) => {
    if (valid) return;
    invalid.push(name);
    failed.add(failure);
  };

  // (a) 人物そのものが AI なので、素材が AI の物でない投稿でも、表示は要る。
  if (withMedia) need(mediaOk(d.media), 'media', 'ai-label');
  need(typeof d.aiLabel === 'boolean', 'aiLabel', 'ai-label');
  if (d.aiLabel !== true) failed.add('ai-label');

  // (b) 印があるのに広告と申告していない物は、表示が付いていても、申告が合わないので止める。
  need(typeof d.caption === 'string', 'caption', 'ad-label');
  need(typeof d.sponsored === 'boolean', 'sponsored', 'ad-label');
  need(typeof d.adLabel === 'boolean', 'adLabel', 'ad-label');
  if (d.sponsored === true && d.adLabel !== true) failed.add('ad-label');
  if (d.sponsored !== true && typeof d.caption === 'string' && noahCreateLooksSponsored(d.caption)) failed.add('ad-label');

  // (c)
  need(typeof likeness.realPerson === 'boolean', 'likeness.realPerson', 'likeness');
  need(typeof likeness.copiedWork === 'boolean', 'likeness.copiedWork', 'likeness');
  if (likeness.realPerson !== false || likeness.copiedWork !== false) failed.add('likeness');

  // (d) 番号が無い投稿は、同じ物を 2 回数えたかどうかが分からないので、回数の検査で止める。
  need(typeof d.postId === 'string' && d.postId.trim() !== '', 'postId', 'rate-limit');
  need(count(c.postedToday), 'postedToday', 'rate-limit');
  need(count(c.dailyPostLimit), 'dailyPostLimit', 'rate-limit');
  if (count(c.postedToday) && count(c.dailyPostLimit) && c.postedToday >= c.dailyPostLimit) failed.add('rate-limit');

  // (e) 読めない本文は、(b) でもう止めている。
  if (typeof d.caption === 'string') {
    if (noahCreateHasPersonalInfo(d.caption)) failed.add('personal-info');
    if (noahCreateLooksAbusive(d.caption)) failed.add('abuse');
  }

  return failed.size === 0 ? { ok: true } : { ok: false, failed: [...failed], ...(invalid.length ? { invalid } : {}) };
}
