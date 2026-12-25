-- Eve が作る列（W-eve-need-resolution-2）。設計: docs/noah/spec-176-need-resolution.md の 8 章。
-- 本人の 1 文・負の印の言葉・名前は、この表に書かない。文は R2 の本人のファイル（eve/need-requests/v2/）に置き、request_key で指す。
-- 同じ人の同じ負は、1 日に 1 行だけ。lease_until は、番を持っている間の期限。順番を待つ行では、次に始めてよい時刻。
-- offered_at は、本人に差し出した時刻。presses は、使い始めるまでに本人が押した回数（頼んだ時が 1）。
CREATE TABLE IF NOT EXISTS eve_need_builds (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  signature_hash TEXT NOT NULL CHECK (length(signature_hash) = 64),
  day TEXT NOT NULL CHECK (length(day) = 10),
  request_key TEXT NOT NULL CHECK (length(request_key) = 64),
  type_key TEXT,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'building', 'trial', 'offered', 'accepted', 'declined', 'failed')),
  via TEXT CHECK (via IS NULL OR via IN ('built', 'type')),
  agent_id TEXT,
  people INTEGER NOT NULL DEFAULT 1 CHECK (people >= 1),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  run_no INTEGER NOT NULL DEFAULT 0 CHECK (run_no >= 0),
  reason TEXT,
  lease_until INTEGER,
  offered_at INTEGER,
  presses INTEGER NOT NULL DEFAULT 1 CHECK (presses >= 1),
  solved_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS eve_need_builds_once ON eve_need_builds (owner_id, signature_hash, day);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_need_builds_turn ON eve_need_builds (state, lease_until, updated_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_need_builds_owner ON eve_need_builds (owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_need_builds_type ON eve_need_builds (type_key, created_at);
