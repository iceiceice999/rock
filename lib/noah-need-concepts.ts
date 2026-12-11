/**
 * 負を細かく読む辞書（task 176。設計は docs/noah/spec-176-need-resolution.md の 3 章）。
 *
 * 1 つの文から、次を読む。どれも「当たった言葉」を根拠として返す（理由の文と、確からしさに使う）。
 *  - 負の種類（9 つ）: 手間 / お金 / 忘れる / わからない / 決められない / 見つからない / 不安 / 体と心 / 人とのこと
 *  - 段階（5 つ）: 気づく → 調べる → 比べる → やる → 続ける
 *  - 分野（18）: 食事・買い物・お金・健康・仕事・開発・勉強・家族・旅行・住まい・仕事探し・美容・趣味・ペット・手続き・菜園・移動・連絡
 *  - 期日（今日・明日・今週…）、急ぎ、気持ちの強さ、繰り返し（毎日・毎週・毎月・毎年）
 *  - 慎重（人に見られたくない）と、命に関わる言葉
 * 部品のカード（英語の説明が多い）の役割（集める・比べる・説明する・作る・知らせる・やる）も、同じ所で読む。
 *
 * 辞書は手で書いた表で、学習も乱数も使わない。意味の近さ（言い方が違っても同じ負とわかる事）は lib/noah-need-embed.ts が受け持ち、
 * ここは「何の負か」を言葉で説明できる形で読む役である。同じ入力なら同じ結果。
 */

export const NOAH_PAIN_KINDS = ['time', 'money', 'forget', 'unknown', 'decide', 'find', 'worry', 'body', 'people'] as const;
export type NoahPainKind = (typeof NOAH_PAIN_KINDS)[number];
export const NOAH_PAIN_KIND_LABEL: Readonly<Record<NoahPainKind, string>> = Object.freeze({
  time: '手間がかかる', money: 'お金がかかる', forget: '忘れる・抜ける', unknown: 'やり方がわからない', decide: '決められない',
  find: '見つからない', worry: '不安', body: '体や心がつらい', people: '人とのことで困る',
});

export const NOAH_PAIN_STAGES = ['notice', 'research', 'compare', 'act', 'keep'] as const;
export type NoahPainStage = (typeof NOAH_PAIN_STAGES)[number];
export const NOAH_PAIN_STAGE_LABEL: Readonly<Record<NoahPainStage, string>> = Object.freeze({
  notice: '気づいた所', research: '調べている所', compare: '比べている所', act: 'やる所', keep: '続けて管理する所',
});

export const NOAH_NEED_DOMAINS = [
  'food', 'shopping', 'money', 'health', 'work', 'dev', 'study', 'family', 'travel', 'housing', 'career', 'beauty', 'hobby', 'pet', 'admin', 'garden', 'transport', 'comms',
] as const;
export type NoahNeedDomain = (typeof NOAH_NEED_DOMAINS)[number];
export const NOAH_NEED_DOMAIN_LABEL: Readonly<Record<NoahNeedDomain, string>> = Object.freeze({
  food: '食事', shopping: '買い物', money: 'お金', health: '健康', work: '仕事', dev: '開発', study: '勉強', family: '家族', travel: '旅行',
  housing: '住まい', career: '仕事探し', beauty: '美容', hobby: '趣味', pet: 'ペット', admin: '手続き', garden: '菜園', transport: '移動', comms: '連絡',
});

export const NOAH_CARD_ROLES = ['gather', 'compare', 'explain', 'make', 'remind', 'act'] as const;
export type NoahCardRole = (typeof NOAH_CARD_ROLES)[number];
export const NOAH_CARD_ROLE_LABEL: Readonly<Record<NoahCardRole, string>> = Object.freeze({
  gather: '集める', compare: '比べる', explain: '説明する', make: '作る', remind: '見張って知らせる', act: '申し込む・送る',
});

export type NoahRecurrence = 'daily' | 'weekly' | 'monthly' | 'yearly';

type Rule<K extends string> = readonly [RegExp, K, number];

