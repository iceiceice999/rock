/**
 * Spider: 学習に使う前の文から、氏名・連絡先・住所・鍵らしい文字列を消し、消した後の文をもう一度検査する（W-eve-own-llm-data-2）。
 *
 * - 決まった式だけ。通信も保存もしない。見つけた値は返さない（返すのは、消した後の文と、残った件数だけ）。
 * - 迷う時は消す側に倒す（学習の材料が減るのは、氏名が残るより軽い）。
 * - 消した後の文に、同じ検査をもう一度かける。0 件の時だけ complete が真。途中で止まったら complete は偽で、文は返さない。
 * - 式で見つけられない氏名はある（敬称・見出し・よくある名字のどれも無い、珍しい名前など）。0 件は「この検査では 0 件」の意味。
 * - 式のくり返しには、必ず上限を付ける（長い文でも止まらないように）。
 */
import { detectSensitiveData } from './detector.mjs';

export const PERSONAL_TEXT_INSPECTION_VERSION = 'spider-personal-text/1';
/** 1 回に検査する文の長さの上限（候補）。文字の形をそろえた後の長さにも当てる。超えたら、検査は終わらない。 */
export const PERSONAL_TEXT_LIMIT = 64_000;
export const PERSONAL_TEXT_MARKS = Object.freeze({ name: '〔氏名〕', contact: '〔連絡先〕', address: '〔住所〕', secret: '〔鍵〕' });
const MARKS = /〔(?:氏名|連絡先|住所|鍵)〕/gu;

/** よくある名字（2 文字以上）。1 文字の名字は、敬称か見出しがある時と、名らしい終わりの字が続く時だけ見つける。 */
const SURNAMES = '佐藤|鈴木|高橋|田中|伊藤|渡辺|渡邊|渡部|山本|中村|小林|加藤|吉田|山田|佐々木|山口|松本|井上|木村|斎藤|齋藤|斉藤|清水|山崎|阿部|池田|橋本|山下|石川|中島|前田|藤田|小川|後藤|岡田|長谷川|村上|近藤|石井|坂本|遠藤|青木|藤井|西村|福田|太田|三浦|藤原|岡本|松田|中川|中野|原田|小野|田村|竹内|金子|和田|中山|石田|上田|森田|柴田|酒井|工藤|横山|宮崎|宮本|内田|高木|安藤|谷口|大野|丸山|今井|高田|藤本|武田|村田|上野|杉山|増田|平野|大塚|千葉|久保|松井|小島|岩崎|桜井|野口|松尾|野村|木下|菊地|菊池|佐野|大西|杉本|新井|浜田|市川|古川|水野|小松|島田|小山|高野|山内|西田|西川|五十嵐|北村|安田|中田|川口|平田|川崎|飯田|吉川|本田|久保田|沢田|辻本|関口|吉村|岩田|中西|服部|樋口|福島|川上|永井|松岡|田口|山中|森本|矢野|広瀬|秋山|石原|松下|大橋|松浦|吉岡|小池|馬場|浅野|荒木|大久保|野田|熊谷|黒田|川村|田辺|星野|大谷|尾崎|永田|松村|内藤|西山|大島|早川|平井|片山|横田|岡崎|荒井|鎌田|成田|宮田|小田|石橋|篠原|須藤|河野|大石|高山|栗原|伊東|松原|三宅|福井|大森|奥村|内山|片岡|望月|小沢|桑原';
const SHORT_SURNAMES = '林|森|原|堀|辻|関|岡|東|南|北|西|星|沖|柳|谷|浜|島|宮|菅|泉|榊';

