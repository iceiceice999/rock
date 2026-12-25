-- Noah: 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3。docs/services/noah-hands.md の「受注の後の手」）。
-- 表を足すだけ。今ある表・列・行は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- お金は動かさない。置くのは、読んで照らした結果だけ。着金の番号と、売り場の入金の記録の番号は、サーバーの鍵の HMAC-SHA256 だけ（生の番号・口座の番号は置かない）。
-- 返信と納品の文は、暗号だけを置く。終わった行に、文は残さない（CHECK）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（NOAH_HANDS・NOAH_DOVE）は閉じたまま。

-- 返信と納品の 1 件。手の記録（noah_hand_calls）の 1 行に 1 つ。
-- order_key は受注の番号（応募した募集の番号と同じ物）。item_key は、返信なら相手の文の番号、納品なら納品物の版。
-- 同じ本人・同じ種類・同じ売り場・同じ受注・同じ番号は 1 つだけ（2 回出さない鍵）。
-- way: auto は Noah が売り場の公式の口から送る。owner は文を作るだけで、本人が売り場の頁を開いて送る。why は、本人が送る事になった理由の印。
-- state: sending（送っている途中）・waiting_owner（本人が送るのを待つ）・sent・failed・unknown（結果が分からない。送り直さない）・declined（本人が送らないと決めた）・expired。
CREATE TABLE IF NOT EXISTS noah_hand_after_items (
  call_id TEXT PRIMARY KEY NOT NULL CHECK (length(call_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  kind TEXT NOT NULL CHECK (kind IN ('reply', 'delivery')),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 80),
  order_key TEXT NOT NULL CHECK (length(order_key) BETWEEN 1 AND 96),
  item_key TEXT NOT NULL CHECK (length(item_key) BETWEEN 1 AND 40),
  way TEXT NOT NULL CHECK (way IN ('auto', 'owner')),
  why TEXT CHECK (why IS NULL OR length(why) BETWEEN 1 AND 40),
  payload_cipher TEXT,
  payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256) = 64),
  state TEXT NOT NULL CHECK (state IN ('sending', 'waiting_owner', 'sent', 'failed', 'unknown', 'declined', 'expired')),
  -- 売り場の記録で確かめた回数（3 回まで）と、次に確かめてよい時刻。
  checks INTEGER NOT NULL DEFAULT 0 CHECK (checks BETWEEN 0 AND 3),
  check_after INTEGER,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  finished_at INTEGER,
  CHECK (state NOT IN ('sending', 'waiting_owner') OR payload_cipher IS NOT NULL),
  CHECK (state NOT IN ('sent', 'failed', 'declined', 'expired') OR (payload_cipher IS NULL AND finished_at IS NOT NULL)),
  CHECK (state <> 'sending' OR way = 'auto'),
  CHECK (expires_at > created_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_after_items_key ON noah_hand_after_items(owner_id, kind, source, order_key, item_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_after_items_owner ON noah_hand_after_items(owner_id, agent_id, state, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_after_items_due ON noah_hand_after_items(state, expires_at);
--> statement-breakpoint
-- 行は消せない。同じ call_id の REPLACE でも、前の行を置き換えさせない。
CREATE TRIGGER IF NOT EXISTS noah_hand_after_items_no_replace BEFORE INSERT ON noah_hand_after_items
WHEN EXISTS (SELECT 1 FROM noah_hand_after_items i WHERE i.call_id = NEW.call_id)
  OR EXISTS (SELECT 1 FROM noah_hand_after_items i WHERE i.owner_id = NEW.owner_id AND i.kind = NEW.kind AND i.source = NEW.source AND i.order_key = NEW.order_key AND i.item_key = NEW.item_key)
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_after_items_no_delete BEFORE DELETE ON noah_hand_after_items
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_after_items is append-only');
END;
--> statement-breakpoint
-- 書き換えてよいのは、進み具合（state・why・文の暗号・確かめた回数・時刻）だけ。終わった行（sent・failed・declined・expired）は、もう変わらない。
CREATE TRIGGER IF NOT EXISTS noah_hand_after_items_forward BEFORE UPDATE ON noah_hand_after_items
WHEN OLD.state IN ('sent', 'failed', 'declined', 'expired')
  OR NEW.call_id IS NOT OLD.call_id OR NEW.owner_id IS NOT OLD.owner_id OR NEW.agent_id IS NOT OLD.agent_id OR NEW.kind IS NOT OLD.kind
  OR NEW.source IS NOT OLD.source OR NEW.order_key IS NOT OLD.order_key OR NEW.item_key IS NOT OLD.item_key OR NEW.way IS NOT OLD.way
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256 OR NEW.created_at IS NOT OLD.created_at OR NEW.expires_at IS NOT OLD.expires_at
  OR (NEW.payload_cipher IS NOT NULL AND NEW.payload_cipher IS NOT OLD.payload_cipher)
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_after_items only moves forward');
END;
--> statement-breakpoint
-- 照合が済んだ着金。売り場の入金の記録 1 つと、本人の口座の着金 1 つを照らして、合った物だけを置く（合わない物・決められない物は置かない）。
-- 1 つの着金は、1 つの受注にだけ付く。1 つの受注に付く着金も 1 つ。同じ本人の、同じ売り場の入金の記録も、1 回だけ（払い出しの番号が人ごとの通し番号の売り場でも、別の本人のじゃまにならない）。
-- gross_yen は売り場の記録の売上、fee_yen は売り場の手数料、bank_yen は口座に入った額（gross = fee + bank）。paid_on は売り場が払い出した日、posted_on は口座に入った日。
CREATE TABLE IF NOT EXISTS noah_hand_payments (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 80),
  order_key TEXT NOT NULL CHECK (length(order_key) BETWEEN 1 AND 96),
  payout_digest TEXT NOT NULL CHECK (length(payout_digest) = 64),
  deposit_digest TEXT NOT NULL CHECK (length(deposit_digest) = 64),
  gross_yen INTEGER NOT NULL CHECK (gross_yen BETWEEN 1 AND 1000000000),
  fee_yen INTEGER NOT NULL CHECK (fee_yen BETWEEN 0 AND 1000000000),
  bank_yen INTEGER NOT NULL CHECK (bank_yen BETWEEN 1 AND 1000000000),
  paid_on TEXT NOT NULL CHECK (length(paid_on) = 10),
  posted_on TEXT NOT NULL CHECK (length(posted_on) = 10),
  call_id TEXT NOT NULL CHECK (length(call_id) = 36),
  reconciled_at INTEGER NOT NULL,
  CHECK (gross_yen = fee_yen + bank_yen),
  CHECK (posted_on >= paid_on)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_payments_order ON noah_hand_payments(owner_id, source, order_key);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_payments_deposit ON noah_hand_payments(owner_id, deposit_digest);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_payments_payout ON noah_hand_payments(owner_id, source, payout_digest);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_payments_owner ON noah_hand_payments(owner_id, reconciled_at);
--> statement-breakpoint
-- 照合の記録は足すだけ。REPLACE で、前の行（受注・着金・売り場の記録のどれかが同じ行）を消させない。
CREATE TRIGGER IF NOT EXISTS noah_hand_payments_no_replace BEFORE INSERT ON noah_hand_payments
WHEN EXISTS (SELECT 1 FROM noah_hand_payments p WHERE p.id = NEW.id
    OR (p.owner_id = NEW.owner_id AND p.source = NEW.source AND p.order_key = NEW.order_key)
    OR (p.owner_id = NEW.owner_id AND p.deposit_digest = NEW.deposit_digest)
    OR (p.owner_id = NEW.owner_id AND p.source = NEW.source AND p.payout_digest = NEW.payout_digest))
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_payments_no_delete BEFORE DELETE ON noah_hand_payments
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_payments is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_payments_no_update BEFORE UPDATE ON noah_hand_payments
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_payments is append-only');
END;
