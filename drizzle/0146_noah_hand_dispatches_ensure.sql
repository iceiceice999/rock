-- Noah: 応募を本人のパソコンへ渡す箱と、受け取る端末の 2 つの表（0095）を、どの DB でも同じ形にする（作業票 412 の D8）。
-- 中身は 0095_noah_hand_dispatches.sql と同じ 6 文（CREATE … IF NOT EXISTS だけ）。もう表がある DB では、何も変わらない。無い DB では、2 つの表と 4 つの索引ができる。
-- なぜ: 本番に 0095 の 2 つの表があるかを、確かめられていない（作業票 411 の記録）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_DOVE）は閉じたまま。
CREATE TABLE IF NOT EXISTS noah_hand_devices (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  key_sha256 TEXT NOT NULL CHECK (length(key_sha256) = 64),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_devices_key ON noah_hand_devices(key_sha256);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_devices_live ON noah_hand_devices(owner_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_hand_dispatches (
  call_id TEXT PRIMARY KEY NOT NULL CHECK (length(call_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  run_id TEXT NOT NULL CHECK (length(run_id) = 36),
  seq INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 2),
  hand TEXT NOT NULL CHECK (hand = 'earn.proposal.send'),
  payload_cipher TEXT,
  payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256) = 64),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'taken', 'done', 'expired')),
  device_id TEXT CHECK (device_id IS NULL OR length(device_id) = 36),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  taken_at INTEGER,
  lease_until INTEGER,
  finished_at INTEGER,
  CHECK ((state IN ('waiting', 'taken')) = (payload_cipher IS NOT NULL)),
  CHECK ((state IN ('done', 'expired')) = (finished_at IS NOT NULL)),
  CHECK (state <> 'taken' OR (device_id IS NOT NULL AND taken_at IS NOT NULL AND lease_until IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_dispatches_owner ON noah_hand_dispatches(owner_id, state, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_dispatches_due ON noah_hand_dispatches(state, expires_at);
