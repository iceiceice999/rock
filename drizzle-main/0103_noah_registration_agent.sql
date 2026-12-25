-- Noah: 登録エージェントの続き（審議 noah-registration-agent の W-1・W-8・W-10。2026-12-25）。
-- Noah registration agent: expiry notices of sealed numbers, one-time owner permits, and the owner's state at each venue. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。値（番号・氏名など）は、どの表にも入れない。番号 0103 は仮。

-- 期限の 30 日前の知らせを、期限ごとに 1 回にするための印。封 1 つに、期限は 1 つ。
CREATE TABLE IF NOT EXISTS noah_identity_seal_notices (
  seal_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  expires_on TEXT NOT NULL CHECK (length(expires_on) = 10),
  notified_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 本人の鍵で署名した許可（この登録先に、この版で、この登録情報のアカウントで、1 回だけ出してよい）。確かめるのは、登録を実行する役。
-- used_job は、その許可を渡した仕事。1 度入ったら、ほかの仕事には渡さない。
CREATE TABLE IF NOT EXISTS noah_identity_permits (
  nonce TEXT PRIMARY KEY NOT NULL CHECK (length(nonce) = 36),
  owner_id TEXT NOT NULL,
  seal_id TEXT NOT NULL,
  destination TEXT NOT NULL CHECK (length(destination) BETWEEN 1 AND 80),
  destination_revision INTEGER NOT NULL CHECK (destination_revision >= 1),
  signature TEXT NOT NULL CHECK (length(signature) = 88),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  used_job TEXT,
  used_at INTEGER,
  CHECK ((used_job IS NULL) = (used_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_identity_permits_owner ON noah_identity_permits(owner_id, seal_id, destination, expires_at);
--> statement-breakpoint
-- 本人ごとの、売り場の状態。同じ本人・同じ売り場に 1 行だけ（同時に来た登録は、1 つだけが進む）。
-- registering: 登録を頼んだ。usable: 使える。unknown: 結果が分からない（送り直さない）。waiting: 相手が止まっていて、next_at を待つ。resting: 3 回だめで、その売り場だけ休む。
CREATE TABLE IF NOT EXISTS noah_owner_venues (
  owner_id TEXT NOT NULL,
  venue TEXT NOT NULL CHECK (length(venue) BETWEEN 1 AND 80),
  state TEXT NOT NULL CHECK (state IN ('registering', 'usable', 'unknown', 'waiting', 'resting')),
  job_id TEXT NOT NULL,
  agent_id TEXT,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 1 AND 3),
  next_at INTEGER,
  woke_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, venue)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_owner_venues_job ON noah_owner_venues(job_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_owner_venues_due ON noah_owner_venues(state, next_at);
