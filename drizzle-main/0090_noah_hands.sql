-- Noah: Agent の「手」（委任状・手の記録・ブレーキ・手を持つ実行。作業票 293。docs/noah/dove-and-registration-20261214.md の 6 章）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 手の記録は足すだけ（消せない。state と settled_at だけ進む）。委任状は、止めた時刻（revoked_at）だけ 1 回書ける。
-- 引数そのものと、本人情報の値は置かない（args_digest は引数の SHA-256）。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_HANDS）は閉じたまま。

-- 委任状。1 つの Agent に、止めていない委任状は 1 つ（新しく同意する時は、前の物に revoked_at を入れてから足す）。
-- destinations は、同意した時の相手の ID の一覧（後から広がる値は置かない）。future は、同意の後に運営が足した相手の扱い（ask・auto）。
CREATE TABLE IF NOT EXISTS noah_mandates (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  design_digest TEXT NOT NULL CHECK (length(design_digest) = 64),
  hands TEXT NOT NULL CHECK (json_valid(hands) AND json_type(hands) = 'array' AND length(hands) <= 400),
  level TEXT NOT NULL CHECK (level IN ('none', 'contact', 'payout', 'document')),
  destinations TEXT NOT NULL CHECK (json_valid(destinations) AND json_type(destinations) = 'array' AND length(destinations) <= 2000),
  future TEXT NOT NULL CHECK (future IN ('ask', 'auto')),
  sends_per_day INTEGER NOT NULL CHECK (sends_per_day BETWEEN 0 AND 30),
  signups_per_month INTEGER NOT NULL CHECK (signups_per_month BETWEEN 0 AND 10),
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'confirm')),
  acks TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(acks) AND json_type(acks) = 'array' AND length(acks) <= 4000),
  text_version TEXT NOT NULL CHECK (length(text_version) BETWEEN 1 AND 80),
  agreed_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK (expires_at > agreed_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_mandates_live ON noah_mandates(owner_id, agent_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_mandates_owner ON noah_mandates(owner_id, agent_id, agreed_at);
--> statement-breakpoint
-- REPLACE（古い行を消してから足す）で、止めた委任状を生き返らせない。
CREATE TRIGGER IF NOT EXISTS noah_mandates_no_replace BEFORE INSERT ON noah_mandates
WHEN EXISTS (SELECT 1 FROM noah_mandates m WHERE m.id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'noah_mandates rows cannot be replaced');
END;
--> statement-breakpoint
-- 別の id の REPLACE でも、生きている委任状を消させない（同じ本人・同じ Agent に生きている委任状が在る時、新しい生きている行は入らない。
-- REPLACE が古い行を消す前に止まる。ON CONFLICT DO NOTHING と同じ「入らない」になる）。作り直しは、古い物を止めてから足す。
CREATE TRIGGER IF NOT EXISTS noah_mandates_live_ignore BEFORE INSERT ON noah_mandates
WHEN NEW.revoked_at IS NULL AND EXISTS (SELECT 1 FROM noah_mandates m WHERE m.owner_id = NEW.owner_id AND m.agent_id = NEW.agent_id AND m.revoked_at IS NULL)
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_mandates_no_delete BEFORE DELETE ON noah_mandates
BEGIN
  SELECT RAISE(ABORT, 'noah_mandates is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_mandates_frozen BEFORE UPDATE ON noah_mandates
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id OR NEW.agent_id IS NOT OLD.agent_id
  OR NEW.design_digest IS NOT OLD.design_digest OR NEW.hands IS NOT OLD.hands OR NEW.level IS NOT OLD.level OR NEW.destinations IS NOT OLD.destinations
  OR NEW.sends_per_day IS NOT OLD.sends_per_day OR NEW.signups_per_month IS NOT OLD.signups_per_month OR NEW.mode IS NOT OLD.mode OR NEW.acks IS NOT OLD.acks OR NEW.future IS NOT OLD.future
  OR NEW.text_version IS NOT OLD.text_version OR NEW.agreed_at IS NOT OLD.agreed_at OR NEW.expires_at IS NOT OLD.expires_at
BEGIN
  SELECT RAISE(ABORT, 'noah_mandates only records revoked_at once');
END;
--> statement-breakpoint
-- 手の記録（足すだけ）。外へ出す手と名乗る手（target_key がある物）は、同じ本人・同じ手・同じ相手・同じ対象に、skipped でない行が 1 つだけ。
CREATE TABLE IF NOT EXISTS noah_hand_calls (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  run_id TEXT NOT NULL CHECK (length(run_id) = 36),
  seq INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 2),
  hand TEXT NOT NULL CHECK (length(hand) BETWEEN 1 AND 60),
  destination TEXT NOT NULL CHECK (length(destination) BETWEEN 1 AND 80),
  target_key TEXT CHECK (target_key IS NULL OR length(target_key) BETWEEN 1 AND 120),
  args_digest TEXT NOT NULL CHECK (length(args_digest) = 64),
  mandate_id TEXT CHECK (mandate_id IS NULL OR length(mandate_id) = 36),
  decision TEXT NOT NULL CHECK (decision IN ('run', 'skip', 'ask')),
  reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 40),
  state TEXT NOT NULL CHECK (state IN ('claimed', 'sent', 'failed', 'unknown', 'skipped')),
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK ((decision = 'run') = (state <> 'skipped')),
  CHECK ((state IN ('claimed', 'skipped')) = (settled_at IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_calls_run_seq ON noah_hand_calls(run_id, seq);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_calls_target ON noah_hand_calls(owner_id, hand, destination, target_key) WHERE target_key IS NOT NULL AND state <> 'skipped';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_calls_owner ON noah_hand_calls(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_hand_calls_claimed ON noah_hand_calls(state, owner_id) WHERE state = 'claimed';
--> statement-breakpoint
-- REPLACE（古い行を消してから足す）で、unknown の行を置き換えさせない。
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_no_replace BEFORE INSERT ON noah_hand_calls
WHEN EXISTS (SELECT 1 FROM noah_hand_calls c WHERE c.id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_calls rows cannot be replaced');
END;
--> statement-breakpoint
-- 別の id の REPLACE でも、前の行を消させない。一意の索引（同じ実行の同じ番・同じ対象）に当たる行がもう在る時は、その行は入らない
-- （REPLACE が古い行を消す前に止まる。claim の ON CONFLICT DO NOTHING と同じ「入らない。変わった行は 0」）。
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_unique_ignore BEFORE INSERT ON noah_hand_calls
WHEN EXISTS (SELECT 1 FROM noah_hand_calls c WHERE c.run_id = NEW.run_id AND c.seq = NEW.seq)
  OR (NEW.target_key IS NOT NULL AND NEW.state <> 'skipped' AND EXISTS (SELECT 1 FROM noah_hand_calls c
    WHERE c.owner_id = NEW.owner_id AND c.hand = NEW.hand AND c.destination = NEW.destination AND c.target_key = NEW.target_key AND c.state <> 'skipped'))
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_no_delete BEFORE DELETE ON noah_hand_calls
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_calls is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_state_only BEFORE UPDATE ON noah_hand_calls
WHEN OLD.state <> 'claimed' OR NEW.state NOT IN ('sent', 'failed', 'unknown') OR NEW.settled_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id OR NEW.agent_id IS NOT OLD.agent_id OR NEW.run_id IS NOT OLD.run_id OR NEW.seq IS NOT OLD.seq
  OR NEW.hand IS NOT OLD.hand OR NEW.destination IS NOT OLD.destination OR NEW.target_key IS NOT OLD.target_key OR NEW.args_digest IS NOT OLD.args_digest
  OR NEW.mandate_id IS NOT OLD.mandate_id OR NEW.decision IS NOT OLD.decision OR NEW.reason IS NOT OLD.reason OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_calls only moves state once');
END;
--> statement-breakpoint
-- ブレーキ。scope は all・destination:<id>・owner:<本人>・pair:<本人>:<id>。外す時は cleared_at を 1 回だけ書く。
CREATE TABLE IF NOT EXISTS noah_hand_brakes (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  scope TEXT NOT NULL CHECK (length(scope) BETWEEN 3 AND 300 AND (scope = 'all' OR scope LIKE 'destination:%' OR scope LIKE 'owner:%' OR scope LIKE 'pair:%')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  set_by TEXT NOT NULL CHECK (set_by IN ('operator', 'auto')),
  set_at INTEGER NOT NULL,
  cleared_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_brakes_active ON noah_hand_brakes(scope) WHERE cleared_at IS NULL;
--> statement-breakpoint
-- 手を持つ実行（v2 の文で始めた実行）。受ける時に、v2 の返事として読むかを、ここで決める。
CREATE TABLE IF NOT EXISTS noah_hand_runs (
  run_id TEXT PRIMARY KEY NOT NULL CHECK (length(run_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  mandate_id TEXT NOT NULL CHECK (length(mandate_id) = 36),
  design_digest TEXT NOT NULL CHECK (length(design_digest) = 64),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 読んだ募集（earn.sources.read が置く）。応募の手は、ここに「出してよい」で在り、読んでから 14 日以内の募集にだけ出る。
-- 依頼者の名前と本文は置かない。同じ募集を読み直したら、判定と時刻を新しくする。
CREATE TABLE IF NOT EXISTS noah_hand_postings (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  agent_id TEXT NOT NULL CHECK (length(agent_id) = 36),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 80),
  posting TEXT NOT NULL CHECK (length(posting) BETWEEN 1 AND 96),
  decision TEXT NOT NULL CHECK (decision IN ('propose', 'skip')),
  floor_yen INTEGER CHECK (floor_yen IS NULL OR floor_yen >= 0),
  read_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, agent_id, source, posting)
);
