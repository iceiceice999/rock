-- Noah: リンクのページ（/u/<名前>）から来た依頼を 1 回だけ数えるための指紋（W-eve-link-page-2・R-eve-link-page-02）。
-- Link page uses: one fingerprint per accepted request, so a resend is counted once. Additive only. Counts stay in noah_link_page_stats ('used:<agent id>').
-- 足すだけの migration。今ある表・列・行は変えない。人を特定する物（使った人の番号・IP・Cookie・依頼の文）と、ページの名前・Agent の番号は置かない。
-- use_hash は依頼の番号の SHA-256。day は日本時間の日。40 日（候補）を過ぎた行は、定期の合図が少しずつ消す（lib/noah-link-use.ts）。
CREATE TABLE IF NOT EXISTS noah_link_page_uses (
  use_hash TEXT PRIMARY KEY NOT NULL CHECK (length(use_hash) = 64),
  day TEXT NOT NULL CHECK (length(day) = 10)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_link_page_uses_day ON noah_link_page_uses(day);
