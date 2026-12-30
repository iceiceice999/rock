import { sweepNoahPackages } from './noah-package-worker';
import { ownerScopeFor } from './owner-intent';
import { noahRevenueConfig } from './noah-revenue-operation';
import { noahAgentDirectory } from './noah-agent-directory-server';
import { createNoahCloudApi, noahCloudRuntime } from './noah-cloud-api';
import { createNoahProviderRuntime } from './noah-provider-runtime';
import { createNoahAvailabilityStore } from './noah-agent-availability';
import { noahProfileStore } from './noah-profile-server';
import { noahRegistrationRuntime } from './noah-registration-runtime-server';
import { env, waitUntil } from 'cloudflare:workers';
import { noahAgentShareCardOf, type NoahAgentCardSource } from './noah-agent-card';
import { noahAgentCardOf, noahAgentCardOpen } from './noah-agent-card-server';
import { database, requestUser } from './fund-store';
import { parseNoahFlags } from './noah-flags';
import { noahPublicOrigin } from './noah-public-origin';
import { noahReviewerAccess } from './noah-reviewer';
import { noahPlanSource } from './noah-plan-server';
import { parseNoahShelfFlags } from './noah-shelf';
import { createNoahShelfStore } from './noah-shelf-store';
import { readNoahAgentExplanation } from './noah-explanation-source';
import { noahGeneratedPinsPublic } from './noah-pin-review';
import { eveCatalogLineageCast, eveCatalogLineageView } from './eve-agent-lineage-catalog';
import { noahPinTopic } from './noah-pins';
import { noahReferralLinkAllowed } from './noah-referral-link';
import { noahReferralLinkOpen } from './noah-referral-server';
import { noahRentalOpen } from './noah-rental';
import { readPoolConfig } from './noah-compute-pool-config';
import { noahMarketPhase } from './noah-market-phase';
import { noahDetailExportOpen } from './noah-detail-export';
import { noahOpenDataEnabled } from './noah-pain-ledger';
import { noahGeneMergeOpen } from './noah-gene';
import { noahLineageWithRecordedParents } from './noah-gene-store';
import { noahAgentBirthsOpen } from './noah-agent-birth-store';
export function noahIntakeDependencies() {
  const config = env as unknown as Record<string, string | undefined> & { BUCKET?: R2Bucket; NOAH_PINS_PUBLIC?: string };
  const access = noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
  const dependencies = { db: database(), revenueConfig: noahRevenueConfig(config), ...access, providerDirectory: noahAgentDirectory,
    availability: createNoahAvailabilityStore(database()),
    cloudApi: createNoahCloudApi({ authenticate: requestUser, db: database(), directory: noahAgentDirectory,
      authorize: noahProfileStore().authorize, receiptKey: config.NOAH_CLOUD_KEY,
      runtime: noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY }) }),
    flags: parseNoahFlags(config), wakeKey: config.NOAH_PATROL_WAKE_KEY,
    // Cabin の箱（task 285）。開いている時だけ、詳細の返事に cabins: true を足す。
    cabinsOpen: config.NOAH_CABINS === 'on' && readPoolConfig(config) !== null,
    // 貸し借りの箱（作業票 417 の E5）。既定は閉。
    rentalOpen: noahRentalOpen(config.NOAH_AGENT_RENTAL),
    // 売り買いの段階（作業票 297。lib/noah-market-phase.ts）。'2' の時だけ 2。詳細の返事に marketPhase を足す。
    marketPhase: noahMarketPhase(config.NOAH_MARKET_PHASE),
    // 詳細の「この Agent のデータを取りますか」（W-noah-detail-4）。'on' の時だけ開く。既定は閉。
    detailExportOpen: noahDetailExportOpen(config.NOAH_DETAIL_EXPORT),
    // 詳細の「この Agent のデータ」（W-noah-data-commons-11）。集計の入口と同じ設定・同じ判定。既定は閉。
    ...(noahAgentCardOpen() ? { shareCard: (detail: NoahAgentCardSource) => noahAgentShareCardOf(noahAgentCardOf(detail)) } : {}),
    ...(noahReferralLinkOpen(config) ? { referralLink: (detail: NoahAgentCardSource) => noahReferralLinkAllowed({ ...detail, topic: noahPinTopic(detail.name, detail.summary) }) } : {}),
    openDataOpen: noahOpenDataEnabled({ NOAH_OPEN_DATA: config.NOAH_OPEN_DATA }),
    // 生まれの記録の台帳（作業票 201）。'on' の時だけ開く。既定は閉。開ける前に、migration 0123・0124 と、前からいる個体の写しを済ませる。
    births: noahAgentBirthsOpen(config.NOAH_AGENT_BIRTHS),
    // 家系図の「ほかの Agent と合わせる」（W-noah-gene-3）。'on' の時だけ開く。既定は閉。
    geneMergeOpen: noahGeneMergeOpen(config.NOAH_GENE_MERGE),
    explainPublic: config.NOAH_EXPLAIN_PUBLIC === 'true',
    generatedPinsPublic: () => noahGeneratedPinsPublic(config.BUCKET, config),
    explainLabels: config.NOAH_EXPLAIN_LABELS === 'true',
    explainAgent: (input: Parameters<typeof readNoahAgentExplanation>[1]) => readNoahAgentExplanation(database(), input, {
      labels: config.NOAH_EXPLAIN_LABELS === 'true', connectionFallback: true,
    }),
    // Agent の家系図（指示書 160 の 4.12）。一覧の Agent は、組み合わせの工程の部品（ref ＝ 一覧の id）として子を持つ。
    // 公開の時に記録した親（noah_agent_parents）も足す。公開と確かめられない親は、名前も番号も出さない。
    lineage: async (id: string) => {
      const view = eveCatalogLineageView({ part: id });
      return view && noahLineageWithRecordedParents(database(), view, id);
    },
    // 家系図に出す、種族の顔（本人 2026-12-05）。この Agent の分野は、一覧のカードと同じ決め方（名前と説明から）。
    lineageCast: (view: Parameters<typeof eveCatalogLineageCast>[0], agent: { id: string; name: string; summary: string }) =>
      eveCatalogLineageCast(view, { [`p:${agent.id}`]: noahPinTopic(agent.name, agent.summary) }),
    // 収集機（GitHub の定期実行）が、握手の済んだ系列を一覧へ入れる時の鍵（紹介の掲載と同じ。lib/noah-intake-import.ts）。
    collectorKey: config.NOAH_COLLECTION_KEY,
    origin: noahPublicOrigin(config.NOAH_ORIGIN),
    fetcher: fetch, now: Date.now, waitUntil,
    authorizeAction: noahProfileStore().authorize,
    ownerFetch: noahRegistrationRuntime().ownerFetch,
    // つなげる数を、料金ごとのカードの数にする（切り替え NOAH_PLAN_LIMITS。料金の読み方は、本人が決めるまで置かない。lib/noah-plan.ts）。
    planLimits: { open: parseNoahShelfFlags(config).planLimits, source: noahPlanSource(config) },
    // 棚の、載せるかの見直し（巡回の合図の中で、10 分に 1 回まで。docs/noah/spec-110-shelf.md の 4 章）と、実績の数え直し（UTC の 1 日に 1 回。5 章）。
    packageSweep: async (): Promise<{ claimed: number; errors: number }> => {
      const scopes = config.NOAH_REVIEWER_OWNER_SCOPES?.split(',').map(value => value.trim()) ?? [];
      return sweepNoahPackages({ ...dependencies, shelfFlags: parseNoahShelfFlags(config) },
        async owner => access.reviewers.includes(owner) || scopes.includes(await ownerScopeFor(owner)));
    },
    shelfRecheck: async () => { const shelf = createNoahShelfStore({ db: database(), now: Date.now, chains: parseNoahShelfFlags(config).chains }); await shelf.recheckIfDue(); await shelf.rollupIfDue(); },
    providerRecheck: async () => { const provider = createNoahProviderRuntime(dependencies); await provider.sweep(); await provider.checkAvailability(); } };
  return dependencies;
}
