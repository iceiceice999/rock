import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahAllowed, parseNoahFlags } from './noah-flags';
import { noahShelfOptions, parseNoahShelfFlags } from './noah-shelf';
import { noahReviewerAccess } from './noah-reviewer';
/**
 * ホームの最初の列（パッケージ。task 126 の 3.2）を、誰にでも出すか。GET /api/noah/shelf と同じ決まり（棚の切り替え NOAH_SHELF_PUBLIC と、取り込んだ一覧の切り替えの両方）。
 * 閉じている間は、ホームは棚を読みに行かない（読む数を増やさない）。読めない時（作る時に環境変数が無い等）は、閉じた物として扱う。
 */
export function noahShelfOpenToPublic(): boolean {
  try {
    const config = env as unknown as Record<string, string | undefined>;
    return noahShelfOptions(parseNoahShelfFlags(config), { reviewer: false, deviceOnline: false, recommendations: false }).visible && noahAllowed(parseNoahFlags(config), 'list', false);
  } catch { return false; }
}
/** 棚の入口の依存（lib/noah-intake-server.ts と同じ読み方）。環境変数を読むのは、この file だけ。 */
export function noahShelfDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  // 審査者は、ID と本人の印（NOAH_REVIEWER_OWNER_SCOPES）の両方から読む。本番は印だけが入っていて、ID だけでは運営の操作が使えなかった。
  return { db: database(), now: Date.now, waitUntil,
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
    flags: parseNoahFlags(config), shelfFlags: parseNoahShelfFlags(config), explainPublic: config.NOAH_EXPLAIN_PUBLIC === 'true',
    explainLabels: config.NOAH_EXPLAIN_LABELS === 'true' };
}
