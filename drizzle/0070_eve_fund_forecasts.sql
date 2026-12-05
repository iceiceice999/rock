-- Eve のファンドの、お金を賭けない予測（PAPER。指示書 4.11。docs/services/eve-noah-agent-fund.md の 2026-12-04 の節）。
-- 賭け金・景品・換金・持分・注文は無い。人の ID は持たず、審査者の owner scope（hash）だけを持つ。
-- 記録した後は直せない。答え合わせの欄だけを、判定の日の後に 1 回だけ書く（下の 2 つの trigger）。
CREATE TABLE IF NOT EXISTS eve_fund_forecasts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 160),
  agent_version INTEGER NOT NULL CHECK (agent_version >= 1),
  rule TEXT NOT NULL CHECK (rule IN ('eve-fund-revenue/1')),
  basis TEXT NOT NULL CHECK (basis IN ('expectation', 'person')),
  forecaster TEXT NOT NULL CHECK (forecaster = 'expectation' OR length(forecaster) = 73),
  recorded_by TEXT NOT NULL CHECK (length(recorded_by) = 73),
  p10_yen INTEGER NOT NULL CHECK (p10_yen BETWEEN -1000000000 AND 1000000000),
  p50_yen INTEGER NOT NULL CHECK (p50_yen BETWEEN -1000000000 AND 1000000000),
  p90_yen INTEGER NOT NULL CHECK (p90_yen BETWEEN -1000000000 AND 1000000000),
  window_start INTEGER NOT NULL,
  window_end INTEGER NOT NULL,
  judge_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
  actual_yen INTEGER,
  hit INTEGER CHECK (hit IS NULL OR hit IN (0, 1)),
  error_yen INTEGER,
  pinball_yen INTEGER CHECK (pinball_yen IS NULL OR pinball_yen >= 0),
  counted_works INTEGER CHECK (counted_works IS NULL OR counted_works >= 0),
  pending_works INTEGER CHECK (pending_works IS NULL OR pending_works >= 0),
  resolved_at INTEGER,
  CHECK (p10_yen <= p50_yen AND p50_yen <= p90_yen),
  CHECK (window_start > created_at AND window_end > window_start AND judge_at >= window_end),
  CHECK ((basis = 'expectation') = (forecaster = 'expectation')),
  CHECK (basis = 'expectation' OR forecaster = recorded_by),
  CHECK ((state = 'resolved') = (actual_yen IS NOT NULL AND hit IS NOT NULL AND error_yen IS NOT NULL AND pinball_yen IS NOT NULL
    AND counted_works IS NOT NULL AND pending_works IS NOT NULL AND resolved_at IS NOT NULL)),
  CHECK (resolved_at IS NULL OR resolved_at >= judge_at)
);
--> statement-breakpoint
-- 同じ人（見込みの既定値は 1 人として数える）は、同じ Agent の版に、答え合わせ前の予測を 1 件だけ持てる。
CREATE UNIQUE INDEX IF NOT EXISTS eve_fund_forecasts_open ON eve_fund_forecasts(agent_id, agent_version, forecaster) WHERE state = 'open';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_fund_forecasts_due ON eve_fund_forecasts(state, judge_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS eve_fund_forecasts_no_delete BEFORE DELETE ON eve_fund_forecasts BEGIN SELECT RAISE(ABORT, 'eve fund forecast is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS eve_fund_forecasts_frozen BEFORE UPDATE ON eve_fund_forecasts
  WHEN OLD.state <> 'open' OR NEW.state <> 'resolved' OR NEW.id IS NOT OLD.id OR NEW.agent_id IS NOT OLD.agent_id
    OR NEW.agent_version IS NOT OLD.agent_version OR NEW.rule IS NOT OLD.rule OR NEW.basis IS NOT OLD.basis
    OR NEW.forecaster IS NOT OLD.forecaster OR NEW.recorded_by IS NOT OLD.recorded_by OR NEW.p10_yen IS NOT OLD.p10_yen
    OR NEW.p50_yen IS NOT OLD.p50_yen OR NEW.p90_yen IS NOT OLD.p90_yen OR NEW.window_start IS NOT OLD.window_start
    OR NEW.window_end IS NOT OLD.window_end OR NEW.judge_at IS NOT OLD.judge_at OR NEW.note IS NOT OLD.note
    OR NEW.created_at IS NOT OLD.created_at
  BEGIN SELECT RAISE(ABORT, 'eve fund forecast is frozen'); END;
