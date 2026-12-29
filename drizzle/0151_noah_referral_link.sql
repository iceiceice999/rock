-- 紹介リンク（作業票 402）。足すだけ。数える表と止めた番号の表には、人の ID・IP・端末の印を入れない。
-- 「使われた」「つないだ」を 2 回数えない指紋は、今ある noah_link_page_uses（0107）を使う。
CREATE TABLE IF NOT EXISTS noah_referral_link_stats (
  code TEXT NOT NULL CHECK(code = 'x' OR length(code) = 10),
  day TEXT NOT NULL CHECK(length(day) = 10),
  agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 400),
  kind TEXT NOT NULL CHECK(kind IN ('opened','connected','used')),
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY (code, day, agent_id, kind)
);
--> statement-breakpoint
-- 決まりの紙に同意した記録。1 人に 1 行。
CREATE TABLE IF NOT EXISTS noah_referral_link_consents (
  owner_id TEXT PRIMARY KEY NOT NULL,
  version TEXT NOT NULL,
  agreed_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 運営が止めた番号。行がある間、その番号のリンクは効かない。
CREATE TABLE IF NOT EXISTS noah_referral_code_stops (
  code TEXT PRIMARY KEY NOT NULL CHECK(length(code) = 10),
  stopped_at INTEGER NOT NULL
);
