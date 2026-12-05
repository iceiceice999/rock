-- Noah: 仕事を取ってくる Agent が取った仕事を、人と端末に分けて回し、1 件ごとの貢献を残す台帳（指示書 160 の 4.10。docs/services/noah-work-share.md）。
-- Work share ledger: members' declared check capacity, accepted orders (plan fixed at acceptance), device lots sent as shared compute pool jobs (0067),
-- human check assignments and answers, company decisions on split checks, and one contribution row per adopted unit.
-- お金は動かさない。単価は配給の決め事の後（今は NULL）。依頼者の資料の本文は残さない（digest だけ）。
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。既存の表は変えない。

-- 仕事に参加する人。一度に引き受ける人の確認の件数は本人が決める。止めた人には新しく割り当てない。
-- 端末の計算は、みんなの計算（0067）に登録した端末が引き受ける（ここでは数えない）。
CREATE TABLE IF NOT EXISTS noah_work_members (
  owner_scope TEXT PRIMARY KEY NOT NULL CHECK (length(owner_scope) = 73),
  consent_version TEXT NOT NULL,
  human_capacity INTEGER NOT NULL CHECK (human_capacity BETWEEN 0 AND 50),
  joined_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  left_at INTEGER
);
--> statement-breakpoint
-- 受けた仕事。計画（工程・割当・受注の前の空き容量・未定の単価）は受けた時に固定する。同じ売り場の同じ取引は、取り消していない物の中で 1 件。
CREATE TABLE IF NOT EXISTS noah_work_orders (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  channel TEXT NOT NULL,
  order_ref TEXT NOT NULL CHECK (length(order_ref) BETWEEN 3 AND 60),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 200),
  offer_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('accepted', 'reviewed', 'delivered', 'cancelled')),
  plan_json TEXT NOT NULL,
  accepted_by TEXT NOT NULL,
  accepted_at INTEGER NOT NULL,
  reviewed_by TEXT,
  reviewed_at INTEGER,
  output_digest TEXT CHECK (output_digest IS NULL OR length(output_digest) = 64),
  delivered_by TEXT,
  delivered_at INTEGER,
  cancelled_by TEXT,
  cancelled_at INTEGER,
  cancel_reason TEXT CHECK (cancel_reason IS NULL OR length(cancel_reason) BETWEEN 2 AND 200),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (state NOT IN ('reviewed', 'delivered') OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND output_digest IS NOT NULL)),
  CHECK ((state = 'delivered') = (delivered_by IS NOT NULL AND delivered_at IS NOT NULL)),
  CHECK ((state = 'cancelled') = (cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_work_orders_ref ON noah_work_orders(channel, order_ref) WHERE state <> 'cancelled';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_work_orders_state ON noah_work_orders(state, accepted_at);
--> statement-breakpoint
-- 端末へ回す塊。1 回分の塊をまとめて、みんなの計算（noah_compute_pool_jobs、0067）の 1 件の依頼にする（seq はその依頼の中のロットの番号）。
-- 検収（持ち主の違う端末の一致・クラウドの参照計算）と計算枠の精算は、みんなの計算が行う。通らなかった塊は、次の回（attempt + 1）の依頼で送り直す。
-- 塊の入力（公開してよいと依頼者が答えた CSV の一部）は、その塊が検証を通るまでだけ持ち、通ったら・仕事を閉じたら消す。
CREATE TABLE IF NOT EXISTS noah_work_lots (
  order_id TEXT NOT NULL REFERENCES noah_work_orders(id),
  lot INTEGER NOT NULL CHECK (lot BETWEEN 1 AND 30),
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 20),
  request_id TEXT NOT NULL CHECK (length(request_id) = 36),
  job_id TEXT CHECK (job_id IS NULL OR length(job_id) = 36),
  seq INTEGER CHECK (seq IS NULL OR seq BETWEEN 0 AND 99),
  source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 4096),
  PRIMARY KEY (order_id, lot),
  CHECK ((job_id IS NULL) = (seq IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_work_lots_pool ON noah_work_lots(job_id, seq) WHERE job_id IS NOT NULL;
--> statement-breakpoint
-- 人の確認の割当と答え。1 つの問いを同じ人に二度渡さない（主キー）。答えは最初の 1 回だけ（多数決もそう数える）。
CREATE TABLE IF NOT EXISTS noah_work_tasks (
  task_id TEXT NOT NULL,
  member_scope TEXT NOT NULL CHECK (length(member_scope) = 73),
  order_id TEXT NOT NULL REFERENCES noah_work_orders(id),
  item_id TEXT NOT NULL,
  answer TEXT,
  answered_at INTEGER,
  PRIMARY KEY (task_id, member_scope),
  CHECK ((answer IS NULL) = (answered_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_work_tasks_member ON noah_work_tasks(member_scope, answered_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_work_tasks_order ON noah_work_tasks(order_id);
--> statement-breakpoint
-- 答えが割れた問い・そろわない問いを、会社の担当が決めた記録。多数決で決まった問いは変えない。
CREATE TABLE IF NOT EXISTS noah_work_decisions (
  task_id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES noah_work_orders(id),
  option TEXT NOT NULL CHECK (length(option) BETWEEN 1 AND 80),
  decided_by TEXT NOT NULL CHECK (length(decided_by) = 73),
  decided_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 貢献の台帳。1 単位に 1 行（reference は一意。再送・再検収で増えない）。計算は、みんなの計算の検収で結果が採用された端末ごとに 1 行
-- （計算枠の精算はみんなの計算の台帳。ここは仕事ごとの写しで、額を付けない）。人の工程は多数側の答えだけ（割れた問いは答えた全員）。
-- 紹介は案件を見つけた人、判断は条件を確かめて受けた人・検収した人・割れた問いを決めた人。
CREATE TABLE IF NOT EXISTS noah_work_contributions (
  reference TEXT PRIMARY KEY NOT NULL CHECK (length(reference) BETWEEN 8 AND 200),
  order_id TEXT NOT NULL REFERENCES noah_work_orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('compute', 'human', 'referral', 'judgment')),
  member_scope TEXT NOT NULL CHECK (length(member_scope) = 73),
  device_id TEXT,
  units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 100000),
  unit_rate_minor INTEGER CHECK (unit_rate_minor IS NULL OR unit_rate_minor BETWEEN 0 AND 1000000),
  recorded_at INTEGER NOT NULL,
  CHECK ((kind = 'compute') = (device_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_work_contributions_member ON noah_work_contributions(member_scope, recorded_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_work_contributions_order ON noah_work_contributions(order_id);
