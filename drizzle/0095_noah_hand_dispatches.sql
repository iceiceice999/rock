-- Noah: Dove の応募を、本人のパソコンへ 1 回だけ渡す箱と、受け取る端末（作業票 350。docs/services/noah-dove.md）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 鍵は SHA-256 だけ、提案文は暗号だけを置く。渡し終えた行・期限の切れた行に、提案文は残さない（CHECK）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（NOAH_DOVE）は閉じたまま。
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
