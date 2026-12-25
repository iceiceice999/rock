-- Noah: 応募の採点を、Dove のサーバーの流れへつなぐ（作業票 361。docs/services/noah-proposal-scoring.md）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 採点の途中の中身（募集の文・応募文の案・採点表）は暗号だけ。終わった行には残さない（CHECK）。台帳に、応募文と募集の文の列は無い。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（NOAH_DOVE・NOAH_DOVE_SCORING）は閉じたまま。
CREATE TABLE IF NOT EXISTS noah_proposal_scorings (
  call_id TEXT PRIMARY KEY NOT NULL CHECK (length(call_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  run_id TEXT NOT NULL CHECK (length(run_id) = 36),
  seq INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 2),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 80),
  posting TEXT NOT NULL CHECK (length(posting) BETWEEN 1 AND 100),
  state TEXT NOT NULL CHECK (state IN ('drafting', 'judging', 'choosing', 'done', 'failed')),
  payload_cipher TEXT,
  lease_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  CHECK ((state IN ('done', 'failed')) = (payload_cipher IS NULL)),
  CHECK ((state IN ('done', 'failed')) = (finished_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_proposal_scorings_due ON noah_proposal_scorings(state, updated_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_proposal_scorings_owner ON noah_proposal_scorings(owner_id, agent_id, state);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_proposal_ledger (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  run_id TEXT NOT NULL CHECK (length(run_id) BETWEEN 3 AND 60),
  date TEXT NOT NULL CHECK (length(date) = 10),
  venue TEXT NOT NULL,
  posting_ref TEXT NOT NULL CHECK (length(posting_ref) BETWEEN 1 AND 100),
  category TEXT NOT NULL,
  rubric_version INTEGER NOT NULL,
  candidate_id TEXT NOT NULL,
  approach TEXT NOT NULL,
  author TEXT NOT NULL,
  mean_weighted REAL NOT NULL,
  criteria TEXT NOT NULL,
  baseline_mean_weighted REAL,
  uplift REAL,
  agreement REAL,
  judges TEXT NOT NULL,
  split INTEGER NOT NULL CHECK (split IN (0, 1)),
  chosen_by TEXT NOT NULL CHECK (chosen_by IN ('score', 'person')),
  sent_at TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('pending', 'none', 'viewed', 'replied', 'hired')),
  outcome_at TEXT,
  income_minor INTEGER,
  currency TEXT,
  PRIMARY KEY (owner_id, run_id),
  CHECK (sent_at IS NOT NULL OR outcome = 'pending')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_proposal_ledger_sent ON noah_proposal_ledger(outcome, sent_at);
