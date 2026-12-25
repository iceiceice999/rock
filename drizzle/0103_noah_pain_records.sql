-- 負の台帳（困りごとと、試した道の記録）を、1 件 1 行で持つ表（W-noah-data-commons-1）。コード: lib/noah-pain-ledger-db.ts。
-- 前は R2 の 1 つの物（noah/pain-ledger/v1.json）に全員の記録を入れていたので、同時に押すと記録が落ちた。
-- person は本人の id の hash。同じ人が同じ日（日本時間）に同じ道を何度押しても 1 行で、最後の答えが残る。
-- open_consent_version は、みんなの表に足す事に同意した時の文の版。NULL は同意なし（R2 から写した記録も NULL）。
CREATE TABLE IF NOT EXISTS noah_pain_records (
  person TEXT NOT NULL CHECK (length(person) = 64),
  want TEXT NOT NULL CHECK (length(want) BETWEEN 1 AND 48),
  route_key TEXT NOT NULL CHECK (length(route_key) BETWEEN 3 AND 400),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
  evidence TEXT NOT NULL CHECK (evidence IN ('external-record', 'machine-check', 'owner-accept')),
  expected_minor INTEGER NOT NULL CHECK (typeof(expected_minor) = 'integer' AND expected_minor BETWEEN 0 AND 100000000),
  at INTEGER NOT NULL CHECK (typeof(at) = 'integer' AND at > 0),
  open_consent_version TEXT CHECK (open_consent_version IS NULL OR length(open_consent_version) BETWEEN 1 AND 40),
  PRIMARY KEY (person, want, route_key, day)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_day ON noah_pain_records (person, day);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_pain_records_route ON noah_pain_records (want, route_key, person);
--> statement-breakpoint
-- R2 の古い記録を写し終えた印。写しは 1 回だけ。
CREATE TABLE IF NOT EXISTS noah_pain_copies (
  source TEXT PRIMARY KEY NOT NULL CHECK (length(source) BETWEEN 1 AND 200),
  copied_at INTEGER NOT NULL CHECK (typeof(copied_at) = 'integer' AND copied_at > 0),
  rows INTEGER NOT NULL CHECK (typeof(rows) = 'integer' AND rows >= 0)
);
