/**
 * 寄港日の知らせ（docs/noah/pass-cabin-ark-20261213.md の 5.1）。開く 72 時間前と 24 時間前に、1 人に 1 回ずつ。
 * 今ある画面外の知らせ（lib/noah-push.ts の notifyWithRetry）を使う。中身の無い合図なので、日は、押した先の画面（実行中・お金）に出す。
 * 相手は、画面外の知らせを受け取る端末があり、アキラ決済の記録がある人だけ。
 * 送り終えたかどうかは、知らせの口が残す記録（source）で決める。途中で止まっても、次の合図が続きから送り、同じ人に 2 回送らない。
 * 送り先が断った時（5xx・429）だけ、寄港日が終わるまで、間を空けて試し直す。結果が分からない時は、送り直さない。
 * 1 回の合図で進める人数と時間を限り、残りは次の合図に回す。順番は毎回変える（いつも失敗する人が前にいても、後ろの人に届く）。
 */
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config.ts';
import type { AkiraRealm } from './noah-akira.ts';
import { createNoahPortDay, NOAH_PORT_DAY_NOTICE_HOURS, NOAH_PORT_DAY_REMIND_HOURS, noahPortDaySeed, type NoahPortDay } from './noah-port-day.ts';
import type { PushRetry } from './noah-push.ts';

/** 1 回の合図（毎分）で知らせる人数。候補の数。 */
export const NOAH_PORT_DAY_NOTIFY_BATCH = 50;
/** 1 回の合図で、知らせに使う時間の上限。候補の数。 */
export const NOAH_PORT_DAY_NOTIFY_BUDGET_MS = 20_000;
/** 断られた時に、合わせて何回まで試すかと、その間。候補の数。 */
export const NOAH_PORT_DAY_NOTIFY_ATTEMPTS = 3;
export const NOAH_PORT_DAY_NOTIFY_GAP_MS = 10 * 60_000;
const HOUR_MS = 3_600_000;

/** 今、送る知らせの印。送る時でなければ null。24 時間前の知らせは、寄港日が終わるまで試し直す。 */
export async function noahPortDaySource(portDay: Pick<NoahPortDay, 'notice'>, ms: number): Promise<string | null> {
  const day = await portDay.notice(ms);
  if (!day.announced || ms >= day.closesAt) return null;
  const hours = ms >= day.opensAt - NOAH_PORT_DAY_REMIND_HOURS * HOUR_MS ? NOAH_PORT_DAY_REMIND_HOURS : NOAH_PORT_DAY_NOTICE_HOURS;
  return `port-day:${new Date(day.opensAt).toISOString().slice(0, 7)}:${hours}`;
}

type Notify = (owner: string, source: string, retry: PushRetry) => Promise<'closed' | 'done' | 'later'>;

export function createNoahPortDayNotifier(deps: {
  db: Pick<D1Database, 'prepare'>; now: () => number; realm: AkiraRealm; portDay: Pick<NoahPortDay, 'notice'>; notify: Notify;
  /** かかった時間を測る時計（試験で差し替える）。 */
  clock?: () => number;
}) {
  const clock = deps.clock ?? Date.now;
  return {
    async tick(): Promise<{ notified: number }> {
      const until = clock() + NOAH_PORT_DAY_NOTIFY_BUDGET_MS;
      const source = await noahPortDaySource(deps.portDay, deps.now());
      if (!source) return { notified: 0 };
      const rows = (await deps.db.prepare(
        `SELECT d.user_id AS owner FROM (SELECT DISTINCT user_id FROM work_jobs
            WHERE json_extract(payload,'$.noahAutomation.kind')='push' AND json_extract(payload,'$.noahAutomation.value.state')='enabled') d
          WHERE (EXISTS(SELECT 1 FROM noah_akira_people p WHERE p.realm=?1 AND p.owner_id=d.user_id)
              OR EXISTS(SELECT 1 FROM noah_akira_lines l WHERE l.realm=?1 AND l.owner_id=d.user_id)
              OR EXISTS(SELECT 1 FROM noah_akira_moves m WHERE m.realm=?1 AND m.to_account='person:' || d.user_id))
            AND NOT EXISTS(SELECT 1 FROM work_jobs n WHERE n.user_id=d.user_id AND json_extract(n.payload,'$.noahAutomation.kind')='notice'
              AND json_extract(n.payload,'$.noahAutomation.value.source')=?2
              AND (json_extract(n.payload,'$.noahAutomation.value.done')=1 OR json_extract(n.payload,'$.noahAutomation.value.retryAt')>?4))
          ORDER BY random() LIMIT ?3`,
      ).bind(deps.realm, source, NOAH_PORT_DAY_NOTIFY_BATCH, deps.now()).all<{ owner: string }>()).results ?? [];
      const retry = { attempts: NOAH_PORT_DAY_NOTIFY_ATTEMPTS, gapMs: NOAH_PORT_DAY_NOTIFY_GAP_MS, until };
      let notified = 0;
      for (const { owner } of rows) {
        if (clock() >= until) break;
        try {
          const result = await deps.notify(owner, source, retry);
          if (result === 'closed') break;
          if (result === 'done') notified++;
        } catch { /* 次の合図で、続きから送る。 */ }
      }
      return { notified };
    },
  };
}

/**
 * 環境の値から組み立てる。アキラ決済が閉じている時・設定が壊れている時・使える種が無い時は、D1 に触らず { disabled: true }（db も push も呼ばない）。
 */
export function noahPortDayNoticesFrom(config: Record<string, string | undefined>, deps: {
  db: () => Pick<D1Database, 'prepare'>; now: () => number; notify: Notify;
}) {
  const flags = parseAkiraFlags(config);
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  if (!flags.open || rules.invalid || !rules.portDayOnly || noahPortDaySeed(config.NOAH_PORT_DAY_SEED) === null) {
    return { tick: async () => ({ disabled: true as const }) };
  }
  const db = deps.db();
  return createNoahPortDayNotifier({ db, now: deps.now, realm: flags.realm, portDay: createNoahPortDay({ seed: config.NOAH_PORT_DAY_SEED, db }), notify: deps.notify });
}

/** 「実行中」の画面に寄港日の 1 行を置くか。アキラ決済が開いていて、サインインしている時だけ。閉じている時は、本人も調べない。 */
export async function noahPortDayNewsFor(config: Record<string, string | undefined>, signedIn: () => Promise<unknown>): Promise<boolean> {
  if (!parseAkiraFlags(config).open || parseAkiraRules(config.NOAH_AKIRA_RULES).invalid) return false;
  return Boolean(await signedIn().catch(() => null));
}
