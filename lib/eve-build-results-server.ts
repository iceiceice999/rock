import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { eveBuildResultHook } from './eve-build-results';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { createNoahAkiraStore } from './noah-akira-store';

/**
 * 成績の台帳と名義の台帳（W-company-role-4）の依存。環境変数を読むのは、この file だけ。
 * EVE_BUILD_RESULTS が 'on' の時だけ、書く口を作る。閉なら undefined（表を読みも書きもしない）。開けるのは本人（AGENTS.md §6）。
 * 名義の行は、お金の記録の時（lib/noah-akira-store.ts の addLine）と同じく、決まりの titleOpen が真の時だけ足す。2 つの台帳は同じ DB に置く。
 */
export const eveBuildResultsOpen = (values: Record<string, string | undefined>) => values.EVE_BUILD_RESULTS === 'on';

export function eveBuildResultsHook(db = database()) {
  const config = env as unknown as Record<string, string | undefined>;
  if (!eveBuildResultsOpen(config)) return undefined;
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  const titles = createNoahAkiraStore({ db, now: Date.now, rules, realm: parseAkiraFlags(config).realm });
  return eveBuildResultHook({
    open: true, db, now: Date.now,
    titleFirst: async (agentRef, ownerId) => { if (rules.titleOpen) await titles.titleFirst(agentRef, ownerId); },
  });
}
