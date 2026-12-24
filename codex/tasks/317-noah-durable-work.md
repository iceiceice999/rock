# 317　複数工程の仕事を引き継ぎ、検査して受け取る

2026-12-21　[設計](../../docs/structure/04-eve-noa-amc-sky.md#durable-execution) · [3枚の設計図](https://x.com/szw666888/status/2133561953167753709) · [GOのiOS向けMCP](https://techblog.goinc.jp/entry/2026/12/20/090000)

## P0　再開、重複防止、検収

- [Noahのパッケージ](../../docs/noah/spec-110-shelf.md)の工程と次の再開時刻を同じWorkに保存。署名済みの巡回から[担当を取得](../../lib/noah-package-worker.ts)し、版と期限を照合して続ける。応答を失った書き込みは本人に確認する。外部サービスでの実行回数を保証する仕組みは各サービスに依存する。
- 送信前に停止、期限、親の依頼と版、権限を確かめる。試行回数の上限と期限を指定可能。複数回の送信や候補の変更は既存の確認手順を通す。
- [Jev](../../lib/jev-noah-package.ts)は工程、保存原本の識別子とハッシュ、最終文に必要な語を検査する。本人による受領時にも再照合する。内容の正しさや支払いの判断は自動化しない。

## P1　開発用MCP、並行実行と追跡

- [起動手順](../../toolkits/noah-ios/README.md#simulator-debugging-with-mcp)に従い、前面の開発用SimulatorにHTTPで接続する。認証と起動ごとのIDで操作先を確かめる。11個のツールで状態の読取、電源・通信・発熱、応答、失敗、復旧、承認待ちを再現する。サンプルの状態はメモリ内に限定。実際のクラウド依頼、課金、本人承認を変更するツールはない。
- [Eve言語2](../../docs/services/eve-language.md)ではAMCが独立した担当を2人まで並行して動かす。先に枠を確保し、検査で差し戻した担当だけを再試行する。検査と受領は順に行う。Noahの工程間で前の出力を次へ渡す場合は引き続き直列。
- 進捗はNoahの実行APIと端末のEveの実行記録で確認する。判断理由・経過時間・試行枠を記録し、金額を報告しない接続先の費用は未報告として扱う。

## P2　受領した成果を次に使う

[受領済みの記録](../../lib/noah-package-memory.ts)から同じ本人・同じパッケージの直近5件を調べる。最終Agentの原文が省略・変更されていなければ選べる。画面では自由記述欄が1つの時だけ表示する。編集後は新しい入力となる。送信前に本人が内容を確認する。

## 検証と運用

- `node --experimental-strip-types --test --test-concurrency=2 tests/{dependency-security,noah-package-run,noah-continuous-work,noah-provider-mcp,noah-ask,noah-intake-api,noah-patrol,jev-noah-package,workflow,eve-language*,amc-goal-cycle*,noah-company-timeline}.test.mjs` で186件成功。署名の拒否、同時取得、途中停止、原本の変更、本人・カードの取り違え、試行枠の枯渇を含む。
- ローカルのChromeで合成データを使い、パッケージ画面の入力・再利用・受領を確認。390pxと1280pxで横のはみ出しが無く、確認した操作部は高さ44px以上。
- Xcode 16.4、iOS 18.5、iPhone 16 Pro Simulatorで `python3 Scripts/check-debug-mcp.py` を実行。全11ツールと認証・Origin・起動IDの拒否を確認。XCTestを専用の一時ディレクトリで再実行し、xcresulttoolで成功24件、失敗・スキップ0件と確認。署名なしのiOS向けReleaseビルドでデバッグ用の文字列が入らないことを確認。
- 本番での巡回、実機、iOS 26での試験は未確認。既存の巡回設定と定期呼出しが必要。本人待ち、旧版の仕事には巡回で手を付けない。停止は各実行の「止める」を使う。巡回全体の停止は既存の収集にも影響する。運用前にJSON検索の読み取り量と処理時間を測る。本番D1の変更や新たな設定の有効化は行っていない。

## 統合時の確認（[PR #387](https://github.com/iceiceice999/rock/pull/387)）

- mainの `9bc30f729dc` を取り込み、上の試験に `noah-directory-home-front`、`noah-marketplace-unified`、`noah-shelf-packages-home`、`noah-home-front-ui` を追加して229件成功。地図と年表の検査は成功。年表の既存の未登録5行は変更なし。
- Macでの `npm run verify` は一括では未完走。依存の参照先を分け、型検査は成功。共有計算の既存テストは電池駆動を検出して参加を停止。空き容量が減ったためリントを中断し、メモリ使用量を制限して単独再実行した。
- 統合元の[Linuxの検査](https://github.com/iceiceice999/rock/actions/runs/50669058739)が指摘した `tests/spider-zword.test.mjs` の10か所のテスト登録を、ほかの試験と同じ `void test(...)` に統一した。試験本体と判定は保持し、該当ファイルの21件が成功。
- 同じmain更新で追加された `spider-guard/zword-review.mjs` がSky MCPのZIPで欠けていたため、`npm run mcp:package` で同期した。既存89ファイルの中身に変更が無いことと `npm run mcp:package:check` の成功を確認した。

- `5bf11ef01bf` の[提出直後の復旧](316-eve-submission-recovery.md)を統合。2人分の枠を先に取り、全員の記録と成果を照合してから同時に検査待ちへ進める。別プロセスを1件目と2件目の記録直後にそれぞれ終了させ、片方だけなら保留、両方そろえば再実行なしで検査へ進むことを確認。担当2人を同時に起動する例では試行枠を2件と数え、両方の提出状態と最後の合計6呼出しを検査した。
- 統合後、前述の229件の試験ファイルと `tests/spider-zword.test.mjs` をまとめて再実行し、新しい試験を含む254件が成功。別途、手元で `verify` 後半のパッケージ検査からWebビルド、全637参照の確認、仕事・CSVのAPI試験、`noah:harvest:check` まで分割して成功。
- [統合版のLinux CI](https://github.com/iceiceice999/rock/actions/runs/50672804297) で `2011f546b28` の `npm run verify` が成功。Node試験は8,277件成功、失敗0件、スキップ8件。Macで電源条件により保留した試験もLinuxで成功。[iPhone CI](https://github.com/iceiceice999/rock/actions/runs/50672804499) は2台目の起動タイムアウト後、同じコミットで再実行して単体24件と2台の画面試験各2件に成功。セキュリティ関連の3系統も成功。
