/**
 * クラウドワークスの公開の仕事の頁（新着の一覧と 1 件）を読む（docs/services/noah-earn-venues.md）。
 * - ログインしない。読むのは公開の頁だけ。robots.txt が断っている所（/proposals/ など）には触らない。
 * - 一覧は、頁の中の id="vue-container" の data（JSON）から。1 件は、class="job_offer_detail_table" の文字から。
 * - 依頼者の名前と紹介は、取り出さない。取れない項目は null のままにして、推測で埋めない。
 */
import { CoconalaPageError as GigPageError, findHtml, htmlText, readHtml, readPublicGigHtml } from './noah-coconala-pages.ts';
import type { GigPosting } from './sky-gig-desk.ts';

export const CROWDWORKS_BOARD_URL = 'https://crowdworks.jp/public/jobs?order=new';
export const crowdworksJobUrl = (id: string) => `https://crowdworks.jp/public/jobs/${id}`;
export type CrowdworksCard = { requestId: string; title: string; category: string; open: boolean; url: string; budgetMinYen: number | null; budgetMaxYen: number | null; closesOn: string | null; digest: string };

type Json = Record<string, unknown>;
const object = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const yen = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

/** 読むのは「固定の金額の仕事」だけ。時給・コンペ・1 件数十円の作業は、応募の形が違うので外す。 */
export function readCrowdworksBoard(html: string): CrowdworksCard[] {
  const data = findHtml(readHtml(html), (node) => node.attrs.get('id') === 'vue-container')?.attrs.get('data');
  let offers: unknown;
  try { offers = object(object(JSON.parse(data ?? '')).searchResult).job_offers; } catch { offers = null; }
  if (!Array.isArray(offers)) throw new GigPageError('PAGE_BOARD', 'クラウドワークスの一覧を読み取れませんでした。頁の形が変わった可能性があります。');
  const cards = new Map<string, CrowdworksCard>();
  for (const item of offers) {
    const offer = object(object(item).job_offer), payment = object(object(item).payment), fixed = payment.fixed_price_payment;
    const requestId = typeof offer.id === 'number' || typeof offer.id === 'string' ? String(offer.id) : '', title = typeof offer.title === 'string' ? offer.title.trim().slice(0, 200) : '';
    if (!/^[1-9][0-9]{0,11}$/u.test(requestId) || title.length < 2 || !fixed || cards.has(requestId)) continue;
    const [min, max] = [yen(object(fixed).min_budget), yen(object(fixed).max_budget)];
    cards.set(requestId, {
      requestId, title, category: '', open: offer.status === 'released' && offer.is_login_required !== true, url: crowdworksJobUrl(requestId),
      budgetMinYen: min, budgetMaxYen: max, closesOn: typeof offer.expired_on === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(offer.expired_on) ? offer.expired_on : null,
      digest: typeof offer.description_digest === 'string' ? offer.description_digest : '',
    });
  }
  return [...cards.values()];
}

export function postingFromCrowdworksPage(html: string, card: CrowdworksCard): GigPosting {
  const table = findHtml(readHtml(html), (node) => node.classes.includes('job_offer_detail_table'));
  const body = htmlText(table).trim();
  if (body.length < 10) throw new GigPageError('PAGE_BRIEF', '仕事の詳細を読み取れませんでした。頁の形が変わった可能性があります。');
  return {
    id: `crowdworks_${card.requestId}`, channel: 'crowdworks', url: card.url, title: card.title, category: null, body: body.slice(0, 12_000),
    budgetMinYen: card.budgetMinYen, budgetMaxYen: card.budgetMaxYen, closesOn: card.closesOn, deliveryOn: null, applicants: null, clientRequiresNda: /機密保持契約|NDA/iu.test(body.normalize('NFKC')),
  };
}

export async function readCrowdworksPublicPage(url: string, fetcher: typeof fetch = fetch) {
  if (url !== CROWDWORKS_BOARD_URL && !/^https:\/\/crowdworks\.jp\/public\/jobs\/[1-9][0-9]{0,11}$/u.test(url))
    throw new GigPageError('PAGE_URL', 'クラウドワークスの公開の一覧か、1 件の頁だけを読めます。');
  return readPublicGigHtml(url, 'クラウドワークス', fetcher);
}
