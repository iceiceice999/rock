-- Noah: 自分たちが作って一般へ出す Agent の段（自分たちだけ → 招いた人 → 一般）を、いつ・だれが上げたかと一緒に残す（W-noah-eye-9・R-noah-eye-23）。利用者が掲載した Agent の行は入れない。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 行が無い Agent は「自分たちだけ」。1 段につき 1 行だけなので、同時に 2 回押しても増えない。行は書き換えない。
-- raised_by は運営者の印（owner-v1:…）で、アカウントの番号は入れない。listing_key は、一般へ上げた時に検査を通っていた配布物の鍵。
CREATE TABLE IF NOT EXISTS noah_agent_stages (
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 80),
  stage TEXT NOT NULL CHECK (stage IN ('invited','public')),
  listing_key TEXT CHECK (listing_key IS NULL OR length(listing_key) BETWEEN 1 AND 300),
  raised_by TEXT NOT NULL CHECK (length(raised_by) = 73),
  raised_at INTEGER NOT NULL CHECK (raised_at > 0),
  PRIMARY KEY (agent_id, stage),
  CHECK ((stage = 'public') = (listing_key IS NOT NULL))
);
