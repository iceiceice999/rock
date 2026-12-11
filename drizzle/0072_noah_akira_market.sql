-- Noah: アキラ決済の帳簿・名義・名義の売り場・手入れの選び方（codex/tasks/211〜217・221〜223）と、予測リーグ（task 224 の段 2）の表。2026-12-11。
-- Noah Akira ledger, title trade, title market, upkeep choice and the no-stakes forecast league.
-- 足すだけの migration（表・索引・trigger。全部 IF NOT EXISTS）。今ある表・列・行を消す物・意味を変える物は無い。
-- 中身は、下書き docs/contracts/noah-akira-v1.sql と docs/contracts/noah-forecast-league-v1.sql と同じ（tests/noah-akira-migration.test.mjs が確かめる）。
-- 本番の D1 に当てるのは、Mac 側（docs/noah/agent-market-go-live-20261211.md）。当てても、設定（NOAH_AKIRA・NOAH_MARKET_RULES・NOAH_FORECAST_LEAGUE）が閉の間は、行は入らない。
CREATE TABLE IF NOT EXISTS noah_akira_people (
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  -- 受け取り残高を、自分の支払いに先に使うか（相殺）。1 = 使う。
  offset_opt INTEGER NOT NULL DEFAULT 1 CHECK (offset_opt IN (0, 1)),
  -- 後払いの月の上限（円）。0 = 後払いを使わない。
  monthly_cap_minor INTEGER NOT NULL DEFAULT 0 CHECK (monthly_cap_minor BETWEEN 0 AND 99999999),
  payer_ref TEXT CHECK (payer_ref IS NULL OR length(payer_ref) BETWEEN 3 AND 255),
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 3 AND 255),
  method_label TEXT CHECK (method_label IS NULL OR length(method_label) <= 60),
  payer_terms TEXT CHECK (payer_terms IS NULL OR length(payer_terms) BETWEEN 1 AND 80),
  payer_agreed_at INTEGER,
  -- 本人が決めた、払い出しの最低額（円）。null = 全体の最低額を使う。
  payout_min_minor INTEGER CHECK (payout_min_minor IS NULL OR payout_min_minor BETWEEN 1 AND 99999999),
  -- 運営が「この人には銀行振込で払う」と決めた印。
  manual_payout INTEGER NOT NULL DEFAULT 0 CHECK (manual_payout IN (0, 1)),
  -- 払い出しの時に、外の実費（決済会社の送金の料金・銀行の振込の料金）を受け取る人が持つ事への同意。
  -- 文の版と、同意した時刻。確定している決まり（product-baseline の RQ15）: 外の実費は、事前の同意が要る。
  payout_terms TEXT CHECK (payout_terms IS NULL OR length(payout_terms) BETWEEN 1 AND 80),
  payout_agreed_at INTEGER,
  restricted_at INTEGER,
  restricted_reason TEXT CHECK (restricted_reason IS NULL OR length(restricted_reason) <= 80),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (realm, owner_id),
  CHECK ((method_ref IS NULL) = (payer_agreed_at IS NULL)),
  CHECK ((payout_terms IS NULL) = (payout_agreed_at IS NULL)),
  CHECK ((method_ref IS NULL) = (payer_terms IS NULL)),
  CHECK (method_ref IS NULL OR payer_ref IS NOT NULL),
  CHECK ((restricted_at IS NULL) = (restricted_reason IS NULL))
);
--> statement-breakpoint