// 負の種類。重みは「その言葉だけで、どれだけその種類と言えるか」（1 が強い）。
const KIND_RULES: readonly Rule<NoahPainKind>[] = [
  [/面倒|めんどう|めんどくさ|手間|いちいち|手作業|毎回.{0,6}(作|書|調べ|入力|探)|時間がかか|時間がない|忙しくて|やるのが大変|作るのが大変|自動で|自動化|tedious|time.?consuming|manual(ly)?/iu, 'time', 1],
  [/大変|まとめるの|まとめたい|作るのが|書くのが/u, 'time', 0.5],
  [/節約|固定費|サブスク|高すぎ|高い|安く|安い|お金が|費用|料金|コスト|請求|手数料|延滞|損し|お得|割引|クーポン|ポイント|予算|cost|cheap|discount|coupon|fee|budget|expensive/iu, 'money', 1],
  // 「相場」「値段」は、お金の負というより調べ物の言葉なので、弱く数える。
  [/相場|値段|価格|price/iu, 'money', 0.4],
  [/相場|値段|価格|price/iu, 'find', 0.5],
  [/忘れ|うっかり|抜け|漏れ|期限切れ|買い忘れ|覚えていられない|思い出せ|リマインド|forg[eo]t|remind/iu, 'forget', 1],
  [/わからない|分からない|わかんない|やり方|方法|とは|書き方|使い方|仕組み|教えて|どうやって|どうすれば|どうしたら|初めて|how to|what is|explain/iu, 'unknown', 1],
  [/迷|決まら|決められ|決めきれ|どっち|どれがいい|どれが良い|比較|比べ|違い|おすすめ|オススメ|ランキング|選び方|\bvs\.?\b|which (one|is better)|compare|best/iu, 'decide', 1],
  [/探|見つからない|見つけ|どこで|どこに|近くの|近く|在庫|売って(る|い)|find|search|where to|nearby|look(ing)? for/iu, 'find', 1],
  [/不安|心配|大丈夫|怖い|こわい|焦|悩ん|悩み|気になって|メンタル|ストレス|worr(y|ied)|anxious|scared|stress/iu, 'worry', 1],
  // 「つらい」「しんどい」は気持ちの強さ（EMOTION）として数え、種類には使わない（献立の悩みを体の負と読まないため）。
  [/痛|眠れ|不眠|寝つき|疲れが|疲れて|だる|体調|肩こり|頭痛|腰|風邪|熱が|運動|歩く量|pain|tired|sleep/iu, 'body', 1],
  [/連絡|返信|返事|人間関係|上司|同僚|友達|友人|喧嘩|けんか|気まず|頼めない|断れない|誘|message|reply|relationship/iu, 'people', 1],
];

const STAGE_RULES: readonly Rule<NoahPainStage>[] = [
  [/気になる|とは|なぜ|なんで|最近|かも(しれない)?|what is|why/iu, 'notice', 1],
  [/やり方|方法|調べ|相場|情報|使い方|書き方|仕組み|どうやって|口コミ|評判|探|知りたい|how to|guide|find|search/iu, 'research', 1],
  [/比較|比べ|違い|おすすめ|オススメ|ランキング|どっち|どれがいい|選び方|迷|決まら|決められ|\bvs\.?\b|compare|best|review/iu, 'compare', 1],
  [/申し込|申込|予約|購入|買う|買いたい|注文|登録|手続き|解約|応募|契約|払う|支払|送る|提出|出したい|book|order|buy|apply|cancel|submit/iu, 'act', 1],
  // 「毎週」「毎月」は繰り返し（RECURRENCE）として読み、段階には使わない（「毎週献立が決まらない」は比べている所）。
  [/管理|続け|更新|記録|習慣|忘れない|定期|ルーティン|整理|track|manage|routine/iu, 'keep', 1],
];

