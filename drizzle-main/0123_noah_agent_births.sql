-- Noah: 生まれの記録の台帳（作業票 201。docs/noah/agent-genome.md の 3.7。R-noah-gene-01・05）。
-- Noah agent birth ledger: the birth date, birth topic and seed of each agent, written once. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。絵の元になる 3 つ（生まれた日・生まれた時の分野・種（たね））を、個体ごとに 1 回だけ書く。
-- 人の ID・メールアドレス・秘密の値は入れない（maker は、今の記録にある作者の印だけ）。
CREATE TABLE IF NOT EXISTS noah_agent_births (
  -- 個体の名前（版を除く）。一覧の Agent は 'p:' ＋ 一覧の id（系列の id は 400 文字まで）。組み合わせは id。
  line TEXT PRIMARY KEY NOT NULL CHECK (length(line) BETWEEN 1 AND 402),
  born TEXT NOT NULL CHECK (born GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  topic TEXT NOT NULL CHECK (length(topic) BETWEEN 1 AND 40),
  -- 台帳ができる前からいる個体は空。後から載った個体は、サーバーが 1 回だけ作る乱数（16 進 32 文字）。
  seed TEXT NOT NULL CHECK (seed = '' OR (length(seed) = 32 AND seed NOT GLOB '*[^0-9a-f]*')),
  maker TEXT NOT NULL CHECK (length(maker) BETWEEN 1 AND 80),
  seq INTEGER NOT NULL CHECK (typeof(seq) = 'integer' AND seq >= 1),
  prev_sha256 TEXT NOT NULL CHECK (length(prev_sha256) = 64),
  row_sha256 TEXT NOT NULL CHECK (length(row_sha256) = 64),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_agent_births_seq ON noah_agent_births(seq);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_agent_births_row ON noah_agent_births(row_sha256);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_agent_births_no_update BEFORE UPDATE ON noah_agent_births BEGIN SELECT RAISE(ABORT, 'noah agent birth is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_agent_births_no_delete BEFORE DELETE ON noah_agent_births BEGIN SELECT RAISE(ABORT, 'noah agent birth is append-only'); END;
--> statement-breakpoint
-- 足す行は、最後の行の次だけ。INSERT OR REPLACE で今ある行を置き換える事（DELETE の trigger が動かない）も、ここで止める。
CREATE TRIGGER IF NOT EXISTS noah_agent_births_chain BEFORE INSERT ON noah_agent_births
  WHEN EXISTS (SELECT 1 FROM noah_agent_births WHERE line = NEW.line)
    OR NEW.seq IS NOT (SELECT COALESCE(MAX(seq), 0) + 1 FROM noah_agent_births)
    OR NEW.prev_sha256 IS NOT COALESCE((SELECT row_sha256 FROM noah_agent_births ORDER BY seq DESC LIMIT 1), '0000000000000000000000000000000000000000000000000000000000000000')
  BEGIN SELECT RAISE(ABORT, 'noah agent birth is out of order'); END;
