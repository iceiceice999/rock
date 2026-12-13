/**
 * 本人の料金の、本番の読み方（task 279）。`cloudflare:workers` の env を読むのは、ここだけ。
 * 有料は「eSIM（月 800 円）の人」（2026-12-13 の本人の決定）。定期便の台帳（lib/noah-teikibin-server.ts）か、eSIM の利用権
 * （lib/esim-cloud-access.ts の listActive。app/api/noah/point-market/route.ts と同じ読み方）の、どちらかが真なら有料。
 * 切り替え NOAH_PLAN_LIMITS（lib/noah-shelf.ts）は、ここでは開けない。開けるのは本人。
 */
import { env } from 'cloudflare:workers';
import { esimCloudAccessStore } from './esim-cloud-access';
import { database } from './fund-store';
import { NOAH_PLAN_SOURCE, noahPlanSourceWithEsim, type NoahPlanSource } from './noah-plan';
import { noahTeikibinPlanSource } from './noah-teikibin-server';

export function noahPlanSource(config: Record<string, string | undefined>): NoahPlanSource {
  return noahPlanSourceWithEsim(
    noahTeikibinPlanSource(config) ?? NOAH_PLAN_SOURCE,
    async (owner) => (await esimCloudAccessStore(database(), env).listActive(owner)).length > 0,
  );
}
