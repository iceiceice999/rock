CREATE TABLE IF NOT EXISTS noah_point_markets (
  agent_ref TEXT NOT NULL, month TEXT NOT NULL, opens_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL, resolves_at INTEGER NOT NULL,
  outcome TEXT CHECK(outcome IN ('yes','no','void')), resolved_at INTEGER,
  PRIMARY KEY (agent_ref, month),
  CHECK(opens_at < closes_at AND closes_at < resolves_at),
  CHECK((outcome IS NULL) = (resolved_at IS NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_point_accounts (
  owner_scope TEXT PRIMARY KEY NOT NULL,
  line_scope TEXT NOT NULL UNIQUE,
  grant_milli INTEGER NOT NULL CHECK(grant_milli = 1000000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_point_orders (
  id TEXT NOT NULL, owner_scope TEXT NOT NULL REFERENCES noah_point_accounts(owner_scope),
  agent_ref TEXT NOT NULL, month TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('yes','no')),
  quantity INTEGER NOT NULL CHECK(quantity BETWEEN -100 AND 100 AND quantity <> 0),
  cost_milli INTEGER NOT NULL, placed_at INTEGER NOT NULL,
  PRIMARY KEY(owner_scope,id),
  FOREIGN KEY(agent_ref,month) REFERENCES noah_point_markets(agent_ref,month)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_point_orders_market ON noah_point_orders(agent_ref,month,side);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_orders_no_update BEFORE UPDATE ON noah_point_orders
BEGIN SELECT RAISE(ABORT,'immutable point order'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_orders_no_delete BEFORE DELETE ON noah_point_orders
BEGIN SELECT RAISE(ABORT,'immutable point order'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_outcome_final BEFORE UPDATE ON noah_point_markets
WHEN OLD.outcome IS NOT NULL OR NEW.outcome IS NULL OR NEW.resolved_at < OLD.resolves_at
 OR NEW.agent_ref <> OLD.agent_ref OR NEW.month <> OLD.month OR NEW.opens_at <> OLD.opens_at
 OR NEW.closes_at <> OLD.closes_at OR NEW.resolves_at <> OLD.resolves_at
BEGIN SELECT RAISE(ABORT,'market terms or outcome are final'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_point_markets_no_delete BEFORE DELETE ON noah_point_markets
BEGIN SELECT RAISE(ABORT,'immutable point market'); END;
