-- 期間を決めて Agent を貸した記録（作業票 417 の E5。3.11）。足すだけ。
-- 貸すのは使う権利だけ。名義（noah_akira_titles）と公開した包みの持ち主は、この表では動かない。お金の動きも、ここには無い（条件の控えだけ）。
-- 渡すまでは、合言葉の指紋と期限だけを持つ。合言葉そのものは残さない。
CREATE TABLE IF NOT EXISTS noah_agent_rentals (
  id TEXT PRIMARY KEY NOT NULL,
  tool_id TEXT NOT NULL,
  lender_id TEXT NOT NULL,
  borrower_id TEXT,
  pay TEXT NOT NULL CHECK(pay IN ('monthly','share')),
  amount INTEGER NOT NULL CHECK(amount >= 1),
  days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 366),
  code_sha256 TEXT CHECK(code_sha256 IS NULL OR length(code_sha256) = 64),
  code_until INTEGER,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ends_at INTEGER,
  notice_at INTEGER,
  closed_at INTEGER,
  CHECK(borrower_id IS NULL OR borrower_id <> lender_id),
  CHECK((started_at IS NULL) = (borrower_id IS NULL) AND (started_at IS NULL) = (ends_at IS NULL)),
  CHECK(started_at IS NULL OR code_sha256 IS NULL),
  CHECK(pay <> 'share' OR amount <= 10000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_agent_rentals_code ON noah_agent_rentals(code_sha256) WHERE code_sha256 IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_agent_rentals_tool ON noah_agent_rentals(tool_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_agent_rentals_borrower ON noah_agent_rentals(borrower_id, tool_id, ends_at) WHERE borrower_id IS NOT NULL;
