-- 負の台帳の記録と、公開の同意の数（W-noah-data-commons-1・2。決まり: docs/precedents/rulings/noah-data-commons.md の R-01・R-02・R-13）。
-- 足すだけの migration。今ある表・列・行は変えない。1 人・1 日（日本時間）・1 つの道につき 1 行で、最後の答えが残る。
-- 困りごとの文・名前・連絡先は持たない。person は本人の id の hash（lib/noah-pain-ledger.ts の noahPainPerson）で、応答には出さない。
CREATE TABLE IF NOT EXISTS noah_pain_records (
  person TEXT NOT NULL CHECK (length(person) = 64),
  want TEXT NOT NULL CHECK (length(want) BETWEEN 1 AND 48),
  route_key TEXT NOT NULL CHECK (length(route_key) BETWEEN 3 AND 400),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
  evidence TEXT NOT NULL CHECK (evidence IN ('external-record', 'machine-check', 'owner-accept')),
  expected_minor INTEGER NOT NULL CHECK (typeof(expected_minor) = 'integer' AND expected_minor >= 0),
  at INTEGER NOT NULL CHECK (typeof(at) = 'integer' AND at >= 0),
  -- 公開に同意した時の文の版。同意していない・取り消した・R2 から写した記録は NULL。
  open_consent_version TEXT CHECK (open_consent_version IS NULL OR length(open_consent_version) BETWEEN 1 AND 64),
  PRIMARY KEY (person, want, route_key, day)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_person_day ON noah_pain_records (person, day);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_want_at ON noah_pain_records (want, at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_at ON noah_pain_records (at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_open ON noah_pain_records (want, route_key) WHERE open_consent_version IS NOT NULL;
--> statement-breakpoint
-- 同意の数。epoch は、公開の同意が減るたび（取り消し・消去・印なしの答え直し）に増える。erase_epoch は、最後に自分の記録を消した時の epoch。
-- 行が無い人は、どちらも 0。全員の epoch の合計を「同意の版」として、置いてある集計が古くないかを見分ける。
CREATE TABLE IF NOT EXISTS noah_pain_consent_epochs (
  person TEXT PRIMARY KEY NOT NULL CHECK (length(person) = 64),
  epoch INTEGER NOT NULL DEFAULT 0 CHECK (typeof(epoch) = 'integer' AND epoch >= 0),
  erase_epoch INTEGER NOT NULL DEFAULT 0 CHECK (typeof(erase_epoch) = 'integer' AND erase_epoch BETWEEN 0 AND epoch)
);
