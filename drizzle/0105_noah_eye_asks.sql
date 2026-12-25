-- Noah: Eye の言葉の頼みを、モデルへ送る前に 1 行だけ足す（W-noah-eye-4・R-noah-eye-11）。1 日の数はこの行で数え、同じ番号の送り直しには前の返事を返す。
-- 表と索引を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 頼みの文・部品の文字・頁・アカウントの番号・鍵は入れない。asked_by は、運営者か鍵の印（owner-v1:…）。
-- reply は、返した変更の案 1 つ（型と、短い新しい文字）。案が無い時・返事を受け取れなかった時は空。day は UTC の日（1970-01-01 からの日数）。
CREATE TABLE IF NOT EXISTS noah_eye_asks (
  asked_by TEXT NOT NULL CHECK (length(asked_by) = 73),
  ask_id TEXT NOT NULL CHECK (length(ask_id) = 32),
  day INTEGER NOT NULL CHECK (day > 0),
  state TEXT NOT NULL CHECK (state IN ('waiting','done','down')),
  reply TEXT CHECK (reply IS NULL OR length(reply) <= 2000),
  asked_at INTEGER NOT NULL CHECK (asked_at > 0),
  PRIMARY KEY (asked_by, ask_id),
  CHECK (reply IS NULL OR state = 'done')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_eye_asks_day ON noah_eye_asks(day, asked_by);
