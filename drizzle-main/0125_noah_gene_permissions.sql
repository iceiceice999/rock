-- Noah: 作者が「ほかの Agent の親にしてよい」と決めた印（W-noah-gene-3。R-noah-gene-07）。足すだけ。今ある表・列・行は変えない。
-- 1 行が 1 つの Agent（tool_id。版ごとではない）。行が無い時は、許していない（初めは入れない。候補）。
-- 外した時は、行を消さずに allowed を 0 にする。もうできた子の記録（noah_gene_births・noah_agent_parents）には、何も書かない。
-- owner_id は、印を付けた人。今の包みの持ち主と違う時（名義が移った後）は、許していない物として扱う。画面には出さない。
CREATE TABLE IF NOT EXISTS noah_gene_permissions (
  tool_id TEXT PRIMARY KEY NOT NULL CHECK(length(tool_id) BETWEEN 1 AND 300),
  owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
  allowed INTEGER NOT NULL DEFAULT 0 CHECK(allowed IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