-- 2. 請求の行。利用者に払ってもらう物の 1 行。分け方（率・実費を持つ側・作者）は、行を作った時に固定する。
CREATE TABLE IF NOT EXISTS noah_akira_lines (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'agent_usage', 'cloud_usage', 'plan', 'broker_fee')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 99999999),
  currency TEXT NOT NULL DEFAULT 'jpy' CHECK (currency = 'jpy'),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 200),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  month TEXT NOT NULL CHECK (length(month) = 7),
  creator_owner_id TEXT CHECK (creator_owner_id IS NULL OR length(creator_owner_id) BETWEEN 1 AND 256),
  agent_ref TEXT CHECK (agent_ref IS NULL OR length(agent_ref) BETWEEN 3 AND 300),
  -- 名義の売り買いの途中（仮の名義）の間に作った行は、作者の分を預かり口へ入れる。
  title_trade_id TEXT,
  take_bps INTEGER NOT NULL CHECK (take_bps BETWEEN 0 AND 10000),
  psp_bearer TEXT NOT NULL CHECK (psp_bearer IN ('company', 'creator')),
  detail TEXT NOT NULL DEFAULT '{}' CHECK (length(detail) <= 2000),
  statement_id TEXT,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'billed', 'paid', 'refunded', 'void')),
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  close_reason TEXT CHECK (close_reason IS NULL OR length(close_reason) <= 200),
  CHECK (creator_owner_id IS NULL OR creator_owner_id <> owner_id),
  CHECK (kind IN ('purchase', 'agent_usage') OR creator_owner_id IS NULL),
  CHECK (creator_owner_id IS NOT NULL OR (take_bps = 10000 AND psp_bearer = 'company')),
  CHECK (title_trade_id IS NULL OR creator_owner_id IS NOT NULL),
  CHECK (CASE state WHEN 'open' THEN statement_id IS NULL WHEN 'void' THEN 1 ELSE statement_id IS NOT NULL END)
);
--> statement-breakpoint
-- 同じ出来事の行は 1 つだけ（取り消した行の番号も、もう使わない）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_lines_reference ON noah_akira_lines(realm, kind, reference);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_lines_owner ON noah_akira_lines(realm, owner_id, state, month);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_lines_statement ON noah_akira_lines(statement_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_lines_creator ON noah_akira_lines(realm, creator_owner_id, created_at);
--> statement-breakpoint

-- 3. 明細。請求の行をまとめた 1 枚。きっかけは、その場（instant）・しきい値（threshold）・月の締め（month）。
CREATE TABLE IF NOT EXISTS noah_akira_statements (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  cause TEXT NOT NULL CHECK (cause IN ('instant', 'threshold', 'month')),
  month TEXT CHECK (month IS NULL OR length(month) = 7),
  line_count INTEGER NOT NULL CHECK (line_count BETWEEN 1 AND 1000),
  total_minor INTEGER NOT NULL CHECK (total_minor BETWEEN 1 AND 99999999),
  -- 受け取り残高から払う額と、カードなどで集金する額。集金は 0 か、50 円以上（円の最小の請求額）。
  offset_minor INTEGER NOT NULL CHECK (offset_minor >= 0),
  collect_minor INTEGER NOT NULL CHECK (collect_minor = 0 OR collect_minor >= 50),
  state TEXT NOT NULL CHECK (state IN ('open', 'collecting', 'paid', 'past_due', 'void')),
  due_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  closed_at INTEGER,
  close_reason TEXT CHECK (close_reason IS NULL OR length(close_reason) <= 200),
  CHECK (offset_minor + collect_minor = total_minor),
  CHECK ((cause = 'month') = (month IS NOT NULL)),
  CHECK ((state = 'paid') = (paid_at IS NOT NULL))
);
--> statement-breakpoint
-- 1 人につき、進行中の後払いの明細は 1 つ。その場の買い物の明細（instant）は、後払いの未払いで止めないので数えない（2026-12-11。task 212）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_statements_active ON noah_akira_statements(realm, owner_id) WHERE state IN ('open', 'collecting', 'past_due') AND cause <> 'instant';
--> statement-breakpoint
-- 同じ月の「月の締め」の明細は 1 つ（取り消した物は数えない）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_statements_month ON noah_akira_statements(realm, owner_id, month) WHERE cause = 'month' AND state <> 'void';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_statements_owner ON noah_akira_statements(realm, owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_statements_due ON noah_akira_statements(realm, state, due_at);
--> statement-breakpoint

-- 4. 集金。1 つの明細に対する、1 回の受け取りの試み。
CREATE TABLE IF NOT EXISTS noah_akira_collections (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  statement_id TEXT NOT NULL REFERENCES noah_akira_statements(id),
  attempt INTEGER NOT NULL CHECK (attempt BETWEEN 1 AND 20),
  rail TEXT NOT NULL CHECK (rail IN ('akira_test', 'stripe_card', 'stripe_bank')),
  -- on_session = 本人が画面にいる。off_session = 本人がいない（保存した支払い方法へ請求）。
  presence TEXT NOT NULL CHECK (presence IN ('on_session', 'off_session')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 50),
  state TEXT NOT NULL CHECK (state IN ('requested', 'authorized', 'succeeded', 'failed', 'canceled', 'unknown')),
  provider_ref TEXT CHECK (provider_ref IS NULL OR length(provider_ref) BETWEEN 3 AND 255),
  session_ref TEXT CHECK (session_ref IS NULL OR length(session_ref) BETWEEN 3 AND 255),
  -- 決済会社が取った実費（円）。成功した時に、決済会社の記録から読む。
  fee_minor INTEGER CHECK (fee_minor IS NULL OR fee_minor >= 0),
  failure TEXT CHECK (failure IS NULL OR length(failure) <= 80),
  requested_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK ((state = 'succeeded') = (fee_minor IS NOT NULL)),
  CHECK (realm = 'test' OR rail <> 'akira_test'),
  CHECK (fee_minor IS NULL OR fee_minor <= amount_minor)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_collections_attempt ON noah_akira_collections(statement_id, attempt);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_collections_provider ON noah_akira_collections(realm, provider_ref) WHERE provider_ref IS NOT NULL;
--> statement-breakpoint
-- 1 つの明細で、成功した集金は 1 つだけ。進行中の集金も 1 つだけ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_collections_succeeded ON noah_akira_collections(statement_id) WHERE state = 'succeeded';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_collections_running ON noah_akira_collections(statement_id) WHERE state IN ('requested', 'authorized', 'unknown');
--> statement-breakpoint

-- 5. 取引。同じ出来事で起きた動きのまとまり。plan に動きの全部を先に書き、動きを全部入れてから posted にする。
CREATE TABLE IF NOT EXISTS noah_akira_entries (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  kind TEXT NOT NULL CHECK (kind IN (
    'statement_hold', 'statement_paid', 'statement_void', 'refund',
    'payout_hold', 'payout_paid', 'payout_failed',
    'dispute_open', 'dispute_won', 'dispute_lost',
    'title_done', 'title_cancel', 'credit', 'adjust'
  )),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 200),
  move_count INTEGER NOT NULL CHECK (move_count BETWEEN 1 AND 4000),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 1),
  state TEXT NOT NULL CHECK (state IN ('posting', 'posted')),
  plan TEXT NOT NULL CHECK (length(plan) >= 2),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  actor TEXT NOT NULL CHECK (length(actor) BETWEEN 1 AND 256),
  created_at INTEGER NOT NULL,
  posted_at INTEGER,
  CHECK ((state = 'posted') = (posted_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_entries_reference ON noah_akira_entries(realm, kind, reference);
--> statement-breakpoint

-- 6. 動き。1 つの口から別の口へ、何円動いたかの 1 行。足すだけで、変えない・消さない。
-- 口の名前: person:<本人の ID>・company・psp:akira_test・psp:stripe・bank:manual・hold:<種類>:<番号>。
CREATE TABLE IF NOT EXISTS noah_akira_moves (
  entry_id TEXT NOT NULL REFERENCES noah_akira_entries(id),
  seq INTEGER NOT NULL CHECK (seq BETWEEN 1 AND 4000),
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  kind TEXT NOT NULL CHECK (kind IN (
    'card_in', 'offset_hold', 'offset_apply', 'offset_release',
    'sale', 'market_take', 'plan', 'cloud_usage', 'broker_fee', 'psp_share', 'psp_fee',
    'refund_sale', 'refund_take', 'refund_out',
    'payout_hold', 'payout_out', 'payout_share', 'payout_release', 'payout_fee',
    'dispute_hold', 'dispute_release', 'dispute_out', 'dispute_fee',
    'title_release', 'credit', 'adjust'
  )),
  from_account TEXT NOT NULL,
  to_account TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 99999999999),
  line_id TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (entry_id, seq),
  CHECK (from_account <> to_account),
  CHECK (from_account = 'company' OR from_account IN ('psp:akira_test', 'psp:stripe', 'bank:manual')
    OR (from_account LIKE 'person:_%' AND length(from_account) <= 263) OR (from_account LIKE 'hold:_%:_%' AND length(from_account) <= 300)),
  CHECK (to_account = 'company' OR to_account IN ('psp:akira_test', 'psp:stripe', 'bank:manual')
    OR (to_account LIKE 'person:_%' AND length(to_account) <= 263) OR (to_account LIKE 'hold:_%:_%' AND length(to_account) <= 300)),
  -- 本物のお金の帳簿に、試験の決済会社の口は出てこない。
  CHECK (realm = 'test' OR (from_account <> 'psp:akira_test' AND to_account <> 'psp:akira_test'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_moves_to ON noah_akira_moves(realm, to_account);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_moves_from ON noah_akira_moves(realm, from_account);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_moves_line ON noah_akira_moves(line_id) WHERE line_id IS NOT NULL;
--> statement-breakpoint
-- 動きを足せるのは、posting の取引にだけ。realm は取引と同じ。番号は取引の数の内。
CREATE TRIGGER IF NOT EXISTS noah_akira_moves_insert_guard BEFORE INSERT ON noah_akira_moves
WHEN NOT EXISTS (
  SELECT 1 FROM noah_akira_entries e
  WHERE e.id = NEW.entry_id AND e.state = 'posting' AND e.realm = NEW.realm AND NEW.seq <= e.move_count
)
BEGIN SELECT RAISE(ABORT, 'AKIRA_MOVE_ENTRY'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_moves_no_update BEFORE UPDATE ON noah_akira_moves
BEGIN SELECT RAISE(ABORT, 'AKIRA_MOVE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_moves_no_delete BEFORE DELETE ON noah_akira_moves
BEGIN SELECT RAISE(ABORT, 'AKIRA_MOVE_IMMUTABLE'); END;
--> statement-breakpoint
-- 取引は消さない。変えられるのは、動きが全部そろった時の posting → posted だけ。
CREATE TRIGGER IF NOT EXISTS noah_akira_entries_no_delete BEFORE DELETE ON noah_akira_entries
BEGIN SELECT RAISE(ABORT, 'AKIRA_ENTRY_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_entries_update_guard BEFORE UPDATE ON noah_akira_entries
WHEN NOT (
  OLD.state = 'posting' AND NEW.state = 'posted' AND NEW.posted_at IS NOT NULL
  AND NEW.id = OLD.id AND NEW.realm = OLD.realm AND NEW.kind = OLD.kind AND NEW.reference = OLD.reference
  AND NEW.move_count = OLD.move_count AND NEW.total_minor = OLD.total_minor AND NEW.plan = OLD.plan
  AND NEW.note = OLD.note AND NEW.actor = OLD.actor AND NEW.created_at = OLD.created_at
  AND (SELECT COUNT(*) FROM noah_akira_moves m WHERE m.entry_id = OLD.id) = OLD.move_count
  AND (SELECT COALESCE(SUM(m.amount_minor), 0) FROM noah_akira_moves m WHERE m.entry_id = OLD.id) = OLD.total_minor
)
BEGIN SELECT RAISE(ABORT, 'AKIRA_ENTRY_IMMUTABLE'); END;
--> statement-breakpoint

-- 7. 払い出し。受け取り残高を、その人の銀行口座へ送る 1 回。口座の番号は持たない。
CREATE TABLE IF NOT EXISTS noah_akira_payouts (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  -- 締めた月。この月の終わりまでに入った残高を払う。
  month TEXT NOT NULL CHECK (length(month) = 7),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 1),
  cost_share_minor INTEGER NOT NULL CHECK (cost_share_minor >= 0),
  net_minor INTEGER NOT NULL CHECK (net_minor >= 1),
  rail TEXT NOT NULL CHECK (rail IN ('akira_test', 'stripe_connect', 'bank_manual')),
  destination_ref TEXT CHECK (destination_ref IS NULL OR length(destination_ref) BETWEEN 3 AND 255),
  state TEXT NOT NULL CHECK (state IN ('pending', 'requested', 'paid', 'failed', 'held', 'unknown')),
  -- 何回目の送金か。失敗して、預かりを戻してからやり直すたびに 1 増える。取引の番号（payout:<id>:<回>）に使う。
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 20),
  provider_ref TEXT CHECK (provider_ref IS NULL OR length(provider_ref) BETWEEN 3 AND 255),
  paid_by TEXT,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  -- 分担がある払い出しは、その時の同意の文の版を写す。同意の無い人から、分担を取らない（RQ15）。
  consent_terms TEXT CHECK (consent_terms IS NULL OR length(consent_terms) BETWEEN 1 AND 80),
  -- 銀行振込の時に、運営が入れる、振込手数料の実額。分担がこれより多かった時は、差を受け取る人へ戻す。
  actual_fee_minor INTEGER CHECK (actual_fee_minor IS NULL OR actual_fee_minor BETWEEN 0 AND 99999999),
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK (cost_share_minor + net_minor = amount_minor),
  CHECK (cost_share_minor = 0 OR consent_terms IS NOT NULL),
  CHECK (realm = 'test' OR rail <> 'akira_test'),
  CHECK ((rail = 'stripe_connect') = (destination_ref IS NOT NULL)),
  CHECK ((state = 'paid') = (provider_ref IS NOT NULL AND settled_at IS NOT NULL AND paid_by IS NOT NULL) OR state IN ('requested', 'unknown', 'failed'))
);
--> statement-breakpoint
-- 同じ人・同じ締めの月の払い出しは 1 つ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_payouts_month ON noah_akira_payouts(realm, owner_id, month);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_payouts_provider ON noah_akira_payouts(realm, provider_ref) WHERE provider_ref IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_payouts_state ON noah_akira_payouts(realm, month, state);
--> statement-breakpoint

-- ここから下は第 6 段（名義の売り買い。codex/tasks/217）。それまでは、表はあるが、行は入らない。
-- 8. 名義。その Agent の「作者の分」を受け取る人の記録。足すだけ。今の名義は、effective_at が今以前で一番新しい行。
CREATE TABLE IF NOT EXISTS noah_akira_titles (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  cause TEXT NOT NULL CHECK (cause IN ('first', 'trade', 'claim', 'operator')),
  trade_id TEXT,
  effective_at INTEGER NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK ((cause = 'trade') = (trade_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_titles_time ON noah_akira_titles(realm, agent_ref, effective_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_titles_no_update BEFORE UPDATE ON noah_akira_titles
BEGIN SELECT RAISE(ABORT, 'AKIRA_TITLE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_titles_no_delete BEFORE DELETE ON noah_akira_titles
BEGIN SELECT RAISE(ABORT, 'AKIRA_TITLE_IMMUTABLE'); END;
--> statement-breakpoint

-- 9. 名義の売り買い。代金は、買い手が売り手へ直接払う。この表は、2 人の申し出と確かめを記録するだけ。お金を預からない。
CREATE TABLE IF NOT EXISTS noah_akira_trades (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  seller_owner_id TEXT NOT NULL CHECK (length(seller_owner_id) BETWEEN 1 AND 256),
  buyer_owner_id TEXT CHECK (buyer_owner_id IS NULL OR length(buyer_owner_id) BETWEEN 1 AND 256),
  price_minor INTEGER NOT NULL CHECK (price_minor BETWEEN 1 AND 99999999999),
  deposit_minor INTEGER NOT NULL CHECK (deposit_minor BETWEEN 0 AND 99999999999),
  fee_minor INTEGER NOT NULL CHECK (fee_minor BETWEEN 0 AND 99999999),
  -- 手数料を払う人。申し出の時に、設定の brokerFeePayer を写して固定する（R6。後から設定を変えても、進行中の売り買いは変わらない）。2026-12-11（task 221 の 3.3）。
  fee_payer TEXT NOT NULL CHECK (fee_payer IN ('seller', 'buyer')),
  fee_line_id TEXT,
  -- 重要な事の紙（台帳の実数）の要約。申し込みの時に固定する。
  facts_digest TEXT CHECK (facts_digest IS NULL OR length(facts_digest) = 64),
  -- 重要な事の紙そのもの（申し出の時の JSON）。後から作り直さず、ここから返す。
  facts TEXT CHECK (facts IS NULL OR length(facts) <= 4000),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 80),
  state TEXT NOT NULL CHECK (state IN (
    'offered', 'agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'balance_received', 'done', 'cancelled', 'frozen'
  )),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,
  close_reason TEXT CHECK (close_reason IS NULL OR length(close_reason) <= 200),
  -- 止める前の状態。運営が「止める前に戻す」と決めた時に、ここへ戻す。
  frozen_from TEXT CHECK (frozen_from IS NULL OR frozen_from IN (
    'agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'balance_received'
  )),
  -- 売り場（task 222）。売り場の「買いたい」・申し出から作った売り買いは、押した人・申し出た人だけが同意できる。それ以外は NULL（だれでも同意できる。task 217 のまま）。
  invited_owner_id TEXT CHECK (invited_owner_id IS NULL OR length(invited_owner_id) BETWEEN 1 AND 256),
  -- 引き継ぎの紙（task 222 の 2.3。設計書の 5.3）。売り手が書く 4 つの欄の JSON。紙（facts）とは別の列。
  handover TEXT CHECK (handover IS NULL OR length(handover) <= 2000),
  CHECK (invited_owner_id IS NULL OR invited_owner_id <> seller_owner_id),
  CHECK ((state = 'frozen') = (frozen_from IS NOT NULL)),
  CHECK (buyer_owner_id IS NULL OR buyer_owner_id <> seller_owner_id),
  CHECK (deposit_minor <= price_minor),
  CHECK ((state = 'offered') = (buyer_owner_id IS NULL) OR state IN ('cancelled')),
  CHECK ((state IN ('done', 'cancelled')) = (closed_at IS NOT NULL))
);
--> statement-breakpoint
-- 1 つの Agent で、進行中の売り買いは 1 つ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_trades_active ON noah_akira_trades(realm, agent_ref) WHERE state NOT IN ('done', 'cancelled');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_trades_people ON noah_akira_trades(realm, seller_owner_id, buyer_owner_id);
--> statement-breakpoint

-- ここから下は売り場（codex/tasks/222）。設定 marketOpen が偽の間は、行は入らない。
-- 10. 売りに出した名義。1 つの Agent に、有効な行は 1 つ。言い値（ask）か、申し出を受ける（open）。代金は預からない。
CREATE TABLE IF NOT EXISTS noah_akira_listings (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  -- 出した時の名義の持ち主。
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  mode TEXT NOT NULL CHECK (mode IN ('ask', 'open')),
  ask_minor INTEGER CHECK (ask_minor IS NULL OR ask_minor BETWEEN 1 AND 99999999999),
  deposit_minor INTEGER CHECK (deposit_minor IS NULL OR deposit_minor BETWEEN 0 AND 99999999999),
  -- 引き継ぎの紙（4 つの欄の JSON）。売り買いを作る時に、売り買いの行へ写す。
  handover TEXT CHECK (handover IS NULL OR length(handover) <= 2000),
  state TEXT NOT NULL CHECK (state IN ('active', 'closed')),
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  close_reason TEXT CHECK (close_reason IS NULL OR length(close_reason) <= 200),
  CHECK ((mode = 'ask') = (ask_minor IS NOT NULL)),
  CHECK ((mode = 'ask') = (deposit_minor IS NOT NULL)),
  CHECK (deposit_minor IS NULL OR deposit_minor <= ask_minor),
  CHECK ((state = 'closed') = (closed_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_listings_active ON noah_akira_listings(realm, agent_ref) WHERE state = 'active';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_listings_state ON noah_akira_listings(realm, state, created_at);
--> statement-breakpoint

-- 11. 買い手からの申し出。1 人が 1 つの Agent に出せる有効な申し出は 1 つ。期限は読む時に見る（定期の呼び出しは作らない）。
CREATE TABLE IF NOT EXISTS noah_akira_wants (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  -- 申し出た人。持ち主には返さない。
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  price_minor INTEGER NOT NULL CHECK (price_minor BETWEEN 1 AND 99999999999),
  state TEXT NOT NULL CHECK (state IN ('active', 'cancelled', 'accepted', 'declined')),
  trade_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  closed_at INTEGER,
  CHECK (expires_at > created_at),
  CHECK ((state = 'active') = (closed_at IS NULL)),
  CHECK ((state = 'accepted') = (trade_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_akira_wants_active ON noah_akira_wants(realm, agent_ref, owner_id) WHERE state = 'active';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_wants_agent ON noah_akira_wants(realm, agent_ref, state, created_at);
--> statement-breakpoint

-- ここから下は手入れの選び方（codex/tasks/223 の段 2。引き継ぎ書の判断 3）。設定 careOpen が偽の間は、'eve' の行は入らない。
-- 12. 手入れの選び方。1 つの Agent に 1 行。既定は「自分でする」（行が無い時も 'self' と読む）。持ち主が替わったら 'self' に戻す。
CREATE TABLE IF NOT EXISTS noah_akira_care (
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  mode TEXT NOT NULL CHECK (mode IN ('self', 'eve')),
  -- Eve に任せた時の、月の上限（円）。超える手入れは、持ち主に聞く。
  cap_minor INTEGER NOT NULL CHECK (cap_minor BETWEEN 0 AND 99999999),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (realm, agent_ref)
);
--> statement-breakpoint
-- 13. 手入れの記録。選び方を変えた事と、Eve がした事（いつ・何を・なぜ・いくら）。足すだけ。直す・消すは断る。
CREATE TABLE IF NOT EXISTS noah_akira_care_log (
  id TEXT PRIMARY KEY,
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  kind TEXT NOT NULL CHECK (kind IN ('mode', 'reset', 'charge', 'ask')),
  mode TEXT CHECK (mode IS NULL OR mode IN ('self', 'eve')),
  cap_minor INTEGER CHECK (cap_minor IS NULL OR cap_minor BETWEEN 0 AND 99999999),
  amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor BETWEEN 1 AND 99999999),
  line_id TEXT,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  actor TEXT NOT NULL CHECK (length(actor) BETWEEN 1 AND 256),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_care_log_agent ON noah_akira_care_log(realm, agent_ref, created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_care_log_no_update BEFORE UPDATE ON noah_akira_care_log
BEGIN SELECT RAISE(ABORT, 'AKIRA_CARE_LOG_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_akira_care_log_no_delete BEFORE DELETE ON noah_akira_care_log
BEGIN SELECT RAISE(ABORT, 'AKIRA_CARE_LOG_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_league_forecasts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  -- 当てる物。名義の単位（版を含まない tool_id）と、月（日本時間）。
  agent_ref TEXT NOT NULL CHECK (length(agent_ref) BETWEEN 3 AND 300),
  month TEXT NOT NULL CHECK (length(month) = 7),
  forecaster TEXT NOT NULL CHECK (length(forecaster) = 73),
  choice TEXT NOT NULL CHECK (choice IN ('up', 'flat', 'down', 'numbers')),
  p10_yen INTEGER NOT NULL CHECK (p10_yen BETWEEN -1000000000 AND 1000000000),
  p50_yen INTEGER NOT NULL CHECK (p50_yen BETWEEN -1000000000 AND 1000000000),
  p90_yen INTEGER NOT NULL CHECK (p90_yen BETWEEN -1000000000 AND 1000000000),
  -- 既定の予測（「同じくらい」と同じ数。記録した時の月ごとの数から）。うまさの比べる相手。
  base_p10_yen INTEGER NOT NULL CHECK (base_p10_yen BETWEEN -1000000000 AND 1000000000),
  base_p50_yen INTEGER NOT NULL CHECK (base_p50_yen BETWEEN -1000000000 AND 1000000000),
  base_p90_yen INTEGER NOT NULL CHECK (base_p90_yen BETWEEN -1000000000 AND 1000000000),
  -- 記録した時の noahLeagueCounted の答え（名義の持ち主・作った人・売り買いの 2 人・運営は 0）。後から変えない。
  counted INTEGER NOT NULL CHECK (counted IN (0, 1)),
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
  actual_yen INTEGER,
  hit INTEGER CHECK (hit IS NULL OR hit IN (0, 1)),
  error_yen INTEGER,
  pinball_yen INTEGER CHECK (pinball_yen IS NULL OR pinball_yen >= 0),
  base_pinball_yen INTEGER CHECK (base_pinball_yen IS NULL OR base_pinball_yen >= 0),
  resolved_at INTEGER,
  CHECK (p10_yen <= p50_yen AND p50_yen <= p90_yen),
  CHECK (base_p10_yen <= base_p50_yen AND base_p50_yen <= base_p90_yen),
  CHECK ((state = 'resolved') = (actual_yen IS NOT NULL AND hit IS NOT NULL AND error_yen IS NOT NULL AND pinball_yen IS NOT NULL
    AND base_pinball_yen IS NOT NULL AND resolved_at IS NOT NULL))
);
--> statement-breakpoint
-- 同じ人・同じ Agent・同じ月に、1 行だけ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_league_forecasts_one ON noah_league_forecasts(agent_ref, month, forecaster);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_league_forecasts_due ON noah_league_forecasts(state, month);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_league_forecasts_person ON noah_league_forecasts(forecaster, created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_league_forecasts_no_delete BEFORE DELETE ON noah_league_forecasts BEGIN SELECT RAISE(ABORT, 'noah league forecast is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_league_forecasts_frozen BEFORE UPDATE ON noah_league_forecasts
  WHEN OLD.state <> 'open' OR NEW.state <> 'resolved' OR NEW.id IS NOT OLD.id OR NEW.agent_ref IS NOT OLD.agent_ref
    OR NEW.month IS NOT OLD.month OR NEW.forecaster IS NOT OLD.forecaster OR NEW.choice IS NOT OLD.choice
    OR NEW.p10_yen IS NOT OLD.p10_yen OR NEW.p50_yen IS NOT OLD.p50_yen OR NEW.p90_yen IS NOT OLD.p90_yen
    OR NEW.base_p10_yen IS NOT OLD.base_p10_yen OR NEW.base_p50_yen IS NOT OLD.base_p50_yen OR NEW.base_p90_yen IS NOT OLD.base_p90_yen
    OR NEW.counted IS NOT OLD.counted OR NEW.created_at IS NOT OLD.created_at
  BEGIN SELECT RAISE(ABORT, 'noah league forecast is frozen'); END;