const DOMAIN_RULES: readonly Rule<NoahNeedDomain>[] = [
  [/献立|料理|レシピ|食材|夕飯|晩ごはん|ごはん|ご飯|弁当|外食|飲食|レストラン|グルメ|自炊|meal|recipe|food|restaurant|cook/iu, 'food', 1],
  [/買い物|買い忘れ|購入|通販|セール|割引|クーポン|商品|ショッピング|日用品|在庫|coupon|discount|shop|product|deal|store|retail|catalog/iu, 'shopping', 1],
  [/お金|節約|家計|固定費|サブスク|支払|請求|税金|税|確定申告|保険|投資|株|口座|給料|家賃|ローン|budget|tax|invoice|finance|stock|bank|payment/iu, 'money', 1],
  [/健康|病院|薬|睡眠|眠れ|不眠|運動|ダイエット|痛|疲れ|体調|医療|通院|health|medical|sleep|fitness|clinic|drug/iu, 'health', 1],
  [/仕事|会議|議事録|資料|報告|上司|業務|職場|打ち合わせ|プレゼン|work|meeting|report|office|document|slide/iu, 'work', 1],
  [/コード|プログラム|開発|バグ|エラー|github|\bapi\b|デプロイ|サーバー|code|developer|deploy|repository|software/iu, 'dev', 1],
  [/勉強|試験|資格|英語|学習|宿題|授業|受験|単語|study|learn|course|exam|language|lesson/iu, 'study', 1],
  [/子ども|子供|育児|家族|親|介護|学校|保育|赤ちゃん|child|kid|parent|family|baby/iu, 'family', 1],
  [/旅行|ホテル|航空|飛行機|新幹線|観光|旅|宿|travel|hotel|flight|trip|tour/iu, 'travel', 1],
  [/引っ越し|不動産|賃貸|家賃|物件|部屋探し|住宅|マンション|real estate|property|rent|apartment|housing/iu, 'housing', 1],
  [/求人|転職|就職|仕事探し|履歴書|職務経歴|面接|採用|job|career|hiring|resume|recruit/iu, 'career', 1],
  [/コスメ|スキンケア|美容|化粧|ヘアケア|髪|ネイル|beauty|skincare|cosmetic|haircare/iu, 'beauty', 1],
  [/趣味|ゲーム|映画|音楽|推し|ライブ|アニメ|漫画|読書|game|movie|music|anime|concert/iu, 'hobby', 1],
  [/猫|犬|ペット|動物病院|\bpets?\b|\bcats?\b|\bdogs?\b/iu, 'pet', 1],
  [/手続き|役所|申請|書類|届け出|届出|免許|パスポート|ビザ|マイナンバー|government|permit|license|visa/iu, 'admin', 1],
  [/菜園|植物|栽培|育て方|農業|農家|作物|トウモロコシ|野菜を育|garden|plant|farm|crop/iu, 'garden', 1],
  [/電車|鉄道|バス|乗換|乗り換え|駐車|運転|渋滞|train|transit|railway|parking|traffic/iu, 'transport', 1],
  [/連絡|返信|LINE|メッセージ|メール|SNS|投稿|インスタ|message|email|mail|social|post/iu, 'comms', 0.6],
];

const CARD_ROLE_RULES: readonly Rule<NoahCardRole>[] = [
  [/search|find|list|get|fetch|lookup|look up|browse|query|retrieve|catalog|statistic|data|price|live|探|検索|調べ|一覧/iu, 'gather', 1],
  [/compare|rank|score|rating|review|best|recommend|比較|おすすめ|選/iu, 'compare', 1],
  [/explain|guide|how to|tutorial|learn|teach|answer|faq|advice|説明|教え|助言/iu, 'explain', 1],
  [/generate|create|write|draft|summar|convert|translate|plan|build|format|make|作|まとめ|翻訳|変換/iu, 'make', 1],
  [/remind|alert|notify|schedule|calendar|deadline|track|monitor|watch|知らせ|通知|予定|期限|見張/iu, 'remind', 1],
  [/book|order|buy|purchase|apply|submit|send|post|register|pay|予約|購入|申込|送信|支払/iu, 'act', 1],
];