const HAN = '\\p{Script=Han}々ヶ';
const KANA = '\\p{Script=Katakana}ー';
const NAME_CHARS = HAN + KANA;
/** 名字と同じ字で始まる、場所や物の名前。 */
const PLACE_SUFFIX = `[市区町村県](?![郎子之太])|駅|城(?!${HAN})|公園|空港|大学|病院|支店|営業所|工場(?!長)`;
const HONORIFIC = 'さん|サン(?![ァ-ヶー])|様(?![式々相子態性化])|さま(?!ざま)|殿(?!堂|下)|氏(?!名)|くん|君|ちゃん|先生|先輩|部長|課長|係長|社長|店長';
/** 敬称が付いても、人の名前ではない言葉。 */
const NOT_NAMES = /^(?:皆|客|母|父|兄|姉|奥|娘|息子|王|神|仏|患者|相手|本人|学生|医者|看護師|顧客|貴|同|各|両|彼|諸|誰|沢山|副|前|新|元|仕|模|多|一|異|華|摂|宮|御|本|源|両親|親|家族|子|子供|友達|世話|苦労|疲|営業|総務|人事|経理|開発|事業|技術|企画|製造|広報|代表取締役)$/u;
const NOT_NAME_ENDINGS = /(?:会社|企業|法人|団体|[社店者先客員課])$/u;
const NOT_NAME_KANA = /(?:たく|みな|だれ|どなた|おかあ|おとう|おにい|おねえ|おじい|おばあ|おじ|おば|つかれ|かげ|ごちそう|くろう)$/u;

function isPersonBeforeHonorific(match) {
  const name = match[1].split(/[ \t・]/u).at(-1);
  const honorific = match[2];
  if (NOT_NAMES.test(name) || NOT_NAME_ENDINGS.test(name) || NOT_NAME_KANA.test(name)) return false;
  // 「基本仕様」「前回同様」「この様に」は、敬称ではない。
  if (honorific === '様' && /(?:[仕同異模]|[どこそあ]の)$/u.test(name)) return false;
  // 「チームをくんで」「はくんだ」のような動詞は、かなだけの時に除く（「はなこくんです」は残さない）。
  const after = match.input.slice(match.index + match[0].length + honorific.length);
  return !(honorific === 'くん' && /^[ぁ-ん]+$/u.test(name) && /^(?:だ(?!っ|よ)|で(?!す|し|は)|じ)/u.test(after));
}

const PREFECTURE = '(?:北海道|東京都|京都府|大阪府|(?:青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)県)';
/** 市区町村の字。「市場」「区分」「町内」などは除く。 */
const TOWN = '(?:市(?![場販況])|区(?![分別切間画])|郡|町(?!内)|村)';
const NUMBER = '(?:[0-9]{1,5}|[一二三四五六七八九十百]{1,5})';
const BANCHI = '番(?![目組人大良])地?';
const BUILDING = 'ビル|ビルディング|マンション|ハイツ|コーポ|アパート|タワー|レジデンス|ハウス|メゾン|荘|館|棟';
/** 番地の後ろに続く、建物の名前と部屋の番号。 */
const ROOM = `[ \\t]{0,2}[A-Za-z]?[0-9]{1,4}[A-Za-z]?`;
const TAIL = `(?:[ \\t]{0,2}(?:[${NAME_CHARS}A-Za-z・]{0,20}(?:${BUILDING})[${NAME_CHARS}A-Za-z・]{0,10}(?:${ROOM}(?:号室|号|階|F)?)?|[${NAME_CHARS}A-Za-z・]{0,20}${ROOM}(?:号室|号|階|F))){0,2}`;

/** 電話番号の区切り。 */
const SEP = '[ \\t.()・/_~〜|-]';
const EXTENSION = '(?:[ \\t]{0,2}(?:x|ext\\.?|内線)[ \\t]{0,2}[0-9]{1,6})?';
const digitsOf = (text) => text.replace(/\D/gu, '');
/** 「0.0123456789」の小数の部分。区切りのある番号（「1.090-0000-0000」）は、番号の方として消す。 */
const isFraction = (text, start, value) => /^\d+$/u.test(value) && /\d\.$/u.test(text.slice(Math.max(0, start - 2), start));
const SNS = '(?<![A-Za-zァ-ヶー])(?:LINE|ライン|Skype|スカイプ|Discord|ディスコード|Instagram|instagram|インスタ(?:グラム)?|Twitter|twitter|ツイッター|X|TikTok|Telegram|テレグラム|WhatsApp|WeChat|Facebook|フェイスブック|Threads|カカオ(?:トーク)?)';
/** @ で始まっても、SNS の ID ではない言葉（CSS・コードの注釈・全員への呼びかけ）。 */
const NOT_HANDLES = /^@(?:media|import|keyframes|supports|container|layer|charset|property|params?|returns?|types?|typedef|deprecated|override|see|example|throws|todo|here|all|channel|everyone)$/iu;

