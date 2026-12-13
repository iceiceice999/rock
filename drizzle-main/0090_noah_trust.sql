-- Noah: 任せ方（種類ごとに、たずねる・知らせる・任せる。作業票 298。docs/services/noah-trust.md・設計書 docs/noah/memo-20261214-design.md の 6.3）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 値そのもの（名前・口座番号・書類）は入れない。target は送り先の名前（ドメインかサービス名）、items は項目の種類の名前だけ。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_TRUST）は閉じたまま。

-- 本人が種類ごとに決めた段。行が無い種類は既定（lib/noah-trust.ts の NOAH_TRUST_CATEGORIES）。
CREATE TABLE IF NOT EXISTS noah_trust_settings (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  category TEXT NOT NULL CHECK (category IN ('money_out','payout_account','identity','personal','signup','send','publish','work')),
  level TEXT NOT NULL CHECK (level IN ('ask','tell','trust')),
  cap_minor INTEGER CHECK (cap_minor IS NULL OR (category = 'money_out' AND cap_minor BETWEEN 1 AND 10000000)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, category),
  CHECK (level <> 'trust' OR category NOT IN ('payout_account','identity')),
  CHECK (level <> 'trust' OR category <> 'money_out' OR cap_minor IS NOT NULL)
);
--> statement-breakpoint
-- たずねた事（kind = ask）と、知らせた事（kind = tell）。許可 1 つは、動き 1 つにだけ使える（approved → used）。
CREATE TABLE IF NOT EXISTS noah_trust_requests (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  category TEXT NOT NULL CHECK (category IN ('money_out','payout_account','identity','personal','signup','send','publish','work')),
  kind TEXT NOT NULL CHECK (kind IN ('ask','tell')),
  state TEXT NOT NULL CHECK (state IN ('waiting','approved','denied','expired','used','told')),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 40),
  source_ref TEXT NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 120),
  action_key TEXT NOT NULL CHECK (length(action_key) BETWEEN 1 AND 160),
  target TEXT NOT NULL CHECK (length(target) BETWEEN 1 AND 80),
  items TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items) AND json_type(items) = 'array'),
  amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor >= 0),
  currency TEXT CHECK (currency IS NULL OR length(currency) = 3),
  decided_via TEXT CHECK (decided_via IS NULL OR decided_via IN ('screen','device','push')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  decided_at INTEGER,
  used_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  UNIQUE (owner_id, action_key),
  CHECK ((kind = 'tell') = (state = 'told'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_trust_requests_owner_state ON noah_trust_requests(owner_id, state, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_trust_requests_owner_created ON noah_trust_requests(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_trust_requests_kind_created ON noah_trust_requests(kind, created_at);