/** 命に関わる言葉（lib/noah-wish.ts の crisis と同じ言葉）。 */
const CRISIS = /死にたい|しにたい|消えたい|きえたい|自殺|じさつ|いなくなりたい|生きるのが(?:つらい|辛い|しんどい)|生きていたくない|自傷|リスカ/u;
/** 人に見られたくない言葉。 */
const SENSITIVE = /病|症|薬|痛|診|医|妊|生理|メンタル|うつ|鬱|不眠|眠れ|死|自殺|借金|ローン|返済|滞納|債務|破産|給料|年収|貯金|離婚|浮気|別れ|DV|虐待|いじめ|性|宗教|政治|障害|介護|葬|遺産|相続|逮捕|裁判|弁護士|depress|anxiety|debt|loan|divorce|pregnan|therapy|lawsuit/iu;

const clean = (text: string) => String(text ?? '').normalize('NFKC');
export const noahNeedIsCrisis = (text: string) => CRISIS.test(clean(text));
export const noahNeedIsSensitive = (text: string) => SENSITIVE.test(clean(text));

/** 急ぎと期日の言葉。days は「今から何日以内」の目安。 */
const DUE_RULES: readonly (readonly [RegExp, number])[] = [
  [/今日中|今日まで|本日中|今すぐ|至急|大至急|asap|today/iu, 0], [/明日まで|明日中|明日|tomorrow/iu, 1], [/明後日|あさって/u, 2],
  [/今週中|今週まで|週末まで|this week/iu, 5], [/来週|next week/iu, 9], [/今月中|今月まで|月末まで|this month/iu, 20],
];
const URGENT = /急ぎ|急いで|至急|締め切り|締切|〆切|期限|間に合わ|deadline|urgent/iu;
const EMOTION = /最悪|ほんとに|本当に|もう嫌|もういや|イライラ|いらいら|つらい|つらく|辛い|しんどい|ひどく|疲れた|限界|ひどい|困って|助けて|無理|うんざり|[!！]{1,}|ugh|hate|frustrat/giu;
const RECURRENCE: readonly (readonly [RegExp, NoahRecurrence])[] = [
  [/毎日|毎朝|毎晩|毎夜|日課|daily|every ?day/iu, 'daily'], [/毎週|週に\d*回|週一|毎週末|weekly|every ?week/iu, 'weekly'],
  [/毎月|月に\d*回|月一|月末|給料日|monthly|every ?month/iu, 'monthly'], [/毎年|年に\d*回|年一|確定申告|年末調整|更新時期|yearly|annual/iu, 'yearly'],
];

export type NoahNeedConcepts = {
  /** 種類ごとの点（当たった重みの合計）。0 は当たり無し。 */
  kinds: Partial<Record<NoahPainKind, number>>;
  stages: Partial<Record<NoahPainStage, number>>;
  domains: Partial<Record<NoahNeedDomain, number>>;
  /** 当たった言葉（理由と根拠に使う。重複なし、出た順）。 */
  words: string[];
  /** 期日の目安（今から何日以内）。言葉が無ければ null。 */
  dueInDays: number | null;
  /** 急ぎの言葉があるか。 */
  urgent: boolean;
  /** 気持ちの強さ（0〜1。強い言葉と「！」の数から）。 */
  emotion: number;
  recurrence: NoahRecurrence | null;
  sensitive: boolean;
  crisis: boolean;
};

function score<K extends string>(text: string, rules: readonly Rule<K>[], words: string[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const [pattern, key, weight] of rules) {
    const found = pattern.exec(text);
    if (!found) continue;
    out[key] = Math.max(out[key] ?? 0, weight);
    const word = found[0].trim();
    if (word && !words.includes(word)) words.push(word);
  }
  return out;
}

/** 1 つの文から、負を読む。 */
export function noahNeedConcepts(raw: string): NoahNeedConcepts {
  const text = clean(raw).slice(0, 600);
  const words: string[] = [];
  const kinds = score(text, KIND_RULES, words);
  const stages = score(text, STAGE_RULES, words);
  const domains = score(text, DOMAIN_RULES, []);
  let dueInDays: number | null = null;
  for (const [pattern, days] of DUE_RULES) if (pattern.test(text)) { dueInDays = days; break; }
  const emotionHits = text.match(EMOTION)?.length ?? 0;
  let recurrence: NoahRecurrence | null = null;
  for (const [pattern, value] of RECURRENCE) if (pattern.test(text)) { recurrence = value; break; }
  return {
    kinds, stages, domains, words, dueInDays, urgent: URGENT.test(text) || dueInDays !== null && dueInDays <= 1,
    emotion: Math.min(1, emotionHits / 3), recurrence, sensitive: SENSITIVE.test(text), crisis: CRISIS.test(text),
  };
}

