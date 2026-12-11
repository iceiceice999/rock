-- SNS reviewed providers (task 236). Only counters and scoped keyed digests are stored.
CREATE TABLE IF NOT EXISTS noah_sns_provider_quota (
  provider TEXT NOT NULL CHECK (provider IN ('x', 'youtube')),
  day TEXT NOT NULL CHECK (length(day) = 10),
  scope TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used >= 0),
  PRIMARY KEY (provider, day, scope)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_sns_x_opt_outs (
  owner_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  actor_mark TEXT NOT NULL CHECK (length(actor_mark) = 64),
  stopped_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, account_id, actor_mark)
);
