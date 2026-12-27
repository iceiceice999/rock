-- Eve: 稼ぐボタンの「任せる事の紙」への、本人の同意の記録（作業票 412 の D5。lib/eve-earn-consent.ts）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 本人と紙の版で 1 行。行は足すだけで、書き換えられず、消せない（下の trigger。委任状の表 noah_mandates と同じ守り）。
-- sheet は、同意した時に見せた紙の約束の中身（JSON）。登録情報の値も、「ある・無い」も入れない。sheet_version は、その中身の SHA-256。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う（この作業では当てない）。設定（EVE_EARN_BUTTON）は閉じたまま。
CREATE TABLE IF NOT EXISTS eve_earn_consents (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  sheet_version TEXT NOT NULL CHECK (length(sheet_version) = 64),
  sheet TEXT NOT NULL CHECK (json_valid(sheet) AND json_type(sheet) = 'object' AND length(sheet) <= 20000),
  agreed_at INTEGER NOT NULL CHECK (typeof(agreed_at) = 'integer' AND agreed_at > 0),
  PRIMARY KEY (owner_id, sheet_version)
);
--> statement-breakpoint
-- 同じ本人・同じ版の 2 行目は入らない。REPLACE でも、前の行は残る（同意した時刻と中身は、初めの物のまま）。
CREATE TRIGGER IF NOT EXISTS eve_earn_consents_once BEFORE INSERT ON eve_earn_consents
WHEN EXISTS (SELECT 1 FROM eve_earn_consents c WHERE c.owner_id = NEW.owner_id AND c.sheet_version = NEW.sheet_version)
BEGIN SELECT RAISE(IGNORE); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS eve_earn_consents_no_update BEFORE UPDATE ON eve_earn_consents
BEGIN SELECT RAISE(ABORT, 'eve_earn_consents is kept as written'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS eve_earn_consents_no_delete BEFORE DELETE ON eve_earn_consents
BEGIN SELECT RAISE(ABORT, 'eve_earn_consents is append-only'); END;
