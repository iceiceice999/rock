/**
 * 願いの読み方（docs/services/noah-wish.md の 2 章）。通信も保存もしない関数だけ。
 *
 * 本人の指示（2026-12-04）「自分が欲しいものどうやって取れる？」「いちいち調べんでも、欲しいもの出てくる。考えるだけで、話すだけで」。
 * これまでの Noah は、Agent の棚から探す形だった。棚の言葉は作り手の言葉（英語の道具の名前）で、暮らしの言葉では当たらない
 * （2026-12-04 の本番：「献立」は 0 件、「レシピ」で最初に出るのは、モデルの料金の一覧）。
 * ここでは、単位を Agent から「願い」に変える。本人の言葉を願いの型に当て、その願いに答えられる係を、答えの近い順に並べて返す。
 *
 * 係は 5 種類（近い順）:
 * 1. instant … その場で答える小さな Agent（lib/noah-wish-instant.ts）。通信しない。
 * 2. door    … 外の公式のサービスを、本人の言葉を入れた形で開く（地図・検索・動画・買い物・翻訳）。押すまで何も送らない。
 * 3. shelf   … 棚の Agent を探す（GET /api/noah/discover）。仕事・学びのように、棚に品物がある願いだけ。
 * 4. eve     … どれも無い時に、Eve に作ってもらう。
 * 5. earn    … 「稼ぎたい」の時だけ（noahIsEarnPhrase）。本人の登録情報でできる稼ぎ方（GET /api/eve/earn）。設定 EVE_EARN_PHRASE が開いている時だけ、1 つ目に来る。
 *
 * 学習も乱数も使わない。同じ言葉と同じ時刻なら、同じ並びを返す（Noah の並びの決まりと同じ）。
 */

import { noahChecklistSkill, noahNamedSkill } from './noah-skill-fit.ts';
import { noahInstant, type NoahInstantId } from './noah-wish-instant.ts';
import { noahFindNumber, noahWishChoices } from './noah-wish-text.ts';

/** 入口の 3 段（2026-11-21 の決定）。暮らし・教育・稼ぐ（仕事を省く）。 */
export type NoahWishShelf = 'life' | 'learn' | 'work';
export const NOAH_DOOR_IDS = ['map', 'route', 'search', 'video', 'shop', 'market', 'wiki', 'translate', 'care'] as const;
export type NoahDoorId = typeof NOAH_DOOR_IDS[number];

export type NoahHelper =
  | { kind: 'instant'; id: NoahInstantId }
  | { kind: 'door'; id: NoahDoorId; query: string; href: string }
  | { kind: 'shelf'; query: string }
  | { kind: 'deck' }
  | { kind: 'earn' }
  | { kind: 'eve' };

export type NoahWishReading = {
  /** 本人の言葉（前後の空白だけ取った物）。 */
  text: string;
  /** 当たった願いの型。無ければ null。 */
  need: string | null;
  shelf: NoahWishShelf | null;
  /** 言い返し。Noah がこれから何をするかを、1 文で言う。 */
  say: string;
  /** 名乗り出た係。答えの近い順。0 個の事は無い（言葉が空の時を除く）。 */
  helpers: NoahHelper[];
  /** 画面に添える注意（体調・つらい気持ちの時）。 */
  note?: string;
  /** その場の答えも、外の公式の入口も無い（＝まだ係がいない）。「作ってほしい物」に入れる。 */
  unmet: boolean;
  /** とっておくだけの願い（「覚えておいて」）。 */
  keep: boolean;
};

/** 係の数の上限（有限の棚。docs/noah/wish-design-20261204.md の 6 章）。その場の答え・外の入口・棚・Eve を合わせて 7 つまで。 */
export const NOAH_WISH_HELPER_LIMIT = 7;

const encode = encodeURIComponent;
/** 外の入口の作り方。どれも公式の検索の頁で、紹介料の印は付けない。本人が押すまで、言葉は外へ出ない。 */
export const NOAH_DOORS: Record<NoahDoorId, { name: string; site: string; href: (query: string) => string }> = {
  map: { name: 'ちず', site: 'Google マップ', href: (query) => `https://www.google.com/maps/search/?api=1&query=${encode(query)}` },
  route: { name: 'みちあんない', site: 'Google マップ', href: (query) => `https://www.google.com/maps/dir/?api=1&destination=${encode(query)}` },
  search: { name: 'しらべる', site: 'Google 検索', href: (query) => `https://www.google.com/search?q=${encode(query)}` },
  video: { name: 'どうが', site: 'YouTube', href: (query) => `https://www.youtube.com/results?search_query=${encode(query)}` },
  shop: { name: 'かいもの', site: 'Amazon', href: (query) => `https://www.amazon.co.jp/s?k=${encode(query)}` },
  market: { name: 'いちば', site: '楽天市場', href: (query) => `https://search.rakuten.co.jp/search/mall/${encode(query)}/` },
  wiki: { name: 'じてん', site: 'Wikipedia', href: (query) => `https://ja.wikipedia.org/w/index.php?search=${encode(query)}` },
  translate: { name: 'ほんやく', site: 'Google 翻訳', href: (query) => `https://translate.google.com/?sl=auto&tl=en&text=${encode(query)}&op=translate` },
  // 厚生労働省「まもろうよ こころ」。電話・SNS の相談窓口の公式の一覧。
  care: { name: 'そうだん', site: '厚生労働省 まもろうよ こころ', href: () => 'https://www.mhlw.go.jp/mamorouyokokoro/' },
};

