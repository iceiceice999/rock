-- Eve: 稼ぐ設計図の回と出来事（作業票 415 束1。2026-12-27）。
-- Additive only: the encrypted run payload is the only run content stored here.
-- 本番設定を開けず、外部投稿・送金・有料口の呼出しは行わない。

-- 同じ本人・同じ設計図の生きた回は 1 つ。終了した回は履歴として残す。
CREATE TABLE IF NOT EXISTS noah_standing_blueprint_runs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 3 AND 160),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 256),
  blueprint_id TEXT NOT NULL CHECK (length(blueprint_id) BETWEEN 1 AND 160),
  combination_version INTEGER NOT NULL CHECK (typeof(combination_version) = 'integer' AND combination_version >= 1),
  state TEXT NOT NULL CHECK (state IN ('running', 'owner', 'preparing', 'finished', 'stopped')),
  next_at INTEGER NOT NULL CHECK (typeof(next_at) = 'integer' AND next_at >= 0),
  lease_until INTEGER CHECK (lease_until IS NULL OR (typeof(lease_until) = 'integer' AND lease_until >= 0)),
  revision INTEGER NOT NULL CHECK (typeof(revision) = 'integer' AND revision >= 1),
  payload_cipher TEXT NOT NULL CHECK (length(payload_cipher) BETWEEN 1 AND 10000000),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= 0),
  in_flight TEXT CHECK (in_flight IS NULL OR length(in_flight) BETWEEN 1 AND 160),
  pending_notice_at INTEGER CHECK (pending_notice_at IS NULL OR (typeof(pending_notice_at) = 'integer' AND pending_notice_at >= 0)),
  FOREIGN KEY(owner_id, agent_id) REFERENCES noah_standing_agents(owner_id, agent_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_blueprint_runs_live_blueprint
  ON noah_standing_blueprint_runs(owner_id, blueprint_id)
  WHERE state NOT IN ('finished', 'stopped');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_blueprint_runs_due
  ON noah_standing_blueprint_runs(owner_id, agent_id, next_at, lease_until, created_at);
--> statement-breakpoint

-- 回の出来事。payload は置かず、工程番号と理由だけを暗号化回の外に記録する。
CREATE TABLE IF NOT EXISTS noah_standing_blueprint_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 3 AND 200),
  run_id TEXT NOT NULL REFERENCES noah_standing_blueprint_runs(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 256),
  revision INTEGER NOT NULL CHECK (typeof(revision) = 'integer' AND revision >= 1),
  event TEXT NOT NULL CHECK (event IN ('started', 'advanced', 'owner', 'preparing', 'submitted', 'stopped', 'finished')),
  step_id TEXT CHECK (step_id IS NULL OR length(step_id) BETWEEN 1 AND 160),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 400),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  UNIQUE(run_id, revision)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_blueprint_events_run
  ON noah_standing_blueprint_events(run_id, created_at, id);
