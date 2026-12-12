CREATE TABLE IF NOT EXISTS noah_point_market_pauses (
  agent_ref TEXT NOT NULL, month TEXT NOT NULL,
  detected_at INTEGER NOT NULL, resumes_at INTEGER NOT NULL,
  order_revision INTEGER NOT NULL CHECK(order_revision >= 0),
  aligned_accounts INTEGER NOT NULL CHECK(aligned_accounts >= 3),
  movement_bps INTEGER NOT NULL CHECK(movement_bps BETWEEN 0 AND 10000),
  PRIMARY KEY(agent_ref,month,detected_at),
  FOREIGN KEY(agent_ref,month) REFERENCES noah_point_markets(agent_ref,month),
  CHECK(resumes_at > detected_at)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_point_orders_market_time
ON noah_point_orders(agent_ref,month,placed_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_market_pauses_no_update
BEFORE UPDATE ON noah_point_market_pauses
BEGIN SELECT RAISE(ABORT,'immutable point market pause'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_market_pauses_no_delete
BEFORE DELETE ON noah_point_market_pauses
BEGIN SELECT RAISE(ABORT,'immutable point market pause'); END;