const LATIN_WORD = "(?:\\p{Lu}\\.|\\p{Lu}[\\p{Script=Latin}'’-]{1,30})";
const LATIN_NAME = `${LATIN_WORD}(?:[ \\t]{1,3}${LATIN_WORD}){0,3}`;
const LATIN_FULL_NAME = `${LATIN_WORD}(?:[ \\t]{1,3}${LATIN_WORD}){1,3}`;
const GIVEN = 'James|John|Robert|Michael|William|David|Richard|Joseph|Thomas|Charles|Christopher|Daniel|Matthew|Anthony|Mark|Steven|Paul|Andrew|Kevin|Brian|George|Edward|Peter|Mary|Jane|Patricia|Jennifer|Linda|Elizabeth|Barbara|Susan|Jessica|Sarah|Karen|Lisa|Nancy|Emily|Emma|Anna|Alice|Laura|Maria|Julia';
const NAME_LABEL = '(?:氏名|(?<!ファイル|商品|変数|関数)名前|本名|フルネーム|ふりがな|フリガナ|(?:担当|代表|申込|契約|責任|依頼)者?名?|宛名|差出人|署名|患者名|顧客名|お客様名)(?:\\([^()\\n]{1,10}\\))?';
const NO_VALUE = /^(?:未定|なし|無し|不明|要確認|空欄|未記入|まだ|unknown|none|tbd|n\/a|null|undefined)(?=$|[ \t]|で|の|決)/iu;
const hasValue = (match) => !NO_VALUE.test((match[1] ?? match[0]).trim());

/** 全角・見えない文字・横線の違いをそろえてから検査する（「０９０－…」「taro＠…」も見つけるため）。 */
function normalize(text) {
  return text
    .normalize('NFKC')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/gu, '')
    .replace(/(?<=[0-9)])[ \t]{0,2}[\u2010-\u2015\u2212ー―][ \t]{0,2}(?=[0-9(])/gu, '-');
}

const rule = (source, flags = '') => new RegExp(source, `gu${flags}`);

