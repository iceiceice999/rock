-- Noah: ホームの並び「ランキング」の集計（2026-12-25）。
-- Noah home ranking: how many people connected each agent in the recent window. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。人の ID は持たない（数だけ）。
-- 決まり: docs/precedents/rulings/noah-home.md の R-noah-home-06（W-noah-home-5）。数え方は lib/noah-directory-rank.ts。

-- Agent（系列）ごとの、直近 30 日（候補）につないだ人の数。運営者の接続は数えない。0 人の系列は行を持たない。
-- slot は、数えた回（UTC の日付と、その日の何時からの回か）。一覧が読むのは、noah_rank_rollups.ready_slot と同じ回の行だけ（数えている途中の行を読まない）。
CREATE TABLE IF NOT EXISTS noah_rank_counts (
  slot TEXT NOT NULL CHECK (length(slot) BETWEEN 1 AND 32),
  family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 1 AND 400),
  people INTEGER NOT NULL CHECK (people >= 1),
  PRIMARY KEY (slot, family_key)
);
--> statement-breakpoint
-- 数え直しを、1 日に数回（候補: 6 時間ごと）、1 つの要求だけが行うための印。
-- slot: 今、数えている（か、数え終えた）回。ready_slot: 数え終えて、一覧が読む回（まだ無ければ NULL）。
CREATE TABLE IF NOT EXISTS noah_rank_rollups (
  id TEXT PRIMARY KEY NOT NULL CHECK (id = 'connected'),
  slot TEXT NOT NULL CHECK (length(slot) BETWEEN 1 AND 32),
  started_at INTEGER NOT NULL,
  ready_slot TEXT CHECK (ready_slot IS NULL OR length(ready_slot) BETWEEN 1 AND 32)
);
