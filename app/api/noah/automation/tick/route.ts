import { tickRevenue } from '@/lib/eve-revenue-server';
import { env } from 'cloudflare:workers';
import { eveLearningService } from '@/lib/eve-learning-server';
import { automationWakeAuthorized } from '@/lib/noah-automation-auth';
import { sweepNoahHandDispatches } from '@/lib/noah-hands-device-server';
import { tickNoahLinkUses } from '@/lib/noah-link-use-server';
import { noahMandateDigestTick } from '@/lib/noah-daily-digest-server';
import { noahIdentitySealKeeper } from '@/lib/noah-identity-seal-server';
import { sweepNoahMandateTerms } from '@/lib/noah-hand-terms-server';
import { sweepNoahHandsAfter } from '@/lib/noah-hands-after-service';
import { noahPortDayNotices } from '@/lib/noah-port-day-server';
import { stepNoahProposalScoring } from '@/lib/noah-proposal-scoring-server';
import { noahPushService } from '@/lib/noah-push-server';
import { noahScheduleService } from '@/lib/noah-cloud-server';
import { noahSnsService } from '@/lib/noah-sns-server';
import { noahStandingService } from '@/lib/noah-standing-server';
import { noahTrustService } from '@/lib/noah-trust-server';
import { noahBunshinService } from '@/lib/noah-bunshin-server';
import { noahXLikesService } from '@/lib/noah-x-likes-server';
import { noahReferralService } from '@/lib/noah-referral-server';
import { eveNeedBuilderTick, type EveNeedBuilderConfig } from '@/lib/eve-need-builder';
import { noahCloudDependencies } from '@/lib/noah-cloud-server';
export async function POST(request: Request) {
  const config = env as unknown as { NOAH_AUTOMATION_WAKE_KEY?: string; EVE_TELEGRAM_KEY?: string };
  if (
    !(await automationWakeAuthorized(request, config.NOAH_AUTOMATION_WAKE_KEY))
  )
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  // 1 つの段が落ちても、後ろの段を動かす。記録には、落ちた段の名前だけを残す（中身や本人の事は出さない）。
  const failed = (stage: string) => () => {
    console.error(JSON.stringify({ event: 'noah-tick', stage, outcome: 'error' }));
    return null;
  };
  const schedules = await Promise.resolve().then(() => noahScheduleService().tick()).catch(failed('schedules'));
  const notifications = await Promise.resolve().then(() => noahPushService().tick()).catch(failed('notifications'));
  // SNS の自動の返事（task 231）。失敗しても、上の 2 つの結果は変えない。
  const sns = await Promise.resolve().then(() => noahSnsService().tick()).catch(() => null);
  // X いいね係（task 230）。停止・未設定時は副作用なしで即終了する。
  const xLikes = await Promise.resolve().then(() => noahXLikesService().tick()).catch(() => null);
  // 続けて任せる Agent（task 290）。閉じている時は D1 に触らず { disabled: true }。
  const standing = await Promise.resolve().then(() => noahStandingService().tick()).catch(() => null);
  // Dove の箱（task 350）。期限を過ぎた応募を閉じる。閉じている時は D1 に触らない。
  await Promise.resolve().then(() => sweepNoahHandDispatches()).catch(() => null);
  // 応募の採点（task 361）。1 行の 1 段だけ進める。閉じている時は D1 にもクラウドにも触らない。
  await Promise.resolve().then(() => stepNoahProposalScoring()).catch(() => null);
  // 委任状の期限の知らせ（切れる 30 日前・7 日前と、切れた時）。閉じている時・表が無い時は D1 に何も書かない。返事の形は変えない。
  await Promise.resolve().then(() => sweepNoahMandateTerms()).catch(() => null);
  // 受注の後の手（W-noah-job-fetch-3）。期限を過ぎた待ちを閉じ、結果が分からない物を売り場の記録で確かめる。閉じている時は D1 に触らない。返事の形は変えない。
  await Promise.resolve().then(() => sweepNoahHandsAfter()).catch(() => null);
  // 任せ方（task 298）。前の日の 1 日のまとめを 1 人 1 通。閉じている時は D1 に触らず { disabled: true }。
  // 返事の形は変えない（tests/noah-standing-server.test.mjs）。
  await Promise.resolve().then(async () => { await noahTrustService().tick(); }).catch(() => null);
  // 任せ方が閉じている間の、委任状のまとめ。NOAH_HANDS が閉じている時は D1 に触らない。
  await Promise.resolve().then(async () => { await noahMandateDigestTick(); }).catch(() => null);
  await Promise.resolve().then(async () => { await noahBunshinService().tick(); }).catch(() => null);
  await tickRevenue().catch(() => null);
  // リンクのページの「使われた」の、二重を防ぐ指紋（40 日を過ぎた物を少しずつ消す）。閉じている時は D1 に触らない。
  await Promise.resolve().then(async () => { await tickNoahLinkUses(); }).catch(() => null);
  // 寄港日の知らせ（開く 72 時間前と 24 時間前）。ほかの仕事の後で、20 秒までに限る。閉じている時・種が無い時は D1 に触らない。
  await Promise.resolve().then(async () => { await noahPortDayNotices().tick(); }).catch(() => null);
  // 紹介のお礼（W-noah-launch-6）。条件を満たした人にだけ渡す。閉じている時は D1 に触らない。
  await Promise.resolve().then(async () => { await noahReferralService().tick(); }).catch(() => null);
  // 学習の入口の判定（W-eve-own-llm-data-3）。1 回 100 件・20 秒まで。閉じている時は D1 に触らない。
  await Promise.resolve().then(async () => { await eveLearningService().tick(); }).catch(() => null);
  // Eve が、本人の頼みを作る番（W-eve-need-resolution-2）。EVE_NEED_BUILDER が閉じている時は D1 に触らない。返事の形は変えない。
  await Promise.resolve().then(async () => { await eveNeedBuilderTick(env as unknown as EveNeedBuilderConfig, { cloud: () => noahCloudDependencies(), notify: (owner, source) => noahPushService().notifyOwner(owner, source) }); }).catch(() => null);
  // 投函口の箱の期限の知らせと掃除（W-noah-registration-agent-1 の (e)）。公開鍵が無い間は D1 に触らない。
  await Promise.resolve().then(async () => { await noahIdentitySealKeeper().tick(); }).catch(() => null);
  // 個人DMの期限切れを消し、応答待ちのまま中断した仕事を回収する。
  if (config.EVE_TELEGRAM_KEY) {
    await Promise.resolve().then(async () => (await import('@/lib/eve-telegram-server')).eveTelegramServer().sweep()).catch(failed('eve-telegram'));
  }
  return Response.json(
    { schedules, notifications, sns, xLikes, standing },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
