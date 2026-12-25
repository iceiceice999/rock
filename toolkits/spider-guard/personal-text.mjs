/**
 * Spider: 学習に使う前の文から、氏名・連絡先・住所・鍵らしい文字列を消し、消した後の文をもう一度検査する（W-eve-own-llm-data-2）。
 *
 * - 決まった式だけ。通信も保存もしない。見つけた値は返さない（返すのは、消した後の文と、残った件数だけ）。
 * - 迷う時は消す側に倒す（学習の材料が減るのは、氏名が残るより軽い）。
 * - 消した後の文に、同じ検査をもう一度かける。0 件の時だけ complete が真。途中で止まったら complete は偽で、文は返さない。
 * - 式で見つけられない氏名はある（敬称・見出し・よくある名字のどれも無い、珍しい名前など）。0 件は「この検査では 0 件」の意味。
 */
import { detectSensitiveData } from './detector.mjs';

export const PERSONAL_TEXT_INSPECTION_VERSION = 'spider-personal-text/1';
/** 1 回に検査する文の長さの上限（候補）。超えたら、検査は終わらない。 */
export const PERSONAL_TEXT_LIMIT = 64_000;
export const PERSONAL_TEXT_MARKS = Object.freeze({ name: '〔氏名〕', contact: '〔連絡先〕', address: '〔住所〕', secret: '〔鍵〕' });
const MARKS = /〔(?:氏名|連絡先|住所|鍵)〕/gu;

/** よくある名字（2 文字以上）。後ろに名が続く時・区切りがある時に、氏名とみなす。1 文字の名字は、敬称か見出しがある時だけ見つける。 */
const SURNAMES = '佐藤|鈴木|高橋|田中|伊藤|渡辺|渡邊|渡部|山本|中村|小林|加藤|吉田|山田|佐々木|山口|松本|井上|木村|斎藤|齋藤|斉藤|清水|山崎|阿部|池田|橋本|山下|石川|中島|前田|藤田|小川|後藤|岡田|長谷川|村上|近藤|石井|坂本|遠藤|青木|藤井|西村|福田|太田|三浦|藤原|岡本|松田|中川|中野|原田|小野|田村|竹内|金子|和田|中山|石田|上田|森田|柴田|酒井|工藤|横山|宮崎|宮本|内田|高木|安藤|谷口|大野|丸山|今井|高田|藤本|武田|村田|上野|杉山|増田|平野|大塚|千葉|久保|松井|小島|岩崎|桜井|野口|松尾|野村|木下|菊地|菊池|佐野|大西|杉本|新井|浜田|市川|古川|水野|小松|島田|小山|高野|山内|西田|西川|五十嵐|北村|安田|中田|川口|平田|川崎|飯田|吉川|本田|久保田|沢田|辻本|関口|吉村|岩田|中西|服部|樋口|福島|川上|永井|松岡|田口|山中|森本|矢野|広瀬|秋山|石原|松下|大橋|松浦|吉岡|小池|馬場|浅野|荒木|大久保|野田|熊谷|黒田|川村|田辺|星野|大谷|尾崎|永田|松村|内藤|西山|大島|早川|平井|片山|横田|岡崎|荒井|鎌田|成田|宮田|小田|石橋|篠原|須藤|河野|大石|高山|栗原|伊東|松原|三宅|福井|大森|奥村|内山|片岡|望月|小沢|桑原';
const HONORIFIC = 'さん|サン|様|さま|殿|氏|くん(?![だでじな])|君|ちゃん|先生|先輩|部長|課長|係長|社長|店長';
/** 敬称が付いても、人の名前ではない言葉。 */
const NOT_NAMES = /^(?:皆|みな|お客|お母|お父|お兄|お姉|お子|お嬢|おじい|おばあ|母|父|兄|姉|奥|娘|息子|王|神|仏|患者|利用者|担当者|業者|相手|先方|本人|ご本人|学生|医者|看護師|店員|社員|顧客|取引先|貴|同|各|両|彼|諸|客|どなた|だれ|誰|たく|沢山|副|前|新|元|仕|模|多|一|異|華|摂|宮|御|代表取締役)$/u;
const NAME_CHARS = '\\p{Script=Han}々ヶ\\p{Script=Katakana}ー';
const PREFECTURE = '(?:北海道|東京都|京都府|大阪府|(?:青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)県)';
const NUMBER = '(?:[0-9]{1,5}|[一二三四五六七八九十百]{1,5})';

