GitHub の発見（ai-agent タグ）を、1 件の詳細・参照の応答で止めないようにする。12-01 18:36 から GitHub の発見は毎回 unavailable で、12-04 06:08 からは 6 回続いた警告で、収集機の実行が毎回「失敗」になっている。

## わかった事

- 12-04 の Codex の調べ（読むだけ）: unavailable の出所は、GitHub の 4 つのフィード（github-mcp・github-rising・github-use-cases・github-releases。どれも updated）ではなく、ai-agent タグの発見（`lib/noah-discovery-provider.ts`）。初出は 12-01 18:36 に始まった回（警告 1 回。実行は成功）。実行が失敗になった最初の回は 12-04 06:08。どの要求がどの応答で落ちたかは、ログに残っていない（HTTP の状態・見出し・例外の名前を出していない）。
- 作りの上で、1 回ごとの巡回は「検索の 10 件 ＋ 確認が古い順の既知の候補 3 件（`ORDER BY checked_at,id LIMIT 3`）」の詳細を順に取る。1 件の詳細・参照が 404・410・403・429・304 以外の失敗（3xx・451・409・5xx など）を返すと、源全体が unavailable になる。既知の候補の確認の時刻は進まないので、同じ候補が次の回も先頭に来て、止まり続ける。
- 本番の紹介の束（`/api/noah/collection?source=github`、500 件）の発見の 221 件の `observedAt`（＝確認の時刻）を見ると、失敗した 5 回（12-01 18:36・12-02 00:55・12-02 10:04・12-03 03:45・12-04 06:08）も、どれも 7〜10 件は保存されていた。検索の一覧と前半の候補は通り、最後に確かめる既知の候補の側で落ちている形に合う。
- GitHub は、名前を変えたリポジトリの詳細（`/repos/{古い名前}`）に `301`（`Location: /repositories/{id}`）を返す（`X-GitHub-Api-Version: 2026-03-10` で確かめた）。収集機の通信（undici・`redirect: 'manual'`）は、この 301 をそのまま返す（手元で確かめた）。今までの作りでは、これで源全体が unavailable になる。
- 検索の要求（検索 1 回と、10 件の詳細・既定ブランチの参照 20 回）は、手元の別の回線から鍵無しで全部 200・7.7 秒（20 秒の上限の中）。既知の候補は収集機の手元の表にしか無く、公開の束にも出ない古さなので、どの 1 件かは特定できていない。元の応答がログに無いので、原因は確定していない。
- 待つ時間: 失敗が続いた源は、次の試しまで最大 24 時間あける（backoff）。最後の試しが 12-04 06:08 なので、そのままだと次に GitHub の発見を試すのは 12-05 06:08 JST 以降（定期の実行は実際には 1〜2 時間に 1 回ほど）。それまでは、マージした後も同じ警告で実行は「失敗」のまま（前からの物）。直した後にすぐ確かめる道が無かったので、手で回した実行だけは待っている源を今試すようにした（下）。

## やった事

- `lib/noah-discovery-provider.ts`:
  - 1 件の詳細の 3xx（301・302・303・307・308）と 451 は、404・410 と同じく、その候補だけを取り下げて残りを続ける。redirect は今までどおり追わない。
  - 既定ブランチの参照が 409（空のリポジトリ）なら、その候補を取り下げる。参照の 3xx・451 は、固定する commit 無しとして続ける（404・410 と同じ）。
  - 1 件の詳細・参照が、それ以外の HTTP の状態（5xx など）で落ちた時は、その 1 件だけを飛ばす。取り下げず、前の版を残し、次の回にもう一度確かめる。検索の一覧の物を飛ばした回は ETag を残さない（次の回に一覧を取り直す）。
  - 全部の候補が落ちた時と、検索の一覧自体の失敗（3xx を含む。試験 `rate limits, redirects, …` のまま）・通信の切断・時間切れ・制限（403・429）・形の違いは、今までどおり源の失敗。
  - 失敗（`DiscoveryFailure`）に `detail` を持たせた: 段（`search`・`detail`・`ref`）と、HTTP の状態の数か、`timeout`・`network`・本文の途中の切断（`body-timeout`・`body-network`。前は保存の側で段の分からない unavailable になっていた）。通信の失敗には、決まった形の短いエラー名（`ECONNRESET`・`UND_ERR_SOCKET`・`collector_address_blocked`・SQLite の番号など）だけを足す。URL・本文・鍵・例外の文は入れない（鍵の形の物も入れない）。
