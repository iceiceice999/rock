-- Noah: 定期便の台帳の、有料の同意（同意した金額・適用する月・文面の版・同意と撤回の時刻）と、締めた月の記録の訂正（元の明細・元の月・理由・承認した人・反映する月）。
-- Teikibin ledger follow-up (launch audit items 12, 15, 21 and 22): plan consents with the agreed amount, and corrections of closed months. Apply locally; production application requires explicit authorization.
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。既存の表と行は変えない。お金は送らない。
-- 仕様: docs/noah/spec-124-teikibin-ledger.md の 4.6 章と 4.7 章。

-- 有料の同意。1 人に、撤回していない同意は 1 つだけ。price_minor は、同意した時に画面に出ていた値段。
-- 値段がまだ一度も決まっていない時の同意（金額を見せない前の送り方）だけ NULL で、その後に初めて決めた値段への同意として扱う。
-- from_month は、この同意で差し引ける最初の締めの月。撤回は withdrawn_at に時刻を入れるだけで、行は残す。
CREATE TABLE IF NOT EXISTS noah_teikibin_plan_consents (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES noah_teikibin_people(id),
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor BETWEEN 1 AND 1000000),
  from_month TEXT NOT NULL CHECK (length(from_month) = 7),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 40),
  consented_at INTEGER NOT NULL,
  withdrawn_at INTEGER,
  CHECK (withdrawn_at IS NULL OR withdrawn_at >= consented_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_teikibin_plan_consents_active ON noah_teikibin_plan_consents(person_id) WHERE withdrawn_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_teikibin_plan_consents_person ON noah_teikibin_plan_consents(person_id, consented_at);
--> statement-breakpoint
-- 締めた月の記録の訂正。直しの行（entry_id）は、反映する月（applied_month）の入金と費用の記録として入り、その月の締めで反映される。
-- 元の記録（original_entry_id）は、締めた月（original_month）の物。承認した人（approved_by）は、直しを入れた審査者。
CREATE TABLE IF NOT EXISTS noah_teikibin_corrections (
  entry_id TEXT PRIMARY KEY REFERENCES noah_teikibin_entries(id),
  original_entry_id TEXT NOT NULL REFERENCES noah_teikibin_entries(id),
  original_month TEXT NOT NULL CHECK (length(original_month) = 7),
  applied_month TEXT NOT NULL CHECK (length(applied_month) = 7),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  approved_by TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  CHECK (applied_month > original_month),
  CHECK (entry_id <> original_entry_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_teikibin_corrections_original ON noah_teikibin_corrections(original_month, original_entry_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_teikibin_corrections_applied ON noah_teikibin_corrections(applied_month);
