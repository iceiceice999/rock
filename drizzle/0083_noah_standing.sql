-- Noah: 続けて任せる Agent（出来事の箱・予定・記憶・聞いて待つ・知らせ。作業票 290。docs/noah/spec-290-standing-agent.md の 2 章）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 本人の文（依頼・出来事・記憶・知らせ・答え）は、暗号（*_cipher。鍵は NOAH_STANDING_KEY）の中にだけ置く。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_STANDING）は閉じたまま。

-- 続けて任せている Agent（設定と、実行中の印）。agent_id は自分用 Agent の番号。
CREATE TABLE IF NOT EXISTS noah_standing_agents (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  state TEXT NOT NULL CHECK (state IN ('on', 'paused', 'attention')),
  reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 40),
  connection_id TEXT NOT NULL CHECK (length(connection_id) = 36),
  profile_digest TEXT NOT NULL CHECK (length(profile_digest) = 64),
  agent_revision INTEGER NOT NULL CHECK (agent_revision >= 0),
  time_zone TEXT NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 80),
  daily_runs INTEGER NOT NULL CHECK (daily_runs BETWEEN 1 AND 12),
  running_run_id TEXT CHECK (running_run_id IS NULL OR length(running_run_id) = 36),
  running_since INTEGER,
  run_day TEXT NOT NULL DEFAULT '' CHECK (length(run_day) <= 10),
  run_count INTEGER NOT NULL DEFAULT 0 CHECK (run_count >= 0),
  fail_streak INTEGER NOT NULL DEFAULT 0 CHECK (fail_streak >= 0),
  last_run_at INTEGER,
  last_opened_at INTEGER NOT NULL,
  pumped_at INTEGER NOT NULL DEFAULT 0,
  approved_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (owner_id, agent_id),
  CHECK ((running_run_id IS NULL) = (running_since IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_agents_running ON noah_standing_agents(running_run_id) WHERE running_run_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_agents_state ON noah_standing_agents(state, updated_at);
--> statement-breakpoint
-- 出来事の箱。同じ (owner_id, agent_id, event_key) は 1 行にしかならない。本文は待ちの間だけ暗号で置く。
CREATE TABLE IF NOT EXISTS noah_standing_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  source TEXT NOT NULL CHECK (source IN ('schedule', 'follow_up', 'owner_reply', 'owner_message', 'work_returned', 'sns', 'x_like', 'share')),
  event_key TEXT NOT NULL CHECK (length(event_key) BETWEEN 3 AND 300),
  payload_cipher TEXT CHECK (payload_cipher IS NULL OR length(payload_cipher) <= 32768),
  status TEXT NOT NULL CHECK (status IN ('pending', 'claimed', 'done', 'skipped', 'failed', 'unknown')),
  reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 40),
  run_id TEXT CHECK (run_id IS NULL OR length(run_id) = 36),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  not_before INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  claimed_at INTEGER,
  finished_at INTEGER,
  CHECK (status IN ('pending', 'claimed') OR payload_cipher IS NULL),
  CHECK (status <> 'claimed' OR run_id IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_events_key ON noah_standing_events(owner_id, agent_id, event_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_events_due ON noah_standing_events(status, not_before, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_events_run ON noah_standing_events(run_id);
--> statement-breakpoint
-- 予定。本人が決める予定（schedule）と、Agent が自分で置く予定（follow_up）。本人の依頼は request_cipher にだけ置く。
CREATE TABLE IF NOT EXISTS noah_standing_timers (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  kind TEXT NOT NULL CHECK (kind IN ('schedule', 'follow_up')),
  set_by TEXT NOT NULL CHECK (set_by IN ('owner', 'agent')),
  due_at INTEGER NOT NULL,
  every_ms INTEGER NOT NULL CHECK (every_ms IN (0, 3600000, 86400000, 604800000)),
  until_at INTEGER,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  request_cipher TEXT CHECK (request_cipher IS NULL OR length(request_cipher) <= 16384),
  state TEXT NOT NULL CHECK (state IN ('active', 'paused', 'done')),
  fired_count INTEGER NOT NULL DEFAULT 0 CHECK (fired_count >= 0),
  created_run_id TEXT CHECK (created_run_id IS NULL OR length(created_run_id) = 36),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (kind <> 'follow_up' OR every_ms = 0),
  CHECK (set_by <> 'agent' OR (kind = 'follow_up' AND created_run_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_timers_due ON noah_standing_timers(state, due_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_timers_agent ON noah_standing_timers(owner_id, agent_id, state);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_timers_run ON noah_standing_timers(created_run_id) WHERE created_run_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_timers_owner_schedule ON noah_standing_timers(owner_id, agent_id) WHERE kind = 'schedule' AND set_by = 'owner' AND state <> 'done';
--> statement-breakpoint
-- 記憶。path は owner-notes・reported・last-result・progress/<名前>・notes/<名前> の 5 種類。中身は暗号。
CREATE TABLE IF NOT EXISTS noah_standing_memory (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  path TEXT NOT NULL CHECK (length(path) BETWEEN 1 AND 60),
  body_cipher TEXT NOT NULL CHECK (length(body_cipher) <= 16384),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 0 AND 8192),
  written_by TEXT NOT NULL CHECK (written_by IN ('owner', 'agent', 'system')),
  confirmed INTEGER NOT NULL DEFAULT 1 CHECK (confirmed IN (0, 1)),
  run_id TEXT CHECK (run_id IS NULL OR length(run_id) = 36),
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (owner_id, agent_id, path)
);
--> statement-breakpoint
-- 知らせ（report・ask・notice）。notice は文を置かず、符号（code）だけを置く。同じ dedupe_key は 1 行にしかならない。
CREATE TABLE IF NOT EXISTS noah_standing_messages (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  run_id TEXT CHECK (run_id IS NULL OR length(run_id) = 36),
  dedupe_key TEXT NOT NULL CHECK (length(dedupe_key) BETWEEN 3 AND 120),
  kind TEXT NOT NULL CHECK (kind IN ('report', 'ask', 'notice')),
  code TEXT CHECK (code IS NULL OR length(code) BETWEEN 1 AND 40),
  content_cipher TEXT CHECK (content_cipher IS NULL OR length(content_cipher) <= 32768),
  body_sha256 TEXT CHECK (body_sha256 IS NULL OR length(body_sha256) = 64),
  answer_cipher TEXT CHECK (answer_cipher IS NULL OR length(answer_cipher) <= 4096),
  used_run_id TEXT CHECK (used_run_id IS NULL OR length(used_run_id) = 36),
  ask_expires_at INTEGER,
  state TEXT NOT NULL CHECK (state IN ('new', 'read', 'answered', 'expired', 'dropped')),
  push TEXT NOT NULL CHECK (push IN ('none', 'pending', 'sent', 'skipped')),
  push_after INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  answered_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (kind <> 'notice' OR code IS NOT NULL),
  CHECK (kind = 'notice' OR content_cipher IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_messages_key ON noah_standing_messages(owner_id, agent_id, dedupe_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_messages_owner ON noah_standing_messages(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_messages_push ON noah_standing_messages(push, push_after);
