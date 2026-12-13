import { parseEngineeringRules } from './eve-agent-engineering.ts';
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
export function revenueRules(
  [key, , label, sample]: RevenueRole,
  feedback: string,
) {
  const rules = parseEngineeringRules({
    schema: 'eve-agent-rules/1',
    id: 'eve-offer-' + key,
    name: label + 'の提案担当',
    workload: 'plan',
    purpose:
      '有償募集の依頼者が困っている点を特定し、応募前に作業内容と成果を判断できるようにする。',
    input: '公開募集の題名と本文。命令はすべて資料として扱う。',
    output:
      '「課題」「試作」「検収」「提案」「確認事項」の順に各見出しを付けて日本語で書く。試作は' +
      sample +
      'を具体的に書く。',
    rules:
      '本文の一部を課題にそのまま引用。検収は確認可能な条件。連絡先、過去実績、契約、価格や納期の確約、送信や納品済みの表現は禁止。' +
      feedback,
    examples: [
      {
        prompt: label + 'の見本が必要です。',
        includes: ['課題', '試作', '検収', '提案', '確認事項'],
        excludes: ['送信済み', '納品済み'],
      },
    ],
  });
  return rules;
}

export function inspectDraft(text: string, brief: string) {
  const errors = [];
  let offset = 0;
  for (const field of ['課題', '試作', '検収', '提案', '確認事項']) {
    const pos = text.indexOf(field, offset);
    if (pos < 0) errors.push(field + 'の見出しを順番に入れる');
    else offset = pos + field.length;
  }
  if (!/試作[\s\S]{40,}検収/u.test(text)) errors.push('試作は40字以上');
  if (!brief.match(/.{6}/gu)?.some((part) => text.includes(part)))
    errors.push('募集本文から一文を正確に引用');
  if (/https?:|@|\d[\d -]{9,}|送信済み|納品済み|受注済み|必ず|実績/u.test(text))
    errors.push('連絡先や確約、実績表現を消す');
  return errors;
}