/** 部品のカードの役割を、道具の名前と説明と困りごとの文から読む。どれにも当たらなければ「集める」とみなす（読み取りだけの道具が多いため）。 */
export function noahCardRoles(card: { tool: string; description?: string | null; pain?: string | null; readOnly?: boolean }): NoahCardRole[] {
  const text = clean(`${card.tool.replace(/[_-]+/gu, ' ')} ${card.description ?? ''} ${card.pain ?? ''}`).slice(0, 800);
  const found = score(text, CARD_ROLE_RULES, []);
  // 読み取りだけの道具は、申し込み・送信をしない（説明に book などの言葉があっても「やる」役にしない）。
  if (card.readOnly) delete found.act;
  const roles = NOAH_CARD_ROLES.filter((role) => (found[role] ?? 0) > 0);
  return roles.length ? roles : ['gather'];
}

/** 点の一番大きい鍵（同点は表の後ろ、つまり進んだ段階を選ぶ時は latest を真にする）。無ければ null。 */
export function noahTopKey<K extends string>(scores: Partial<Record<K, number>>, order: readonly K[], latest = false): K | null {
  let best: K | null = null;
  for (const key of order) {
    const value = scores[key] ?? 0;
    if (value <= 0) continue;
    if (best === null || value > (scores[best] ?? 0) || (latest && value === (scores[best] ?? 0))) best = key;
  }
  return best;
}

// ---------------------------------------------------------------------------
// 地域（部品のカードには UAE・米国・ドイツなど、特定の国の人向けの道具が多い。日本にいる人へ、頼まれていない海外の道具を勧めないため）
// ---------------------------------------------------------------------------

const REGION_RULES: readonly (readonly [RegExp, string])[] = [
  [/日本|国内|japan|東京|大阪/iu, 'jp'], [/\bUAE\b|ドバイ|dubai|アブダビ|abu dhabi|united arab emirates|emirates/iu, 'ae'], [/米国|アメリカ|\bU\.?S\.?A?\b|united states|\bUS\b/iu, 'us'],
  [/英国|イギリス|\bUK\b|united kingdom|england|ロンドン/iu, 'gb'], [/ドイツ|german|deutsch/iu, 'de'], [/イタリア|ital/iu, 'it'], [/スイス|リヒテンシュタイン|swiss|switzerland/iu, 'ch'],
  [/ポーランド|\bpoland\b|\bpolish\b/iu, 'pl'], [/リトアニア|lithuania/iu, 'lt'], [/インド|india/iu, 'in'], [/韓国|korea/iu, 'kr'], [/ブラジル|brazil/iu, 'br'],
  [/ベトナム|vietnam/iu, 'vn'], [/オーストラリア|ゴールドコースト|ブリスベン|australia/iu, 'au'], [/ケニア|ナイジェリア|アフリカ|kenya|nigeria|africa/iu, 'africa'],
  [/アンドラ|andorra/iu, 'ad'], [/カナダ|canada/iu, 'ca'], [/プラハ|チェコ|prague|czech/iu, 'cz'], [/EU|欧州|ヨーロッパ|europe/u, 'eu'],
  // 2026-12-11（仕様書 250 の 3.3）。ケニアとナイジェリアは、上の africa が拾うので足さない。
  [/スウェーデン|sweden|swedish/iu, 'se'], [/トルコ|\bturkey\b|\btürkiye\b|\bturkiye\b/iu, 'tr'], [/スペイン(?!語)|\bspain\b|españa/iu, 'es'], [/メキシコ|\bmexico\b|méxico/iu, 'mx'],
  [/\bchina\b|中国/u, 'cn'], [/\bfrance\b|フランス/iu, 'fr'], [/\bnetherlands\b|オランダ/iu, 'nl'],
  [/\bsingapore\b|シンガポール/iu, 'sg'], [/\bindonesia\b|インドネシア/iu, 'id'], [/\bthai(?:land)?\b|タイ/iu, 'th'],
  [/\bphilippines?\b|フィリピン/iu, 'ph'], [/\btaiwan\b|台湾/iu, 'tw'], [/\bhong kong\b|香港/iu, 'hk'],
];
export const NOAH_REGION_LABEL: Readonly<Record<string, string>> = Object.freeze({
  jp: '日本', ae: 'UAE', us: '米国', gb: '英国', de: 'ドイツ', it: 'イタリア', ch: 'スイス', pl: 'ポーランド', lt: 'リトアニア', in: 'インド', kr: '韓国',
  br: 'ブラジル', vn: 'ベトナム', au: 'オーストラリア', africa: 'アフリカ', ad: 'アンドラ', ca: 'カナダ', cz: 'チェコ', eu: 'EU',
  se: 'スウェーデン', tr: 'トルコ', es: 'スペイン', mx: 'メキシコ', cn: '中国', fr: 'フランス', nl: 'オランダ',
  sg: 'シンガポール', id: 'インドネシア', th: 'タイ', ph: 'フィリピン', tw: '台湾', hk: '香港',
});

