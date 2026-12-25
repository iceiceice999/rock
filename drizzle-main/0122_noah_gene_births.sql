-- Noah: 2 つの Agent を合わせて生んだ記録（W-noah-gene-3。R-noah-gene-02・03）。足すだけ。今ある表・列・行は変えない。
-- 1 行が 1 回の「生む」。番号（id）は、できた設計の下書き（noah_agent_drafts.id）と同じ。同じ番号は 1 行だけなので、2 回届いても 1 回分。
-- 親は、いつも 2 つ（a と b）。1 行に両方を書くので、片方だけ残る事は無い。鍵は「名義の鍵」（noah_agent_parents と同じ）。本人の自分用 Agent は personal:<番号>。
-- 血の割合は分数のまま。親を作った人（parent_*_owner_id）は、生んだ時に記録から分かっている時だけ（分からない時は NULL）。画面には出さない。
-- 公開した Agent の親子の表（noah_agent_parents）へは、公開の時に写す（lib/noah-gene-store.ts の noahGeneBirthParents）。
CREATE TABLE IF NOT EXISTS noah_gene_births (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id) = 36),
  owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
  -- making は作っている途中（下書きはまだ無い）。born は、下書きと記録がそろった物。
  state TEXT NOT NULL CHECK(state IN ('making', 'born')),
  child_name TEXT NOT NULL CHECK(length(child_name) BETWEEN 1 AND 100),
  parent_a_key TEXT NOT NULL CHECK(length(parent_a_key) BETWEEN 1 AND 300),
  parent_a_name TEXT NOT NULL,
  parent_a_owner_id TEXT CHECK(parent_a_owner_id IS NULL OR length(parent_a_owner_id) BETWEEN 1 AND 256),
  parent_a_num INTEGER NOT NULL CHECK(parent_a_num >= 1),
  parent_a_den INTEGER NOT NULL CHECK(parent_a_den >= parent_a_num),
  parent_b_key TEXT NOT NULL CHECK(length(parent_b_key) BETWEEN 1 AND 300),
  parent_b_name TEXT NOT NULL,
  parent_b_owner_id TEXT CHECK(parent_b_owner_id IS NULL OR length(parent_b_owner_id) BETWEEN 1 AND 256),
  parent_b_num INTEGER NOT NULL CHECK(parent_b_num >= 1),
  parent_b_den INTEGER NOT NULL CHECK(parent_b_den >= parent_b_num),
  started_at INTEGER NOT NULL,
  born_at INTEGER,
  CHECK(parent_a_key <> parent_b_key),
  CHECK((state = 'born') = (born_at IS NOT NULL))
);
--> statement-breakpoint
-- 同じ人が同時に生めるのは 1 件（候補）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_gene_births_making ON noah_gene_births(owner_id) WHERE state = 'making';
