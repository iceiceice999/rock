-- Eve の個人 DM。申請は 10 分。本文は暗号化し、解除時は紐づく相談も消す。
CREATE TABLE IF NOT EXISTS eve_telegram_links (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL UNIQUE,
  bot TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  until_ms INTEGER NOT NULL,
  user_id TEXT,
  chat_id TEXT,
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  since_ms INTEGER,
  UNIQUE(bot, user_id),
  CHECK(user_id IS chat_id),
  CHECK(since_ms IS NULL OR (user_id IS NOT NULL AND token_hash IS NULL AND code_hash IS NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS eve_telegram_turns (
  seq INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  link TEXT NOT NULL REFERENCES eve_telegram_links(id) ON DELETE CASCADE,
  bot TEXT NOT NULL,
  update_id INTEGER NOT NULL,
  message_id INTEGER,
  reply_id INTEGER,
  thread TEXT,
  job TEXT NOT NULL,
  phase TEXT NOT NULL,
  lease_ms INTEGER NOT NULL DEFAULT 0,
  expires_ms INTEGER NOT NULL,
  input TEXT,
  result TEXT,
  UNIQUE(bot, update_id),
  UNIQUE(link, message_id),
  UNIQUE(link, reply_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_telegram_pending ON eve_telegram_turns(phase, lease_ms, seq);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_telegram_thread ON eve_telegram_turns(link, thread, seq);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_telegram_retention ON eve_telegram_turns(expires_ms);
