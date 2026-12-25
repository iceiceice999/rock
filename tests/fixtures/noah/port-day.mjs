import { readFileSync } from 'node:fs';

// 寄港日の試験の種（本番では使わない）。この種の寄港日は、2026 年 12 月が 24 日、2027 年 1 月が 22 日、2 月が 13 日、3 月が 25 日（どれも UTC の 0 時から 48 時間）。
export const PORT_DAY_SEED = 'noah-port-day-fixture-only-seed-0142';
/** 寄港日の控えの表（本番と同じ migration）。 */
export const PORT_DAY_SQL = readFileSync(new URL('../../../drizzle/0101_noah_port_days.sql', import.meta.url), 'utf8');

/** 種どおりに、もう知らせた事になっている月の行（毎分の合図が動いていた本番と同じ形）。知らせる前の時刻では、日は出ない。 */
export const PORT_DAY_ROWS = `INSERT INTO noah_port_days (month, day, announced_at) VALUES ('2026-12', 24, 1), ('2027-01', 22, 1), ('2027-02', 13, 1), ('2027-03', 25, 1);`;
