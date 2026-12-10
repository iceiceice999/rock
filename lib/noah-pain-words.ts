/**
 * 困りごとから選ぶ（components/noah-pain-entrance.tsx）の道に出る、道具の定義の名前を、人の言葉にする（仕様書 250 の 3.4）。
 * 純粋な関数だけ。通信も保存もしない。元の名前は、画面の title 属性に残す（開発者が確かめられるように）。
 * 困りごとの見本の文（3.2）も、ここに置く（画面の部品と試験の両方が読むため）。
 */

/**
 * 見本の 3 つ（仕様書 250 の 3.2）。日本語で入れて、日本の人が使える道具（国も言葉も限らない物）に着く物だけ。
 * それぞれの文が着く道具は、tests/noah-pain-region.test.mjs が、本物の部品のカード（data/noah-part-cards.json）で確かめる。
 *  1. 買い物: FitCard（シャツのサイズごとの実寸）  2. 子育てと学び: Life Scenario（社会性と感情の学びの力の意味）  3. 手続き: IDPhoto.ai（証明写真の規格）
 */
export const NOAH_PAIN_EXAMPLES = [
  'ネットでシャツを買う時、サイズが合うか分からない。毎回15分くらい調べている。',
  '子どもの社会性と感情の学び（SEL）の力の意味を知りたい。調べるのに毎回10分かかる。',
  'パスポートの証明写真の大きさや決まりが分からない。調べるのに30分かかった。',
] as const;

/** 入れる物の名前（小文字にし、_ と - を空白にした物）→ 人の言葉（日本語・英語）。 */
const INPUT_LABELS: readonly (readonly [readonly string[], string, string])[] = [
  [['text', 'texto', 'message', 'mensaje', 'content', 'body'], '文', 'Text'],
  [['query', 'q', 'search', 'keyword', 'consulta'], '探したい言葉', 'Search words'],
  [['url', 'link', 'website'], '頁の URL', 'Page URL'],
  [['name', 'nombre'], '名前', 'Name'],
  [['date', 'fecha'], '日付', 'Date'],
  [['amount', 'price', 'monto'], '金額', 'Amount'],
  [['email'], 'メールアドレス', 'Email address'],
  [['phone', 'tel'], '電話番号', 'Phone number'],
  [['address'], '住所', 'Address'],
  [['city', 'location', 'place'], '場所', 'Place'],
  [['language', 'lang', 'locale'], '言葉', 'Language'],
  [['limit', 'count', 'max results'], '件数', 'Number of results'],
  [['file', 'image', 'photo'], 'ファイル', 'File'],
  [['id'], '番号', 'ID'],
  [['country'], '国', 'Country'],
  [['company', 'company name'], '会社の名前', 'Company name'],
];

const INPUT_LOOKUP: ReadonlyMap<string, readonly [string, string]> = new Map(
  INPUT_LABELS.flatMap(([names, ja, en]) => names.map((name) => [name, [ja, en] as const] as const)),
);

/** _ と - を空白にし、続いた空白を 1 つにする。 */
const spaced = (name: string) => String(name ?? '').replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ').trim();

/** 入れる物の名前を、人の言葉にする。表に無い名前は、_ と - を空白にして、そのまま返す。 */
export function noahPlainInputLabel(name: string, locale: 'ja' | 'en'): string {
  const plain = spaced(name);
  const found = INPUT_LOOKUP.get(plain.toLowerCase());
  return found ? found[locale === 'en' ? 1 : 0] : plain;
}

/** 道具の名前を、読みやすくする（comprobar_mensaje → comprobar mensaje、checkDomain → check Domain）。訳はしない（間違った訳を出さないため）。 */
export function noahPlainToolLabel(name: string): string {
  return String(name ?? '').replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/[_.-]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}
