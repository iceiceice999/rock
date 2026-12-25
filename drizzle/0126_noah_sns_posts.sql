-- Noah: 予約投稿（自分のアカウントの投稿を、決めた時刻に 1 回だけ出す。2026-12-25）。
-- Noah scheduled posts on the owner's own SNS accounts. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。返信の表（noah_sns_events）とは分ける（投稿には相手がいない）。
-- 決まり: R-eve-sns-extension-03（docs/services/noah-sns-extension.md）。送れるのは、scheduled から sending に変えられた 1 回だけ。
CREATE TABLE IF NOT EXISTS noah_sns_posts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_id TEXT NOT NULL,
  body TEXT NOT NULL,
  image_refs TEXT NOT NULL DEFAULT '[]',
  -- 出す時刻（ミリ秒）と、本人が選んだ時計の時刻・時間帯。
  publish_at INTEGER NOT NULL,
  local_time TEXT NOT NULL CHECK (length(local_time) = 16),
  time_zone TEXT NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 64),
  state TEXT NOT NULL CHECK (state IN ('draft', 'scheduled', 'sending', 'posted', 'unknown', 'failed', 'cancelled')),
  snapshot_sha256 TEXT NOT NULL CHECK (length(snapshot_sha256) = 64),
  -- 本人が「予約する」を押した時の中身の指紋。中身を変えたら空に戻る。
  approval_sha256 TEXT,
  approved_at INTEGER,
  claimed_at INTEGER,
  external_id TEXT,
  error_code TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  CHECK (state IN ('draft', 'cancelled') OR (approval_sha256 IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK (state <> 'posted' OR external_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_posts_due ON noah_sns_posts(state, provider, publish_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_posts_owner ON noah_sns_posts(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_posts_account ON noah_sns_posts(provider, account_id, publish_at);
