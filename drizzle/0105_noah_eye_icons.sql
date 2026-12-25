-- Noah: Eye で変えたカードのアイコン（W-noah-eye-5・R-noah-eye-12）。
-- 表を足すだけ。既存の表（0093 の noah_eye_ops・noah_eye_keys）は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- noah_eye_ops の type は 7 つに限っているので、アイコンだけをこの表に入れる。読む側（lib/noah-eye-store.ts）が、2 つの表を 1 つの並びにする。
-- value は、今ある絵の番号だけ（lib/eye/icons.ts。cover:… か face:…）。画像は入れない。行は消さず、state を変えるだけ。
CREATE TABLE IF NOT EXISTS noah_eye_icons (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 80),
  page TEXT NOT NULL CHECK (page = '*'),
  part_key TEXT NOT NULL CHECK (part_key LIKE 'card:%' AND length(part_key) BETWEEN 6 AND 400),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) <= 400),
  src TEXT NOT NULL CHECK (length(src) <= 300),
  value TEXT NOT NULL CHECK ((value LIKE 'cover:%' OR value LIKE 'face:%') AND length(value) BETWEEN 6 AND 80),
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
CREATE INDEX IF NOT EXISTS noah_eye_icons_key_created ON noah_eye_icons(key_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_icons_state_created ON noah_eye_icons(state, created_at);
