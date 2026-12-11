-- Noah: スマホ共有の受け取り箱（task 234）。
-- 受けた本文は本人の箱だけに保存し、鍵はハッシュだけを保存する。本番 D1 には本人の明示許可なしに適用しない。
CREATE TABLE IF NOT EXISTS noah_inbox_items (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  source TEXT NOT NULL CHECK (source IN ('paste', 'share', 'shortcut') OR source LIKE 'sns:%'),
  url TEXT NOT NULL DEFAULT '' CHECK (length(url) <= 2000),
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  host TEXT NOT NULL DEFAULT '' CHECK (length(host) <= 255),
  image_key TEXT CHECK (image_key IS NULL OR length(image_key) <= 500),
  image_type TEXT NOT NULL DEFAULT '' CHECK (length(image_type) <= 80),
  image_text TEXT NOT NULL DEFAULT '' CHECK (length(image_text) <= 2000),
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'kept', 'done')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  delete_pending INTEGER NOT NULL DEFAULT 0 CHECK (delete_pending IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_inbox_items_owner ON noah_inbox_items(owner_id, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_inbox_keys (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  key_hash TEXT PRIMARY KEY NOT NULL CHECK (length(key_hash) = 64),
  key_ref TEXT NOT NULL CHECK (length(key_ref) BETWEEN 16 AND 80),
  label TEXT NOT NULL DEFAULT '' CHECK (length(label) <= 80),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER,
  rate_window_started_at INTEGER,
  rate_count INTEGER NOT NULL DEFAULT 0 CHECK (rate_count >= 0 AND rate_count <= 60)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_inbox_keys_owner_hash ON noah_inbox_keys(owner_id, key_hash);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_inbox_keys_ref ON noah_inbox_keys(key_ref);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_inbox_keys_owner ON noah_inbox_keys(owner_id, created_at);
