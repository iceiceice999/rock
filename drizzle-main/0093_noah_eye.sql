-- Noah: Eye（共通の管理者画面）の段 2。押して変えた物を、本番の画面へ出す（作業票 304。docs/services/noah-eye.md の 5 章）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 行は消さない。取り下げ・承認・却下は state を変えるだけ（履歴が残る）。鍵そのものは入れない（key_hash は SHA-256 の指紋だけ）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_EYE_PUBLISH）は閉じたまま。

-- 運営者が作る、招いた人の鍵。期限と取り消しがある。mode = publish はすぐ出る、approval は運営者の承認を待つ。
CREATE TABLE IF NOT EXISTS noah_eye_keys (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  key_hash TEXT NOT NULL UNIQUE CHECK (length(key_hash) = 64),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  audience TEXT NOT NULL CHECK (audience IN ('avokado','salon','guest')),
  mode TEXT NOT NULL CHECK (mode IN ('publish','approval')),
  created_by TEXT NOT NULL CHECK (length(created_by) BETWEEN 1 AND 256),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by TEXT CHECK (revoked_by IS NULL OR length(revoked_by) BETWEEN 1 AND 256),
  last_used_at INTEGER,
  CHECK (expires_at > created_at)
);
--> statement-breakpoint
-- 操作 1 件が 1 行（2 章の型。ブラウザの localStorage noah.eye.ops と同じ中身）。author は owner（運営者の本人）か key（鍵を持つ人）。
CREATE TABLE IF NOT EXISTS noah_eye_ops (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 80),
  page TEXT NOT NULL CHECK (length(page) BETWEEN 1 AND 200),
  part_key TEXT NOT NULL CHECK (length(part_key) BETWEEN 1 AND 400),
  type TEXT NOT NULL CHECK (type IN ('rename','describe','hide','move','layout','appearance','request')),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) <= 400),
  src TEXT NOT NULL CHECK (length(src) <= 300),
  value TEXT CHECK (value IS NULL OR length(value) <= 600),
  before_value TEXT CHECK (before_value IS NULL OR length(before_value) <= 2000),
  state TEXT NOT NULL CHECK (state IN ('published','pending','withdrawn','rejected','request')),
  author TEXT NOT NULL CHECK (author IN ('owner','key')),
  author_id TEXT CHECK (author_id IS NULL OR length(author_id) BETWEEN 1 AND 256),
  key_id TEXT REFERENCES noah_eye_keys(id),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT CHECK (decided_by IS NULL OR length(decided_by) BETWEEN 1 AND 256),
  CHECK ((author = 'owner' AND author_id IS NOT NULL AND key_id IS NULL) OR (author = 'key' AND key_id IS NOT NULL AND author_id IS NULL)),
  CHECK (state <> 'request' OR type = 'request'),
  CHECK (type <> 'request' OR state IN ('request','withdrawn')),
  CHECK (author = 'owner' OR type <> 'request')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_eye_ops_owner_client ON noah_eye_ops(author_id, client_id) WHERE author = 'owner';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_eye_ops_key_client ON noah_eye_ops(key_id, client_id) WHERE author = 'key';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_ops_page_state ON noah_eye_ops(page, state, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_ops_key_created ON noah_eye_ops(key_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_ops_state_created ON noah_eye_ops(state, created_at);
