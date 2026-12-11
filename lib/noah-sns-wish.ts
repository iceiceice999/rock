/**
 * SNS の一言を、既存の固定テンプレートへローカルで寄せる。
 * LLM・保存・通信は行わず、合わなければ null（Eve の相談へ）にする。
 */
export type NoahSnsWishTemplateId = 'link-dm' | 'faq' | 'dm-ack' | 'mention' | 'inbox' | 'after-hours';

export function noahSnsTemplateForWish(value: string): NoahSnsWishTemplateId | null {
  const wish = value.normalize('NFKC').trim();
  if (!wish) return null;
  if (/(?:詳しく|リンク|URL|url)/u.test(wish)) return 'link-dm';
  if (/(?:呼ばれ|メンション|mention|@)/iu.test(wish)) return 'mention';
  if (/(?:受け取り箱|共有|あとで読む|保存)/u.test(wish)) return 'inbox';
  if (/(?:夜|朝早く|営業時間の外|時間外)/u.test(wish)) return 'after-hours';
  if (/(?:営業時間|場所|値段|料金|質問)/u.test(wish)) return 'faq';
  if (/(?:DM|メッセージ|受け取|返事)/iu.test(wish)) return 'dm-ack';
  return null;
}
