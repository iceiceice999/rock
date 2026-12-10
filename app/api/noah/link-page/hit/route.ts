import { noahLinkPageHitRequest } from '@/lib/noah-profile-sharing-server';

// リンクのページの数（task 233 の手順 5）。返すのは 204 だけ。数だけを保存する（lib/noah-link-page-stats.ts）。
export const POST = noahLinkPageHitRequest;