/** 全角・見えない文字・横線の違いをそろえてから検査する（「０９０－…」「taro＠…」も見つけるため）。 */
function normalize(text) {
  return text
    .normalize('NFKC')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/gu, '')
    .replace(/(?<=[0-9)])[ \t]{0,2}[\u2010-\u2015\u2212ー―][ \t]{0,2}(?=[0-9(])/gu, '-');
}

const RULES = [
  // 連絡先
  ['contact', /(?<![\w.])\+?\(?\d{1,4}\)?(?:[ .()-]{1,2}\d{1,4}){2,4}(?![\w])/gu, (m) => {
    const digits = m[0].replace(/\D/gu, '');
    // 日付（2026-12-25・2026.12.25）は、電話番号ではない。
    if (/^(?:19|20)\d{2}([-./ ])\d{1,2}\1\d{1,2}$/u.test(m[0])) return false;
    return digits.length >= 9 && digits.length <= 15 && (/^\s*[+(]?\(?0/u.test(m[0]) || m[0].startsWith('+') || /^\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}$/u.test(m[0]));
  }],
  ['contact', /(?<![\w.-])0\d{9,10}(?![\w-])/gu],
  ['contact', /[^\s@、。,;:()<>「」]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,6}/gu],
  ['contact', /(?<![\w@./])@[A-Za-z0-9_][A-Za-z0-9_.]{2,29}/gu],
  ['contact', /(?<=(?:LINE|ライン|Skype|Discord|Instagram|インスタ|Twitter|カカオ)[ \t]{0,3}(?:の)?[ \t]{0,3}(?:ID|アカウント|id)[ \t]{0,3}(?:は|[:=])[ \t]{0,3})[A-Za-z0-9_.@#-]{3,64}/giu],
  // 住所
  ['address', /〒?[ \t]{0,3}(?<![\w-])\d{3}-\d{4}(?![\d-]|[ \t]{0,3}[円個件名%])/gu],
  ['address', new RegExp(`${PREFECTURE}[ \\t]{0,3}[^\\s、。,;:()「」〔〕]{1,12}?(?:市|区|郡|町|村)(?:[^\\n、。,;()「」〔〕]{0,40}?${NUMBER}(?:[ \\t]{0,3}(?:丁目|番地?|号室?|階|F|-|の)[ \\t]{0,3}${NUMBER}?){0,6})?`, 'gu')],
  ['address', new RegExp(`[${NAME_CHARS}ぁ-ん]{1,10}(?:市|区|郡|町|村)[${NAME_CHARS}ぁ-ん]{0,16}[ \\t]{0,3}${NUMBER}[ \\t]{0,3}(?:丁目|番地?|-[0-9]{1,5})(?:[ \\t]{0,3}(?:-|の)?[ \\t]{0,3}${NUMBER}(?:丁目|番地?|号室?)?){0,4}`, 'gu')],
  ['address', new RegExp(`[${NAME_CHARS}]{1,10}[0-9]{1,2}(?:-[0-9]{1,4}){2}(?![0-9-])`, 'gu')],
  ['address', new RegExp(`[${NAME_CHARS}]{1,10}${NUMBER}丁目(?:[ \\t]{0,3}${NUMBER}(?:番地?|号|-[0-9]{1,5})?){0,4}`, 'gu')],
  ['address', /(?<=(?:住所|所在地|address)[ \t]{0,3}(?:は|[:=])[ \t]{0,3})[^\n、。,;〔〕]{2,80}/giu],
  ['address', /(?<!\w)\d{1,6}[ \t]{1,3}(?:[A-Z][A-Za-z'.]{0,30}[ \t]{1,3}){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl)(?![A-Za-z])\.?/gu],
  // 氏名
  ['name', /(?<=(?:氏名|お?名前|本名|フルネーム|担当者?|宛名|差出人|署名|代表者|申込者|契約者|患者名|顧客名)[ \t]{0,3}(?:は|[:=])[ \t]{0,3})[^\s、。,;:()「」〔〕][^\n、。,;:()「」〔〕]{0,30}?(?=です|と申|$|[\n、。,;:()「」〔])/gmu,
    (m) => !/^(?:未定|なし|無し|不明|要確認|空欄|未記入|unknown|none|tbd)$/iu.test(m[0].trim())],
  ['name', /(?<=(?<![A-Za-z])(?:full name|name|contact person|attn|signed)[ \t]{0,3}[:=][ \t]{0,3})[^\s,;:()〔〕][^\n,;:()〔〕]{0,40}/giu,
    (m) => !/^(?:unknown|none|tbd|n\/a)$/iu.test(m[0].trim())],
  ['name', /(?<=(?:[Mm]y name is|I am called|[Tt]his is)[ \t]{1,3})[A-Z][a-z'’-]{1,30}(?:[ \t]{1,3}[A-Z][a-z'’-]{1,30}){0,2}/gu],
  ['name', /(?<![A-Za-z])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?[ \t]{1,3}[A-Z][A-Za-z'’-]{1,30}(?:[ \t]{1,3}[A-Z][A-Za-z'’-]{1,30}){0,2}/gu],
  ['name', new RegExp(`(?:私|わたし|僕|俺)?(?:は|の名前は)[ \\t]{0,3}([${NAME_CHARS}]{2,8}(?:[ \\t][${NAME_CHARS}]{1,6})?)(?=と申します|といいます|と言います)`, 'gu'), null, 1],
  ['name', new RegExp(`([${NAME_CHARS}]{1,8}(?:[ \\t・][${NAME_CHARS}]{1,6})?|[A-Z][A-Za-z'’-]{1,30}(?:[ \\t]{1,3}[A-Z][A-Za-z'’-]{1,30}){0,2}|[ぁ-ん]{2,4})[ \\t]{0,3}(?=(?:${HONORIFIC})(?!々))`, 'gu'),
    // 敬称の手前に区切りなしで付いた言葉（「本日佐藤さん」）も、まとめて消す側に倒す。
    (m) => !NOT_NAMES.test(m[1].trim()), 1],
  ['name', new RegExp(`(?:${SURNAMES})(?![市区町村県駅])(?:[ \\t]?[\\p{Script=Han}々]{1,3}(?:[ぁ-ん]{0,2}(?![ぁ-ん])|(?=[ぁ-ん、。\\s]|$))|[ \\t][${NAME_CHARS}ぁ-ん]{1,6})?`, 'gu')],
];

/** 検知した範囲（重なりはまとめる）。値は入れない。 */
function find(text) {
  const spans = [];
  const push = (kind, start, end) => {
    // もう印だけになっている所は、数えない（「password: 〔鍵〕」の印を、鍵としてもう一度数えない）。
    if (end > start && text.slice(start, end).replace(MARKS, '').trim()) spans.push({ kind, start, end });
  };
  for (const finding of detectSensitiveData(text)) push(finding.kind === 'secret' ? 'secret' : 'contact', finding.start, finding.end);
  for (const [kind, pattern, accept, group] of RULES) {
    for (const match of text.matchAll(pattern)) {
      if (accept && !accept(match)) continue;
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
    const text = replace(source, find(source));
    const findings = find(text).length;
    return { complete: findings === 0, findings, text };
  } catch {
    return { complete: false, findings: 0, text: null };
  }
}
