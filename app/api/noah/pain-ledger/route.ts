import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/fund-store';
import { NOAH_OPEN_DATA_LIMITS } from '@/lib/noah-open-data';
import { createNoahPainLedgerApi, noahOpenDataEnabled, noahOpenPainShared } from '@/lib/noah-pain-ledger';
// 負の台帳（task 153 の 6・W-noah-data-commons-1〜3・5）。保存先は D1 の表 noah_pain_records。表を足す前は R2 の前の物。lib/noah-pain-ledger.ts。
// 公開の表（?view=open）は、NOAH_OPEN_DATA が on の時だけ。開けるのは本人だけ。人数の下限（3 人。候補）と、カードにある型と道だけに絞る事（knownOnly）は、設定に関係なく効く。
const handler = (request: Request) => {
  const config = env as unknown as { BUCKET?: R2Bucket; DB?: D1Database; NOAH_OPEN_DATA?: string };
  return createNoahPainLedgerApi({
    authenticate: requestUser, bucket: config.BUCKET, db: config.DB,
    minPeople: NOAH_OPEN_DATA_LIMITS.minPeople, openData: noahOpenDataEnabled(config), knownOnly: true, openCache: noahOpenPainShared,
  })(request);
};
export const GET = handler;
export const POST = handler;
