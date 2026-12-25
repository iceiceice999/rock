-- Noah: Eye（共通の管理者画面）の 2 つの表（R-noah-eye-06・12・16）。番号は仮（まとめ役が付け直す）。
-- 表を足すだけ。0093 の表は本番に適用済みなので変えない。何も入っていない DB に 2 回流しても、定義は変わらない。行は消さない。

-- 表紙（アイコン）を差し替える操作。noah_eye_ops の type は CHECK で 7 つに限っているので、同じ形の別の表に置く。
CREATE TABLE IF NOT EXISTS noah_eye_icons (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 80),
  page TEXT NOT NULL CHECK (length(page) BETWEEN 1 AND 200),
  part_key TEXT NOT NULL CHECK (length(part_key) BETWEEN 1 AND 400),
  type TEXT NOT NULL CHECK (type = 'icon'),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) <= 400),
  src TEXT NOT NULL CHECK (length(src) <= 300),
  value TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 80),
  before_value TEXT CHECK (before_value IS NULL OR length(before_value) <= 2000),
  state TEXT NOT NULL CHECK (state IN ('published','pending','withdrawn','rejected')),
  author TEXT NOT NULL CHECK (author IN ('owner','key')),
  author_id TEXT CHECK (author_id IS NULL OR length(author_id) BETWEEN 1 AND 256),
  key_id TEXT REFERENCES noah_eye_keys(id),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT CHECK (decided_by IS NULL OR length(decided_by) BETWEEN 1 AND 256),
  CHECK ((author = 'owner' AND author_id IS NOT NULL AND key_id IS NULL) OR (author = 'key' AND key_id IS NOT NULL AND author_id IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_eye_icons_owner_client ON noah_eye_icons(author_id, client_id) WHERE author = 'owner';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_eye_icons_key_client ON noah_eye_icons(key_id, client_id) WHERE author = 'key';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_icons_page_state ON noah_eye_icons(page, state, created_at);
--> statement-breakpoint
-- 管理者用の Agent の段。段を上げるたびに 1 行足す（いつ・だれが上げたか）。行が無い Agent は「自分たちだけ」（self）。
CREATE TABLE IF NOT EXISTS noah_agent_stages (
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 200),
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 2),
  stage TEXT NOT NULL CHECK (stage IN ('invited','public')),
  raised_by TEXT NOT NULL CHECK (length(raised_by) BETWEEN 1 AND 256),
  raised_at INTEGER NOT NULL,
  PRIMARY KEY (agent_id, revision),
  CHECK ((revision = 1 AND stage = 'invited') OR (revision = 2 AND stage = 'public'))
);
