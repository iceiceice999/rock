import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { noahAgentDirectory } from './noah-agent-directory-server';
import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin';
import { noahIntakeDependencies } from './noah-intake-server';
import { createIntakeStore } from './noah-intake-store';
import { NOAH_USE_PAIRS_SQL, noahOwnerKinds, noahPublicStatsReport, noahStatsReport, type NoahPublicStatsReport, type NoahStatsReport, type NoahUsePair } from './noah-stats';
import { ownerScopeFor } from './owner-intent';
import { noahHomeSignalsReport, type NoahHomeSignalBucket } from './noah-home-signals-server';
import type { NoahHomeSignalsReport } from './noah-home-signals';
import { noahMarketReadinessFromRows, type NoahMarketReadiness } from './noah-market-readiness';
import type { DirectoryEntry } from './noah-agent-directory';

/** 本番の取り込みの台帳（D1）の要約。運営の画面（/noah/review/intake）と同じ関数で数える。 */
export type NoahStatsIntake = {
  listed: number; confirmed: { ran: number; handshake: number; fixed: number };
  sources: { id: string; observed: number; withdrawn: number; lastSuccessAt: number | null; errorCode: string | null }[];
  reasons: Record<string, number>; unsupported: Record<string, number>;
};
/** homeSignals は、ホームの数（直近 14 日。lib/noah-home-signals.ts）。R2 が無い・読めない時は null。審査者だけ。公開の集計には入れない。 */
export type NoahStatsServerReport = NoahStatsReport & { intake: NoahStatsIntake | null; homeSignals: NoahHomeSignalsReport | null;
  /** 売り買いを開けられるかの物差し（作業票 297。lib/noah-market-readiness.ts）。掲載中の系列が読めない時は null。読むだけ。 */
  marketReadiness: NoahMarketReadiness | null };

const DAY = 86_400_000;
/** 表を読むだけの問い合わせ。読めなかった表は null（その条件は「測れません」）。 */
async function readinessRows(db: D1Database, entries: readonly DirectoryEntry[], now: number) {
  const listed = (await db.prepare('SELECT id FROM noah_intake_families WHERE listed=1 AND hidden_at IS NULL AND withdrawn_at IS NULL').all<{ id: string }>()).results.map(row => row.id);
  const people = await db.prepare(`SELECT family_key AS id, COUNT(DISTINCT owner_id) AS n FROM noah_connections WHERE connected_at IS NOT NULL GROUP BY family_key`).all<{ id: string; n: number }>()
    .then(result => new Map(result.results.map(row => [row.id, Number(row.n)])), () => null);
  const asks30d = await db.prepare(`SELECT c.family_key AS id, SUM(CASE WHEN a.state='succeeded' THEN 1 ELSE 0 END) AS ok, COUNT(*) AS done
    FROM noah_asks a JOIN noah_connections c ON c.id=a.connection_id WHERE a.finished_at IS NOT NULL AND a.finished_at>=? GROUP BY c.family_key`).bind(now - 30 * DAY).all<{ id: string; ok: number; done: number }>()
    .then(result => new Map(result.results.map(row => [row.id, { ok: Number(row.ok), done: Number(row.done) }])), () => null);
  // コメントは口コミの ID（project-… など）で持つので、一覧の系列（families）へ直す。
  const comments = await db.prepare('SELECT agent_id AS id, COUNT(*) AS n FROM noah_agent_comments WHERE deleted_at IS NULL GROUP BY agent_id').all<{ id: string; n: number }>()
    .then(result => {
      const byFeedback = new Map(result.results.map(row => [row.id, Number(row.n)]));
      const byFamily = new Map<string, number>();
      for (const entry of entries) {
        const count = byFeedback.get(entry.card.feedbackId ?? entry.card.id) ?? 0;
        for (const family of entry.families) byFamily.set(family, Math.max(byFamily.get(family) ?? 0, count));
      }
      for (const id of listed) if (!byFamily.has(id) && byFeedback.has(id)) byFamily.set(id, byFeedback.get(id)!);
      return byFamily;
    }, () => null);
  // 掲載の日は、今ある表に無い（noah_intake_families に掲載の時刻の列が無い）。数を作らないので null。
  return { listed, people, asks30d, comments, listedDays: null };
}

function loadStatsInputs() {
  return Promise.all([
    noahAgentDirectory(),
    database().prepare(NOAH_USE_PAIRS_SQL).all<NoahUsePair>().then(result => result.results.map(row => ({ ...row, firstAt: Number(row.firstAt), asks: Number(row.asks) }))),
  ]);
}

export async function noahPublicStatsServer(storage: Pick<CacheStorage, 'open'> = caches): Promise<NoahPublicStatsReport> {
  // Store just the public totals in a separate cache. Review details and the
  // HTML shell, which can include the viewer's state, stay request-specific.
  const cache = await storage.open('noah-public-stats').catch(() => undefined);
  const key = new URL('/__noah-public-stats/v1', NOAH_PUBLIC_ORIGIN).href;
  const cached = await cache?.match(key)
    .then(async response => response ? await response.json() as NoahPublicStatsReport : undefined)
    .catch(() => undefined);
  if (cached) return cached;

  const [entries, pairs] = await loadStatsInputs();
  const report = noahPublicStatsReport(entries, pairs, Date.now());
  await cache?.put(key, Response.json(report, { headers: { 'Cache-Control': 'public, max-age=300' } }))
    .catch(() => undefined);
  return report;
}

/**
 * 審査者だけが見る集計（lib/noah-stats.ts）を、本番のデータから作る。呼ぶ側が審査者を確かめる（/api/noah/stats と /noah/review/stats/internal）。
 * 一覧は公開と同じ物（noahAgentDirectory を審査者の印なしで読む）。台帳が読めなくても、一覧と利用の集計は返す。
 */
export async function noahStatsServer(now = Date.now()): Promise<NoahStatsServerReport> {
  const config = env as unknown as { NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string; BUCKET?: NoahHomeSignalBucket };
  const [[entries, pairs], homeSignals] = await Promise.all([loadStatsInputs(), noahHomeSignalsReport(config.BUCKET, now)]);
  const kindOf = await noahOwnerKinds(pairs.map(pair => pair.owner), config.NOAH_REVIEWER_USER_IDS ?? '', config.NOAH_REVIEWER_OWNER_SCOPES ?? '', ownerScopeFor);
  let intake: NoahStatsIntake | null = null;
  try {
    const status = await createIntakeStore(noahIntakeDependencies()).status();
    intake = { listed: status.listed, confirmed: status.confirmed, reasons: status.reasons, unsupported: status.unsupported,
      sources: status.sources.map(source => ({ id: source.id, observed: Number(source.observed), withdrawn: Number(source.withdrawn),
        lastSuccessAt: source.last_success_at === null ? null : Number(source.last_success_at), errorCode: source.error_code ?? null })) };
  } catch { /* 台帳が読めない時は、台帳の節だけ出さない。 */ }
  let marketReadiness: NoahMarketReadiness | null = null;
  try { marketReadiness = noahMarketReadinessFromRows(await readinessRows(database(), entries, now)); } catch { /* 掲載中の系列が読めない時は、この行だけ出さない。 */ }
  return { ...noahStatsReport({ entries, pairs, kindOf, now }), intake, homeSignals, marketReadiness };
}