- `lib/noah-discovery-store.ts`: 源の失敗は `{"event":"noah_discovery_failure","source","code","detail"}`、飛ばした 1 件は `{"event":"noah_discovery_skipped","source","details"}` の 1 行の JSON で実行ログに出す。次の試しでも止まるなら、どの段の何の応答かが 1 回でわかる（失敗が続くと、試しは 24 時間に 1 回になるので）。
- `lib/noah-discovery-store.ts`・`scripts/noah-agent-collector.mjs`・`scripts/noah-cloud-collector.mjs`: 収集機を手で回した実行（Actions の「Run workflow」＝`workflow_dispatch`。`GITHUB_EVENT_NAME` で見分ける。workflow は変えていない）だけは、失敗の後で backoff を待っている発見の源を今試す（`retryFailed`。lease 中の源・失敗していない源には触らず、制限（`rate_limited`）の源は相手の Retry-After・reset を守って待つ。手元の常駐（watch）の 2 回目からは、いつもどおり待つ）。直した後に、次の 24 時間を待たずに確かめるため。その実行の結果の JSON と要約に、今試した源の数（`discoveryRetried`）と源ごとの発見の結果（`discovery`）を出す。定期・push の実行は今までと同じ。
- docs: `docs/services/noah-agent-discovery.md` の失敗時の決まりと間隔、`docs/services/noah-agent-collection.md` のクラウド運用、CHANGELOG（印 `FINALDISC`）。

## 確かめた事

- 足した試験 11 件: 1 件の詳細の 301・302・307・308・451 は、その 1 件だけを取り下げて残りを集める。既知の候補の 301 は追わずに取り下げ、源は止まらない。空のリポジトリ（409）は候補にしない。1 件の詳細の 502・既知の候補の参照の 503 は飛ばして残りを集め、取り下げない（一覧の物なら ETag を残さず、既知の候補だけなら前の ETag を残す）。全部が落ちた時と、1 件の 429 は源の失敗のまま。失敗は段と状態だけを持ち、URL・例外の文・鍵の形の物を持たない（`ECONNRESET`・`collector_address_blocked`・本文の途中の切断 `detail:body-network:UND_ERR_SOCKET`）。保存の側で、既知の候補の 301 の後も、502 で飛ばした後も、源の失敗の数が 0 のままで、飛ばした候補は前の版・確認の時刻のまま。失敗と飛ばした時のログが、決まった 1 行。手で回した時だけ、失敗して待っている・lease の無い源を今試せるようにし（健康な源・lease 中の源・制限の源はそのまま）、次の同期で試して直る。収集機の 3 回（失敗→手で回さない回は試さない→手で回した回は試して直る）と、watch の 2 回目は試さない事。クラウドの収集機は、手で回した時だけ collect に渡し、結果と要約に出す（定期の回は出さない）。
- 発見・収集機・紹介の束・取り込み・フィードの試験 178 件が通る。typecheck・lint:product が通る。private・project・repository・design・baseline・noah:screenless・version・metadata・database・schema の check が通る。gitleaks: 秘密の値は無い。
- 全部の試験（この枝の 1c7732049 で）: 6,050 件・通る 6,011・落ちる 35・飛ばす 4。落ちる物は前から落ちている 34 の名前（main と同じ）で、新しく落ちる物は無い。
- この枝は main 6e1be9b6（#181 の後）の上にある。CHANGELOG は main に 1 行を足すだけ（#181 の行はそのまま残した）。

## 次の事

- マージの後、Actions の「Noah cloud Agent collection」を main で 1 回手で回す（Run workflow）。その実行で GitHub の発見を今試すので、結果の JSON の `discoveryRetried`・`discovery.github` と、`github` の警告が消えたかを見る。まだ出るなら、`noah_discovery_failure` の 1 行で段と応答を見て、次の手を決める（Claude・Codex）。飛ばした候補は `noah_discovery_skipped` に出る。
- 手で回さなくても、12-05 06:08 JST 以降の定期の実行で同じく試す。
- Web の発見の API（`POST /api/noah/discovery`）は同じコードを使うが、本番では動いていない（2 つの源とも `last_attempt_at` が null）。次の公開で main と同じになる。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01JzDjJ2sHXBQS8oDJ7NBhAu
