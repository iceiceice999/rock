-- Eve の精度の記録（作業票 295。docs/services/eve-build-record.md）。足すだけ。今ある表は変えない。
-- 中身（設計の文・入力・成果・名前・メール）は入れない。owner_digest は本人の ID の SHA-256。
-- started・built・first_result は、同じ設計で 1 行だけ（eve_build_events_once）。
CREATE TABLE IF NOT EXISTS eve_build_events (
  id TEXT PRIMARY KEY NOT NULL,
  owner_digest TEXT NOT NULL CHECK (length(owner_digest) = 64),
  design_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('started','built','failed','first_result','gap')),
  model TEXT CHECK (model IS NULL OR length(model) <= 120),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 32),
  hands INTEGER NOT NULL DEFAULT 0 CHECK (hands >= 0),
  note TEXT CHECK (note IS NULL OR (kind = 'gap' AND length(note) <= 200)),
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS eve_build_events_once ON eve_build_events (design_id, kind) WHERE kind IN ('started','built','first_result');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_build_events_at ON eve_build_events (at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_build_events_design ON eve_build_events (design_id, kind, at);
