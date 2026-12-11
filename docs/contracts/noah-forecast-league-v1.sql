-- Noah の予測リーグ（お金を賭けない。codex/tasks/224 の 4.1）の表の下書き（2026-12-11）。設計: docs/noah/agent-market.md の 8 章。
-- Noah forecast league draft: append-only forecasts of the next month's title income. No stakes, prizes, payouts or orders.
-- これは移行（migration）ではない。drizzle/ と drizzle-main/ に置かない。試験は、この file をメモリの SQLite に流して使う。
-- 賭け金・景品・換金・持分・注文の列は、無い。動くのは、記録と、称号（読む時に計算する）だけ。
-- 作りは drizzle/0070_eve_fund_forecasts.sql と同じ: 記録した後は直せない・消せない。答え合わせの欄だけを、月が締まった後に 1 回だけ書く。
-- 人の ID は持たず、本人の印（owner scope。73 字の hash）だけを持つ。

CREATE TABLE IF NOT EXISTS noah_league_forecasts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  -- 当てる物。名義の単位（版を含まない tool_id）と、月（日本時間）。
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  month TEXT NOT NULL CHECK (length(month) = 7),
  forecaster TEXT NOT NULL CHECK (length(forecaster) = 73),
  choice TEXT NOT NULL CHECK (choice IN ('up', 'flat', 'down', 'numbers')),
  p10_yen INTEGER NOT NULL CHECK (p10_yen BETWEEN -1000000000 AND 1000000000),
  p50_yen INTEGER NOT NULL CHECK (p50_yen BETWEEN -1000000000 AND 1000000000),
  p90_yen INTEGER NOT NULL CHECK (p90_yen BETWEEN -1000000000 AND 1000000000),
  -- 既定の予測（「同じくらい」と同じ数。記録した時の月ごとの数から）。うまさの比べる相手。
  base_p10_yen INTEGER NOT NULL CHECK (base_p10_yen BETWEEN -1000000000 AND 1000000000),
  base_p50_yen INTEGER NOT NULL CHECK (base_p50_yen BETWEEN -1000000000 AND 1000000000),
  base_p90_yen INTEGER NOT NULL CHECK (base_p90_yen BETWEEN -1000000000 AND 1000000000),
  -- 記録した時の noahLeagueCounted の答え（名義の持ち主・作った人・売り買いの 2 人・運営は 0）。後から変えない。
  counted INTEGER NOT NULL CHECK (counted IN (0, 1)),
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
  actual_yen INTEGER,
  hit INTEGER CHECK (hit IS NULL OR hit IN (0, 1)),
  error_yen INTEGER,
  pinball_yen INTEGER CHECK (pinball_yen IS NULL OR pinball_yen >= 0),
  base_pinball_yen INTEGER CHECK (base_pinball_yen IS NULL OR base_pinball_yen >= 0),
  resolved_at INTEGER,
  CHECK (p10_yen <= p50_yen AND p50_yen <= p90_yen),
  CHECK (base_p10_yen <= base_p50_yen AND base_p50_yen <= base_p90_yen),
  CHECK ((state = 'resolved') = (actual_yen IS NOT NULL AND hit IS NOT NULL AND error_yen IS NOT NULL AND pinball_yen IS NOT NULL
    AND base_pinball_yen IS NOT NULL AND resolved_at IS NOT NULL))
);
--> statement-breakpoint
-- 同じ人・同じ Agent・同じ月に、1 行だけ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_league_forecasts_one ON noah_league_forecasts(agent_ref, month, forecaster);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_league_forecasts_due ON noah_league_forecasts(state, month);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_league_forecasts_person ON noah_league_forecasts(forecaster, created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_league_forecasts_no_delete BEFORE DELETE ON noah_league_forecasts BEGIN SELECT RAISE(ABORT, 'noah league forecast is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_league_forecasts_frozen BEFORE UPDATE ON noah_league_forecasts
  WHEN OLD.state <> 'open' OR NEW.state <> 'resolved' OR NEW.id IS NOT OLD.id OR NEW.agent_ref IS NOT OLD.agent_ref
    OR NEW.month IS NOT OLD.month OR NEW.forecaster IS NOT OLD.forecaster OR NEW.choice IS NOT OLD.choice
    OR NEW.p10_yen IS NOT OLD.p10_yen OR NEW.p50_yen IS NOT OLD.p50_yen OR NEW.p90_yen IS NOT OLD.p90_yen
    OR NEW.base_p10_yen IS NOT OLD.base_p10_yen OR NEW.base_p50_yen IS NOT OLD.base_p50_yen OR NEW.base_p90_yen IS NOT OLD.base_p90_yen
    OR NEW.counted IS NOT OLD.counted OR NEW.created_at IS NOT OLD.created_at
  BEGIN SELECT RAISE(ABORT, 'noah league forecast is frozen'); END;
