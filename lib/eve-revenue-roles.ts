export type RevenueRole = [string, RegExp, string, string];
export const roles: RevenueRole[] = [
  [
    'web',
    /web制作|ホームページ|サイト制作|html|wordpress|lp制作|フロントエンド/i,
    'Web制作',
    'ページの見出しと導線案',
  ],
  [
    'code',
    /システム開発|プログラミング|python|javascript|typescript|アプリ開発|自動化/i,
    '開発',
    '処理手順とテスト例',
  ],
  [
    'writing',
    /ライティング|記事作成|執筆|校正|文章作成/,
    '執筆',
    '記事構成と書き出し',
  ],
  [
    'slides',
    /資料作成|資料制作|パワーポイント|powerpoint|スライド/i,
    '資料作成',
    'スライド構成と冒頭の原稿',
  ],
  [
    'design',
    /バナー|ロゴ制作|グラフィックデザイン|イラスト制作/,
    'デザイン',
    '構図と配色の案',
  ],
  ['video', /動画編集|映像制作|動画制作/, '動画制作', 'カット割りと字幕案'],
  ['translation', /翻訳|英訳|和訳/, '翻訳', '訳語の候補と確認点'],
];

export function prioritize<T extends { title: string; category: string }>(
  cards: T[],
  key?: string,
) {
  const role = roles.find(([id]) => id === key);
  if (!role) return cards;
  const score = (card: T) =>
    Number(role[1].test(card.category + ' ' + card.title));
  return [...cards].sort((a, b) => score(b) - score(a));
}