const door = (id: NoahDoorId, query: string, href = NOAH_DOORS[id].href(query)): NoahHelper => ({ kind: 'door', id, query, href });

const LEAD = /^(?:えっと|えーと|あのー?|ねえ|ねぇ|なんか|何か|なにか|ちょっと|そろそろ|今日は?|きょうは?|今から|今すぐ|いますぐ|今|いま|誰か|だれか)[、,\s]*/u;
const TAIL = new RegExp(`(?:(?:が|を|に|へ|で|は|も|って)?(?:${[
  '欲しい(?:な|です|んだけど)?', 'ほしい(?:な|です|んだけど)?', '買いたい(?:な|です|んだけど)?', 'かいたい', '買おうかな', '注文したい',
  '探して(?:る|いる|ます|ほしい|ください)?', '探したい', 'さがして(?:る|ほしい)?', '見たい(?:な|です)?', '観たい(?:な|です)?', '聞きたい(?:な|です)?', '聴きたい(?:な|です)?',
  '食べたい(?:な|です|んだけど)?', 'たべたい(?:な)?', '飲みたい(?:な)?', '行きたい(?:な|です|んだけど)?', 'いきたい(?:な)?', '知りたい(?:な|です)?', '教えて(?:ください|ほしい)?',
  '調べて(?:ください|ほしい)?', 'しらべて', 'ください', 'ちょうだい', 'お願い(?:します)?', 'ありますか', 'どこ(?:にある|で買える|で売ってる)?', 'したい(?:な|です)?',
  'とは', 'って何', 'ってなに', 'の意味', 'を?開いて', 'を?出して', 'を?見せて', 'を?流して', 'を?かけて',
].join('|')})|[。.!！?？\\s]+)$`, 'u');

/** 願いの言葉から、欲しい物の名前を取り出す（「ワイヤレスイヤホンが欲しいな」→ ワイヤレスイヤホン）。 */
export function noahWishObject(raw: string): string {
  let text = raw.normalize('NFKC').trim();
  for (let turn = 0; turn < 4; turn++) {
    const next = text.replace(LEAD, '').replace(TAIL, '').trim();
    if (next === text) break;
    text = next;
  }
  return text.replace(/(?:が|を|に|へ|で|は)$/u, '').trim().slice(0, 80);
}

const NEAR = /(?:この|ここの)?(?:近く|ちかく|辺|へん|あたり|近所|周辺|最寄り|もより)(?:の|に|で|にある)?/gu;
const stripNear = (text: string) => text.replace(NEAR, '').trim();

type Context = { text: string; low: string; now: Date; object: string };
type Need = {
  id: string; shelf: NoahWishShelf; say: string | ((context: Context) => string); words: RegExp;
  /** 当たり方の重み。形の決まった願い（わりかん・タイマー）は、広い言葉（食べたい・欲しい）より先にする。 */
  weight?: number;
  /** 言葉が当たった時に足す点（形からも分かる時）。0 より小さい時は、この型を外す。 */
  boost?: (context: Context) => number;
  /** 言葉が当たらなくても、形だけで当たる時の点（「1万2千円を4人で」は、わりかんと言わなくても割り勘）。 */
  shape?: (context: Context) => number;
  instant?: NoahInstantId[];
  /** 係の並び。無い時は、instant → shelfQuery → Eve。 */
  helpers?: (context: Context) => NoahHelper[];
  shelfQuery?: string;
  note?: string;
};

const ABSTRACT = /^(?:時間|お金|おかね|金|彼女|彼氏|恋人|友達|友だち|ともだち|休み|自由|やる気|元気|癒し|いやし|睡眠|愛|幸せ|しあわせ|仕事|才能|自信|勇気|運|体力|集中力|お客さん|フォロワー|売上|収入)$/u;
const GENERIC_FOOD = /^(?:.*(?:もの|物)|何か|なにか|なんか|ごはん|ご飯|お昼|昼ごはん|ランチ|夜ごはん|晩ごはん|夕飯|朝ごはん|おやつ|スイーツ|デザート|がっつり|さっぱり|あっさり)?$/u;
/** 食べ物の名前を言ったか（「カレー」）。向きだけ（「甘い物」「なんか」）や、お腹の話の時は空。 */
const namedFood = (object: string) => {
  const food = object.replace(/(?:が|を|も)$/u, '');
  return food && !GENERIC_FOOD.test(food) && !/食べ|たべ|お腹|おなか|腹|小腹|何|なに/u.test(food) ? food : '';
};
const LANGUAGES: [RegExp, string][] = [
  [/英語|英訳|english/u, 'en'], [/中国語/u, 'zh-CN'], [/韓国語/u, 'ko'], [/スペイン語/u, 'es'], [/フランス語/u, 'fr'], [/ドイツ語/u, 'de'], [/日本語|和訳/u, 'ja'],
];

