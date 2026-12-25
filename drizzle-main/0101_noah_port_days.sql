-- 寄港日（月に 1 回、お金が動く日）の控え（W-noah-port-day-1）。設計: docs/noah/pass-cabin-ark-20261213.md の 5.1。
-- 最初に日を知らせる時に、その月の日を 1 行で残す。その後は、種（NOAH_PORT_DAY_SEED）を替えても、その月の日は変わらない。
-- 知らせる前の月の行は無い。この表を見ても、知らせる前の日は分からない。
-- day が 1 の行は「この月の寄港日は無し」（知らせ 72 時間と窓 48 時間が、月の残りに入らなかった月）。寄港日は 5 日より前にならない。
CREATE TABLE IF NOT EXISTS noah_port_days (
  month TEXT PRIMARY KEY NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  day INTEGER NOT NULL CHECK (typeof(day) = 'integer' AND day BETWEEN 1 AND 31),
  announced_at INTEGER NOT NULL CHECK (typeof(announced_at) = 'integer' AND announced_at > 0)
);
