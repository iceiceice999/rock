-- Noah: リンクのページ（/u/<名前>）の、日ごとの数（開いた数と、Agent・リンクごとの押された数）。task 233 の手順 5。
-- Link page counters (task 233 step 5): per owner, per Japan-time day, per item. Counts only. Apply locally; production application requires explicit authorization.
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。表が無い間も、頁は開ける（数える口は 204 を返して何もしない）。
-- 人を特定する物（IP・Cookie・User-Agent・Referer）は置かない。owner_hash は持ち主の ID の SHA-256（lib/noah-profile-sharing.ts と同じ）。
-- 設計: docs/services/noah-link-page.md の 3 章「数」。item は 'view'、'agent:<id>'、'link:<順番>'。
CREATE TABLE IF NOT EXISTS noah_link_page_stats (
  owner_hash TEXT NOT NULL CHECK (length(owner_hash) = 64),
  day TEXT NOT NULL CHECK (length(day) = 10),
  item TEXT NOT NULL CHECK (length(item) BETWEEN 1 AND 300),
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (owner_hash, day, item)
);
