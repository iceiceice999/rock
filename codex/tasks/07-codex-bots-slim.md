# 07 .codex/agents の bot を役割に合わせる

> 2026-12-11: 「やること」の 2（読む範囲を限る指示）は、[task 09](09-agent-reading-map.md) で実装した。担当の定義は、`AGENTS.md` §1 の地図の順で、依頼に要る所だけ読む形になっている。残りは 1（改名）と 3（AMC の 3 本の 1 本化）。今の担当の数は 55 本（この文書の「13 bot」は 2026-11-02 の数）。

> 2026-12-11（追記）: 残りの 1（改名）と 3（AMC の 1 本化）は、**保留**。改名の表は 2026-11-02 の物で、今の名前の正本（`docs/structure/06-naming.md`、`AGENTS.md` §2）と合わない所がある（例: 表は `zema-bot → eve-bot` だが、今は「Work/Job/Receipt（旧Zema）」）。Bot の名前は本人が使う依頼の窓口の名前なので、本人に聞いてから直す（質問は [09 続き](09-repo-tidy-finish.md) の 9 章）。1 本化は、各 Agent が自分の定義しか読まないので読む量が減らず、動いている定義を壊す危険があるので、やらない。

現状 13 bot: amc, amc-reviewer, amc-worker, avocado-mini-bot, avokado-pro-bot, game-bot, operations-bot, rocketstar-bot, rockstaros-bot, security-bot, sky-bot, wallet-bot, zema-bot。

## やること
1. 06-naming.md に合わせ改名: zema-bot → eve-bot、avocado-mini-bot → mii-bot、rocketstar-bot は旧設計資料向けなので `archive/codex-agents/` へ。security-bot は Spider の役割なので spider-bot に。
2. 各 bot の toml に「読むフォルダ」を docs/structure/09-repo-layout.md の表の 1 行に限定する指示を書く（全体 grep 禁止、`.ignore` を尊重）。
3. amc / amc-reviewer / amc-worker の 3 本は AMC の内部役割（分解・評価・実行）。重複する system prompt を `.codex/skills/amc/` に 1 本化し、toml からは参照だけにする。
4. avokado-pro-bot は今回の範囲外。触らない。
5. `npm run bot:check` を通す。

## 合格条件
- bot 名と 06-naming.md の内側の名前が一致。
- 各 toml の読取範囲が 1 フォルダ群に限定されている。
