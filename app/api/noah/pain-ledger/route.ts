import { env } from 'cloudflare:workers';
import partCards from '@/data/noah-part-cards.json';
import { requestUser } from '@/lib/fund-store';
import { NOAH_OPEN_MIN_PEOPLE, noahOpenDataOn } from '@/lib/noah-open-data';
import { createNoahPainLedgerApi } from '@/lib/noah-pain-ledger';
import type { NoahPartCard } from '@/lib/noah-part-cards';
// 負の台帳（task 153 の 6）と、みんなの困りごとの表（設定 NOAH_OPEN_DATA。既定は閉）。lib/noah-pain-ledger.ts。
// 集計を 10 分置くので、入口は 1 回だけ作って使い回す。3 人に満たない行は、設定に関係なく出さない。
let api: ReturnType<typeof createNoahPainLedgerApi> | null = null;
const handler = (request: Request) => {
  const config = env as unknown as { BUCKET?: R2Bucket; DB?: D1Database; NOAH_OPEN_DATA?: string };
  api ??= createNoahPainLedgerApi({
    authenticate: requestUser, bucket: config.BUCKET, db: config.DB, minPeople: NOAH_OPEN_MIN_PEOPLE,
    cards: partCards.cards as NoahPartCard[], openData: () => noahOpenDataOn(config.NOAH_OPEN_DATA),
  });
  return api(request);
};
export const GET = handler;
export const POST = handler;
export const PATCH = handler;
