-- こどもの Ark を、18 歳になった本人へ渡した記録（作業票 286・417 の E9）。足すだけ。
-- 渡すまで: 合言葉の指紋と期限だけを持つ（合言葉そのものは残さない）。渡した後: 受け取った人・年輪の数・時刻だけを持つ。親の印・呼び名・生まれた年月は、どこにも書かない。
CREATE TABLE IF NOT EXISTS noah_ark_handovers (
  child_id TEXT PRIMARY KEY NOT NULL,
  code_sha256 TEXT CHECK(code_sha256 IS NULL OR length(code_sha256) = 64),
  code_until INTEGER,
  receiver_owner_id TEXT,
  rings INTEGER CHECK(rings IS NULL OR rings >= 0),
  received_at INTEGER,
  CHECK((received_at IS NULL AND receiver_owner_id IS NULL AND rings IS NULL AND code_sha256 IS NOT NULL AND code_until IS NOT NULL)
     OR (received_at IS NOT NULL AND receiver_owner_id IS NOT NULL AND rings IS NOT NULL AND code_sha256 IS NULL AND code_until IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_ark_handovers_code ON noah_ark_handovers(code_sha256) WHERE code_sha256 IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_ark_handovers_receiver ON noah_ark_handovers(receiver_owner_id, received_at) WHERE receiver_owner_id IS NOT NULL;
