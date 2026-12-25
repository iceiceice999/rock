-- 続けて任せる Agent の順番と、知らせの続き（W-noah-standing-1・2・6）。列と索引を足すだけ。今ある列と行の意味は変えない。
-- closed_ok: Noah を閉じても続く人か（1 か 0）。closed_checked_at: それを最後に確かめた時刻。全員の合図は closed_ok = 1 だけを読む。
-- polled_at: 実行中の仕事を最後に見た時刻（見ていない順に回す）。follows: 前の知らせの id（同じ本人・同じ Agent の report だけ）。
-- 0083_noah_standing.sql の後に当てる。本番への適用は AGENTS.md §6 の手順で行う（この作業では当てない）。
ALTER TABLE noah_standing_agents ADD COLUMN closed_ok INTEGER NOT NULL DEFAULT 0 CHECK (closed_ok IN (0, 1));
--> statement-breakpoint
ALTER TABLE noah_standing_agents ADD COLUMN closed_checked_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE noah_standing_agents ADD COLUMN polled_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE noah_standing_messages ADD COLUMN follows TEXT CHECK (follows IS NULL OR length(follows) = 36);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_standing_agents_closed ON noah_standing_agents(closed_ok, state, closed_checked_at);
