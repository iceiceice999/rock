/**
 * 「最初の入金」に数える売り場の一覧（R-noah-free-paid-03。どの稼ぎ方でもよい）。担当者は、この一覧から選ぶ。
 * 自由に書かせないのは、同じ着金が `lancers` と `www-lancers` のように 2 つの名前で 2 件にならないようにするため。
 * 仕事の売り場は lib/noah-hands.ts の表の、売り場の印の ID（正本）。広告の収益と、自分で売る物の売り場は、lib/noah-business.ts の NOAH_ACCOUNTS と同じ ID。
 */
import { NOAH_VENUES } from './noah-hands.ts';

const JOB = Object.values(NOAH_VENUES).map(({ account, label }) => [account, label.replace(/の(?:公開の)?(?:募集|仕事)$/u, '')] as const);
const OTHER = [
  ['asp-a8', 'A8.net'], ['asp-moshimo', 'もしもアフィリエイト'], ['asp-afb', 'afb'], ['asp-accesstrade', 'アクセストレード'], ['asp-valuecommerce', 'バリューコマース'],
  ['amazon-associates', 'Amazonアソシエイト'], ['rakuten-affiliate', '楽天アフィリエイト'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'],
  ['note', 'note'], ['brain', 'Brain'], ['gumroad', 'Gumroad'], ['booth', 'BOOTH'], ['pixta', 'PIXTA'], ['adobe-stock', 'Adobe Stock'], ['line-creators', 'LINE Creators Market'],
  ['udemy', 'Udemy'], ['amazon-kdp', 'Amazon KDP'], ['suzuri', 'SUZURI'], ['shopify', 'Shopify'],
] as const;
export const NOAH_EARNING_VENUES: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries([...JOB, ...OTHER]));
export const isNoahEarningVenue = (value: unknown): value is string => typeof value === 'string' && Object.hasOwn(NOAH_EARNING_VENUES, value);
