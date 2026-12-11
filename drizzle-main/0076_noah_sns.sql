-- Noah: SNS の拡張（自分の SNS の中の出来事に、決めた反応を自動で返す。task 231。docs/services/noah-sns-extension.md）。
-- つないだアカウント（トークンは暗号にして置く）・ルール（承認したルールの写しの SHA-256 と承認）・出来事の記録・モデルの 1 日の枠。
-- 他の人のコメント・DM・メールの本文は、pending_cipher（処理の前の出来事を暗号にした物）の他には保存しない。
-- pending_cipher は、処理が終わった時と、受けてから 24 時間たった時に消す。
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。既存の表は変えない。

-- つないだアカウント。1 つの SNS のアカウントは、外していない間、1 人の Noah の利用者だけがつなげる（provider, account_id の一意）。
CREATE TABLE IF NOT EXISTS noah_sns_accounts (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  provider TEXT NOT NULL CHECK (provider IN ('instagram', 'threads', 'x', 'youtube', 'tiktok', 'line', 'mail', 'slack')),
  account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 120),
  username TEXT NOT NULL DEFAULT '' CHECK (length(username) <= 120),
  token_cipher TEXT CHECK (token_cipher IS NULL OR length(token_cipher) <= 8192),
  token_expires_at INTEGER,
  scopes TEXT NOT NULL DEFAULT '[]' CHECK (length(scopes) <= 1024),
  consent_version TEXT NOT NULL CHECK (length(consent_version) BETWEEN 1 AND 40),
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked', 'error')),
  sending TEXT NOT NULL DEFAULT 'on' CHECK (sending IN ('on', 'off')),
  self_test INTEGER NOT NULL DEFAULT 0 CHECK (self_test IN (0, 1)),
  last_poll_at INTEGER,
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) BETWEEN 1 AND 60),
  created_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (owner_id, provider, account_id),
  CHECK (status <> 'active' OR token_cipher IS NOT NULL),
  CHECK (status <> 'revoked' OR token_cipher IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_sns_accounts_external ON noah_sns_accounts(provider, account_id) WHERE status <> 'revoked';
--> statement-breakpoint
-- ルール。下書きは account_id が空でもよい。動かす（approved）には、つないだアカウントと承認が要る。
-- 直したら draft に戻り、承認が消える（approval_json は NULL）。
CREATE TABLE IF NOT EXISTS noah_sns_rules (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  provider TEXT NOT NULL CHECK (provider IN ('instagram', 'threads', 'x', 'youtube', 'tiktok', 'line', 'mail', 'slack')),
  account_id TEXT NOT NULL DEFAULT '' CHECK (length(account_id) <= 120),
  spec_json TEXT NOT NULL CHECK (length(spec_json) BETWEEN 2 AND 32768),
  state TEXT NOT NULL CHECK (state IN ('draft', 'approved', 'paused', 'stopped', 'expired')),
  pause_reason TEXT CHECK (pause_reason IS NULL OR length(pause_reason) BETWEEN 1 AND 80),
  snapshot_sha256 TEXT NOT NULL CHECK (length(snapshot_sha256) = 64),
  approval_json TEXT CHECK (approval_json IS NULL OR length(approval_json) <= 1024),
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (state <> 'approved' OR (approval_json IS NOT NULL AND account_id <> '')),
  CHECK (state <> 'draft' OR approval_json IS NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_rules_owner ON noah_sns_rules(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_rules_account ON noah_sns_rules(provider, account_id, state, created_at);
--> statement-breakpoint
-- 出来事の記録。同じ出来事は 1 回だけ仕事にする（provider, event_key の一意）。受け取った文は pending_cipher の中だけ。
-- 送った文は持ち主のルールの文（他の人の本文ではない）。processed_at は、送った・飛ばした・失敗した時刻（1 日の上限と、続く失敗を数える）。
CREATE TABLE IF NOT EXISTS noah_sns_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  provider TEXT NOT NULL CHECK (provider IN ('instagram', 'threads', 'x', 'youtube', 'tiktok', 'line', 'mail', 'slack')),
  account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 120),
  event_key TEXT NOT NULL CHECK (length(event_key) BETWEEN 3 AND 300),
  kind TEXT NOT NULL CHECK (kind IN ('comment', 'reply', 'mention', 'dm', 'mail', 'message')),
  actor_id TEXT NOT NULL CHECK (length(actor_id) <= 200),
  target_ref TEXT NOT NULL CHECK (length(target_ref) <= 300),
  occurred_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  processed_at INTEGER,
  -- 処理を取った時刻。知らせの直後と時刻の合図が同じ出来事を同時に処理しない（取れた 1 つだけが送る）。
  claimed_at INTEGER,
  rule_id TEXT CHECK (rule_id IS NULL OR length(rule_id) = 36),
  -- sending: 送る所の印（送る前に書く）。processed_at はその印の順（ルールごとに必ず増える）。同じ人・1 日の上限は、自分より先の印の数で見る。
  status TEXT NOT NULL CHECK (status IN ('received', 'no_account', 'no_rule', 'skipped', 'sending', 'sent', 'inbox', 'notified', 'failed')),
  skip_reason TEXT CHECK (skip_reason IS NULL OR length(skip_reason) BETWEEN 1 AND 40),
  sent_reply_text TEXT CHECK (sent_reply_text IS NULL OR length(sent_reply_text) <= 2000),
  sent_dm_text TEXT CHECK (sent_dm_text IS NULL OR length(sent_dm_text) <= 2000),
  reply_external_id TEXT CHECK (reply_external_id IS NULL OR length(reply_external_id) <= 200),
  dm_external_id TEXT CHECK (dm_external_id IS NULL OR length(dm_external_id) <= 200),
  inbox_ref TEXT CHECK (inbox_ref IS NULL OR length(inbox_ref) <= 200),
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) BETWEEN 1 AND 60),
  pending_cipher TEXT CHECK (pending_cipher IS NULL OR length(pending_cipher) <= 65536),
  CHECK (status = 'received' OR pending_cipher IS NULL),
  CHECK ((status = 'received') = (processed_at IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_sns_events_key ON noah_sns_events(provider, event_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_events_owner ON noah_sns_events(owner_id, received_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_events_status ON noah_sns_events(status, received_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_sns_events_rule ON noah_sns_events(rule_id, processed_at);
--> statement-breakpoint
-- モデルの 1 日の枠（日本の日付ごと・本人ごとの回数。全体の枠は、その日の合計）。文の中身は持たない。
CREATE TABLE IF NOT EXISTS noah_sns_model_usage (
  day TEXT NOT NULL CHECK (length(day) = 10),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  calls INTEGER NOT NULL DEFAULT 0 CHECK (calls >= 0),
  PRIMARY KEY (day, owner_id)
);