/** [種類, 式, 受け入れる条件, 消す group]。 */
const RULES = [
  // 鍵（英語の見出しと決まった形の token は detector.mjs が見つける。ここは、日本語の見出し・記号で切れた残り・見出しの無い長い文字列）
  ['secret', /(?<=(?:パスワード|暗証番号|パスコード|認証コード|APIキー|アクセスキー|秘密鍵|シークレット|トークン)[ \t]{0,3}(?:は|[:=])[ \t]{0,3})[!-~]{4,200}/gu],
  ['secret', /(?<=(?<![A-Za-z])(?:password|passwd|pwd|passcode)[ \t]{0,3}[:=][ \t]{0,3})[^\s"'`〔〕]{1,200}/giu],
  ['secret', /(?<=(?<![A-Za-z])(?:password|passcode)[ \t]{1,3}is[ \t]{1,3})(?=[!-~]{0,60}[0-9])[!-~]{4,200}/giu],
  ['secret', /(?<![\w-])[A-Za-z0-9_-]{32,}/gu, (m) => {
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(m[0])) return false;
    return /^[0-9a-f]+$/iu.test(m[0]) || (/[a-z]/u.test(m[0]) && /[A-Z]/u.test(m[0]) && /[0-9]/u.test(m[0]));
  }],
  // 連絡先
  ['contact', rule(`(?<!\\d)\\(?0\\d{1,4}${SEP}{0,3}\\d{1,4}${SEP}{0,3}\\d{3,4}(?!\\d)${EXTENSION}`, 'i'), (m) => {
    const digits = digitsOf(m[0].replace(/(?:x|ext|内線).*$/iu, ''));
    return (digits.length === 10 || digits.length === 11) && !/^00\d+$/u.test(m[0]) && !isFraction(m.input, m.index, m[0]);
  }],
  ['contact', rule(`\\+[ \\t]?\\d{1,4}(?:${SEP}{0,3}\\d{1,4}){2,5}(?!\\d)${EXTENSION}`, 'i'), (m) => digitsOf(m[0]).length >= 8],
  ['contact', rule(`(?<!\\d)(?:010${SEP}{1,3}|00)[1-9]\\d{0,2}(?:${SEP}{1,3}\\d{1,4}){2,4}(?!\\d)`), (m) => digitsOf(m[0]).length >= 11],
  ['contact', /(?<!\d)0081\d{9,10}(?!\d)/gu],
  ['contact', rule(`(?<![\\w-])(?:1[ .-])?\\(?\\d{3}\\)?[ .-]{1,2}\\d{3}[ .-]\\d{4}(?![\\d-])${EXTENSION}`, 'i')],
  ['contact', /[〇零一二三四五六七八九]{2,4}[ \-ー‐―−の][〇零一二三四五六七八九]{1,4}[ \-ー‐―−の][〇零一二三四五六七八九]{4}/gu],
  ['contact', /(?<!\d)\d{4}(?:\.\d{4}){3}(?!\d)/gu],
  ['contact', /(?<=(?:マイナンバー|個人番号|口座番号|免許証番号|旅券番号|パスポート番号|保険証番号)[ \t]{0,3}(?:は|[:=])?[ \t]{0,3})[A-Za-z0-9][A-Za-z0-9 -]{2,20}[A-Za-z0-9]/gu],
  ['contact', rule(`(?:[\\p{Script=Latin}0-9._%+'-]{1,64}|[${NAME_CHARS}]{1,16})[ \\t]{0,2}(?:@|[\\[({<][ \\t]?(?:at|アット(?:マーク)?|@)[ \\t]?[\\])}>])[ \\t]{0,2}[A-Za-z0-9-]{1,63}(?:[ \\t]{0,2}(?:\\.|[\\[({<][ \\t]?(?:dot|ドット|\\.)[ \\t]?[\\])}>])[ \\t]{0,2}[A-Za-z0-9-]{1,63}){0,5}(?:\\.|[ \\t]{0,2}[\\[({<][ \\t]?(?:dot|ドット|\\.)[ \\t]?[\\])}>][ \\t]{0,2})[A-Za-z]{2,24}`, 'i')],
  ['contact', /(?<![\w@./])@[A-Za-z0-9_][A-Za-z0-9_.]{1,29}(?![/\w])/gu, (m) => !NOT_HANDLES.test(m[0])],
  ['contact', /(?:https?:\/\/)?(?<![A-Za-z0-9-])(?:www\.|m\.)?(?:x|twitter|instagram|facebook|tiktok|linkedin|threads|line)\.(?:com|net|me)\/(?:(?:in|ti\/p)\/)?[\w.@~%-]{2,64}/giu],
  ['contact', rule(`(?<=${SNS}[ \\t]{0,3}(?:の)?[ \\t]{0,3}(?:ID|id|Id|アカウント|ユーザー名)[ \\t]{0,3}(?:は|[:=])?[ \\t]{0,3})[A-Za-z0-9_@][A-Za-z0-9_.@#-]{2,63}`)],
  ['contact', rule(`(?<=${SNS}[ \\t]{0,3}[:=][ \\t]{0,3})[A-Za-z0-9_@][A-Za-z0-9_.@#-]{2,63}`)],
  ['contact', rule(`(?<=${SNS}[ \\t]{1,3})[A-Za-z][A-Za-z0-9_.-]{3,63}`), (m) => /[0-9_]/u.test(m[0])],
  // 住所
  ['address', /〒[ \t]{0,3}\d{3}-?\d{4}(?!\d)/gu],
  ['address', /(?<=(?:郵便番号|ZIP)[ \t]{0,3}(?:は|[:=])?[ \t]{0,3})\d{3}-?\d{4}(?!\d)/gu],
  ['address', /(?<![\w-])(?<!(?:SKU|型番|品番|(?:商品|注文|伝票|部品|受付|管理|製造)番号|No\.?)[ \t]{0,2}(?:は|[:=])?[ \t]{0,2})\d{3}-\d{4}(?![\d-]|[ \t]{0,3}(?:[円個件名人本枚点台回%]|kg|km|mm))/gu],
  ['address', rule(`${PREFECTURE}[ \\t]{0,3}[^\\s、。,;:()「」〔〕]{1,12}?${TOWN}(?:[^\\n、。,;()「」〔〕]{0,40}?${NUMBER}(?:[ \\t]{0,3}(?:丁目|${BANCHI}|号室?|階|F|-|の)[ \\t]{0,3}${NUMBER}?){0,6}${TAIL})?`)],
  ['address', rule(`[${NAME_CHARS}ぁ-ん]{1,10}${TOWN}[ \\t]{0,3}[${NAME_CHARS}ぁ-ん]{0,16}[ \\t]{0,3}${NUMBER}[ \\t]{0,3}(?:丁目|${BANCHI}|-[0-9]{1,5})(?:[ \\t]{0,3}(?:-|の)?[ \\t]{0,3}${NUMBER}(?:丁目|${BANCHI}|号室?)?){0,4}${TAIL}`)],
  ['address', rule(`[${NAME_CHARS}]{1,10}([0-9]{1,2}(?:-[0-9]{1,4}){2})(?![0-9-]|[ \\t]{0,2}[条項章節])${TAIL}`), (m) => {
    // 「手順1-2-3」「納期26-12-25」「12-25-2026」は、番地ではない。
    const before = m[0].slice(0, m[0].search(/[0-9]/u));
    const label = m.input.slice(Math.max(0, m.index - 4), m.index) + before;
    return !/(?:手順|第|作業|工程|項目?|章|節|表|図|条|版|番号?|型|課題|時間|期間|納期|期限|日付|日時|更新|比率?|割合)$/u.test(label) && !/^\d{1,2}-\d{1,2}-(?:19|20)\d{2}$/u.test(m[1]);
  }],
  ['address', rule(`[${NAME_CHARS}]{1,10}${NUMBER}丁目(?:[ \\t]{0,3}(?:-|の)?${NUMBER}(?:${BANCHI}|号|-[0-9]{1,5})?){0,4}${TAIL}`)],
  ['address', /(?<=(?:住所|所在地|居所|(?<!IP[ \t]?|mail[ \t]?|MAC[ \t]?)address)[ \t]{0,3}(?:は|[:=])[ \t]{0,3})[^\s、。,;〔〕][^\n、。,;〔〕]{1,80}/giu, hasValue],
  ['address', /(?<=(?:住所|所在地)[ \t]{1,3})(?=[^\n、。]{0,60}[0-9])[^\s、。,;〔〕][^\n、。,;〔〕]{1,80}/gu],
  ['address', /(?<!\w)\d{1,6}[A-Z]?[ \t]{1,3}(?:[A-Z][A-Za-z'.]{0,30}[ \t]{1,3}){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl)(?![A-Za-z])\.?(?:[ \t,]{1,3}(?:Apt|Apartment|Suite|Ste|Unit|Floor|Room|#)\.?[ \t]{0,2}[A-Za-z0-9-]{1,8})?(?:,[ \t]{1,3}[A-Z][A-Za-z'-]{1,30}(?:[ \t][A-Z][A-Za-z'-]{1,30}){0,2})?(?:,?[ \t]{1,3}[A-Z]{2}[ \t]{1,3}\d{5}(?:-\d{4})?)?/gu],
  ['address', /(?<![A-Za-z])[A-Z][A-Za-z'-]{1,30}(?:[ \t][A-Z][A-Za-z'-]{1,30}){0,2},[ \t]{1,3}[A-Z]{2}[ \t]{1,3}\d{5}(?:-\d{4})?(?!\d)/gu],
  ['address', /(?:(?<![A-Za-z])London[ \t]{1,3})?(?<![\w-])[A-Z]{1,2}\d[A-Z\d]?[ \t]\d[A-Z]{2}(?![\w-])/gu],
  ['address', /(?<![A-Za-z])P\.?[ \t]?O\.?[ \t]?Box[ \t]{1,3}\d{1,8}/giu],
  // 氏名: 見出し
  ['name', rule(`(?<=${NAME_LABEL}[ \\t]{0,3}[:=][ \\t]{0,3})[^\\s、。,;:()「」〔〕][^\\n、。,;:()「」〔〕]{0,30}?(?:(?=です|と申|$|[\\n、。,;:()「」〔])|(?<=[^\\n]{31}))`, 'm'), hasValue],
  ['name', rule(`(?<=${NAME_LABEL}[ \\t]{0,3}は[ \\t]{0,3})(?:[${NAME_CHARS}]{2,16}(?:[ \\t・][${NAME_CHARS}]{1,8})?|${LATIN_NAME}|[ぁ-ん]{2,7}(?:[ \\t][ぁ-ん]{1,7})?(?=です|と申|[、。\\n]|$))`, 'm'), hasValue],
  ['name', rule(`(?<=(?:氏名|(?<!ファイル|商品|変数|関数)名前|担当者名?|ふりがな|フリガナ)[ \\t]{0,3}[ \\t\\n][ \\t]{0,3})[${NAME_CHARS}ぁ-ん]{2,8}(?:[ \\t][${NAME_CHARS}ぁ-ん]{1,8})?(?=[ \\t]{0,3}(?:$|[\\n、。,()]))`, 'm'), hasValue],
  ['name', /(?<=(?<![A-Za-z])(?<!(?:file|class|host|package|table|column|function|branch|project|product|model|tool|event|field|domain|service)[ \t_-]{0,2})(?:full name|name|contact person|attn|signed)[ \t]{0,3}[:=][ \t]{0,3})[^\s,;:()〔〕][^\n,;:()〔〕]{0,40}/giu, hasValue],
  ['name', rule(`(?<=(?<![A-Za-z])(?:[Cc]ontact|[Ff]rom|[Tt]o|[Cc]c|CC|[Aa]uthor|[Aa]ssignee|[Cc]ustomer|[Cc]lient|[Oo]wner|[Ss]ignature)[ \\t]{0,3}[:=][ \\t]{0,3})${LATIN_FULL_NAME}`)],
  // 氏名: 名乗り・あいさつ・敬称
  ['name', rule(`(?<=(?:[Mm]y name is|I am called|[Tt]his is)[ \\t]{1,3})${LATIN_NAME}`)],
  ['name', /(?<=(?<![A-Za-z])my name is[ \t]{1,3})[a-z][a-z'’-]{1,30}(?:[ \t]{1,3}[a-z][a-z'’-]{1,30})?/giu],
  ['name', rule(`(?<=(?<![A-Za-z])I(?:['’]m|[ \\t]am)[ \\t]{1,3})${LATIN_FULL_NAME}`)],
  ['name', rule(`(?<=(?<![A-Za-z])(?:Dear|Hi|Hello)[ \\t]{1,3})${LATIN_NAME}`), (m) => !/^(?:Sir|Madam|Team|All|Everyone|There|World|Customers?|Hiring)(?![A-Za-z])/u.test(m[0])],
  ['name', rule(`(?<=(?:[Rr]egards|[Ss]incerely|[Tt]hanks|[Tt]hank you|[Bb]est|[Cc]heers),?[ \\t]{0,3}\\n{1,2}[ \\t]{0,3})${LATIN_NAME}(?=[ \\t]{0,3}$)`, 'm')],
  ['name', rule(`(?<![A-Za-z])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|MR|MRS|MS|DR|PROF)\\.?[ \\t]{1,3}${LATIN_NAME}`)],
  ['name', rule(`(?<![A-Za-z])(?:${GIVEN})[ \\t]{1,3}${LATIN_NAME}`)],
  ['name', rule(`([${NAME_CHARS}ぁ-ん]{1,8}[ \\t][${NAME_CHARS}ぁ-ん]{1,8}|[${NAME_CHARS}]{2,12}|[ぁ-ん]{2,8})(?=と申し(?:ます|ました)|と申す)`)],
  ['name', rule(`(?:^|[はの、。 \\t])([${NAME_CHARS}]{2,8}(?:[ \\t][${NAME_CHARS}]{1,8})?)(?=といいます|と言います)`, 'm'), null, 1],
  ['name', rule(`([${NAME_CHARS}]{1,16}(?:[ \\t・][${NAME_CHARS}]{1,8})?|${LATIN_NAME}|[ぁ-ん]{2,7})[ \\t]{0,3}(?=(${HONORIFIC}))`), isPersonBeforeHonorific, 1],
  // 氏名: 読みがなの付いた名前・よくある名字・よくある名
  ['name', rule(`[${NAME_CHARS}]{2,8}(?:[ \\t][${NAME_CHARS}]{1,8})?[ \\t]?\\((?:[ぁ-んー]{1,8}[ \\t・][ぁ-んー]{1,8}|[ァ-ヶー]{1,8}[ \\t・][ァ-ヶー]{1,8})\\)`)],
  ['name', rule(`(?:${SURNAMES})(?!${PLACE_SUFFIX})(?:[ \\t]?[${HAN}]{1,3}|[${KANA}]{2,8}|[ \\t][${NAME_CHARS}ぁ-ん]{1,6}|[ぁ-ん]{2,3}[こみ](?=です|さん|様|[、。\\s)」]|$))?`)],
  ['name', rule(`(?<![${HAN}])(?:${SHORT_SURNAMES})[${HAN}]{1,2}[郎子美介之夫雄彦香恵輔樹](?![${HAN}])`)],
  ['name', rule(`[${HAN}]{1,3}[ \\t]?(?:[太一二三四五次]郎|花子)`)],
];

/** detector.mjs は、日付が 2 つ並んだ数字（「2026-04-01 2026-05-01」）も、カード番号の候補にする事がある。日付を除いた残りが短ければ数えない。 */
function isDates(text) {
  const rest = text.replace(/(?<!\d)(?:19|20)\d{2}-\d{1,2}-\d{1,2}(?!\d)/gu, '');
  return rest !== text && digitsOf(rest).length < 9;
}

/** 検知した範囲（重なりはまとめる）。値は入れない。 */
function find(text) {
  const spans = [];
  const push = (kind, start, end) => {
    // もう印だけになっている所は、数えない（「password: 〔鍵〕」の印を、鍵としてもう一度数えない）。
    if (end > start && text.slice(start, end).replace(MARKS, '').trim()) spans.push({ kind, start, end });
  };
  for (const finding of detectSensitiveData(text)) {
    const value = text.slice(finding.start, finding.end);
    if (finding.kind !== 'secret' && (isDates(value) || isFraction(text, finding.start, value))) continue;
    push(finding.kind === 'secret' ? 'secret' : 'contact', finding.start, finding.end);
  }
  for (const [kind, pattern, accept, group] of RULES) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      if (accept && !accept(match)) {
        // 受け入れなかった一致の中に、本物が続いている事がある（「2026-12-25 090-…」）。1 文字だけ進めて見直す。
        // 敬称の時だけは、丸ごと飛ばす（「世話様」を断った後に「話様」を拾わない。敬称の手前で一致は終わっている）。
        if (accept !== isPersonBeforeHonorific) pattern.lastIndex = match.index + 1;
        continue;
      }
      const value = group ? match[group] : match[0];
      const start = match.index + match[0].indexOf(value);
      push(kind, start, start + value.length);
    }
  }
  const order = { secret: 0, contact: 1, address: 2, name: 3 };
  spans.sort((a, b) => a.start - b.start || b.end - a.end || order[a.kind] - order[b.kind]);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start < last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

function replace(text, spans) {
  let result = '', cursor = 0;
  for (const span of spans) {
    result += text.slice(cursor, span.start) + PERSONAL_TEXT_MARKS[span.kind];
    cursor = span.end;
  }
  return result + text.slice(cursor);
}

/** 消して、もう一度検査する。途中で止まった時は { complete: false, findings: 0, text: null }。 */
export function inspectPersonalText(value) {
  try {
    if (typeof value !== 'string' || value.length > PERSONAL_TEXT_LIMIT) return { complete: false, findings: 0, text: null };
    const source = normalize(value);
    // 「㌔」のような 1 文字が、そろえると何文字にも増える。増えた後の長さでも止める。
    if (source.length > PERSONAL_TEXT_LIMIT) return { complete: false, findings: 0, text: null };
    const text = replace(source, find(source));
    const findings = find(text).length;
    return { complete: findings === 0, findings, text };
  } catch {
    return { complete: false, findings: 0, text: null };
  }
}
