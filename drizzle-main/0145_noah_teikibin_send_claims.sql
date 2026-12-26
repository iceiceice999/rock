-- Noah: 定期便を銀行で送る前に置く「送る予定」の印と、その終わり（docs/noah/spec-124-teikibin-ledger.md の 4.10 章。2026-12-27）。
-- Teikibin send claims: who is about to send which line by bank, and how each claim ended. Additive only: no existing table, column or row is changed.
-- 足すだけの migration。今ある表・列・行は変えない。お金は送らない。
-- なぜ: 銀行で送った後・「送った」の印の前に、受け取り残高への取り込みか、別の運営の振込が入ると、同じ人へ 2 重に渡る。送る前に予定を置いて、両方を止める。
-- 口座の番号・本人の確かめの情報・名前は持たない。持つのは、月・人の番号・運営の番号・時刻・終わり方だけ。
-- どちらの表も、足すだけ。行は変えられず、消せない（下の trigger）。予定をやめる時は、予定を消さずに、終わりの行を足す。

-- 送る予定。終わりの行（noah_teikibin_send_claim_ends）が無い予定が「生きた予定」。同じ人・同じ月の生きた予定は 1 つだけ（置く文が確かめる）。
-- attempt は「何回目の予定か」（その人・その月の、前の予定の数 + 1）。同じ回は 1 行だけなので、同時に 2 つ置いても 1 つになる。
CREATE TABLE IF NOT EXISTS noah_teikibin_send_claims (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 64),
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  person_id TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (typeof(attempt) = 'integer' AND attempt BETWEEN 1 AND 1000),
  claimed_by TEXT NOT NULL CHECK (length(claimed_by) BETWEEN 1 AND 256),
  claimed_at INTEGER NOT NULL CHECK (typeof(claimed_at) = 'integer' AND claimed_at > 0),
  FOREIGN KEY (month, person_id) REFERENCES noah_teikibin_lines(month, person_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_teikibin_send_claims_attempt ON noah_teikibin_send_claims(month, person_id, attempt);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_send_claims_no_update BEFORE UPDATE ON noah_teikibin_send_claims
BEGIN SELECT RAISE(ABORT,'teikibin send claim is kept as written'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_send_claims_no_delete BEFORE DELETE ON noah_teikibin_send_claims
BEGIN SELECT RAISE(ABORT,'teikibin send claim is kept'); END;
--> statement-breakpoint
-- 予定の終わり。予定 1 つにつき 1 行まで。reason は、「送った」の印を付けた（marked）か、送らなかった（released）。
CREATE TABLE IF NOT EXISTS noah_teikibin_send_claim_ends (
  claim_id TEXT PRIMARY KEY NOT NULL REFERENCES noah_teikibin_send_claims(id),
  ended_by TEXT NOT NULL CHECK (length(ended_by) BETWEEN 1 AND 256),
  ended_at INTEGER NOT NULL CHECK (typeof(ended_at) = 'integer' AND ended_at > 0),
  reason TEXT NOT NULL CHECK (reason IN ('marked', 'released'))
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_send_claim_ends_no_update BEFORE UPDATE ON noah_teikibin_send_claim_ends
BEGIN SELECT RAISE(ABORT,'teikibin send claim end is kept as written'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_teikibin_send_claim_ends_no_delete BEFORE DELETE ON noah_teikibin_send_claim_ends
BEGIN SELECT RAISE(ABORT,'teikibin send claim end is kept'); END;
