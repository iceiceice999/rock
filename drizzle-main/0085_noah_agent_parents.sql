-- 親と子を結ぶ表（作業票 290。名義・Cabin・応援の「遺伝子の作者の分」を引く記録）。足すだけ。今ある表は変えない。
-- 鍵は「名義の鍵」（アキラ決済の agent_ref と同じ。公開した包みの tool_id。登録した組み合わせは、その id）。
-- 血の割合は分数のまま（weight_num / weight_den）。親を作った人（parent_owner_id）は、書く時に記録から分かっている時だけ。分からない時は NULL（その分はタンク）。
-- 読み書きは lib/noah-lineage-creators.ts。書いた行は変えない（同じ親子の 2 回目は何もしない）。
CREATE TABLE IF NOT EXISTS noah_agent_parents (
  family_key TEXT NOT NULL CHECK(length(family_key) BETWEEN 1 AND 300),
  parent_family_key TEXT NOT NULL CHECK(length(parent_family_key) BETWEEN 1 AND 300),
  weight_num INTEGER NOT NULL CHECK(weight_num >= 1),
  weight_den INTEGER NOT NULL CHECK(weight_den >= weight_num),
  parent_owner_id TEXT CHECK(parent_owner_id IS NULL OR length(parent_owner_id) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (family_key, parent_family_key),
  CHECK(family_key <> parent_family_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_agent_parents_parent ON noah_agent_parents(parent_family_key);
