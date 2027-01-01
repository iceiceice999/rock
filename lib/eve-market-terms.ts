/**
 * 日本語の目的から、外部の公開検索に使える定型語を端末内で選ぶ。
 * 設計は docs/services/eve-design-architecture-20261229.md の小さな対訳表。
 * noah-search-terms.ts の「文字起こし」「商品出品」などの呼び名を共有する。
 * 既存の一覧内検索は未知語を原文で返し、英語の語幹も使うので、外部向けには
 * ここで固定した語句だけを返す。自由文の翻訳、否定や依頼の意図の判定は行わない。
 * 候補があることは、検索・外部送信・実行の許可や需要の証拠にはならない。
 */
export type EveMarketTerm = { id: string; ja: string; en: string; zh: string };

const dictionary: readonly (readonly [RegExp, EveMarketTerm])[] = [
  [/記事|ブログ|ライティング|原稿執筆|コラム|執筆/u,
    { id: 'article', ja: '記事執筆', en: 'article writing', zh: '文章写作' }],
  [/編集|校正|校閲|推敲|リライト|誤字|脱字|文章を直/u,
    { id: 'editing', ja: '文章校正', en: 'text proofreading', zh: '文本校对' }],
  [/表計算|表データ|表整理|表の整理|表を整理|表に(?:する|し|まとめ|整理)|一覧(?:表|化|に)|データ(?:の|を)?(?:整理|整形|入力|集計|転記)|名簿|スプレッドシート|エクセル|Excel|CSV|XLSX/iu,
    { id: 'table', ja: '表データ 整理', en: 'spreadsheet data cleaning', zh: '电子表格 数据清洗' }],
  [/翻訳|多言語|英訳|和訳|中訳|訳し|訳す|ローカライズ|(?:英|中国|日本|韓国)語(?:版|に(?:変換|直|して))/u,
    { id: 'translation', ja: '多言語翻訳', en: 'multilingual translation', zh: '多语言翻译' }],
  [/商品(?:の)?(?:説明|紹介|ページ|詳細|コピー)|製品(?:の)?(?:説明|紹介)|商品文/u,
    { id: 'product', ja: '商品説明文 作成', en: 'product description writing', zh: '商品描述 文案生成' }],
  [/販促|販売促進|広告|集客|宣伝|マーケティング|キャッチコピー|メルマガ|SNS投稿|SNSの投稿/iu,
    { id: 'marketing', ja: '販促コピー', en: 'marketing copywriting', zh: '营销文案' }],
  [/調査|リサーチ|調べ(?:る|て|たい|物)|市場分析|競合分析|比較表|価格比較/u,
    { id: 'research', ja: '市場調査 競合分析', en: 'market research competitor analysis', zh: '市场调研 竞品分析' }],
  [/手順書|マニュアル|取扱説明書|操作説明|使い方ガイド|作業手順/u,
    { id: 'manual', ja: '手順書 作成', en: 'step by step guide creation', zh: '操作手册 编写' }],
  [/テンプレート|テンプレ|雛形|ひな形|ひな型|チェックリスト/u,
    { id: 'template', ja: '業務テンプレート', en: 'business document templates', zh: '办公文档模板' }],
  [/PDF(?:の|から|を|、|\s)*(?:ページ|本文|文字|テキスト|抽出|逐頁)|(?:本文|テキスト|文字)(?:の)?抽出.{0,8}PDF/iu,
    { id: 'pdf', ja: 'PDF ページ別 本文抽出', en: 'pdf extract text per page', zh: 'PDF 逐页 提取 文本' }],
  [/文字起こし|文字おこし|書き起こし|書きおこし|テープ起こし|音声認識|音声を文字/u,
    { id: 'transcription', ja: '音声 文字起こし', en: 'speech to text', zh: '语音转文字' }],
  [/字幕|テロップ|SRTファイル/iu,
    { id: 'captions', ja: '字幕作成', en: 'subtitle generation', zh: '字幕生成' }],
  [/商品出品|商品を出品|商品登録|商品を登録|一括出品|出品代行|出品文/u,
    { id: 'listing', ja: '商品 一括出品', en: 'bulk product listing', zh: '商品批量上架' }],
  [/よくある質問|問い合わせ対応|問合せ対応|FAQ|質問集/iu,
    { id: 'faq', ja: 'よくある質問 作成', en: 'FAQ generation', zh: '常见问题 生成' }],
  [/請求書|インボイス/u,
    { id: 'invoice', ja: '請求書 作成', en: 'invoice generation', zh: '账单生成' }],
  [/議事録|会議録|会議(?:の|を)?(?:要約|まとめ)/u,
    { id: 'meeting', ja: '議事録 作成', en: 'meeting minutes', zh: '会议纪要' }],
];

/** 先に現れた用途から各 1 件。未登録なら空。入力・一致部分・固有名は返さない。 */
export function eveMarketTerms(text: string): EveMarketTerm[] {
  const input = text.normalize('NFKC');
  return dictionary
    .map(([pattern, term]) => ({ at: input.search(pattern), term }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(({ term }) => ({ ...term }));
}
