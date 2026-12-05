-- Shared compute pool: a points ledger (operations, lots, journal entries), gift codes,
-- and lot-based work with cross-owner verification. Rows are written by the application only.
CREATE TABLE IF NOT EXISTS noah_compute_point_ops (
  id TEXT PRIMARY KEY NOT NULL,
  cohort TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('grant','mint','spend','earn','fee','refund','gift','redeem','gift_return','tank_in','tank_out','expire')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  ref TEXT NOT NULL,
  counterparty TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(cohort, owner_scope, kind, ref)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_point_ops_history ON noah_compute_point_ops(cohort, owner_scope, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_point_lots (
  id TEXT PRIMARY KEY NOT NULL,
  cohort TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('base','starter','earned','gift','tank','refund','escrow','pool')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  remaining INTEGER NOT NULL CHECK(remaining >= 0 AND remaining <= amount),
  giftable INTEGER NOT NULL CHECK(giftable IN (0,1)),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_point_lots_owner ON noah_compute_point_lots(cohort, owner_scope, expires_at, id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_point_entries (
  op_id TEXT NOT NULL REFERENCES noah_compute_point_ops(id),
  lot_id TEXT NOT NULL REFERENCES noah_compute_point_lots(id),
  delta INTEGER NOT NULL CHECK(delta <> 0),
  PRIMARY KEY(op_id, lot_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_point_entries_lot ON noah_compute_point_entries(lot_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_point_gifts (
  id TEXT PRIMARY KEY NOT NULL,
  cohort TEXT NOT NULL,
  sender_scope TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL CHECK(amount > 0),
  created_at INTEGER NOT NULL,
  code_expires_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('open','redeemed','returned')),
  receiver_scope TEXT,
  closed_at INTEGER,
  CHECK((status = 'open') = (closed_at IS NULL)),
  CHECK(status <> 'redeemed' OR receiver_scope IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_point_gifts_sender ON noah_compute_point_gifts(cohort, sender_scope, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_point_gifts_open ON noah_compute_point_gifts(status, code_expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_pool_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  cohort TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  request_id TEXT NOT NULL,
  workload TEXT NOT NULL,
  artifact_hash TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  lot_count INTEGER NOT NULL CHECK(lot_count BETWEEN 1 AND 100),
  cost INTEGER NOT NULL CHECK(cost >= 0),
  verified_lots INTEGER NOT NULL DEFAULT 0 CHECK(verified_lots >= 0),
  paid INTEGER NOT NULL DEFAULT 0 CHECK(paid >= 0),
  consent_version TEXT NOT NULL,
  profile_revision INTEGER NOT NULL,
  canary INTEGER NOT NULL DEFAULT 0 CHECK(canary IN (0,1)),
  created_at INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('open','done','failed','cancelled','expired')),
  settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  finished_at INTEGER,
  UNIQUE(owner_scope, request_id),
  CHECK(verified_lots <= lot_count),
  CHECK(paid <= cost),
  CHECK((status = 'open') = (finished_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_jobs_owner ON noah_compute_pool_jobs(owner_scope, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_jobs_open ON noah_compute_pool_jobs(cohort, status, deadline);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_pool_lots (
  job_id TEXT NOT NULL REFERENCES noah_compute_pool_jobs(id),
  seq INTEGER NOT NULL CHECK(seq >= 0),
  cost INTEGER NOT NULL CHECK(cost >= 0),
  input_json TEXT,
  input_hash TEXT NOT NULL,
  replication INTEGER NOT NULL CHECK(replication BETWEEN 1 AND 5),
  status TEXT NOT NULL CHECK(status IN ('open','verified','failed')),
  expected_hash TEXT,
  result_hash TEXT,
  result_json TEXT,
  receipt_id TEXT UNIQUE,
  verified_by TEXT CHECK(verified_by IS NULL OR verified_by IN ('quorum','referee','canary')),
  verified_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(job_id, seq),
  CHECK((status = 'verified') = (receipt_id IS NOT NULL)),
  CHECK(status <> 'verified' OR (result_hash IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_lots_open ON noah_compute_pool_lots(status, seq, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_pool_runs (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  device_id TEXT NOT NULL REFERENCES noah_compute_devices(id),
  owner_scope TEXT NOT NULL,
  lease_id TEXT NOT NULL,
  leased_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('leased','returned','accepted','rejected','released','expired')),
  result_hash TEXT,
  result_json TEXT,
  elapsed_ms INTEGER CHECK(elapsed_ms IS NULL OR elapsed_ms >= 0),
  finished_at INTEGER,
  FOREIGN KEY(job_id, seq) REFERENCES noah_compute_pool_lots(job_id, seq),
  CHECK(status NOT IN ('returned','accepted','rejected') OR result_hash IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_compute_pool_runs_owner ON noah_compute_pool_runs(job_id, seq, owner_scope) WHERE status IN ('leased','returned','accepted','rejected');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_runs_lot ON noah_compute_pool_runs(job_id, seq, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_runs_device ON noah_compute_pool_runs(device_id, status, lease_until);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_compute_pool_hosts (
  device_id TEXT PRIMARY KEY NOT NULL REFERENCES noah_compute_devices(id),
  cohort TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('node','browser','android')),
  valid_streak INTEGER NOT NULL DEFAULT 0 CHECK(valid_streak >= 0),
  valid_total INTEGER NOT NULL DEFAULT 0 CHECK(valid_total >= 0),
  invalid_total INTEGER NOT NULL DEFAULT 0 CHECK(invalid_total >= 0),
  lapsed_total INTEGER NOT NULL DEFAULT 0 CHECK(lapsed_total >= 0),
  canary_total INTEGER NOT NULL DEFAULT 0 CHECK(canary_total >= 0),
  quarantined_until INTEGER NOT NULL DEFAULT 0,
  last_claim_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_hosts_owner ON noah_compute_pool_hosts(cohort, owner_scope);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_compute_pool_hosts_seen ON noah_compute_pool_hosts(cohort, last_claim_at);
