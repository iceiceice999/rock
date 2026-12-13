-- 予測の賞（作業票 287）。足すだけ。今ある表の CHECK・列は変えない。
-- noah_forecast_prizes: 月ごとの賞の行。運営の prizes.preview が書き、寄港日の prizes.grant が granted_at を入れる。
-- 持ち主は、予測市場と計算枠の台帳と同じ印（owner-v1:…）。渡した後の行は、変えられず、消せない。
CREATE TABLE IF NOT EXISTS noah_forecast_prizes (
  month TEXT NOT NULL CHECK(length(month) = 7),
  owner_scope TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 100),
  gain_milli INTEGER NOT NULL CHECK(gain_milli > 0),
  neurons INTEGER NOT NULL CHECK(neurons >= 0),
  egg_tickets INTEGER NOT NULL CHECK(egg_tickets BETWEEN 0 AND 1000),
  value_minor INTEGER NOT NULL CHECK(value_minor BETWEEN 0 AND 16000),
  created_at INTEGER NOT NULL,
  granted_at INTEGER,
  PRIMARY KEY (month, owner_scope),
  UNIQUE (month, rank),
  CHECK(neurons > 0 OR egg_tickets > 0)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_forecast_prizes_granted_final BEFORE UPDATE ON noah_forecast_prizes
WHEN OLD.granted_at IS NOT NULL OR NEW.granted_at IS NULL OR NEW.month <> OLD.month OR NEW.owner_scope <> OLD.owner_scope
 OR NEW.rank <> OLD.rank OR NEW.gain_milli <> OLD.gain_milli OR NEW.neurons <> OLD.neurons
 OR NEW.egg_tickets <> OLD.egg_tickets OR NEW.value_minor <> OLD.value_minor OR NEW.created_at <> OLD.created_at
BEGIN SELECT RAISE(ABORT,'forecast prize is final'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_forecast_prizes_granted_kept BEFORE DELETE ON noah_forecast_prizes
WHEN OLD.granted_at IS NOT NULL
BEGIN SELECT RAISE(ABORT,'granted forecast prize is kept'); END;
--> statement-breakpoint
-- noah_egg_ticket_grants: たまご券を「持ち主と ref で 1 回だけ」配った印（ref は forecast-prize:YYYY-MM）。
CREATE TABLE IF NOT EXISTS noah_egg_ticket_grants (
  owner_id TEXT NOT NULL,
  ref TEXT NOT NULL,
  tickets INTEGER NOT NULL CHECK(tickets BETWEEN 1 AND 1000),
  nonce TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, ref)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_egg_ticket_grants_no_update BEFORE UPDATE ON noah_egg_ticket_grants
BEGIN SELECT RAISE(ABORT,'immutable egg ticket grant'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_egg_ticket_grants_no_delete BEFORE DELETE ON noah_egg_ticket_grants
BEGIN SELECT RAISE(ABORT,'immutable egg ticket grant'); END;
