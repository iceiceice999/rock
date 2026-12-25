-- Eve が作り終えた Agent の成績の台帳（W-company-role-4。決まり: docs/precedents/rulings/company-role.md の R-company-role-03）。
-- 足すだけの migration。今ある表・列・行は変えない。何度流しても定義が変わらない。
-- 依頼の文・成果の中身・人の番号を置く列は無い（0073 の表と同じ決まり）。だれの物かは、名義の台帳（noah_akira_titles）が持ち、agent_ref でつながる。
-- passed は Jev の判定の写し。Eve と画面はここに書かない（AGENTS.md §7）。お金は円の 1,000 分の 1 の整数。時刻は epoch ミリ秒。
CREATE TABLE IF NOT EXISTS eve_build_results (
  -- 作った 1 回の番号。自分用 Agent の番号と同じなので、同じ Agent の行は 1 つだけ。
  build_id TEXT PRIMARY KEY NOT NULL CHECK (length(build_id) = 36),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  -- 設計に工程の名前が無い時は NULL（本文から推し量らない）。
  step_ref TEXT CHECK (step_ref IS NULL OR length(step_ref) BETWEEN 1 AND 64),
  model_ref TEXT NOT NULL CHECK (length(model_ref) BETWEEN 1 AND 200),
  place TEXT NOT NULL CHECK (place IN ('cloud', 'device')),
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
  -- 使った量や時間が読めない時は NULL（0 と書かない）。
  cost_milli_yen INTEGER CHECK (cost_milli_yen IS NULL OR cost_milli_yen BETWEEN 0 AND 1000000000000),
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  recorded_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_build_results_agent ON eve_build_results (agent_ref, recorded_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_build_results_month ON eve_build_results (recorded_at, step_ref, model_ref);
