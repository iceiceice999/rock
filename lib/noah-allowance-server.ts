/**
 * 残りの枠（lib/noah-allowance.ts）へ渡す、本番の読み元。`cloudflare:workers` の env を読むのは、このファイルだけ。
 * どの読み元も、実際に止める所と同じ関数・同じ数を使う（新しい上限を作らない）。設計は docs/noah/spec-129-usage-ring.md。
 */
import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import type { NoahAllowanceDependencies } from './noah-allowance';
import { noahCloudRuntime } from './noah-cloud-api';
import { noahCloudDigest, NOAH_FREE_CLOUD_LIMITS } from './noah-cloud-contract';
import { noahAllowed, parseNoahFlags } from './noah-flags';
import { intakeStatement } from './noah-intake-db';
import { NOAH_LISTING_SQL } from './noah-intake-listing';
import { NOAH_LIVE_CARDS, noahPlanActive, noahPlanOf } from './noah-plan';
import { noahPlanSource } from './noah-plan-server';
import { noahReviewerAccess } from './noah-reviewer';
import { NOAH_PLAN_CARDS, parseNoahShelfFlags } from './noah-shelf';
import { linuxServiceStore, type LinuxServiceConfig } from './sky-linux-service-store';

/** 無料のクラウドの Worker の URL（app/api/noah/usage/route.ts の profile-meter と同じ確かめ方）。 */
const FREE_CLOUD_URL = /^https:\/\/noah-free-cloud-agents\.[a-z0-9-]+\.workers\.dev$/;

export function noahAllowanceDependencies(): NoahAllowanceDependencies {
  const config = env as unknown as Record<string, string | undefined>;
  const db = database();
  const access = noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
  const flags = parseNoahFlags(config);
  // つなげる数の数え方は、接続の受付（lib/noah-intake-server.ts の planLimits → lib/noah-connect.ts）と同じ。
  const planLimits = { open: parseNoahShelfFlags(config).planLimits, source: noahPlanSource(config) };
  const freeCloud = config.NOAH_CLOUD_MODE === 'free' && FREE_CLOUD_URL.test(config.NOAH_CLOUD_URL ?? '');
  const dependencies: NoahAllowanceDependencies = {
    authenticate: access.authenticate,
    now: Date.now,
    cloudReserve: NOAH_FREE_CLOUD_LIMITS.jobNeurons,
    async linuxWorkspace(owner) {
      const store = linuxServiceStore(db, config as unknown as LinuxServiceConfig);
      if (typeof store.ownerResponse !== 'function') return null;
      const view = await store.ownerResponse(owner);
      return view.workspace && view.access?.canRead === true ? view.workspace.payload : null;
    },
    async agentSlots(owner) {
      // 新しい接続を受け付けていない人には、つなげる数を出さない（押しても 503 になる数を見せない）。
      if (!noahAllowed(flags, 'ask', access.reviewers.includes(owner))) return null;
      if (noahPlanActive(planLimits)) {
        const plan = await noahPlanOf(planLimits.source, owner);
        // 料金の読み方が今は読めない（null。定期便の台帳の表がまだ無い時など）なら、接続の受付と同じく、
        // 料金ごとの数を使わない（下の、今の上限で数える）。
        if (plan) {
          const cards = await db.prepare(NOAH_LIVE_CARDS).bind(owner).first<{ live_cards: number }>();
          return { live: cards?.live_cards ?? 0, limit: NOAH_PLAN_CARDS[plan], plan };
        }
      }
      const now = Date.now();
      const counts = await intakeStatement(db, NOAH_LISTING_SQL.connect_gate, { owner, minute_ago: now - 60_000, day_ago: now - 86_400_000 })
        .first<{ live: number }>();
      return { live: counts?.live ?? 0, limit: flags.askLimits.connectLive };
    },
  };
  // ニューロンのカード（作業票 283）。NOAH_NEURON_PAID が閉じている時は付けない（部品も読み込まない）。画面を開いた時に、eSIM の人の今月の基本枠を配る。
  if (config.NOAH_NEURON_PAID === 'on') {
    dependencies.neurons = async (owner) => (await import('./noah-neuron-server')).noahNeuronView(owner);
  }
  if (freeCloud) {
    dependencies.cloudDay = async (owner) => {
      const runtime = noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY });
      const response = await runtime({ action: 'owner-usage', owner: await noahCloudDigest(owner) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('cloud_usage_unavailable');
      }
      return await response.json() as { used: unknown; limit: unknown };
    };
  }
  return dependencies;
}