/** 願いの型。上から順に読むが、選ぶのは点の高い型（重み × 当たった言葉の長さ）。 */
const NEEDS: Need[] = [
  {
    id: 'crisis', shelf: 'life', weight: 9, say: '話してくれて、ありがとうございます。ひとりで抱えないでください。',
    words: /死にたい|しにたい|消えたい|きえたい|自殺|じさつ|いなくなりたい|生きるのが(?:つらい|辛い|しんどい)|生きていたくない/u,
    helpers: () => [door('care', '相談できる窓口')],
    note: '今すぐ命の危険がある時は、119 か 110 へ電話してください。相談できる窓口の公式の一覧を開けます。',
  },
  {
    id: 'split', shelf: 'life', weight: 5, say: '割り勘を計算します。', instant: ['split'],
    words: /割り勘|わりかん|割勘|ワリカン|一人(?:あたり|当たり|いくら)|1人(?:あたり|当たり|いくら)|(?:人|名)で(?:割|分け|わけ)/u,
    shape: ({ text }) => (noahFindNumber(text, '円|えん') !== null && noahFindNumber(text, '人|名') !== null ? 30 : 0),
  },
  {
    id: 'timer', shelf: 'life', weight: 5, say: '時間をはかります。', instant: ['timer'],
    words: /タイマー|たいまー|アラーム|ストップウォッチ|(?:分|秒|時間)(?:後|たったら|経ったら|はか|計|測)|カップ(?:麺|めん|ラーメン)|カップヌードル|はかって|計って|測って/u,
  },
  {
    id: 'days', shelf: 'life', weight: 5, say: '日を数えます。', instant: ['days'],
    words: /あと何日|あとなんにち|何日後|何曜日|なんようび|まで(?:あと)?(?:何日|なんにち|どのくらい|どれくらい)|何日ある|カウントダウン|今日(?:は|って)?何日|きょう(?:は|って)?何日|今日(?:は|って)?何曜/u,
  },
  {
    id: 'pick', shelf: 'life', weight: 4, say: '迷っている物から、1 つ選びます。', instant: ['pick'],
    words: /どっち|どちら|どれに|どれが|迷って|迷う|まよって|まよう|決めて|きめて|選んで|えらんで|決められない|きめられない|それとも/u,
    boost: ({ text }) => (noahWishChoices(text).length >= 2 ? 20 : 0),
    // 「カレーかラーメンか」「A or B」は、どっちと言わなくても迷っている形。
    shape: ({ text }) => ((/か.+か[?？]?$/u.test(text) || /\s(?:or|vs)\s/iu.test(text)) && noahWishChoices(text).length >= 2 ? 20 : 0),
  },
  {
    id: 'cards', shelf: 'learn', weight: 4, say: '覚えたい言葉を、カードにします。', instant: ['cards'],
    words: /単語カード|たんごカード|暗記カード|フラッシュカード|単語帳|暗記したい|覚えたい|おぼえたい/u,
  },
  {
    id: 'keep', shelf: 'life', weight: 4, say: 'とっておきます。',
    words: /覚えておいて|おぼえておいて|覚えといて|忘れないように|メモして|メモしといて|メモしておいて|とっておいて|あとでやる|後でやる/u,
    helpers: () => [],
  },
  {
    id: 'letter', shelf: 'work', weight: 3, say: '連絡の文を作ります。', instant: ['letter'],
    words: /お礼(?:の|を|が)|おれい|断り|断る|断りたい|ことわ|謝り|謝る|謝りたい|あやま|お詫び|おわび|日程調整|欠席(?:の|する|を)|遅刻(?:の|する|を)|お祝い(?:の|を)|メール(?:の)?(?:文|返信|返事|を?書)|line(?:の)?(?:返信|返事|文)|返信(?:を)?(?:書|考)|文面|なんて返|何て返/u,
  },
  {
    id: 'calm', shelf: 'life', weight: 3, say: '1 分だけ、いっしょに息をしましょう。', instant: ['breath'],
    words: /落ち着|おちつ|眠れない|ねむれない|寝れない|寝られない|寝付けない|疲れた|つかれた|しんどい|イライラ|いらいら|不安|緊張|ストレス|リラックス|休みたい|癒され|深呼吸|パニック|泣きたい|もう無理|もうむり/u,
    helpers: ({ low }) => [{ kind: 'instant', id: 'breath' }, door('video', /眠|寝/u.test(low) ? '睡眠 音楽' : 'リラックス 音楽')],
    note: 'つらさが続く時は、医師や身近な人に相談してください。',
  },
  {
    id: 'sick', shelf: 'life', weight: 3, say: '近くの病院や薬局を、地図で探せます。',
    words: /頭(?:が)?痛|腹痛|お腹(?:が)?痛|おなか(?:が)?痛|熱(?:が|っぽい)|風邪|咳が|吐き気|具合(?:が)?悪|体調(?:が)?(?:悪|不良)|けがした|怪我|歯(?:が)?痛|のど(?:が)?痛|喉(?:が)?痛/u,
    helpers: ({ low }) => [door('map', /歯/u.test(low) ? '歯医者' : '内科'), door('map', '薬局')],
    note: 'Noah は、体調の助言をしません。つらい時は医師へ。命に関わる時は、119 へ電話してください。',
  },
  {
    id: 'pack', shelf: 'life', weight: 3, say: '持ち物の一覧を作ります。', instant: ['pack'],
    words: /持ち物|もちもの|荷物|荷造り|パッキング|旅行の準備|忘れ物|何(?:を)?持って/u,
  },
  {
    id: 'clean', shelf: 'life', weight: 3, say: '今日の 15 分のそうじを出します。', instant: ['clean'],
    words: /掃除|そうじ|片付け|片づけ|かたづけ|部屋(?:が)?(?:汚|きたな)|散らか/u,
  },
  {
    id: 'list', shelf: 'life', weight: 3, say: '話した事を、やる事の一覧にします。', instant: ['list'],
    words: /やる事|やること|todo|タスク|頭の中|ごちゃごちゃ|ぐちゃぐちゃ|段取り|何からやれば|なにからやれば|何から手を/u,
    boost: ({ text, now }) => (noahInstant('list', text, now)?.ask ? 0 : 10),
    // 3 つ以上を続けて言った時は、やる事と言わなくても一覧（「洗濯して、買い物行って、あとメールの返事」）。
    shape: ({ text, now }) => { const block = noahInstant('list', text, now)?.blocks[0]; return block?.kind === 'list' && block.items.length >= 3 ? 25 : 0; },
  },
  {
    id: 'menu', shelf: 'life', weight: 3, say: '献立と買い物の一覧を作ります。', instant: ['menu'],
    words: /献立|こんだて|晩ごはん|晩ご飯|夜ごはん|夜ご飯|夕飯|夕食|夕ご飯|今夜(?:の)?(?:ごはん|ご飯|おかず)|おかず|作り置き|何(?:を)?作ろう|なに作ろう|買い物リスト/u,
    helpers: () => [{ kind: 'instant', id: 'menu' }, door('video', '簡単 晩ごはん レシピ')],
  },
  {
    id: 'route', shelf: 'life', weight: 3, say: '行き方を、地図で開きます。',
    words: /行き方|いきかた|乗り換え|のりかえ|乗換|経路|道順|までの道|まで(?:どう|どうやって|何分|なんぷん)|どうやって行/u,
    helpers: ({ text }) => {
      const place = noahWishObject(text.replace(/(?:まで)?(?:の)?(?:行き方|いきかた|乗り換え|のりかえ|乗換|経路|道順|道)(?:を)?|まで(?:どう|どうやって|何分|なんぷん).*$|(?:に|へ)?どうやって行.*$/gu, '')).replace(/まで$/u, '');
      return place ? [door('route', place), door('map', place)] : [door('map', '駅')];
    },
  },
  {
    id: 'weather', shelf: 'life', weight: 3, say: '天気を開きます。',
    words: /天気|てんき|雨(?:が)?(?:降|ふ)|傘|気温|台風|洗濯物(?:を)?(?:干|ほ)/u,
    helpers: ({ low }) => [door('search', /明日|あした/u.test(low) ? '明日の天気' : /週末/u.test(low) ? '週末の天気' : '今日の天気')],
  },
  {
    id: 'translate', shelf: 'learn', weight: 3, say: '翻訳を開きます。', shelfQuery: '翻訳',
    words: /翻訳|ほんやく|訳して|英訳|和訳|(?:英語|中国語|韓国語|スペイン語|フランス語|ドイツ語|日本語)(?:で|に)|何て言う|なんていう|なんて言う/u,
    helpers: ({ text }) => {
      const target = LANGUAGES.find(([pattern]) => pattern.test(text))?.[1] ?? 'en';
      const body = text.replace(/(?:を|って|は)?(?:英語|中国語|韓国語|スペイン語|フランス語|ドイツ語|日本語)(?:で|に)(?:何て言う|なんていう|なんて言う|翻訳|訳)?(?:して|する)?(?:の|か)?[?？。]*|(?:を)?(?:翻訳|ほんやく|訳|英訳|和訳)(?:して|する|したい)?(?:ください|ほしい)?[。]*/gu, '')
        .replace(/^(?:これ|この文|次の文)(?:を)?\s*/u, '').trim().replace(/^[「『]|[」』]$/gu, '').trim();
      const href = `https://translate.google.com/?sl=auto&tl=${target}&text=${encode(body)}&op=translate`;
      return [door('translate', body || text, href), { kind: 'shelf', query: '翻訳' }];
    },
  },
  {
    id: 'snack', shelf: 'life', weight: 2, instant: ['snack'],
    say: ({ object }) => (namedFood(object) ? `「${namedFood(object)}」の店とレシピを開けます。` : '今に合う食べ物を、3 つ出します。'),
    words: /食べたい|たべたい|お腹(?:が)?(?:すいた|空いた|へった|減った)|おなか(?:が)?(?:すいた|へった)|腹(?:が)?(?:へった|減った)|小腹|おやつ|甘い(?:もの|物|の)|あまいもの|スイーツ|何(?:を)?食べよう|なに食べよう|なにたべよう|(?:ごはん|ご飯|ランチ|お昼|昼ごはん)(?:は)?(?:何|なに)/u,
    helpers: ({ text, object }) => {
      const food = namedFood(object);
      // 食べ物の名前を言った時（「カレー食べたい」）は、その名前で近くの店とレシピを開く。「甘い物」のような向きだけの時は、Noah が 3 つ選ぶ。
      if (food) return [door('map', food), door('video', `${food} レシピ`)];
      return [{ kind: 'instant', id: 'snack' }, door('map', /甘|あま|スイーツ|おやつ|デザート/u.test(text) ? 'スイーツ' : 'ごはん')];
    },
  },
  {
    id: 'near', shelf: 'life', weight: 2, say: '近くの場所を、地図で探します。',
    words: /近く|ちかく|この辺|このへん|近所|周辺|最寄り|もより|どこにある|カフェ|喫茶店|コンビニ|スーパー|薬局|ドラッグストア|病院|歯医者|トイレ|atm|銀行|郵便局|駐車場|ガソリンスタンド|本屋|書店|美容院|美容室|銭湯|サウナ|公園|映画館|ジム|居酒屋|レストラン|ランチ|ディナー|ラーメン屋|パン屋|ケーキ屋|花屋|100均|ホテル/u,
    helpers: ({ text }) => [door('map', stripNear(noahWishObject(stripNear(text))) || '近くの店')],
  },
  {
    id: 'listen', shelf: 'life', weight: 2, say: '聞きたい物を、動画の頁で開きます。',
    words: /聞きたい|聴きたい|ききたい|音楽|bgm|プレイリスト|ラジオ|作業用|曲(?:を|が)/u,
    helpers: ({ object }) => [door('video', object && !/^(?:音楽|曲|bgm)$/iu.test(object) ? object : '作業用 BGM')],
  },
  {
    id: 'watch', shelf: 'life', weight: 2, say: '見たい物を、動画の頁で開きます。',
    words: /見たい|観たい|動画(?!を?(?:作|つく|編集))|映画|アニメ|ドラマ|youtube|ユーチューブ/u,
    helpers: ({ object }) => [door('video', object || 'おすすめ'), door('search', object || '映画 おすすめ')],
  },
  {
    id: 'trip', shelf: 'life', weight: 2, say: '旅の準備を手伝います。', shelfQuery: '旅行',
    words: /旅行|旅に|観光|宿(?:を|が)|温泉(?:に|へ)?行きたい|航空券|飛行機|新幹線/u,
    helpers: ({ object }) => [door('search', `${object || '旅行'} 観光`), { kind: 'instant', id: 'pack' }, { kind: 'shelf', query: '旅行' }],
  },
  {
    id: 'buy', shelf: 'life', weight: 1, say: '欲しい物を、買い物の頁で探します。',
    words: /買いたい|かいたい|買おうかな|欲しい|ほしい|購入|注文したい|最安|プレゼント|贈り物|ギフト|通販/u,
    boost: ({ object }) => (!object || ABSTRACT.test(object) ? -1000 : 0),
    helpers: ({ object }) => [door('shop', object), door('market', object), door('search', `${object} おすすめ`)],
  },
  {
    id: 'bored', shelf: 'life', weight: 2, say: 'Agent の棚をながめましょう。',
    words: /暇|ひま|退屈|たいくつ|やることない|することない|面白いこと|おもしろいこと|なんか(?:ない|面白い|おもしろい)/u,
    helpers: () => [{ kind: 'deck' }, door('video', 'おすすめ')],
  },
  {
    id: 'habit', shelf: 'life', weight: 2, say: '体を動かす動画を開きます。', shelfQuery: '運動',
    words: /ダイエット|痩せたい|やせたい|筋トレ|運動(?:したい|不足)|ストレッチ|ヨガ|肩こり|腰痛/u,
    helpers: ({ low }) => [door('video', /ヨガ/u.test(low) ? 'ヨガ 10分' : /筋トレ/u.test(low) ? '筋トレ 10分 自宅' : /肩/u.test(low) ? '肩こり ストレッチ' : /腰/u.test(low) ? '腰痛 ストレッチ' : 'ストレッチ 5分'), { kind: 'shelf', query: '運動' }],
  },
  {
    id: 'money', shelf: 'life', weight: 2, say: 'お金の事を調べる Agent を探します。', shelfQuery: '家計',
    words: /家計簿|節約|貯金|固定費|確定申告|税金|年末調整|ふるさと納税|保険(?:を|の)|ローン|投資|nisa|株(?:を|の|が)/u,
    helpers: ({ low, text }) => [{ kind: 'shelf', query: /税|申告|年末調整|ふるさと/u.test(low) ? '税' : /投資|nisa|株/u.test(low) ? '投資' : '家計' }, door('search', text)],
    note: 'Noah は、お金の助言をしません。大きな判断は、専門家に確かめてください。',
  },
  {
    id: 'english', shelf: 'learn', weight: 2, say: '英語の学びを手伝います。', shelfQuery: '英語',
    words: /英語|英会話|えいご|発音|リスニング|スピーキング|toeic|英検/u,
    helpers: () => [door('video', '英会話 初心者'), { kind: 'instant', id: 'cards' }, { kind: 'shelf', query: '英語' }],
  },
  {
    id: 'study', shelf: 'learn', weight: 2, say: '学びを手伝う Agent を探します。', shelfQuery: '勉強',
    words: /勉強|べんきょう|学びたい|学習|試験|テスト(?:が|の|勉強)|受験|資格|宿題|課題(?:が|を)|数学|算数|物理|化学|歴史(?:を|の)/u,
    helpers: ({ low }) => {
      const subject = /数学|算数|物理|化学|歴史|資格|受験/u.exec(low)?.[0];
      return [{ kind: 'shelf', query: /宿題|課題/u.test(low) ? '宿題' : /数学|算数/u.test(low) ? '数学' : '勉強' }, door('video', subject ? `${subject} わかりやすく` : '勉強法')];
    },
  },
  { id: 'summarize', shelf: 'work', weight: 2, say: '要約する Agent を探します。', shelfQuery: '要約', words: /要約|まとめて|まとめたい|長い(?:文|記事)|ざっくり/u },
  { id: 'write', shelf: 'work', weight: 2, say: '文章を手伝う Agent を探します。', shelfQuery: '文章', words: /作文|文章(?:を)?(?:書|直|添削|校正)|添削|校正|ブログ|記事(?:を)?書|キャッチコピー|自己紹介|志望動機|スピーチ/u },
  { id: 'slides', shelf: 'work', weight: 2, say: '資料を作る Agent を探します。', shelfQuery: 'スライド', words: /資料(?:を|が|作)|スライド|プレゼン(?!ト)|パワポ|企画書|提案書/u },
  { id: 'sheet', shelf: 'work', weight: 2, say: '表とデータを扱う Agent を探します。', shelfQuery: 'データ', words: /エクセル|excel|スプレッドシート|集計|グラフ|データ(?:を)?(?:整理|分析|まとめ)|表(?:を|に)(?:作|まとめ|して)/u },
  { id: 'minutes', shelf: 'work', weight: 2, say: '会議の記録を作る Agent を探します。', shelfQuery: '議事録', words: /議事録|文字起こし|会議(?:の)?(?:メモ|まとめ|記録)|録音(?:を|から)/u },
  { id: 'invoice', shelf: 'work', weight: 2, say: '請求とお金の事務を手伝う Agent を探します。', shelfQuery: '請求書', words: /請求書|見積|領収書|経費|会計|帳簿|仕訳/u },
  { id: 'sns', shelf: 'work', weight: 2, say: '投稿を手伝う Agent を探します。', shelfQuery: 'sns', words: /sns|インスタ|instagram|ツイート|投稿(?:文|を|する)|ハッシュタグ|キャプション|フォロワー|バズ/u },
  { id: 'job', shelf: 'work', weight: 2, say: '仕事探しを手伝う Agent を探します。', shelfQuery: '求人', words: /求人|転職|履歴書|職務経歴書|面接|バイト(?:を|探)|就活/u },
  { id: 'image', shelf: 'work', weight: 2, say: '絵や画像を作る Agent を探します。', shelfQuery: '画像', words: /画像|イラスト|ロゴ|写真(?:を)?(?:加工|編集|きれい|綺麗|動か)|アイコン|サムネ|バナー|ポスター|チラシ|絵(?:を)?(?:描|書)/u },
  { id: 'movie', shelf: 'work', weight: 3, say: '動画を作る Agent を探します。', shelfQuery: '動画', words: /動画(?:を)?(?:作|つく|編集)|字幕|ショート動画|リール(?:を|動画)/u },
  { id: 'research', shelf: 'work', weight: 2, say: '調べ物をする Agent を探します。', shelfQuery: '調査', words: /調査|リサーチ|競合|市場(?:を|の|調)|比較(?:して|したい|表)|口コミ|評判/u },
  { id: 'code', shelf: 'work', weight: 2, say: '作る・直すを手伝う Agent を探します。', shelfQuery: 'コード', words: /コード|プログラム|アプリ(?:を)?(?:作|つく)|サイト(?:を)?(?:作|つく)|ホームページ|webサイト|バグ|エラー(?:が|を)|スクリプト/u },
  { id: 'earn', shelf: 'work', weight: 2, say: '稼ぐ仕事を手伝う Agent を探します。', shelfQuery: '稼げる', words: /稼ぎたい|かせぎたい|副業|収入(?:を|が|もっと|増|ふや)|お金(?:が|を)?(?:もっと)?(?:欲しい|ほしい|ない)|売りたい|出品|集客|お客さん(?:が|を)/u },
  {
    id: 'make', shelf: 'work', weight: 3, say: 'Eve が、あなたの Agent を作ります。',
    words: /(?:agent|エージェント|係)(?:を)?(?:作|つく)|自分(?:の|用の|だけの)(?:agent|エージェント|係)|毎(?:朝|日|週|月).+(?:して|まとめて|送って|集めて|教えて)|自動(?:で|的に)|勝手に.+して/u,
    helpers: () => [{ kind: 'eve' }],
  },
  {
    id: 'what', shelf: 'learn', weight: 1, say: '調べる頁を開きます。',
    words: /とは[?？]?$|って(?:何|なに)|の意味|調べて|しらべて|知りたい|教えて|なぜ|なんで|どうして|仕組み|やり方|方法|使い方|作り方/u,
    helpers: ({ text, object }) => [door('search', text), door('wiki', object || text), door('video', object || text)],
  },
];

