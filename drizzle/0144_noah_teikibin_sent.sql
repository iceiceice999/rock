-- Noah: 定期便の「送った」の印と、戻ってきた振込の記録（W-noah-distribution-5。2026-12-25）。
-- Teikibin sent marks and returned-transfer records. Additive only: no existing table, column or row is changed.
-- 足すだけの migration。今ある表・列・行は変えない。お金は送らない（振込は運営が自分で行い、ここには結果だけを書く）。
-- 口座の番号・本人の確かめの情報は持たない。持つのは、振込の番号（運営が打つ文字）・時刻・運営の番号・その時の額だけ。
-- どちらの表も、足すだけ。行は変えられず、消せない（下の trigger）。戻ってきた振込は、印を消さずに、戻った記録を足す。
-- 決まり: docs/precedents/rulings/noah-distribution.md の R-01（W-noah-distribution-5）、docs/precedents/rulings/noah-port-day.md の R-03。

-- 「送った」の印。締めた月の、人ごとの結果（noah_teikibin_lines）の 1 行につき、戻っていない印は 1 つだけ。
-- attempt は「何回目の送りか」（その人・その月の、戻った記録の数 + 1）。同じ人・同じ月・同じ回は 1 行だけなので、同時に 2 つ付けても 1 つになる。
CREATE TABLE IF NOT EXISTS noah_teikibin_sent_marks (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 64),
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  person_id TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (typeof(attempt) = 'integer' AND attempt BETWEEN 1 AND 1000),
  -- 印を付けた時の、その行の現金の額（円）。1 か月の印の合計が、その月の締めで決まった額を超えない事を、この列で確かめる。
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor) = 'integer' AND amount_minor BETWEEN 1 AND 1000000000),
  -- 振込の番号。新しい印は、入口が 3〜64 文字の英数字と . _ : # / - に限る。前からある振込済みの行を写す時だけ、前の決まり（120 文字まで）の番号が入る。
  transfer_ref TEXT NOT NULL CHECK (length(transfer_ref) BETWEEN 3 AND 120),
  marked_by TEXT NOT NULL CHECK (length(marked_by) BETWEEN 1 AND 256),
  marked_at INTEGER NOT NULL CHECK (typeof(marked_at) = 'integer' AND marked_at > 0),
  FOREIGN KEY (month, person_id) REFERENCES noah_teikibin_lines(month, person_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_teikibin_sent_marks_attempt ON noah_teikibin_sent_marks(month, person_id, attempt);
--> statement-breakpoint
-- 同じ振込の番号は、戻った印を含めて、2 回使えない。
CREATE UNIQUE INDEX IF NOT EXISTS noah_teikibin_sent_marks_ref ON noah_teikibin_sent_marks(transfer_ref);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_sent_marks_no_update BEFORE UPDATE ON noah_teikibin_sent_marks
BEGIN SELECT RAISE(ABORT,'teikibin sent mark is kept as written'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_sent_marks_no_delete BEFORE DELETE ON noah_teikibin_sent_marks
BEGIN SELECT RAISE(ABORT,'teikibin sent mark is kept'); END;
--> statement-breakpoint
-- 戻ってきた振込の記録。印 1 つにつき 1 行まで（同時に 2 回戻しても 1 行）。この行がある印は「戻った印」で、その人は「送れていない」に戻る。
CREATE TABLE IF NOT EXISTS noah_teikibin_sent_returns (
  mark_id TEXT PRIMARY KEY NOT NULL REFERENCES noah_teikibin_sent_marks(id),
  returned_by TEXT NOT NULL CHECK (length(returned_by) BETWEEN 1 AND 256),
  returned_at INTEGER NOT NULL CHECK (typeof(returned_at) = 'integer' AND returned_at > 0),
  -- 戻ってきた入金の番号（銀行の明細の番号）。銀行の戻りを見てから戻すための証拠なので、必ず入れる。文字の決まりは、新しい振込の番号と同じ（口座の番号や名前は書かない）。
  return_ref TEXT NOT NULL CHECK (length(return_ref) BETWEEN 3 AND 64)
);
--> statement-breakpoint
-- 1 つの戻りの入金で、2 つの印を戻せない。
CREATE UNIQUE INDEX IF NOT EXISTS noah_teikibin_sent_returns_ref ON noah_teikibin_sent_returns(return_ref);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_sent_returns_no_update BEFORE UPDATE ON noah_teikibin_sent_returns
BEGIN SELECT RAISE(ABORT,'teikibin returned transfer is kept as written'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_sent_returns_no_delete BEFORE DELETE ON noah_teikibin_sent_returns
BEGIN SELECT RAISE(ABORT,'teikibin returned transfer is kept'); END;
