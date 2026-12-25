-- Noah: 任せ方の知らせ（2026-12-25。docs/precedents/rulings/noah-trust-notify.md の W-3〜W-6・docs/services/noah-trust.md）。
-- 列・表・索引を足すだけ。今ある列の意味と、表の CHECK は変えない。設定（NOAH_TRUST）は閉じたまま。
-- quiet: 1 の時は「鳴らさずに、記録だけ残す」。口座・身分証・支払いの「任せる」は、level = 'tell' と quiet = 1 の組で保存する。
ALTER TABLE noah_trust_settings ADD COLUMN quiet INTEGER NOT NULL DEFAULT 0 CHECK (quiet IN (0, 1));
--> statement-breakpoint
ALTER TABLE noah_trust_requests ADD COLUMN quiet INTEGER NOT NULL DEFAULT 0 CHECK (quiet IN (0, 1));
--> statement-breakpoint
-- digest: 1 の時は「1 件ごとに鳴らさず、1 日 1 回のまとめに入れる」。本人がまだ段を選んでいない種類の「知らせる」。
ALTER TABLE noah_trust_requests ADD COLUMN digest INTEGER NOT NULL DEFAULT 0 CHECK (digest IN (0, 1));
--> statement-breakpoint
-- 知らせを済ませた時刻。行を書いた後、鳴らす前に止まった行は NULL のまま残り、毎分の合図が鳴らし直す。
ALTER TABLE noah_trust_requests ADD COLUMN notified_at INTEGER;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_trust_requests_unrung ON noah_trust_requests(created_at) WHERE notified_at IS NULL AND quiet = 0 AND digest = 0;
--> statement-breakpoint
-- 1 日のまとめ（まだ選んでいない種類の数と「ほか n 件」）を送り終えた本人と日（UTC）。more_count はその合計。owner_id が '*' の行は、その日の全員分が済んだ印。
CREATE TABLE IF NOT EXISTS noah_trust_digests (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  day TEXT NOT NULL CHECK (length(day) = 10),
  more_count INTEGER NOT NULL CHECK (more_count >= 0),
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, day)
);