const key = (helper: NoahHelper) => (helper.kind === 'instant' ? `i:${helper.id}` : helper.kind === 'door' ? `d:${helper.id}:${helper.query}` : helper.kind === 'shelf' ? `s:${helper.query}` : helper.kind);

/** 本人の言葉を読んで、名乗り出る係を返す。earn は、本人に EVE_EARN_PHRASE が開いている時だけ渡す（渡さない時の並びは、今までと同じ）。ready: 登録情報から選んだ。start: 登録情報が無い・使えない・分からない。 */
export function noahReadWish(raw: string, now: Date, options: { earn?: 'ready' | 'start' } = {}): NoahWishReading {
  const text = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim().slice(0, 400);
  if (!text) return { text, need: null, shelf: null, say: '', helpers: [], unmet: false, keep: false };
  const context: Context = { text, low: text.toLowerCase(), now, object: noahWishObject(text) };
  const scored = NEEDS.map((need, order) => {
    const hit = need.words.exec(context.low);
    const extra = hit ? Math.max(need.boost?.(context) ?? 0, need.shape?.(context) ?? 0) : need.shape?.(context) ?? 0;
    const blocked = (need.boost?.(context) ?? 0) < 0;
    return { need, order, score: !blocked && (hit || extra > 0) ? (need.weight ?? 1) * 10 + (hit?.[0].length ?? 0) + extra : 0 };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score || a.order - b.order);
  // 稼ぎ方の部品を出す時は、ほかの型の言葉（「何からやれば」）が混ざっていても earn として読む。Eve の相談と同じ条件（noahIsEarnPhrase）にそろえる。
  const earn = noahIsEarnPhrase(text) ? options.earn : undefined;
  const top = earn ? NEEDS.find((need) => need.id === 'earn') : scored[0]?.need;
  const checklist = noahChecklistSkill(text);
  if (checklist && !earn && !scored.some(({ need }) => ['crisis', 'calm', 'sick', 'money', 'keep'].includes(need.id))) {
    return { text, need: 'list', shelf: 'work', say: '仕事の準備と確認項目をまとめます。', unmet: false, keep: false,
      helpers: [{ kind: 'instant', id: 'list' }, { kind: 'shelf', query: checklist.name }, { kind: 'eve' }] };
  }
  if (!top) {
    const fit = noahNamedSkill(text);
    if (fit) return { text, need: null, shelf: 'work', say: '関連する Agent を探します。', unmet: true, keep: false,
      helpers: [{ kind: 'shelf', query: fit.name }, { kind: 'eve' }] };
    // どの型にも当たらない。調べる入口と、棚と、Eve を出す。まだ係がいないので、「作ってほしい物」に入れる。
    return { text, need: null, shelf: null, say: 'まだ、この願いの係はいません。', unmet: true, keep: false,
      helpers: [{ kind: 'shelf', query: context.object || text }, door('search', text), { kind: 'eve' }] };
  }
  const build = (need: Need): NoahHelper[] => need.helpers?.(context)
    ?? [...(need.instant ?? []).map((id): NoahHelper => ({ kind: 'instant', id })), ...(need.shelfQuery ? [{ kind: 'shelf', query: need.shelfQuery } as NoahHelper] : [])];
  const helpers: NoahHelper[] = [];
  const seen = new Set<string>();
  const add = (list: NoahHelper[]) => { for (const helper of list) if (!seen.has(key(helper)) && helpers.length < NOAH_WISH_HELPER_LIMIT - 1) { seen.add(key(helper)); helpers.push(helper); } };
  if (earn) add([{ kind: 'earn' }]);
  add(build(top));
  // 2 番目・3 番目に当たった型からは、その場で答えられる係と、棚だけを後ろに足す（「旅行の持ち物」→ もちもの の後に、旅の棚）。
  // 外の入口は足さない（その型のために言葉を切り出していないので、的外れな検索になる）。つらい気持ちの時は、何も足さない。
  if (top.id !== 'crisis' && top.id !== 'keep') for (const { need } of scored.filter((entry) => entry.need !== top).slice(0, 2)) {
    if (need.id === 'crisis' || need.id === 'keep') continue;
    add(build(need).filter((helper) => helper.kind === 'shelf' || (helper.kind === 'instant' && !noahInstant(helper.id, text, now)?.ask)));
  }
  const fulfilled = helpers.some((helper) => helper.kind === 'instant' || helper.kind === 'door' || helper.kind === 'deck' || helper.kind === 'earn');
  if (top.id !== 'crisis' && top.id !== 'keep' && !seen.has('eve')) helpers.push({ kind: 'eve' });
  const say = earn ? (earn === 'ready' ? 'あなたの登録情報でできる事を、選びました。' : '今、始められる事を選びました。') : typeof top.say === 'function' ? top.say(context) : top.say;
  return { text, need: top.id, shelf: top.shelf, say, helpers, note: top.note, unmet: !fulfilled && top.id !== 'keep' && top.id !== 'make', keep: top.id === 'keep' };
}

/**
 * 「稼ぎたい」の一言か。願いの型 earn に当たる言葉のうち、稼ぎ方の部品を出してよい形だけ。
 * 型の言葉（出品・集客・お客さん）は広く、棚の検索には使えるが、別の頼み・打ち消し・人の言葉の引用も混ざる。
 * だから、文の全体が「（少しの前置き）稼ぎたい（です）」の形の時だけ当てる。前置きと終わりに無い言葉が 1 つでもあれば、当てない。
 */
const EARN_WANT = /^(?:(?:稼ぎ|かせぎ)たい|副業[をが]?(?:したい|始めたい|はじめたい)|お金[がを]?(?:もっと)?(?:欲しい|ほしい)|お金が?ない|収入[をが]?(?:もっと)?(?:増やしたい|ふやしたい))(?:なあ|なぁ|な|です|んだけど|んですけど|んです|んだ|よ)?(?:[、,\s]*(?:何から(?:やれ|すれ|始めれ|はじめれ)ば(?:いい|良い|よい)|どう(?:すれば|したら)(?:いい|良い|よい))(?:ですか|かな|の)?)?[。.!！?？…〜~ー\s]*$/u;
/** 前置き 1 つ分。頭から 1 つずつ外すだけで、組み合わせを試さない（長い文でも、字の数に比べた時間で終わる）。 */
const EARN_BEFORE = /^(?:[、,\s]+|(?:eve|イブ|noah|ねえ|ねぇ|えっと|えーと|なんか|ちょっとでも|ちょっと|とにかく|そろそろ|もっと|今すぐに?|すぐに?|早く|楽に|楽して|少しでも|少し|毎月|毎日)|(?:月|年)?に?[0-9][0-9,.]*[千万]?円?(?:くらい|ぐらい|ほど|以上|だけ)?|月に|年に|(?:私|わたし|僕|ぼく|俺|おれ)[もは]?|(?:副業|本業|自分|ひとり|一人|家|自宅|在宅|ネット|スマホ|パソコン|pc|ai|空き時間|空いた時間|すきま時間)[でに]?も?|お金[をが]?)/u;
export const NOAH_EARN_PHRASE_MAX = 40;
export function noahIsEarnPhrase(raw: string): boolean {
  let text = raw.trim();
  if (text.length > NOAH_EARN_PHRASE_MAX) return false;
  text = text.normalize('NFKC').toLowerCase();
  while (!EARN_WANT.test(text)) {
    const before = EARN_BEFORE.exec(text);
    if (!before) return false;
    text = text.slice(before[0].length);
  }
  return true;
}

/** 今の時間に合う、願いの例。押すと、その言葉で頼める。朝・昼・午後・夕方・夜で変える。 */
export function noahWishChips(now: Date): string[] {
  const hour = now.getHours();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const season = month === 12 && day <= 25 ? 'クリスマスまであと何日' : month === 12 ? '元日まであと何日' : month <= 2 && !(month === 2 && day > 14) ? 'バレンタインまであと何日'
    : month === 10 ? 'ハロウィンまであと何日' : '来週の金曜まであと何日';
  if (hour >= 5 && hour < 10) return ['今日の天気', 'やること、洗濯と買い物とメールの返事', '2泊3日の持ち物', season, 'カレーかラーメンかどっち'];
  if (hour >= 10 && hour < 14) return ['カレーかラーメンかどっち', '近くのカフェ', '1万2千円を4人でわりかん', '3分タイマー', 'お礼のメールを書きたい'];
  if (hour >= 14 && hour < 17) return ['甘いもの食べたい', '15分だけ掃除したい', '近くのカフェ', season, '落ち着きたい'];
  if (hour >= 17 && hour < 21) return ['3日分の献立', '飲み会を断る文を書きたい', '9800円を3人でわりかん', '音楽聞きたい', '15分だけ掃除したい'];
  return ['眠れない', 'やること、洗濯と買い物とメールの返事', 'お礼のメールを書きたい', '2泊3日の持ち物', season];
}

/** 願いの型の数（設計書と試験が使う）。 */
export const NOAH_WISH_NEED_IDS = NEEDS.map((need) => need.id);
