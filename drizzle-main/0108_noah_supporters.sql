-- 応援した人に開く物（W-company-capital-4。R-company-capital-06）。足すだけ。今ある表・列・行は変えない。
-- 応援した人かどうかは保存しない。照合済み（明細の行が paid）の応援があるかを、読むたびに noah_supports と noah_akira_lines から決める。だから、返金・取り消しですぐに外れる。
-- 額で広がる範囲は、ここに書かない（W-noah-stake-pass-6）。
-- 字数の上限は候補なので、表では縛らない。書く前に lib/noah-supporter-store.ts の NOAH_SUPPORTER_LIMITS で見る。
-- 作った人が選ぶ、応援した人に開く 2 つの物。
CREATE TABLE IF NOT EXISTS noah_supporter_perks (
  family_key TEXT PRIMARY KEY NOT NULL,
  creator_owner_id TEXT NOT NULL,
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
  body TEXT NOT NULL,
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
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, family_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_supporter_names_family ON noah_supporter_names(family_key, created_at);
