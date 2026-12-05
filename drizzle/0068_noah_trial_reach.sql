-- Noah: 300 人の試行の続き（docs/noah/trial-300.md の 11 章。2026-12-04）。経路に結ぶカードと、300 人の到達の確定の記録。
-- Trial follow-up (codex backlog 160 §4.3): route-to-card binding and reach decisions only. Apply locally; production application requires explicit authorization.
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。既存の表は変えない。noah_trial_channels（0051）と noah_packages（0050）を指す。
-- 本文・本人の名前・本人の ID を置く列は無い。確定した人は、本人の印（owner-v1:…。NOAH_REVIEWER_OWNER_SCOPES と同じ形）で残す。

-- 経路に結んだカード。経路を足す時に 1 回だけ書き、後から変えない（入った人の数え方が、後から変わらないように）。
-- 行の無い経路（カードを決めない経路と、この表より前の経路）は、どのカードの成果も数える（docs/contracts/noah-shelf-queries-v1.sql の trial_totals）。
CREATE TABLE IF NOT EXISTS noah_trial_channel_packages (
  via TEXT PRIMARY KEY REFERENCES noah_trial_channels(via),
  package_id TEXT NOT NULL REFERENCES noah_packages(id)
);
--> statement-breakpoint
-- 300 人の到達の確定と、数え直し。1 行が 1 回の決定。消さない・書き換えない（後の行が前の行に勝つ）。seq は 1 から 1 つずつ（同時に押しても、同じ番号は 1 つだけ書ける）。
-- 数は、決めた時の trial_totals（段 3 まで）の写し。start_month は、定期便の本人の分と有料の差し引きを始める月（日本時間の暦の月。確定した日の次の月）。
-- 数え直しは、開始の月をそのまま残すか、300 人を下回った時に取り消す（NULL）かのどちらか。最初の確定のほかは、理由が要る。
CREATE TABLE IF NOT EXISTS noah_trial_reach (
  seq INTEGER PRIMARY KEY CHECK(seq >= 1),
  kind TEXT NOT NULL CHECK(kind IN ('confirm','recount')),
  pressed INTEGER NOT NULL CHECK(pressed >= 0),
  connected INTEGER NOT NULL CHECK(connected BETWEEN 0 AND pressed),
  first_result INTEGER NOT NULL CHECK(first_result BETWEEN 0 AND connected),
  returned INTEGER NOT NULL CHECK(returned BETWEEN 0 AND first_result),
  start_month TEXT CHECK(start_month IS NULL OR (start_month GLOB '20[0-9][0-9]-[01][0-9]' AND substr(start_month, 6, 2) BETWEEN '01' AND '12')),
  previous_start_month TEXT CHECK(previous_start_month IS NULL OR (previous_start_month GLOB '20[0-9][0-9]-[01][0-9]' AND substr(previous_start_month, 6, 2) BETWEEN '01' AND '12')),
  reason TEXT CHECK(reason IS NULL OR length(reason) BETWEEN 1 AND 200),
  decided_by TEXT NOT NULL CHECK(length(decided_by) = 73 AND decided_by GLOB 'owner-v1:*' AND substr(decided_by, 10) NOT GLOB '*[^0-9a-f]*'),
  decided_at INTEGER NOT NULL,
  CHECK(kind = 'recount' OR (start_month IS NOT NULL AND previous_start_month IS NULL)),                                    -- 確定は、取り消された後か最初だけ。開始の月を必ず持つ
  CHECK(kind = 'confirm' OR (seq > 1 AND previous_start_month IS NOT NULL AND (start_month IS NULL OR start_month = previous_start_month))), -- 数え直しは、確定の後だけ。残すか取り消すか
  CHECK(seq = 1 OR reason IS NOT NULL)
);
