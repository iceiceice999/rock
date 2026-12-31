# 420 エヴァの独立ページ17件を既存画面にまとめる

2026-12-29 本人指示。指定された18リンクのうちオフライン案内が重複。固有の17件は、作業票419と同様に既存の画面と操作に収める。

| 以前の入口 | 移動先 |
| --- | --- |
| `/eye/preview` | `/eye?preview=1` |
| `/noah/review/stats` | `/noah?stats=1` |
| `/offline.html` | `/noah/engineering` |
| `/account/import/pro` | `/noah/preferences?view=account&import=pro` |
| `/settings` | `/noah/preferences?view=account` |
| `/noah/terms/compute-sharing` | `/noah/learn?guide=compute-sharing` |
| `/noah/help` | `/noah/learn?guide=help` |
| `/noah/terms` | `/noah/learn?guide=compute-sharing` |
| `/princeton` | `/noah/learn?guide=princeton` |
| `/noah/guides/agent-gif` | `/noah/learn?guide=agent-gif` |
| `/noah/guides/claude-mcp` | `/noah/learn?guide=claude-mcp` |
| `/noah/blog/creatorstories` | `/noah/blog` |
| `/noah/community/originals` | `/noah/community?view=shots` |
| `/noah/community/creators` | `/noah/community?view=creators` |
| `/noah/community/shots` | `/noah/community?view=shots` |
| `/noah/community/projects` | `/noah/community?view=projects` |
| `/noah/community/feed` | `/noah/community?view=feed` |

## 確認すること

- 旧リンクの検索条件、報告窓口の #bot、制限の #limits、権限による表示の区別を保つ。
- 空のオリジナルと事例、リンクが1件の規約目次を外す。規約本文と改定日を確認でき、Eye から本文を変更できない。
- 本人確認、原本の取り込みへの同意、復旧手順は設定内で必要なときだけ開く。権限と保存先を変えない。
- キャッシュされていない画面で通信を切ったらブラウザーの案内を出し、復帰後は元のリンクに戻れる。
- 旧画面のファイルがなく、公開ホストの旧リンクが該当項目を開くことを tests/noah-route-unification.test.mjs と 390px、1280px のブラウザーで確認。公開版と検査の記録は PR に残す。
