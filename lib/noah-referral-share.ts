/** 紹介リンクの、画面と共有の側（作業票 402）。通信しない。お礼の量や、お金の誘いの言葉は、ここに書かない。 */
import { xCommentMax, xShareUrl, type ShareTarget } from './noah-detail-share.ts';
import { noahAgentShareUrl } from './noah-agent-share.ts';

export const noahReferralLinkUrl = (id: string, code: string) => `${noahAgentShareUrl(id)}&${new URLSearchParams({ r: code })}`;
/** 共有の文の先頭に、必ず付ける印。 */
export const noahReferralMark = (locale: string) => locale === 'en' ? '#ad' : 'PR';
type Card = NonNullable<ShareTarget['card']>;
/** 印の行を足した題。字の残りの数え方と、X へ渡す文の作り方は、ふつうの共有と同じ物を使う。 */
const marked = (card: Card, locale: string): Card => ({ ...card, title: `${noahReferralMark(locale)}\n${card.title}` });
export const noahReferralCommentMax = (card: Card, locale: string) => xCommentMax(marked(card, locale).title);
export function noahReferralShareText({ comment, title, locale }: { comment: string; title: string; locale: string }) {
  return [noahReferralMark(locale), comment.trim(), title].filter(Boolean).join('\n');
}
export function noahReferralXUrl(target: Pick<ShareTarget, 'name'> & { card: Card }, url: string, comment: string, locale: string) {
  const link = new URL(xShareUrl({ name: target.name, card: target.card }, url));
  const said = Array.from(comment.trim()).slice(0, noahReferralCommentMax(target.card, locale)).join('');
  link.searchParams.set('text', noahReferralShareText({ comment: said, title: target.card.title, locale }));
  return link.toString();
}
