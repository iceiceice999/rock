import { noahAgentDirectory } from './noah-agent-directory-server';
import type { DirectoryEntry } from './noah-agent-directory';
import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { parseNoahFlags } from './noah-flags';
import { noahReviewerAccess } from './noah-reviewer';
import { noahAgentBirthsOpen } from './noah-agent-birth-store';
/** ピンタレスト風の一覧の入口の依存（task 115）。見せてよいかは、取り込んだ一覧と同じ切り替え（NOAH_INTAKE_PUBLIC）と審査者。 */
export function noahPinsDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  let directory: Promise<DirectoryEntry[]> | undefined;
  return { decoratePins: async (items: import('./noah-boards-store').NoahPin[]) => {
    directory ??= noahAgentDirectory();
    const entries=await directory;
    return items.map(item => {
      const entry = entries.find(candidate => candidate.families.includes(item.id));
      if (!entry) return item;
      const { feedbackId, sources, pinVideo } = entry.card;
      return { ...item, feedbackId, sources, ...(pinVideo ? { pinVideo } : {}) };
    });
  }, db: database(), now: Date.now, waitUntil, flags: parseNoahFlags(config), births: noahAgentBirthsOpen(config.NOAH_AGENT_BIRTHS),
    // 「ランキング」で数えない運営者（lib/noah-directory-rank.ts）。
    rankOperators: { ids: config.NOAH_REVIEWER_USER_IDS, scopes: config.NOAH_REVIEWER_OWNER_SCOPES },
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES) };
}
