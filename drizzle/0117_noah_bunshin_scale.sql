-- Noah: 分身の足し（審議 noah-proxy の W-noah-proxy-2・3・4・5・7。docs/precedents/rulings/noah-proxy.md）。
-- 表を足すだけ。既存の表（0099 の noah_bunshin_*）は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 文は、暗号の列（*_cipher）にだけ置く。ほかは、番号・時刻・数・決まった印だけ。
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
--> statement-breakpoint
-- 聞いた物が人か Agent か（W-2）。質問 1 つに 1 行。今、入口が受けるのは person だけ。行が無い質問は person として扱う。
CREATE TABLE IF NOT EXISTS noah_bunshin_question_askers (
  question_id TEXT PRIMARY KEY NOT NULL CHECK (length(question_id) = 36),
  asker_kind TEXT NOT NULL CHECK (asker_kind IN ('person', 'agent'))
);
--> statement-breakpoint
-- 言葉の行（noah_bunshin_statements）の欄の足し（W-3。R-noah-proxy-10）。発言の辞書の論点の形のうち、0099 に無い欄だけを、言葉の行の id につなげて置く。
-- 日付・原文は、言葉の行の said_at・text_cipher。読みは暗号。番号は、本人ごとに 1 つだけ。
-- 辞書で文が変わると、新しい言葉の行を作って statement_id をつなぎ替える（前の行は文を消して withdrawn）。
CREATE TABLE IF NOT EXISTS noah_bunshin_statement_points (
  statement_id TEXT PRIMARY KEY NOT NULL CHECK (length(statement_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  point_id TEXT NOT NULL CHECK (length(point_id) BETWEEN 1 AND 100),
  speaker TEXT NOT NULL DEFAULT 'unknown' CHECK (speaker IN ('unknown', 'owner', 'other')),
  point_kind TEXT NOT NULL CHECK (point_kind IN ('decision', 'instruction', 'rejection')),
  reading_cipher TEXT CHECK (reading_cipher IS NULL OR length(reading_cipher) <= 8192),
  replaces TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(replaces) AND json_type(replaces) = 'array'),
  made_at INTEGER NOT NULL CHECK (made_at >= 0),
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_statement_points_point ON noah_bunshin_statement_points(owner_id, point_id);
--> statement-breakpoint
-- 貼った会話の中の、話し手の種類の数（W-3）。行の頭の印（本人の印と、「1:」「2:」の番号）で数える。会話の材料 1 つに 1 行。
-- 2 以上の材料と、行が無い材料は、「私の言葉です」をまとめて押す物に入れない。
CREATE TABLE IF NOT EXISTS noah_bunshin_source_speakers (
  source_id TEXT PRIMARY KEY NOT NULL CHECK (length(source_id) = 36),
  speakers INTEGER NOT NULL CHECK (speakers >= 0)
);
