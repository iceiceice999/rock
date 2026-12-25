/**
 * 「仕事を作る」の投稿を、出す前に確かめる検査（R-noah-job-create-02、W-noah-job-create-3）。設計: docs/services/noah-create-influencer.md。
 *
 * 出してよいかを決める所は、ここ 1 か所だけ。通信も保存もしない。1 つでも落ちたら ok は false で、出さずに本人に見せるのは呼ぶ側。
 * 入力が欠けている・型が違う時は、確かめられないので通さない。
 * この検査は、Jev の検収の代わりではない。似ているかどうかは、作る側の申告と前の検査の結果を読むだけで、画像そのものは見ない。
 */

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
export type NoahCreateCheckFailure = 'ai-label' | 'ad-label' | 'likeness' | 'rate-limit';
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

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const mediaOk = (value: unknown) => Array.isArray(value) && value.length > 0 && Array.from(value as unknown[]).every((item) => {
  const { kind, aiGenerated } = record(item);
  return (kind === 'image' || kind === 'video') && typeof aiGenerated === 'boolean';
});

/** 4 つを全部確かめ、落ちた物を全部、いつも同じ順で返す。 */
export function checkNoahCreateDraft(draft: NoahCreateDraft, context: NoahCreateCheckContext): NoahCreateCheckResult {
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
  need(mediaOk(d.media), 'media', 'ai-label');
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

  return failed.size === 0 ? { ok: true } : { ok: false, failed: [...failed], ...(invalid.length ? { invalid } : {}) };
}
