/**
 * 自動で動く 2 つの仕組みの「開いている・閉じている・最後に動いた時刻」（W-noah-standing-5・R-noah-standing-02）。読むだけ。
 * - 続けて任せる仕組み（lib/noah-standing-server.ts）: 設定 NOAH_STANDING で開け閉めする。
 * - 収益 Agent の自動運転（lib/eve-revenue-cloud.ts）: NOAH_STANDING を見ない。運転の画面の開始・停止で開け閉めする。
 * 2 つを 1 つの設定にまとめない（動く人も、触る物も違う）。並べて見せるだけで、ここからは止めも開けもしない。
 * 人の番号・依頼の中身は返さない。読めない時は「閉じている」とは言わず、読めないと返す。
 */
import { readNoahSetting } from './noah-setting-scope.ts';

export type NoahAutomationSwitch = {
  id: 'standing' | 'revenue';
  /** null は「読めない」。 */
  open: boolean | null;
  /** setting: 設定が閉じている・stopped: 止めてある・incomplete: 設定は on だが鍵かクラウドが足りない・table: 表がまだ無い・unreadable: 読めない */
  reason: 'setting' | 'stopped' | 'incomplete' | 'table' | 'unreadable' | null;
  /** 最後に動いた時刻。null は、まだ動いた記録が無い（lastRunKnown が偽の時は、読めない）。 */
  lastRunAt: number | null;
  lastRunKnown: boolean;
  /** 設定が、人を限って開いている時だけ付く（全員に開いている時は付かない）。 */
  limited?: true;
};

const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/** 閉じている時も、最後に動いた時刻は読む（止めた後に、本当に止まったかを見るため）。 */
export async function noahStandingSwitch(input: { setting: string | undefined; ready: () => boolean; db: D1Database | null }): Promise<NoahAutomationSwitch> {
  let lastRunAt: number | null = null, lastRunKnown = false, table = true;
  try {
    const row = await input.db?.prepare('SELECT max(last_run_at) AS at FROM noah_standing_agents').first<{ at: number | null }>();
    if (input.db) { lastRunAt = time(row?.at); lastRunKnown = true; }
  } catch (error) {
    if (error instanceof Error && /no such table: noah_standing_/u.test(error.message)) { table = false; lastRunKnown = true; }
  }
  const base = { id: 'standing' as const, lastRunAt, lastRunKnown };
  const setting = readNoahSetting(input.setting);
  if (!setting) return { ...base, open: false, reason: 'setting' };
  let ready = false;
  try { ready = input.ready(); } catch { ready = false; }
  if (!ready) return { ...base, open: false, reason: 'incomplete' };
  return table ? { ...base, open: true, reason: null, ...(setting.everyone ? {} : { limited: true as const }) } : { ...base, open: false, reason: 'table' };
}

/** 最後に動いた時刻は、募集を最後に調べた時刻（lastChecked）。 */
export async function noahRevenueSwitch(read: () => Promise<{ value: { running: boolean; lastChecked?: number } } | null>): Promise<NoahAutomationSwitch> {
  try {
    const row = await read();
    const running = row?.value.running === true;
    return { id: 'revenue', open: running, reason: running ? null : 'stopped', lastRunAt: time(row?.value.lastChecked), lastRunKnown: true };
  } catch {
    return { id: 'revenue', open: null, reason: 'unreadable', lastRunAt: null, lastRunKnown: false };
  }
}
