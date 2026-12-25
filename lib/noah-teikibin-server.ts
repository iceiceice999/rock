import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahReviewerAccess } from './noah-reviewer';
import { parseNoahTeikibinFlags } from './noah-teikibin';
import { teikibinPlanSource } from './noah-teikibin-store';
import { noahTrialStartMonth } from './noah-trial';

/**
 * 定期便の台帳の入口の依存（task 124）。環境変数を読むのは、この file だけ。
 * 審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES の両方から読む（本番は後者だけが入っている）。
 */
export function noahTeikibinDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  const db = database();
  return {
    db,
    now: Date.now,
    flags: parseNoahTeikibinFlags(config),
    // 振込の表は、寄港日にだけ出す（docs/noah/pass-cabin-ark-20261213.md の 5.1）。
    portDaySeed: config.NOAH_PORT_DAY_SEED,
    // 本人の分と有料の差し引きは、300 人の到達を確定した次の月の締めから（docs/noah/trial-300.md の 11 章）。
    trialStartMonth: () => noahTrialStartMonth(db),
    // こどもの Ark を締めの人数に足すのは、NOAH_ARK_CHILDREN=on の時だけ（作業票 286。既定は閉。開けるのは本人）。
    arkChildren: config.NOAH_ARK_CHILDREN === 'on',
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}

/**
 * 有料かどうかの読み方（spec-124 の 8.4 章）。入口と同じ判定（切り替えが true・鍵が有効・要る D1 の表がある）で開いている時だけ読む。
 * 切り替えか鍵が無ければ null（今までどおり、読み方なし）。表が無い間は、読むたびに null（読み方なしと同じ）。
 */
export function noahTeikibinPlanSource(config: Record<string, string | undefined>) {
  const flags = parseNoahTeikibinFlags(config);
  return flags.open ? teikibinPlanSource(flags, { db: database(), now: Date.now }) : null;
}
