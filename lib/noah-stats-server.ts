import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { noahAgentDirectory } from './noah-agent-directory-server';
import { noahIntakeDependencies } from './noah-intake-server';
import { createIntakeStore } from './noah-intake-store';
import { NOAH_USE_PAIRS_SQL, noahOwnerKinds, noahStatsReport, type NoahStatsReport, type NoahUsePair } from './noah-stats';
import { ownerScopeFor } from './owner-intent';

/** 本番の取り込みの台帳（D1）の要約。運営の画面（/noah/review/intake）と同じ関数で数える。 */
export type NoahStatsIntake = {
  listed: number; confirmed: { ran: number; handshake: number; fixed: number };
  sources: { id: string; observed: number; withdrawn: number; lastSuccessAt: number | null; errorCode: string | null }[];
  reasons: Record<string, number>; unsupported: Record<string, number>;
};
export type NoahStatsServerReport = NoahStatsReport & { intake: NoahStatsIntake | null };

/**
 * 審査者だけが見る集計（lib/noah-stats.ts）を、本番のデータから作る。呼ぶ側が審査者を確かめる（/api/noah/stats と /noah/review/stats）。
 * 一覧は公開と同じ物（noahAgentDirectory を審査者の印なしで読む）。台帳が読めなくても、一覧と利用の集計は返す。
 */
export async function noahStatsServer(now = Date.now()): Promise<NoahStatsServerReport> {
  const config = env as unknown as { NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string };
  const [entries, pairs] = await Promise.all([
    noahAgentDirectory(),
    database().prepare(NOAH_USE_PAIRS_SQL).all<NoahUsePair>().then(result => result.results.map(row => ({ ...row, firstAt: Number(row.firstAt), asks: Number(row.asks) }))),
  ]);
  const kindOf = await noahOwnerKinds(pairs.map(pair => pair.owner), config.NOAH_REVIEWER_USER_IDS ?? '', config.NOAH_REVIEWER_OWNER_SCOPES ?? '', ownerScopeFor);
  let intake: NoahStatsIntake | null = null;
  try {
    const status = await createIntakeStore(noahIntakeDependencies()).status();
    intake = { listed: status.listed, confirmed: status.confirmed, reasons: status.reasons, unsupported: status.unsupported,
      sources: status.sources.map(source => ({ id: source.id, observed: Number(source.observed), withdrawn: Number(source.withdrawn),
        lastSuccessAt: source.last_success_at === null ? null : Number(source.last_success_at), errorCode: source.error_code ?? null })) };
  } catch { /* 台帳が読めない時は、台帳の節だけ出さない。 */ }
  return { ...noahStatsReport({ entries, pairs, kindOf, now }), intake };
}
