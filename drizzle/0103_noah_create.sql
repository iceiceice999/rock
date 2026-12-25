-- 「仕事を作る」の保存（W-noah-job-create-2）。設計: docs/services/noah-create-influencer.md。足すだけの migration。今ある表は変えない。
-- 許可の鍵・DM の本文・本人確認の情報・お金の額は、この表に置かない。
-- 1 人・1 つの設計図に、止まっていない仕事は 1 つ。state: paused は連携が切れて止まっている。stopped は、本人が止めたか、収入が切れて終わった。
CREATE TABLE IF NOT EXISTS noah_create_runs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 64),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  blueprint_id TEXT NOT NULL CHECK (length(blueprint_id) BETWEEN 1 AND 160),
  state TEXT NOT NULL CHECK (state IN ('active', 'paused', 'stopped')),
  stage TEXT NOT NULL CHECK (length(stage) BETWEEN 1 AND 40),
  -- 計画・計画の始まりの日・次に作る番号・読んだ数字（JSON）。
  progress_json TEXT NOT NULL,
  lease_until INTEGER NOT NULL,
  next_advance_at INTEGER NOT NULL,
  notice_pending INTEGER NOT NULL DEFAULT 0 CHECK (notice_pending IN (0, 1)),
  -- 止まった時刻と理由（paused と stopped）。動いている間は NULL。
  stopped_at INTEGER,
  -- income-none・account-stopped・contract-ended は、収入が切れて終わった理由（W-noah-job-create-7）。
  stop_reason TEXT CHECK (stop_reason IS NULL OR stop_reason IN ('owner', 'instagram-link', 'income-none', 'account-stopped', 'contract-ended')),
  -- 相手の側で許可が切れていた連携の印（アカウントの番号と版。鍵ではない）。つなぎ直すと、印が変わる。
  link_lost TEXT CHECK (link_lost IS NULL OR length(link_lost) BETWEEN 1 AND 200),
  -- 前の物の番号。収入が切れて作り直した時だけ入る。
  prev_run_id TEXT CHECK (prev_run_id IS NULL OR length(prev_run_id) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_create_runs_live ON noah_create_runs(owner_id, blueprint_id) WHERE state <> 'stopped';
--> statement-breakpoint
-- 鍵は（本人・前の物の番号）。1 つの物の次は、1 つだけ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_create_runs_prev ON noah_create_runs(owner_id, prev_run_id) WHERE prev_run_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_runs_owner ON noah_create_runs(owner_id, blueprint_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_runs_due ON noah_create_runs(state, next_advance_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_runs_notice ON noah_create_runs(notice_pending) WHERE notice_pending = 1;
--> statement-breakpoint
-- 投稿 1 件。本人 + 投稿ごとの番号が主キー（同じ物を 2 回予約しない・2 回出さない鍵）。
CREATE TABLE IF NOT EXISTS noah_create_posts (
  owner_id TEXT NOT NULL,
  post_id TEXT NOT NULL CHECK (length(post_id) BETWEEN 1 AND 120),
  run_id TEXT NOT NULL REFERENCES noah_create_runs(id),
  cycle INTEGER NOT NULL CHECK (cycle >= 1),
  -- 出す中身（JSON）。作る前に時刻を過ぎた回は NULL。
  draft_json TEXT,
  state TEXT NOT NULL CHECK (state IN ('scheduled', 'publishing', 'published', 'skipped', 'stopped', 'needs-owner')),
  publish_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  claim_id TEXT,
  claimed_at INTEGER,
  external_id TEXT,
  published_at INTEGER,
  reasons_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (owner_id, post_id),
  CHECK (state <> 'publishing' OR (claim_id IS NOT NULL AND claimed_at IS NOT NULL)),
  CHECK (state <> 'published' OR external_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_posts_run ON noah_create_posts(run_id, publish_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_posts_due ON noah_create_posts(state, publish_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_posts_owner_day ON noah_create_posts(owner_id, publish_at);
--> statement-breakpoint
-- コメントと DM への返事の印（W-noah-job-create-2 の 4）。本人 + コメントの番号が主キー（同じコメントに 2 回返さない鍵）。相手の文と名前は、置かない。
CREATE TABLE IF NOT EXISTS noah_create_replies (
  owner_id TEXT NOT NULL,
  reply_id TEXT NOT NULL CHECK (length(reply_id) BETWEEN 1 AND 300),
  run_id TEXT NOT NULL REFERENCES noah_create_runs(id),
  -- waiting: 送っていない。もう一度届いたら、やり直す。unknown: 出たか分からない。もう送らない。
  state TEXT NOT NULL CHECK (state IN ('sending', 'sent', 'waiting', 'skipped', 'unknown')),
  claim_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL,
  external_id TEXT,
  reasons_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (owner_id, reply_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_replies_owner_day ON noah_create_replies(owner_id, claimed_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_create_replies_run ON noah_create_replies(run_id, claimed_at);
