-- 応援した人の段（W-company-capital-4。R-company-capital-03）。足すだけ。今ある表・列・行は変えない。
-- 段そのものは保存しない。照合済み（明細の行が paid）の応援があるかを、読むたびに noah_supports と noah_akira_lines から決める。だから、返金・取り消しですぐに外れる。
-- 額は、この 3 つの表のどこにも書かない（額で段を分けない）。
-- 作った人が選ぶ、応援した人に開く 3 つの物。
CREATE TABLE IF NOT EXISTS noah_supporter_perks (
  family_key TEXT PRIMARY KEY NOT NULL,
  creator_owner_id TEXT NOT NULL,
  early_agent_ref TEXT CHECK (early_agent_ref IS NULL OR length(early_agent_ref) BETWEEN 3 AND 300),
  monthly_request INTEGER NOT NULL CHECK (monthly_request IN (0, 1)),
  name_listed INTEGER NOT NULL CHECK (name_listed IN (0, 1)),
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 作った人への要望。1 人が 1 つの Agent に、1 月（日本の暦）1 件。
CREATE TABLE IF NOT EXISTS noah_supporter_requests (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  family_key TEXT NOT NULL,
  creator_owner_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK (length(month) = 7),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at INTEGER NOT NULL,
  CHECK (owner_id <> creator_owner_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_supporter_requests_month ON noah_supporter_requests(owner_id, family_key, month);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_supporter_requests_inbox ON noah_supporter_requests(creator_owner_id, family_key, created_at);
--> statement-breakpoint
-- 本人が「出す」と選んだ名前だけ。やめたら行を消す。
CREATE TABLE IF NOT EXISTS noah_supporter_names (
  owner_id TEXT NOT NULL,
  family_key TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, family_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_supporter_names_family ON noah_supporter_names(family_key, created_at);
