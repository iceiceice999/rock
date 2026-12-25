-- Noah: 登録エージェントの続き（審議 noah-registration-agent の W-1・W-10。2026-12-25）。
-- Noah registration agent: expiry notices of sealed numbers, and one-time owner permits. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。値（番号・氏名など）は、どの表にも入れない。番号 0120 は仮。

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
