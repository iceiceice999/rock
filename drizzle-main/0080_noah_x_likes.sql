-- Noah: owner-approved X like activity and transiently processed jobs (task 230 / S).
-- The migration is additive. It is intentionally not applied to production by this task.
CREATE TABLE IF NOT EXISTS noah_x_like_subscriptions (
  owner_id TEXT PRIMARY KEY NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  x_user_id TEXT NOT NULL CHECK (x_user_id GLOB '[0-9]*' AND length(x_user_id) BETWEEN 1 AND 25),
  subscription_id TEXT NOT NULL CHECK (length(subscription_id) BETWEEN 1 AND 200),
  consented_at INTEGER NOT NULL CHECK (consented_at > 0),
  last_event_at INTEGER NOT NULL DEFAULT 0 CHECK (last_event_at >= 0),
  last_backfill_at INTEGER NOT NULL DEFAULT 0 CHECK (last_backfill_at >= 0),
  backfill_day TEXT NOT NULL DEFAULT '' CHECK (length(backfill_day) <= 10),
  backfill_count INTEGER NOT NULL DEFAULT 0 CHECK (backfill_count >= 0 AND backfill_count <= 3),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'error')),
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) BETWEEN 1 AND 80),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_x_like_subscriptions_event ON noah_x_like_subscriptions(status, last_event_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_x_like_jobs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  like_id TEXT NOT NULL CHECK (length(like_id) BETWEEN 1 AND 80),
  post_id TEXT NOT NULL CHECK (post_id GLOB '[0-9]*' AND length(post_id) BETWEEN 1 AND 25),
  post_url TEXT NOT NULL DEFAULT '' CHECK (length(post_url) <= 2000),
  liked_at INTEGER NOT NULL CHECK (liked_at > 0),
  read_at INTEGER,
  understanding TEXT NOT NULL DEFAULT '' CHECK (length(understanding) <= 300),
  route TEXT NOT NULL DEFAULT 'wish' CHECK (route IN ('ingest', 'work', 'wish')),
  route_reason TEXT NOT NULL DEFAULT '' CHECK (length(route_reason) <= 160),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'read', 'routed', 'running', 'done', 'failed', 'skipped')),
  result_ref TEXT CHECK (result_ref IS NULL OR length(result_ref) <= 300),
  x_cost_micro_usd INTEGER NOT NULL DEFAULT 0 CHECK (x_cost_micro_usd >= 0),
  model_tokens INTEGER NOT NULL DEFAULT 0 CHECK (model_tokens >= 0),
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) BETWEEN 1 AND 80),
  created_at INTEGER NOT NULL CHECK (created_at > 0),
  updated_at INTEGER NOT NULL CHECK (updated_at > 0),
  UNIQUE (owner_id, post_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_x_like_jobs_owner_created ON noah_x_like_jobs(owner_id, created_at, id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_x_like_jobs_status ON noah_x_like_jobs(status, updated_at, id);
