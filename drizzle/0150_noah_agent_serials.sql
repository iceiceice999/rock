-- Agent の通し番号の台帳（作業票 417 の E4。3.11）。足すだけ。
-- 番号は、最初の公開（審査に通った時）に 1 つ取る。書き換えも削除もできないので、Agent の公開が終わっても、番号は使い回されない。
-- 番号を取るのは trigger。公開の処理と同じ取引の中で動き、公開の code は、この表を知らなくてよい。
CREATE TABLE IF NOT EXISTS noah_agent_serials (
  serial INTEGER PRIMARY KEY NOT NULL CHECK(serial >= 1),
  tool_id TEXT NOT NULL,
  taken_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_agent_serials_tool ON noah_agent_serials(tool_id);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_agent_serials_no_update BEFORE UPDATE ON noah_agent_serials BEGIN SELECT RAISE(ABORT, 'noah_agent_serials is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_agent_serials_no_delete BEFORE DELETE ON noah_agent_serials BEGIN SELECT RAISE(ABORT, 'noah_agent_serials is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_agent_serials_take AFTER UPDATE OF status ON sky_tool_packages
WHEN NEW.status = 'verified' AND NOT EXISTS (SELECT 1 FROM noah_agent_serials WHERE tool_id = NEW.tool_id)
BEGIN INSERT INTO noah_agent_serials (serial, tool_id, taken_at) SELECT COALESCE(MAX(serial), 0) + 1, NEW.tool_id, NEW.updated_at FROM noah_agent_serials; END;
--> statement-breakpoint
-- もう公開した Agent に、最初に審査に通った順で番号を付ける。公開をやめた物も、番号は持つ。2 回流しても、番号は増えない。
INSERT INTO noah_agent_serials (serial, tool_id, taken_at)
SELECT (SELECT COALESCE(MAX(serial), 0) FROM noah_agent_serials) + ROW_NUMBER() OVER (ORDER BY first_at, tool_id), tool_id, first_at
FROM (SELECT p.tool_id AS tool_id, MIN(r.reviewed_at) AS first_at FROM sky_tool_package_reviews r JOIN sky_tool_packages p ON p.package_key = r.package_key
  WHERE r.decision = 'verified' GROUP BY p.tool_id)
WHERE tool_id NOT IN (SELECT tool_id FROM noah_agent_serials);
