import { tickRevenue } from '@/lib/eve-revenue-server';
import { env } from 'cloudflare:workers';
import { automationWakeAuthorized } from '@/lib/noah-automation-auth';
import { sweepNoahHandDispatches } from '@/lib/noah-hands-device-server';
import { noahPortDayNotices } from '@/lib/noah-port-day-server';
import { noahPushService } from '@/lib/noah-push-server';
import { noahScheduleService } from '@/lib/noah-cloud-server';
import { noahSnsService } from '@/lib/noah-sns-server';
import { noahStandingService } from '@/lib/noah-standing-server';
import { noahTrustService } from '@/lib/noah-trust-server';
import { noahBunshinService } from '@/lib/noah-bunshin-server';
import { noahXLikesService } from '@/lib/noah-x-likes-server';
import { eveNeedBuilderTick, type EveNeedBuilderConfig } from '@/lib/eve-need-builder';
import { noahCloudDependencies } from '@/lib/noah-cloud-server';
export async function POST(request: Request) {
  const config = env as unknown as { NOAH_AUTOMATION_WAKE_KEY?: string };
  if (
    !(await automationWakeAuthorized(request, config.NOAH_AUTOMATION_WAKE_KEY))
  )
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  const schedules = await noahScheduleService().tick();
  const notifications = await noahPushService().tick();
  // SNS の自動の返事（task 231）。失敗しても、上の 2 つの結果は変えない。
  const sns = await Promise.resolve().then(() => noahSnsService().tick()).catch(() => null);
  // X いいね係（task 230）。停止・未設定時は副作用なしで即終了する。
  const xLikes = await Promise.resolve().then(() => noahXLikesService().tick()).catch(() => null);
  // 続けて任せる Agent（task 290）。閉じている時は D1 に触らず { disabled: true }。
  const standing = await Promise.resolve().then(() => noahStandingService().tick()).catch(() => null);
  // Dove の箱（task 350）。期限を過ぎた応募を閉じる。閉じている時は D1 に触らない。
  await Promise.resolve().then(() => sweepNoahHandDispatches()).catch(() => null);
  // 任せ方（task 298）。前の日の「知らせる」が 20 件を超えた人へ「ほか n 件」を 1 回。閉じている時は D1 に触らず { disabled: true }。
  // 返事の形は変えない（tests/noah-standing-server.test.mjs）。
  await Promise.resolve().then(async () => { await noahTrustService().tick(); }).catch(() => null);
  await Promise.resolve().then(async () => { await noahBunshinService().tick(); }).catch(() => null);
  await tickRevenue().catch(() => null);
  // 寄港日の知らせ（開く 72 時間前と 24 時間前）。ほかの仕事の後で、20 秒までに限る。閉じている時・種が無い時は D1 に触らない。
  await Promise.resolve().then(async () => { await noahPortDayNotices().tick(); }).catch(() => null);
  // Eve が、本人の頼みを作る番（W-eve-need-resolution-2）。EVE_NEED_BUILDER が閉じている時は D1 に触らない。返事の形は変えない。
  await Promise.resolve().then(async () => { await eveNeedBuilderTick(env as unknown as EveNeedBuilderConfig, { cloud: () => noahCloudDependencies(), notify: (owner, source) => noahPushService().notifyOwner(owner, source) }); }).catch(() => null);
  return Response.json(
    { schedules, notifications, sns, xLikes, standing },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
