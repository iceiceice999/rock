-- Noah: 応募の鍵と、委任状の範囲・期限（2026-12-25。仕事を取ってくる Agent の決まり R-noah-job-fetch-01・15 と、作業 W-noah-job-fetch-16）。
-- Noah hand application keys, mandate scopes (work kinds, price cap, renewal lineage) and mandate term notices. Additive only.
-- 表と索引と trigger を足すだけ。今ある表・列・行は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（NOAH_HANDS・NOAH_DOVE）は閉じたまま。
-- 表が無い間（この migration を当てる前）は、手・入口・画面の動きは、前と同じ（lib/noah-hand-applications.ts・lib/noah-hand-terms.ts）。

-- 応募の鍵。（本人・売り場・募集の番号）は 1 行だけ（主キー）。同じ募集に 2 回応募しない。
-- 行は、手の記録（noah_hand_calls）に claimed を足すのと同じまとまりで入る。上限に当たった応募は、ここに入らない（次の日に出せる）。
-- venue は、売り場の印の ID（lib/noah-business.ts の NOAH_ACCOUNTS）。posting は、売り場の中の募集の番号。応募の文・相手の名前は置かない。
CREATE TABLE IF NOT EXISTS noah_hand_applications (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  venue TEXT NOT NULL CHECK (length(venue) BETWEEN 1 AND 80),
  posting TEXT NOT NULL CHECK (length(posting) BETWEEN 1 AND 120),
  call_id TEXT NOT NULL CHECK (length(call_id) = 36),
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, venue, posting)
);
--> statement-breakpoint
-- 同じ募集に応募できる人数（候補 3 人）を数える。
CREATE INDEX IF NOT EXISTS noah_hand_applications_posting ON noah_hand_applications(venue, posting);
--> statement-breakpoint
-- 売り場ごとの 24 時間の数と、その売り場で最初に応募した時刻を読む。
CREATE INDEX IF NOT EXISTS noah_hand_applications_venue ON noah_hand_applications(owner_id, venue, taken_at);
--> statement-breakpoint
-- 1 つの手の記録は、鍵を 1 つだけ持つ。
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_applications_call ON noah_hand_applications(call_id);
--> statement-breakpoint
-- REPLACE（古い行を消してから足す）で、取ってある鍵を取り直させない。
CREATE TRIGGER IF NOT EXISTS noah_hand_applications_no_replace BEFORE INSERT ON noah_hand_applications
WHEN EXISTS (SELECT 1 FROM noah_hand_applications a WHERE (a.owner_id = NEW.owner_id AND a.venue = NEW.venue AND a.posting = NEW.posting) OR a.call_id = NEW.call_id)
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_applications keys are taken once');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_applications_no_update BEFORE UPDATE ON noah_hand_applications
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_applications is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_applications_no_delete BEFORE DELETE ON noah_hand_applications
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_applications is append-only');
END;
--> statement-breakpoint
-- 委任状の範囲のうち、noah_mandates に無い物（仕事の種類・1 件の金額の上限）と、延ばした時のつながり。委任状 1 つに 1 行。
-- root_id は、延ばす前の最初の委任状の ID（延ばしていない時は自分）。term は何期目か。months は 1 期の長さ（延ばす時に、同じ長さだけ延びる）。
-- work_kinds は、売る型の ID の一覧（lib/sky-gig-offers.ts）。数字（金額の上限の初めの値・期限）は候補で、変えるのは本人。
CREATE TABLE IF NOT EXISTS noah_hand_mandate_scopes (
  mandate_id TEXT PRIMARY KEY NOT NULL CHECK (length(mandate_id) = 36),
  root_id TEXT NOT NULL CHECK (length(root_id) = 36),
  term INTEGER NOT NULL CHECK (term BETWEEN 1 AND 1000),
  months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 12),
  work_kinds TEXT NOT NULL CHECK (json_valid(work_kinds) AND json_type(work_kinds) = 'array' AND length(work_kinds) BETWEEN 4 AND 4000),
  price_cap_yen INTEGER NOT NULL CHECK (price_cap_yen BETWEEN 1 AND 10000000),
  created_at INTEGER NOT NULL,
  CHECK ((term = 1) = (root_id = mandate_id))
);
--> statement-breakpoint
-- 同じ委任状を 2 回延ばさない（同じ root_id の同じ期は 1 つ）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_hand_mandate_scopes_term ON noah_hand_mandate_scopes(root_id, term);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_mandate_scopes_no_replace BEFORE INSERT ON noah_hand_mandate_scopes
WHEN EXISTS (SELECT 1 FROM noah_hand_mandate_scopes s WHERE s.mandate_id = NEW.mandate_id)
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_mandate_scopes rows cannot be replaced');
END;
--> statement-breakpoint
-- 別の ID の REPLACE でも、前の行を消させない。同じ root_id の同じ期がもう在る時は、その行は入らない（ON CONFLICT DO NOTHING と同じ「入らない。変わった行は 0」）。
CREATE TRIGGER IF NOT EXISTS noah_hand_mandate_scopes_term_ignore BEFORE INSERT ON noah_hand_mandate_scopes
WHEN EXISTS (SELECT 1 FROM noah_hand_mandate_scopes s WHERE s.root_id = NEW.root_id AND s.term = NEW.term AND s.mandate_id <> NEW.mandate_id)
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_mandate_scopes_no_update BEFORE UPDATE ON noah_hand_mandate_scopes
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_mandate_scopes is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_hand_mandate_scopes_no_delete BEFORE DELETE ON noah_hand_mandate_scopes
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_mandate_scopes is append-only');
END;
--> statement-breakpoint
-- 委任状の期限の知らせを送った印。同じ委任状・同じ種類は 1 行（同じ知らせを 2 回送らない）。
-- kind は expired（切れた）か soon-<日数>（切れる何日前か。日数は候補）。知らせの文は置かない。
CREATE TABLE IF NOT EXISTS noah_hand_mandate_notices (
  mandate_id TEXT NOT NULL CHECK (length(mandate_id) = 36),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 6 AND 20 AND (kind = 'expired' OR kind LIKE 'soon-%')),
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (mandate_id, kind)
);
--> statement-breakpoint
-- 期限の近い、止めていない委任状を、期限の順に読む（知らせの見回り）。
CREATE INDEX IF NOT EXISTS noah_mandates_due ON noah_mandates(expires_at) WHERE revoked_at IS NULL;
