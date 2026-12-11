-- Noah: 市場の関係者印（作業票 272 §6.1）。
-- 決済会社の fingerprint そのものは持たず、用途限定の mark と、帳簿行の時点での印だけを保存する。
-- line_id='__current__' は現在の支払い方法の観測履歴。過去の行の印は、その行の UUID を持ち、消さない。
CREATE TABLE IF NOT EXISTS noah_akira_party_marks (
  realm TEXT NOT NULL CHECK (realm IN ('test', 'live')),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  line_id TEXT NOT NULL CHECK (length(line_id) BETWEEN 1 AND 255),
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'device')),
  mark TEXT NOT NULL CHECK (length(mark) = 64),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  observed_at INTEGER NOT NULL,
  PRIMARY KEY (realm, owner_id, line_id, kind, mark)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_party_marks_owner ON noah_akira_party_marks(realm, owner_id, kind, active);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_akira_party_marks_line ON noah_akira_party_marks(realm, line_id, kind);
