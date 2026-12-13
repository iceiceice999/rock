import { tickRevenue } from '@/lib/eve-revenue-server';
import { env } from 'cloudflare:workers';
import { automationWakeAuthorized } from '@/lib/noah-automation-auth';
import { noahPushService } from '@/lib/noah-push-server';
import { noahScheduleService } from '@/lib/noah-cloud-server';
import { noahSnsService } from '@/lib/noah-sns-server';
import { noahStandingService } from '@/lib/noah-standing-server';
import { noahXLikesService } from '@/lib/noah-x-likes-server';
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
  await tickRevenue().catch(() => null);
  return Response.json(
    { schedules, notifications, sns, xLikes, standing },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
