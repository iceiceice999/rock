import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahReviewerAccess } from './noah-reviewer';
import { eveStepShadowHook } from './eve-step-shadow-server';
import { eveBuildResultsHook } from './eve-build-results-server';
import { eveBuildFirstResultHook, eveBuildWeeks, type EveBuildRecorder } from './eve-build-record';
import { eveBuildRecordRead, type EveBuildRecordView } from './eve-build-record-api';
import { ownerScopeFor } from './owner-intent';
import type { WorkJob } from './workflow';

/**
 * Eve の精度の記録（作業票 295）の依存。環境変数を読むのは、この file だけ。
 * EVE_BUILD_RECORD が 'on' の時だけ、書く口を作る。閉なら undefined（表を読みも書きもしない。運営の口と画面も出さない）。
 * 開けるのは本人（AGENTS.md §6）。移行 0097 を当てる前は、口があっても書けず、ビルドと仕事はそのまま進む。
 */
const config = () => env as unknown as Record<string, string | undefined>;
export const eveBuildRecordOpen = (values: Record<string, string | undefined> = config()) => values.EVE_BUILD_RECORD === 'on';

export function eveBuildRecorder(db = database()): EveBuildRecorder | undefined {
  return eveBuildRecordOpen() ? { db, waitUntil, now: Date.now } : undefined;
}

/**
 * クラウドの仕事が終わった時に 1 回だけ呼ぶ口（lib/noah-cloud-api.ts の stepShadow）。
 * 影の計算（EVE_STEP_PRICE_SHADOW）・最初の成果の記録（EVE_BUILD_RECORD）・成績と名義の台帳（EVE_BUILD_RESULTS）を並べる。
 * 開いている物だけを順に呼ぶ。全部閉なら undefined（今の動きのまま）。
 */
export function eveWorkFinishedHook(db = database()) {
  const hooks = [eveBuildFirstResultHook(eveBuildRecorder(db)), eveBuildResultsHook(db), eveStepShadowHook(db)].filter(hook => hook !== undefined);
  if (!hooks.length) return undefined;
  return async (owner: string, work: WorkJob) => {
    for (const hook of hooks) await hook(owner, work);
  };
}

/** 運営だけの口の依存。審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES から読む（影の計算と同じ）。 */
export function eveBuildRecordApiDependencies() {
  const values = config();
  return {
    open: eveBuildRecordOpen(values),
    db: database(),
    now: Date.now,
    ...noahReviewerAccess(requestUser, values.NOAH_REVIEWER_USER_IDS, values.NOAH_REVIEWER_OWNER_SCOPES),
  };
}

/**
 * 運営の画面（/noah/review/stats/internal）に置く表の中身。EVE_BUILD_RECORD が閉か、審査者でなければ null（何も読まない。画面に何も出さない）。
 */
export async function eveBuildRecordPanelData(requestHeaders: Headers): Promise<{ ownerScope: string; initial: EveBuildRecordView } | null> {
  if (!eveBuildRecordOpen()) return null;
  const deps = eveBuildRecordApiDependencies();
  const owner = await deps.authenticate(new Request('https://avoado.si/noah/review/stats/internal', { headers: requestHeaders }));
  if (!deps.reviewers.includes(owner)) return null;
  const now = deps.now(), read = await eveBuildRecordRead(deps.db, now);
  const initial: EveBuildRecordView = read === 'missing'
    ? { schema: 'eve-build-record/1', state: 'preparing' }
    : { schema: 'eve-build-record/1', state: 'ready', now, weeks: eveBuildWeeks(read.events, read.works, now) };
  return { ownerScope: await ownerScopeFor(owner), initial };
}
