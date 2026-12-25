-- Noah: 分身の足し（審議 noah-proxy の W-noah-proxy-4・5・7。docs/precedents/rulings/noah-proxy.md）。
-- 表を足すだけ。既存の表（0099 の noah_bunshin_*）は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 文は 1 つも置かない（番号・時刻・数・決まった印だけ）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（NOAH_BUNSHIN*）は閉じたまま。

-- 取り込みの印（W-4）。同じ材料を 2 つの合図が同時に取らないよう、取る時に期限つきの印を 1 文で付ける。
-- 期限（claim_until）を過ぎた印は、次の合図が取り直せる。材料が終わったら、印は残っていてよい（期限で切れる）。
CREATE TABLE IF NOT EXISTS noah_bunshin_source_claims (
  source_id TEXT PRIMARY KEY NOT NULL CHECK (length(source_id) = 36),
  claim_until INTEGER NOT NULL CHECK (claim_until > 0),
  claimed_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_source_claims_until ON noah_bunshin_source_claims(claim_until);
--> statement-breakpoint
-- 分身がモデルを使った回数（W-5）。1 日（UTC の日付 YYYY-MM-DD）に 1 行。全員で 1 つの枠。
CREATE TABLE IF NOT EXISTS noah_bunshin_model_days (
  day TEXT PRIMARY KEY NOT NULL CHECK (length(day) = 10),
  calls INTEGER NOT NULL DEFAULT 0 CHECK (calls >= 0),
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 仮の OK を開けた理由（W-7。R-noah-proxy-07）。行が無い種類は、当たりの割合の道（rate）として扱う。
-- owner_early（本人が先に開けた）は、作業（work）と順番（plan）だけ。
CREATE TABLE IF NOT EXISTS noah_bunshin_gate_openings (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  topic TEXT NOT NULL CHECK (topic IN ('work', 'plan')),
  opened_by TEXT NOT NULL CHECK (opened_by IN ('rate', 'owner_early')),
  opened_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, topic)
);
