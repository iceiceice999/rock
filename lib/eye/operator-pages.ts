/**
 * 運営の頁の一覧（app/noah/review の下。作業票 291 の続き・W-noah-eye-3）。入口は Eye の 1 つ:
 * /eye?for=avokado のメニュー（app/eye/page.tsx）と、運営者にだけ出る帯の「ページ」の「運営」の組（lib/eye/kit.ts）。
 * 中に入れるかは、今までどおり app/noah/review/layout.tsx が確かめる（ここは名前と住所だけ。権限ではない）。
 * 頁を足したら、ここにも足す（足し忘れると tests/noah-eye-entry.test.mjs が落ちる）。
 * 普通の頁で読まれる noah-parts.ts からは import しない（普通の頁に、運営の物を 1 つも送らない）。
 */
import { mainPageStatus } from '../../services/sky-web/main-page-policy.mjs';

export type EyeOperatorPage = { href: string; ja: string; en: string; note: string };
export const EYE_OPERATOR_PAGES: readonly EyeOperatorPage[] = [
  { href: '/noah/review', ja: '掲載の審査', en: 'Listing review', note: '申請の確認、棚、試行の段階' },
  { href: '/noah/review/intake', ja: 'Agentの掲載管理', en: 'Agent intake', note: '集めた Agent を一覧に載せる・外す' },
  { href: '/noah/review/pins', ja: '図解ピンの審査', en: 'Pin review', note: '図解を公開する前の確認' },
  { href: '/noah/review/stats/internal', ja: 'Agentの種類と利用', en: 'Agent stats', note: '種類ごとの数と、使われ方' },
  { href: '/noah/review/support', ja: '作る人への支援の候補', en: 'Support candidates', note: '計算量あたりの稼ぎの記録' },
  { href: '/noah/review/business', ja: '稼ぎ方の設計図', en: 'Business blueprints', note: '工程ごとに、だれが手を動かすか' },
  { href: '/noah/review/fund', ja: 'Eve のファンド', en: 'Eve fund (paper)', note: '見込みと実績の記録。お金は動かさない' },
  { href: '/noah/review/teikibin', ja: '定期便の台帳', en: 'Subscription ledger', note: '入金・締め・払い出し' },
  { href: '/noah/review/akira', ja: 'アキラ決済の帳簿', en: 'Akira payments ledger', note: '監査・締め・集金・返金' },
];
/** 本番で開けるか。公開の道の一覧に無い頁は、本番の入口が 404 にする（/eye のメニューと同じ決め方。一覧に足されたら、注意は自動で消える）。 */
export const eyeOperatorPageOpen = (href: string) => mainPageStatus(href) === 200;
/** 帯の「ページ」に足す「運営」の組。運営者でなければ空。 */
export const eyeOperatorPages = (operator: boolean): readonly EyeOperatorPage[] => (operator ? EYE_OPERATOR_PAGES : []);
