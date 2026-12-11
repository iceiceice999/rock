import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahReviewerAccess } from './noah-reviewer';
import { parseEveShelfFlags } from './eve-shelf-flags';
import { eveStepShadowRecorder } from './eve-step-shadow';

/**
 * 影の計算（task 247）の依存。環境変数を読むのは、この file だけ。
 * EVE_STEP_PRICE_SHADOW が 'true' の時だけ、クラウドの実行の後に呼ぶ口を作る。閉なら undefined（表を読みも書きもしない）。
 * 開けるのは本人（AGENTS.md §6）。移行 0072 を当てる前は、口があっても「準備中」として何も書かない。
 */
export function eveStepShadowHook(db = database()) {
  const config = env as unknown as Record<string, string | undefined>;
  return eveStepShadowRecorder({ open: parseEveShelfFlags(config).stepPriceShadow, db, now: Date.now });
}

/** 審査者だけが読める口の依存。審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES から読む（Eve のファンドと同じ）。 */
export function eveStepShadowApiDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return {
    db: database(),
    now: Date.now,
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}
