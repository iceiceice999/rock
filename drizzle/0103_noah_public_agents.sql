-- Noah: 公益の Agent の印（2026-12-25）。運営が付ける。The operator's mark for public-interest Agents. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。お金は送らない。
-- 決まり: docs/precedents/rulings/noah-payments.md の R-noah-payments-04（W-noah-payments-5 の 1 段目）。
-- 印は、税の扱いを表さない。外した印の行も残す（だれが・いつ・なぜ）。

CREATE TABLE IF NOT EXISTS noah_public_agents (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  -- noah_supports の family_key と同じ、版を含まない Agent の番号。
  family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 300),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 400),
  marked_by TEXT NOT NULL CHECK (length(marked_by) BETWEEN 1 AND 256),
  marked_at INTEGER NOT NULL,
  removed_by TEXT CHECK (removed_by IS NULL OR length(removed_by) BETWEEN 1 AND 256),
  removed_at INTEGER,
  removed_reason TEXT CHECK (removed_reason IS NULL OR length(removed_reason) BETWEEN 10 AND 400),
  CHECK ((removed_at IS NULL) = (removed_by IS NULL)),
  CHECK ((removed_at IS NULL) = (removed_reason IS NULL))
);
--> statement-breakpoint
-- 付いている印は、Agent 1 つに 1 つ（同時に 2 回押しても 1 つ）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_public_agents_active ON noah_public_agents(family_key) WHERE removed_at IS NULL;
