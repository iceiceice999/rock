import type { Work } from './eve-creator-routing.ts';

export const privateSource = /大学|研究|論文|実験|勤務|職場|社内|仕事中|仕事[での]|業務|共同|未発表|顧客|機密|秘密|個人情報|職務|サイドタスク|クライアント|特許|NDA/iu;
export function reviewCopy(w: Work) {
  const data = [w.title, w.brief, w.sample, w.by].join('\n').normalize('NFKC');
  if (/@|https?:|(?:\d[ -]?){9}|パスワード|APIキー|顧客名|社外秘|未発表|機密|被験者|社内限定|氏名|生データ|NDA/iu.test(data))
    return '非公開資料や連絡先の可能性があります。公開用の表現だけに直してください。';
  if (w.medium === 'method') {
    if (!w.cleared?.affiliation || !w.cleared?.publication || !w.cleared?.privacy)
      return '所属先・共同権利、公表の許可、再識別の危険を確認するまで、研究由来の資料は保留します。';
    if (!w.brief.trim() || !w.sample.trim() || w.brief.trim()===w.sample.trim() || privateSource.test(data))
      return '元の資料を入れず、公開できる一般則と、別に作った架空の使用例を入力してください。';
  }
  if (w.medium === 'affiliate' && (!w.ownSite || !w.affiliateApproved || !w.brief.trim()))
    return '管理するサイト・案件ごとの提携許可・広告表示・条件と紹介内容を確認してください。';
  return w.exclusive ? '独占・先行配信や契約の制限を確認するまで、他の掲載先への準備を止めます。' : '';
}
