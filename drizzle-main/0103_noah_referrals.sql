-- Noah: 友だちの紹介の番号・紹介の記録・お礼の記録（2026-12-25。W-noah-launch-6、R-noah-launch-05・06）。
-- Noah referral codes, one permanent link per referred person, and the reward record. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。お礼は計算枠（ニューロン）だけで、お金は動かない。
-- 1 人に 1 つの番号。
CREATE TABLE IF NOT EXISTS noah_referral_codes (
  owner_id TEXT PRIMARY KEY NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 10),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 紹介された人 1 人に 1 行。主キーなので、2 回目の登録は入らない。自分で自分は紹介できない。
CREATE TABLE IF NOT EXISTS noah_referral_links (
  referred_id TEXT PRIMARY KEY NOT NULL CHECK (length(referred_id) BETWEEN 1 AND 256),
  referrer_id TEXT NOT NULL REFERENCES noah_referral_codes(owner_id),
  linked_at INTEGER NOT NULL,
  CHECK (referred_id <> referrer_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_referral_links_referrer ON noah_referral_links(referrer_id, linked_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_referral_links_fixed BEFORE UPDATE ON noah_referral_links
BEGIN SELECT RAISE(ABORT,'referral link is fixed'); END;
--> statement-breakpoint
-- お礼。紹介された人（referred）と、直接紹介した人（referrer）の 2 行だけ。さらに前の人の行は、下の trigger が断る。
-- line_digest は、紹介された人の eSIM の回線の印。1 回線で 1 人。points が 0 の行は、紹介した人が、その月の上限に届いていた記録。
CREATE TABLE IF NOT EXISTS noah_referral_rewards (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  referred_id TEXT NOT NULL REFERENCES noah_referral_links(referred_id),
  side TEXT NOT NULL CHECK (side IN ('referred', 'referrer')),
  owner_id TEXT NOT NULL,
  line_digest TEXT CHECK (line_digest IS NULL OR length(line_digest) = 64),
  month TEXT NOT NULL CHECK (length(month) = 7),
  points INTEGER NOT NULL CHECK (points >= 0),
  created_at INTEGER NOT NULL,
  CHECK ((side = 'referred') = (line_digest IS NOT NULL)),
  CHECK (side = 'referrer' OR (owner_id = referred_id AND points > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_referral_rewards_once ON noah_referral_rewards(referred_id, side);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_referral_rewards_line ON noah_referral_rewards(line_digest) WHERE line_digest IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_referral_rewards_owner ON noah_referral_rewards(owner_id, side, month);
--> statement-breakpoint
-- 紹介した人の行は、直接紹介した人（noah_referral_links の相手）だけ。
CREATE TRIGGER IF NOT EXISTS noah_referral_rewards_direct BEFORE INSERT ON noah_referral_rewards
WHEN NEW.side='referrer' AND NOT EXISTS (SELECT 1 FROM noah_referral_links l WHERE l.referred_id=NEW.referred_id AND l.referrer_id=NEW.owner_id)
BEGIN SELECT RAISE(ABORT,'referrer must be direct'); END;
