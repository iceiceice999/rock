/**
 * 寄港日の知らせ（docs/noah/pass-cabin-ark-20261213.md の 5.1）。開く 72 時間前と 24 時間前に、1 人に 1 回ずつ。
 * 今ある画面外の知らせ（lib/noah-push.ts の notifyOwner）を使う。中身の無い合図なので、日は、押した先の画面（実行中・お金）に出す。
 * 相手は、画面外の知らせを受け取る端末があり、アキラ決済の記録がある人だけ。
 * 送り終えたかどうかは、notifyOwner が残す記録（source）で決める。途中で止まっても、次の合図が続きから送り、同じ人に 2 回送らない。
 * 1 回の合図で進める人数を限る。順番は毎回変える（いつも失敗する人が前にいても、後ろの人に届く）。
 */
import type { AkiraRealm } from './noah-akira.ts';
import { NOAH_PORT_DAY_NOTICE_HOURS, NOAH_PORT_DAY_REMIND_HOURS, type NoahPortDay } from './noah-port-day.ts';

/** 1 回の合図（毎分）で知らせる人数。候補の数。 */
export const NOAH_PORT_DAY_NOTIFY_BATCH = 50;
const HOUR_MS = 3_600_000;

/** 今、送る知らせの印。送る時でなければ null。印に入る月は、日を知らせた後にだけ書かれる。 */
export async function noahPortDaySource(portDay: Pick<NoahPortDay, 'notice'>, ms: number): Promise<string | null> {
  const day = await portDay.notice(ms);
  if (!day.announced || ms >= day.opensAt) return null;
  const hours = ms >= day.opensAt - NOAH_PORT_DAY_REMIND_HOURS * HOUR_MS ? NOAH_PORT_DAY_REMIND_HOURS : NOAH_PORT_DAY_NOTICE_HOURS;
  return `port-day:${new Date(day.opensAt).toISOString().slice(0, 7)}:${hours}`;
}

export function createNoahPortDayNotifier(deps: {
  db: Pick<D1Database, 'prepare'>; now: () => number; realm: AkiraRealm; portDay: Pick<NoahPortDay, 'notice'>;
  /** 知らせの口。閉じている時は false。 */
  notify: (owner: string, source: string) => Promise<boolean>;
}) {
  return {
    async tick(): Promise<{ notified: number }> {
      const source = await noahPortDaySource(deps.portDay, deps.now());
      if (!source) return { notified: 0 };
      const rows = (await deps.db.prepare(
        `SELECT d.user_id AS owner FROM (SELECT DISTINCT user_id FROM work_jobs
            WHERE json_extract(payload,'$.noahAutomation.kind')='push' AND json_extract(payload,'$.noahAutomation.value.state')='enabled') d
          WHERE (EXISTS(SELECT 1 FROM noah_akira_people p WHERE p.realm=?1 AND p.owner_id=d.user_id)
              OR EXISTS(SELECT 1 FROM noah_akira_lines l WHERE l.realm=?1 AND l.owner_id=d.user_id)
              OR EXISTS(SELECT 1 FROM noah_akira_moves m WHERE m.realm=?1 AND m.to_account='person:' || d.user_id))
            AND NOT EXISTS(SELECT 1 FROM work_jobs n WHERE n.user_id=d.user_id AND json_extract(n.payload,'$.noahAutomation.kind')='notice'
              AND json_extract(n.payload,'$.noahAutomation.value.source')=?2 AND json_extract(n.payload,'$.noahAutomation.value.done')=1)
          ORDER BY random() LIMIT ?3`,
      ).bind(deps.realm, source, NOAH_PORT_DAY_NOTIFY_BATCH).all<{ owner: string }>()).results ?? [];
      let notified = 0;
      for (const { owner } of rows) {
        try {
          if (!(await deps.notify(owner, source))) break; // 画面外の知らせが閉じている。
          notified++;
        } catch { /* 次の合図で、続きから送る。 */ }
      }
      return { notified };
    },
  };
}