/** 文に出てくる地域（国の印）。無ければ空。 */
export function noahRegions(raw: string): string[] {
  const text = clean(raw);
  return REGION_RULES.filter(([pattern]) => pattern.test(text)).map(([, region]) => region);
}

// ---------------------------------------------------------------------------
// 言葉（部品のカードには、スペイン語など 1 つの言葉だけに向けた道具がある。日本語の人へ、読めない言葉の道具を勧めないため。仕様書 250 の 3.3）
// ---------------------------------------------------------------------------

/** 言葉の名前を書いた印。カードの困りごと・名前・説明から拾う。英語の言葉の名前は、語の境目で見る（「Germany」を「German」と読まない）。 */
const LANGUAGE_NAME_RULES: readonly (readonly [RegExp, string])[] = [
  [/日本語|\bjapanese\b/iu, 'ja'], [/英語|\benglish\b/iu, 'en'], [/スペイン語|\bspanish\b|español|espanol/iu, 'es'],
  [/ポルトガル語|\bportuguese\b|português|portugues/iu, 'pt'], [/中国語|\bchinese\b/iu, 'zh'], [/韓国語/u, 'ko'],
  [/フランス語|\bfrench\b/iu, 'fr'], [/ドイツ語|\bgerman\b/iu, 'de'],
];
/**
 * 道具の名前と入れる物の名前に出る、その言葉の語（決まった短い表。試験で守る）。文を _ - . 空白と camelCase で語に分けて、語ごとに引く。
 * スペイン語とポルトガル語で同じ語（texto など）は、両方に入れる。どちらにしても、日本語と英語の人には読めない道具なので。
 */
const LANGUAGE_WORDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  texto: ['es', 'pt'], mensaje: ['es'], comprobar: ['es'], consulta: ['es', 'pt'], buscar: ['es', 'pt'], verificar: ['es', 'pt'],
  mensagem: ['pt'], pesquisa: ['pt'], pesquisar: ['pt'], consultar: ['es', 'pt'],
});

/** 文を語に分ける（comprobar_mensaje → comprobar, mensaje。checkDomain → check, domain）。 */
const nameWords = (name: string) => clean(name).replace(/([a-z])([A-Z])/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * 部品のカードが向いている言葉（ja・en・es・pt・zh・ko・fr・de）。印が無ければ空（どの言葉の人にも出してよい）。
 * raw は、カードの困りごと・名前・説明・道具の名前・入れる物の名前をつないだ文。言葉の名前（「スペイン語」「Spanish」）と、語の表（texto など）で拾う。
 */
export function noahCardLanguages(raw: string): string[] {
  const text = clean(raw);
  const found = new Set(LANGUAGE_NAME_RULES.filter(([pattern]) => pattern.test(text)).map(([, language]) => language));
  for (const word of nameWords(text)) for (const language of LANGUAGE_WORDS[word] ?? []) found.add(language);
  return [...found];
}
