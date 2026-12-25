import { noahLinkMarketRequest } from '@/lib/noah-profile-sharing-server';

// リンクのページの市場の数（W-eve-link-page-8）。運営の人だけ。週ごとの数だけを返す（lib/noah-link-market.ts）。
export const GET = noahLinkMarketRequest;
