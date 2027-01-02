## 2027-01-02
- Eveの[作品と仕事](docs/services/eve-creator-operations.md#personal-income)に制作物や着想を渡し、媒体別の販売準備、再許可できる端末内の自動改稿と直接入金・会社分配の記録を追加（[PR #668](https://github.com/iceiceice999/rock/pull/668)）。
- Eveの[作品と仕事](docs/services/eve-creator-operations.md#business-mix)で、収入構成と事業別の残額、eSIMの有料更新、検収1件あたりの実費と操作時間を比較できるようにした（[PR #666](https://github.com/iceiceice999/rock/pull/666)）。
- Eve の[番組や記事から探す](docs/services/eve-invent.md#media)を「新しい商売を考える」に追加。発言を端末で照合し、需要と採算から見本を選ぶ（[実装 090bd2559](https://github.com/iceiceice999/rock/commit/090bd2559bb4dffa63b79cbf36337f86f5f67c18)）。
- [Eveの漫画・動画](docs/products/eve.md)に、短い依頼から4場面の台本を作り、同じ原稿で漫画と無音動画を保存する機能を追加。端末の作画モデルは一時接続する。投稿先の制約と未送信を明示した。
- Eveの通常相談で、表の読み取り・列の変換・並べ替え・照合を組み合わせ、試運転後に本人が採用して再利用できるようにした。担当候補がない文章作業は本人が確認した一文で試作を依頼できる。中国語調査は検索語の準備まで（[実装 8c7138a79](https://github.com/iceiceice999/rock/commit/8c7138a7920ae2e93ee0de08beadcde7f637cd0a)）。
- Eveの相談と漫画・動画制作に[作品と仕事](docs/services/eve-creator-operations.md)を追加。届け先、依頼案、検収・入金の記録、会社からの還元試算を端末内で扱う（[PR #661](https://github.com/iceiceice999/rock/pull/661)）。

- Eve の[端末表示](docs/services/eve-language.md#kit)に検索と保存を追加。331項目を試せて、192種類を待ち時間に選べる（[PR #657](https://github.com/iceiceice999/rock/pull/657)）。
- [EveのTelegram端末応答](docs/services/eve-telegram.md)をWebの回答設定から分離。相談用の本体だけで生成し、初回の注意・中断・受取状態を連携欄に表示する（[実装 3f17d7c0](https://github.com/iceiceice999/rock/commit/3f17d7c0329e90c9321e62879376bc6801a4ef73)）。
- Eveの公開見本で初期化を3秒遅らせると操作待ち中のメモが初期値へ戻る問題を再現。見本は先に表示し、水和が終わるまで編集・コピー・引き継ぎを止めて入力中のメモを守る保護を追加し、対象テストで確認した（[PR #646](https://github.com/iceiceice999/rock/pull/646)）。認証・保存先・D1・製品権限は変更せず、本番の再検査は未実施。
- [Eveの相談画面](docs/products/eve.md)に、雲が動く青い丸で会話しながら複数のAgentに仕事を頼めるボイスモードを追加（[作業票483](codex/tasks/483-eve-voice.md)、[PR #642](https://github.com/iceiceice999/rock/pull/642)）。
- [Eveの11本](toolkits/eve-eleven/README.md)で入力中の下書きをタブ内で復元。端末内推論の停止、CSVの行別検算、予定一覧からの編集を追加。
- [Eveのボイスモード](docs/products/eve.md)でAgentを作成・試運転し、別の話をしながら依頼を修正できるようにした（[作業票483](codex/tasks/483-eve-voice.md)、[PR #645](https://github.com/iceiceice999/rock/pull/645)）。
- [Noah](docs/products/noah.md)の表示用コードをEveで準備し、一覧を開くときの表示許可と順位の照会を並行化（作業票251、[PR #647](https://github.com/iceiceice999/rock/pull/647)）。
- [Noah](docs/products/noah.md)のAgent一覧で、最初のカードが表示された後の読み込み画面への戻りを修正。公開用の先頭ページを再利用し、本番検査で途中の消失も確認する（作業票251、[PR #644](https://github.com/iceiceice999/rock/pull/644)）。
- [Eveの相談画面](docs/products/eve.md)に、雲が動く青い丸で会話しながら複数のAgentに仕事を頼めるボイスモードを追加。[PC選択時の対応](https://github.com/iceiceice999/rock/commit/f6c969bf1f1)では1回ずつ内容を確認して送信する（[作業票483](codex/tasks/483-eve-voice.md)、[PR #642](https://github.com/iceiceice999/rock/pull/642)）。
- 設計書 12 本を、聞く事を残さず、その 1 本だけで作れる所まで仕上げた（本人の一任。[穴の地図](docs/services/eve-design-gaps-20270101.md)の 8 章に決めた事、9 章に本人にしかできない事 3 つ、12 章に点検の結果）。別の担当の 2 回の見直しで見つかった所を直し、作業票 470〜482 を書き直し、04 の書式の 1 枚を 10 本足した。設計だけで、コード・設定・本番は変えていない（[PR #648](https://github.com/iceiceice999/rock/pull/648)）。

## 2027-01-01
- [PR #629](https://github.com/iceiceice999/rock/pull/629) の公開見本を本番再配備前に点検。公開版 v481 で `/eve/try?try=...` が404になった原因を、外側ルーターの `MAIN_PAGE_PATHS` 未登録（canonical host では Vinext への振り分けも不足）と特定し、`avoado.si` と `sky-marketplace.noellesugar1.chatgpt.site` の本番相当ビルドで `work-note` / `game-idea` は200、不正キーと未登録パスは404と確認した。Sites・本番の再配備はまだ行っていない。
- [PR #638](https://github.com/iceiceice999/rock/pull/638) で、Eveの相談画面から、投稿先を先に選び、同じ原稿から創作漫画と短編動画を端末で作れるようにした。[使い方](docs/products/eve.md)・[投稿条件](docs/services/eve-design-rulebook.md)。
- Eveに[仕事メモとゲームの見本](docs/products/eve.md)を追加。条件を切り替え、依頼文を送る前に確認できる（[PR #629](https://github.com/iceiceice999/rock/pull/629)）。
- [PR #625](https://github.com/iceiceice999/rock/pull/625) の公開版477で、端末内のZIP・根拠付きCSV・オフライン再起動を確認し、[検証手順と限界](docs/services/eve-design-rulebook.md)を記録。
- [Eveの端末内実行](toolkits/eve-local-noah/README.md)で、次の公開時にも作業票422の3ファイルを照合して配備し、部品不足のアーカイブを検査で止めるようにした（[PR #625](https://github.com/iceiceice999/rock/pull/625)の配布対策）。
- [PR #633](https://github.com/iceiceice999/rock/pull/633) で、EveのiOS用ビルド時に起動画面を指定し、シミュレーターの画面の広さに合わせてゲームを表示するようにした。
- [Eveの相談欄とノアの端末内実行](toolkits/eve-local-noah/README.md)を接続。②⑤の切り替え、変更確認、資料照合、ZIP・PDFなどの保存とオフライン再起動を追加。作業票422、[PR #625](https://github.com/iceiceice999/rock/pull/625)。
- [EveのTelegram相談](docs/services/eve-telegram.md)を本人の端末で続ける機能と、公開用のCSVや出典を自分のブラウザまたはみんなの計算で整理する機能を追加（[PR #626](https://github.com/iceiceice999/rock/pull/626)）。
- Eve の[ターミナル](docs/services/eve-language.md#space)で、入力と出力を妨げずに処理時間や件数を6種類の宇宙の絵で表示（[PR #631](https://github.com/iceiceice999/rock/pull/631)）。
- [PR #624](https://github.com/iceiceice999/rock/pull/624) で、Eve のゲーム制作は起動時に実行先が決まってから制作を受け付けるように変更。iOSの試験はシミュレーターの起動完了を待ってからインストールする。
- Eveのゲーム制作で書式が合わない工程の自動再試行とモデルの応答記録を追加。ゲームの依頼から不要なAgent候補を除外（[PR #621](https://github.com/iceiceice999/rock/pull/621)）。
- Eve 11項目の[エージェント](toolkits/eve-eleven/README.md)と実測記録を追加。制作画面から開き、端末内で実行・保存。
- [制作画面とゲームの復元資料](docs/products/recovery/README.md)に取得版6件と会話の進捗を追加。
- [携帯向け試験版の記録](docs/products/recovery/2027-01-01.md)に取得版と復元手順を追加。記録の統合は開発用PRの統合や実機確認を意味しない。
- [PR #614](https://github.com/iceiceice999/rock/pull/614) でEveのゲーム制作に連鎖・足場ジャンプ・探索RPGを加え、端末内での生成、Eve作品の設定の移植、工程ごとのモデル選択、配信先別の試験と修正を改善。
- EveのTelegram更新（PR #609）の公開に必要な復元資料を、暗号化したままSitesの1ファイル上限に合わせて分割。復元コマンドは従来どおり。
- [PR #608](https://github.com/iceiceice999/rock/pull/608) の復元用記録に成果物134ファイルと追加の会話・完了記録を保存。
- EveのTelegram相談で、複数のメモをまとめて送り、無料枠の確認、保留した質問の再開、保存した返事の再表示ができるようにした（[PR #609](https://github.com/iceiceice999/rock/pull/609)）。
- [PR #606](https://github.com/iceiceice999/rock/pull/606) の索引に、以前の Eve の成果物への入口、暗号化した会話の復元手順を追加。記録規則を行数上限内に整理。
- [Eve・Noah・Rock の成果物と調査](docs/products/recovery/README.md)に日別の差分、版を固定した資料、未統合の作業と復元手順を追加。
- Eveの新規ゲームを、接続した開発用PCで配信先別にビルド・テストできるようにした。診断が一致した時はソースを自動修正して同じ検査を再実行。生成物の場所、検査範囲、未確認事項を制作画面に表示する。
- EveのSupport Studioに、問い合わせ文のコピー、締切のカレンダー保存、見送りの取り消しと「明日また見る」を追加。花から開いた画面で、金額と自己負担を一緒に確認できる。
- Support Studio を Eve の右上のオレンジの花から開くメインメニュー（「アカウント」を含む）に組み込んだ。許可した記録だけを使って支援候補を示し、新しい候補の時だけ文言の背後と花の外周に弱い多色の光を出す。個人の支払い・状態編集・外部接続・生の個人資料の外部送信は対象外。対象の単体試験10件とデザイン検査を通過。公開環境は別途検証する（`docs/structure/04-eve-noa-amc-sky.md#eve-support-studio`、`docs/services/eve-design-rulebook.md`）。
- 設計の足りない所を洗い出し、入口の 1 枚と 12 本の設計書を追加（[穴の地図](docs/services/eve-design-gaps-20270101.md)。設計だけで、コード・設定・本番は変えていない。作業票 470〜482。[PR #637](https://github.com/iceiceice999/rock/pull/637)）。

## 2026-12-31
- Eveの表示言語が日本語以外でも、ゲーム開発の直通リンクと相談例のボタンから日本語の制作画面を開けるようにした。
- [PR #602](https://github.com/iceiceice999/rock/pull/602) でEve専用Botの本人DM連携を実機確認。履歴があると解除の通知が届かない問題を修正し、下書きボタンでは問い合わせ本文だけを求めるように変更。
- [PR #601](https://github.com/iceiceice999/rock/pull/601) で、Eveの相談画面に「ゲームを作る」を追加。配信先に合わせてゲームを生成し、ブラウザで操作・クリア・再開を自動で確かめてから開発用ZIPを渡す。
- 端末内Eveで新②設計と⑤抜き出しを切り替え、根拠行のある表とCSVに対応。[作業票422](codex/tasks/422-eve-in-page-local.md)・実装 1ed32fd8e。
- PR #598（作業票426）。採用した130件を既存の Noah の検索・準備・文章処理と Eve の相談・設計に反映。
- [PR #597](https://github.com/iceiceice999/rock/pull/597) で、公開サイトから給付検索の案内に届くようにルーターへ /noah/benefits を追加。検索の公開設定は維持。
- [PR #596](https://github.com/iceiceice999/rock/pull/596) で Noah の一覧の取得と並べ替えを高速化し、通信中断時の再試行と追加読み込みの停止を修正。Eve 通常相談の見出しを「what do u want」に変更。
- 作業票420（PR #595）。Eve の「このPCで相談」に、登録したブラウザで「ふつうに相談」を開く時の自動接続設定を追加。送信前の確認は維持。
- [PR #590](https://github.com/iceiceice999/rock/pull/590) で Eve の「履歴と設定」に [Telegram の個人DM](docs/services/eve-telegram.md) の連携と解除を追加。2件の比較、条件の変更、下書きまで。設定は既定で閉。移行は `0153_eve_telegram.sql`（2表の追加）。
- [PR #590](https://github.com/iceiceice999/rock/pull/590) の main `3cb69d357bd2a5625fec664ca76429330f2cff23` を avoado.si v459 に公開（16:35:40 JST）。追加は `0153_eve_telegram.sql`（2表・3索引）。梱包SQL全117本を照合。手元の再適用で差分0、既存1,002定義の変更0。本番は配備成功と前後の表名50件の一致を確認。Sites の一覧の上限により本番の新規2表と全定義は直接未照合。専用Botは未開放。
- [PR #591](https://github.com/iceiceice999/rock/pull/591) で Eve の右上を花1つにまとめ、Noah の初期背景の測定と、給付検索の未開放時の案内を修正。
- PR #589（作業票425）。新しい能力ごとに Noah の Agent 案と Eve の si 案の両方を分析する手順を設計書04に追加。
- PR #559 の Windows ランチャーは起動のたびに無検閲モデルの名前と照合値を表示し、同意してから取得する。確認専用モードはインストールしない。終了時と起動失敗時に、自分が起動したモデルのサーバーだけを停止する。RTX 5080 実機テストは未完了。
- PR #586 で端末内試用の同意テストに現行の同意版を指定し、Jev 更新後の応募・納品の下書き見本2件を再検証した。登録、外部送信なし。
- PR #532 の英語・中国語の端末内試用版を専用のローカル出力先に分離した。本番の画面、起動時の設定、配布用ランタイムは変更していない。
- PR #541 のローカル役割表は本人が許可したモデルと版だけを選ぶ。利用の許可と学習の同意は別に維持。PR #578 の新しい部品は検証のみ。
- [PR #587](https://github.com/iceiceice999/rock/pull/587) で Eve の相談画面を中央の1列に戻し、ヘッダーの花を元のオレンジ1つに統一。現在の操作と履歴を維持。
- PR #515 の Noah 紹介文88件に、本人が採用した修正案18件を反映した。PR #571 の MCP 競合試験は、接続失敗時も5秒以内に待機を終了する。
- PR #577 の Eve 再開資料9点を保存。診断差分は製品に適用していない。

## 2026-12-30
- [PR #581](https://github.com/iceiceice999/rock/pull/581) の main `68b984d82a2fd5a549f3fca03ffb22b7d6945932` を avoado.si v455 に公開（21:08:54 JST）。追加分は `0149_noah_ark_handovers.sql`、`0150_noah_agent_serials.sql`、`0151_noah_referral_link.sql`、`0152_noah_agent_rentals.sql`。全116本の梱包を照合。手元の再適用で差分0、既存1,298定義の変更0。本番は配備成功と前後の表名50件の一致を確認。Sites の一覧の上限により新規6表と全定義は未照合。
- PR #581 で #580 と #582 の変更を統合。本人の許可で #573 の保存資料3点を .txt に改名し、保存台帳を更新。元の3点はバイト単位で同一で、コピー台帳978件と照合表998件が一致した。
- PR #582 で Eve の中国語の依頼を読む時に、接続語が続くと同じ空白を何度も調べる箇所を修正。読点を挟む依頼と、接続語が100回続く依頼を検査。
- #580・#581 で照合した製品の差分を分離。Eve は検証済みのバイト列から直接展開し、試験用の応答に内部例外を返さない。Eye の表示名はコードに埋め込まず引数で渡す。下書き3件を再検証。
- #556 と先行する7件、#343、#555、#538 を統合。委任の再同意で仕事と期限を別に検査し、音声処理で別の送信元からの準備要求を拒否する。課金・送信の本番設定は変更していない。
- avoado.si の保存ソースと一致する #575 までの履歴を復元し、#328・#477・#572・#574・#576・#579 の差分を統合。作業票 387 は中断時の控えを維持し、保存した 4 ファイルの照合値を確認した。
- 端末内エヴァの組み分けを5点直した（モデルと学習用の文は変えない）。別の仕事の後に同じ仕事が戻れば次の担当、「しないで」だけの依頼は聞き返す、独立と書いた工程は依頼だけを材料にする、仕事の文の中の禁止は全担当に付ける、かなの無い日本語は画面の言葉で決める。元は PR #562 の Astra の設計 `docs/services/eve-design-architecture-20261229.md` §2.2。ブランチ `claude/eve-extract-screen-20261230`（未マージ・未公開）。
## 2026-12-30
- OpenCode の3会話と PowerShell の途中成果、設定の保存先、再開手順を[引き継ぎ記録](codex/tasks/records/20261230-eve-resume/README.md)に保存（PR #577）。

## 2026-12-29
- Windows の RTX 5080 向けに [Rock のローカル開発ランチャー](toolkits/avokado-llm/rock-opencode/README.md) を追加。ダブルクリックで GitHub の作業コピー、依存関係、OpenCode とローカルモデルを用意する。
- Record the local RTX 5080 OpenCode compaction repair, early-compaction settings, successful recovery evidence and launcher patch ([record](codex/tasks/records/20261229-opencode-compaction.md)).
- PR #574: Eve のWindows学習 admission を未対応として即時停止し、未計測の資源値を使わない回帰試験を追加。macOS経路は維持。
- PR #563続行：最新mainを統合し、共通土台の2つのLoRAを依頼ごとに片方だけ使うCPUブラウザ試験と、iPhone Safariの操作手順を追加。仮の抜き出し枠は設計用と同じ重み。学習・GPU・D:の変更・公開・mainへのマージは行わない。
- [作業票422](codex/tasks/422-eve-in-page-local.md)。端末内の Eve で、クラウドが利用できなくても既存画面から相談と設計を送り、会話を端末に保存できるようにした。
- PR #573: Eve OpenCode 2作業の中断記録・会話全件・書籍資料・途中変更を docs/evidence/eve-opencode-stop-20261229 に保存。元のコード変更はスナップショットとして保全し、製品へ適用しない。

## 2026-12-29
- MCP接続の競合テストで、接続失敗後も成功の合図を待ち続けていた処理を修正。応答・エラー・5秒の期限を監視し、後始末でHTTP接続を閉じる（`codex/fix-mcp-checkpoint-wait-20261229`）。
- Eve の音声入力を自動判定にした後、文脈補正が一度も動かなくなっていたのを直した。聞いた文の文字から言葉を決めて、候補を選ぶ。main の検査が落ちていた物（音声の試験の古い入口、調査の索引の控え）と、Windows 式の改行に変わっていた 8 ファイルも直した。
- Eveの相談欄で公開ページの月額を比較。本人のWorkに出典とCSVを残し、Noahの成果一覧から開く。[作業票421](codex/tasks/421-eve-cloud-work.md)（[PR #557](https://github.com/iceiceice999/rock/pull/557)）。
- [作業票422](codex/tasks/422-eve-in-page-local.md)。端末内の Eve で、クラウドが利用できなくても既存画面から相談と設計を送り、会話を端末に保存できるようにした。
- [作業票 421](codex/tasks/421-avoado-si-page-retirement.md)。avoado.si の `/princeton`、`/noah/terms/compute-sharing`、`/account/import/pro`、`/settings` を廃止。計算共有規約は `/noah/terms#compute-sharing` に残し、設定の導線は `/noah/preferences` にそろえる。Eve の通常相談の見出しは全言語で「What do you want?」に統一（[PR #552](https://github.com/iceiceice999/rock/pull/552)）。
- Eve相談画面でロゴにポインターを重ねるとKへ切り替わり、主要画面の横ナビが滑り出る（[PR #548](https://github.com/iceiceice999/rock/pull/548)）。
- Eve のチャット開始時の見出しを「What do you want」にする。新規の事業戦略資料をoverviewの地図へ登録する（[PR #551](https://github.com/iceiceice999/rock/pull/551)）。
- 通常起動と音声起動を分離。銀髪のEveと赤いマイクのマークだけを表示する白黒の正方形ウィジェットをiOS・Android向けに追加（[PR #558](https://github.com/iceiceice999/rock/pull/558)）。聞き取り中はEveの絵と音声マークがアニメーションする。
- Eveの音声入力設定に、ホーム画面や専用URLから新規起動した時の端末内聞き取りを追加（[PR #558](https://github.com/iceiceice999/rock/pull/558)）。
- Noah パッケージの完了条件を強化し、記憶した結果の再利用時に元データを再検証。工程再開時の古い応答も破棄する。リポジトリ地図の生成物を同期し、研究索引の指紋をWindows/Linuxで一致させ、Eveの画面テスト台に新しい音声モジュールを追加（[PR #554](https://github.com/iceiceice999/rock/pull/554)）。
- Noah Hands に、Agent ごとの委任範囲を一度の同意で解除まで有効にする選択肢を追加（未検証・未配備）。Eve の個人 Agent から専用仮想画面を使う経路は、現行の継続実行に未接続で、作業票 91 の範囲として記録した。[作業票 421](codex/tasks/421-eve-background-approval.md)・[作業票 91](codex/tasks/91-noah-device-browser.md)
- 本人の開発作業のモデル運用を [MD](codex/personal-model-routing.md) に保存。初回設計はAstra、通常作業・設計済みの再開はLuna Max、相談はSol Medium。速度はLunaだけFast、SolとAstraは必ずStandard。AGENTS.mdと開始スキルから参照する。製品のモデル設定は変更しない（[PR #540](https://github.com/iceiceice999/rock/pull/540)）。
- 作業票 423 の 0.8B を、本人の RTX 5080 で 1,500 歩まで学習し、Q4_K_M にした（PR #541）。使ったのは valid が一番低い 950 歩目（0.0544）。初めて見る 24 問は 20 問（英 10/12、中 10/12）で、合格の線の 22 問に届いていない。学習に使っていない文の札は 2,321/2,387。iPhone では未確認。
- 作業票 423 の学習が、本人の RTX 5080 で始まる所で止まったのを直した（PR #541）。transformers が GPU の時だけネットから足す部品（`kernels-community/fla`）を、オフラインの設定が止めていた。`USE_HUB_KERNELS=NO` で使わない。お手本と学習の途中を、別のドライブの `Eve-backup` へ自動で写し、そこから戻せるようにした。
- `one-paste.ps1` の先生を、Inkling から Huihui-Qwen3.5-9B に替えた（PR #541）。本人の RTX 5080 の PC で動かしたら、道具の準備は通り、Inkling は答えの前に `<|message_` を付けて、お手本が 0 文だった。返事の中の JSON だけを読むようにし、書けない先生は 6 回で見切る。
- 作業票 423 の学習を、PowerShell に 1 行貼るだけで最後まで進める台本 [`one-paste.ps1`](toolkits/eve-phone/one-paste.ps1) を足した（PR #541）。質問と途中の承認は無い。切れても同じ 1 行で続きから進む。Windows と RTX 5080 ではまだ動かしていない。
- [作業票 424](codex/tasks/424-eve-offline-unfiltered.md)。役割表 `unfiltered` を足した。端末にある無検閲のモデルを、仕事の種類で自動で選び、調べ物は資料のフォルダだけを読む。会話の画面と Windows の起動は設計まで。最後まで動かす確かめはまだ。
- 作業票 423 の文ごとの札付け・学習・採点・iOS呼び出し部品を追加。重みは含めず、CI・iPhone実機・GPUは未確認（[PR #541](https://github.com/iceiceice999/rock/pull/541)）。
- [作業票 423](codex/tasks/423-eve-phone-model.md)。エヴァを iPhone 8 の中だけで動かす設計書を足した。文ごとに札を付ける 0.8B の無検閲モデルを、クラウドの CPU で 160 歩だけ学習させ、別に書いた 24 問の正解が 1 から 17 になった。iPhone の実機は未測定。無検閲のモデルが作った物を学習に入れない決まり（C7）を廃止し、役割表で無検閲のモデルを名前で選べるようにした。
- Eveの相談欄に共有とSNS用の小窓、返信案・推敲・要約の下書き操作を追加（[PR #535](https://github.com/iceiceice999/rock/pull/535)）。
- Eve の相談画面を再構成。端末内の Whisper で録音中の音量を表示し、入力マイクの選択と小さな声の音量調整に対応。
- Web 版の Eve の通常相談で、本人がこのタブに連携した候補から作業に合わせて一つを選ぶ。PC のログインと OpenRouter の無料モデルに対応（PR #534）。
- [PR #531](https://github.com/iceiceice999/rock/pull/531) の中国語ルールブックを作業開始時に読むよう、AGENTS.md に明記。
- Eve の相談・Agent 作成の入力欄を統一。音声設定と録音の残り時間を入力欄に表示。
- [作業票 418](codex/tasks/418-eve-chat-home.md)。相談画面と Agent 一覧の「ėṿė」に専用書体を使い、小さく表示しても点と文字を見分けやすくした（[PR #533](https://github.com/iceiceice999/rock/pull/533)）。
- [作業票 420](codex/tasks/420-eve-inline-support.md)。Eve の独立画面17件を整理し、旧リンクから学ぶ・コミュニティ・設定・Agent 一覧・Eye の該当箇所へ移動。通信断の復帰案内はブラウザー内で表示。[PR #536](https://github.com/iceiceice999/rock/pull/536)
- [作業票 419](codex/tasks/419-eve-inline.md)。Eve と Noah の単独ページ8件を廃止。作成・用例・資料の検索・外部 Agent の詳細は既存画面内で扱い、前のリンクも該当箇所に案内する。
- [作業票 418](codex/tasks/418-eve-chat-home.md) の続き。行き先のない `/os` と `/noah` も Eve から始め、上部と棚の「Agent一覧」から Noah を開けるようにした。[PR #516](https://github.com/iceiceice999/rock/pull/516)
- [作業票 418](codex/tasks/418-eve-chat-home.md) で総称を Eve に統一。メイン画面、共有時の見出し、本人確認、ホーム画面への追加に反映。一般版の起動先は相談画面（[PR #522](https://github.com/iceiceice999/rock/pull/522)）。
- 仕様の年表の 19 点に、「設定で閉じている」（13）と「途中」（6）の印を足した。閉じている記録が残る設定と、説明に「未接続」「未確認」とある点だけ。本番の値が分からない点には付けていない（[作業票 417](codex/tasks/417-finish-everything-left.md) の F3）。
- Agent を、期間を決めて貸せるようにした（[作業票 417](codex/tasks/417-finish-everything-left.md) の E5）。持ち主が条件を決めて合言葉を作り、借りる人が条件を見てから借りる。渡るのは使う権利だけで、期限が来たら自動で戻る。お金の受け渡しは、まだできない（条件の控えだけ）。設定 `NOAH_AGENT_RENTAL` は既定で閉。表 `0152_noah_agent_rentals.sql` は足すだけ。本番の表と公開はまだ。
- 買い切りで、受け取り残高を先に使い、残りだけをカードで払う道を作った（[作業票 219](codex/tasks/219-akira-instant-stripe.md)。[作業票 417](codex/tasks/417-finish-everything-left.md) の E6）。カードは仮売上にし、Agent へつながった時だけ確定する。つながらない・30 分を過ぎた時は、残高もカードも元に戻る。設定 `instantRail` の既定は `akira_test` のまま（お金は動かない）。決済会社のテスト環境での一周と、公開はまだ。
- 紹介リンクを作った（[作業票 402](codex/tasks/402-noah-referral-link.md)）。共有の子画面で「紹介リンクにする」を選んだ時だけ、リンクに番号が付き、文の先頭とカードの絵に「PR」が付く。来た人が「登録する」を押した時だけ結ぶ。開いた・つないだ・使われた数は、人を特定せずに数える。運営は番号を止められる。設定 `NOAH_REFERRAL_LINK` は閉じたまま。表 `0151_noah_referral_link.sql` は足すだけ。本番の表と公開はまだ。
- Agent に通し番号を付け、名義が売り買いで替わった後は、期限まで値段と公開の状態を変えられないようにした（[作業票 417](codex/tasks/417-finish-everything-left.md) の E4）。番号は最初の公開の時に 1 つ取り、消えても使い回さない。直しの新しい版と、販売を止める事は、いつでもできる。設定 `lockOpen` は既定で閉。長さ `lockDays` の 90 日は候補。表 `0150_noah_agent_serials.sql` は足すだけ。本番の表と公開はまだ。
- ニューロンの有料の枠（eSIM の人に月 100,000。超えた分は後払い）を、今の main に合わせて入れ直した（[作業票 283](codex/tasks/283-neuron-paid.md) の 7 章。元は PR #343。[作業票 417](codex/tasks/417-finish-everything-left.md) の E7）。有料の分が残っている人は、1 日の無料の分が無くても押せる。設定 `NOAH_NEURON_PAID` は閉じたまま。公開はまだ。
- Agent の詳細に「試算の評価額」と月ごとの記録の箱を足した。3 つの数・根拠・目安の文を一緒に出し、記録が 3 か月より短い時は数を出さない。設定 `worthPublic` は既定で閉（[作業票 274](codex/tasks/274-noah-detail-as-market.md) の 1.3。[作業票 417](codex/tasks/417-finish-everything-left.md) の E1）。公開はまだ。
- こどもの Ark に、18 歳になった本人へ年輪を渡す所を足した。親が合言葉を作り、本人が自分のアカウントで受け取る。渡した記録が残り、親の一覧からは消える（[作業票 286](codex/tasks/286-noah-ark-children.md) の 7 章。[作業票 417](codex/tasks/417-finish-everything-left.md) の E9）。表 `0149_noah_ark_handovers.sql` は足すだけ。設定 `NOAH_ARK_CHILDREN` は閉じたまま。本番の表と公開はまだ。
- 仕様の年表の 54 点に、「設定で閉じている」「使える」の印を付けた。説明に「設定は閉」とあるのに印が無い点は、`npm run timeline:check` で落ちる。年表の README に、使える・閉じている・途中・未確認の数が出る（[作業票 417](codex/tasks/417-finish-everything-left.md) の F3）。
- Agent の詳細の口コミ・評価の欄に「成長」を足した。レベル・次までの回数・たしかさ・つづく力・王冠を付けた人・飾りの名前が、Noah で使われた記録だけで増える。使った人が 5 人から出る（[作業票 202](codex/tasks/202-noah-agent-growth.md) のうち、絵を使わない所。[作業票 417](codex/tasks/417-finish-everything-left.md) の E2）。公開はまだ。
- 運営の画面 `/eye/operations` に「公式の X の、今日の下書き」を足した。毎日 1 本、Agent の困りごと・名前・リンクの文と、貼った時の絵が出る。自動では投稿しない（[作業票 403](codex/tasks/403-noah-x-agent-card-posts.md) のうち、X の鍵が要らない所。[作業票 417](codex/tasks/417-finish-everything-left.md) の C3）。公開はまだ。
- カードに出す「困りごとの 1 行・入れる物・返る物」を、88 の Agent に書いた（[作業票 401](codex/tasks/401-noah-card-lines.md)）。元の文に無い数・約束・あおる言葉は、決まった規則が止める。お金・健康・法律に近い 35 は、人が見るまで書かない。設定は閉じたまま。公開はまだ。
- Agent のリンクを X などに貼ると出るカードを、4 つの型で作った（[作業票 400](codex/tasks/400-noah-agent-card.md)。既定は型 b「図」）。困りごと・動き方の図・数・「接続」を 1 枚に出す。設定 `NOAH_AGENT_CARD` は閉じたままで、URL に `card=a|b|c|d` を付けた時だけ出る。設定を開けると、共有の子画面に「ひとこと」の欄、押した先の一番上に同じ困りごとの 1 行も出る。公開はまだ。
- 稼ぐ運転の出品の番で、題・説明・添えるファイル・確かめる事・広告の案を、1 つの一式で渡す。仕事の出品では、出品の画像も受け取れる。値段・出品・広告の予算と配信は本人（[作業票 417](codex/tasks/417-finish-everything-left.md) の B2）。設定は閉じたまま。公開はまだ。
- Eve 本体の英語・中国語の端末内モードを、[非公開の既存 EVE 試用版 v2](https://eve-08b-local-nr.noellesugar1.chatgpt.site/eve-local/index.html)へ配備。公開モデルの取得・照合から AMC の文章工程、Jev の検査・保存までを接続した（[使い方・確認範囲](toolkits/eve-on-device/README.md)、PR 準備中）。実ブラウザ UI 7/7 件、オフライン再起動・WASM 再実行を確認。一般的な並べ替えは両言語でなお誤り、モデルの肯定だけで自動合格にせず要確認にする。追加学習は停止中。一般公開の本番は変更せず、iPhone 13 mini・iPhone 8 の実機合格は未確認。
- [作業票 418](codex/tasks/418-eve-chat-home.md)。エヴァのロゴを、先頭も小文字の「ėṿė」にそろえた（[PR #527](https://github.com/iceiceice999/rock/pull/527)）。
- [PR #524](https://github.com/iceiceice999/rock/pull/524)　Eve の対話式の単発工程でログイン済みの Codex と Claude を候補に加えた。Web では手順づくりのモデル一覧から本人の接続を直接選べる。外部送信の確認を維持。
- Eve の相談で6言語の音声入力に対応。端末内で動く Whisper と、前後の文から聞き取り候補を比べる Qwen3 を個別に選べる。候補は本人が選んだ時だけ反映する（[使い方](docs/products/eve.md)、[PR #520](https://github.com/iceiceice999/rock/pull/520)）。
- [作業票 418](codex/tasks/418-eve-chat-home.md)。avoado.si の入口では画面の初期化を待たずにエヴァへの移動を始め、招待・認証などの引き継ぎ先は維持する。相談画面と Noah の一覧でロゴを「Ėṿė」にそろえた（[PR #519](https://github.com/iceiceice999/rock/pull/519)）。
- 2026-12-29 04:31:18 JST に avoado.si を Sites v435 から v436 に更新。公開した main は `911a458c9fb0606c2a2b90a0ae83c324089e1e43`。本人指定で `EVE_HOME=on` のみ変更し、全員が Eve から始められる。D1 には `0146_noah_hand_dispatches_ensure.sql`、`0147_eve_earn_consents.sql`、`0148_noah_standing_blueprint_runs.sql` を同梱。手元の空 DB と既存 DB の再現で 2 回適用し、既存定義の変更・再適用差分とも 0。公開前後に Sites で取得できた 50 表の名前は一致。対象表と既存定義の本番照合、各 SQL の適用時刻は未確認。[作業票 418](codex/tasks/418-eve-chat-home.md)（[PR #507](https://github.com/iceiceice999/rock/pull/507)）。
- [作業票 418](codex/tasks/418-eve-chat-home.md) の続き。Eve を主画面、Noah を副画面として、相談と Agent 一覧を上部で行き来できるようにした（[PR #507](https://github.com/iceiceice999/rock/pull/507)）。
- Eve の「Agentを作る」に「案件の担当を決める」を足した。募集の文を 12 項目に分け、受けない理由・相手に聞く事・担当・検査する人を出す。依頼者の文は担当へ渡さない（[作業票 417](codex/tasks/417-finish-everything-left.md) の B5）。公開はまだ。
- 考えた商売を、稼ぐ運転で 1 周できるようにした。見本作り → 本人の番 → 結果 → 次の一手。始められるのは部品がそろう形だけ。枠は 3 つのままで、4 つ目は順番を待つ（[作業票 417](codex/tasks/417-finish-everything-left.md) の B4）。設定は閉じたまま。公開はまだ。
- 「初回の売上」の画面に「届ける注文」を足した。売り場から書き出した注文の CSV を端末の中だけで読み、届ける物を古い順に並べる。分からない様子の注文は、届ける物に数えない（[作業票 417](codex/tasks/417-finish-everything-left.md) の B2 のうち、注文）。公開はまだ。
- avoado.si を Eve のチャットから始める設定 `EVE_HOME` と、その下の「届いた物」「Agentの棚」を足した（[作業票 418](codex/tasks/418-eve-chat-home.md)）。既定は閉じている。Eve の読みを「エヴァ」と決めた。公開はまだ。

## 2026-12-28
- 本番の画面を毎日 1 回、サインインなしで検査する予定（`.github/workflows/noah-prod-daily.yml`・`scripts/noah-prod-daily.mjs`）を足した。2 回続けて出た物だけを、前の日と違う時だけ、同じ 1 つの Issue に書く。作業票 417 の F1。main に入ってから動く。
- `node scripts/spec-timeline.mjs gaps [分野]` を足した。決めたのに、作業票もコードも無い年表の点を、件数つきで並べる（今は 160 個）。検査は止めない。作業票 417 の F2。
- 「初回の売上」の画面に「入金の照合」を足した。売り場と銀行から書き出した CSV を、端末の中だけで照らす。同じ入金を 2 回数えず、読めない行を 0 円にしない（[作業票 417](codex/tasks/417-finish-everything-left.md) の B7）。公開はまだ。
- Noah の本人用 Agent で、一番新しい成果を開いた状態で最初に出す。表は表として描き、頼んだ内容は折りたたむ。依頼と Eve の相談の送る所に、今日のクラウドの残りと戻る時刻を 1 行で出す（[作業票 417](codex/tasks/417-finish-everything-left.md) の A5・A6）。公開はまだ。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md): 稼ぐボタンの見直し: CSV の改行と入力名、完了ボタン、応募を使わない候補の運転、紙の版の非表示、案件別の提携承認の再利用・取消、共通登録の待ち解除、本人だけの公開 ZIP、制限付き公開頁読み取り、本人別の設定の試験を追加。（[PR #487](https://github.com/iceiceice999/rock/pull/487)、検査中・配備なし）。
- 稼ぐ部品の 2 つの直し（[作業票 415](codex/tasks/415-earn-engine-daily-run.md) 束 4）。応募の下書きは、本物の募集にある改行・コロン・記号・URL と、書かれていない予算・納期を受け付ける（原文は応募文に写さない）。SNS の原稿は、投稿先の文字数（X は 280・Threads は 500 など）に、文の区切りで合わせる。設定は閉のまま。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-7（[PR #502](https://github.com/iceiceice999/rock/pull/502)）。AI の道具を紹介する Instagram の計画・本文・見出し画像・広告と AI 表示の検査を同じ回に接続。既存の 1 件で総数に増減なし。NOAH_CREATE が閉じていれば選ばない。日次上限はこの仕事だけを数える。公式に禁止なら停止。決まりや開放条件が未確認の間は投稿は本人。無料 Worker 版の未確認部品は準備中。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-6（[PR #500](https://github.com/iceiceice999/rock/pull/500)）。SNS の固定文に既存 Broker の承認検査、受注後の返信に売り場と手の検査を適用。受信とこの回を一意に照合できず、ココナラには返信禁止の印がある。未対応 3 能力を残す既存試験も維持し、下書きの見本に限定。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-5（[PR #498](https://github.com/iceiceice999/rock/pull/498)）。無料の手元見本で音声と画像・字幕入りの縦動画を作成。15 秒の全 4 区間で画像・字幕・声を読み戻した。Mac 依存で Worker 版・商用利用の確認がなく、既存の制作費を無料扱いできないため登録は保留。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-4（[PR #494](https://github.com/iceiceice999/rock/pull/494)）。既存の手で募集を確認し、応募の下書き・手順書の納品前検査まで実装。受注先未接続・納品の委任なし。全体登録はココナラの未対応 3 能力を固定する既存試験に反するため、見本の記録だけにした。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- Mac の Eve: 何を書くかの説明だけの短い成果を差し戻す検査と、稼ぐ仕事を端末のモデルに任せる時の注意を足した。本物の `qwen3:4b` で通した時に、1 文だけの成果と、根拠の無い数が出たため（[作業票378](codex/tasks/378-eve-mac-team.md)）。
- Mac の Eve に「Agentモード」の切り替え（切の時は Codex へ相談）、担当に分けて動かす「分担して作る」、設計のモデルの選択、稼ぐ依頼の決まった設計、1 つのファイルでの入れ方を足した。小さいモデルが依頼文を写しただけの成果を、差し戻す検査も足した（[作業票378](codex/tasks/378-eve-mac-team.md)、`scripts/eve-mac*`・`lib/eve-earn-brief.ts`。サイト・D1・設定は変えていない）。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-3（[PR #493](https://github.com/iceiceice999/rock/pull/493)）。一覧から本人の端末だけで動く道具を選び、価格判断を挟み組み立てる。Web 版 6 件の全ファイルを Chrome の動作検査と照合。拡張版はブラウザで読み込めず未確認。実画面の写真と問い合わせ返信は準備中。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- Eve に「新しい商売を考える」を足した（`lib/eve-invent.ts`、`components/eve-invent.tsx`）。困りごと 1 つから、払う人・渡す物・払う時が違う案を出し、選ぶと設計の頼みになる。端末の中だけで考え、送らない。本番公開はまだ。
- Eve の画面（作業票 371・414）。無料クラウドの本物のモデルで、相談と設計の答え方を確かめて、頼みの文を直した（日本語で返る・関係の無い Agent を選ばない・曜日を作らない）。2 択を「ふつうに相談」「Agentを作る」に替え、相談では質問にその場で答えるようにした（`eveConsultMessages`。クラウドの配備は要らない）。入口の絵を Eve に替え、糸 → たまご → キャラクターの動きを足した（`components/eve-thread.tsx`）。本番公開はまだ。
- 閉じている機能を、運営の本人だけに開けられる形にした（`lib/noah-setting-server.ts`。`NOAH_CHARACTERS`・`NOAH_BUNSHIN`・`NOAH_REWARD_LENS`・`EVE_MAKE_ONE_TAP` に `operator` を足した）。公開して開ける手順は作業票 416。名義の売り買いの条件から、評価額の下限を無くした（作業票 274 の 1.1）。設定は開けていない。
- まだ終わっていない物を、順番と終わりの印つきで 1 枚にまとめた（作業票 417）。案件の定義 12 項目、入金の照合、計画の組み直しなど、票が無かった 13 個の作り方を書いた。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-2（[PR #491](https://github.com/iceiceice999/rock/pull/491)）。本文と表紙から PDF・CSV・記入用ひな形・PNG を作成。4 点の版と内容を点検し、出品後の公開 URL を確かめてから、表紙と紹介文を本人に渡す。登録・出品・投稿は本人。無料 Worker 版の未確認部品は準備中。部品がそろった設計図は 273 / 569。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 4-1（[PR #486](https://github.com/iceiceice999/rock/pull/486)）。SNS の本文と、画像がある場合はその PNG を本人へ渡す。未確認の投稿先では予約しない。追加 125 件のうち、金融 25 件は開始禁止、提携先の案件が台帳にない 15 件は準備中。無料 Worker 版の未確認部品は準備中。部品がそろった設計図は 183 / 569。配備・外部送信・実収益なし。
- たまに落ちる試験 `tests/esim-ios-install.test.mjs` を直した。応答の本文を、受け取ってすぐ読む形にした（後で読むと、メモリの掃除の時に undici が本文を閉じる）。確かめる中身は同じ。

## 2026-12-27
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 3（[PR #484](https://github.com/iceiceice999/rock/pull/484)）。稼ぐボタンの紙・同意・停止・再開と本人の返事を既存の運転につないだ。委任状を使うのは受注の稼ぎ方を選んだ時だけ。運営の登録席の修正は別コミット。無料クラウド版の未確認部品は準備中。部品がそろった設計図は 58 / 569。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 2（[PR #483](https://github.com/iceiceice999/rock/pull/483)）。部品がそろった 58 / 569 通りから上位 3 件を選び、共通の登録を使い回す。14 日・10 件で続けるか止めるかを判定し、止めたら次へ入れ替える。帳簿は承認・確定した収益と実費だけ。配備・外部送信・実収益なし。
- [作業票 415](codex/tasks/415-earn-engine-daily-run.md) の束 1（[PR #481](https://github.com/iceiceice999/rock/pull/481)）。既存の稼ぐ運転で暗号化した回を保存し、合図 1 回で 1 工程を進める。本人の番は同じ日の報告にまとめる。設定は既定で閉。見本を通していない無料クラウド版は準備中。
- [作業票 413](codex/tasks/413-publish-noah-screen-fixes.md)。サインインした画面の配色・操作部・状態文言の修正を avoado.si に公開。main `f57388ca120ef6d877ccd66867abe3cd549395fb`、Sites v434 → v435、19:15:38 JST。migration 0 本。94 画面 × 4 条件で、はみ出し・小さい操作部・反応しない操作は 0。既知の給付画面の 404 と `/capricorn` の一時タイムアウト 1 件を記録し、再検査で HTTP 200・画面エラー 0。文字コントラストは明暗とも指摘 0。
- 稼ぐボタンの残りの 1 つ目（作業票 412 の束 1・2、[PR #478](https://github.com/iceiceice999/rock/pull/478)）。設定 `NOAH_STANDING` に「運営の人だけ（`operator`）」「その印の本人だけ（`owner-v1:…`）」を足した（`lib/noah-setting-scope.ts`）。手と Dove の入口は、その範囲の中だけで開く。開いていない人への返事は、設定が無い時と同じ。足すだけの migration `0146_noah_hand_dispatches_ensure`・`0147_eve_earn_consents` を書いた（本番には当てていない）。設定は 1 つも開けていない。
- Eve の Web 相談で、入力欄の上に「すぐ作る」「聞いてから作る」の絵の 2 択を追加。質問を挟む時は入力欄に「？」が付く。[作業票414](codex/tasks/414-eve-ask-first-picture-choice.md)・[PR #480](https://github.com/iceiceice999/rock/pull/480)
- サインインした人の画面を、手元のサーバーと試験の人のデータで全部開いて測り、直した。暗い表示で消えていた成果の漫画の字（43 か所）、明るい表示の `/noah/network` の案内の字、ボードの 40px のボタン、404 の頁の印。測る道具に `--account`（手元だけ）を足した。本番 v434 も同じ道具で測った。残っていた古い PR 6 本の中身が main にある事を確かめ、[作業票348](codex/tasks/348-hold-and-close-list.md) に書いた（[作業票410](codex/tasks/410-noah-design-scale.md) の続き、[PR #479](https://github.com/iceiceice999/rock/pull/479)）。
- [作業票 411](codex/tasks/411-publish-main-to-production.md)。main `0d917ea9dccb60a20d50bcea36220531390a0abc` を avoado.si に公開（Sites v433 → v434、15:43:37 JST）。個別の migration 名は出力に出ない。Sites の一覧に `esim_cancellations`、`eve_build_events`、`eve_build_results` が新たに表示された。読み取り・書き込みの検査は既知の `/noah/benefits` の 404 と小さいリンクで終了 1。接続・依頼の受入 16 項目とスマホ幅の一周、試験用データの後片付けを確認。
- Noah と Eve の画面の余白・字・角を 1 つの段にそろえた（CSS 171 枚。余白 8 段・字 7 段・角 4 段。`DESIGN.md`・`npm run noah:design:check`）。明るい・暗いの両方に共通の色を定義し、読めない字を 431 か所から 0 に（94 の道、サインインなし、`npm run noah:contrast:check`）。仕事の詳細に、動く時計の付いた「頼んだ仕事の 1 行」。空のボード・Ark・Cabin に方舟の板。X の 5 つの投稿の道具の記録は `docs/noah/design-tools-20261227.md`（[作業票410](codex/tasks/410-noah-design-scale.md)、[PR #471](https://github.com/iceiceice999/rock/pull/471)。本番は未公開）。
- 「稼ぐ」の下書きの作り直しが、日付（世界標準時の 0 時＝日本の朝 9 時）をまたぐと失敗する誤りを直した。新しい版でも、生まれた日を変えない（`lib/eve-revenue-cloud.ts`・`scripts/eve-revenue-cycle.mjs`。[PR #471](https://github.com/iceiceice999/rock/pull/471) の検査が 8 時 59 分に動いて見つかった）。
- 定期便: 銀行で送る前に「送る予定」を置く 2 段の形を足した。予定がある人は、受け取り残高への取り込みと、別の運営の表に入らないので、銀行と残高の 2 重・2 人の運営の 2 重が起きない（`lib/noah-teikibin-store.ts`・`lib/noah-akira-lines.ts`・`components/noah-teikibin-send.tsx`、[spec-124](docs/noah/spec-124-teikibin-ledger.md) の 4.10 章と R27〜R29）。migration `0145_noah_teikibin_send_claims`（足すだけ。本番には未適用）。設定 `NOAH_TEIKIBIN`・`NOAH_AKIRA` は閉じたまま（PR #463）。
- 定期便の取り込みの直し: 試験用の帳簿の取り込みが、本物の定期便の行を振込済みにしない。試験用の銀行振込の CSV は、file の名前と全部の行に「試験用。振り込まない」と出し、運営の画面にも「試験用の帳簿」と出す。取り込み済みの人が多い月でも、残りの人まで進み、途中で銀行の印か保留が入った人は、その人だけを飛ばす（`lib/noah-akira-lines.ts`・`lib/noah-akira-payout.ts`・`components/noah-akira-operator.tsx`。PR #463）。
- Cardputer ADV に H で手順を記録し、声・傾き・周囲の動きから提案する試作と、任意の Bluetooth LE 日本語入力を追加。本人用アプリだけを更新し、全領域を照合して起動を確認（`noah-lite`、作業票 301、[PR #470](https://github.com/iceiceice999/rock/pull/470)）。
- Cardputer ADV の U にオフラインの声の合図を追加。日本語の自由な依頼と文章処理の受け口は費用なしの模擬試験まで。配備・端末の鍵発行なし。本人用アプリを更新し、更新範囲外の全バイト一致と起動を確認（`noah-lite`、作業票 301、PR #469）。
- Eve が本人の依頼で Sky300 の候補に出典を添える経路、Noah の継続の未受付と本人交代の照合、仕様年表の利用条件を追加（[作業票409](codex/tasks/409-noah-eve-coverage.md)、[PR #468](https://github.com/iceiceice999/rock/pull/468)。本番は未確認）。
- Cardputer ADV で確認操作・受信結果・Wi-Fi の 4 件を修正。Mac なしで自分用のルール型 Agent を作成・保存・実行できるようにした（`noah-lite`、作業票 301、PR #466。本人用アプリ更新後、実機は起動と G で作成画面まで確認。保存と実行は模擬試験で確認）。
- Eveで工程別に担当モデルを指定し、本人が承認した配布物だけを取得・照合・保存する流れを設計。実装と実機確認は未着手（[設計書](docs/services/eve-device-download.md)・[作業票408](codex/tasks/408-eve-device-download.md)・[PR #467](https://github.com/iceiceice999/rock/pull/467)）。
- avoado.si の次の公開の手順書を作った（[docs/release-20261227.md](docs/release-20261227.md)）。12-25 から 12-27 の朝までの PR 74 本と設計書から、公開の前の確かめ・当てる migration 35 本（0096〜0144。全部「足すだけ」。0145 が入れば 36 本）・順番・公開で変わる事・設定ごとの「開ける前に要る事」・戻し方・公開の後の確かめを集めた。文書だけ。本番には何もしていない。今回の公開は作業票 411（PR #472）の手順で行い、この文書は、変わる事・設定を開ける前に要る事・戻し方・公開の後の確かめ・その次の公開の参照にする（[PR #474](https://github.com/iceiceice999/rock/pull/____)）。
- 記録の総点検: 年表の点 36 個の状態と根拠を、12-25〜12-27 に main に入ったコードと試験に合わせた。作業票の一覧の重なり 3 行を消し、PR の番号を入れ、301 の ✅ を「途中の段」に直した。手順書に、main に入った 0145（PR #463）を入れた。文書だけ（[PR #475](https://github.com/iceiceice999/rock/pull/____)）。
- 公開の手順書（[docs/release-20261227.md](docs/release-20261227.md)）を、作業票 411 が決め直した公開の commit `4464b9dae`（migration 36 本。#463・#464・#473 も入る）に合わせた。文書だけ（PR #476）。
- Noah の同時受付と外部登録の復旧、Eve の型の再利用・本人の試運転・継続の検収を実装（[作業票407](codex/tasks/407-noah-eve-launch.md)、[PR #465](https://github.com/iceiceice999/rock/pull/465)。合成試験。一般提供と本番確認は未了）。
- Hugging Face の検査の結果を取れる口を調べた。版を名指しする公式の口（tree と `paths-info`）はあるが、結果が付いたのは 143 回中 4 回、確かめた Agent の Space では 104 回中 1 回だけだった。安全の門とコードは変えず、事実と 4 つの案を設計書に書いた。おすすめは、門を閉じたまま待つ事。どの案にするかは本人の決定待ち（`docs/spider-guard.md`。PR #462）。
- 12/25〜12/26 に変わった画面を、手元で合わせた後の姿のまま、360・390・1280 px で測り直した。暗い表示で字が読めない所（自分の Agent・組み合わせ例・応援・お金の画面・アキラ決済の帳簿・受け取り箱の「確認する」・保存先を開けない時の知らせなど）と、白い帯・押す所・そろえを直した。外枠に無い色の変数に白い控えを付ける誤りを防ぐ試験 `tests/noah-dark-colors.test.mjs` を足し、測る道具がスマホの幅のはみ出しを見落とす誤りも直した（`components/*.module.css`・`scripts/noah-page-measure.mjs`。本番と実機では未確認。PR #473）。
- mii の端末の Eve（`noah-lite`）: 「10回で止めました」の文が次の別の答えの画面にも出る誤りと、`history.jsonl` を書けない時に読み上げが消える誤りを直した（`eve.py`。書けない時は、声で伝える。画面には、ほかに出す文が無い時だけ。画像の時は声だけ）。作業票 301 の「Mac が無い時の道」は、送る前の依頼 1 件を `mii_cloud` の中に残す場所（`src/inbox_store.h`）と、受け口へ同じ番号で送り・聞き直す部品（`src/intake.h`）まで。本体の画面・Wi-Fi・声を文にする所・端末の鍵にはつないでいない。実機は未確認（PR #461）。
- 続けて任せる: まだ始まっていない実行で DB が 1 回失敗しても、出来事と印を待ちに戻してやり直す（前は、5 分後に「結果が分からない」の知らせになった）。知らせと、出来事を終える文を 1 つのまとまりで書き、知らせだけ・終えるだけになる事と、「取り消した」と知らせた後に動く事を無くした。やめた Agent の頼みは、待ちに戻さない（`lib/noah-standing-engine.ts`・`lib/noah-standing-store.ts`・`tests/noah-standing-start-cut.test.mjs`）。設定 `NOAH_STANDING` は閉じたまま。migration は無い（PR #464）。

## 2026-12-26
- Noah の接続と Eve の継続を同時利用・途中失敗で検査し、先例を照合する道具と設計を追加（[作業票 406](codex/tasks/406-noah-eve-precedents.md)、[PR #457](https://github.com/iceiceice999/rock/pull/457)。本番未検証）。
- 外の会社の公式の決まりを読んで記録した: 「仕事を作る」の Instagram の 5 行は、どれも `unknown` のまま。自動の投稿・自動の返事・AI の表示の 3 行に、頁・読んだ日・引用を入れた（`lib/noah-create-official-rules.ts`）。条件と、守れていない所は設計書に書いた。アカウントの数と作る事は、頁を読めなかった。自動で動く工程は今も 0、設定 `NOAH_CREATE` は閉じたまま（`docs/services/noah-create-influencer.md`）。支援枠の 3 社は、枠が切れた後に自動で有料へ替わる事を、頁の引用つきで書いた（`docs/noah/startup-credits-applications-20261211.md` の 1c 章）。申込は送っていない（[PR #460](https://github.com/iceiceice999/rock/pull/460)）。
- 巡回「Eve model selection and AMC patrol」の 12/26 05:41Z の失敗を調べた。小さいモデルの答えが、出力の上限（32 トークン）で切れ、その回の点検を保留にして「やり直し」と記録した物。直近 100 回で失敗は 2 回だけで、前の 1 回は次の回で通っている。コードは変えていない（run 51904425406）。
- 見張り「Noah availability keep-alive」: 12-17 の夜から落ち続けた原因は、Hugging Face の tree API が `securityFileStatus` を返さなくなった事。安全の門は変えず、結果が無いだけの時は「検査の結果待ち」と理由を分け（`toolkits/spider-guard/huggingface-scan.mjs`）、見張りは失敗と分けて警告にする（`scripts/noah-prod-keepalive.mjs`）。Agent の一覧は「直近の確認で失敗・再確認中」と出す（`components/noah-verified-agents.tsx`）。本番では、公開の後に確かめる（枝 `claude/fix-red-20261226-keepalive`）。
- native の試験 `test_game_sdk_examples` が、たまに時間切れで落ちる原因は、共有の検査機でディスクの待ちが伸び、クライアントの締切（全体で 1 秒）を答えが越える事。答えが遅れた時だけ、製品の約束どおり、同じ鍵で照合し直す形にした。ほかの失敗は、すぐ落ちる。締切と期待は変えていない。試験を 2 つ足した（`systems/rock-star-os/tests/test_game_sdk_examples.py`。枝 `claude/fix-red-20261226-flaky`）。
- 続けて任せる・稼ぐ Agent の小さい直しの 2 回目: 「稼ぐ」の出来事は、知らせを書けた時だけ消す（DB が 1 回失敗しても、黙って消えない）。混雑のやり直しで後ろに回った人にも、1 回の合図で 1 つの番を残す。「また始める」の後に様子を読めない時は、開き直すと分かる 1 行を出す（`lib/noah-standing-engine.ts`・`lib/noah-standing-store.ts`・`components/eve-earn-plan.tsx`）。設定 `NOAH_STANDING`・`EVE_EARN_PHRASE` は閉じたまま（[PR #456](https://github.com/iceiceice999/rock/pull/456)）。
- 見直しで残った小さい直し（稼ぐ Agent・続けて任せる）: 「また始める」で行を開ける文と、出来事を入れる文を、1 つのまとまりにした（押した事が消えない）。「稼ぐ」の出来事が失敗で消える時に、1 日 1 回までの知らせを出す。混雑のやり直しが 3 回目からの人を、待っているほかの人の後ろに並べる。期限で消える分は、1 回の合図に 100 人まで、知らせてから消す。受け付けた後に様子を読めない時は、「止めています」を出さずに読み直す。設定が閉じている時の知らせは、誘わない文にする（`lib/noah-standing-engine.ts`・`lib/noah-standing-store.ts`・`lib/eve-earn-agent.ts`・`components/eve-earn-plan.tsx`）。設定 `EVE_EARN_PHRASE` は閉じたまま（[PR #455](https://github.com/iceiceice999/rock/pull/455)）。
- 見直しで残った小さい直し（ホーム・探して無ければ作る）: 声で話している途中に欄が作り直されても、途中までの言葉で頼まない（`components/noah-wish-home.tsx`）。ランキングは、切り替えられた時だけ「数え終えた」と覚える（`lib/noah-directory-rank.ts`）。順位がまだ無い時の文に、詳細の「つないだ人」とは数え方が違う事を足した。「ほかの画面で作っています」のタブでは、「モデルを繋ぐ」と端末用の試運転が、会話を保存しない（`components/noah-engineering-eve.tsx`）。ホームの直しは設定が無く、main に入った時から変わる（[PR #455](https://github.com/iceiceice999/rock/pull/455)）。

## 2026-12-25
- Agent の手の中心: 応募の送り方（本人が送る・任せる）、委任状の範囲・期限の知らせ・延ばす、ブレーキ（`lib/noah-hands-rule.ts`・`lib/noah-hand-terms.ts`・`lib/noah-hand-gate.ts`）。設定 `NOAH_HANDS` は閉じたまま。migration `0140_noah_hand_applications`（足すだけ。本番には未適用。[PR #454](https://github.com/iceiceice999/rock/pull/454)）。
- 受注の後の手: 返信・納品・入金の読み戻しと着金の照合（`lib/noah-hands-after-service.ts`・`lib/noah-hands-after-store.ts`）。売り場の公式の口がまだ無いので、返信と納品は全部、本人が送る一覧に入る。設定 `NOAH_HANDS`・`NOAH_DOVE`・`NOAH_STANDING` は閉じたまま。migration `0141_noah_hand_after`（足すだけ。本番には未適用。[PR #454](https://github.com/iceiceice999/rock/pull/454)）。
- 応援の上乗せ: 決済の実費を応援に足す（既定は入り。切れる）。返金は応援と上乗せの対で返す（`lib/noah-support-store.ts`・`components/noah-support-line.tsx`）。設定 `NOAH_SUPPORT`・`NOAH_AKIRA` は閉じたまま（[PR #451](https://github.com/iceiceice999/rock/pull/451)）。
- 取り分の見分けと専用 Linux の送金（`lib/sky-package-kind.ts`・`lib/sky-linux-billing.ts`）: 作者への送金は寄港日だけ。main に入った時から、専用 Linux は、取り分 0% の有料の Agent の仕事を受ける時に 409 で断り、Stripe の買い切りは、利用者の Agent と種類が決まらない包みを新しく売らない。請求の設定 `SKY_LINUX_BILLING_ENABLED` は閉じたまま（[PR #451](https://github.com/iceiceice999/rock/pull/451)）。
- 工程ごとのモデル: Web の Eve の設計案に、手順ごとの仕事の種類・モデル・理由と、使った計算の目安を出す（`lib/eve-engine-router.ts`・`components/eve-design-engines.tsx`）。この表示は設定の後ろに無い。棚から選ぶ `EVE_SHELF_SELECT`・`EVE_SHELF_SPONSOR` は閉じたまま（[PR #451](https://github.com/iceiceice999/rock/pull/451)）。
- 探して無ければ作る: Noah の検索で無い時に、Eve の 1 回押しで作って試す流れと「もう一度試す」（`lib/eve-one-tap.ts`・`lib/eve-trial-retry.ts`）。2 つの画面で押しても Agent は 1 つ。設定 `EVE_MAKE_ONE_TAP`・`EVE_MAKE_READY` は閉じたまま（[PR #451](https://github.com/iceiceice999/rock/pull/451)）。
- Agent 詳細の並び: 「何がどこに届くか」・質の言葉・一番下の「つなぐ」（`components/noah-detail-delivery.tsx`・`components/noah-detail-top.tsx`）。設定は無く、main に入った時から全員の表示が変わる（[PR #451](https://github.com/iceiceice999/rock/pull/451)）。
- 稼ぐ Agent: 「稼ぎたい」の一言で動く Agent を 1 人に 1 つ。止めた物を、一言や送り直しで開けない（`lib/eve-earn-agent.ts`・`lib/eve-earn-server.ts`）。設定 `EVE_EARN_PHRASE` は閉じたまま。migration `0142_noah_standing_purpose`（足すだけ。本番には未適用。[PR #453](https://github.com/iceiceice999/rock/pull/453)）。
- ホーム: 並びに「ランキング」を足し、一覧より上を 3 つにした（`lib/noah-directory-rank.ts`・`components/noah-pin-home.tsx`）。設定は無く、main に入った時から変わる。migration `0143_noah_rank_counts`（足すだけ。本番には未適用）を当てるまで、ランキングは順位なしの id の順（[PR #453](https://github.com/iceiceice999/rock/pull/453)）。
- 定期便の「送った」の印と、戻ってきた振込の記録（`lib/noah-teikibin-store.ts`・`components/noah-teikibin-send.tsx`）。main に入った時から、運営の口は `akira:` で始まる振込の番号を、全角・大文字でも断る。設定 `NOAH_TEIKIBIN` は閉じたまま。migration `0144_noah_teikibin_sent`（足すだけ。本番には未適用。[PR #453](https://github.com/iceiceice999/rock/pull/453)）。
- 止まっていた PR #437（端末で自分用 Agent を作る・許可に答える）と #383（話した人を声で見分ける）を、続けて直す・途中経過・止める（PR #435）と合わせた（`noah-lite/eve.py`・`eve-code.mjs`・`agent.mjs`・`last_result.py`・`src/panel.h`）。Agent の保存を始めた後の Del では「止めました」と出さない。「続きから直して」で開くのは話した人の成果だけで、ゲストの成果の番号は残さない。実機では未確認（枝 `claude/integrate-7-20261225`）。
- 本人の答え（2026-12-25 17:25）を実装（[設計して渡す Eve](docs/noah/eve-design-and-handoff-20261225.md) の 5.4・5.5・7.1・7.2・10 章）。[作業票386](codex/tasks/386-eve-send-guards-and-rewrite.md): Codex へ 1 日に送る文字の上限、返事が無かった後の 10 分の休み、本人の情報らしい文字がある時の確認、端末で続けた担当を書き直す `node scripts/eve-amc.mjs rewrite`。[作業票381](codex/tasks/381-eve-search-places.md): 調べ物で読む場所を、同じ運営者の 4 つから本人が選ぶ。[作業票382](codex/tasks/382-eve-picture-work.md): 絵の仕事（指示文は文章の席、絵はこの端末の中の絵の口）。どれも、[決まりのファイル](docs/services/eve-rules.md)に書かなければ、今までどおり（返事が無かった後の休みだけは、いつも効く）。おすすめの決まり `examples/eve-agent-engineering/EVE.recommended.md` を追加。本物の Mac・Codex・絵のモデルでは、まだ確かめていない。作業票 383（mii の頼みを Mac が受ける）・384（本物の Mac の絵の口）・385（読む場所の第 2 の組。発案）を追加（[PR #441](https://github.com/iceiceice999/rock/pull/441)）。
- SNS へ外に出る物（コメントの返事・DM・予約投稿・「仕事を作る」のインスタの口）を、任せ方の 1 つの門（`lib/noah-sns-trust.ts` の `noahSnsGate`）だけに通した。許可は 1 回だけ使い、結果が分からない時は送り直さない。門を通らない送りを足すと `tests/noah-sns-gate.test.mjs` が落ちる。`NOAH_TRUST` が閉じている間は、任せ方を読まない（枝 `claude/integrate-5-sns-20261225`）。
- SNS の予約投稿のコードを足した（`lib/noah-sns-posts.ts`・migration `0126_noah_sns_posts`。足すだけ。本番には未適用。画面は `components/noah-sns.tsx` の中）。設定 `NOAH_SNS_POSTS` は既定で閉。投稿の口を公式の文書で確かめた SNS はまだ 0 個で、どの SNS でも押す所を出さず、理由を 1 行で出す（枝 `claude/integrate-5-sns-20261225`）。
- SNS の一斉の返事: 1 日の上限と、相手の会社の「多すぎる」に当たった返事を、消さずに待たせて順に返す（7 日まで。候補）。止めた後・直した後・外してつなぎ直した後は、待っていた分を送らない。これは設定と関係なく効く。モデルの文と自分用 Agent の文は、AI の結び付けと `NOAH_CLOUD_MODE=free` の両方がある時だけ（`lib/noah-sns-engine.ts`・`lib/noah-sns-model.ts`・`lib/noah-sns-agent.ts`。枝 `claude/integrate-5-sns-20261225`）。
- SNS の画面: 一言から、言った SNS の下書きが埋まって開く。Eve の下書きは検査して同じ画面へ戻す。札に、使えない理由の 1 行・代わりの道・4 つの段・使える数を出し、「準備中」だけの札を無くした（`lib/noah-sns-wish.ts`・`lib/noah-sns-stages.ts`・`lib/noah-sns-adapters.ts`。枝 `claude/integrate-5-sns-20261225`）。
- 受け取り箱: 共有した物が、押さずに「今日の分」へ入り、種類ごとの形で出る（`lib/noah-clip-kinds.ts`・`components/noah-clip-menu.tsx`）。共有の受け口は `Idempotency-Key` で送り直しを 1 件に保つ。iPhone の拡張は画像と文も渡す（build 未確認。`toolkits/noah-ios-autofill`。枝 `claude/integrate-5-sns-20261225`）。
- Slack の同じ投稿への二重の返事と、つなぎ直した後に送信が止まったままになる誤りを直した（`lib/noah-sns-slack.ts`・`lib/noah-sns-store.ts`。枝 `claude/integrate-5-sns-20261225`）。
- SNS の審査の申請の束（足りない物 33 件。未申請）を運営の画面に出し、本物での確かめの記録の表（全部 未実施）と、Canva・Pinterest との見比べの記録（Noah だけ実測）を書いた。画面の検査が、押しても動かない所を数える（`lib/noah-sns-application.ts`・`docs/noah/sns-setup.md`・`scripts/noah-page-measure.mjs`。枝 `claude/integrate-5-sns-20261225`）。
- 遺伝子・系統（G16）: 公開（審査への提出）と同じ取引で、親子の行 `noah_agent_parents` を書く。書けない時は公開も成立しない。2 つの Agent を合わせて設計を 1 つ生む操作（`NOAH_GENE_MERGE` は閉。ほかの作者の Agent は、作者が印を入れた物だけ）と、生まれの記録の台帳（`NOAH_AGENT_BIRTHS` は閉）を足した。家系図で全部の版を開ける。親が 16 を超えたら理由つきで断る。分ける割合と代の数は `lib/noah-akira-config.ts` にまとめた（数は同じ）。migration 0122〜0125 は本番に未適用
- avokado の入口ページの下書き（G14）を `design/avokado-entrance/` に置いた。箱 24 個・部品 293 個を、番号で 1 個ずつ替えられる。手本との照合と、本人の確かめが残っていて、公開ページには出していない（[作業票 390](codex/tasks/390-avokado-entrance.md)）
- [Agent のカードと紹介リンク](docs/noah/agent-card-and-referral-20261225.md)を追加（設計。案を含む。実装はまだ無い）。X などに貼ると出る Agent ごとのカード（困りごとの 1 行・動き方の図・名前・成果までの棒・「接続」の印。型 4 つの見本は実物）、言葉の 3 段、紹介リンク（選んだ時だけ番号を足す・来た本人が登録する・PR の表示）、お礼の 2 つの層、公式の X アカウント、インスタ用の縦の絵。見本と描いたコードは `docs/noah/assets/agent-card-20261225/`。書式は [docs/services/noah-agent-card.md](docs/services/noah-agent-card.md)。作業票 400〜405（発案）。設定は全部閉。PR は本文で。
- PR #435 の見直しで直した物: 「決まるまで本番に当てない」表 `noah_create`（0119）を、公開の時に当たる並びから外して `drizzle-pending/` に置いた。毎分の合図は、予定か通知の段が落ちた時に、呼ぶ側が失敗と出す（`services/noah-automation-wake`。配備は未）。みんなの表が閉じている間、困りごとの記録の文から「先に出ます」を外した
- native の検査（`source-tests`・`partitions`）が、2026-12-07 の後、main でも落ちていた原因は、90 日の試験の見本の期限切れ。本物の時計を使う試験だけ、見本を今の日付で署名し直す形にした。製品のコードと、期限・署名の確かめは変えていない
- 携帯のブラウザーの中で小さい LLM を動かして測る試し（`toolkits/noah-llm-trial/`）と、続きから再開・照合する取り込みを足した。遅い携帯では理由を出し、クラウドへは本人が選んだ時だけ送る。通信の無い間に外へ送る物をためる箱の芯・同時に動かす数の上限（候補）・ほかの人の端末に計算を頼む芯（`EVE_PEER_COMPUTE` は既定で閉）を足した。本物のモデルと実機の測定は未実施で、本物の送り手にはつないでいない（W-eve-local-llm-1・2・4・6）。PR は枝 `claude/integrate-3-20261225`。
- 「仕事を作る」の最初の 1 種類（AI のインフルエンサー）の[設計書](docs/services/noah-create-influencer.md)と、出す前の 5 つの検査・1 周の芯・全自動の返事・着金の照合・公式の決まりの表・また作る芯・ホームのボタンのコードを足した（`lib/noah-create*.ts`・migration `noah_create`。本番には未適用）。`NOAH_CREATE` は閉じたまま。公式の決まりは 5 行とも未確認で、その間は自動の投稿と返事が動かない。試験は偽の口だけで、本物へは 1 件も送っていない（W-noah-job-create-1〜7）。PR は枝 `claude/integrate-3-20261225`。
- 作業のコマ（漫画）を、クラウドの仕事・続けて任せる仕事・1 回の依頼・成果と活動記録と仕事の一覧へ広げた。場面の小道具 9 つ・頭と目と持ち物・成果の看板・押すと 5 秒の動き・押した直後の「始めた」の 1 コマ・動きの保存（端末の中だけ）・ホームの終わりの 1 枚とその設定を足した。値段は付けない。画面の外の通知に絵を付ける事は保留。実際の画面の幅と実機では未確認（`components/noah-work-panels.tsx`・`lib/noah-work-panels.ts`・`lib/noah-panel-export.ts`・`lib/noah-panel-notice.ts`。W-eve-work-panels-1〜10）。PR は枝 `claude/integrate-3-20261225`。
- 分身: 取り込みを、待ちに合わせて 1 回 5〜50 件（候補）・本人ごとに 1 件ずつ・期限つきの印で二重に取らない形にした。モデルの 1 日の枠（全員で 50 回。候補）を足し、切れた時は本人に聞く。本人が押せば初めから開けられる仮の OK（作業と順番だけ・同時に 1 件・取り消し 1 回で割合の道に戻る）を足した。発言の辞書を正本にし、言葉の行に辞書の番号を持たせた。一番新しい言葉の日付を返事と画面に出す。取り消しが時間切れに負ける誤りを直した。続けてつなぐ形は保留（`lib/noah-bunshin-*.ts`・`scripts/noah-bunshin-from-precedents.mjs`・migration `noah_bunshin_scale`。本番には未適用。`NOAH_BUNSHIN` などは閉じたまま。W-noah-proxy-2〜8）。PR は枝 `claude/integrate-3-20261225`。
- Agent を作る画面の見本 3 つを、3 つの幅・トラと Eve の見比べ付きで 1 枚に並べた（`design/references/components/eve-create-compare.html`）。製品の画面の型とトラは、選ばれるまで変えない（[作業票 371](codex/tasks/371-eve-create-screen.md)）。Eve から開くモデルの窓で、同じ名前を 2 回出さない。相談の画面の「履歴と設定」に、制作室の開き方への 1 行を足した。1280 px の一覧と窓は、画面では未確認（W-eve-character-1〜4、W-eve-create-screen-1〜5、W-eve-use-more-5）。PR は枝 `claude/integrate-3-20261225`。
- AMC の巡回に、切れた文書リンクと使っていない import の自動の直しを足した。PR にして、別の担当の検収と全部の検査の後に入れる。`AMC_AUTO_REPAIR` は閉。閉の間は、型の注釈の直しも人の選択待ちに入る。クラウドでは 1 回も動かしていない（W-noah-standing-7）。PR は枝 `claude/integrate-3-20261225`。
- 続けて任せる: 閉じても続く人を順番で飛ばさない。始める数と受け取る数を、待ちの数と時間の上限に合わせる。大きい目標（1 文）と、知らせの続きを足した。30 日開かなくても止めず、知らせを月 1 回のまとめにする（「見ない時は止めて」を選んだ人だけ止まる）。最初の入金の前の試しの人も、閉じても続く。新しい事が無い回は鳴らさない。migration `noah_standing_turns`・`noah_standing_digest`（本番には未適用）。`NOAH_STANDING` は閉じたまま（W-noah-standing-1〜4・6・9・10）。PR は枝 `claude/integrate-3-20261225`。
- Agent を公開する画面で、実費と、その Agent に合う稼ぎ方の案 1 つ（理由つき。値段は候補）が初めから入るようにした。公開は、今までどおり作った人が押す。本番では未確認（`components/noah-publication-form.tsx`。W-noah-data-commons-12）。PR は枝 `claude/integrate-3-20261225`。
- 集めたデータを無料で見せる仕組みのコードを足した。困りごとの台帳を D1 へ移す migration `noah_pain_records`（表 2 つ。本番には未適用）、公開への同意・取り消し・自分の記録の消去、同意のある記録だけを 3 人以上（候補）の行で返す入口、「こう使えます」の計算、需要の地図の「みんなの困りごと」、Eve で作る前に引く流れ、詳細の「この Agent のデータ」、Eye の「データ」の欄。表を丸ごと保存するボタンは無い。案内の中身は 0 件。`NOAH_OPEN_DATA` は既定で閉（W-noah-data-commons-1〜7・9〜11・13、W-noah-eye-7）。PR は枝 `claude/integrate-3-20261225`。
- Noah の Agent「手放す物を見分ける」（PR #353。#329 を含む）のコードを取り込み、決まりに合わせて直した。重複や大きさだけでは候補にしない。契約・税金・医療・身分証・鍵・開発中のフォルダ・最近開いた物・ほかの人の物は、AI に見せる前に落とす。消さずに候補フォルダへ移し、移す前に記録を書き、1 件でも全部でも戻せる。Google ドライブは、許可の入口が無いので一覧に出すだけ。文字の無い写真と PDF は、Mac の OS の読み取りを使う。`NOAH_LETTING_GO_ENABLED` は既定で閉。Mac・本物の AI・Google では 1 回も動かしていない（`toolkits/noah-letting-go/`。W-noah-letting-go-1〜7・9）。PR は枝 `claude/integrate-3-20261225`。
- eSIM の画面: 本人の鍵の段（`ESIM_OWNER_KEY_ENABLED`）・会員の鍵の欄（`ESIM_MEMBER_KEY_ENABLED`）・解約の欄（`ESIM_CANCELLATION_ENABLED`）のコードを足した。3 つとも既定で閉。migration `noah_owner_key_wraps`・`esim_cancellations`（本番には未適用）。プランの一覧のデータ量の言い切りの文を消し、提供条件へのリンクに替えた。「学ぶ」のページの一番下に、会社の説明の 1 行を足した（W-esim-design-3・8・10・12・13、W-company-role-1）。PR は枝 `claude/integrate-3-20261225`。
- eSIM の設計を進めた。端末の通信を行き先の表（`destinations.h`）に通す。設計書に、利用開始が会員登録を兼ねる事・端末が配る Wi-Fi・会社に残る物・回線は借りる事を足し、現物の鍵と招待状の設計（`docs/esim/key-invitation.md`）を書いた。回線の照合器は、本番の経路につないでいない。実回線・実物の鍵・本番では未確認。契約・購入・問い合わせはしていない（W-esim-design-1〜9・11）。PR は枝 `claude/integrate-3-20261225`。
- 人の負から合う Agent を割り出し、無ければ Eve が作って届ける輪のコードをつないだ（`lib/eve-need-builder.ts`・毎分の合図・ホームの同じ箱・確かめた型を 2 人目から作らずに使う棚・Eye の運転の 7 つの数・稼ぎたいの入口）。録音の文字の受け取り側は、まだどの画面にも置いていない。migration `eve_need_builds`（本番には未適用）。`EVE_NEED_BUILDER` は閉じたまま。本物のクラウドでは動かしていない（W-eve-need-resolution-1〜9）。PR は枝 `claude/integrate-3-20261225`。
- 作業票 301 に「Mac が無い時の道」を初めから入れる形で書き、作業票 302 に箱の中身の一覧と試験を足した。文書と試験だけで、実装は未着手（W-mii-hardware-3）。PR は枝 `claude/integrate-3-20261225`。
- Mac の Eve が、コードを隔離した場所で試して直せるようにした（`scripts/eve-code-sandbox.mjs`。本物のコンテナとモデルでは未確認）。Mac が無い時の受け口 `/api/eve/device-intake` を足した（`EVE_DEVICE_INTAKE` は既定で閉。端末にはまだつないでいない）。作業票 320 に、実機の確かめ 8 項目の欄を足した（全部、未確認）（W-eve-on-device-3・5・7）。PR は枝 `claude/integrate-3-20261225`。
- 外の権利元のキャラクターは、許諾の番号と期限が無いと試験で落ちる。権利の関係図と問い合わせの下書き（未送信）を `docs/noah/drafts/favorite-character-agent-20261211.md` に、払い出しの形（作らない）を `docs/services/noah-characters.md` に書いた。Noah のロゴの案 3 つ（`design/noah-logo-proposals/`）と、シルバの物語の案 3 つを置いた。今のロゴと画面は変えていない（W-noah-character-6〜8・10・12）。PR は枝 `claude/integrate-3-20261225`。
- キャラクター: 着せた姿が、相棒・ホーム・詳細・家系図・登録の画面に出る。Agent にも着せられる。しまう・戻す。券は番号ごとに 1 回だけ届く。その日の最初にホームを開くと、ピースを 1 回だけ自動で引く。引くボタンの前に、出る割合の 1 行を出す。歩く絵は 1 体分だけで、ホームの見た目はまだ変わらない。migration `noah_character_stored`（列 1 つ。本番には未適用）。`NOAH_CHARACTERS` は閉じたまま。eSIM を始めた時の券は `NOAH_CHARACTER_ESIM_TICKET`（既定は閉）（W-noah-character-1〜5・13）。PR は枝 `claude/integrate-3-20261225`。
- 端末の LLM を測る道具と公開の問い 200 本を足した（`toolkits/noah-llm-lot-bench/`。測定は 0 件）。作業票 185 を、審査者だけの口で台帳を読む形に直した（W-noah-compute-pool-1・2・7・8）。PR は枝 `claude/integrate-3-20261225`。
- 収益 Agent の計算は、本人の端末・みんなの端末・クラウドの順に場所を選び、選んだ場所と使えない理由を 1 語で残す。クラウドの分は、本人のニューロンから 1 件 1 回だけ引く（`EVE_REVENUE_NEURONS` は既定で閉）。本人の端末へ仕事を渡す道はまだ無く、今は「未接続」になる（`lib/noah-own-device-first.ts`・`lib/noah-compute-neurons.ts`。W-noah-compute-pool-5・9）。PR は枝 `claude/integrate-3-20261225`。
- みんなの計算: 共有を、端末のトークンだけで続ける形にした。スマホで許してパソコンを登録できる。止めた端末は、本人が同意し直すまで登録しない（仮の決め）。速い便を押せるのは eSIM の人だけで、枠が足りない時は「ふつうの速さで進める」を出す。鍵らしい文字を含む依頼を断る（全部は見つけられない）。参加と依頼に eSIM が要る理由を画面に出す。実機と画面の幅での確かめは、まだ（W-noah-compute-pool-3・4・6・10）。PR は枝 `claude/integrate-3-20261225`。
- Eve の学習の入口の続き: 仕事の記録の印（`lib/eve-learning-work.ts`）、Spider の個人の情報を消す検査（`toolkits/spider-guard/personal-text.mjs`。式で見つけられない氏名は残る）、定期の合図からの判定、置き場・取り消しの片付け・束、研究機関の記録だけに当てる 9 つ目の条件、返しの約束が無い事の試験を足した。`EVE_LEARNING_GATE` は閉じたまま。開けても、学習に入る記録は今も 0 件（W-eve-own-llm-data-1〜7）。PR は枝 `claude/integrate-3-20261225`。
- リンクのページ（`/u/<名前>`）: ほかのページのリンクの並びをまとめて貼ると、同じ順の下書きができる（公開を押すまで出ない）。Agent が 0 の時は、足す候補を本人の物から出す。無料の Agent には、お金は入らないと出す。運営の画面に、作られた・外から開かれた・Agent が使われたページの数を週ごとに出す。リンクから来た印は、別の Agent へ移ったら使わない（仮の決め）。本番では未確認（`lib/noah-link-paste.ts`・`lib/noah-link-agents.ts`・`lib/noah-link-market.ts`。W-eve-link-page-1・4・6〜8）。PR は枝 `claude/integrate-3-20261225`。
- Eve が Agent を作り終え、Jev が最初に判定できた 1 回だけ、成績と名義の台帳に 1 行ずつ残す（migration `eve_build_results`。本番には未適用。`EVE_BUILD_RESULTS` は既定で閉）。自分用 Agent の詳細で、持ち主が名義と成績を 1 つの JSON で受け取れる（1 人 1 日 10 回。候補）。活動記録の「会社」に、法律上の会社ではない事の 1 行を足した。画面の見た目は未確認（W-company-role-4・5・7）。PR は枝 `claude/integrate-3-20261225`。
- 2026-12-11 の決定より前の会社の説明を理由にしていた設計書 4 か所を、今の決まり（R-company-role-01）の文に替えた。会社の説明がその文だけである事を `tests/company-role-copy.test.mjs` が見張る（W-company-role-2・3・8）。PR は枝 `claude/integrate-3-20261225`。
- アキラ決済の決済の会社を差し替えられる形にした（請求・預かり・渡す・返す・結果の受け取りを `lib/noah-akira-provider.ts` の型の後ろに置き、Stripe は 1 つの実装として残した）。書けなかった不審請求の知らせは 503 で送り直させる。通貨の印が無い額を円と読まない。realm `live` では Stripe の実装を作らない（仮の決め）。決済の会社との契約は無く、設定は閉じたまま（W-noah-payments-2）。PR は枝 `claude/integrate-3-20261225`。
- お金の画面で、会社の取り分が 0% の売上の全部に、決済の会社の実費の 1 行が出るようにした。環境変数が無い時に、本物のお金を動かす入口が全部閉じている事を試験で見る（`components/noah-akira-money.tsx`・`tests/noah-payments-acceptance.test.mjs`。設定は閉じたまま。W-noah-payments-6）。PR は枝 `claude/integrate-3-20261225`。
- 決済: 決済の会社を比べる表（候補 5 社。「長く組めるか」の項目つき。中身は未確認）を `docs/noah/akira-payment-design.md` の 19 章に足した。名義の代金を「預かってから渡す」に直す[作業票 374](codex/tasks/374-akira-title-custody.md)を足した。公益の基金は、団体の候補の表（中身は未確認）と専門家への問いの文書だけで、コードは無い（W-noah-payments-1・3・5）。PR は枝 `claude/integrate-3-20261225`。
- 応援した人に、作った人が選ぶ 2 つ（要望を 1 月 1 件（候補）・名前）が開く仕組みを足した。返金・取り消し・負けた争いで外れる。応援の合計は、返金の後も台帳と合う。応援の額で使える範囲は変えない（`lib/noah-supporter-store.ts`・`lib/noah-support-store.ts`・migration `noah_supporters`。本番には未適用。`NOAH_SUPPORT` は閉じたまま。W-company-capital-4・5）。PR は枝 `claude/integrate-3-20261225`。
- 再投資の報告に、再投資に使った割合と前の月の割合を、個人と会社で別々に出すようにした。数えるのは、支払い済みの設備・開発・作った人の分だけ。給与は数えない（仮の決め）。目標の数字は置かない。お金は動かさない（`scripts/eve-reinvestment.mjs`・`docs/services/eve-reinvestment.md`。W-company-capital-1〜3）。PR は枝 `claude/integrate-3-20261225`。
- 支援枠の申込の文書（`docs/noah/startup-credits-applications-20261211.md`）を、12/25 に 1 回見た条件に直した。決まっていない会社の事実はかっこに入れ、申込 1 つごとの許可の日を記録の表に足した。申込は、まだ送っていない（W-company-credits-1〜3）。PR は枝 `claude/integrate-3-20261225`。
- 会社の支援枠（Cloudflare・AWS・Azure）の残りと期限を、運営の利用状況の画面に出すコードを足した（`lib/noah-company-credits.ts`・`app/api/noah/usage/route.ts`・`components/noah-usage-dashboard.tsx`）。数は運営が設定に手で書く。外の会社へは、つながない。`NOAH_COMPANY_CREDITS` は空のままで、何も出ない。切れた時に有料へ替わらない設定の確かめは、3 社とも未確認（W-company-credits-4）。PR は枝 `claude/integrate-3-20261225`。
- 公的な機関への協力の手順を文書にした。決まっていない所があるので、提供の手続きは始めない。生体の値の列と、提供の入口・表が 0 件である事を試験で見る（`docs/structure/03-esim.md` 9.1・`tests/noah-watch-line.test.mjs`。文書と試験だけ。W-noah-safety-watch-6・8）。PR は枝 `claude/integrate-3-20261225`。
- NöahのChrome拡張に、ココナラの個人出品者情報の入力と今回限りの初回登録を追加。専用Chromeでは対話時に導入済みの拡張を許可する（[作業票157](codex/tasks/157-noah-autofill-everywhere.md)、[PR #444](https://github.com/iceiceice999/rock/pull/444)）。
- [稼ぐボタンの作業票 380](codex/tasks/380-publish-all-and-earn-button-live.md)で「任せる事の紙」の読み取りを追加。運転と本番公開は保留（PR #446）。
- [作業票302](codex/tasks/302-mii-box-and-agent-only-network.md)。Cardputer ADV の[箱と最初の 3 分・回線の部品の調べ・見せる 3 場面](docs/mii/cardputer-box-and-network.md)と、端末の通信の行き先を Eve と Noah の受け口だけにする案を文書にした。部品の購入と回線の申込みは本人。実機・実回線は未実施（PR #438）。
- [作業票301](codex/tasks/301-mii-make-and-approve.md)。Cardputer ADV を Mac につないだ形で、話した言葉から自分用 Agent を 1 体作り、任せ方の待ちに端末の Enter・Del で答える（`noah-lite/agent.mjs`・`approvals.py`・`src/panel.h`）。画面に入りきらない待ちは端末に出さず Noah の画面に残す。答えが届かなかった時は、もう一度たずねる。ファームはビルドまで確認。実機未確認（PR #437）。
- [応募の採点](docs/services/noah-proposal-scoring.md)を、Dove のサーバーの流れにつないだ（作業票 361。`lib/noah-proposal-scoring-run.ts`・`-store.ts`・`-server.ts`、実行器の `proposal-draft`・`proposal-judge`、`drizzle/0121_noah_proposal_scoring.sql`、画面の選ぶ所と結果のボタン。試験 25 件）。`NOAH_DOVE`・`NOAH_DOVE_SCORING` は閉じたまま。migration は本番に未適用、実行器は未配備（PR #439）。
- Noah の Agent「手放す物を見分ける」（PR #329 の全部と、作業票 278 の記録）を最新 main に合わせた（作業票 347、[PR #353](https://github.com/iceiceice999/rock/pull/353)）。年表・地図・接続の配布 ZIP は作り直し、main にすでにある詳細の余白と二重にならないよう、足す css はパンくずの所だけにした。ホームと検索からの入口は未設置。Mac の受入は未実施。
- [設計して渡す Eve](docs/noah/eve-design-and-handoff-20261225.md)を追加（2026-12-25 の音声メモ「イブの設計の仕方と、それをどういうふうに渡すのか」。録音の控えは `2026-12-25-1550`）。[決まりのファイル](docs/services/eve-rules.md)（EVE.md。役割表、Mac の「Codexに渡す」の確認の要否と 1 日の上限、止まった時に続けるか）と、外のモデルへ送る前の確かめを実装（[作業票377](codex/tasks/377-eve-rules-and-ready-check.md)。`lib/eve-rules.ts`・`scripts/eve-rules.mjs`・`lib/eve-handoff.ts`・`scripts/eve-operation.mjs`・`scripts/eve-crew.mjs`・`scripts/eve-mac.mjs`・`scripts/eve-amc.mjs`）。この端末がネットにつながっていない時、Codex のログインを確かめられない時、Mac の確認の窓に答えが無い時は、送らずに端末内の通常版で続け、理由を 1 行で残す。断られた工程と、理由の分からない失敗を、別のモデルへ回さない決めは変えていない。決まりのファイルを置かなければ、変わるのはこの 3 つの時の動きだけ。本物の Mac・Codex・確認の窓では、まだ確かめていない（[作業票379](codex/tasks/379-eve-ready-check-on-mac.md)）。決まりのファイルは手（操作）の許可を持たず、同じ録音から出た委任状（作業票 369）・自動の振り分け（作業票 370）と、持つ物を分けた（設計書 2.1）。[作業票378](codex/tasks/378-eve-mac-team.md)（Mac の画面から設計書を担当に分けて渡す。発案）を追加（PR #436）。
- [エンジンの振り分け](docs/noah/engine-router-design-20261219.md)を実装（作業票 370）。工程ごとに一番合う・安いエンジンを当てる純粋関数（`lib/eve-engine-router.ts`・`data/eve/step-profiles.json`・`app/api/eve/route-plan/route.ts`。試験 12 件）。断る仕組みを弱めたモデルは自動で選ばない。断られた工程は held: content-review にして本人を待つ。
- [無検閲のモデルを、携帯だけの人まで](docs/noah/unfiltered-phone-20261225.md)を追加（設計。案を含む）。今ある物と足りない物、モデルを動かす場所、今日の候補、新着モデルの見張り、同意・年齢・止める物、作る順。作業票 365〜368。
- [稼ぐボタン](docs/noah/earn-button-20261225.md)を追加（設計。案を含む）。最初の 1 回の同意だけで始める形、売り場ごとの送り方、登録の自動化、携帯だけの人、Jev とお金の今の状態。作業票 369。
- [新着モデルの見張り](docs/services/eve-model-watch.md)を追加。公式の口とフィードだけで、断る仕組みを弱めたモデルと通常のモデルの候補の表を作る（`lib/eve-model-watch.ts`・`scripts/eve-model-watch.mjs`・`data/eve-model-watch-sources.json`。試験 28 件）。モデルの重みは取らない。選ばない。作業票 365。
- 作業票を 5 枚追加（発案・設計）。[366 手元の席](codex/tasks/366-eve-local-seat.md)・[367 止める物の検査](codex/tasks/367-unfiltered-stop-check.md)・[368 携帯で動かす](codex/tasks/368-eve-phone-local-model.md)・[369 稼ぐボタン](codex/tasks/369-eve-earn-button.md)・[370 エンジンの振り分けの実装](codex/tasks/370-eve-engine-router.md)。
- [会社として動く Eve](docs/noah/eve-company-roles-20261225.md)を追加。会社の 18 の役（`data/amc/company-roles.json`）を、役割表の席・コード・Jev・本人のどれが持つかの表にした（表は案で、本人の確認待ち）。作業票 362・363（広報の手。発案）・364（会社の役を席に対応させる。発案）を追加。作業票 362 の[設計の席を比べる道具](docs/services/eve-language.md#crew-trial)を実装（`lib/eve-design-trial.ts`・`scripts/eve-design-trial.mjs`・`tests/eve-design-trial.test.mjs`。試験 15 件。Mac の本物のモデルでの確かめは、まだ）（[PR #428](https://github.com/iceiceice999/rock/pull/428)）。

## 2026-12-13
- 音声メモ（mii で犯人の位置を見つける仕組み〔検討中〕・製品の裏を見せる管理者画面・遊びながら論文からデータを集める・分野ごとの予算）を整理した下書き `docs/noah/drafts/mii-police-location-and-visual-collection-20261213.md` を足し、`docs/noah/README.md` に1行書いた（PR は本文の末尾）。決定ではない。本人への質問13件は未回答。
## 2026-12-19
- 録音の本文を保持せず、話題の行き先を検査する控えを追加。
- [話した人の見分け](docs/services/eve-who-spoke.md)を Cardputer と Mac の Eve に追加。登録した家族のうち話した人の保存先・直前の成果・履歴へ振り分け、迷ったら名前に「？」を付けて聞き返す。承認・支払・署名には使わない。合成の特徴と模擬 USB の試験 23 本。実機の 2 人の試験は未実施（PR 本文）。
- [エンジンの振り分けの設計書](docs/noah/engine-router-design-20261219.md)を追加。1 つの作りを工程に分け、工程ごとに一番合うエンジンを当てる層の設計（既存の棚・eve-swarm・AMC・task 309 を束ねる）。中身を断られた工程を無検閲へ自動で回さない線を保つ。設計書のみ、コード変更なし。実装は Codex／Opus。
## 2026-12-25
- リンクのページ（`/u/<名前>`）から来て Agent が使われた数を、ページの持ち主が見られるようにした（R-eve-link-page-02、作業票 233）。最初の依頼が受け付けられた時に、依頼 1 件につき 1 回だけ数える（仮の決め）。使った人を特定する物は残さない。`lib/noah-link-via.ts`・`lib/noah-link-use.ts`・migration `0107_noah_link_page_uses`（本番には未適用）。設定 `NOAH_LINK_USE_STATS` は閉じたまま（枝 `claude/integrate-split-2`）。
- 稼ぎ方の事例集（12/12 に受け取った資料）を今の一覧と比べ、受注の技能 3 つ（写真の加工・BGM・合成の声のナレーション）を、決まりを読めた売り場（ココナラ）だけに足した（設計図 566 → 569）。決まりが未確認の売り場には出さない。公式の頁の引用文の読み直しは、まだ（`lib/noah-business.ts`・`docs/noah/spec-122-business-blueprints.md` 14 章。W-noah-side-hustle-1〜3）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- `npm run sky:check` が「ToolKit がありません: eve-cooling」で落ちていたのを直した（`docs/structure/04-eve-noa-amc-sky.md` に `toolkits/eve-cooling/` の説明を足した）（枝 `claude/integrate-split-2`）。
- 詐欺チェック: 同時に来た連絡を落とさない（読み直して 3 回までやり直す。候補）。通知を出せなかった時は、送った側に電話を勧める。仕事の画面に「怪しい連絡が来た」の入口を足した。見守りは設計書だけ（`lib/noah-scam-guard-api.ts`・`lib/noah-push.ts`・`docs/noah/memo-20261222-design.md` 9.4。実際の携帯 2 台では未確認。W-noah-safety-watch-2〜7）（枝 `claude/integrate-split-2`）。
- RockstarOS の受入試験（作業票 306）に、結果を一件一行で書く表と、仮想機の合格を実機の合格と書くと落ちる検査を足した。仮想機の障害試験は未実施（W-misc-2）。作業票 315 に残りの確かめ 4 つを別々の行で書いた（W-misc-3）（枝 `claude/integrate-split-2`）。
- Sky300 で、API・商用利用・自動操作の 3 つが全部「使える」と確かめられた行だけを、操作として呼べる形にし、試験で見る。未確認の 154 件は残り。クラウド側の検索は、ここでは作っていない（W-misc-6）。物質への移行の数値実験で、公開の測定データを 1 つ試した。保持の値が無いので入口は断る。実物の物質では未検証（W-misc-7）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Noah の奥の入口（`/noah/deep`）: 自分の文を書く（資料が無くても出せる。選んだ資料の出どころを付けられる）・自分の場所を足す・受け取り箱からの「奥を見る」・6 つの言語・調べれば済む困りごとの出口を足し、session の API が落ちても開くようにした。Eve の相談で Agent が作った文は、本人が渡した資料の出どころを付けた形を初めに見せ、外してから出せる（`lib/eve-sourced-draft.ts`）。e-Stat をサーバーで通す形と mii の声は設計書だけ。本人の Chrome と本番での確かめは、まだ（W-noah-deep-1〜9）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 登録エージェント: 投函口は身分証の番号だけを預かり、画像は預からない。前に預けた書類は登録に使わず、本人が消す。番号は、本人の端末の鍵の署名 1 つにつき 1 回だけ、登録を実行する役が開ける。期限の知らせ・掃除・委任状が切れて 90 日の削除を足した。カードの番号・個人番号・暗証番号は、保存の前に止める（見分けは完全ではない）。応募と登録の手は、eSIM の人と試しの人だけが使え、足りない項目があれば名前を出して止まる。登録が済んだら、探す仕事を 1 回起こす。足すと情報がそろう売り場の数を出した。migration `noah_registration_agent`（本番には未適用）。`NOAH_IDENTITY_SEAL`・`NOAH_HANDS` は閉じたまま。氏名や住所を同じ封へ移す所は、まだ（W-noah-registration-agent-1〜5・8〜10）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 任せ方: 許可を動き 1 つに結び（送り先・項目・額が変われば 409）、Agent の手と SNS の返事が外へ出す前に任せ方を読む。応募の既定は「知らせる」。まだ選んでいない種類の知らせは、1 日 1 回のまとめに入れる。口座・身分証・支払いでも「鳴らさずに記録だけ」を選べる（支払いは上限額がある時だけ）。届かなかった知らせを鳴らし直し、「ほか n 件」を全員へ届ける。委任状の文と版を直した（前の版の同意は無効）。パッケージが自動で続ける時の道具の呼び出しは、まだ任せ方を読まない（`lib/noah-trust*.ts`・`lib/noah-hands-trust.ts`・`lib/noah-sns-trust.ts`、migration `0103_noah_trust_notify`。本番には未適用。`NOAH_TRUST` は閉じたまま。W-noah-trust-notify-1〜6）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Eve: 手「入金を読み戻す」（`earn.payment.readback`）を足した（読むだけ。最初の入金 1 件）。予定の手（返信・納品）を持つ設計は、名前を出して止める。設定は閉じたまま（W-eve-use-more-1〜4）（枝 `claude/integrate-split-2`）。
- 家電ごとの電力と使う時間から、同時に使う電力の一番高い所を下げる使い方を、端末の中だけで計算する[家の電気の使い方](docs/services/noah-home-power.md)を足した。見込みと実測を分けて出す。電気は売らない。家電は動かさない。医療の機器・冷蔵庫・暖房と冷房は、止める案もずらす案も出さない（暖房と冷房は仮の決め）。`NOAH_HOME_POWER` は既定で閉。棚からの入口と、結果の一覧への表示は、まだ無い（W-noah-power-2〜5）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 米国の学生のテスターの募集の下書き（[作業票 372](codex/tasks/372-noah-us-testers.md)。求人は出していない。途中でやめた時の額・1 人 1 回だけ・合計の上限の欄がある）と、友だちの紹介のお礼（[作業票 373](codex/tasks/373-noah-referral-reward.md)。中で使えるニューロンだけ。紹介された人が本当に使った後だけ、2 人に 1 回ずつ。migration `0104_noah_referrals`。本番には未適用。`NOAH_REFERRAL` は既定で閉）を足した（W-noah-launch-1〜6）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 端末（Cardputer ADV と Mac の `eve.py`）から頼んだ成果を、「直して」「足して」で続けて直せるようにした。合格の条件を先に決めて画面に出し、足りなければ 10 回（候補）まで自分で直す。Agent の直しは新しい版として残す。ホームで Enter を 5 回押しても Eve につながる。Mac の Eve が外へ通信しない事を試験で固めた。実機は未確認。Agent を作る入口（作業票 301）が入るまで、Agent の直しは端末からは始まらない（W-eve-on-device-2・4・6・8）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 端末（Cardputer）の募集の一覧が読めない時、前に読めた一覧と時刻を残し、間を 15 分から 6 時間まで広げる（候補）。読む先は、売り場の表（`NOAH_VENUES`）と同じ行だけ。端末の「決まった機能の一覧」（2 行）と「入れていない物」（14 行。理由つき）、本体と表が一致する試験、受入の条件を見る試験を足した。月の目標からの試算は、本人の試作機だけに出す（ビルドの旗 `NOAH_OWNER_PROTOTYPE`。既定は無し）。すれ違いの受け取りは保留で、コードは無い。本体のビルドと実機は未確認（W-mii-hardware-1・2・5〜7）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- 1 台で同時に動かせる Agent の数を、端末の種類ごとに持てる形にした。数は未定で、決まるまでは `NOAH_PLAN_LIMITS` を開けても待ちにしない（今も閉じたまま）。測る表は未測定。マイコンを登録する入口は、まだ無い（W-mii-hardware-4）。Eve の制作室の「モデル」の表と、無料の枠の比較の結果に、上限・期限・カード・公式のページ・確かめた日を足した。388 行は「未確認」（W-company-credits-5）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Eye の公開を千人向けに直した（部品と種類ごとに一番新しい 1 件・鍵の上限を 1 つの SQL 文で守る・51 件以上は分けて送る）。変更は Agent の番号ごとに覚え、名前・説明・アイコンはカードと詳細で同じ 1 つにする。全部の詳細に効く変更と、アイコンの差し替えは運営者だけ。お金・同意・本人確認などの部品 11 種類は、公開・承認と、当てる側の 2 か所で止める。migration `0105_noah_eye_icons`（本番には未適用）。本人が着せた物を先にする順番は、まだ（W-noah-eye-2・5・10・12・13）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Eye の「言葉で頼む」: 運営者と鍵の人は、頼みをモデルに読ませ、前と後を見てから当てられる（6 つの型だけ・1 人 1 日 50 回・全員で 500 回（候補）・`NOAH_EYE_ASK` は既定で閉。migration `noah_eye_asks`。本番には未適用。本物のモデルでは未確認）。Spider は、横の欄を開いている間、数え続ける。運営の画面の名前・運転・Agent の一覧は、サーバーで確かめた運営者にだけ渡す。運営者でない人の `/eye/operations` は 404（`/noah/review/akira` は本番で開けない）（W-noah-eye-3・4・6・11・14）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Eye の運転の画面に、2 つの自動の動きの様子と、自分たち用の Agent の棚を足した。段（自分たちだけ → 招いた人 → 一般）は、自分たちが作って一般へ出す Agent だけに付く（今は 0 体。migration `0106_noah_agent_stages`。本番には未適用）。収益 Agent は、止めた後に送り直された「始める」では動き出さない。Eye の「項目を見つける Agent」は、設計書と提案を確かめる関数だけ。亀の図の案を `docs/brand/avokado/luoshu-turtle-icon.svg` に足した。今あるアイコンは変えていない（W-noah-standing-5・W-noah-eye-8・9・W-misc-8）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- Eve のモデルの棚: 影の計算が、仕事の記録の検収の欄（書くのは学習の入口の側）を読む。検収の結果が無い仕事には値段を付けない。「形を整える」の例題 10 問と棚の 2 行、審査者の口の 30 日の表を足した。掲載枠で優先した時は、理由の行と、選んだモデルのとなりの札に「掲載枠」と出す。例題での検証の一覧は、測るまで出ない。掲載の契約を運営が入れる[手順](docs/services/eve-model-shelf.md)を書き、同じ契約は 1 行、期限切れと未照合は段 0 にした。自社の専門家は、公開のデータで先に学び、出どころの記録を要る。設定は 4 つとも閉のまま。棚の行は未測定、契約 0 件（W-eve-model-shelf-1〜8）（枝 `claude/integrate-split-2`、直しは `claude/integrate-3-20261225`）。
- エージェントエンジニアリングの文書をそろえた。`docs/services/eve-si-design.md` の定義の終わりを、README と同じ「証拠」にし（古い文は日付付きで残した）、「実装の状態」に Eve 言語 1・2 の試作を足した。`docs/services/eve-language.md` に、言語と決まりの式の役目の違いを書いた。README の Eve の節にも、Eve 言語の試作を 2 文で足した。Eve 言語の設計・分担・受け渡し・再試行を 1 つの計画で確かめる試験を `tests/eve-language-team.test.mjs` に足した（W-eve-agent-engineering-1・2・6）（PR は枝 `claude/integrate-split-1`）。
- Eve の作る順（継続と検収 → 開発用 MCP → 並列と追跡 → 記憶）の今の状態を調べ、並列・記憶に触る前に回す試験を決めた（`docs/services/agent-engineering-rules.md` の 18 章、`tests/eve-agent-engineering-order.test.mjs`。W-eve-agent-engineering-3・4）。並列・記憶に触る PR の本文には、試験の結果を付ける。本番の巡回 2 つと実機 1 つは未確認で、確かめる表を作業票 317 に足した。文書の受入の条件は `tests/eve-agent-engineering-docs.test.mjs` が見る（PR は枝 `claude/integrate-split-1`、直しは `claude/integrate-3-20261225`）。
- 冷える道の最初の試し（task 241）を途中まで行った。道具 `toolkits/eve-cooling` を足し、公開の規約 55 本の一覧を作り、土台 0.5B を評価用 44 個中 14 個まで測った（合格 1 個）。3B と段の差分は未測定で、採否は決めていない。本番にはつないでいない（`docs/eve-cooling-proposal-20261210.md` 10 章。W-eve-agent-engineering-5）（PR は枝 `claude/integrate-split-1`）。
- 給付の申請もれを探す頁は、答えと受取記録を既定で残さず、本人が選んだ時だけ端末に残す形にした（施設の共用の端末のため）。「受け取った」は、通帳や通知で確かめた入金だけを数える（同じ給付は 1 件。金額は空でもよい）。`NOAH_BENEFIT_FINDER` は閉じたまま。お年寄りの小さい試しの紙（同意の文・説明の紙）は、お礼のお金が無い形にした。入居している本人向けの説明の紙（`docs/noah/pilot-seniors/for-residents.md`。下書き）と、始める前にそろえる物の一覧を作った。体験版の終わりに、感想を紙に書く案内を 1 行足した。試しは、まだしていない（W-noah-senior-1〜5・7）（PR は枝 `claude/integrate-split-1`、直しは `claude/integrate-3-20261225`）。
- 画面の文を正直にした（審議の記録 noah-distribution・noah-free-paid・noah-neuron・noah-market-position）。入金の約束と「解約しにくい」の文の検査（`scripts/check-noah-wording.mjs`）、定期便の「全員に同じ額・端数は次の月へ・入金の元は会社の売上の 3 つだけ」、売り場を問わない「最初の入金」（`drizzle/0102_noah_income_evidence.sql`。本番には未適用）、昭和と 2027 の押せる物の一致（昭和だけの説明のリンクは残す）、ニューロンの呼び名と、足りない時に手で跳ね返す見せ方。設定は開けていない（PR 前）。
- [作業票332](codex/tasks/332-noah-bunshin-provisional.md)で仮のOK、期限、取り消しと元に戻せたかの受付を追加。設定は既定で閉（[PR #426](https://github.com/iceiceice999/rock/pull/426)）。
- [作業票355](codex/tasks/355-sealed-forecast.md)で、予測文を手元に保管し、期日後に結果を記録するローカルコマンドと空の台帳を追加。最初の封は本人かClaudeが作る（[PR #427](https://github.com/iceiceice999/rock/pull/427)）。
- 寄港日を、満月の日から、秘密の種で決める乱数の日に替えた（R-noah-port-day-02・03）。開く 72 時間前まで、画面・利用者の入口・運営の入口のどれも日を返さない。72 時間前と 24 時間前に画面外の知らせを送る。種 `NOAH_PORT_DAY_SEED` が無い時は、払い出しを開けない。知らせた月の日は表 `noah_port_days`（migration 0101、本番には未適用）に残し、種を替えても変わらない。しきい値の請求・失敗した請求のやり直し・運営の集金も寄港日だけにし、未払いが月の上限に届いたら新しい後払いを止める。eSIM の月額だけは契約の日に請求する。カードの同意の版を `akira-payer-2` に上げ、同意し直すまで請求しない。設定が閉じている間の返事は、同意の版の名前のほかは前と同じ。送金・銀行振込の表・定期便の振込の表も寄港日だけ。パズルの期間は寄港日から切り離した（`lib/noah-port-day.ts`・`lib/noah-port-day-notify.ts`・`lib/noah-moon-period.ts`）。設定 `NOAH_AKIRA` は閉じたまま。
- [作業票331](codex/tasks/331-noah-bunshin-decided.md)で前に決めた事を根拠と期限付きで返す段階を追加。訂正、自動停止、緊急停止を記録する。設定は既定で閉（[PR #423](https://github.com/iceiceice999/rock/pull/423)）。
- 「稼ぎたい」の一言から、本人の登録情報でできる稼ぎ方を 3 つまで選んで出す（[願いの入口](docs/services/noah-wish.md)の 2 章の 6。`lib/eve-earn-plan.ts`・`GET /api/eve/earn`・`components/eve-earn-plan.tsx`。Eve の相談でも出る）。登録情報の中身は返さず、応募・公開・登録・支払いはしない。設定 `EVE_EARN_PHRASE` は既定で閉じる。探し続ける運転はまだ無い（W-eve-earn-phrase-1・2・4・5）。見直しの後、本人がする所・まだ Eve ができない所を一緒に出し、本人を確かめられない人には「足りない」と言わず、当たる一言を「稼ぎたい」の形だけに狭くした。
- [探して無い時に、1 回押すと Eve が作り終わるまで進む流れ](docs/services/noah-make-on-miss.md)を追加。1 回きりの札で言葉を渡し、作った Agent を試して Jev の線で合否を決める。困りごとの入口と Chrome の横の窓からも渡せる（`lib/eve-make-handoff.ts`・`lib/jev-trial.ts`・`lib/noah-in-place-make.ts`・`components/noah-engineering-eve.tsx`）。設定 `EVE_MAKE_ONE_TAP` は閉じたまま。拡張はストアへ出していない（W-eve-search-to-build-1・2・4・5・6）。
- Noah の Agent の詳細を直した（W-noah-detail-1・2・4・5。`components/noah-ready-detail.tsx`・`lib/noah-detail-export.ts`）。見本 a〜d の全部で、つなぐボタンより上に「何が・どこに届くか」を出し、返る物の例が無い時は「まだ分からない」と出す。本人の成果を 1 つのファイルで保存する「この Agent のデータを取りますか」は、設定 `NOAH_DETAIL_EXPORT` の後ろで閉じている。本番は未確認。
- 会社の取り分の決まりを `lib/noah-fee-policy.ts` に集めた（審議 noah-fees、R-noah-fees-01〜03）。会社へのクラウド代と eSIM 以外の月額の入口を閉じ（運営も 409）、作った人へ渡る代金は残す。丸ごとの売り買いは 99,999,999 円を超えたら 409。率は設定で変えられない。設定は閉じたまま（枝 `claude/impl-fee-policy-20261225`）。
- Noah のホーム（審議 noah-home の W-noah-home-1〜5・7）。成果の有り無しで並びを変え、何をするサイトかの 1 文と、本物の部品を指す案内「場所を見る」を足した。成果の読み直しは 30 → 60 → 120 秒。並びに「この 1 か月」（`components/noah-pin-home.tsx`・`components/noah-home-guide.tsx`・`lib/noah-agent-directory.ts`）。ランキングは、運営の試しの接続を除ける集計が無いので未実装。本番は未確認。
- [Endorse 実回線の確認手順と道具](codex/tasks/327-esim-endorse-live.md)を追加。回線操作の試し実行と、試験用トークンの照合・生の番号の扱いを確認。実回線は未実施（PR #403）。
- [お年寄り 5 人の試行](codex/tasks/326-noah-pilot-seniors.md)の聞き取り票、同意文の下書き、記録表、地域制度の空の表を追加（PR #408）。
- [Eveの工程ごとのモデル選び](docs/services/eve-language.md#crew)を1つの仕事の表にそろえた。何も指定しない時はClaudeとCodexを選ばず、つないだ外のモデルから返事が無ければQwenで続け、理由に「測った結果」か「決めた順」かを出す。無検閲モデルの守りを試験で固定（`lib/eve-crew.ts`・`lib/eve-operation-model.ts`・`lib/eve-handoff.ts`。task branch、本物のCodexとClaudeの無応答は未確認）。
- 目的を持ち続ける Agent の土台（W-eve-goal-agent-1〜3）。単発・時刻指定・くり返し・新しい事があった時、を同じ形で表す `lib/eve-goal-contract.ts` を追加。`nextWork` が前回の結果から直し・照会・達成を決める。[続けて任せる](docs/noah/spec-290-standing-agent.md)は「新しい事があった時だけ」を選べ、新しい仕事が無い回はモデルを呼ばない。画面と設定は変えていない（設定は閉じたまま）。
- [売り場の表](docs/services/noah-earn-venues.md)を 1 つにし（`lib/noah-hands.ts` の `NOAH_VENUES`）、文書の 7 つの売り場を全部入れた。決まりを読めていない売り場と、機械の利用を禁じる売り場は、本人が送る。人が要る募集を外す所を 1 つにして日本語と英語の 7 種類を見る。受注の後に本人が要る条件が出たら止めて知らせる。登録は本人確認が要らない所だけ動き、ほかは本人に渡す。ココナラの会社の口を閉じた。設定は閉じたまま（W-noah-job-fetch-1・2・5・8・9・11。PR はこれから）。
- 作業票342（PR #384）の年表を最新の記録と照合し、公開向けの点を追記。
- [作業票356](codex/tasks/356-stuck-report.md)で、開いたPRの検査と衝突、判断待ち、未着手を60行で確認する読み取り用コマンドを追加（[PR #420](https://github.com/iceiceice999/rock/pull/420)）。
- [作業票341](codex/tasks/341-land-clean-prs.md)の既存PRを整理し、Eye 417版と419版の公開記録を両方保存（[PR #375](https://github.com/iceiceice999/rock/pull/375)）。
- みんなの計算の速い便を最新の main に統合。上乗せは計算枠のみ。マイグレーションは 0098、切り替えは既定で閉（[PR #366](https://github.com/iceiceice999/rock/pull/366)）。
- [作業票328](codex/tasks/328-noah-bunshin-intake.md)の分身の土台。本人の同意、言葉の取り込み・照合と、組の招待を追加。切り替えは既定で閉（[PR #415](https://github.com/iceiceice999/rock/pull/415)）。
- [作業票329](codex/tasks/329-noah-bunshin-shadow.md)の分身の影の運転。質問を本人に渡し、予想と合否を本人だけが確認できるようにした（[PR #417](https://github.com/iceiceice999/rock/pull/417)）。
- [作業票330](codex/tasks/330-noah-bunshin-screen.md)で操作の設定と実行中に分身を追加。本人の答えと分身の返事を分け、入力と結果を6言語で表示する（[PR #421](https://github.com/iceiceice999/rock/pull/421)）。
- [応募の採点](docs/services/noah-proposal-scoring.md)の道具を追加。応募文の案を複数並べ、作者を隠した採点をまとめ、結果から基準を直す（`lib/noah-proposal-scoring.ts`・`scripts/proposal-scoring.mjs`）。手元のコマンドだけで、Dove へのつなぎは[作業票361](codex/tasks/361-dove-proposal-scoring.md)（[PR #400](https://github.com/iceiceice999/rock/pull/400)）。
- [作業票360](codex/tasks/360-eve-progress.md)。MacのEveで設計した進捗確認Agentを既存の巡回に追加。登録したAgentの実装と検証結果から次の仕事を決める（main直接反映 `071e9291e19`）。
- [作業票359](codex/tasks/359-eve-mac.md)。MacのEveでAgentを設計し、確認した設計書を別のLLMに引き継ぐ画面と起動用ファイルを追加（main直接反映 `03b3c710236`）。
- [作業票303](codex/tasks/303-noah-own-device-ring.md)。Dove の接続・失効と速い便を共用する[自分の端末の輪の設計](docs/noah/own-device-ring.md)を追加（[PR #416](https://github.com/iceiceice999/rock/pull/416)）。
- [作業票299](codex/tasks/299-noah-reward-lens.md)で Dove の稼ぎ方の並べ方を追加。本人の組と測れる見方だけを使う。設定は既定で閉（[PR #418](https://github.com/iceiceice999/rock/pull/418)）。
- [Eveのクラウド取引](codex/tasks/318-eve-monthly-orders.md#cloud-orders)に、応募と納品の送信結果照会、独立検収、銀行への着金照合を追加。取引接続は未設定（mainへの直接反映分）。
- [作業票358](codex/tasks/358-material-transfer.md)。[仮想素子の応答を測って記憶と学習結果を移す実験](toolkits/material-transfer/)を追加。移行元停止後に9,600問中9,487問正解、不適合のみの500件は全て見送り。実物への移行は未検証（main直接反映分 `0a7ab66d2de`）。
- [作業票357](codex/tasks/357-sky300.md)。SkyのPC用接続に300件の調査台帳と24サービス向けの端末内処理を追加。Eveで比較する本人用Agentと入力例を確認（main直接反映分 `525a412c0a7`）。
- [Eveの案件別の自動運転](codex/tasks/318-eve-monthly-orders.md#unattended)を追加。本人名義の委任・独立検収・着金を照合し、確認が必要な案件だけ保留。Macで定期検索を確認、実取引は接続待ち（mainへの直接反映分）。
- [作業票353](codex/tasks/353-eve-next-work.md)。Eveが新着と進捗から次の仕事を選び、必要な時だけLLMを使う。Macの定期処理を登録し、運営用画面で仕事案と試作を選べるようにした。main直接反映 `9635aef413c`、Sites v432。
- [作業票352](codex/tasks/352-noah-result-timeline.md)。Noahで届いた成果と接続前の受取先を表示。Eveに次の仕事を提案する設計例を追加。Macの設計用コマンドで応答がない時は端末内のQwenに引き継ぐ。main 直接反映 `a6b07eef2e5`、Sites v431。WebのQwenは準備中。

## 2026-12-24

- Noah の仕事の売り場 8 件について、公式根拠の確認状況と次に作れる操作を整理。
- [止まっている物を全部終わらせる設計書](docs/noah/codex-master-design-20261223.md)と[分身の設計書](docs/noah/proxy-agent-design-20261224.md)、作業票 328〜332・340〜356 を追加（文書だけ）。


## 2026-12-23
- [作業票 328](codex/tasks/328-eve-role-table-release.md)の Mac 実機確認。main `504115be9` の指定試験 37 件合格（11.36 秒）。Ollama の `qwen2.5-coder:7b`（`dae161e27b0e`）で本人確認待ちに到達（144.22 秒、取得 70.66 秒）。現行 Sites v430 で既定の Eve 相談の返答を確認。新しい役割表の公開と本番表示は、別件 D1 migration 0094・0095 の適用条件の確認待ち（公開前確認は約 5 分）。無料実行器の版は Cloudflare ログイン待ちで未取得。
- Web版のEveに[役割表](docs/services/eve-language.md#crew-web)を追加。設計・手順づくり・実行のモデルを別々に選べる。クラウドのQwen 3.8 27Bに対応（[PR #394](https://github.com/iceiceice999/rock/pull/394)）。
- 仕事を取る Agent が、本人の電話・面談・顔・声・居場所・資格・実体験が要る募集を外すようにした（`lib/sky-gig-desk.ts` の `personNeeded`）。AI だけで、遠隔で終わる仕事だけに応募する。
- [Dove](docs/services/noah-dove.md)に、クラウドワークスの公開の仕事と、本人が募集の頁を開いて送る応募を追加。[売り場ごとの決まり](docs/services/noah-earn-venues.md)を記録。設定は閉じたまま。
- [給付の申請もれを探す Agent](codex/tasks/325-noah-benefit-finder.md)を追加。候補と窓口メモを端末内で作成。設定は既定で閉じる（PR #401）。
- [Noah の詳細の見本 d](codex/tasks/324-noah-detail-outcome.md)を追加。照合済みの着金を表示し、既定は a（PR #393）。
- [Dove](docs/services/noah-dove.md)（仕事を取ってくる Agent）を追加。応募を暗号の箱に入れ、本人の Mac が 1 回だけ送り、結果を Agent へ返す（作業票 350・351）。設定 `NOAH_DOVE` は閉じたまま。migration 0095 は本番に当てていない。
- [2026-12-22 の音声メモの設計書](docs/noah/memo-20261222-design.md)と作業票 323〜327 を追加。記録だけで、コードと設定は変えていない（PR #390）。
- SPIDER の Chrome 拡張公開鍵の検出を、パスと値の厳密な照合・回帰試験で修正（PR #392）。
- Eveに[役割表](docs/services/eve-language.md#crew)を追加。設計・コード・文章・調べ物・雑用を、Qwenと本人が端末に入れたほかのモデルに分けて任せる（[PR #389](https://github.com/iceiceice999/rock/pull/389)）。

## 2026-12-22
- [Eveの制作室](codex/tasks/322-avokado-adoption.md)に分担、読み上げ、モデル比較、学習と事前確認を追加。miiとeSIMで試験記録を照合できるようにした（main直接反映、3e7b78db88e）。
- [ChromeのMP3ボタン](codex/tasks/321-youtube-mp3.md)を `toolkits/youtube-mp3/` に追加し、MacでのMP3変換を自作音声で確認（main直接反映、5443b79bf17）。
- [Eve メモ](toolkits/eve-voice-ios/README.md)のiPhone版を試作。外部マイクの選択、日本語の合図での録音・保存、再生、音声と文字の共有に対応。DJI受信機での実機確認は未実施（[作業票320](codex/tasks/320-eve-voice-ios.md)、main直接反映、2e9c351f924）。

## 2026-12-21
- [Eveの実利益による担当選択](codex/tasks/319-eve-profit-feedback.md)をMacの案件検索に追加。着金・確定直接費・失注を照合して新規案件の提案と制作手順を選ぶ（mainへ直接反映）。
- [Eveの案件検索と月次報告](codex/tasks/318-eve-monthly-orders.md)をMacで運転し、Cardputer ADVで月70万円の試算とUSB受信を確認。実取引は未接続（main直接反映、b2b5e65039c）。
- [Noahの工程再開・検収・本人受領と成果の再利用](codex/tasks/317-noah-durable-work.md)、Eveの並行処理、iOSの開発用MCPを追加（[PR #387](https://github.com/iceiceice999/rock/pull/387)、実装 fb0aded4e4c）。
- [EveとNoahの料金方針](docs/structure/05-business.md#noah-fees)を記録。日常利用は無料とし、運営が受け取る料金は製品代、eSIM利用料、M&A成立時の16%に限定（設計のみ、main直接反映、fc011d21839）。
- [Eveの端末内実行](codex/tasks/316-eve-submission-recovery.md)で提出直後の中断から再実行せず検査に進めるようにし、同じ依頼の重複指定とNoahの件数を照合（main直接反映、2fa83d0fd10）。
- [RockstarOSの自社ビルド比較](codex/tasks/315-rockstaros-zword.md)をMacに導入。Zwordの変更候補と未解析範囲をSpiderで検査しEveが再試験を案内。関連117件成功、全体検証は型検査で容量不足のため中断（main直接反映、4e1ad0bf66d）。
- NoahのタイムラインでAgent会社とLLMを一緒に表示し、七つの目的で絞り込み。会社ごとの履歴は「活動記録」にまとめた（[作業票314](codex/tasks/314-noah-company-timeline.md)、main直接反映、3ab6d879ecd）。
- Noahに[Agent会社のタイムライン](codex/tasks/314-noah-company-timeline.md)を追加。公開情報、自分の依頼、MacでEveが担当を編成した仕事の成果と試行回数を分けて表示する（main直接反映、a4634f62374）。

## 2026-12-19
- [Eve言語](docs/services/eve-language.md)を追加。目標からAgentの分担を設計し、制作工程ごとにモデルを選ぶ。AMCが成果の引き渡し、差し戻し、再開を記録する（作業票313、main直接反映用）。
- [Eveの現在の設計](docs/products/eve.md#現在の設計)をまとめ、相談で決めた設計をMacで試して本人用ZIPを作れるようにした（[作業票275](codex/tasks/275-eve-agent-builder.md#conversation-trial)、main 直接反映）。
- [詐欺チェック](codex/tasks/312-noah-scam-guard.md)の招待と通知を、Noah の署名済みブラウザセッションでも利用できるようにした（main 直接反映）。

## 2026-12-18
- [詐欺チェック](docs/services/noah-scam-guard.md)で端末内の確認と、同意した相手への危険通知・確認・解除を追加（main 直接反映、39f451359dc）。[検証記録](codex/tasks/312-noah-scam-guard.md)。
- [Mac の事業再投資担当](codex/tasks/311-eve-reinvestment.md)を追加。名義別に照合済みの利益から事業への再投資案を定期計算。実入金は未接続、送金・発注なし（main 直接反映、021bec64236、0966e86d57d）。
- [Eve の工程別モデル選定と AMC の巡回](codex/tasks/309-amc-cloud.md)を GitHub Actions とオフラインの Mac で実装。比較結果を再利用し、消費トークンを工程別に記録（main 直接反映、f4c40aa95f3、6b9ec857dc5）。
- [Noahの端末内計算体験](toolkits/noah-compute-trial/README.md)に買い物メモ、架空の募集比較とQR配布を追加（5afa8ad934d）。[対象試験と未確認の範囲](codex/tasks/310-noah-compute-trial.md)。
- [Mac 版の登録Agentと端末内開発](codex/tasks/275-eve-agent-builder.md#local-registration)を追加。Eveからの作者登録・外部向け下書きと、Noahの事業用接続を照合。外部登録・実取引は未確認（main 直接反映、2769fffd08a）。
- [核融合エネルギー研究部門](docs/research/fusion-energy-material-review.md)を全社役割台帳に登録。居住区の電源計画に接続し、材料の文献評価と独立検証を分担（main 直接反映、a6ec39b6a82）。
- [AMC の常時巡回](codex/tasks/307-amc-patrol.md)を開始。18担当がページ・ファイル群を順番に確認し、独立検収と本人の選択待ちを記録。URL の担当判定も修正（main 直接反映、23b26c69f3d）。
- Mac の [avokado 案件運転](codex/tasks/275-eve-agent-builder.md#revenue-run)を追加。公開募集の選定、案件別の担当生成、応募・納品の許可と取引記録、端末ごとの着金を照合。実取引は未接続（main 直接反映、b9dc05d0121）。
- [RockstarOS の正式設計](docs/structure/02-rockstaros.md#native-contract)に端末内実行・復旧・更新と[Noah 内の Sky と Eve の役割](docs/structure/04-eve-noa-amc-sky.md#integrated-roles)を反映。[受入試験12件](codex/tasks/306-rockstaros-android-acceptance.md#cases)を定義。設計者の評価は74点から96点。実機未実施（main 直接反映、9543904430e）。
- [AMC のページ・ファイル担当表](codex/tasks/305-amc-owners.md)を追加。Git 管理下の 9,348 件から 18 の専門担当と独立検収者を引き、共有・保護領域を個別の編集依頼から分離（main 直接反映、4fedb241720）。
- Mac の Eve が[制作担当の試作・下書き・修正ごとにモデルを選択](codex/tasks/275-eve-agent-builder.md#operation-model)。候補と根拠を表示し、試作時の選択を記録（main 直接反映、ed846851e6f）。

## 2026-12-17
- Cardputer ADV の Noah に公開募集の定期検索、6分野の作例と本人用下書き、端末内保存・USB読取を追加。[制作記録](systems/rock-star-os/targets/avocado-mini/noah-lite/build-log.md)（main 直接反映）。
- Cardputer ADV に Mac の Codex・Claude を声で選び、本体で確認後に質問する専用起動モードを追加。USB応答とCodexの短文応答を個別確認。Claudeは残高不足、実音声の往復は未確認（main 直接反映）。
- Eve にココナラの公開募集から提供範囲と採算を試算し、本人用 Noah Agent を生成・試運転する [Mac 用コマンド](codex/tasks/275-eve-agent-builder.md#local-service-agents)を追加（main 直接反映）。
- コロニーのロードマップに7段階の年数・予算幅、事業収入からの拠出と共同負担の試算、最初の90日分の資金計画を追加（main 直接反映）。
- 現在の事業から居住区ごとの宇宙航行までの7段階と、RockstarOS の役割、最初の90日案を docs/structure/10 に追加（main 直接反映）。
- 宇宙を旅する居住可能なコロニーを作るという長期目標を README と設計文書の全体像・決定記録に明記（main 直接反映）。
- CardputerのDJI直結でPLUG RXのまま進まない症状を記録。USB接続の段階表示、認識済み機器の再確認、音声受信表示の判定を追加（main 直接反映）。
- Cardputer ADVにDJI Mic Mini向けUSBホストとオフラインの呼びかけ・集中タイマー操作を試作。実機の試験範囲は[制作記録](systems/rock-star-os/targets/avocado-mini/noah-lite/build-log.md)に記載（main 直接反映）。
- Noahの公開Agent詳細に共有ボタンを設置。X・LINE・端末共有、画像と動画の保存、ACE-Stepの表紙選択に対応（main 直接反映）。
- miiの試作でCardputerとMacを使うEveの声の照合モードを追加。USB接続からの手順と障害・再試験を[制作記録](systems/rock-star-os/targets/avocado-mini/noah-lite/build-log.md)に整理（main 直接反映）。

## 2026-12-16
- Noahの「Agentの見本帳」に12件の詳細直結カード、再生・操作例・X共有・MP4保存を追加。公開カタログの共有メタデータの読み取りも修正（main 直接反映）。
- RockstarOS の全体図と役割表を設計書 00・02・04 に整理。Eve と Noah の使い分け、実行前の許可と予算、成果の検査、Cardputer の試験範囲を明記（main 直接反映）。
- Noahの公開作品・プロフィール・Agentに個別のSNS共有画像とURLを設定（main 直接反映）。
- Cardputerの手振り起動とEveの端末内キーワード照合を追加。Wで登録し、集中タイマーを操作する試作（main 直接反映）。
- Cardputer版NoahのWi-Fi動作検知を実機で確認。自宅ルーターからCSI 1,444件を受信し、歩行試験で2回反応。A・T・Cの並行動作と停止後の無線OFFも確認（main 直接反映）。
- Eveの作成支援で日本語の依頼には日本語で答え、試験の入力例と期待結果を本文に示すよう指示（PR #381）。
- Eveの相談欄に会話ごとのAgent作成アシスタントを追加。要件の質問、設計レビュー、試験作成を支援（PR #380）。
- Cardputer版NoahにWi-Fi CSIの変化検知と画面・音による通知を追加。合成信号とビルドを検証（main 直接反映）。

## 2026-12-15
- CardputerのNoahにWi-Fi直接接続と共有計算の依頼・提供処理を追加。実機は認証待ちまで、双方向は隔離APIで検証（main 直接反映）。
- miiのNoahにUSB経由の共有計算を追加。隔離環境でCardputerの外部依頼と計算提供を検証（main 直接反映）。
- miiのNoah軽量版に3つのローカルAgentの並行実行、個別停止・再開と再接続時の成果回収を追加（main 直接反映）。
- miiのNoah軽量版にWi-Fiを使わない常駐測定とUSB再接続時の集計受領を追加（main 直接反映）。
- miiのNoah軽量版にローカル集中タイマーと任意のU059通知を追加。本体で5秒試験、振動実測は未実施（main 直接反映）。
- Eveの相談画面で設計・試運転・実行モデルの比較・掲載版の反応を確認し、元のAgentを残して改善する導線を追加（PR #379）。
- mii試作機のEve標準音声を試聴版③の男性声に変更し、Cardputerで再生完了を確認（main 直接反映）。
- mii試作機のEveの日本語音声を文ごとに合成し、間・語尾・読みを調整。Cardputerで再生完了を確認（main 直接反映）。
- miiの音声確定後、Mac上のNoah workspaceで海辺の集中タイマーを版管理し、本体にプレビューを返す処理を追加（main 直接反映）。

## 2026-12-14
- Noah の Agent「手放す物を見分ける」の Mac 受入（作業票 278）は、空き容量不足で (a)-4-2 の worktree 準備まで進めず停止。エラーと未実施の手順を[作業票の記録](codex/tasks/278-noah-letting-go-mac-acceptance.md#3-記録ここへ日付と一緒に書き足す)に追記。
- 03:15 JST、avoado.si の Sites 版402（main `203a931c42f`、PR #359）を公開。LLMタブから相談へ戻る操作を390px・1280pxで確認。承認済みの `0087_noah_forecast_prizes.sql` と `0088_noah_cabins.sql` を含む。空のDBで各2回の定義一致、配備成功、公開前後に取得できた50表の名前の一致を確認。追加6表の本番定義の直接照合は未確認。機能設定は変更なし。
- みんなの計算に「速い便」を足した（作業票 300、PR #366）: 依頼の速さ `normal`／`express`／`express-wide`、利用者の速い便を先に配る・1 台多く重ねて先にそろった 2 台で合格・上乗せを預かりから払い余りを返す・1 人の幅 5／30。`lib/noah-compute-pool-*.ts`・画面の 3 択と見積もり・`docs/services/noah-compute-pool.md` の節・試験 `tests/noah-compute-pool-express.test.mjs`。切り替え `NOAH_COMPUTE_EXPRESS` は閉。migration `0098_noah_compute_express`（列 2 つを足すだけ）は本番に当てていない。
- 2026-12-14 23:29 JST、[PR #376](https://github.com/iceiceice999/rock/pull/376) の main `68b32285ce9c8c79f7b1fc7ab337522a0d302eb2` を avoado.si の Sites 419 に公開し、本番D1に `0093_noah_eye.sql` を適用。418版と419版で既存279表の名前の指紋一覧と定義の指紋が一致し、`noah_eye_keys` と `noah_eye_ops` の追加を確認。23:30 JST に `NOAH_EYE_PUBLISH=on` を反映。
- Eyeの画面分離とブラウザ内編集をavoado.siの417版で公開（PR #374、main 5cec95df236e1af2904c7a127db061e9dd996d41）。390px・1280pxで通常画面、英語の扉、詳細の改名、退出を確認。本番92画面×4条件で表示検査合格。新規migrationなし。0093と編集の本番反映は保留。
- Eve の精度の記録（作業票 295）: 自分用 Agent のビルドの始まり・出来た・失敗・最初の成果を中身なしで表 `eve_build_events`（移行 0097）に残し、8 週 × 4 つの数と「Eve の穴」を運営の画面に出す。設定 `EVE_BUILD_RECORD` は閉のまま。「会社は、まず Eve で作る」を `docs/services/agent-engineering-rules.md` 17 章・CLAUDE.md・AGENTS.md に（PR #368）。
- 登録エージェントが本人確認の書類まで預かる「投函口の箱」を追加（作業票 292。設定 `NOAH_IDENTITY_SEAL` は閉、公開鍵のファイルは空）。ブラウザで封をして置くだけの `/api/noah/profile/seal`、表 `0089_noah_identity_seals`（封と、足すだけの渡した記録）、登録を実行する Worker が封を開けて番号と画像を入れる道（`lib/noah-identity-seal*.ts`・`services/noah-registration-browser/seal.mjs`、[PR #370](https://github.com/iceiceice999/rock/pull/370)）。
- Eye の帯が幅 320〜414px のスマホで、変更の数が出ても画面に収まり「出る」が切れないようにした（数はアイコンの右上に重ね、場所の印もメニューと一緒に縮む。lib/eye/kit-css.ts・scripts/noah-eye-check.mjs・tests/noah-eye.test.mjs、[PR #378](https://github.com/iceiceice999/rock/pull/378)）。
- Eye のゲスト用ホームと詳細を英語に固定し、退出時に元の言語を使う。案内からカード名の編集と取り消しを試せるようにした。変更一覧に対象・時刻・運営者向けの鍵名を表示（作業票304、[PR #376](https://github.com/iceiceice999/rock/pull/376)）。
- Eye の編集を、main の画面分離（`/eye`・`/eye/preview`・`/eye/operations`）に加えて `/eye/<普通の住所>`（詳細やほかの頁）でもできるようにし、普通の頁には何が保存されていても出さないようにした（前の印 `noah.eye.on` は消す）。Eye でほかの頁へ移って変えられるようにし（もう一度押すと開く・帯の「ページ」・扉は 1 タブで 1 回）、運営者と鍵を持つ人が変更を本番へ公開する段 2 を足した（表 `drizzle-main/0093_noah_eye.sql`・`/api/noah/eye`・`lib/eye/published.ts`。設定 `NOAH_EYE_PUBLISH` は閉、本番 D1 には未適用。作業票 304、[PR #374](https://github.com/iceiceice999/rock/pull/374)）
- mii の自宅Wi-Fi選択と保存名の一致診断を追加。実機で初回53件・一致0件、NO_AP。Noah領域の一致を確認（main 直接反映）。
- miiの設定時にSSIDを手元で確認できるようにし、Wi-Fiパスワードの非表示を維持（main 直接反映）。
- miiでWi-Fi設定保存と接続結果を分け、接続が止まった段階を表示。実機でNO_APを確認（main 直接反映）。
- Eyeの収益AgentはeSIMの会員情報を引き継ぎ、運転権限を照合。専用ログイン欄を撤去（作業票275、main直接反映）。
- miiでクラウドの実行番号を専用8 KiBへ保存。外部実行後の再起動復元とUSB表示を確認（main 直接反映）。
- Noahのリーグ・売り場・受け取り箱のエラー、戻る文言、詳細の押下範囲、Eveの端末と販売管理の入口を修正（PR #373）。
- 画面分離後の /eye でも英語の扉を直接表示（app/eye/page.tsx、作業票291、mainへの直接反映）。
- miiの公開サンプル試験に共有計算の検収、Noahクラウド、CardputerのWi-Fi受信を追加（main 直接反映）。
- 通常のNoahからEyeを外し、管理メニュー、運転、プレビューを専用ページに分離（作業票291、mainへの直接反映）。
- Eye の共有入口 /eye を英語のゲスト表示に統一（lib/eye/flag.ts、作業票291、mainへの直接反映）。
- Eyeの運転で共通の本人確認を引き継ぎ、特定のCookieを先に要求する処理を削除（作業票275、mainへの直接反映）。
- Eyeの運転でavokadoの既存アカウントを直接認証し、端末内の相談から選んだ分野を案件探索で優先する（作業票275、mainへの直接反映）。
- 掲載中の Agent の詳細を「片手間」に組み替えた（作業票 297。旧 292）: 一番上を見本 3 つ（`?top=a|b|c`。既定 a）の箱にし、チャートは口コミの下の閉じた「相場とニュース」へ。作業票 276 の並びは `?view=market` に残した。売り買いは `NOAH_MARKET_PHASE`（未設定は第 1 段階。買う注文は 409、手放すのは通す）の後ろへ。運営の統計に「売り買いを開けられる Agent」の 1 行（`components/noah-detail-top.tsx`・`components/noah-market-glance.tsx`・`lib/noah-detail-top.ts`・`lib/noah-market-phase.ts`・`lib/noah-market-readiness.ts`、[PR #372](https://github.com/iceiceice999/rock/pull/372)）。
- 2026-12-14 の音声メモ（2 人の会話）と本人指示（03:56）の設計書 `docs/noah/memo-20261214-design.md` を入れた（設計書だけ）。中身は、掲載中の詳細を片手間にする見本 3 つ、売り買いの第 2 段階の門と物差し、任せ方、Dove の選び方（見方の組み合わせ）、速い便、端末だけで Agent を作る・許可する、mii の箱と通信。同じ日の Dove の設計書（PR #363）と同じ物を 2 つ作らない形にした（身分証の書類は投函口の箱へ寄せる）。作業票 297〜303 の 7 枚、決定の記録 11 行、年表の点 11 個、地図を足した。コード・試験・本番は変えていない（PR #362）。
- 売り場の印（道・登録に要る段・顔の確認・自動にしてよい根拠。ココナラ・A8.net・もしも・Agentboard）と、設計図ごとの「本人が触る工程の数」を `lib/noah-business.ts`・`scripts/noah-blueprint-touch.mjs`・`/noah/review/business` に足した。2026-12-14 の数: 今 3018 → 委任の後 3018。残る理由のうち未確認 1948・決まり 130。データでは自動だが決まりで止まる工程 12（作業票 294、PR #364）。
- Noah のホームの Eve から、公開中の相談画面 `/noah/engineering` を開くよう案内を修正（[PR #371](https://github.com/iceiceice999/rock/pull/371)）。
- 任せ方（種類ごとに、たずねる・知らせる・任せる）を実装。決め方 `lib/noah-trust.ts`、表 `drizzle/0090_noah_trust.sql`（本番未適用）、入口 `/api/noah/trust`、内部の `request`・`consume`、「操作の設定」の節「任せ方」、`docs/services/noah-trust.md`。設定 `NOAH_TRUST` は閉じたまま（作業票 298、[PR #365](https://github.com/iceiceice999/rock/pull/365)）。
- 年表の検査を、止めるから自分で直るに変えた。点の無い決定の行は `npm run timeline:sync` が仮の点（そのほか・未確認）を足し、`check` は知らせだけ（`--strict` で失敗）。main の 2026-12-14 の 2 行に点を足した（scripts/spec-timeline.mjs、PR #363）。
- 設計「Dove と登録エージェント」（docs/noah/dove-and-registration-20261214.md）と作業票 292〜296 を足した。決定の記録 07 に 2026-12-14 の 6 行と 2026-12-13 の 2 行（失敗と見えた仕事・Cabin）、年表に 9 点（ほかに、main に先に入った 07 の 2 行〔収益案件の繰り返し〕にも 2 点）。前の波の後始末（pass-cabin-ark に 13 章、作業票一覧の同じ行の重なりを 1 つ消す）（PR #363）。
- Agent の「手」（台帳・8 つの門・委任状・足すだけの手の記録・ブレーキ・続けて任せるの `use:` と v2 の文）を足した。表 `drizzle/0094_noah_hands.sql`、入口 `/api/noah/hands`、設定 `NOAH_HANDS` は閉じたまま（作業票 293、PR #369）。

- Noah のホームで白虎を「シルバ」と呼び、押すとタイムラインの銘柄情報を開く。Eve を押すと Eve の Web 版を開く（[PR #367](https://github.com/iceiceice999/rock/pull/367)）。
- Eye の運転タブに運営者サインインと本番への反映範囲を追加（作業票291、main直接反映）。
- Eyeの運転タブから公開募集の探索・試作・停止を操作。みんなの計算の運営者枠と、一般語による募集の類似度判定を接続（作業票275・291、main直接反映）。
- miiの確認音とキー受付を同期し、USBの分割応答を復元。実機でEnter許可とB却下の保存を確認（main 直接反映）。
- miiの設計書30章にEve音声操作とNoah登録確認を記載。Macに判断履歴を保存（main 直接反映）。
- EveのLLM選択で上部の枠と重複候補を削除。カードで接続を確認し、LLMタブのメニューで準備済みモデルを選ぶ（PR #361）。
- Eve の公開募集の試作を Noah のクラウドで繰り返す入口と、暗号化した記録・停止・再照会を追加（作業票275、main 直接反映）。
- NoahのChrome登録AgentにCardputerでの入力確認を追加。Eveの成果を本体スピーカーで日本語通知（main 直接反映）。
- Eve のMac用コマンドに登録スキルとココナラ公開募集の照合、試作、検査結果による再生成と停止を追加（作業票275、main 直接反映）。
- mii のEveで海の描写を補い、CLIPで画像の崩れを検査。青い海のPNGと実機の描画応答を照合（main 直接反映）。
- mii のEveが依頼に応じてMacのモデルとツールを選択。生成PNGをCardputer ADVに送り、描画応答とCRC32を照合（main 直接反映）。
- mii の Cardputer ADV に Noah の動作表示と Enter 5秒で始まる Eve の音声入力を追加。Mac内で日本語からHTMLを作成・修正（main 直接反映、実機での発話試験は未確認）。
- mii の Noah 軽量版で専用8 KiBを交互に使い、実機再起動後の仕事IDと8値を確認。障害箇所と未同期の理由を noah-lite/troubleshooting.md に記録（main 直接反映）。
- Noahの「すべて」の右に「LLM」タブを追加し、Eveの「＋ モデルを繋ぐ」から直接開く（PR #359）。

- 作業票 220（範囲 A）の残りを済ませた（PR #354）: 「買い切り販売」の札をアキラ決済の時だけ「手数料 0%」、売り手の受取分を分け前レシートの受け取る額に、買った人のレシートで取り分 0 の時に「Noah へ 0 円のうち」と読める文を出さない、試験 3 つ・文書 3 つ（`components/sky-commerce.tsx`・`components/noah-akira-money.tsx`）。応援のお礼で、今日の上限に当たった人の行が先頭を占めても、後ろの人に渡るようにした（`lib/noah-support-store.ts` の `settle()`）

## 2026-12-13

- 共通の管理者画面 Eye を、本物の Noah の頁の上で動くようにした。入口 `/eye`（`next.config.ts`・`services/sky-web/noah-page-routes.mjs` の `NOAH_EYE_PAGE`）、門 `components/eye-gate.tsx`（`app/noah/layout.tsx`）、本体 `lib/eye/`、試験 `tests/noah-eye.test.mjs`、ブラウザの受入 `npm run noah:eye:check`。変えた物はブラウザの中だけ（作業票 291、[PR #356](https://github.com/iceiceice999/rock/pull/356)。本番には未公開）。

## 2026-12-13
- 時々落ちていた試験 `tests/eve-chat-ui.test.mjs` を根本から直した。モデルを選んで作る時の ID の計算（`crypto.subtle`、別の thread）を、画面の試験の台（`tests/fixtures/noah/screen.mjs`）が待たずに「落ち着いた」と見ていた。台がこの計算を通信と同じく待つ仕事として数える。部品は変えていない（[PR #358](https://github.com/iceiceice999/rock/pull/358)）。
- Cabin（数に限りのある席。ニューロンだけで売り買い。現金に替えない・分け前なし・1 人 1 つ・30 日は売りに出せない）を足した（作業票 285）: 表 4 つ（migration 0088）・入口 `/api/noah/cabins`・取り分 85 / 10 / 5（最初は 95 / 5。`lib/noah-cabin.ts`）・計算枠の台帳の spend → 預かり口 → earn（`lib/noah-cabin-store.ts`）・詳細の箱（`components/noah-cabin-box.tsx`）・範囲の門（1 日の回数）。設定 `NOAH_CABINS` は閉じたまま。[PR #351](https://github.com/iceiceice999/rock/pull/351)。
- Noah のホームで、白虎と Eve のドット絵が歩き回るようにした。ホームと「操作の設定」に散歩の切り替えを追加（[PR #355](https://github.com/iceiceice999/rock/pull/355)）。
- Eveの「＋ モデルを繋ぐ」からNoahのLLMタイムラインへ移り、モデルやMCPを元の相談・設計案のBuildに引き継ぐ（PR #327）。

## 2026-12-13
- Eveの相談入力欄に「＋」を追加し、選んだビルド用LLMを設計案に引き継ぐ。「モデルを繋ぐ」でMacのモデルを準備でき、接続済みMCPの文章生成ツールを選び、確認した返答を手順に使える。Mac限定でHuihui Qwen3 4Bの版別同意・試用・手動ビルドを追加（task 194・[PR #327](https://github.com/iceiceice999/rock/pull/327)）。

- 予測の賞を足した（作業票 287）: 純関数 `lib/noah-forecast-prize.ts`（月の順位・1 人 16,000 円分と合計は eSIM の売上の見込みの 2% の上限）、表 `noah_forecast_prizes`・`noah_egg_ticket_grants`（migration 0087）、入口 `/api/noah/point-market?prizes=YYYY-MM`（GET・運営の `prizes.preview`・寄港日だけの `prizes.grant`。ニューロンは計算枠の台帳の発行 `grant`、口は送れない「もらった枠」、たまご券は月と人で 1 回だけ）、詳細の市場の行の下の「今月の順位」の 1 行。設定 `NOAH_FORECAST_PRIZES` は閉じたまま（[PR #349](https://github.com/iceiceice999/rock/pull/349)）。
- 毎日のパズルの期間を、UTC の暦の月から、寄港日から次の寄港日まで（29 日か 30 日）に替えた。`lib/noah-port-day.ts` に `noahPortPeriod`（期間の番号・始まり・終わり）を足し、`noahPuzzlePeriod` はそれを呼ぶだけにした。表と migration は変えない（本番にパズルの記録はまだ無い）。
- アキラ決済の、利用者が作った Agent の使用（`agent_usage`）と買い切り（`purchase`）の会社の取り分を 10% から 0% にした（2026-12-11 の本人の決定「ゼロでいい。こっちは」。`AKIRA_DECIDED.takeBps` = 0、決済の実費は受け取る側。作業票 220 の範囲 A）。テスト台帳の注文の取り分も同じ率（`lib/sky-commerce.ts`）。Sky の Stripe の道は 10% のまま。[PR #347](https://github.com/iceiceice999/rock/pull/347)
- 応援を足した（作業票 284）: 額は自由（1 円〜100,000 円・後払いの月の上限の中）、行き先は作った人、会社の取り分 0（決済の実費は受け取る側）、後払いの明細に載せて寄港日にまとめて請求、お礼はニューロン（1 人 1 日 10,000 まで）。表 `noah_supports`（migration 0086）・`lib/noah-support*.ts`・入口 `support.create`/`support.cancel`/`support.summary`（`/api/noah/akira`）・詳細の「応援する」（`components/noah-support-line.tsx`）。設定 `NOAH_SUPPORT` は閉じたまま。[PR #347](https://github.com/iceiceice999/rock/pull/347)
- 名義を売った時の 16% のうち、遺伝子の作者の分を帳簿につないだ（作業票 290）: 親と子を結ぶ表 `noah_agent_parents`（migration 0085。足すだけ）、祖先の作者を代ごとに引く `lib/noah-lineage-creators.ts`（5 代まで・1 代 1 回の問い合わせ・輪で止まる・作者の無い親の分はタンク）、手数料の入金の取引の中で会社の口から作者の口へ渡す（`markPaid`）。今ある記録（登録した組み合わせ）から行を作る道具 `scripts/noah-agent-parents-backfill.mjs`（確かめと SQL を作るだけ。当てていない）。本番の流れで親子を書く所は、まだ無い（PR 本文の「本人が決める事」）。設定・本番 D1 は触っていない（PR #346）。
- 作業票 290（祖先の作者を引く関数と、足りない記録。作業票 278 で帳簿につなげなかった「遺伝子の作者の分」の土台）を足した。文書だけ（main へ直接ではなく PR）。
- ニューロンの確定は「使った」か「全部戻した」の先に決まった方が勝つ形にした: 仕事の記録の `noahRemote.cloud.neuron.settled` を条件つきの更新で 1 回だけ決め（版を 1 つ上げる）、「不明」・時間切れで全部戻した仕事に遅れて結果が届いても、台帳にも後払いの明細にも書かない（会社が持つ）。migration なし（`lib/noah-cloud-api.ts`・`tests/noah-neuron-cloud.test.mjs`。[PR #343](https://github.com/iceiceice999/rock/pull/343)）。
- ニューロンの取り置きの競り合いの穴を直した: 同じ依頼 ID を同時に（違う入力で）送った 2 つ目が、勝った仕事の取り置きを全部戻せた。作れなかった時は、保存された仕事に払い方が書いてある時は戻さず、書いていない時だけ戻す。実行器へは保存された仕事の払い方で送り、失敗・不明に書き換えられなかった時は戻さない（`lib/noah-cloud-api.ts`・`tests/noah-neuron-cloud.test.mjs`。[PR #343](https://github.com/iceiceice999/rock/pull/343)）。
- ニューロンの有料の仕組みを足した: 数え方（実費 ÷ 0.000011 ドル、超えた分は実費 ＋ 5.5%）・eSIM の人に月 100,000（計算枠の台帳の grant/base、月に 1 回）・クラウドの仕事の取り置きと確定（spend → 預かり口 → fee・refund）・超えた分をアキラ決済の cloud_usage の行へ・かぶりのニューロンを台帳へ・メニューのニューロンのカードの 3 つの数（`lib/noah-neuron.ts`・`lib/noah-neuron-meter.ts`・`lib/noah-cloud-api.ts`・実行器の `funding: 'ledger'`）。設定 `NOAH_NEURON_PAID` は閉じたまま（作業票 283、[PR #343](https://github.com/iceiceice999/rock/pull/343)）。
- こどもの Ark と年輪を足した: 親（eSIM の人）が、呼び名と生まれた年月だけで、こどもを 6 人まで登録する。年輪は月に 1 つ、18 歳の誕生月まで。設定 `NOAH_ARK_CHILDREN` が開いている時だけ、こども 1 人を定期便の等分の 1 人として数え、その分を親の受け取りに足す（閉じている時の締めは今と同じ）。表 2 つ（migration 0084 `noah_ark_children`・`noah_ark_rings`）・入口 `/api/noah/ark`・定期便の画面の「Ark」の箱・専門家への質問 Q57〜Q59（作業票 286、[PR #344](https://github.com/iceiceice999/rock/pull/344)。設定は閉じたまま。本番の D1 には当てていない）。
- 続けて任せる Agent（自分用 Agent を、決めた時刻と出来事で、くり返し動かす）を足した（作業票 290、PR #340）。表 5 つの migration `0083_noah_standing.sql`（`drizzle/`・`drizzle-main/`）、本体 `lib/noah-standing-engine.ts`・保存・入口 `/api/noah/standing`（Agent の絞り込みは `personalAgentId`）・合図（`/api/noah/automation/tick`）、画面の部品 3 つ（自分用 Agent の画面・実行中の画面・開いている間だけ進める部品）。設定 `NOAH_STANDING` は閉じたまま。本番の D1 には、まだ当てていない（[設計](docs/noah/standing-agent-20261213.md)・[仕様書 290](docs/noah/spec-290-standing-agent.md)・[サービスの設計書](docs/services/noah-standing.md)）。
- Noah のホームの既定の一覧で、動く表紙（動画・GIF）のカードを、言葉と登録の有無を問わず、全部、一番上に集めた（本人指示 21:49。`lib/noah-agent-directory-api.ts`・`lib/noah-pin-video.ts`・仕様書 251 の 1.3・1.4・試験。[PR #348](https://github.com/iceiceice999/rock/pull/348)）。

- Noah の Agent「手放す物を見分ける」を足し、版 1.1 で完成品にした。本人の PC のファイルを「今のわたし」のカードと 8 つの問いで「手放す・迷う・残す・守る」に分け、承認した物だけ `_手放す候補` へ移す（消さない・元に戻せる）。判定の AI は PC の中の Ollama の Gemma 4 だけ（メモリーで自動に選ぶ。クラウドの道は消し、Ollama のクラウドのモデルと、この PC の中の物と確かめられない AI は断る）。結果は来た順に出て止められ、迷う物は本人が三択で決め、移す前にお別れのことばを出す。起動は「Noah 手放す物を見分ける.command」1 回。部屋の物を写真で見分けるメモも足した。考え方は `docs/noah/letting-go-philosophy.md`、実装は `toolkits/noah-letting-go/`、詳細は `/noah/tools/noah-letting-go`。Mac での受入は作業票 278（[PR #329](https://github.com/iceiceice999/rock/pull/329)、作業票 277）。
- たまごとパズルの白虎 20 枚の絵を `public/noah/characters/`（WebP、合計 約 483KB）に置き、相棒のページのパズル（1 枚の絵を `background-size: 300%` で 9 つに切る。そろったら 1 枚の絵）と持っているキャラクターの箱に絵を出した。絵が読めない時は塗った箱に戻る（作業票 281・282 の続き、[PR #341](https://github.com/iceiceice999/rock/pull/341)）。
- mii の noah-lite にUSB切断中のADC測定・保存とMacでの同一Job回収を追加（main直接反映用、仮想USBで検証。実機未接続）。
- 仕様の年表: 今日入った実装に合わせて 8 点の状態を「コードあり」に直し、点に「2 つ目の分野」（`also`）を付けられるようにした。外のサービスを手本にした決定 51 点と、チャット・音声の決定 21 点が、その分野のページにも出る（`add --also`・`open`・`check` も対応。合計は点を 1 回だけ数える）。
- Noah に画面の「時代」（`data-era`）を足した。`?era=showa` で昭和のパソコン（黒地・8 色・等幅・1 列に番号・一番上の 1 行）、`?era=2027` で今の画面（`lib/noah-era.ts`、`components/noah-service-shell.module.css` の `.shell[data-era="showa"]` の節、`components/noah-era-banner.tsx`、見本 `design/references/components/noah-era-showa.html`）。設定 `NOAH_ERA_SPLIT` は閉じたまま（作業票 280、PR #333）。
- お金の決まりを 4 つ直した（作業票 278）: 寄港日（満月の日と次の日の 48 時間。`lib/noah-port-day.ts`）にだけ払い出しの実行と月の請求の集金を行う（`portDayOnly`。月の明細の期限は寄港日から数え、待つ間に未請求がしきい値に届いた人は寄港日でなくても集める）、会社の取り分が 0% の行は決済の実費を受け取る側が持つ（`pspBearerZeroTake`）、名義を売った時の 16% の遺伝子の作者への内訳の式（`akiraLineageShares`。祖先の作者の記録が名義につながるまで、帳簿は動かさず `detail.lineage` に記録のみ）、手数料の最低 5,000 円を外す。「お金」の画面に次の寄港日を 1 行。D1・設定・Stripe の呼び方は変えていない（PR #334）。
- Pass（つなげると付く番号つきの券）を足した: 詳細の「接続」の下に「Pass No.○・枚数」の 1 行（`lib/noah-pass.ts`・`components/noah-pass-line.tsx`。接続の表だけから数え、表も列も足さない）。つなげる数は有料で無限（`NOAH_PLAN_CARDS.paid` を `null` に、残りの枠の `limit` は `null` 可）。有料の読み方に eSIM の利用権を足した（`lib/noah-plan-server.ts`。切り替え `NOAH_PLAN_LIMITS` は閉じたまま）（作業票 279、PR #337）。
- 相棒のページ（`/aries?from=companion`）に、毎日のパズル（3 × 3・今日のピース・残りの日数）、たまご（券・かえす・出る割合の表）、持っているキャラクターと「相棒に着せる」を出した。設定 `NOAH_CHARACTERS` が閉じている時は何も描かない（作業票 281 の 2.5、[PR #339](https://github.com/iceiceice999/rock/pull/339)）。
- キャラクターのたまご（割合 5/25/70・天井 30）と毎日のパズル（9 枚・22 日以内）の、データ・純関数・表 6 つ（migration 0082）・入口 `/api/noah/characters`・かぶりのニューロンを足した（作業票 281、PR #335。設定 `NOAH_CHARACTERS` は閉じたまま。画面は次の PR）。
- 白虎20絵柄と Eve 3絵柄の作画、[比較ページ](design/noah-mascot/index.html)、[作画記録](design/noah-mascot/README.md) を追加（作業票 282、[PR #338](https://github.com/iceiceice999/rock/pull/338)）。
- 2 つ目の波の作業票を足した（283 ニューロンの有料の仕組み・284 応援・285 Cabin・286 こどもの Ark と年輪・287 予測の賞・289 年表の「まだ無い」「設計書だけ」を確かめて作る）。設計書 `docs/noah/pass-cabin-ark-20261213.md` の 4 章に、貯まるニューロンの台帳は今ある計算枠の台帳である事と、使う順を足した。コード・試験・本番は変えていない（PR #336）。
- 仕様の年表を足した（task 277）。決定の記録の 813 点を分野ごとに並べ、README の一番下・`docs/timeline/`・全体図に出す。`scripts/spec-timeline.mjs`（sync・check・open・add）と試験を足し、`repository:check` に検査を入れた（PR #332）。
- 本人の答え（18:54）を受けた設計の正本を足した。[Pass・Cabin・Ark・寄港日](docs/noah/pass-cabin-ark-20261213.md)（名前、無料と eSIM の画面、ニューロンの有料の仕組み、寄港日、決済の実費、16% の内訳、証券に当たらない Cabin、こども、たまごとパズル、予測の賞）、[白虎と Eve のキャラクター](docs/noah/byakko-and-eve-character-20261213.md)、[なぜ決めた事を見落としたか](docs/noah/why-a-decision-was-missed-20261213.md)。決定の記録に 16 行（1 行に 1 つの話題。会話だけに残っていた 7 件の補いを含む）。作業票 277〜282。コード・試験・本番は、この変更では変えていない（PR #331）。
- 「持っている人だけがつなげる」を負けない形にする案の下書きを足した（本人の依頼 15:26 の音声メモ。`docs/noah/drafts/stake-ark-esim-character-20261213.md`）。つなげるために持つ物と値上がりを待って持つ物を分け、生まれた時に持つ物を全部の Agent の束（定期便を受ける権利）にし、会社の利益を eSIM、大きく払う所をキャラクターに置く案。本人への質問 16 件。決定ではない。コード・試験・本番は変えていない（PR は本人の返事の後）。
- メール用の Noah の画像 6 枚を `docs/assets/readme/mail/` に足した（本物のホーム画面を写した `noah-live-site-1472.jpg`、Noah の印 `noah-lockup.png`、金属の鍵が回ってボタンが出る `noah-master-key.gif`、小さい印 `noah-admin-structure.png`・`noah-admin-change.png`・`noah-admin-spider.png`）。コードは変えていない。PR #328。
- mii の画像 4 枚の JPG 版を `docs/assets/readme/mail/` に足した（WebP を表示できないメールの読み手でも出るように。元の WebP・PNG は変えていない）。
- Noah の Agent 詳細で、確認日を端末の時刻帯で表示する処理を初回描画の後に移し、サーバーとの日付の違いで React #418 が出る問題を修正（main へ直接反映）。
- mii の画像 4 枚の JPG 版を `docs/assets/readme/mail/` に足した（WebP を表示できないメールの読み手でも出るように。元の WebP・PNG は変えていない）。
- avoado.si Sites の保存版 398（source `8fddec46518691e61fb47843c1cf8a5d4218eb6b`、最新 main `5156e4fab923baaf12a5d3beadc56ac0c4e9b806`、tree `98793347b3ae31460c4d19bc70b54f5bdb8670c6`）を作成したが、Sites の依存関係検査で公開失敗（`file:vendor/braces` が unsupported）し、本番は版 396 のまま。`noah:prod:check` は Playwright 不在で開始できず、390/1280 px の本番受入は未測定。
- avoado.si Sites の保存版 399（source `d04f7a12926847d41d5795026dc870819b8b83c0`、最新 main `ea48879b0353d352b5d89ac0827bd5443f889657`、tree `35cc16535352d67422be52daabbec092983f1ad3`）を作成したが、Sites の依存関係検査で公開失敗（`file:vendor/braces` が unsupported）し、本番は版 396 のまま。`noah:prod:check` は Playwright 不在で開始できず、390/1280 px の本番受入は未測定。
- README の Eve の節に「エージェントエンジニアリング」の定義を足した（本人の指示）。定義（つなぎ目と、困りごとが消えた証拠までを設計する技術）、公式、3 つの層、他社の同じ言葉との違い、設計書へのリンク。目次にも 1 つ足した。README は 199 行。`docs/products/eve.md` に記録。実装は変えていない。
- 掲載中の Agent の詳細を、予測市場の詳細ページの並びに変えた（題名 → 月の札 → チャート → 月の行 → ルール → 口コミ・持ち高・売り買いの記録 → 今ある節 → 下に貼り付く「つなげる」の帯。幅 1024 px 以上は右に売り買いのカード、狭い時は下からの板）。予測市場の入口に、読むだけの履歴・量・持ち高の上位・新しい注文・ほかの Agent の市場を足した。掲載していない Agent の詳細は変えていない。migration なし。公開と本番の確かめはまだ（task 276・[PR #323](https://github.com/iceiceice999/rock/pull/323)）。
- Eve の Agent 作成役を、負の台帳・解消の証拠・道の選定から始める手順に修正し、不足する部品を既存の Eve ビルドで生成できるようにした（作業票 275、main へ直接反映）。
- Eveのビルド用LLMを提供元と利用状況付きのメニューから切り替え、モデル管理を開けるようにした（task 194、mainへの直接反映）。
- Eve の組み合わせを作る Codex エージェントを追加し、Noah の遺伝子の式で親・版・働く単位・眠る単位を確認できるようにした（作業票 275、main へ直接反映）。
- Eveの通常ビルドで、クラウドとMacのモデルを固定例題で小さい順に試し、通過したモデルで自分用Agentの手順を作る（task 194、mainへの直接反映）。

## 2026-12-12
- Noahの[相棒キャラクターの下書き](docs/noah/drafts/favorite-character-agent-20261211.md#2026-12-12-の調査結果)に、他社IPの利用方法ごとの許諾範囲と作品別の公式窓口を追記（mainへ直接反映）。
- miiのESP32-S3内蔵温度センサーからMacへ実測を取り込み、Eveでの保存とNoahでの同一Job再開・取消をローカルD1で受入（mainへ直接反映）。
- miiの内部設計を改訂。固定4 Tower・Hub・表示層と可搬Core、Eve・Noahの共通OS、USB実測から実機受入までを[29章](docs/mii/design/29-internal-architecture.md)に記録（mainへ直接反映）。
- 作業票272の実装・検査と残件を履歴の台帳・報告に記録した（[PR #318](https://github.com/iceiceice999/rock/pull/318)）。
- NoahのAgent詳細に無料ポイントの予測市場を追加。売買・残高・月次の結果判定と精算をD1に記録する（0081・[PR #317](https://github.com/iceiceice999/rock/pull/317)）。
- Noahの既存詳細に継承記録、名義取引とAgent別の予測リーグを組み込んだ（[PR #317](https://github.com/iceiceice999/rock/pull/317)）。
- Eve の端末自己紹介・承認端末同期・端末別モデル選択・配置判断を実装した（task 194・[PR #307](https://github.com/iceiceice999/rock/pull/307)）。旧 Pixel の payload/confirm は維持し、D1 migration・実機/署名・本番課金は未実施。
- Noah の X いいね係 S を実装候補として追加。owner-only `like.create` の署名/CRC、v2の `like.read` 同意、0080 の足すだけ台帳、保護投稿・明示時刻・重複・日次上限・安全な振り分けとプロフィール表示、純粋な既存経路ハンドオフ計画を偽応答で確認した。X本番購読・Webhook・D1適用・送信・課金は未実施（task 230、PR作成前）。
- Noah／Eve の機能を既存ページ内に置く画面構成の方針を設計正本と実装の入口に記録（main へ直接反映）。
- Noah の X いいね係 S を実装候補として追加。owner-only `like.create` の署名/CRC、v2の `like.read` 同意、0080 の足すだけ台帳、保護投稿・明示時刻・重複・日次上限・安全な振り分けとプロフィール表示、純粋な既存経路ハンドオフ計画を偽応答で確認した。X本番購読・Webhook・D1適用・送信・課金は未実施（task 230、PR作成前）。
- Eve の端末自己紹介・承認端末同期・端末別モデル選択・配置判断を実装した（task 194・[PR #307](https://github.com/iceiceice999/rock/pull/307)）。旧 Pixel の payload/confirm は維持し、D1 migration・実機/署名・本番課金は未実施。
- Instagram の長期トークンを期限前に更新し、期限切れの場合は Noah の SNS 一覧から同じアカウントを再接続できるようにした（PR #315）。
- Noah の X・Threads・YouTube の公式 SNS 接続を追加し、X の停止と送信枠、YouTube の利用枠を確かめる 0079 を用意した。TikTok は対象地域と認可を待つ札を出す（作業票 236・PR #314）。
- Noah SNS の task 235 H を専用枝 `codex/noah-sns-open-20261212` で実装中。Slack の生本文署名・challenge・event id/thread、LINE の destination 別 channel secret・短命 replyToken の reply-only、メールの Cloudflare DMARC/loop guard と Gmail send-only を追加し、準備画面・3種の型・手順書・合成試験 10 件を保存した。実アカウント/DNS/本番 D1・Sites・外部送信は未実施。PR・独立 review・必須 CI・UI 実測待ち（task 235）。
- Noah SNS の task 235 H を [PR #308](https://github.com/iceiceice999/rock/pull/308) に実装した。Slack の生本文署名・challenge・event id/thread、OAuth の installer/bot ID の分離と選択チャンネル制約、LINE の destination 別 channel secret・短命 replyToken の reply-only、メールの Cloudflare DMARC/loop guard・HTML本文抽出と Gmail send-only を追加し、準備画面・手順書・合成 H アダプタ試験 71 件を保存した。対象試験、`npm run lint:product`、H 対象の型検査、390px/1280px の合成画面確認は成功。実アカウント/DNS/Gmail 同意・転送確認・本番 D1・Sites・外部送信は未実施で、転送確認メールの固定差出人は公式資料で未確認。
- Akira の並行承認の試験で、合成アカウント ID と公開役名を分け、競合の勝者に関係なく ID が応答に含まれないことを確認した（PR #310）。
- Noahのtask 176/177 Rを実装中（15入口の同意・端末IndexedDB/worker計算・Eveの本人限定R2頼み・日次build・ホーム/周期表の画面と試験）。同意撤回と古い画面の追記はIndexedDBのreadwrite transaction内で現在値へだけ適用し、日次CLIのstdout/実行記録は集計runだけに制限した。Eveビルド・Jevの合否・定期実行からの本番送信や合格済み部品の取り込みは未検収で接続していない。対象試験は `node --experimental-strip-types --test tests/noah-need-*.test.mjs tests/eve-need-*.test.mjs` で66件、最新mainからの置換PR [#312](https://github.com/iceiceice999/rock/pull/312) は検査中。mainへの反映・公開・実課金は未実施。

## 2026-12-11
- 18:17 の本人の答えを設計に入れた（PR #294）。決定の行を `docs/structure/07` に足した。公益の Agent の基金の設計書 `docs/services/noah-public-fund.md`、米国の紹介の設計書 `docs/services/noah-us-referral.md`、作業票 `codex/tasks/274-noah-detail-as-market.md` を書いた。**文書だけ。コード・試験・本番は変えていない。外への申込（団体・求人）は送っていない。**
- Agent の詳細を「値段の見える売り場」にする案と、応援・投資・寄付のお金の流れの下書きを足した（本人の依頼 17:08・17:59。`docs/noah/drafts/agent-market-main-and-support-flow-20261211.md`）。NPO を挟む案を米国と日本の決まりで調べ、本人に決めてほしい問い 13 件を書いた。**下書き。コード・試験・本番は変えていない。**
- Noah の検索0・近似結果の「その場で作る」判定を、受け取り箱・Pain・SNS・Chrome 拡張にも接続した（task 273・[PR #306](https://github.com/iceiceice999/rock/pull/306)）。後続入口とPainは実際の本人の一言を端末内で判定し、無い場所だけ `wait`、公式の口が無い Instagram 保存済み投稿は `unavailable` と受け取り箱への代替を示す。Inbox はカードを開いただけでは案内を出さず本人クリック後だけ既存 handoff、Pain は本人選択後の no-match／「どれも違う」だけで案内し、候補・戻る・コピーを保つ。SNS は既存6型へのローカル一致なら下書き、Chrome は質問・既存の道を保ち最終的な no-match の時だけ案内する。検索語・入力文をクリック前にURL・ログ・LLM・外部送信へ載せない。PR CIで対象試験・Chrome合成受入を確認中、main未反映。
- Noah の iPhone 入口 P を実装し、PR #303 を提出した（`NoahControl` の `OpenIntent` はアプリ内の押している間だけ話す入口、端末内 `evePainPlan`、Live Activity の行状態/4KB制限・更新・終了、URLと題名だけのShare Extension）。音声はファイルへ書かず、書き起こしは押している間のプロセス・メモリにだけ置き、端末内の道を作った直後に消す。許可待ちが離上後に返る古い押下を捨て、端末内認識が使えない時は同じ節の文字入力から本人が端末内計画を実行できる。共有候補は、本人が共有シートで既存の「Noah に送る」Shortcutを選んだ時だけtask 234の鍵つき受け口へ渡す（アプリは鍵・Cookieを保存せず、自動POSTせず、リンクをクエリに入れない）。既存のSafari・Text AutoFillは変えていない。XcodeGenとControl/Share/Appの署名なしSimulator build、Swift状態/共有試験は成功。実機・署名・APNs・公開は未確認・未実施（main反映前）。

- Noah の Chrome 拡張を追加（作業票 270・PR #304）。押した時だけ題名・リンク・見出しを端末内で読み、サイドパネルと頁の隅に処理状態を表示。Chrome 159 で画面・権限・4 状態を確認。導入は `toolkits/noah-in-place-extension/src/README.md`。
- Noah の市場の関係者判定に、認証済み account・用途限定 payment mark をつなぎ、帳簿行の時点の支払い印を不変に保存する足すだけの migration 0078、公開/直売の `title.agree` 再確認、端末認証値を未知として扱う回帰試験を追加。PR #305（K 候補、main 未反映・本番未公開）。
- Noah に、保存した動画を端末内の棚から「今日の分」に組む `/noah/clips` を追加する候補を PR #302 で提出した。YouTube の題名だけを oEmbed で読み、動画そのものは保存せず、公式 iframe・端末側の時計・localStorage のみを使う。対象試験14件・型検査・対象lint・map checkは通過。共有依存のキャッシュが `ENOSPC` になったため、ブラウザ・localhost production・全verifyは未実施。main未反映。
- Noah に本人専用の受け取り箱を追加（貼り付け・Android Web Share Target・SNS inbox・iPhone ショートカット受け口、0077 migration、`/noah/inbox`、写真の非公開 R2 保存）。本番 D1・iCloud 作成・公開は未実施（task 234・PR #296）。
- Noah の Agent 詳細で用途例・掲載説明を選ぶ `lib/noah-detail-guide.ts` の計算を既存の CallMCP ガイドへ追加し、掲載説明とピンの重複を用途節の 1 回へ整理した。設計書・製品記録・試験を更新。`node --experimental-strip-types --test tests/noah-detail-guide.test.mjs tests/noah-project-detail-ja.test.mjs`（7 pass）、`tests/noah-first-job-ui.test.mjs`（25 pass）、map check、typecheck、oxlint、390/1280px のローカル確認。本番への公開はまだ。PR #298。
- Noah の Agent 詳細で、用途例がある時にもピンの「渡す物→受け取る物」が詳細に残るよう直し、ピンだけの時は用途節に 1 回だけ出る回帰試験を追加した。`node --experimental-strip-types --test tests/noah-detail-guide.test.mjs tests/noah-project-detail-ja.test.mjs tests/noah-first-job-ui.test.mjs`（33 pass）、typecheck、oxlint、`git diff --check` を確認。PR #298 の追加コミット（main 未反映・本番未公開）。
- リポジトリ整理の残りを決めて、記録した（本人の指示 04:44「全部任せるから最後までやって」）。`docs/workstreams/10-git-ci-operations.md` の「正本5ファイル」を、今の検査が見る正本の名前に書き替えた。task 08（`lib/sky-*.ts` のフォルダ分け）はやらない。task 07 の残りは現行の bot 名を保持し、AMC の 1 本化はやらない（歴史的な改名候補表は残す）。push の決まりは枝 → PR → 自動検査成功 → merge にそろえた。引き継ぎ書と設計書は `codex/tasks/09-repo-tidy-finish.md`。製品のコードは変えていない。確かめた事: `node scripts/map.mjs check` が通る。PR #293。
- Noah の組み合わせの実行に、工程の役割と状態から作る「作業の 1 コマ」を追加した。文字の進み具合と成果への操作も表示する（task 232・作業票 272 行 N）。
- Noah の奥の入口で出典名の重複を省き、検索語が空の時の案内を折りたたむようにした。検索語の結合と一語ずつの絞り直しも追加（作業票 261・272 行 M）。
- 実装の枝と PR を main に入れ終えた記録を書いた（本人の 15:53「やって」）。入れた順は #283 → #268 → #270 → #286 → #287 → #258 → #250 → #267 → #288 → #289 → #290。migration は入れた順に 0072〜0076 へ付け替えた（中身は変えていない。本番の D1 には当てていない）。履歴の台帳 `docs/history/README.md` の 8 章、作業票の一覧（231・233・247・248 を ✅、古い 260 の行を消した）、`docs/noah/agent-market.md`・`docs/noah/model-shelf-design-20261211.md`・`docs/services/noah-sns-extension.md`・`docs/services/noah-link-page.md` の「未マージ」を今の状態に直した。
- Codex への指示書 `codex/tasks/272-codex-all-remaining-20261211.md` を書いた（本人の依頼 17:16「使わなかった設計書とか引き継ぎ書を全部完璧に実装して…全部codexにやらせてsol中で、luna maxに任せられるところは極力luna maxに」）。12-10〜12-11 の残り（PR #267・#288・#289、Noah の改善の段 2・3、作業票 09 続き・176・177・230・232・234・235・236・240・241・252・261 の一部・262・270・271、市場を開ける PR、「探して無い時に作る」）の順番、migration の番号の付け替え、本人に聞く予定だった問いの答え、本番の範囲を決めた。結果は `docs/history/20261211-codex-all-remaining-report.md` に Codex が書く。**コードは変えていない。**

- 旧リポジトリに残っていた依存更新を同期。ルートの cross-spawn 7.1.2 と terser 5.51.4、Cline ランタイムの node-forge 1.4.4 を lockfile に反映（mainへ直接反映）。
- Noahの相棒キャラクターと、データ共有・Agentの組み合わせに関する設計メモ2本を、下書きのまま main に保存（元の枝 `claude/favorite-character-agent-20261211`）。
- 本番 D1 への migration の決まりを直した（本人の指示 04:37）。足すだけの migration は、`AGENTS.md` §6 の 4 つを満たせば、その都度の許可が要らない。消す物・意味を変える物は、確かめるまま。`AGENTS.md`・`CLAUDE.md`・地図の定義（`data/repo-areas.json`）・`docs/structure/07`。本番にはまだ何も当てていない。
- Noah に「奥の入口」（`/noah/deep`）を足した（本人の指示 02:59「会話を元にメタ認知しながらそれぞれのトピックの仕組みを分析して…実装pushまでして」）。気になった文から探す言葉を取り出し、検索に出ない正規の場所（国会会議録・e-Gov 法令・PubMed・Crossref。拡張があれば arXiv）へ、本人の端末が直接たずねて、出どころの札（場所・番号・日付）を付けて並べる。言葉は Noah のサーバーへ送らず、URL・保存先にも残さない。正しいか誤りかは決めない。その場で出せない 6 か所（申請や登録が要る所など）は、言葉を入れた形で検索の頁を開き、5 か所は入口を案内する。「困りごとから選ぶ」から移れる。拡張（0.9.0）に、右クリック「Nöah で奥を見る」と、ポップアップの「奥を見る」「これ不便」を足した（文は URL に載せない。足した権限は contextMenus だけ）。会話の仕組みの分析は `docs/noah/deep-bridge-mechanisms-20261211.md`、決まりは `docs/noah/spec-260-deep-bridge.md`、地図は `node scripts/map.mjs noah deep`。本物の窓口で確かめた（国会会議録 5 件・法令 2 件・PubMed 5 件）。まだ: 本番への公開、本物の Chrome での拡張の一周、申請（本人がする事。国会図書館サーチ・e-Stat・CiNii・J-STAGE）。次の段は task 261、「今日の分」は task 262（task 260・PR #258）。

- Noah の改善の段 2「最初の成果まで」を入れた（本人の指示 03:32「全部完全にやって実装 push mergeまで」と 15:53「やって」。設計は docs/noah/spec-251-first-result.md）。その場で答える小さな Agent（こんだて・わりかん など）を一覧と検索に出し、日本語のホームの先頭を手で選んだ列（`data/noah-home-front.json`）にした。動画の表紙を付け替え、日本語の短い題を重ねた。読むだけの頁は、保存先の用意を待たずに描き、待つ間はカードの形を出す（本人が要る操作は、保存先ができてから送る）。スマホで初めて開いた人の、一覧が来た時のずれ（約 360px）を 0px にした。Agent の詳細を人の言葉に（道具 1,612 個の名前と 1 行、「頼むとこう返る」、同じ一覧は 1 回、使い方は 1・2・3、Noah の中で頼めない Agent は名前のすぐ下にそう書く）。本番の D1 はさわっていない（task 251、PR #290）。
- Noah の改善の段 1「見た瞬間を直す」を入れた（本人の指示 03:32「全部完全にやって実装 push mergeまで」。案は docs/noah/improvement-proposal-20261211.md、設計は docs/noah/spec-250-first-look.md）。表紙の日本語の題名を 3 行まで折り返す。「文字整形Agent（購入テスト）」は審査者にだけ出す。収益業務パックと FX のカードは最初の 30 枚より後ろ（準備中の物は出さない）。人数・王冠・コメントの数は 5 人から。検索が 0 件の時に、その場で答える小さな Agent・Eve・困りごとへ渡す。困りごとの見本を 3 つ替え、日本語の人には、ほかの国・ほかの言葉だけの道具を出さない。/noah の最初の HTML から暗い背景。戻るリンクを「ホームへ戻る」に、/noah/publish の旧名を Noah に、スマホの下を「ホーム／検索／保存」に、残りの枠を「今日の無料クラウド　残り N%」に、eSIM の題を「続けて使うための eSIM」に。「使い方」をメニューと、初めての人への 1 回だけのカードに。ホームの数（開いた人のうちカードを押した割合、検索のうち 0 件の割合）を、人を見分けない数だけ R2 に数える。本番の D1 はさわっていない（task 250、PR #288）。
- モデルの棚を、Eve の流れにつないだ（task 249、PR #286。本人の指示 04:02「設計書作ってopusに実装させてpush merge」と 15:53「やって」。設計は Claude Fable、実装は Opus）。**設定は全部が既定で閉で、今の動きは変わっていない。** 足した物: 棚の台帳（月ごとに 1 ファイル `data/eve-model-shelf/2026-12.json`。PR #268 の表は、その写しとして使う）、例題の組 4 つ（抽出・分類・統合・計画。各 10 問）と測る道具（`scripts/eve-shelf.mjs`）、Eve が新しい Agent の「つなげる LLM」を棚から選ぶ所（新しい設定 `EVE_SHELF_SELECT`）と選んだ理由の表示（広告枠で順が変わった時は必ず「広告枠」と出る。6 言語）、月の締め（PR #268 の表 `eve_step_shadow` から書き出した行を読んで、次の月の台帳を作る）。影の計算を仕事の記録に残す形は、PR #268 と重なるので取りやめた。**まだ 1 つも測っていないので、設定を開けても今のまま動く。** 自分用 Agent の成果には検収の記録がまだ無く、値段・掲載の段・学習の入口は、検収の仕組みができるまで動かない。設計書 `docs/noah/model-shelf-wiring-20261211.md`、引き継ぎ書 `docs/noah/handover-model-shelf-wiring-20261211.md`。
- 履歴の台帳 `docs/history/` を作った（本人の依頼 13:03「一回実装したものは履歴として見れるようにして…思考過程とともに分かるようにして、それぞれを Git に上げ直して」）。12-10 13 時〜12-11 13 時の 8 つの流れごとに、本人の言葉・一回実装した物・やめた案と理由・残っている事を書いた。文書だけの枝 4 本（`claude/model-shelf-handover-20261211`・`design-gaps`・`noah-sns-handover`・`repo-tidy-finish`）を merge で取り込み、実装の枝にしか無かった設計書・作業票・作業記録 34 ファイルを、中身を変えずに写した。正本の設計書 4 つ（Agent の市場・モデルの棚・SNS の拡張・リンクのページ）の「実装はまだ無い」などの古い行を、実装の到達点に直した。**コードと試験は変えていない。実装の枝・PR は main に入れていない。** migration 0072 を 4 本の枝が、作業票 247 を 2 本の枝が使っている事を、台帳の 3 章に書いた。PR 番号は PR 本文。
- main に無かった設計を 2 つ足した（本人の依頼 04:43「足りない設計あったら設計書に足して」）。(1) `docs/services/noah-agent-in-place.md`: 2026-12-08 に書いて push できなかった「使っている画面の上で、不便をその場で Agent にする」を戻した（PC の Chrome のサイドパネルと iPhone の入口。作業票 270・271。番号は 194・195 から付け替えた）。12-10〜12-11 の設計（拡張の「これ不便」・探して無い時に作る・作業の 1 コマ・SNS の拡張）との受け持ちの分け方を、末尾に足した。(2) `docs/services/noah-make-on-miss.md`: 12-10 の SNS の設計にあり、12-11 の書き直しで消えた「検索しても無い → Eve → 作る」を、全部の入口の設計として書き直した（設計の案。答えは 4 つ。「すぐ使える」と出してよい条件 5 つ）。調べた事と残りの手順は `docs/noah/handover-design-gaps-20261211.md`。**実装は無い。コード・試験・本番は変えていない。** 履歴の台帳と同じ PR で入れた。

- Noahのスマホ版ホームで2列表示と全画面表示の切り替えを確かめる試験と、カード配置に関する12月5日の本人決定を保存（task 140、mainへ直接反映）。
- 法人研修の初回利用を5人で確かめる匿名観察票、ローカル集計、18件の試験を追加（task 114、mainへ直接反映）。実利用者試行は未実施。
- Mac 側へ渡す紙 `docs/noah/agent-market-go-live-20261211.md` を書き、引き継ぎ書の 6 章の表を、手順 4〜9 の今の状態に直した（手順 4〜6 は PR #280〜#282 でマージ済み。手順 7 の migration は PR #283 で本人の判断待ち。手順 8 は未着手）。
- 予測リーグの段 2（記録と画面）を作った（task 224 の 4 章）: 表の下書き `docs/contracts/noah-forecast-league-v1.sql`（`noah_league_forecasts`。直せない・消せない・答え合わせだけ 1 回。賭け金・景品・換金の列は無い）、入口 `/api/noah/league`（`lib/noah-forecast-league-api.ts`・`lib/noah-forecast-league-server.ts`。`NOAH_FORECAST_LEAGUE=on` と、審査者か `NOAH_FORECAST_ALLOW` の人だけ。読んだ時に締まった月を採点）、画面 `/noah/league`、審査者の画面（`/noah/review/fund`）の「みんなの見込み」と設計書の 8.5 の条件。段 1 の関数は、作業票の例と合っていた（直していない）。試験 8 本（PR #282）。
- 名義と一緒に運用の権限を渡す所と、手入れの選び方を作った（task 223 の段 2。引き継ぎ書の判断 1〜3）: 売り買いの終わり（`tradeFinish`。入口と通知の両方）で、包みの持ち主を買った人へ・前の販売の条件を止める・設定を写す（つなぎ先は写さない）・手入れを「自分でする」に戻す（`lib/noah-title-control.ts`。途中で止まっても続きを書く）、載せた元の file を包みの持ち主も読める（`lib/noah-agent-store.ts`）、手入れの選び方（`lib/noah-title-care.ts`。既定は自分でする・Eve に任せるのは `careOpen` の時だけ・月の上限を超える手入れは持ち主に聞く・Jev の合格が無い入れ替えは断る・利用料は `agent_usage` の行）、表の下書き `noah_akira_care`・`noah_akira_care_log`、画面（お金の画面の「手入れの仕方」・売り買いの画面の引き継ぎの紙とつなぎ先の知らせ）。`careOpen` の既定は偽。試験 7 本（PR #281）。
- 名義の売り場を作った（task 222 の 2.1 の帳簿を読む所・2.3〜2.9）: `lib/noah-title-market.ts`（帳簿から名義の行を読む・関係者 3 種を外す・売れる条件・重要な事の紙の第 2 版・売りに出す `title.list`・「買いたい」`title.buy`（押した人だけが同意できる）・申し出 `title.want*`（1 人 1 つ・14 日・申し出た人の ID は返さない）・詳細の箱・一覧・運営の見張り）、外の記録の読み方 `lib/noah-title-market-facts.ts`、設定 `marketOpen`（`lib/noah-market-config.ts`。環境の値 `NOAH_MARKET_RULES`。既定は偽）、表の下書き `noah_akira_listings`・`noah_akira_wants` と売り買いの列 `invited_owner_id`・`handover`、画面（Agent の詳細の箱・`/noah/market`・運営の「売り場の見張り」。6 言語）。関係者を見分ける印と、本人の確認は、今の仕組みに無いので使っていない。試験 11 本（PR #280）。
- アキラ決済の月額と使った分の行を受け取る口と、定期便の取り込みを作った（task 216）: `lib/noah-akira-lines.ts`（行の番号の形・月額 `accruePlan`（同意が要る・定期便で差し引いた人には足さない R30・前の月の締めの前は待つ）・使った分 `accrueUsage`（終わった日だけ・月の上限を超えた分は請求しない）・使う前の確かめ `mayUse`・定期便の現金の取り込み `credit.teikibin`（定期便の行を先に払い済みにしてから帳簿へ。途中で止まっても続きを書く）・作った人の分 `credit`・監査 J17）、定期便の読むだけの関数 `planDeductionFor` と利用者の答えの `payoutVia`（`lib/noah-teikibin-store.ts`）、定期便の手入力の振込の番号で `akira:` を断る 1 行、定期便の画面の「受け取り残高に入れました」、運営の画面の取り込みの押す所。`creditOpen` の既定は偽のまま。試験 7 本（定期便の試験に 1 本）（PR #278）。
- アキラ決済の払い出しを作った（task 214）: `lib/noah-akira-payout.ts`（道を決める・外の実費の数え方・今の実数の見積もり・下書き・実行（預かり口へ移す）・送金（冪等キー `akira-payout:<番号>:<回>`。分からない時は transfer_group で読み直し、送り直さない）・運営の振込の記録（実額が分担より少なければ差を戻す）・失敗とやり直し・止める・Stripe の送金の実額と戻す額・突き合わせ・監査 J18）、送金の通信（`lib/noah-akira-stripe.ts`）、入口（`payout.*`・`reconcile`・`?payouts=`・`?export=`）、運営の画面の「払い出し」「突き合わせ」の箱。Noah の払い出しの手数料は 0 円。`payoutOpen` の既定は偽のまま。偽の決済会社で試験 8 本。Stripe のテスト環境での一周はしていない（PR #277）。
- 名義の売り買いの残り（task 217 の手順 11・13、task 221 の 3.4 の 8）: 銀行振込（明細が 50,000 円以上の時だけ「銀行振込で払う」。振込を待つ間は失敗にしない。本人の取り消し `pay.cancel`。`lib/noah-akira-collect.ts`・`lib/noah-akira-stripe.ts`）、売る前の見積もり（`GET ?titleQuote=`）、画面（「お金」の中の箱「名義の売り買い」と 1 件の画面 `?view=money&trade=`。`components/noah-akira-title.tsx`。運営の画面に「名義の売り買い」の箱）。口座の番号を入れる所は作っていない。偽の決済会社で試験。引き継ぎ書に判断 13（後払いの集金は、運営が押した時だけ）を足した（PR #276）。
- 名義の売り買いの中核を作った（task 217 に task 221 を当てた形）: 名義の記録（`first`・`trade`・`operator`）、売り買いの状態（申し出 → 同意 → 手付 → **売り手が 16% の手数料を先に払う `fee_paid`** → 残金 → その場で `done`）、仮の名義の間の預かり（`hold:title`）、終わった後の行と返金の行き先、取りやめと手数料の返し方（`lib/noah-akira-title.ts`・`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`）。設定に `brokerFeeTiers`・`brokerFeePayer`（`brokerFeeBps` は 1600）。見本 B4〜B7。判断 11 の試験の期待 3 つを直した。**銀行振込（217 の手順 11）と画面（手順 13）は、まだ**（PR #275）。
- アキラ決済の画面を作った（task 215）: 管理の中の「お金」（`/noah/manage/cloud?view=money`。`components/noah-akira-money.tsx`。受け取り残高・今月の利用・支払いが要る明細と「今すぐ払う」・明細と分け前レシート・支払い方法と月の上限・設定・払い出しの条件と同意・売上）、買う前の最後の確かめ（`components/sky-commerce.tsx`）、運営の画面 `/noah/review/akira`（監査・締め・集金・返金・帳簿・直し。危ない操作は下書き → 実行）。文は 6 言語（`lib/noah-i18n-akira.ts`）。`NOAH_AKIRA` が無い時は、タブも箱も出ない（PR #274）。
- アキラ決済の集金を作った（task 213）: 決済会社との通信 `lib/noah-akira-stripe.ts`（全部に冪等キー。鍵は realm と同じ種類だけ）、集金の進め方 `lib/noah-akira-collect.ts`（支払い方法の登録・後払いの集金（確定の前に番号を保存）・今すぐ払う・期限とやり直し `collect.due`・返金・不審請求・通知 `POST /api/noah/akira/webhook`）、不審請求の動きの式（`lib/noah-akira.ts`）。偽の決済会社で試験 11 本。**Stripe のテスト環境での一周は、まだしていない**（鍵が無い。紙 `docs/noah/akira-stripe-test-sheet.md`）（PR #273）。
- 今ある 300 円の買い切り（アキラ決済のテスト台帳）を、帳簿につないだ（task 212）: 確定で行・その場の明細・試験の集金・入金の取引を書き、返金で戻す（`lib/noah-akira-store.ts` の `purchasePaid`・`purchaseRefunded`、`lib/noah-akira-purchase.ts`、`lib/sky-commerce.ts` の 3 か所）。購入履歴と売上に分け前レシート（`components/sky-commerce.tsx`、`lib/noah-i18n-akira.ts`）。監査に J16。名義の単位は版を含まない `tool_id`（`akiraAgentRef`。判断 1）。`NOAH_AKIRA` が無い時は今までと同じ（PR #272）。
- アキラ決済の帳簿の保存と入口を作った（task 211）: `lib/noah-akira-store.ts`（行 → 明細 → 集金 → 動き → 受け取り残高 → 監査 J1〜J11。取引は 2 段で書き、途中で止まっても続きから書く）・`lib/noah-akira-api.ts`・`lib/noah-akira-server.ts`・`app/api/noah/akira/route.ts`・試験の台 `tests/fixtures/noah/akira.mjs`。試験用の決済会社（`akira_test`）でだけ一周する。`NOAH_AKIRA` が無い時は閉じていて、何も書かない。表は下書き（`docs/contracts/noah-akira-v1.sql`）のまま。07 に本人の許可（03:42・03:45）と Claude の仮の決めの 2 行、引き継ぎ書に判断 11・12 を足した（PR #271）。
- Agent の市場とアキラ決済の土台の、引き継ぎ書を足した（`docs/noah/agent-market-handover-20261211.md`。Fable → Opus。名義の単位は公開した包みの `tool_id`、などの判断 10 個と、残りの手順 0〜9）。コードは変えていない。
- 名義と一緒に運用の権限を渡すための、今の仕組みの読み取りと設計の案を書いた（task 223 の段 1。`docs/noah/title-control-design.md`。9 つの問いに、読んだ file と行つきで答えた）。コードは変えていない。Agent の持ち主が 4 種類の名前（載せた元・公開した包み・組み合わせ・遺伝子の記録）ごとに別々なので、名義の単位を本人に決めてもらう所で止めた。PR #257
- 名義の売り場の、通信しない関数だけを作った（task 222 の 2.1・2.2・2.9）: `lib/noah-title-income.ts`（`noahTitleIncome`。行の形 `NoahTitleLine` は、帳簿の `sale`・`refund_sale` と持ち主の手入れの請求から決めた）と `lib/noah-title-eligible.ts`（`noahTitleEligible`・`NOAH_TITLE_RULES`・`noahUnitOverlap`）。帳簿を読む関数・紙の第 2 版・表・入口・画面は、task 217 と帳簿の保存が無いので作っていない。PR #257
- 試算の評価額の段 1（task 203 の 3.1〜3.4・3.6）を作った: `lib/noah-agent-valuation.ts`（`noahMonthlyNet`・親からの見込み `noahPedigreeValuation`・検算 `noahValuationBacktest`。第 1 版の決まり `NOAH_WORTH_RULES_V1` でも検算できる）と、審査者だけの画面 `/noah/review/fund` の Agent ごとの行に、評価額を 2 つの元の数（Agent 全体の純収益から・名義に入る額から）で足した。名義に入る額は、アキラ決済の帳簿の保存が無いので「まだ記録がありません」と出す。式の型だけを広げた（`NoahWorthRules`。値と検査は変えていない）。3.5（予測の記録の migration）はやっていない。PR #257
- アキラ決済の名義の仲介の手数料を、段の表で出す式 `akiraBrokerFeeTiered` を足し、表の下書き `noah_akira_trades` に状態 `fee_paid` と列 `fee_payer` を足した（task 221 の 3.1・3.3。本番の D1 には当てていない）。3.2（決めた値を 16%・売り手に直す）は、今ある試験の期待を書き換える事になるので止め、本人の判断を待っている。3.4・3.5 は task 211・213・215・217 が無いので作れない。PR #257
- Noah の「SNS の拡張」と「リンクのページ」の引き継ぎ書を足した（`docs/noah/sns-and-link-page-handover-20261211.md`）。本人の指示（04:51「Fable の頭脳が要る部分だけを、今のうちに終わらせて」）による。本人の言葉と決定、確かめた事、今の状態（作業票 233・231 は別の担当が実装の途中で、ブランチ `claude/noah-link-page-20261211`・`claude/noah-sns-core-20261211` に保存）、残りの手順（確かめて main に入れる → 234・235・236 → 本番に出す許可を聞く）、先に決めた判断 16 個、本人に聞く問 16 個、main でも落ちる試験の一覧。実装は変えていない。
- 地図（`node scripts/map.mjs`）を手直しした。今日 main に入った新しいファイルが正しい話題に出るように、`data/repo-areas.json` に語を足した（Eve の `model` に `shelf`・`step`、Noah の `market` に `model-shelf` と設計の正本 `docs/noah/model-shelf-design-20261211.md`、Noah の `community` に `share-in`・`link`。話題が変わるのは 8 ファイル）。`AGENTS.md` §8 に、`CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md` は `.gitattributes` の `merge=union`（PR #259）が両側の行を自動で残す、という説明を 1 文足した。製品のコードと試験は変えていない。確かめた事: `node scripts/map.mjs check` が通る、`tests/repo-map.test.mjs` 11/11。PR #266。
- main の自動検査（`npm run verify`）で、2026-12-06 から落ちていた試験 33 件を直した（試験 11 ファイル。製品のコードは変えていない。試験は消していない）。27 件は、画面の翻訳（`1e975e45`）で部品が `components/noah-locale` を読むようになったのに、試験の読み込みの一覧に無かった物。共有の代役 `tests/fixtures/noah/locale.mjs` を 7 つの試験に足した。2 件（`noah-back-navigation`）は、メニューが管理の組を並べなくなった事（`b4cfac72`）と、件数が `{count}件` の文になった事に合わせた。4 件（`noah-detail-plain`・`noah-project-detail-ja`・`noah-ready-ui`）は、Agent の詳細の並び（`614a4eda`。本人指示 2026-12-06: 用途の図を上に、「安全のために」と「保存」を掲載情報の側へ）に合わせた（PR #261）。
- Opus が実装した 3 つを main に入れた。工程 1 件の値段と選ぶ順（`lib/eve-step-price.ts`・`lib/eve-model-shelf.ts`・`lib/eve-shelf-flags.ts`、PR #263）、学習の入口（`lib/eve-learning-gate.ts`、PR #264）、予測リーグの段 1（`lib/noah-forecast-league.ts`、お金を賭けない、PR #262）。どれも通信も保存もしない計算で、どこからも呼ばれていない。設定は全部が既定で閉。本番の D1 には何も当てていない。GitHub の verify は、main でもともと落ちている 33 件だけが落ち、新しく落ちた試験は 0 件（型検査と lint は通過）。
- 担当 Agent の定義の「読む物」を、地図の読み方に替えた（task 09。本人の指示 03:34「うん全部実装push mergeして」）。`.cursor/agents/*.md` 42 本・手で書いた `.codex/agents/*.toml` 41 本・生成される Bot 10 本が、今の `AGENTS.md` に無い「正本5ファイル」（旧版が最初に読む物として挙げる 8 つは合計約 1.7MB）や、80KB〜329KB の文書を丸ごと読むよう指示していた。`AGENTS.md` §1 の順で要る所だけ読み、役割の台帳は `jq` で自分の行だけ、大きい文書は `node scripts/map.mjs outline` で節だけ読む形にした。役割の中身・名前・`description` は変えていない。生成される 10 本は `scripts/project-bots.mjs` の 2 つの文を直して `npm run bot:update` で作り直した。地図は、話題を決める語の読み方を直し（役割の名前の後ろの `app`・`data` を話題の語として読む）、Noah に話題「market」を足した。task 08（`lib/sky` のフォルダ分け）は保留にした（PR #259）。
- 本人の決定（03:30）を受けて、Noah の SNS の拡張の設計を全部書き直し、リンクのページの設計を足した。**実装はまだ無い（この後に作る）。** SNS の拡張（`docs/services/noah-sns-extension.md`）: 入口は利用者が自分の SNS をつなぐ形だけ、対象はインスタ・Threads・X・YouTube・TikTok・LINE・メール・Slack、送るのは全自動（1 通ごとの確認は無く、代わりにルールの承認の確かめと機械の守り）、iPhone は共有シートのショートカットで受け取り箱へ送る。公式の頁で確かめた事を足した（X の自動化の決まり、Gmail の権限の区分、Cloudflare のメールの受け口、LINE の署名）。リンクのページ（`docs/services/noah-link-page.md`）: `avoado.si/u/<名前>` に Agent とリンクが並ぶ。作業票 231 を書き直し、233（リンクのページ）・234（受け取り箱と共有）・235（Slack・LINE・メール）・236（X・Threads・YouTube・TikTok）を足した。決定表に 1 行。
- 2026-12-11 の音声メモ（Eve の儲け所・他社 LLM の掲載枠・学習データ・計算の調達・会社の役割と独占）を整理し、仕組みの案を下書きとして足した（`docs/noah/drafts/eve-model-shelf-and-company-role-20261211.md`、索引は `docs/noah/README.md`）。決定ではない。コード・数字・07 の決定の表は変えていない。PR で提出。
- 上の下書きに、本人の答え6件（2026-12-11 02:49）を反映した: 研究機関向けの入口の案（3.4）、無料枠の一般の仕組みと Blackwall を調べた結果（4.2）、登記の事業目的と Google の裁判の読み方（5.1）、続きの質問（7章）。決定ではない。PR #253。
- モデルの棚の設計書を足した（`docs/noah/model-shelf-design-20261211.md`）: 工程 1 件の値段、掲載枠、学習の入口（判定の関数と表の案）、最初の専門家 3 つ、お金を賭けない予想の市場、計算の調達、今ある LLM の状態。本人の答え（2026-12-11 03:06）を `docs/structure/07` に 1 行足した。RTX PRO 6000 で差分 3 つの学習を測り（8.8 クレジット）、`docs/eve-swarm-design.md` の 6.7 に結果を足した。コードは変えていない。PR #253。
- 本人の答え（2026-12-11 03:41）を設計書と `docs/structure/07` に反映し、Opus への作業票 245（工程 1 件の値段と選ぶ順）・246（学習の入口）と、（予想の市場と最初の専門家は、main に先にあった作業票 224・241 に寄せた）起業向けの支援枠の申込の下書き（`docs/noah/startup-credits-applications-20261211.md`。まだ送っていない）を足した。PR #253。
- リポジトリの地図を作った（本人の依頼 02:36「最初に目次みたいなの観てそこから部分に飛んでそのさらに細部を編集する」）。`node scripts/map.mjs <役割> [話題]` が、役割 → 話題 → ファイル → 行の範囲の順に、開く所だけを小さく出す（定義は `data/repo-areas.json`。役割 22、Noah の話題 24・Sky 8・Eve 7・tools 10）。1 行が巨大なデータ（`data/noah-research-index.json` は 11MB が 1 行）を `.ignore` で検索から外し、全体検索の結果は「shelf」で 24.4MB → 0.23MB、「Eve」で 63.4MB → 1.4MB、「wallet」で 31.2MB → 1.0MB になった。`AGENTS.md` §1 を地図の読み方に替え、`CLAUDE.md` の人間側の設定メモを `docs/claude-code-settings-memo.md` へ移し、`docs/structure/09-repo-layout.md` を仕組みの説明に改めた。`npm run map:check` を `repository:check` に入れた。フォルダの移動はしていない（PR #256）。続きの作業票 `codex/tasks/09-agent-reading-map.md` を足した（担当 Agent の定義 81 ファイルに残る「正本5ファイルを読む」の指示を、地図の読み方に置き換える。コードは変えていない）。
- Agent の評価額と売買を作り直した（本人の指示「改良してめちゃくちゃ詳細に考えて」）。設計書 `docs/noah/agent-market.md` を足した: 評価額の元の数を「名義に入る額」にする、長く続いた記録は年数が 4.5 年まで伸びる、値を作る事への守り、手数料 16%・売り手が払う・手数料が先の順番、売れる条件、買った人が手入れの仕方を選ぶ、売り場、お金を賭けない予測リーグ。式は第 2 版（`lib/noah-agent-worth.ts`。第 1 版の検査 8 本は変えずに通り、第 2 版の検査 5 本を足した）。Codex の作業票 221〜224 と、弁護士への質問 Q51〜Q56 を足した。画面・お金・本番の D1 は、何も変えていない（`titleOpen` は偽のまま。[PR #255](https://github.com/iceiceice999/rock/pull/255)）。
- 本人の一任（02:31「全部最適なことをやって」）を受けて、開いていた問いを Claude が決め、記録した（任された既定）。**実装は無い。** (1) SNS の拡張: 審査の条件を公式の文書で確かめ直し（Live が要る、コメントの知らせは Advanced Access）、外へ送る反応は「承認したルールの写しと同じ文だけ」にし、最初の一歩を [task 231](codex/tasks/231-noah-sns-first-step.md) にした。(2) 作業の 1 コマ: 音声メモ（12-10）から設計 [noah-work-panels.md](docs/services/noah-work-panels.md)・見本 3 つ・[task 232](codex/tasks/232-noah-work-panels.md) を作った。(3) 冷える道: 設計にはまだ入れず、最初の試しを [task 241](codex/tasks/241-eve-cooling-first-test.md) にした（[PR #254](https://github.com/iceiceice999/rock/pull/254)。#251・#252 の中身も入っている）。

## 2026-12-10
- agent を丸ごと作らず「役割 × 分野」の空のマスだけを作る順を決める式（負の周期表。今のカード 140 枚で 95 マス中 70 が埋まり 25 が空）と、設計図を本人の過去の負に当てて、いつ動くかを決める式（過去で試す。毎週なら 70 通りを 0 円で試す）を追加（`lib/eve-need-cells.ts`・`lib/eve-need-replay.ts`、試験 8 本。設計 `docs/noah/spec-177-pain-table-and-replay.md`、つなぎは task 177。[PR #250](https://github.com/iceiceice999/rock/pull/250)）。
- Noah の「SNS の拡張」の設計の案を書いた（実装は無い。Meta への申請もしていない）。インスタの予約投稿・コメントへの自動の返事・DM で送った投稿からの作業を、公式の口だけで行う形。公式の文書で、できる事とできない事を確かめた（プロアカウントだけ、DM は 7 日以内に 1 通、保存の一覧は読めない、他人のアカウントには Meta の審査）。方程式は「きっかけ × 条件 × する事」（[設計](docs/services/noah-sns-extension.md)、[PR #252](https://github.com/iceiceice999/rock/pull/252)）。
- Eve のエージェントエンジニアリングの発明案「冷える道（三態と償還）」を、提案として足した（決定ではない。実装も測定もしていない）。道の 1 段ごとに気体（クラウドの大きいモデル）・液体（端末の小さいモデルと段の差分）・固体（LLM なしの決まった処理）の状態を持たせ、Jev の確かめに通り続けた段を下げ、落ちたら戻す。最初に多く払った人へ、後の人の節約から計算枠で返す。既にある研究（Microsoft の 2026-07 の報告ほか）との違い、捨てる条件 4 つ、規約を読む部品での最初の試しを書いた（[提案](docs/eve-cooling-proposal-20261210.md)、[PR #251](https://github.com/iceiceice999/rock/pull/251)）。

## 2026-12-09
- Noahの負の読み取りの解像度を上げた: 入口を15に（予定・メールの件名・買った記録・リマインダー・Noahでの結果・画面の時間・健康と家計の要約・自分の投稿・閲覧した頁の題名を追加）、負を10の欄で読む、意味の近さに ruri-v3-30m（int8）を使いカード140枚を前計算（47問で1位の正解35/35。今の照合は29/35）、役割の道を1〜3枚で組み地域で外す、Eveの設計図を7欄で出す（`lib/noah-need-{concepts,sources,embed,frame,route,engine}.ts`・`lib/eve-need-spec.ts`、試験26本を追加。設計 `docs/noah/spec-176-need-resolution.md`、画面とつなぎは task 176。[PR #248](https://github.com/iceiceice999/rock/pull/248)）。
- Eve の専門家の群れ（eve-swarm）を研究用に試作し、測った。共有の土台（Qwen2.5-0.5B）に分野ごとの差分（LoRA）を付けた専門家を振り分け役が選ぶ形は、大きい1体（1.5B）よりメモリー約半分・速さ約2倍だったが、正答率は届かなかった（3分野の平均 42.3% 対 59.6%）。設計と測定は `docs/eve-swarm-design.md`、書式は `docs/services/eve-swarm.md`、道具は `toolkits/eve-swarm/`、次は task 240。本番にはつないでいない（[PR #249](https://github.com/iceiceice999/rock/pull/249)）。
- X でいいねした投稿を Agent が読んで作業を進める「いいね係」の設計書と Codex の作業票を足した。読み方は X Activity API の `like.create` の通知を主にし、いいねの一覧は穴埋めだけ。コードはまだ変えていない（docs/services/noah-x-likes.md、codex/tasks/230-noah-x-likes.md、mainへ直接反映）。

## 2026-12-08
- Noahが、本人が許した信号（困りごとの入口・Eveへの話・Noahの検索・本人が書き出した検索履歴）から負を端末の中で推定し、消す部品を理由付きで3つまで先に出す式と、合う物が無い負をEveが作る順を決める式を追加（`lib/noah-need-signals.ts`・`lib/eve-need-birth.ts`、試験21本。設計 `docs/services/noah-need-signals.md`、画面と接続は task 176。[PR #248](https://github.com/iceiceice999/rock/pull/248)）。
- Eveがどんな端末にもつながる設計を足した。最終形から逆にたどった6つの段（アカウントが正本・端末の自己紹介・4種類のつなぎ方・動かす場所・端末に合う版のビルド・端末の道具）と既定案を `docs/services/eve-any-device.md` に、決定を `docs/structure/07` に、OS側の約束を `docs/structure/02-rockstaros.md` に書き、2〜5段目の実装の指示書を task 194 にした。コードは変えていない（[PR #247](https://github.com/iceiceice999/rock/pull/247)）。
- READMEを、初めて読む人と投資家・提携先のための入口に作り直した。冒頭に Noah・Eve・みんなの計算・mii を同格で並べ、各節を「見出し → 3 行以内 → 画像 → 1 行の説明とリンク」の型にし、見出しに「公開中／試行中／設計中」の札を付けた。画像は公開サイトの 12 月の実画面に替えた。READMEにあった検証記録の長い段落は `docs/products/` の製品ごとの詳細ページへ原文のまま移し、AGENTS.md §5・§8 の README の決まりを変えた（task 193、[PR #246](https://github.com/iceiceice999/rock/pull/246)）。

## 2026-12-06
- アキラ決済の帳簿の中核を実装し、決めた値25項目、計算の見本28件、固定シードの2,000通りを検証（task 210、[実装コミット df02750b2](https://github.com/iceiceice999/rock/commit/df02750b2bf47c585a3a0cfe5771491187bb30b8)）。
- Noahのプロフィールの仕事場で、追加したAgentが円卓を囲み、席ごとに作業状態を確認できるようにした（task 150、mainへ直接反映）。
- みんなの計算の審査者用監視APIで、台帳監査・待ち・端末・発行・移行履歴を読み取り、受付と旧版アプリの停止手順を記録（task 188、[作業枝](https://github.com/iceiceice999/rock/tree/codex/188-wip)）。
- Noahの利用状況の2画面に「みんなの計算」を追加し、本人の計算枠・月別の獲得と合格・端末数を表示。受付外には表示しない（task 181、[作業枝](https://github.com/iceiceice999/rock/tree/codex/181-wip)）。
- Noahの統計画面で言語切り替え後も集計表を描画できるよう修正（task 123、mainへ直接反映）。
- 計算資源共有で分類サンプル名と分類履歴の見出しを6言語に合わせた（task 123・140、mainへ直接反映）。
- Noahの本人用プロフィールに、追加したAgentの席と本人の仕事状態を表示する「Agentの仕事場」を追加（task 150、mainへ直接反映）。
- Noahの公開画面を日英で巡回し、Agent詳細、端末接続・クラウド、ガイド、データ回収、コミュニティなどの固定文言を6言語対応に変更（task 123、mainへ直接反映）。

- NoahのAgent詳細を、用途図解、詳細・操作、口コミ、掲載情報の順に統一。動くキャラクター表紙17本のGIF・WebPの画質を改善（task 129・137、mainへ直接反映）。
- Noah の合成獣を、絵のセット（十二支の 12 枚のイラスト）で出せるようにした（本人の指示 2026-12-06 00:07「この牛みたいにしたい」「12枚の写真を添付するたびに新たに全部それに従って更新されるようなファイルにしてほしい」。本番の画面には、まだつないでいない）。合体ラボ（Agent の合体を試すページ）をリポジトリに入れた（`design/noah-creatures/lab`。`npm run noah:lab -- --open`。1 つの HTML で動く）。ページの中で絵を 12 枚選ぶか、`--set <名前> --from <フォルダ>` で取り込むと、全部の個体がその絵で出る。合体した姿は、式では絵にできないので、画像モデルへの「絵の注文書」（渡す絵の並びと、指示の文）を式が作る（`lib/noah-creature-art.ts`。`out/noah-fusion-lab/orders.json`・`orders.md`）。描いた絵は、姿の鍵（`look-…`）の名前で置くと、その個体の絵になる。描くまでは、設計図を出す。この道具は、画像モデルを呼ばない（描く道具と枚数は、本人が決めてから）。絵の型は、全身が動物の絵と、頭だけが動物の絵（体は、服を着た人）の 2 つ。図形の絵（`lib/noah-creature-svg.ts`）は、1 つの札に同じ属性を 2 回書いていた所を直した（ページの中の見た目は変わらない。1 枚の絵として開けるようになった）。本人が絵を添付した時の Codex の手順を `codex/tasks/204-noah-creature-art-sets.md` に書いた。main が指示書の 190〜192 と質問の Q30〜Q32 を先に使っていたので、この枝の指示書を 200〜204 に、質問を Q47〜Q50 に付け直した。検査は `tests/noah-creature-art.test.mjs`（13）・`tests/noah-fusion-lab.test.mjs`（7）・`tests/noah-creature.test.mjs` に 1 つ。画面は、`npm run noah:lab -- --check` で、390px と 1280px を確かめた。[PR #238](https://github.com/iceiceice999/rock/pull/238)。

- NoahのSequential Thinkingを公式ツールの直接実行に切り替え、モデル消費を0トークンにした（task 125、mainへ直接反映）。
- NoahのHugging Face Agent詳細で提供元クラウドと結果の表示先を明示し、利用画面を直接開けるようにした。ブラウザに追加したAgentは「保存したもの」のボード画面から再訪できる（task 137、mainへ直接反映）。
- NoahのeSIM試算、登録ガイド、計算資源共有などで6言語の翻訳が反映されない文言を追加修正（task 123、mainへ直接反映）。
- Noahのメニューのクラウド残量をneuronカードに集約し、仕事・配給を計算資源共有へ移動。対象画面と共通UIの言語切り替えを修正（task 123・140・160、mainへ直接反映）。
- Noahの共通アカウントメニューからコンテストを外し、Eveの末尾に公開コンテスト一覧への案内を移した（task 175、mainへ直接反映）。
- みんなの計算の続きの設計書を足した（Codex へ）。本人の確認が Noah 用 eSIM の利用権に変わった事で出た穴を埋める設計: 共有は端末のトークンだけで続ける（端末の状態を読む口）、パソコンは「パソコンが鍵を作り、スマホが許す」形で登録する、本番の台帳を審査者の口から読む。Codex が自分で検証する型（落ちた試験の分け方、実測の記録の取り直し）も書いた。作業票 190〜192 を足し、188・185・174・183 を直した（docs/noah/compute-pool-next-20261206.md、codex/tasks/。コードは変えていない。mainへ直接反映）。

- Noah のプロフィール編集で外部リンクを追加・編集・削除・並べ替えできるようにし、公開プロフィールに保存順で表示（task 150、main へ直接反映）。

- アキラ決済の設計に、本人の決定（2026-12-06 00:12）を入れた。決定の記録（`docs/noah/akira-payment-decisions-20261206.md`）、決めた値の正本（`docs/contracts/noah-akira-v1.rules.json`）、作業票 220（率の切り替え。本人の一言の後だけ）を追加。作業票の番号を 190〜199 から 210〜219 へ動かした（main が 190〜192 を先に使ったため）。設計書・指示書・作業票 210〜219 を直した（払い出しは、Noah の手数料 0 円・外の実費だけ・事前の同意。月の上限は、利用者が保存するまで 0 円。明細の期限の数え方）。質問表の番号を Q33〜Q46 に直した（main が Q30〜Q32 を先に使ったため）。コードの変更なし。本物のお金は動かない（PR #244）。
- LTX Motion Studioの表紙を720pにし、動画の下に用途の図解を置いてから詳細、口コミ、掲載情報へ続く構成にした（task 129・137、mainへ直接反映）。

- みんなの計算の Codex の成果（task 186 の規約・task 187 の埋め込みページ）を Fable が検証し、main へ直接反映。検証で 3 点を直した: 埋め込みページが自分で戻る（状態の読み込みが 1 回失敗しても共有を止めない。error・closed・rest・signedOut の間は 60 秒ごとに読み直して idle を返す）、規約のページの条の番号、参加の画面の規約へのリンクの形。main だけで落ちていた試験 4 件の期待を、ログインの入口を eSIM の案内に変えた決定に合わせた。task 185 の引き継ぎを取り込んだ（本番の台帳は未確認）。検証は 2026-12-05 の夜から 12-06 の未明。記録は docs/noah/compute-pool-verification-20261205.md（lib/noah-compute-pool-embed.ts、app/noah/terms/、components/noah-compute-pool.tsx、tests/）。

- みんなの計算に会社口を追加し、公開入力の依頼、利用者優先の配布、見本報酬と独立した発行上限を実装（task 180、[作業枝](https://github.com/iceiceice999/rock/tree/codex/180-wip)）。

## 2026-12-05
- みんなの計算の参加操作を「同意して参加する」にし、直前に規約を表示する。規約版 v2、FAQ、弁護士への質問を最新 main に統合（task 186、[作業枝](https://github.com/iceiceice999/rock/tree/codex/186-main-integration)）。
- みんなの計算の埋め込みを既存の Android 連携と統合し、共有ルールの境界、停止時の割当返却、端末登録の再利用を検証（task 187、[統合の作業枝](https://github.com/iceiceice999/rock/tree/codex/187-main-integration)）。
- NoahのPCホームと検索結果に、Agentカードの最小列幅200px・下余白24pxを復元。1280pxで5列に戻す（task 140、mainへ直接反映）。
- 抜けていた公開プロフィールの記録を復元。作成したAgentの一覧と共有URL（`/noah/u/<id>`）を追加し、ローカル開発で本番の公開カタログを表示できるようにした変更（`cee6bc92e`、task 150、mainへ直接反映）。

- NoahのAgent詳細から自動推薦の関連Agent一覧を外し、表紙動画を操作バーなしの無音自動ループに変更（task 129、mainへ直接反映）。

- Noahのホームと「探す」から「このモーター使う？」の街角アンケートを撤去（task 140、mainへ直接反映）。

- Noahの検索候補の表紙をカード内に収め、検索欄に重ならないように修正（task 175、mainへ直接反映）。

- Noahの新規Agent登録で静止画の表紙をDepth Anything V2 Smallで320×180・5秒の往復GIFにする。Chessで初回7.82秒を計測（task 170、mainへ直接反映）。

- Noahの右上メニューをアバターに右揃えし、neuronカードからeSIM加入案内と「みんなの計算」へつないだ（task 140、mainへ直接反映）。

- Eveの見出しを「what do u want？」に変更し、「開発中のAgent」に設計案と登録下書きの再開を集約。Eveヘッダーの共通検索を撤去（task 130、mainへ直接反映）。

- Eveの見出しを「what do u want？」に変更し、「開発中のAgent」に設計案と登録下書きの再開を集約（task 130、mainへ直接反映）。

- Noahの共通ヘッダーを「Nöah」「学ぶ」に統一し、ホームの街角アンケートの表示と投票受付を終了（task 140・175、mainへ直接反映）。

- Noah の本人用プロフィールで作品一覧の下を Agent 管理、利用状況、公開プロフィールまたは端末・接続、最下段の探索リンクに分け、罫線でつないだ（task 150、main へ直接反映）。

- Noahの右上メニューから、トラと入力欄がある新しいEve設計相談を開く（task 130、mainへ直接反映）。

- NoahのロゴでAgent一覧を開き、特集を「学ぶ」へ移し、履歴・候補付きの検索を右上に統一（main へ直接反映）。

- Noah の本人用・共有プロフィールに、生成りの大見出しと人物画像を重ねたヒーロー、黒とボルドーの作品グリッド、罫線で続く管理リンクを反映（task 150、main へ直接反映）。

- Noahの利用者向けログイン・新規登録の導線をeSIM案内へ変更し、計算共有は既存の発行済みNoah用eSIM利用権で本人を確認するようにした。
- Noahのアカウントメニューで利用状況の入口を1つにまとめ、クラウド管理の「残りの枠」へ直接開く（task 94）。

- アキラ決済（お金の入口・帳簿・出口）の設計書、1 枚の仕様、表の下書き（`docs/contracts/noah-akira-v1.sql`。移行には入れていない）、計算の見本、Codex への指示書、作業票 10 枚（task 210〜219）、弁護士と税理士への質問の 7 章（Q33〜Q46）、下書き「お金の 3 つの働き」を追加。コードの変更なし。本物のお金は動かない（PR #244）。
- Noah の掲載数・利用人数を `/noah/review/stats` で公開し、PC ホームのパッケージ列の位置を記録（main へ直接反映）。

- Noah の Agent のキャラクターを、合体を重ねて進化する合成獣にするための式と検査を足した（本人の指示 2026-12-05 19:05。画面には、まだつないでいない）。記録（働く単位・親の hash・眠っている単位。合体しても何も消えず、血の割合の合計はいつも 1）`lib/noah-genome.ts`、姿（十二支の 12 の科・107 種。体を 12 の部位に分け、血の割合で配る。12 までの親は全部が姿に出る。3 代目は 2 代目と同じにならない）`lib/noah-creature-dex.ts`・`lib/noah-creature.ts`・`lib/noah-creature-svg.ts`、成長と評価（確かめた実績だけで、レベル・能力値・理論値・飾り。珍しさ。不動産の収益還元法と同じ形の、試算の評価額）`lib/noah-agent-worth.ts`、今ある系統の記録からの作り方 `lib/noah-genome-lineage.ts`。検査は `tests/noah-genome.test.mjs`・`tests/noah-creature.test.mjs`・`tests/noah-agent-worth.test.mjs`・`tests/noah-genome-lineage.test.mjs`（36 件）。設計と、参考にした物・本人が決める事 12 個は `docs/noah/agent-genome.md`。弁護士と税理士への質問を 4 つ足した（`docs/noah/legal-questions.md` の Q47〜Q50）。次の作業は task 200（画面）・201（台帳）・202（成長）・203（評価額。公開は専門家の答えの後）。本番への公開は、していない（[PR #238](https://github.com/iceiceice999/rock/pull/238)）。
- Noah の Agent に、分野ごとの種族（11）の顔を付けた。家系図（Agent の詳細と組み合わせの詳細の下）に、親・この Agent・子・孫の顔と「種族・何代目」、体と頭をどの親から受け継いだか、同じ混ざり方の数、更新の数を出す。一覧のカードの小さな顔も種族の顔にした（Noah の小さな Agent と Eve の顔は変えていない）。`lib/noah-species.ts`・`lib/noah-lineage-cast.ts`・`components/noah-agent-lineage.tsx`・`tests/noah-species.test.mjs`、設計は `docs/noah/agent-species.md`。手元の本番用ビルドを 390px・1280px で開き、日本語・英語・アラビア語・ホワイトモードで、はみ出し 0・44px より小さい押す所 0・画面の誤り 0 を確かめた。本番（avoado.si）への公開と本番での確かめは、していない（task 149 の第 2 段、[PR #238](https://github.com/iceiceice999/rock/pull/238)）。
- Eveのビルド入口をトラと音声・文章入力の画面に変更し、4つの作者向け操作をAgent作成後に移動。ビルド用LLMに自動選択と手動指定を追加（task 130、mainへ直接反映）。

- Noahのロゴで開くホームをガイドと特集のある公開ストアの構成に戻し、「探す」の縦長カード一覧を維持（task 175、mainへ直接反映）。

- NoahのクラウドAgentで、依頼前にAgent別のトークン消費の目安、依頼後に入力と出力の計上値を表示（task 125、mainへ直接反映）。
- 指示書 160（`codex/tasks/160-codex-chat-backlog.md`）に「PR とマージ」の表（15 の節と main の検査の直しの PR・状態。#243 まで）を足し、指示書の CHANGELOG の行の PR 番号（#218）と `codex/tasks/00-index.md` の 126・160 の行を、今の状態に直した（[PR #242](https://github.com/iceiceice999/rock/pull/242)）。
- Noahの公開ページは、ホーム・プロフィールを含めてアカウントメニューの項目と順序を揃える（task 140、mainへ直接反映）。
- Sky の Akira 接続・デモ・購入試験にある固定値4件を、`tests/sky-commerce.test.mjs` のパスと値が完全に一致する場合だけ SPIDER の例外に加えた。出所の記録と回帰試験を追加し、`spider.yml` が読むルールを検証対象のコミットに固定した。共通 Agent 詳細の関連欄とアイコンに合わせて既存試験を更新した（[PR #243](https://github.com/iceiceice999/rock/pull/243)）。
- ChromeのNöahロゴの一括管理が、ブラウザに保存された本人のセッションでも使えるようにする（task 157、mainへ直接反映）。
- 接続済み・取り込み済み・配布版を含むNoahのAgent詳細を、公開・Eve作成のAgentと共通の構成に統一（task 130、mainへ直接反映）。
- ChromeのNöahロゴで、登録Agentと同じ本人の接続済みAgentへの新しい委任をまとめて停止・再開する（task 157、mainへ直接反映）。
- Noahの旧探索URL・検索・カテゴリ指定から「探す」の一覧を直接開く（task 175、mainへ直接反映）。

- 公開の300円アキラ決済テストを、登録端末に紐づくNöah用eSIMの照合に切り替え、専用ログインページを廃止（task 78）。
- NoahのAndroid用入口が公開版359でHTTP 200に復旧したことを確認。Pixelで模擬eSIMの開通から成果までと、隔離環境で消灯中のCSV受信・返却を再検証し、本番の検証対象へ入口を追加（task 172・187）。
- Noahは左上ロゴから旧ホームを開き、「探す」からカテゴリ・街角アンケート・縦長のAgent一覧を開く。上部のAgent検索を復元（task 175、mainへ直接反映）。

- Noahの上部ナビゲーションから「ホーム」を外し、ロゴからホームへ戻る（task 140、mainへ直接反映）。
- Android版Noahに計算共有を実装。模擬eSIMで開通したPixel 10で消灯3分後にCSVの依頼を取得し、裏で計算してNoahへ返却。Androidの共有設定と依頼・成果に本番と共通のページを使用（task 172・187、mainへの直接反映）。
- Chrome版Nöahを横長のポップアップに変更し、ロゴのオン・オフで外部サイトの登録欄への自動入力を一括管理する（task 157、mainへ直接反映）。

- 300円のアキラ決済公開テストをNöahアカウントのログインに接続。ログイン後は同じAgentに戻り、購入と自動接続へ進める（task 78）。
- Chrome版NöahのポップアップをiPhone版と同じ背景写真と中央の丸いロゴスイッチに変更（task 157、mainへ直接反映）。

- Eveで作成した本人用Agentの詳細を、公開Agentと共通の表紙・名前・主操作・使い方の構成に統一（task 130、mainへ直接反映）。
- NöahのChrome版に、許可したサイトを開くだけで氏名と連絡先を入力する設定を追加。Appleなどから取り込んだラテン文字の氏名は英語欄にも使う（task 157、mainへ直接反映）。

- avoado.siのホームに、購入と自動接続を試せる300円のアキラ決済テストAgentの公開設定を追加（task 78）。
- Noahのクラウド管理のタブから「プロフィール」を、右上のアカウントメニューから「ホーム」を外す。プロフィールはアカウントメニュー、ホームはヘッダーのロゴから開く（task 140、mainへ直接反映）。
- Chrome版Nöahに、指定したサイトで登録欄を選ぶだけで普通の項目を自動入力する設定を追加（task 157、mainへ直接反映）。

- Noahのアキラ決済に自社テスト台帳を追加。300円Agentの受取先登録、購入、自動接続後の確定、失敗時の取消を検証（task 78、mainへ直接反映）。
- NoahのMCP Sequential Thinking紹介を公式npmパッケージに紐付け、既存のNoahクラウドから2.2.0へ接続できるようにした（task 120、mainへ直接反映）。
- Noahの公開ストアで、共通ヘッダーとホームの料金案内・カテゴリの見出しと説明・ガイド・各特集を、選んだ表示言語に合わせる（task 123、mainへ直接反映）。
- Eveの「設計を読み込む」に文章の貼り付けを追加。整理された入力・成果・手順・合格条件を確認してからAgentを作成できる（task 130、mainへ直接反映）。
- Chrome版Nöahのロゴボタンで登録Agentをオン・オフできるようにし、更新待ちの拡張に設定画面から更新を適用する操作を追加（task 157、mainへ直接反映）。

- Mac版ChromeのNöah設定に「自分のカードを読み込んで保存」を追加。macOSの連絡先から許可済みの自分のカードを反映する（task 157、mainへ直接反映）。
- みんなの計算の残りを Codex に渡す文書を足した。iPhone の参加アプリの設計書（コントロールセンターのスイッチ、アプリが前にある間は 3 分さわらなければ電池でも共有、充電中のおさそいの通知、測定を先に）、Codex への指示書（決定の表・止まる条件・順番・報告の型・足りない物の一覧）、計算共有の規約の下書き。本人の 2026-12-05 17:38 の答え（計算枠だけ・同意は規約に含める・0067 の許可・Mac は自社のサイト・Android は APK と Play・iPhone は測定を先に）を 07 と 2 つの設計書に記録。作業票 185〜189 を足し、172・173・174・180〜184 を手順つきに書き直した（docs/noah/compute-pool-iphone-app-20261205.md、docs/noah/compute-pool-codex-playbook-20261205.md、docs/noah/terms-compute-sharing.md、codex/tasks/。コードは変えていない。mainへ直接反映）。
- Pixel 10のVanadiumで模擬eSIMの専用入口を確認し、端末のCSV計算がMac側と一致して成果と計算枠に反映されることを検証（task 11、mainへ直接反映）。

- アキラ決済にStripe Accounts v2の受取先登録と、対象Agentへの自動接続後に仮売上を確定する処理を追加（task 78、mainへ直接反映）。接続失敗時は仮売上を取り消す。
- デスクトップChromeのNöah設定に、Appleの連絡先カードからの入力とAgent設定JSONの書き出しを追加（task 157、mainへの直接反映）。
- NoahのAgent・Toolの買い切り決済の表示名を「アキラ決済」に変更（task 78、mainへ直接反映）。300円のテスト用Agentでホーム掲載・模擬購入・MCP実行を確認し、Stripeの実テストを止めている条件を記録。
- Noah Harvest Gateの審査済み紹介を既存の収集機へ接続。公開Tor v3を含む出どころと検査・承認を版に紐付ける（mainへの直接反映）。
- 模擬eSIMの開通から、同じ利用者がNoahにサインインして参加端末2台の検収済み成果を受け取る試験を追加（task 11、mainへ直接反映）。
- Noah Communityの先頭をスワイプできる公開Agentのカルーセルにし、Agent画像の重なりとブログ目次のタップ領域を修正（task 175、mainへ直接反映）。
- Noah の棚を開ける前の確かめ（task 126 の 3.4）: 本番の公開の一覧を読み、置くカードの Agent が全部一覧にあるかと、受入（棚 3 段に 3 枚以上・2 工程以上 3 枚以上）に届くかを出す台本を足した。2026-12-04 の本番では、11 枚を確かめれば届く。棚の切り替えは閉のまま（開けるのは本人の答えの後。`scripts/noah-shelf-open-check.mjs`、[spec-110 の 22 章](docs/noah/spec-110-shelf.md)、[PR #241](https://github.com/iceiceice999/rock/pull/241)）。
- Noah のパッケージを動かす（task 126 の 3.3）: パッケージの中の「頼む」1 回で、Noah の頼む流れを役割の順に回し、前の工程の成果（最初の URL・同じ名前の ID・文）を次の入力にする。確かめが要る道具・つないでいない Agent・取り出せない入力では止まって知らせ、同じ Agent を 2 回まで試してから、カードに書いた次の候補へ替える。途中で止まっても工程ごとの成果は残る（`lib/noah-package-run.ts`・`lib/noah-package-run-api.ts`・`components/noah-package-run.tsx`、[spec-110 の 21 章](docs/noah/spec-110-shelf.md)、[PR #240](https://github.com/iceiceice999/rock/pull/240)）。
- Noah のホームの最初の列（task 126 の 3.2）: 棚に載ったパッケージを 1 列で並べ（PC は単発の一覧の上、スマホは本人の表紙の格子の最初のまとまりの後）、カードに中の Agent のアイコンを役割の順で出した。パッケージを押すと、役割ごとの Agent と順番・あなたが押す所・各 Agent へ送る物が見える。棚が誰にでも開いている時だけ出し、閉じている間はホームが棚を読まない（`components/noah-package-row.tsx`・`components/noah-package-page.tsx`、[spec-110 の 20 章](docs/noah/spec-110-shelf.md)、[PR #239](https://github.com/iceiceice999/rock/pull/239)）。

- Noah: 仕事を取ってくる Agent（公開の募集 → 条件 → 提案の下書きで止める。応募・送信はしない）と、受けた仕事を人と端末に分けて回し、1 件ごとの貢献（検証を通った計算・人の工程・紹介・判断）を台帳に残す一周。端末の計算はみんなの計算（#208）の依頼として回し、受けて分けるのは会社で受けてよい根拠（task 156）がある売り場だけ。右上の「…」に「仕事・配給」（仕事に参加する・スマホで参加する・仕事と配給の記録）。配給への反映はしない。`lib/noah-work-share*.ts`・`drizzle/0069_noah_work_share.sql`・`docs/services/noah-work-share.md`（指示書 160 の 4.10、[PR #234](https://github.com/iceiceice999/rock/pull/234)）。
- main の SPIDER / secrets を通るように戻した。ea1a4be7（iPhone の Safari とアプリの自動入力）の試験の台本 `scripts/test-noah-ios-safari-browser.mjs` にある作り物のつなぎの鍵 `af1.synthetic` を、その道と値の完全一致だけ許す決まりを `.github/spider/gitleaks.toml` と出所の記録に足し、`spider.yml` の決まりの ref をその commit に留め直した。あわせて、ffa76f865・7f838813b の後に main だけで落ちていた試験 2 つ（ホームの検索が「なにがほしい？」の欄だけになった件、メニューが「端末・接続」を除いて並ぶ件）を、今の作りに合わせた（ToolKit の置き場所は main の 02f5d0cf4 が、bb9736536 の後に古くなった試験 2 つは main の 4c0b9c786 が直したので、この PR からは外した）（[PR #237](https://github.com/iceiceice999/rock/pull/237)）。
- Noahのオフライン虎ゲームを中くらい版と激ムズ版の中間に調整。ハトに当たるとゲームに赤い文字を重ね、コインを無料クラウドの月1%の加算枠につなぐ（task 100、mainへ直接反映）。
- みんなの計算の第2段の設計書を足した（Opus への引き継ぎ）。会社の仕事を参加端末へ流す道、どの端末も裏で動かす方法（iPhone以外は蓋を閉じても動かす）、計算共有のスイッチと同意、利用状況の「みんなの計算」の枠、端末の中のモデル、稼ぎ方の今の状態、足りない物をまとめた。本人の決定を 07 に記録し、task 180〜184 を足し、task 172〜174 を直した（`docs/noah/compute-pool-always-on-20261205.md`・`docs/noah/compute-pool-design.md`・`docs/services/noah-compute-pool.md`・`codex/tasks/172〜174・180〜184`、main への直接反映）。
- Noahの「端末・接続」を「操作の設定」に統合し、旧URLを転送（task 140、mainへ直接反映）。
- Noah公開ストアのHome／Community／Blog／Contests／4ガイドを結ぶ共通ヘッダー、公開URL境界、404／410回帰、読み取り専用の操作一周検査を追加（task 175、mainへ直接反映）。公開検証は[当日の日報](https://www.notion.so/42c237ac1870810c9226c4c73aee06d5)に記録。
- Sky決済APIで操作名とHTTPメソッドを先に確認し、未知の操作は404、未対応のメソッドは405を返す（mainへ直接反映）。ライセンス受取と実決済の接続設定はtask 151に記録。
- デスクトップChromeの拡張機能メニューに追加できるNöahの名前と会社ロゴをChrome版に設定（task 157、mainへ直接反映）。
- Noahのライセンス取得・確認APIで入力を接続設定より先に検証し、入力不足や形式不正にはHTTP 400を返す（task 151、mainへ直接反映）。
- Noahホームの検索を「なにが ほしい？」に一本化し、ヘッダーの検索欄を削除（task 140、mainへ直接反映）。
- Noahのクラウド管理の初期URLとメニューを「残りの枠」の同じURLへ統一（task 150、mainへ直接反映）。
- NoahホームのOllamaカードから本番のモデル管理画面を開けるようにした（task 130、mainへ直接反映）。
- NoahホームのOllamaで準備した対応モデルをEveのビルド候補に加え、書き出した相談JSONから設計案を開けるようにした（task 130、mainへ直接反映）。
- みんなの計算: 寝ている間の参加を広げる案7つ（朝まで便・iPhoneのおやすみ時計・引き出しのスマホ・同意をプランと明細に・生活の時間の差・Macが自分で起きる・眠らない端末）を、設計の 7.8 と 13章の16〜21 に案として足した（`docs/noah/compute-pool-design.md`、main への直接反映）。
- Noahの全画面ロードで花形ロゴを中央に揃え、オフライン画面の中央に「Nöah · オフラインです」を表示（task 100、mainへ直接反映）。Chromeの390px・1280pxで確認し、読み込み・オフライン関連10試験が成功。
- Android版Nöahの接続画面にiPhoneと同じ写真を追加。Pixel 10のプレビュー版で背景と接続切り替えを確認（task 157、mainへ直接反映）。
- Noahの街角アンケートが不完全な応答を受けたとき、ホーム内で再読み込みを案内するように修正（task 140、mainへ直接反映）。
- Noahのホームに街角アンケート「このモーター使う？」を追加し、Noahで配布する版の詳細に日別・7日／30日のダウンロード推移を表示（task 140、mainへ直接反映）。
- ココナラ・出典整理・記事の無料版メーカーを通常の外部Agent一覧と共通詳細へ統合。既存URLから転送し、利用欄とEveの候補を引き継ぐ（PR #212 の変更を main へ直接反映）。
- Noahの検索結果を高さの異なるカードの一覧に揃え、390pxで2列、1280pxで5列を目安に表示する（task 140、mainへ直接反映）。
- Noahの共通ヘッダーの検索欄をホームに限定（task 140、mainへ直接反映）。
- Noahの利用状況とクラウドを共通の管理画面に統合。プロフィールと残量表示から同じ画面を開く（task 150、mainへ直接反映）。
- Noahの本人用プロフィールにココナラなどの公開Toolを選んで載せる機能を追加し、取得できた自作Agentと表紙を表示する（task 150、mainへ直接反映）。
- Noahの検索の「おすすめ順」に、興味タグと同意後の利用履歴を反映し、一覧に設定を追加（task 140、mainへ直接反映）。
- iPhoneのNöah接続画面の背景に本人のスクリーンセーバー写真を追加。iOS 18.5シミュレーターのSafariで確認（task 157、mainへ直接反映）。
- iPhoneの自動入力設定とSafari拡張の表示名を「Nöah」に統一。iOS 18.5シミュレーターで両方の表示を確認（task 157、mainへ直接反映）。
- Noahの本人用プロフィールと外部向け公開プロフィールからヘッダーの検索欄を外した（task 150、mainへ直接反映）。
- Androidの接続管理を中央の会社ロゴに統一し、端末に表示されるアプリ名とサービス名を「Nöah」に更新（task 157、mainへ直接反映）。
- Noahの相棒をAndroid標準の自動入力に接続。Pixel 10で外部サイトと別アプリの試験用登録欄を確認（task 157、mainへ直接反映）。
- Eveの相談からAgentを作るとき、設計内容に合うLLMでAgentの実行手順をビルドし、使用モデルと手順をAgent詳細に表示する（task 130、mainへ直接反映）。
- Noahスマホ版ホームのヘッダーをセーフエリア下60pxに揃え、下部3ボタンを60×60px、間隔8px、下端は33pxまたはセーフエリアに調整（task 129、mainへ直接反映）。
- みんなの計算: 参加をアプリにし、iPhone・Macはコントロールセンター、Androidはクイック設定のタイルでオン・オフする設計を足した。寝ている間の参加と時差のシェアの案と、本人に決めてもらう事（13章の10〜15）も足した。作業は task 173（iPhone）・174（Mac）と task 172 の追記（`docs/noah/compute-pool-design.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/172〜174`、main への直接反映）。
- Noahのプロフィールで、人物と大見出し、作成したAgent、利用状況・クラウドの4タブをこの順に表示するようにした（task 150、mainへ直接反映）。
- Noahの右上メニューから「Agent管理」を外し、利用状況・クラウドの本人用プロフィールへ統合。旧管理URLを転送し、本人確認後に管理項目を表示する（task 140・150、mainへ直接反映）。
- ブラウザで確認できる作業更新のたびに、外部ブラウザで対象ページを再読み込みして反映を確かめる手順を追加（`AGENTS.md`、`.cursor/rules/task-git-workflow.mdc`）。
- NoahのiPhone用Safari拡張に、中央の会社ロゴで相棒との連携を接続・解除するボタンを追加。iOS 18.5シミュレーターで切り替えを確認（task 157、mainへ直接反映）。
- Eveの相談から自分用Agentを作るときに、設計の用途に応じてクラウドLLMを選び、Agent詳細・実行・利用記録に引き継ぐ（task 130、mainへ直接反映）。
- Noahの右上にプロフィール写真と残量リングを組み合わせた共通メニューを追加。写真はプロフィール編集で保存し、初期表示は相棒。言語は共通メニューから変更できる（task 129・150、mainへ直接反映）。
- 定期便の台帳（task124、ローンチ設計監査の12・15・21・22番）: 切り替え・32文字以上の鍵・要るD1の表がそろうまで一般に開かず、有料の読み方も同じ判定にした。有料の同意に金額・適用する月・文面の版・同意と撤回の時刻を残し、改定後の値段を古い同意から引かない。支払いの一覧と月の記録を頁に分けて最後まで取れるようにし（件数と総額つき）、違う中身の締めの送り直しを断り、締めた月の訂正を元の記録と結んで後の月に入れる（migration 0071は本番未適用。[PR #230](https://github.com/iceiceice999/rock/pull/230)）。
- Noah の棚: Eve の組み方（task 126 の 3.1）を決まった手順にした。仕事の型 9 つの枠に、本番の一覧（494 系列）の道具を、語の一致・成果が返った人数・押すだけ・札のつながりの順で当て、下書き 9 枚（2 工程以上 4 枚）を `data/noah-shelf-eve-packages.json` に置いた。最初のカード 17 枚のうち本番にある Agent は 2 枚だけと分かった（`lib/noah-shelf-assembly.ts`、[spec-110 の 19 章](docs/noah/spec-110-shelf.md)、[PR #236](https://github.com/iceiceice999/rock/pull/236)）。
- iPhoneに相棒の登録情報をつなぎ、Safariの他サイトではフォーム入力、他のアプリではiOSの自動入力から一項目ずつ入力できる拡張を追加（task 157、mainへ直接反映）。
- main の検査を通るように戻した。04a80edb（スマホのホームの縦長のカードの格子）が足した、動画のカードのスマホの格子だけで見える名前を `<strong>` から `<span>` にした（見た目は CSS で同じ。名前の strong は 1 つという `tests/noah-loading-performance.test.mjs` の確かめが main でも落ちていた）（[PR #235](https://github.com/iceiceice999/rock/pull/235)）。
- Noahのスマホ版ホームはヘッダー直下から画像を表示。絞り込みと相棒ガチャを上部の操作にまとめ、最初の4枚の縦長動画に全幅の動画カードを続ける（task 129、mainへ直接反映）。
- NoahのAriesを利用状況・クラウドへ転送し、Agentの一覧と作成・追加はAgent管理にまとめた（task 140、mainへ直接反映）。
- Noahの「自分のAgent」を管理ストアから外し、旧リンクをプロフィールへ転送。実行中のAgentは「利用状況・クラウド」の既定画面に統合。Eveの相談を独立メニューに移し、旧URLの会話IDを引き継ぐ（task 130・140・150、mainへ直接反映）。
- Noahのプロフィール作品欄は設定済みの表紙かキャラクターGIFを使い、素材のないAgentは名前と説明を表示する（task 150、mainへ直接反映）。
- Noahのプロフィールで、ヒーローの四角い背景、各段の罫線、サインイン案内の外枠を外した（task 150、mainへ直接反映）。
- エージェントエンジニアへの支援と計算量からの取り分の、記録の段（指示書 160 の 4.13）: どの仕事で、どの Agent の版を、どれだけ使ったかを、新しい表を作らずに同じ仕事の記録から読み、Agent ごとの「計算量あたりの稼ぎ」（照合済みの純収益 ÷ 計算量。単位ごとに別。0 で割らない）を出した。作者ごとの支援の候補（保守と改善・他の Agent に受け継がれた数・計算量あたりの稼ぎ）を、運営の画面 `/noah/review/support`（審査者だけ）に既定の並べ方で出した。支援金・額・選ぶ操作は作っていない（`lib/eve-agent-usage.ts`・`lib/eve-support-candidates.ts`。4.11 と 4.12 の枝の上。[PR #233](https://github.com/iceiceice999/rock/pull/233)）。
- Noahのプロフィール作品欄にAgentのキャラクター素材とドット絵を表示し、avoado.siの更新を公開まで進める運用を明記した（task 150・170、mainへ直接反映）。
- Eve のファンドのお金を動かさない段（PAPER）: Agent ごとの見込み（確定した人月の平均）と実績、お金を賭けない予測の記録と答え合わせ、止めても動かない帳簿の値を、運営の画面 `/noah/review/fund` に出した。Receipt から Agent ごとの実収益を出す関数を `lib/eve-fund-revenue.ts` の 1 か所にまとめ、予測の表は `drizzle/0070`（本番の D1 は許可の後）（指示書 4.11・task 130、[PR #229](https://github.com/iceiceice999/rock/pull/229)）。
- Noahの登録情報と登録シートに「Appleで続ける」「Google で続ける」を追加。名前とメールだけを入力欄に入れ、ログインには使わない。鍵が無い時はボタンを出さず、手入力だけで登録できる。どこでも自動入力の拡張機能（#187）は、Noah 自身の画面では動かさないようにした（同じ欄に 2 つの自動入力を重ねない）（指示書160の4.14、`lib/noah-identity-fill.ts`・`components/noah-identity-fill.tsx`、試験15本、[PR #232](https://github.com/iceiceice999/rock/pull/232)。Apple・Googleへの登録と実機は未実施）。
- Noahのクラウドの依頼を、圏外で押すと「送信待ち」として端末の中に残し、つながっている時にNoahを開くと同じ依頼IDで送るようにした。受け付けた後は「クラウド受付済み」と「端末がオフラインでも、画面を閉じても、クラウドで続きます」、段（全3段のうち何段目）、つながり直した時・開き直した時に止まっていた間に進んだ段を出す。オフラインの点のトラの画面に送信待ちとクラウドで続く依頼の数と「Noahの画面に戻る」を足した（`components/noah-cloud-offline.ts`・`docs/services/noah-screenless.md`、指示書160の4.4、[PR #231](https://github.com/iceiceice999/rock/pull/231)）。
- Noahのプロフィールを、人物と大見出しが重なるヒーロー、名前が表紙より先に読める作品段、制作と利用状況の2列へ再構成した（task 150、mainへ直接反映）。
- Noahのガチャ後に呼び名と登録情報を保存できるようにし、Safariの連絡先自動入力とPCのChrome拡張での外部サイト入力につないだ（task 136・157、mainへ直接反映）。
- NoahのタイムラインのPC表示も、表紙の高さが異なるカードを詰めた一覧に調整。1280pxで5列（task 140、mainへ直接反映）。
- Noahのスマホ版ホームを縦長カードの2列にし、ホーム・検索・保存を下部に配置。初回の相棒ガチャを一覧の上の小さな案内に収め、1枚表示は一覧の表示設定から開ける（task 129、mainへ直接反映）。
- Noahのプロフィールと共有カードの囲みを外し、写真と表紙が続いて見える配置にした（task 150、mainへ直接反映）。
- `npm run mcp:package:check` を、ZIP の圧縮後のバイトではなく中身（名前・日時・属性・圧縮の種類・ファイルの中身）で比べる形にした（`scripts/package-sky-mcp.py`）。zlib の実装（Mac の zlib・Linux の zlib-ng）で圧縮後のバイトが変わり、どこで作り直しても CI と合わなかったため。ZIP の中身は今の source と一致
- NoahのAgent管理に言語メニューを追加。ヘッダー、タブ、Eveの相談画面を日本語・英語で切り替えられ、選択をブラウザーに保持する（task 130、mainへ直接反映）。
- Sky MCP の配布 ZIP（`public/toolkits/sky-mcp-connector.zip`）を作り直した。今日のマージで中身の元が変わり、`npm run mcp:package:check` が main で落ちていた（verify と SPIDER / repair regressions）
- Agent の家系図（指示書 160 の 4.12、task 149 の続き）: 組み合わせを「子」、工程の部品の Agent と元にした組み合わせを「親」とし、受け継いだ能力（得意な事と道具）・版の流れ・子と孫を、組み合わせファイルの記録だけから辿る式と、組み合わせの詳細と Agent の詳細の下の家系図（6 言語）を足した。誰が親で誰が子かは PR #207 の `lib/noah-lineage.ts`（`noahLineage`）が決め、式はその上に乗せた。Eve が見つけた道から組み合わせを作る時に親を記録し、レントラックス（版 1・2）に元にした最初の組み合わせを書いた。4.13 の担当が使う「他の Agent に受け継がれた数」の関数も足した（`lib/eve-agent-lineage.ts`・`components/noah-agent-lineage.tsx`。[PR #228](https://github.com/iceiceice999/rock/pull/228)）。
- Spiderが、Hugging FaceのAgentを使う前に版（commit）を固定し、その版の全部のファイルをHubの検査結果（`securityFileStatus`）と照合するようにした。コードの取り込み（ZIP）・Macへの取り寄せと再利用・公開Gradioへの依頼の前に照合し、危険・要注意の判定、未確認、検査の上限の超過のどれかで止める。公開Gradioで確かめられるのはHub上の配布ファイルまで（`toolkits/spider-guard/huggingface-scan.mjs`、[Agentビルド](docs/services/eve-agent-build.md#hugging-faceの配布元の検査結果との照合2026-12-04)。[PR #225](https://github.com/iceiceice999/rock/pull/225)）。
- Noahのプロフィール（`/aries`）から「登録情報」と「操作の設定」を外し、保存済み情報と委任の管理を「端末・接続」へ移した（task 140、mainへ直接反映）。
- Noahの公開の判定（G1〜G7）を1枚の記録にまとめる道具を追加（`npm run noah:launch:record`、`docs/noah/launch-record.md`）。巡回の合図は200の`{"disabled":true}`を「閉じていた」として成功に数えず、72時間の連続と99%を合図の記録から数える。G2の集計の固定、G6の切替と同時の依頼・再送・滞留、外のAgentの掲載の拒否、migrationが途中で失敗した時の戻し方の試験も追加。本番の配備・切り替え・migrationは未実施（指示書160の5章、[PR #226](https://github.com/iceiceice999/rock/pull/226)）。
- task 146 の受入の記録で、PR #211 の取り込みで重なった行を 1 つずつにまとめた。毎日の確かめを main の上で手で 1 回動かし、休んでいる Space を待つ手順が効く事（AG0574）と、提供元が混み合っている時（HTTP 429）に動いている Agent が「利用できない」になる事を記録した（[記録](docs/noah/acceptance-146-agents-20261204.md)、[PR #224](https://github.com/iceiceice999/rock/pull/224)）。
- Noahの `/aries` でSafari・Chromeの連絡先自動入力を案内し、氏名・住所・電話番号・メールの入力値を確認後に保存できるようにした（`components/noah-profile.tsx`、task 136、mainへ直接反映）。
- Noahの機器を直すAgentの最初の段: 印刷キューの復旧を本人のPCのCUPSで診断→承認して再開→読み戻しと試し印刷まで作り、Noahの詳細からSky MCP接続で繋いだ。Linuxの本物のCUPS 2.4.7で受入し記録を残した。12種の公開の道具の台帳とDJI Mini 4 Proの下調べ（`toolkits/noah-print-queue/`・`docs/services/noah-device-repair.md`、task141、[PR #220](https://github.com/iceiceice999/rock/pull/220)）。
- Noahの札付け（task 128の残り）。task 146で動いた系列のうち、入力の要らない道具で確かめた255系列の道具の定義を握手で取り直し、札を付け、決まった規則の確かめ役（`lib/noah-label-rule-verifier.ts`）で照らして、0060の表の形の手元の台帳に保存した。札が付いたのは255系列のうち24系列（9.4%）の30道具（検査は通ったが根拠が偶然の場所にあった14個は、札付け役が取り下げた）。全部の道具に札が揃って図が出る系列は0。札のある行の写しは`data/noah-tool-labels.json`、命令は`scripts/noah-label-agent-tools.mjs`（assemble-captures・ledger・precheck・export）、200系列の目視の一覧は`scripts/noah-agent-human-audit.mjs list`。146が入力の表で動かした52系列の札付けと、本番D1・公開は未実施（[PR #223](https://github.com/iceiceice999/rock/pull/223)）。
- 300 人の試行の成果を、経路に結んだカードと試行に入った後の成功に結び付けて数え（既定案。別のカードと試行の前の成功は数えない）、経路ごとの、また使った人を足した。運営の画面で 300 人の到達を確定・数え直しでき、確定した人と時刻が残る。定期便の本人の分と有料の差し引きは、確定した次の月の締めから（`docs/noah/trial-300.md` の 11 章、`drizzle/0068_noah_trial_reach.sql`、[PR #221](https://github.com/iceiceice999/rock/pull/221)。本番の migration は未適用）。
- 検証済みの変更を作業単位で GitHub main に直接反映し、avoado.si の公開ソースと照合する運用に変更（`AGENTS.md`、`.cursor/rules/task-git-workflow.mdc`）。VS Code の表示名「avokado llc」も同期（main へ直接反映）。
- Noahの分類の誤りを直した。成人のADHDの自己チェックのAgentが「成人向け創作・会話」の札・18歳の区切り・「エロ系」の検索に入っていた（Codexのチャット47）。年齢の意味（成人のADHD・成人式・成人病・성인 ADHD・adultos mayores）と版の番号（Node 18+）を外し、大人を対象にした医療・健康・発達の話を性的な中身と分けて決める1つの決まりを`lib/noah-adult.ts`に置き、収集機・区切り・検索・R2に残る古い札の読み直し（`parseCollectionSnapshot`。#196の日本語の1行も残す）で使う。12-05の本番の3,894件で、札8→5件・区切り39→36件・「エロ系」の検索18→15件（変わるのは3件だけ）（[PR #227](https://github.com/iceiceice999/rock/pull/227)）。
- Noahの自動の投稿の収集が11-27〜12-04に毎回「受理0・却下0」だった理由を、Actionsの記録（#87〜#181）と公開のAPIで特定した（クラウドの収集機はX・Reddit・Blueskyを読んでおらず、Macの読み取りはXのログインの画面とRedditの自動の読み取りの拒否で1件も渡せていなかった）。指示書160の問い9の既定案bで、Blueskyの公開の検索をクラウドの収集機で読み（`--bluesky`）、XとRedditは自動では読まない。出所ごとの毎日の記録（件数と落とした理由）を実行の要約に出し、新しく載った物が0件の日が2日続いたら失敗にする（`scripts/noah-collector-feeds.mjs`・`scripts/noah-collector-daily.mjs`・`tests/noah-collector-posts.test.mjs`、task 125、[PR #222](https://github.com/iceiceice999/rock/pull/222)）。

- Codex のチャット（11-21〜12-04 の 265 件）で頼まれ、まだ main にも本番にも無い機能を全部入れるための指示書を `codex/tasks/160-codex-chat-backlog.md` に置いた（[PR #218](https://github.com/iceiceice999/rock/pull/218)）。
- Noah 意図マッチ（Ask 入口）の参照実装と統合方針を足した。本人が Noah に預けた言葉から負（topic）を読み、棚のエージェントを理由つきで出す決定論のマッチャ（`lib/noah-intent-match.ts`）と、学習を棚に入れず個人化フィードに限る方針（`docs/noah/intent-match.md`）。棚（`lib/noah-shelf.ts`）のランキングには触れていない。（[PR #217](https://github.com/iceiceice999/rock/pull/217)）
- みんなの計算: ブラウザーで参加した端末を次の参加でも使い、やめても登録と実績が残るようにした（「提供を停止」で終える）。本文が読めない応答は失敗として扱う。task 一覧で2つあった task 156 の行を、新しい状態の1行にまとめた（`components/noah-compute-pool.tsx`・`lib/noah-compute-pool-browser.ts`・`codex/tasks/00-index.md`、[PR #219](https://github.com/iceiceice999/rock/pull/219)）。
- Noah の願いの入口の task を、157（どこでも自動入力）と番号がぶつかったため 171 に変えた（`codex/tasks/171-noah-wish-home.md`、PR #192）
- Noahのホームに願いの入口（なにがほしい？）、その場で答える小さなAgent 12個、スマホの全画面の並び、係の顔と性格を追加。設計書とサービス文書を追加（task171、[PR #192](https://github.com/iceiceice999/rock/pull/192)）。
- task の番号の重なりを直した。Agent のキャラクターを 150 → 170 に変え（150 はプロフィールカード）、`codex/tasks/00-index.md` で 2 行あった 156 の古い行を消した（`codex/tasks/170-noah-agent-characters.md`、PR #215）
- Noah の仕入れを「表の検索に出てこない埋もれた合法供給」まで広げる、ソースの静的な安全・品質ゲートの参照実装を `scripts/noah-harvest/` に追加した。候補のコードを実行せずに走査して accept/review/reject に分け、通った物だけ系統付きでカタログに載せる。設計書は `docs/services/noah-harvest-gate.md`、検証は `npm run noah:harvest:check`（[PR #209](https://github.com/iceiceice999/rock/pull/209)）。
- 困りごとから選ぶ入口（task 153、`/noah/pain`）を入れた。話した文から部品のカードを選んで「自分でやると 1 回◯分 → この道だと◯分」を出し、合う物が弱い時は近い物と「どれも違う」を出して Eve の相談へつなぐ。負の台帳は R2 に保存し、D1 の表は足していない。部品のカードは、入力の要る道具 51 件を本番で動かして 242 枚（困りごと 140 枚）にした。棚の GitHub の 534 件は公開の状態だけを読んだ（見つからない 2 件。動かす検査はまだ）。外で広く使われているエージェント 100 個の調べ（task 154）では、困りごとを書いた物は 4 個、Noah の棚の部品で作り直せた物は 10 個中 0 個だった（[文書](docs/noah/agent-usability-study-20261204.md)。枝 `claude/noah-ceo-20261204` の 13 コミットを、本人の指示で PR を通さず main へ直接 push した（2026-12-05）。公開の前）。
- みんなの計算の Android の手順の task を、156（会社で受ける根拠）と番号がぶつかったため 172 に変えた（`codex/tasks/172-compute-pool-android.md`、PR #208）
- Noah の Agent 一つ一つに、分野の色が付いたキャラクター（人・ロボット・動物・物）を Agent の id から自動で決める式と、その 6 秒のループ動画と GIF を本人の Mac で軽い蒸留モデル（FastMetal-1.3B-QAD）で作る道具・Mac に入れる道具・Agent を作る時のつなぎを足した。設計書は `docs/services/noah-agent-character.md`。本物のモデルでの生成はまだ 0 本で、Mac への導入は本人の許可待ち（task 150、[PR #210](https://github.com/iceiceice999/rock/pull/210)）。

- 自分用Agentが文章整理や計画の下書きを頼まれたとき、Noahが文章用の実行先を選び、本人の依頼にモデルの成果を保存する仕様を追加（[PR #200](https://github.com/iceiceice999/rock/pull/200)）。

- スマホのEveで設計案を本人用のAgentとして保存し、Noahの無料クラウドで初回の成果受領と同じ版への再依頼を扱う画面・APIを追加（task130）（[PR #199](https://github.com/iceiceice999/rock/pull/199)）。
- 保存用ブランチの残り52ファイルを照合し、決定履歴3件と過去の公開版4件の照合記録を補記（task138、[PR #198](https://github.com/iceiceice999/rock/pull/198)）。
- `extension-builder` の起動試験で生成したサンプルを macOS の Google Chrome 158.0.8127.108 に読み込み、ツールバーから開いたポップアップに「こんにちは」が1文字ずつ改行されて表示されることを確認（エージェント追加は [PR #174](https://github.com/iceiceice999/rock/pull/174)）。 検証記録は [PR #198](https://github.com/iceiceice999/rock/pull/198)。

## 2026-12-04

- Noahの分野の分け方を直した。本番の一覧の「いろいろ」は41%（3,829件中1,585件）から18%（672件）になる見込み。分野「アシスタント・操作」を足し、台帳786件は人が付けた分野を使い、どこにでも出る語は半分の重さで数える。成人向け・無検閲・顔の差し替えの物は、18歳以上の区切りと同じ判定（`lib/noah-adult.ts`）で「いろいろ」に入れる（`lib/noah-pins.ts`）。Agentの種類と利用の集計を、運営の画面 `/noah/review/stats` と `GET /api/noah/stats`（審査者だけ）に足した。使った人は審査者・アカウントの人・ブラウザだけの人に分けて数える（[PR #216](https://github.com/iceiceice999/rock/pull/216)）。
- Noahの右上に残りの枠の円を置き、押すと利用状況の管理画面の一番上の「残りの枠」を開くようにした。数は止める所（無料クラウドの受付・eSIM専用クラウドの料金と上限・接続の上限）と同じ式で出し、新しい上限は作らない（[spec-129](docs/noah/spec-129-usage-ring.md)、ブランチ `claude/noah-usage-ring-20261204` を本人の指示で main へ直接 push）。
- task 146 のつながらなかった道具 6 件を 6 時間あけて確かめ直し、6 件とも同じ結果だった（4 件は直接はつながり Noah 経由ではつながらない）。毎日の確かめに、休んでいる Space が起きるのを待つ手順を足し、朝に落ちていた AG0574 を「利用可能」へ戻した（[記録](docs/noah/acceptance-146-agents-20261204.md)、[PR #211](https://github.com/iceiceice999/rock/pull/211)）。
- Noahの登録Agentを Noah の外でも使うための中核（どこでも自動入力: 欄の判定・入れる計画・覚える計画・ブラウザの画面の読み書き）と設計、PC の Chrome の拡張機能の試作（欄の下の候補・送らずに離れたフォームは確かめてから覚える）を追加。分かれた欄は組ごとに決め、番号の全体を小さな箱に入れない。iPhone・Android の部品は本人の回答の後（task157、[PR #187](https://github.com/iceiceice999/rock/pull/187)）。
- みんなの計算（参加型計算の作り直し）。計算枠の台帳・おすそわけ・みんなのタンク・ロットの配布・持ち主の違う端末2台の一致による検収・見本ロット・Mac/Linuxとブラウザーの参加プログラム・画面・受付を止めて片付ける `drain` と、eSIMから余りを送るまでの設計書を追加（`docs/noah/compute-pool-design.md`、試験44件と30人40台の模擬が合格。既定は閉、実機は未。ブランチ `claude/shared-compute-pool-20261204`、[PR #208](https://github.com/iceiceice999/rock/pull/208)）。
- Agent の家系図の土台を作った（`lib/noah-lineage.ts`。今ある組み合わせの記録から、親・子・版をたどる。同じ記録からいつも同じ図。task 149 の一部、PR #207）
- 人に見せるプロフィールカードの土台を作った（`lib/noah-profile-card.ts`。カードの入れ物の決まり・色の式・見る人ごとの形。登録情報を断る・公開した Agent だけを使う事を試験で確かめる。task 150 の一部、PR #206）
- NoahのGitHubの発見（ai-agentタグ）は、1件の詳細・参照の応答で源全体がunavailableになり、確認が古い順の既知の候補が毎回先頭に来るため、1件で止まると止まり続ける作りだった。名前の変更・移転（3xx）・法的な非表示（451）・空のリポジトリ（409）はその1件だけを取り下げ、それ以外のHTTPの状態（5xxなど）で落ちた1件は飛ばして（取り下げず、次の回にもう一度確かめる）残りを続けるようにした。全部が落ちた時と、検索の一覧・通信の切断・時間切れ・制限は今までどおり源の失敗。源の失敗と飛ばした1件は、段とHTTPの状態か決まった形のエラー名だけを1行のJSONで実行ログに出す（URL・本文・鍵・例外の文は出さない）。収集機を手で回した実行（Run workflow）だけは、失敗の後で最大24時間待っている発見の源を今試し（制限の源は相手のRetry-Afterを守って待つ）、結果と要約に出す（直した後の確かめのため）。githubは12-01 18:36から毎回unavailableで、12-04 06:08から収集機の実行が毎回「失敗」になっているが、元の応答はログに無く、これが原因とは確定していない（[PR #201](https://github.com/iceiceice999/rock/pull/201)）。
- 紹介の会社の規約から「会社で受けてよい根拠の文」を集め、A8.net ともしもアフィリエイトを根拠に足した（`lib/noah-business.ts` の `NOAH_COMPANY_BASIS`、事実は `lib/noah-steps.ts`。会社は紹介料だけ 0 → 170・本人が受ける 496 → 326。task 156、PR #205）
- PC の Noah に、制限の少ないモデル（無検閲。Qwen3-4B-Instruct-2507 の拒否の向きを消した物）を足した。名前で選んだ時だけ・注意に同意した後だけ使える。自動で選ぶ所には出ない（`lib/noah-model-catalog.mjs`・`scripts/noah-model-manager.mjs`・`components/noah-models.tsx`。task 147、PR #204）。Pixel の Linux の入口は合格の候補が無く入れていない
- 弁護士と税理士への質問を 1 枚にまとめた（`docs/noah/legal-questions.md`。14 個。定期便・会社で受ける形・支援・金融の紹介と転売・小さな道具の月額販売。元の文書ごとの対応の表つき。法律の答えではなく、聞くのは本人）（task 152）。
- 本人に任された判断（問い 75 個と、ほかに決める事 10 個）を `docs/noah/decisions-delegated-20261204.md` に記録した。残りの仕事を task 148〜152・156 に書いた（会社で受けてよい根拠の文・会社受注の受付・家系図・プロフィールカード・小さな道具を売り始める準備・弁護士と税理士への質問）。率と金額は変えていない（PR #202）。
- Noahの稼ぎ方の設計図 566 本に、お金の受け取り方の印を足した（`lib/noah-business.ts` の `noahMoneyRoute`。会社が売主 70・会社は紹介料だけ 0・本人が受ける 496。売り場を通さない物 126）。根拠の文が無い稼ぎ方は、会社で受ける形にしない。並びの点に +10（会社で受けられる）と +5（売り場を通さない）を足し、審査役の画面と計画の書き出しに印を出した。根拠を集める仕事は task 156（PR #202）。
- Noahの小さな道具に 4 本を足した（JWT の中身を読む・正規表現を試す・時刻の数字を日時にする・UUID を作る。今作れる物 6 → 10、入口のページ 44 → 52）。拡張機能の確かめは 10 本 82 項目、会社のサイトの確かめは 27 項目で、どちらも不合格 0。確かめが画面を早く読みすぎる所も直した（PR #202）。
- Noahの小さな道具を、会社のサイトの `/tools` に並べた（一覧・道具ごとの入口・言葉ごとの入口・販売者の表示・買う・支払いの後。日本語と英語）。鍵の確かめ先 `/api/tools/license` と、売る設定 `/api/tools/config` を足した。Stripe の設定（`SMALL_TOOLS_*`）がそろうまでは売らず、Web の道具は無料で動く。本番用ビルドに Chromium でつなぎ 23 項目を確かめた。本物の決済・公開・売上はまだ無い（PR #202）。

- 農家と Princeton の交流、Noah・Eve の再利用、定期便の原資と家計への効果を確かめる方法を事業設計に加え、紹介・仕入れ・配達の受入条件を更新した（[PR #181](https://github.com/iceiceice999/rock/pull/181)）。

- 掲載中の系列の説明の日本語の1行（`summary_ja`）を、収集機が書くようにした（`scripts/noah-collector-summary-ja.mjs`）。毎日増える系列の訳を、人が同梱の写しへ足す追い付きをやめるため。同梱の写しが今の説明に合う系列と、もとから日本語の説明は書かない。図解ピンと同じモデル・鍵で、名前と説明だけを送り、日本語・90字まで・元の文に無い数を使わない事を確かめる。1巡20件・1日120系列・月の見積もり10米ドルまで。説明が変わった系列の古い訳は、その回で消す。取り込みは、台帳の記録が同じで日本語の1行だけが変わった行も入れる。ホームのカードも取り込みの1行を先に使う。見つかった物（GitHub・npm・Hugging Faceなど）も、公開する紹介の束に同じ決まりで訳を付ける（1巡20件・1日150件・月の見積もり20米ドル）。始めるのはリポジトリ変数 `NOAH_SUMMARY_JA_GENERATE`（既定は無効）（task 128 の 9.9、[PR #196](https://github.com/iceiceice999/rock/pull/196)）。
- 道具が11個以上でWorkerの大きさのため足していなかった、掲載中の70系列の道具の一覧（「こんな事を頼めます」）の写しと、道具の説明の日本語の1行261件を足した（[PR #195](https://github.com/iceiceice999/rock/pull/195)）。
- WebのWorkerから調べ物の索引（約8万件・11.5MB）を外し、組み立ての時に静的なファイルとして置いて、WorkerがASSETSから1回だけ読むようにした。Workerのgzipは9,926 KiB（上限10,240 KiBの96.9%）から7,384 KiB（72.1%）。読めない時は調査カタログのAPIだけ503で、ホームの一覧などは札無しで答える（[PR #194](https://github.com/iceiceice999/rock/pull/194)）。
- 第304版の公開後、収集機の停止修正・Eve試験の待機・詳細画面の外枠を最終統合（task138、[PR #193](https://github.com/iceiceice999/rock/pull/193)）。

- Eveのブラウザ試験（`tests/noah-eve-browser.test.mjs`）が、ページの読み込み中（`document.body` がまだ無い時）に確かめを走らせて落ちていたのを、その間は「まだ」として待つように直した。確かめる中身は変えていない。PR #186のCIの`verify`がこの試験で落ちていた（[PR #191](https://github.com/iceiceice999/rock/pull/191)）。
- 第303版の公開後、完成したPR #175・#183・#184・#186の追補を重複なく統合。日本語説明をキーごとに保全し、task番号を153〜155へ整理（task138、[PR #188](https://github.com/iceiceice999/rock/pull/188)・検証中）。

- 12-04 04:06から止まっていたNoahのクラウドの収集機を直した。PR #174以降、収集機が取り出していない`toolkits/`を読みに行っていた。`boundedNoahBody`を`lib/noah-bounded-body.ts`へ移し、収集機の読み込みがsparse-checkoutの中に収まる事を確かめる試験を足した（[PR #190](https://github.com/iceiceice999/rock/pull/190)）。
- Noahの成果の読みやすさと入口。接続先が返す「1〜3行の文 + JSON」を、要約と一覧のカードで表示（`lib/noah-result-presentation.ts` の `noahResultLead`）。頼んだ直後に成果の場所まで画面を動かす。成人向け・無検閲・顔の差し替えのAgentは「18歳以上です」と答えた人にだけ表示（`lib/noah-adult.ts`・`components/noah-adult.tsx`、設定で切り替え）。プロフィールにサインインの入口を追加。ホームの一覧の言葉を5言語に翻訳（[PR #175](https://github.com/iceiceice999/rock/pull/175)）。
- Noahの検索と見つけてもらう仕組み。検索欄に打つと、ページを読み直さずに一覧が変わる（`components/noah-live-search.ts`）。先頭の動画つきAgent 15件に日本語の1行の説明を追加（`data/noah-project-summary-ja.json`）。提供元の名前から同じ提供元のAgentを探せる。サイトマップに掲載中のAgentのページを追加（`services/sky-web/domain-router.mjs` の `listedAgentLocations`）。新しく見つかったAgentの詳細に、Agentごとの題と説明を付けた（PR #175）。
- Noahの一覧の動く表紙を軽くした。GIF 17本（15.75MB）と同じ動きのWebP（4.91MB、幅480px）を先に出し、出せないブラウザはGIFを使う（`scripts/noah-pin-webp.mjs`・`components/noah-art-motion.tsx`）。ブラウザの上の帯の色を画面の地の色に合わせた（暗い表示 #080808）（PR #175）。
- Noahの使い方の画面（`/noah/help`）を、今の流れ（見つける→接続する→頼む→受け取る）に書き直し、5言語に翻訳。外の道具を提供している方への説明に英語を追加。困った時の宛先を、古いリポジトリのIssueから本人が決めた窓口に変更。ホームへ戻る道の呼び名を「ホーム」にそろえ（13か所）、接続の管理（`/noah/network`）を暗い表示に合わせた。監査の全部の結果と引き継ぎは `docs/noah/audit-20261204.md`（PR #175）。

- Noah・Eveの未反映PRと文書を重複なく統合。戻る履歴・管理メニュー・相棒案内を両立し、旧保存差分の再適用を避けた（task138、[PR #185](https://github.com/iceiceice999/rock/pull/185)、公開前検証中）。

- Noahの画面を閉じてMacで依頼を続ける条件と、本人用Pixelでオフラインの文章生成・保存ができる範囲をサービス文書に記載（task84、[PR #176](https://github.com/iceiceice999/rock/pull/176)）。
- Spider実装のPR #174によるmain統合を照合し、PR #134を最新mainへ同期。README・設計決定・検証記録を更新（[PR #134](https://github.com/iceiceice999/rock/pull/134)、本番有効化は未確認）。

- Noah の全エージェントの検査（task 146）を道具の一覧で実行し、動いた道具が 133 件から 255 件、棚の利用可能が 0 件から 4 件になった。入口の許可表をデータ（`data/noah-reviewed-endpoints.json`）へ移し、毎日の確かめ（`scripts/noah-prod-keepalive.mjs`）を足した。エージェントエンジニアリングの決まりを式（`lib/eve-agent-ecosystem.ts`）にし、動いた道具の部品のカード 191 枚と、Eve の声の会話（端末内、割り込み）を足した。棚の GitHub の 534 件などは未検査（[記録](docs/noah/acceptance-146-agents-20261204.md)、[PR #184](https://github.com/iceiceice999/rock/pull/184)）。
- NoahのAgentとホームの見つかった物の説明の日本語、道具の一覧（「こんな事を頼めます」）の写しを、11-28の後に増えた分に足した（本人指示 11-28「今日ローンチするから大事なことから細部までよろしく」の続き）。掲載が212系列から536系列に増え、ホームの日本語は最初の20枚で15枚・100枚で74枚・400枚で156枚に下がり、道具の一覧が出るのは536系列のうち186系列だった。335系列の説明・今日の最初の400枚の見つかった物89件・道具の説明720件の日本語の1行を足し、道具の数が10個までの235系列の写しを足した（11個以上の97系列は、Workerの大きさのため足していない）。提供者の説明がもともと日本語の道具は、訳として出さない（[PR #186](https://github.com/iceiceice999/rock/pull/186)。[task 128 の 9.9](codex/tasks/128-noah-agent-explain.md#99-説明の日本語の-1-行2026-11-28)）。
- Noahの定期収集が同日2回起動し、成人向け創作・案件応募・商品出品を含む掲載内容を公開したことを運用記録に追記（[PR #178](https://github.com/iceiceice999/rock/pull/178)）。
- Agent別の開発費と配当の試算（[PR #174](https://github.com/iceiceice999/rock/pull/174)）への案内と、平均受取額・継続率・eSIM導入条件を事業設計とREADMEに反映（[PR #179](https://github.com/iceiceice999/rock/pull/179)）。

- 8ジャンル・32機能のシステム間の接続と進捗をまとめた[12月3日版の統合設計書](docs/assets/avokado-system-design-20261203.pdf)を収録（[PR #180](https://github.com/iceiceice999/rock/pull/180)）。
- NoahのSORACOM問い合わせ受付 #40809 の送信記録を申請資料とtask11に復元し、未送信の旧文案と区別（[PR #182](https://github.com/iceiceice999/rock/pull/182)）。
- Spiderの個人用巡回にPaperQAとCheck Point Researchを追加し、Tor提供と地下での利用の根拠を個別に記録・通知するようにした（[PR #183](https://github.com/iceiceice999/rock/pull/183)）。

- 別チャットの保存用ブランチからNoahの相棒と登録、Eveの既存Agent取り込み、Spiderの検査、miiの検証資料、Codexの担当設定を統合（task138、[PR #174](https://github.com/iceiceice999/rock/pull/174)）。

- Noahの監査で見つけた不具合を修正。Agent詳細の「接続」が公開終了の `/noah/account`（410）で行き止まりになっていたため、スマホのカードと同じく、ブラウザだけの本人がその場で接続できるようにした。404・410をロゴ・検索・ホームへのボタンがある画面に変更。札を持たない人は試行の入口を読まない（ホームの毎回の404を解消）。表紙の映像を30日保存。
- Noahの見た目の統一。購入履歴・利用状況・使い方・回線などの画面を、暗い表示ではNoahと同じ色の組に変更し、二重に出ていた白い見出しの帯を読み上げ用だけにした。紫と青緑の差し色をオレンジにそろえた（操作の設定・Macをつなぐ・機能を追加）。クラウドの設定の、黒地に暗い緑で読めなかった文字を修正。PCのホームのカードの説明文の濃さを基準（4.5）以上にした。
- スマホの検索結果を一覧（2列）に変更（ホームの1枚ずつの表示はそのまま）。「自分が登録したAgent」の検索欄の折り返しを直し、空の時に「Agentを追加」を表示。新しく見つかったAgentの詳細に、Agentごとの題・説明・正規URLを付けた。

## 2026-12-03

- 拡張機能の作成・改修を依頼できる Codex エージェント `extension-builder` を `.codex/agents/` に追加。起動試験で生成した Chrome 用サンプルのマニフェスト、ポップアップの参照先と表示文を検証（12月4日に [PR #174](https://github.com/iceiceice999/rock/pull/174) で main に統合）。
- Noahに、1 つの仕事だけをする小さな道具（拡張機能・Web の道具）を作って売る稼ぎ方を足した。考える役 `lib/noah-small-tools.ts`（道具の案 204）、作る役 `lib/eve-part-extension.ts`、中身 `toolkits/small-tools/`（今作れる 6 本を Chromium で 51 項目確かめた）、設計図の型「tool」96 本（470 → 566）。保存の道具は作らない。公開・売上はまだ無い（PR #169）。

- Noah の「お金を会社で受けてから配る形」の設計案を `docs/noah/drafts/company-receives-then-shares-20261204.md` に追加（下書き。決定ではない。3 通目の音声メモと今の設計のつき合わせ、本人への問い 21 件）（PR #170）。

## 2026-12-03

- Noah の Agent の家系図・エージェントエンジニアへの支援・計算量からの取り分・プロフィールカードの設計案を `docs/noah/drafts/agent-lineage-support-share-20261203.md` に追加（下書き。決定ではない。本人への問い 27 件）（PR #170）。

- Noahの「仕事・成果」と「Agent・ストア」を「Agent管理」に統合し、旧URLからも同じ仕事・保存内容を開けるようにした（[PR #168](https://github.com/iceiceice999/rock/pull/168)）。
- EveのAgent Engineeringに設計雛形・既存LLMの例題比較・Noah用ZIPの生成を追加（[PR #168](https://github.com/iceiceice999/rock/pull/168)）。
- Noahの4分類の管理ページを本番の公開ルートに登録（PR #167）。
- Noahの三点メニューから4つの管理ページを開き、各ページ内で管理項目を切り替えられるようにした。プロフィールの重複一覧を削除（PR #166）。
- Noahの右上の三点メニューとプロフィールの管理先を4分類に揃えた（PR #165）。

## 2026-12-01

- 農家の紹介、Princeton との共同試行、運営の仕入判断から定期便の受取までの担当・証拠・初回採用条件を具体化した（ローカル設計）。

- Princeton と日本の作り手が互いに相談できることを、事業設計と Noah・Eve の設計に記録した（ローカル設計）。

- Noahのスマホホームで、短い横スワイプでも左で次のAgentへ進み、右で接続操作に進めるようタッチ判定を修正（[PR #163](https://github.com/iceiceice999/rock/pull/163)）。
- Noahに成人向け創作4件・案件応募2件・商品出品5件を追加。GitHubとnpmで同分野の多言語巡回を開始する実装を追加した（[PR #162](https://github.com/iceiceice999/rock/pull/162)）。
- Noahホームの17件を上下余白なしの16:9のGIFにし、映像の下にAgent名、詳細画面に動画を表示（[PR #161](https://github.com/iceiceice999/rock/pull/161)）。
- 本人提供の動画を割り当てた17件を、Noahホームの初期表示の先頭に移動（[PR #160](https://github.com/iceiceice999/rock/pull/160)）。
- Noahの公開Agent 17件に、本人提供の6秒の無音動画を1本ずつカードの表紙に割り当てた（[PR #159](https://github.com/iceiceice999/rock/pull/159)）。
- Noah に成人向け創作3件、顔の差し替え2件、収益化支援4件を追加。顔の差し替えを掲載対象に含め、「エロ系」「顔の差し替え」「稼げる系」で探せるようにした（[PR #157](https://github.com/iceiceice999/rock/pull/157)）。
- Noahホーム先頭に「動画ピン」を追加。13本を無音でループし、対応する6本からAgent詳細を開ける（[PR #158](https://github.com/iceiceice999/rock/pull/158)）。
- Noahの収集・公開検索に成人向けAgentを含め、創作Agent「Uncensia」を掲載候補に追加。本番の定期収集を正本 iceiceice999/rock に切り替えた（[PR #156](https://github.com/iceiceice999/rock/pull/156)）。

- Noahの相棒3体に作業・準備・完了の仕草と固有の台詞を追加。登録画面と仕事一覧で、実際の入力準備や依頼の状態を伝える（task136、[PR #155](https://github.com/iceiceice999/rock/pull/155)）。

- Noahの初回ガチャで相棒を迎え、呼び名の登録と対応サービスの入力確認へ同じ相棒が案内する導線を追加（task136、[PR #155](https://github.com/iceiceice999/rock/pull/155)）。

## 2026-11-30

- Princeton 向けの英語ガイドと、Eve で編集できるクラブ会議の相談例を追加した（PR #154）。

- NoahのスマホタイムラインをAgent1枚ずつにし、左で次へ、右でカード上から接続する操作を追加した（PR #153）。

- Noahのプロフィール上部をホームに戻るロゴだけにし、スマホのAgentカードに横スワイプを追加した（PR #152）。

- Eveで制作したAgentの審査済み版をNoahの共通カード・詳細に揃え、公開工程から掲載先を開けるようにした（PR #151）。

- Noahのタイムラインから開くTool・Agent・収益業務・モデル・配布Packageの詳細構成をEnzo’sに統一（PR #150）。

- NoahのココナラをEnzo’sと同じ詳細構成に揃え、案件管理と応募前チェックの操作欄・サインイン案内を整えた（PR #149）。

- 収益Agentと収益業務パックを共通詳細に移し、記事Toolの入力・サインイン表示をNoahのテーマに統一（PR #148）。

- Noahの出典整理・無料記事・配布版・限定共有の詳細を共通デザインに統一（PR #147）。

- Noahのココナラを共通のAgent詳細に揃え、案件管理と応募前チェックを同じ画面から開けるようにした（PR #146）。

## 2026-11-29

- モデル取込のSpider検査に危険な保存形式・外部コード読込の停止と、GGUF取得後/再利用/推論前の構造検査を追加（toolkits/spider-guard、toolkits/sky-linux-local、task77、[PR #134](https://github.com/iceiceice999/rock/pull/134)・本番未公開）。

- Noahの待機ロゴを反時計回りに着色し、状態文を読み上げ用に変更（PR #145）。

- Noahの読み込みをオレンジに着色する花形ロゴに変更し、一覧下の4つの入口と利用状況をプロフィールに集約（PR #144）。

- Noahのプロフィール上部に残量とリセット時刻を表示し、管理先を目的別に整理。ヘッダーのメーター下端に隙間を追加（PR #143）。

- Noahのプロフィールアイコンに、無料クラウドの日次利用枠の消費割合を示すリングを追加（PR #142）。

- Noahの共通ヘッダーのメニューを三点ボタンに統一（PR #141）。

- Noahのプロフィール上部から表示名・プロフィール画像を編集（PR #140）。

- Noahのプロフィールに表示名と本人向けの入口を置き、登録情報と委任の編集を折りたたんだ（PR #139）。

- Noahのタイムラインから3つのToolと収益業務パックを開き、プロフィールに仕事・保存・初回の売上・自分のAgent、操作の設定に接続とヘルプを追加し、利用明細と販売を各工程へ統合（PR #138）。

- Noahの収益Agentをタイムラインに載せ、制作・掲載・端末画面を整理し、プロフィールに管理画面への入口を集約（PR #137）。

- 「すべての人に、一人ひとりのAgentを」を全体・事業設計の目標に置き、Eveで作る人とNoahで選ぶ人の初成果・再依頼を画面、バックエンド、ER図の受入に反映（[PR #136](https://github.com/iceiceice999/rock/pull/136)）。

- NoahのNotion/Linear本番OAuth登録、resource指定とissuer照合を追加（task144、PR #135）。

## 2026-11-29

- 無料枠のcron上限に合わせ、既存の毎分起動WorkerにNoahの予定・通知起動を追加。署名鍵を分離し、片方の失敗時も他方へ到達することを検証（[PR #123](https://github.com/iceiceice999/rock/pull/123)）。
- Noahの継続利用4機能を既存のブラウザ本人確認へ接続し、管理API・予定起動APIへの権限分離を回帰検証。本番設定と公開はtask144の受入記録で管理（[PR #123](https://github.com/iceiceice999/rock/pull/123)）。

## 2026-11-28

- Agent登録の前後にSpider検査を接続し、自動整理・固定テスト付き修正の採否、原本保持、検知表示と掲載用コピーの再検査を追加（lib/noah-registration-refactor.tsほか、task77、[PR #134](https://github.com/iceiceice999/rock/pull/134)・本番未公開）。

- Noahの無料クラウド予定実行・画面外通知・OAuth更新と再認証・環境別候補選定を既存Work/実行/接続へ追加（task144、[PR #123](https://github.com/iceiceice999/rock/pull/123)。本番有効化・外部アカウントの実接続は未実施）。
- PR #125のeSIM両案とPR #133の採否・見本帳・切替検収を事業設計、画面、API、ER図へ統合し、比較試験の集計を追加（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- eSIM月800円の還元控除・カード別払いを両案として残し、定期便の本人回答を最新の決定台帳と統合（[PR #125](https://github.com/iceiceice999/rock/pull/125)）。

- Eve・Noahの次世代設計の研究を、提案として公開した（本人の依頼。本人決定「gitには出していいよ」。特許は追わない）。依頼者が成果に付ける3択（そのまま使う・直して使う・使わない）を「見本帳」にため、次の仕事の検収条件にする案（見本帳と切替検収）、ほかの2案、5人・7日の最小実験、設計書4冊への差し込み本文、公開を強みに変える方法を書いた。設計の決定ではなく、効果は未測定。コードと本番は変えていない（[PR #133](https://github.com/iceiceice999/rock/pull/133)。`docs/noah/next-design-research-20261128.md`。本人決定の記録は `docs/structure/07-decisions-from-minutes.md` の先頭）。
- Noahのホームと検索のカードで、丸い「…」と「保存」が、説明付きのカードでは絵の上に出たままで、絵の中の題（例: 「Enzo's」の「Enz」）を隠していた。2026-11-25の本人の決定「乗せた時だけ出す」を、題名だけのカードに限らず全部のカードに使う: PCはマウスを乗せた時（キーで選んだ時）だけ絵の上に出し、スマホは絵に何も重ねず、カードの右下の「…」から「保存」と「表示しない」を選ぶ（ログインしていない人は「保存」だけ）。説明付きのカードの評価の行はそのまま、Noahの外のカードには出さない（[PR #132](https://github.com/iceiceice999/rock/pull/132)。`docs/noah/spec-115-pin-grid.md` の9章。試験 `tests/noah-card-menu.test.mjs`）。
- Noahのホームに5枚に1枚入る見つかった物（GitHubなど）の詳細でも、説明の日本語の1行を頭に出すようにした。カードは日本語なのに、押すと韓国語・中国語・英語の説明が頭に出ていた。提供者が書いた元の説明は「自動翻訳 · 原文」で読める（spec-74）。頭の絵はカードと同じ（[PR #132](https://github.com/iceiceice999/rock/pull/132)。[task 128 の 9.9](codex/tasks/128-noah-agent-explain.md#99-説明の日本語の-1-行2026-11-28)）。
- Noahの紹介（ホーム・検索・紹介のAPI・収集機の公開）に、公式の製品を名乗る、作者の違うインストーラーを出さないようにした。偽物を配ってマルウェアを入れさせる型で、本番のホームの145枚目に「claude-code-cli-windows-native-installer」（作者の違う「Claude Code CLI Windows Native Installer」）が出ていた（その日のうちにGitHubから読めなくなった）。本番の1,200枚と掲載中の212系列で当たるのはその1件だけ。自分の物を入れる道具や、道具の追加の手伝いは外さない（[PR #132](https://github.com/iceiceice999/rock/pull/132)。`docs/services/noah-agent-collection.md`）。
- Noahの紹介（ホーム・検索・紹介のAPI・収集機の公開）に、利用規約やライセンスをすり抜ける道具（試用のリセット・機械IDの書き換え・クラック・キー生成・ゲームの不正の実行器・個人向けの定額の契約をAPIに変える中継）を出さないようにした。本番のホームの59枚目に「Claude Code Pro Trial Reset & Machine ID」、74枚目に「Codex Roblox Script Executor」が出ていた。本番の1,200枚と掲載中の212系列で当たるのは、その2件と同じ種類のRobloxの実行器2件と、「Claude Pro/Maxの契約をAPIに変える」中継1件だけ（[PR #131](https://github.com/iceiceice999/rock/pull/131)。`docs/services/noah-agent-collection.md`）。
- NoahのAgentの説明を日本語で出すようにした（本人指示「今日ローンチするから大事なことから細部までよろしく」）。掲載中の212系列すべての英語の説明に、日本語の1行を付けた（`data/noah-summary-ja.json`。元の説明に無い数は足さない。試験で確かめる）。ホームと検索のカード・カードの絵の中の字・詳細の頭の説明・共有のカード（og・X・共有の絵）に出し、日本語の語でも検索に当たる。詳細では「自動翻訳 · 原文」を開くと提供者が書いた元の説明が読める。詳細の「こんな事を頼めます」の道具の説明（掲載中の210系列の、写しごとの最初の4つ、779件。`data/noah-tool-summary-ja.json`）も日本語にした（元の文は下の「操作の流れと道具」にそのまま出し、その事を1行で示す）。ホームの「すべて」に5枚に1枚入る、見つかった物（GitHubなど）も、今日の最初の400枚の207件の説明を日本語にした（`data/noah-project-summary-ja.json`。名前だけの説明2件と、怪しい物2件は訳していない）。今日の並びでは、最初の100枚のうち98枚、400枚のうち378枚が日本語で読める。英語の説明が写しを書いた時と1字でも違えば英語のまま出し、取り込みが日本語の1行（`summary_ja`）を書いた時はそちらを使う。カードの絵は元の英語の説明で選ぶので、一覧と詳細の頭で同じ絵になる（日本語で選ぶと6系列で絵が変わっていた）。体調ノートの頁の共有のカードに、題と説明を出した（[PR #131](https://github.com/iceiceice999/rock/pull/131)。[task 128 の 9.9](codex/tasks/128-noah-agent-explain.md#99-説明の日本語の-1-行2026-11-28)）。
- NoahのAgentの詳細で道具の一覧（「こんな事を頼めます」）が出ていなかった54系列のうち39系列について、道具の定義の写しを取り直した（相手が道具を足したり書き直したりして、同梱の写しと合わなくなっていた）。取り直す道具 `scripts/noah-tool-catalog-refresh.mjs` を足し、写しを系列ごとに2つまで持てるようにした（本番の巡回が相手を確かめ直すまでの間も、一覧を消さない）。道具は呼ばず、握手と道具の一覧を読むだけ。カードの「要る情報」は、必須の項目の名前と任意の項目の数だけにした（[PR #130](https://github.com/iceiceice999/rock/pull/130)。[task 128 の 9.8](codex/tasks/128-noah-agent-explain.md#98-道具の定義の写しを取り直す2026-11-28)）。
- NoahのAgentの詳細を、見ただけでやる事がわかる並びにした（本人指示）。名前の行の「接続」の下に、押すと何が起きるか（例: 利用開始の画面に進み、パスキーで始められる）の1行と、料金・道具の数・利用の数などの札を出す。その下に「こんな事を頼めます」（道具ごとの説明と要る情報）、「使い方」（接続する → やる事を選んで要る情報を入れる → 結果がこの画面に出る）、「安全のために」（送り先・Noahが作った物ではない事・いつでもやめられる事）。技術の詳しい情報（操作の流れと道具）はその下に残す。並びは、オープンソースのFlathubのアプリの頁（Apache-2.0）と、Docker MCP Hub・Chromeウェブストアを参考にした（コードは借りていない）。詳細の頭の文字が、下へ読み進めた時に本文と重ならないよう後ろをぼかし、ダークモードで出どころの欄が白い箱になっていたのを直した（[PR #130](https://github.com/iceiceice999/rock/pull/130)）。

- NoahのAgentの詳細で、「操作の流れと道具」（ほかのAgentでは「使い方を読む」）を最初から開いた状態にした（本人指示。開かないと、そのAgentでできる事と使い方の流れが見えなかった。閉じることはできる）。体調ノートの「保存しました」「全部消しました」と保存できない時の文を、押したボタンのすぐ下に出すようにした（スマホではページの上に出て、画面の外になっていた）。本番の確かめの道具で、本番の決済がまだ設定されていない時の503（「決済の接続設定が完了していません」）を、壊れた物と分けて「設定していない」と出すようにした（[PR #130](https://github.com/iceiceice999/rock/pull/130)）。

- 事業設計書、フロント・バックエンド仕様書、ER図の11月28日版PDFを[設計資料の一覧](docs/noah/README.md)から開けるようGitに保存（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- 生活必需品の定期便とeSIM月800円の還元控除・別払いを[300人の一枚図](docs/assets/noah-esim-agent-income-300.pdf)と事業・画面・バックエンド・ERに反映し、Agentの平均利益から箱に必要な受注件数を逆算（[PR #124](https://github.com/iceiceice999/rock/pull/124)、料金案は[PR #125](https://github.com/iceiceice999/rock/pull/125)）。

- 個人Agent利益の本人90%・共同還元10%案と[300人の定期便・最低給付の一枚図](docs/assets/noah-personal-agent-pool-300.pdf)を事業設計書・フロント・バックエンド・ER図に反映（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- 4枚のメモと事業・技術仕様の対応を照合し、事業設計書に「スキーム × 目標」の成立例・反例と初心者の相談例を追補。定期便の解説を決定済みの原資・配分条件に統一（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- Agentの追加、依頼時に渡す入力、計算と返却、解除後に残るものを[4経路の一枚図](docs/assets/noah-agent-plugin-routes.pdf)にまとめ、事業設計書・フロント／バックエンド仕様・ER図に反映（task130、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- [Eve Newsのローカル記事下書き](toolkits/eve-news/draft.mjs)に工程の見本でのモデル自動選択と本人指定を実装し、[モデル選択と7ジャンルのデータ設計](docs/noah/agent-models-and-data.md)を事業設計書・フロント・バックエンド仕様・ER図に反映（task130、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- [eSIMの専用クラウド](docs/structure/03-esim.md#8-esimで開く本人専用クラウド2026-11-25本人確定)を運営が管理する場所、参加型Agentの主計算を各利用者の端末と定め、事業・画面・実行・ERの設計を訂正（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- Eveの[Agentの公式](docs/services/eve-si.md#agentの公式)に「スキーム × 目標」の成立条件、同じスキームで成立する例と成立しない例、実行・検収の判定を記録（task130、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- 4枚のメモからEveのAgentの構成、Noahの専用クラウドと参加端末の責任分担、成果と還元の対応を[事業設計](docs/noah/shared-compute-business.md)・事業全体のWord版・フロント／バックエンド仕様・ER図に反映（task130、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- Eve・Noahの開発・受注・参加型計算・還元を、[フロント仕様](docs/noah/business-frontend-spec.md)・[バックエンド仕様](docs/noah/business-backend-spec.md)・[ER図](docs/noah/business-er.md)に記録（task130、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

## 2026-11-28

- NoahにPCのキーボードの近道を追加（Cmd/Ctrl+K と「/」で検索、「?」で近道の一覧、g→h・e・a・s で移動。入力中と日本語の変換中は効かない。5か国語）。ボードへの保存は押した直後に印を変え、失敗したら戻す。詳細の先読みは 2026-11-26 の即時表示の決定どおり入れない（spec-128 の第2段、PR #129）。
- Noahの戻る操作を直した。Eveの会話ごとにURL（`?eveChat=`）を持たせ、戻ると前の会話、次にEveの前の画面へ戻る。パッケージ詳細を閉じると1段戻る。共通メニューとロゴは読み直さずに移り、一覧ではロゴで先頭へ戻る。iPhoneのホーム画面版に左端からの戻るスワイプを追加。新しい画面だけ160msで出す。設計は `docs/noah/spec-128-back-and-feel.md`（有名なWebアプリ7つとAppleの指針から優先順位を決めた。PR #128）。

## 2026-11-27

- Noahの本人用Workに資料・固定条件・検品を保存し、原文を保った修正と次の依頼への引継ぎ、既存の確認待ち一覧を接続（task143、[PR #123](https://github.com/iceiceice999/rock/pull/123)。本番未公開）。
- [Noah参加型計算の事業設計書](docs/noah/shared-compute-business.md)に顧客・提供価値・月額収入・提供者の作業料・採算・有料化条件を整理し、クラウド配置と事業正本に接続（task130、設計のみ、[PR #124](https://github.com/iceiceice999/rock/pull/124)）。

- Noahの「まだ誰も動かしていない」Agent（その日167件）を、本人の許可で本番で1件ずつ確かめた（task129 D6）。読み取りだけと宣言され入力の要らない道具だけを1回頼み、73件が動いて一覧で「動いた」に。鍵や相手のアカウントが要る23件・入力が要る24件・相手の混雑で一時的に失敗1件・読み取りだけの道具が無い37件・握手が通らない9件（6時間あけて確かめ直し、2回続けて通らない物を外す候補に）を記録。同じ確かめを `node scripts/noah-prod-check.mjs unverified --write` で繰り返せるようにした。目的型のAgent「体調ノート」（/noah/goals/health、無料）を追加。毎朝の睡眠・体・気分を5段で記録し、週の平均と先週との違いを振り返る。記録は端末のブラウザにだけ置き、書き出しと全部消すができる。病気の判断や薬の指示はしない（task142、[PR #126](https://github.com/iceiceice999/rock/pull/126)）。

- Noahの公開前の残りを修正（task129 D2・D7・D8）。1人が1つのAgentへ頼めるのは、そのAgentの1分の枠（30回）の3分の1まで（本人の1分の上限を上げても変わらない。1人が30回送った後も別の人が頼めることを回帰検証）。Noahの全部の画面（73画面と星座名のURL）で、押す所を390px・1280pxとも44px以上に（ボタン・リンク・選ぶ欄・開く印・チェックボックスの行に共通の下限。各画面の36〜43pxの指定も44pxへ）。「初回の売上」のサインインと「参加型計算」のログインを、元の画面へ戻るChatGPTのサインインへ変更（/noah/accountでは同じ画面へ戻り続けて進めなかった）。Noahの画面に /noah/account へ行く「サインイン」「ログイン」が無いことを検証。本番の確かめを `npm run noah:prod:check` 1つで行えるようにした（全部の画面を2つの幅・本人の有無で測る、APIのprobe、端末の違い、`--write` で受入と一周）（[PR #127](https://github.com/iceiceice999/rock/pull/127)）。Turnstileは未導入（本人の判断）。

- 11-25 の会話への本人回答（2026-11-27）を設計書に入れた（Opus / Noelle）: 07 に本人回答 3 行と、本人が任せた既定（作者の分は「入金 − 費用」の 20%、手数料は今の決まり、予備の率 5%）。定期便は中身おまかせ・生活に必要な物だけ・基本は物、従量は本人の予算から引き報酬はまず会社に入る、有料 600 円は eSIM 月 800 円に置き換え、予算の配り方に参加型計算の記録を使う（spec-124・04・05）。trial-300 に招待の既定案（Clubhouse・Muse の例から。4.1）、「これしたらお金稼げる」を優先する時の特定商取引法の条件、初回の体験の位置づけ。登録Agent に初回の 1 ボタンの自動入力。貼り直した会話で外れた段落を元にした行を 07・05・spec-115・01・安全の下書きから外した。コードの変更はなし。 [PR #125](https://github.com/iceiceice999/rock/pull/125)
- Eveから出典整理・無料記事作成・CSV整理を同意した別アカウントの端末に依頼し、検収結果を受け取れるようにした。本人限定の無料試験と端末ごとの停止に対応（[PR #122](https://github.com/iceiceice999/rock/pull/122)）。

- 参加型計算の月額契約、同意した別の利用者のAndroid／Linux端末での公開英文の分類、結果検収、提供停止・自動更新停止を実装（task130、[PR #121](https://github.com/iceiceice999/rock/pull/121)）。

- Eveチャットの初期接続失敗を修正。既存のNoahブラウザー本人確認をGET/POSTに適用し、所有者分離・管理/課金API拒否を回帰検証（[PR #120](https://github.com/iceiceice999/rock/pull/120)）。
- Eveの開発相談を端末保存のチャットへ変更し、入力例・追加相談・設計案の下書き保存と、本文を保存しないクラウド推論を追加。同意による他利用者向け端末計算と月額契約は設計のみ（task130、[PR #119](https://github.com/iceiceice999/rock/pull/119)）。

- 登録情報（/aries）上部の「← タイムライン」と余白を撤去（task140、[PR #116](https://github.com/iceiceice999/rock/pull/116)）。- PR #100 の設計監査補正として、Eve需要とファンド候補、容量・出典・canonical Receipt、PAPER/no-deposits、農家/受取人Receipt、catalog gate、候補額の表示境界を明文化。実装・実資金は未着手。

- Noahの購入用カタログをホームのタイムラインへ統合。共通検索・連続スクロールから料金と購入条件を開き、旧marketplace URLも同じ一覧へ転送（task140、[PR #113](https://github.com/iceiceice999/rock/pull/113)）。
- Noahの審査済みピンを、審査者の一覧・ディレクトリ・詳細へ接続。読む時にも形を確かめ、200件のうち190件以上が合うまで一般表示を閉じる。詳細には同じ図解、日本語の題、「Noah の説明」、「入れる物 → 返る物」、提供者の原文を表示。本番D1と一般公開は変更なし（task131、[PR #109](https://github.com/iceiceice999/rock/pull/109)）。
- NoahのeSIM案内・登録情報・Agent登録に、保存情報の再利用目的と送信前確認を共通表示。6言語対応と、現行同意版への再同意がない旧プロフィールの自動再利用停止を追加（task11、[PR #96](https://github.com/iceiceice999/rock/pull/96)）。実eSIM契約・発行・クラウド接続は対象外。

## 2026-11-26
- Eveでの新規Agent開発・収益見込み・農家への支払いとNoahの定期便を、現行台帳と照合して設計。実装と実資金の受入は今後（[PR #100](https://github.com/iceiceice999/rock/pull/100)）。

- Noahの招待制「初回の売上」に、実行前の本人確認、重複する成果・着金イベントの不変性、取消後の再開を検証する回帰試験を追加。累計150分の上限後も成果・納品・着金照合を継続し、本人の報告を別担当が照合した手取り実績だけで有料クラウド案内を表示する。収益予測・分配額とは分離し、本番D1・実取引・資金移動・公開切替は行っていない（task114、[PR #101](https://github.com/iceiceice999/rock/pull/101)）。

- Noahの収集実行の結論と出所ごとの実掲載を分離し、掲載後の公開 Hacker News API から2時間鮮度を計測。全体 failure でも161件を掲載した run #102/#103 を回帰例に追加（task125）。

- Noahの詳細1件のカード構築と接続DB読取を軽量化。一覧を一行の下線タブへ整理し、動画上の反転文字と画面外の動画解放を追加（task140、[PR #106](https://github.com/iceiceice999/rock/pull/106)）。
- YouTubeプロフィールからのCowAgentガイド404を復旧し、現行のMac導入・Runner承認・実行対応Agent・成果確認へ接続。CowAgentの紹介情報と未確認の実行を区別（task141、[PR #111](https://github.com/iceiceice999/rock/pull/111)）。

- Noahのタイガーをオフライン専用に分離し、通常の読込を小さな表示へ変更。詳細の重複取得・無関係な外部応答の待機・カードの再計測ループを削減（task140、[PR #105](https://github.com/iceiceice999/rock/pull/105)）。
- Noah詳細の待機画面を公開情報の先行表示へ変更し、全件を初期表示、トップの帯を撤去、登録の不足情報を詳細に表示（task140、[PR #104](https://github.com/iceiceice999/rock/pull/104)）。 当時のSites第259版は main `34622c1031` と同じtree `855e2f1128aa05ee99280fcd115a346df72e3319` で公開確認済み。

- READMEの開発状況と設計書を公開第258版のホーム・Agent詳細に合わせ、収益明細と専用eSIMの確認範囲を更新。[PR #103](https://github.com/iceiceice999/rock/pull/103)

- Noahの全体設計・図解・定期便仕様を11月24日の決定にそろえ、試行中の無料・配分なし、翌月以降の差し引き、定期便の公開前条件を明記（task124）。
- 製品と契約の正本を現行GitHubリポジトリにそろえ、旧リポジトリはPRとソースの履歴として記録（task129 D12）。

- Noahの戻る導線をロゴに統一し、詳細ヘッダーと表紙の境界を撤去（task140、[PR #102](https://github.com/iceiceice999/rock/pull/102)）。 当時のSites第258版は main `b7e4ccfc6b` と同じtree `49044254314da1b9ef2f5b30517630684df3bc46` で公開確認済み。

- Noahの単一一覧を既存推薦規則に接続し、スクロールによる連続読込へ変更（task140、[PR #99](https://github.com/iceiceice999/rock/pull/99)）。 当時のSites第256版は main `415f31cb99` と同じtree `3e2defcb13bd2884f863fe40c82711782e954f2d` で公開確認済み。
- NoahホームのToday・注目・目的別・タイムラインを一つのAgent一覧へ統合。利用できる仕事はカード内に表示し、スマホ上部メニューの重なりを解消（[PR #97](https://github.com/iceiceice999/rock/pull/97)）。 当時のSites第254版は main `78b59bb63c` と同じtree `2b510137f339dc20d955643cb1540cc43d776e88` で公開確認済み。

- Noahの接続・登録・保存・審査から、既存のChatGPTサインインに移動して元の画面へ戻るようにした。選んだAgent・道具・依頼例を同じタブで引き継ぐ（[PR #91](https://github.com/iceiceice999/rock/pull/91)）。

- NoahのAgent詳細でアイコン横に接続ボタンを置き、操作の流れと道具を折りたたんだ。Enzo’sの依頼例は送信先の確認とログインを経て、編集できる検索欄に引き継ぐ（task 128、[PR #91](https://github.com/iceiceice999/rock/pull/91)）。

- Noahの全画面読み込みとスケボー試作から、進捗バー・百分率・バー下の読み込み文を削除（[PR #91](https://github.com/iceiceice999/rock/pull/91)）。

- Noahがオフラインの間も、読み込み画面と同じ「点のトラ」で遊べるようにした。オンラインで準備済みのブラウザは圏外での再読み込みにも対応。中くらいの難しさを既定にし、障害物ごとに1/404で現れる魔法の星と8秒間の無敵を追加（[PR #91](https://github.com/iceiceice999/rock/pull/91)）。

- Noahの既存12画面に星座名の短いURLを割り当て、人型アイコンと旧プロフィールURLを `/aries` に接続。Sites v251 で公開し、12経路を本番で確認（[対応表と配備記録](codex/tasks/139-main-public-pages.md#noahの星座名url)、[PR #89](https://github.com/iceiceice999/rock/pull/89)）。

- Noah全画面の左ナビと常設下タブを撤去し、全項目を右上の「… メニュー」へ統合（task140、[PR #93](https://github.com/iceiceice999/rock/pull/93)）。
- 接続対応Agent詳細の口コミ取得で系列IDをproject IDとして送っていた不具合を修正。掲載済み系列から正規評価IDを読み取り専用で解決（task129、[PR #94](https://github.com/iceiceice999/rock/pull/94)）。

- 公開ストアのヘッダーを Nöah 表記に更新（[PR #92](https://github.com/iceiceice999/rock/pull/92)）。

- NoahトップのMemoryがツール実行前の文章や空の要約で終了する回帰を修正。公式ツールの実行と成果ファイルを確認する試験を追加（task125、[PR #95](https://github.com/iceiceice999/rock/pull/95)）。

- NoahのAgent詳細を共通の一画面構成へ統一。操作の設定の黒白切替を全画面へ共有し、研修動画の無音ループ・自然な境界・本人用Agentへのプラグイン追加を実装（task129、[PR #90](https://github.com/iceiceice999/rock/pull/90)）。

- Noah Runnerの接続承認URLが公開ページ制限で404になる回帰を修正。接続コードの受け渡しと未知の配下URLの拒否を検証（task139、[PR #87](https://github.com/iceiceice999/rock/pull/87)）。

- Noahの保存情報の読込中・失敗時に再入力を求めず、Safari/Chromeの自動入力にプロフィールとAgent登録を対応。Chrome標準の自動入力・保存・再利用を390px/1280pxで検証（task136、[PR #82](https://github.com/iceiceice999/rock/pull/82)。未公開、Safari実機は未検証）。

- eSIM専用クラウドのホーム・接続画面に準備中と実回線未受入を明記し、設計書・READMEと表示を整合（task135、[PR #86](https://github.com/iceiceice999/rock/pull/86)）。

- Noahの自分のAgent・実行中・保存したものの横タブを撤去し、既存の共通メニューへ統一。見出し・保存内容の絞り込み・旧URLは維持（task129、[PR #85](https://github.com/iceiceice999/rock/pull/85)）。

- Noahの検索・タイムライン・ココナラ入口をホームへ統合し、登録情報・権限の入口を人型に一本化。旧explore URLの検索条件を保持して転送（task140、[PR #84](https://github.com/iceiceice999/rock/pull/84)）。




- 第243・244版の公開記録とAgentの受入状況を進捗台帳に反映。READMEの無料クラウド枠と設計案内のEve表記を更新（[task138](codex/tasks/138-cross-chat-sync.md)、[PR #83](https://github.com/iceiceice999/rock/pull/83)）。
- avoado.siの公開画面を現mainのNoah・Eveの導線へ整理。旧企画の画面を410、未知の画面を404にし、旧URL転送・審査者限定・sitemapを整合（task139、[PR #81](https://github.com/iceiceice999/rock/pull/81)）。


- 公開前のCodeQL指摘を受け、Noah収益パックの排他的ファイル作成・開いたファイルの検査と容量制限、登録試験の送信先照合を補強。既存出力の上書き防止とリンク拒否を回帰試験へ追加（[PR #80](https://github.com/iceiceice999/rock/pull/80)）。

- 関連チャットと20 PR、miiの未コミット43ファイル、最新パッケージ設計を照合して統合。task番号の衝突を134〜137へ整理し、最新仕様に回帰試験を合わせた（[task138](codex/tasks/138-cross-chat-sync.md)、[PR #80](https://github.com/iceiceice999/rock/pull/80)）。全体verify成功（本体5,558成功・失敗0）、CIのWeb計測件数をNoahアイコン込みの9へ整合。

- Noahの設計に掲載・本人用登録・経路別の成果判定を反映。11月25日の2,428件再調査と本番の再開条件を記録。パッケージの単一ボタン開始、月間成果、eSIMの接続枠案を仕様化（task123・126、[PR #79](https://github.com/iceiceice999/rock/pull/79)）。

- VS Codeを「avokado（統合版）」の単一workspaceへ切り替え、最新eSIM設計・統合ブランチ・ウインドウ1件を画面確認（task133、PR未作成）。

- 最新`origin/main`を土台にローカル設計・収益パックを`avokdo`へ統合。旧`avokado-main`と35ファイルを復元用に保全し、VS Codeの単一入口`avokado.code-workspace`と配置表を追加。ローカルtask番号を131・132へ整理（task133、PR未作成）。

- 第244版の共有Word 3冊をGitに収録し、[設計索引](docs/README.md#共有word-3冊)と[ハッシュ台帳](codex/tasks/138-cross-chat-sync.md)から開けるようにした（[PR #88](https://github.com/iceiceice999/rock/pull/88)）。

## 2026-11-25

- ルートに Claude Code 用の `CLAUDE.md` を追加（Opus / Noelle。本人指示「これ全部とりこんで」）。「Fable 5.2必須プロンプト100選」を作業規則に整理し、冒頭で `AGENTS.md` を読み込み、食い違ったら `AGENTS.md` を優先と明記。このリポジトリでは `progress.txt`・`tests.json`・`init.sh` を作らず、記録は PR 本文と CHANGELOG に残す形に合わせた。コードの変更はなし。（旧リポジトリ k999ln/rock の PR #408 から移した。本人「この3日間の成果ぜんぶgitにあげて」） [PR #71](https://github.com/iceiceice999/rock/pull/71)

- SPIDER の手入れ: `sites/avocado-mini` の開発用 vite（astro 経由）を 8.3.1 から 8.3.8 に上げ、high の穴（server.fs の外のファイルが読める等）を消した。lockfile が穴のある版へ戻らない事の試験（`tests/dependency-floor.test.mjs`）を足した。avocado-mini の high は 1 → 0（Opus / Noelle）。（旧リポジトリ k999ln/rock の枝 `claude/spider-daily-20261122` から正本へ移した） [PR #72](https://github.com/iceiceice999/rock/pull/72)

- Eve を、組み合わせを本物の部品で回せる所まで作った（Opus / Noelle。本人「eveも完成品作って」。task 130）。残りの部品 6 つ（案件を比べる・記事・見出し画像・LP・置き場・ブログに出す）を Eve が作り、手元の Qwen と Jev の判定で確かめた（すべて通過）。公開の公式の頁だけから需要の台帳に 2 件を入れ、A8.net × 登録済みのブログ × ロリポップ！AIエージェントクラウドの組み合わせを「本番に出せる」にした。本番の実行役（`scripts/eve-run.mjs`）で 1 回回し、記事・画像・LP を作って、本人の番（A8.net の登録）で止まっている。公開・登録・申請・送金はしていない（[PR #78](https://github.com/iceiceice999/rock/pull/78)）。

- 2026-11-25 のノエルとかいやの会話（本人が貼った書き起こし 2 本）を設計書に取り込んだ（Opus / Noelle。本人「これ取り入れて全部しっかりちゃんと」）: 07 に会話の 6 行と未決 5 行（定期便の形・利用者のお金・会員登録・配る率と売値・データ）。05 に収益の候補「安全の早期発見」と、出口・組織・時間（6 章）、先の事業の構想（7 章）。spec-124 と 04 の配給に「1円も取らない」「一人当たりの予算の中で買い物」「食材・生活必需品・伝統工芸品」。trial-300 に招待と登録の見せ方。登録Agent に iPhone の連絡先からの自動入力。spec-115 につないだアカウントからの推薦の候補。01 に没入の映像の構想（8 章）。03 に通信の秘密。新しい下書き [services/noah-safety-early-warning.md](docs/services/noah-safety-early-warning.md)。会話は決定と意向を分けて書き、前の決め事と合わない所は本人の回答待ちにした。コードの変更はなし。 [PR #77](https://github.com/iceiceice999/rock/pull/77)

- 本人用収益パックを同一コードで3周検証し、実携帯3回・クラウド出力の良否と未修正の入口/入力保持/事実性の問題を [task132](codex/tasks/132-noah-revenue-pack-phone.md) に記録。公開受入は未完了（[PR #76](https://github.com/iceiceice999/rock/pull/76)）。
- 最新mainと公開版241の差分を保全し、本人用の無料クラウド3担当を携帯・PC共通のNoah画面へ接続した。公開・実携帯の受入は [task132](codex/tasks/132-noah-revenue-pack-phone.md) に分けて記録（[PR #76](https://github.com/iceiceice999/rock/pull/76)）。


- eSIMから本人専用の非公開クラウドを使う方針と、人の確認・法的手続き後の公的機関への必要最小限の情報提供を`docs/structure/03-esim.md` §8〜10へ反映。02・04・専用端末設計・READMEへ接続し、提携／実装／運用は未確定と明記（task132、PR未作成）。

- 本人用収益3担当のクラウドalarm実行器を`services/noah-revenue-runtime`へ追加。6試験通過、無料プラン確認・配備・実携帯受入待ち（PR未作成）。

- 本人Pixel 10へWi-Fi ADBで収益業務パックを接続し、携帯のVanadiumから3担当の開始・成果表示を実測。loopback限定・一回接続・本人cookie・Origin確認・停止の操作画面と10試験を追加。登録情報は不要で保存なし。クラウド常駐とは区別（task131、PR未作成）。

- 本人用収益業務パックを追加（`toolkits/noah-revenue-pack/`、`lib/noah-revenue-pack.ts`）。公開MIT定義3件を固定し、eSIM不要の匿名無料クラウドで3担当の応答と生成使用額0を確認。Work保存・重複防止・停止・無料枠待機を7試験で検証し、全体verify成功。モデルが補った未確認情報は別途修正し、実売上・クラウド常駐・スマホ起動は未受入（task131、PR未作成）。


- avokadoの事業設計プロンプト（`docs/prompts/avokado-business-design.md`）に、eSIMから自社管理クラウドを使う標準導入、従量料金の確認、外部Agentの提供元クラウドを明記した。4テーマの生成時に `scripts/build-avokado-business-prompt.mjs` が両リポジトリの資料を取得し、正本からeSIMと外部実行の根拠も添える（ローカル作成、PR未作成）。

- Noahのピンのカードを題名だけにし、絵を見えている間繰り返すようにした。保存は PC でマウスを乗せた時だけ、スマホは題の右の「…」から出す（本人の指示「文章いらない、題名だけ」、本人の決定「見えている間は繰り返す」「乗せた時だけ出す」）。ピンの動画（集めた動画を 5〜8 秒・縦 3:4・音なしのループにした物）を、作者の表紙の次に出せるようにし、変換の道具 `scripts/noah-pin-video.mjs` と、Agent ごとに動画を選ぶ式を足した。集めて割り当てるのは task 132（本人の指示「こういう動画をgifにしてピン画像にする」）。
- Noahのピンの図解の色を、紫をやめて、赤・黄・青・白を中心にしたポップな 8 組にした（本人の指示「全体的に紫っぽい」「もっとポップにポケモンセンターみたいな感じにして」）。1 枚ずつ黄金比の並びで組を選び、隣は違う組。配色の黄金比 70:25:5 と字の読みやすさは 8 組の全部で試験が確かめる（`lib/noah-pin-diagram.ts`・`tests/noah-pin-scene.test.mjs`）。
- Noahのピンの図解の枝に、最新の main（kaiya.kk の作者が選ぶ表紙・場面の絵・共通のカード `NoahAgentPin`）を取り込んだ（Opus / Noelle。本人の決定「作者の表紙→図解→場面」「main のカードに図解を入れる」、本人「この3日間の成果ぜんぶgitにあげて」）: カードの絵は、作者の表紙 → 資料の図解（`pin` がある時。絵は横長 539:208）→ 場面の絵の順（`components/noah-art-motion.tsx` の `NoahPinMotion`）。字の大きさと並びは main のカードに合わせ、前の App Store 型のカードの CSS は外した。main で task 130 が eve.si に使われていたので、ピンの指示書は [task 131](codex/tasks/131-noah-pin-scenes.md) にした。 [PR #70](https://github.com/iceiceice999/rock/pull/70)

- Noahの設計に掲載・本人用登録・経路別の成果判定を反映。11月25日の2,428件再調査と本番の再開条件を記録。パッケージの単一ボタン開始、月間成果、eSIMの接続枠案を仕様化（task123・126、[PR #79](https://github.com/iceiceice999/rock/pull/79)）。

## 2026-11-24

- Eve の部品を 5 つ作った（Opus / Noelle。本人「全部任せるから最後までやって」。task 130）: 規約を読む（引用が規約に文字どおりある項目だけ）、検索の言葉（ウィキペディアの件数で裏付け）、台本（広告の表示と言い切りを決まった式で守る）、広告の表示・表現の点検、成果・売上を読む（レントラックスの売上一覧の CSV）。手元の Qwen と同じ見本・Jev の判定で 1 回ずつ確かめ、5 つとも通った（落ちた版も記録）。設計図の規約の確かめを research.terms に分け、470 通りすべてを止める能力は 0 になった。レントラックスと登録済みの媒体を使う組み合わせ（affiliate:ai-tools:blog:rentracks。部品 5 工程。元の組み合わせは変えない）。
- Eve の能力の確かめを本物の候補へ送った（Opus / Noelle。本人回答 13:54「全部送ってよい」。task 130）。Noah の 205 件から能力の語で当たった 54 件のうち、読むだけで見本を入れられる道具を持つ 29 件へ 1 回ずつ送り、Jev の判定に通った物は 0 件。送信・購入・電話・申込などの道具は呼ばない。`scripts/eve-verify-run.mjs`、記録は `data/eve-verifications/2026-11-24.json`。

- Noahのピンの図解の色とカードを、Mac の App Store のようにした（本人の指示「こんな感じの色味にして　今のやつじゃ飽きるから黄金比を活用して」「黄金比カラーになってない」と画面の録画）。1 枚の絵を、配色の黄金比「ベース 70%・メイン 25%・アクセント 5%」の 3 色で描き、24 種類の図の形を塗りの面積が 70:25:5 に近くなるまで直した（ならして 72:24:4）。カードごとの 3 色は、ベースの色相を黄金角ずつ回して変える（隣は必ず違う色）。カードは白い地に色の絵、その下に分野・題・入れる物 → 返る物。字はどの枚でも WCAG 4.5 以上（`lib/noah-pin-diagram.ts`・`components/noah-pin-grid.tsx`・`components/noah-pins.module.css`・`components/noah-shelf.tsx`。試験 `tests/noah-pin-scene.test.mjs`・`tests/fixtures/noah/pin-raster.mjs`）。
- Noahのピンの図解の色を、App Store の Today のカードのような、1 枚ずつ違う深い色の組（12 組。夜空・苔・琥珀・葡萄・深い青緑・金・炎・霧・ピーチ・レモン・空・ラベンダー）にした（本人の指示「色味がダサい」「こんな感じにして」）。カードは色の組の 1 枚で、図解の下の同じ色の帯に題・説明・保存。字はどの組でも WCAG 4.5 以上、並んだカードは同じ色にしない（`lib/noah-pin-diagram.ts`・`components/noah-pin-grid.tsx`・`components/noah-pins.module.css`。試験 `tests/noah-pin-scene.test.mjs`）。
- Noahのピンの図解の部品の出方を、可愛い動き「ぽよん」にした（本人の指示「もっと可愛いアニメーション」「cuteじゃなくて可愛い」。Motion Prompt の #001 ポップインのばね＋#011 スクワッシュ＆ストレッチ。ぽよん・ぴょこっ・ふわっ の 3 つを見比べて、本人がぽよんを選んだ）。図の形・色・順番は元のまま（`lib/noah-pin-diagram.ts`。試験は全部の図で、札・はみ出し・伸び縮み・止める時に揺れが収まっている事を確かめる）。
- Noahのピンの図解（バージョン TAKE）を、しょうへい（@showheyohtaki）さんが MIT License で公開している Motion Prompt の図解パック（#217〜240）のコードの書き写しにした（`lib/noah-pin-diagram.ts`。canvas。面・色・形・組み上がる速さは元のまま、仮の字は Agent の札に、作り話の数は描かない、画面に入った時に1回組み上げて止める）。許諾は `vendor/motion-prompt/`。グリッドの図解のカードは元のギャラリーと同じ並び（絵の下に太い題と灰色の行。保存は絵に重ねない）。棚の17枚の図と札を選び直した。試験 `tests/noah-pin-scene.test.mjs`（本人の指示「この人のレポジトリかなんか公開してるんじゃないの真似して欲しいんだけど」）。
- Noahのピンの絵をバージョン TAKE に作り直した: 資料の図解（しょうへいさんの「資料で使う図解・グラフの名前」の24種類。ロジックツリー・フローチャート・ゲージなど）から、その仕事に合う図を選び、札は元の文にある言葉だけ。灰色の面に青1色、画面に入った時に1回描かれていく。棚の17枚を16種類の図で描き直し、Luna Max の指示書（task131）を24種類から選ぶ形に直した（本人指示「バージョン1って名前で保存して次のやつはバージョンTAKEで保存して全部作り直して」。バージョン1は枝 `claude/noah-pins-version-1`。`lib/noah-pin-scene.ts`・`components/noah-pin-scene.tsx`・spec-115 の 9 章）。
- Noahのピンの場面の絵が、画面に入った時に1回だけ、その仕事を絵の中で演じて止まるようにした（本人の決定「画面に入った時に1回」。見本集 motion-prompt の動きを型ごとに1つ。CSSだけ・動きを減らす設定では止まった絵）。スマホの2列で保存のボタンに隠れていた ✓・！・地図のピン・施設の札・硬貨を移し、字が入らない事を試験で確かめる（`components/noah-pin-scene.tsx`・`components/noah-pin-scene.module.css`・spec-115 の 9 章）。
- Noah の全画面の読み込みに、マスコット「点のトラ」のスケボーゲームを入れた（`components/noah-tiger-game.tsx`・`lib/noah-tiger-game.ts`）。今は難しい版（開いた瞬間に始まり、穴が 1 つだけの壁をくぐる）で、ふつう版は `NOAH_TIGER_NORMAL` として残す。どの穴も通れることと壁の間隔をテストで確かめる。見本の HTML とふつう版・難しい版の記録は `design/references/`（本人指示 2026-11-24 04:57・05:04・07:05。枝 `claude/noah-tiger-loading`。[PR #69](https://github.com/iceiceice999/rock/pull/69)）。
- マイAgentのブラウザー保存先から、同じ本人の収益記録を作成・再表示できるようにした（[PR #68](https://github.com/iceiceice999/rock/pull/68)）。
- マイAgentで収益系Agentの成果を開くと、同じ仕事の承認額・実入金・最終費用と作者20%の確定状況を確認できるようにした。証憑の連携前も表示する（[PR #67](https://github.com/iceiceice999/rock/pull/67)）。
- Noah の道具カタログを掲載中の系列に合わせて再採取した。接続先の説明の冒頭と入力項目を同梱し、取得・照合の結果は [task 128](codex/tasks/128-noah-agent-explain.md#95-掲載系列の道具定義を再取得) に記録。 [PR #65](https://github.com/iceiceice999/rock/pull/65)
- Noahの登録シートを、保存情報の再利用と不足項目だけの入力で元のAgentへ戻れる流れに変更。保存・送信先・料金条件を操作前に明示し、スマホ/PCと関連回帰を検証（task 131、[PR #63](https://github.com/iceiceice999/rock/pull/63)。未公開）。
- 収益型の組み合わせ詳細で、申込承認と実入金後の作者分20%を計算例で確認できるようにした。費用を確認できない場合は作者分を未確定にする（[PR #61](https://github.com/iceiceice999/rock/pull/61)）。
- つなぐ役を、本人の最初の決定どおり Noa から Eve にまとめた形へ戻した（Opus / Noelle。本人回答 13:54「前者で」）。同じ日に main で「内部ではNoaが接続を組み立てる」と書き換わっていた AGENTS.md・00・04・06・services/eve-si.md を戻し、07 に回答を 1 行足した。目的型・収益型の定義など、ほかの追記はそのまま。コード識別子と API は変えない。
- 組み合わせの作者の分を「入金 − 費用」の 20% に決めた（Opus / Noelle。本人回答 13:54。`EVE_AUTHOR_SHARE_BPS` = 2,000。Noah の Agent の作者と同じ割合）。目的型・収益型の 2 つの型と、能力を確かめる見本の仕事の送信も、本人の回答として 07 と services/eve-si.md に記録した。
- eve.si の設計書（Claude の文書）の全文を [services/eve-si-design.md](docs/services/eve-si-design.md) に写した（Opus / Noelle。本人「gitにあげて」）。図 4 枚は原本だけ。本人の回答 ⑧ の書き方が main で変わった事を、写しの頭に書いた。
- 稼ぐ設計図 470 件の 1 年目の月の利益を、公開の数字で見積もった（Opus / Noelle。0 円も入れた平均）: 1 件あたり月 −380 円。動画の作る費用（月 3,000 円）が見込みより大きいため。動画と画像をオープンソースで作れば +259 円。あわせて、オープンソースの自分で動く Agent の 2026 年 10 月の一覧と、Noah での組み合わせを docs に置き、目的型の Agent は一旦無料という本人の答えを記録した（[PR #60](https://github.com/iceiceice999/rock/pull/60)）。
- Noah内のMac接続を登録なしの保存先に結び、Runnerの資格情報をNoahに限定した。本人承認後、このMacの専用Linux VMで入力・読取・画像取得を実行し、Noahで成果を受取。白背景の旧faviconを透過済みNoahロゴに更新し、Webの公開名をNoah・Eveへ修正（task 83、[PR #64](https://github.com/iceiceice999/rock/pull/64)）。
- Eveがモデル1回で複数Agentの設計案を返し、相談記録に各担当の入力・成果と、本人の目的または案件の成果地点・確認方法を残すようにした。PCのナビゲーションで作者画面の名前を読みやすくした（task 130、[PR #58](https://github.com/iceiceice999/rock/pull/58)）。

- Eveの相談で、Hermesが組み合わせ案をその仕事のメモに保存できるよう、道具を呼ばずに答えた場合の再試行を修正した（task 130、[PR #57](https://github.com/iceiceice999/rock/pull/57)）。
- ストアのAgentエンジニアリングでEveに直接相談し、複数Agentの役割と受け渡しを確認できるようにした。組み合わせの日本語の素材照合と予算の判定も修正した（task 130、[PR #49](https://github.com/iceiceice999/rock/pull/49)）。
- Eve（eve.si）のエージェントエンジニアリングを実装した（Opus / Noelle。本人「最後までやって」。task 130）: 組み合わせファイル `eve-combination/1` と検査の規則 1〜9、宣言型のつなぎ目、試運転（外へ出す工程は動かさない）、出典付きの需要の台帳、型への当てはめと型に無い組み合わせの発見、Jev の成績表（外部の記録だけ）、作り直しの提案（2 割以上良い時だけ。採用は本人）、作者の受け取りの計算（入金の記録だけ。割合は未決）。画面 `/os/eve/combinations` と API `/api/eve/combinations`。最初の 1 本は「AI の道具の紹介 × 自分のブログ（金融以外）」。試験 43 件。 [PR #49](https://github.com/iceiceice999/rock/pull/49)
- AgentエンジニアリングのEveに相談すると、Noahの無料クラウドが返した設計案を相談文と一緒に読めるようにした（task 129、[PR #56](https://github.com/iceiceice999/rock/pull/56)）。
- Noahストアの作者向け入口を「Agentエンジニアリング」に統合。Eveと相談しながら作成・接続・試行・掲載申請へ進める（task 129、[PR #56](https://github.com/iceiceice999/rock/pull/56)）。
- Noahの「法人のsi導入準備」の詳細に、作業時間を準備票にまとめる15秒の予告編を追加。共通ナビゲーションの「シアター」タブを撤去（task 129、[PR #53](https://github.com/iceiceice999/rock/pull/53)）。
- Noahの「シアター」でAgentごとの短い予告編を上映し、作者の動画と保存した仕事への入口を追加（task 129、[PR #53](https://github.com/iceiceice999/rock/pull/53)）。
- Noah の 300 人の試行の利益の試算を docs に置いた（Opus / Noelle。Sheets「Noah 300人の利益試算」の revision 14 の写し。式を組み直して表の値 504 個と一致を確かめた）: 今の実例の売上（月 39,500 円）では 1 人あたりの本人の分は月 14 円で、600 円の天引きは始まらず、12 か月の会社の利益は −51,984 円。1 人 600 円には月 約 44 万円の売上が要る（[PR #55](https://github.com/iceiceice999/rock/pull/55)）。
- Noah の「注目のAgent」の「すべて見る」（スマホ幅で 73×40px）を 44px にした。公開の後の本番で、`/noah` の下の 6 画面のうち小さい押す所はこれだけだった（Opus / Noelle。task 129 の D7。[PR #54](https://github.com/iceiceice999/rock/pull/54)）。
- エージェントエンジニアリングを定義し、Eve（eve.si）で組み合わせを作る・試す・入金で採点する・作り直す設計を [services/eve-si.md](docs/services/eve-si.md) に置いた。本人の決定 4 つを 07 に記録し、06 の Eve の行と 04 に反映（Opus / Noelle。本人「それ設計して」）。文書だけで、コードは未着手。
- Eve（eve.si）の設計に、需要の台帳から逆算してお金になる組み合わせを見つける仕組み（型への当てはめと発見、見込みの利益での並び）、Eve と人の 2 通りの作り方、2 つのお金の道を足し、つなぐ役を Noa から Eve にまとめた（Opus / Noelle。本人の回答 4 つ）。services/eve-si.md・07・06・04・00・AGENTS.md に反映。コード識別子と API は変えない。 [PR #49](https://github.com/iceiceice999/rock/pull/49)
- Noah の 300 人の試行のお金の決めを記録した（Opus / Noelle。本人回答 2026-11-24）: 試行の間（300 人が集まるまで）は無料で、本人の分（定期便）も配らない。300 人が集まった次の月から、定期便と、有料（600 円）の本人の分からの差し引きを始める。本人の分は余剰の 75%、Agent を作った人の分は売上の 20%（[PR #51](https://github.com/iceiceice999/rock/pull/51)）。
- マイAgentの成果詳細に仕事別の使用量・料金を追加。専用クラウドはCPUと予約・確定額、外部提供元の未報告分は未確定と表示（task 94、[PR #46](https://github.com/iceiceice999/rock/pull/46)）。
- Noah の札なし説明で、握手と版が一致する道具を接続と依頼の間に表示する。入力は定義上の項目名・型、出力定義がなければ「未確認」。Sites v227 の公開済み画面も正本へ統合。 [PR #50](https://github.com/iceiceice999/rock/pull/50)
- Noah の道具一覧を Claude v2 に切り替える。つなぐ → 頼む → Agent が道具を使う段ごとに、提供者の説明と受け取る項目を表示する。本番台帳とハッシュ・道具数が一致した定義を使う。 [PR #52](https://github.com/iceiceice999/rock/pull/52)
- 0060 未適用の Noah で Agent・棚・審査者の説明の段を表示し、入出力の札は既定で非表示にする。0059 の手元 D1 と 390px・1280px の6画面で確認。 [PR #48](https://github.com/iceiceice999/rock/pull/48)
- Noah の札付けで、道具の定義の形式誤検出を直し、根拠候補を札付け役に示す。握手成功106件から抽出した20件の結果と本番D1の所在を [task 128](codex/tasks/128-noah-agent-explain.md#92-最初の握手成功106件から20件を点検) に記録。 [PR #47](https://github.com/iceiceice999/rock/pull/47)
- Noah の遷移先で各工程の入出力、名前付きのデータの線、並行・合流・点検を表示する。札用の `0060_noah_intake_tool_labels` を追加し、記事番号と運用手順を [task 128](codex/tasks/128-noah-agent-explain.md#9-graph-engineering-with-claude-の使い方) に記録。実データの受入と本番反映は運用記録で追う。 [PR #45](https://github.com/iceiceice999/rock/pull/45)
- Noah の無料のクラウドを、件数（全体 1 日 10 件・本人 3 件）ではなく、Workers AI の無料割当の中で使ったモデルの量（neuron）で数えるようにした（Opus / Noelle。本人「クラウドのシステム作って」「cloudflareでいいから最初は」、Workers Paid はまだ申し込まない）: 全体 8,000・本人 2,400・1 件 1,200 neuron。1 件ごとの使った量を Work に残し、画面に有料プランの値段での額を並べる。上限を超える呼び出しは呼ぶ前に止め、失敗として結果を返す（[PR #44](https://github.com/iceiceice999/rock/pull/44)）。
- CallMCPの詳細に依頼例・返答の見本・送信先・提供元の料金を追加し、検索と共有から同じ内容を読めるようにした。[PR #41](https://github.com/iceiceice999/rock/pull/41)
- Noahの登録・掲載に作者が選ぶ画像と動画、任意の表紙動画生成、プレビューを追加。Agentの版と閲覧権限に合わせて表示する。[PR #41](https://github.com/iceiceice999/rock/pull/41)
- NoahのAgent一覧を共通のピンにそろえ、特集画像とピンに短いアニメーションを追加。端末の「動きを減らす」設定に対応。 [PR #41](https://github.com/iceiceice999/rock/pull/41)

## 2026-11-23

- Noah Agent Store の行の評価の札（30px）と「その他の操作」（38px）、詳細の「利用条件を見る」（40px）を、スマホの幅と触れる画面で 44px にした（Opus / Noelle。task 129 の D7。[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- Noah の日本語の検索で、よく頼まれる仕事の語 70 個のうち 0 件だった 15 個（プレゼン・予約・価格・SNS・タスク・メモ・電話など）を英語の語幹に広げ、全部 1 件以上にした（Opus / Noelle。task 129 の D11。`lib/noah-search-terms.ts`。[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- Noah の主な画面に残っていた小さい押す所（「下書きを再開・新規登録」「下書きの保存量」「Agentを確認する →」「Agentを探す」「タイムラインへ戻る」）を 44px 以上にした（Opus / Noelle。task 129 の D7。[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- Noah のブラウザだけの本人を、全員まとめた 1 日の上限で抑えた（Opus / Noelle。抜け道 S1・task 129 の D1）: 新しい接続・依頼・Agent の登録・下書きのファイル・コードの取り込みが上限を越えたら 429。サインインした本人は数えない。新しい表は作らず、既存のアカウントの回数表で数える（`lib/noah-browser-quota.ts`。[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- Noah を世に出す前の決めと直し（Opus / Noelle。本人「好きにしていいよ／だから早く完成品世に出したい」）: ホームの Noah 自身の案内に「Noahの案内（広告を含む）」と書く、「ココナラの仕事」は Mac で開いた時だけメニューに出す、コードを保存した Agent は Mac で動く事を追加の画面に書く、ブラウザだけの本人にはお金の受取口座と本人確認の書類を新しく置かせない、売り手の受け渡しの窓口は鍵の無い人に 401 だけ。決めは docs/structure/07 の 2026-11-23 の行、残りは [task 129](codex/tasks/129-noah-ux-debug.md)（[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- Noah を知らない人の目で一周して確かめた（Opus / Noelle。本人指示「ユーザーエクスピリエンスを辿ってデバグしてほしい（略）全部一個一個因数分解してちゃんといますぐ全機能が使えるか確かめて欲しい」）。日本語で探すと 0 件だった（「画像」「翻訳」「要約」など）のを、英語の語幹にも広げて直した。「自分のAgentを追加」がテンプレートのまま保存できなかったのを直した。保存したものに出ていたサインインと Mac の節、運営でない人の「Noah全体」、44px より小さい押す所、呼ぶたびに全件を作り直す公開一覧を直した。全体の流れの図・機能ごとの表・抜け道の表を docs/noah/ux-audit-2026-11-22.md に、残りを task 129 に書いた（[PR #43](https://github.com/iceiceice999/rock/pull/43)）。
- NoahでTodayの特集を先頭に置き、「注目のAgent」に以前の2列のピン表示を採用。Agentの商品詳細とストアのナビゲーションを更新。 [PR #41](https://github.com/iceiceice999/rock/pull/41)
- NoahのAgent詳細と棚のカードに、検査済みの札と接続計画から「渡す物 → 返る物」と工程の待ち順を表示する。6言語対応、審査者の設計図と表示を共用。実データの札付け・200系列の目視・一般公開は未完了（task 128（旧 127）、[PR #27](https://github.com/iceiceice999/rock/pull/27)）。
- Noahの稼ぎ方の設計図に「何を待つか」の段と審査者向け詳細を移植し、Agent 説明画面の引継ぎ（旧 task 127、現 task 128）を追加（[PR #25](https://github.com/iceiceice999/rock/pull/25)）。
- Noahの研修検索→準備票→マイAgentの成果再表示と、無料CLIの上限到達後に再送せず保存成果を読める回帰を追加。全体verify成功、本番変更なし（[PR #39](https://github.com/iceiceice999/rock/pull/39)）。
- Noahのストア、専用eSIMの仕事別利用明細、提供元の選択、専用Linux仮想画面でのagent-desktop実行を追加。[実行仕様](docs/services/noah-managed-desktop.md) · [PR #37](https://github.com/iceiceice999/rock/pull/37)
- avoado.si の React 関連 3 パッケージを 19.2.9 に統一し、CVE-2026-126187 と shadcn CLI の依存脆弱性を修正（[PR #36](https://github.com/iceiceice999/rock/pull/36)）。
- Noah の「Noahが読んだ」を、リポジトリのファイル `data/noah-scout/leads.json` からクラウドの収集機が載せる形にした（task 125、Opus / Noelle）。読んだ人（Codex の Luna Max・Claude）はファイルに足す PR を出すだけで、運営の Mac に掲載の鍵を置かなくてよい。ファイルに無い出所は送らないので、前の掲載を空で上書きしない。最初の 1 件として、本人が「これいれて」と言った Switch（sandbox-quantum/switch）を、README・LICENSE・公式の手順書まで読んで日本語で書いた。 [正本 PR #34](https://github.com/iceiceice999/rock/pull/34)・[旧PR #426](https://github.com/k999ln/rock/pull/426)

- Noahの収集に公式リリースを追加し、候補の詳細からEveへ出典付きの依頼文を準備できるようにした（task125、[PR #31](https://github.com/iceiceice999/rock/pull/31)）。
- [専用eSIMの標準導入](docs/structure/03-esim.md)とクラウド実行先の図を更新し、avokado管理クラウド・提供元指定の実行・公開Noah試用の条件、仕事別の計量と実回線受入の残件を記録（[PR #35](https://github.com/iceiceice999/rock/pull/35)）。
- NoahのTime・boss面接準備・Hermes計画を無料枠の公式Python処理で本番受入。Worker分離とモデル応答の補正後、390px Chrome全終了中の保存・成果再表示・download/hashを確認し、途中の失敗も保持（task125、[PR #32](https://github.com/iceiceice999/rock/pull/32)）。
- Noah無料クラウドへ公式PythonのTime・boss面接準備・Hermes計画/メモを追加する実装と、期限・停止・依頼分離の検証を追加。本番受入は継続中（[PR #30](https://github.com/iceiceice999/rock/pull/30)、task125）。
- Noahへ786系列の台帳・接続条件と、成果受領に基づく10秒更新の稼働一覧を追加。提供元の版・定義変更、失敗、24時間の確認期限を反映（[PR #28](https://github.com/iceiceice999/rock/pull/28)）。Sites 216で5系列の成果・保存・再表示・停止を初回受入し、[記録](docs/noah/acceptance-127-live-agent-families.md)と共有状態を持つ接続の保留補正を追加（[PR #33](https://github.com/iceiceice999/rock/pull/33)）。
- Eve・Noahの利用・実行・収益・物流を8枚で追える[図解設計書](docs/noah/illustrated-specifications.md)と共有用PDFを追加し、各機能の判定条件と本番受入の残件を明記（[PR #24](https://github.com/iceiceice999/rock/pull/24)）。
- Noahに、お店・会社のサイト運営と個人のメモ整理を目的から選び、依頼と成果の再表示へ進む入口を追加。画面・API・保存先・初見利用者での検証方法を[構造図](docs/noah/first-use-architecture.md)に記録し、[専用eSIM](docs/structure/03-esim.md)、[管理クラウド](docs/services/noah-cloud-agents.md)、[Eve・定期便・報酬](docs/noah/eve-distribution-and-rewards.md)の構造図・実装・受入条件を追記（[PR #24](https://github.com/iceiceice999/rock/pull/24)）。
- Noah収集のチェックポイント確定を修正。チャンクの存在はメタデータで照合し、保存応答後に古い断片を掃除する。掲載再開と24時間の鮮度は [PR #26](https://github.com/iceiceice999/rock/pull/26) に記録。
- NoahがAgentに必要な画面・入力と実行先の候補を判定する関数を実装し、設計キットと製品の判定を統一。進捗台帳に6項目の設計の具体度を追記（[PR #22](https://github.com/iceiceice999/rock/pull/22)）。
- Noahの「接続できる」検索に、有効な実行環境で対応している公式CLIを含める。詳細と同じ配布元・profile判定で、未設定や類似URLを除外し、カードの保存・評価IDとデザインを保持（[PR #23](https://github.com/iceiceice999/rock/pull/23)）。
- Noah無料クラウド3種のブラウザ全終了後の成果保存・再表示・ファイル取得と停止を本番受入。保存済み添付の誤注記を補正（実行器 [PR #18](https://github.com/iceiceice999/rock/pull/18)、受入・表示補正 [PR #21](https://github.com/iceiceice999/rock/pull/21)）。
- Noahの進捗を現main・旧PRの祖先・既存本番受入記録と照合し、task索引・project.md・README・進捗JSON・H1の次作業を同期。未確認の運用・集客・実機受入は残件として保持（[PR #20](https://github.com/iceiceice999/rock/pull/20)）。
- Noahへ無料枠の公式MCPクラウド実行器を追加。永続alarm、依頼分離、期限・停止、対応profile限定、掲載削除後の停止を実装（[PR #18](https://github.com/iceiceice999/rock/pull/18)、Noah本番受入は継続中）。
- Noahの実モデル継続時のHTTP400と未実行の完了報告を修正し、公開209のPixelで外部登録→認証付き実行→成果の再読込を再検証（[PR #19](https://github.com/iceiceice999/rock/pull/19)）。
- NoahのWordPress/EC集客記事と直接導線を改善し、自社Xで紹介を公開。入口の経路別集計と6時間の集客改善を接続。実顧客の申込・承認は未確認（task101、[PR #17](https://github.com/iceiceice999/rock/pull/17)）。

- mii成人研修の3方式比較教材・匿名記入票・翌日再現課題・ローカル集計を`docs/mii/training-study.md`と`experiments/motion-parallax/training-study/`へ追加。共通OSと全室目標を保持、実追跡・実機・参加者未受入。PR未作成。

## 2026-11-22

- Noahのピンを、構図100選のような場面の絵（16の型）と本物の題で描く部品を足し、棚の17枚に絵を付けた。グリッドは、確かめた日本語の題と絵（pin）がある時に出す。約1.7万件は Luna Max の指示書（task131）（Opus / Noelle。本人指示「この方向でいい」「lunamaxにやらせる指示書書いて」。`lib/noah-pin-scene.ts`・`components/noah-pin-scene.tsx`・`lib/noah-pin-scenes-shelf.ts`・spec-115 の 9 章）。
- デザイン参照ライブラリを rock に入れた（Opus / Noelle。本人指示「実際に使えるように参照ライブラリの雛形を作って…AGENTS.mdに追記する文も入れて」）。Codex の雛形（ノエルの Mac の中だけにあった）を、Noah の実際の参照 4 枚（図解のカード・余白の写真の並び・今のピンのグリッド・よりみちのタイムラインとトーク）で埋め、`design/references/` に置いた。AGENTS.md に「9. 画面を作る時」を足した（[PR #42](https://github.com/iceiceice999/rock/pull/42)）。
- Noah のボードに「このボードに合う Agent」を足した（Opus / Noelle。本人指示「どのボードに保存したかでおすすめが変わるようにして。ボードごとの違いを実際に触って見たい」）。ボードの保存を起点に、他の人のボードから Pixie で行き着く物を出す。ボードが違えば違う物が出て、保存するとその場で変わる。学習なし・5 人より少ない人の保存からは出さない）（[PR #40](https://github.com/iceiceice999/rock/pull/40)）。
- Noah の Agent 収集で、1 回きりの出所の失敗（GitHub の一時的な不調・混雑）で実行全体が「失敗」になっていたのを直した（Opus / Noelle。本人の問い「毎日更新してくれるシステム作ってって前いったけどできた？」）。本番への取り込み・掲載の失敗、形が変わった応答、X の鍵、同じ出所が 6 回続けて失敗した時だけを「人が見る失敗」にする。毎回の実行の要約に、台帳・握手・一覧に載る数と、出所ごとの数と失敗を出す）（[PR #38](https://github.com/iceiceice999/rock/pull/38)）。
- Noahの収集停止の記録を正本へ移植し、旧mainの手動実行とCodexの毎時実行で収集を復旧。24時間の鮮度と正本への実行先切り替えは追跡中（[PR #15](https://github.com/iceiceice999/rock/pull/15)、[PR #16](https://github.com/iceiceice999/rock/pull/16)、[復旧実行](https://github.com/k999ln/rock/actions/runs/45032700818)）。
- NoahのWordPress/EC診断2種をSites208で実行・保存・再読込まで受入し、掲載時刻と成果本文の表示を補正。登録媒体への紹介・6時間の成果取得を接続、実注文/承認は0件（[PR #14](https://github.com/iceiceice999/rock/pull/14)）。
- Noahの自律収集の変更とtask 125・126を正本へ移植した（[PR #13](https://github.com/iceiceice999/rock/pull/13)）。本番の復旧・配備と運用確認はtask 125に記録する。
- Noahの各チャット差分（固定CLI6種、公開サイト診断2種、ココナラ下書き、Pixel受入記録）を統合し、全体verify成功。クラウドCLI本番配備は未完了（[PR #12](https://github.com/iceiceice999/rock/pull/12)）。
- NoahからDaisukeのAniccaでココナラの公開募集を探索し、Macで提案の下書きを受け取り、停止できるようにした（[PR #11](https://github.com/iceiceice999/rock/pull/11)）。
- Noah公開203のPixel実機受入をREADME・task100・作業一覧へ記録。ポコ音の録音、振動完了、Agentboard新規登録→認証付き実行→成果の再読込保持を確認（[PR #3](https://github.com/iceiceice999/rock/pull/3)）。
- NoahのCLI実行器に公式Memory/FilesystemとNode 24固定環境を追加。依頼分離・ファイル作成/読込・領域外拒否をLinuxで検証。クラウド配備は未完了（[PR #1](https://github.com/iceiceice999/rock/pull/1)）。
- Noahの法人Agent統合をSites206で公開し、共通実行・保存・再読込と自動再判定を実測。提供元とNoahの保存範囲を明記（[PR #8](https://github.com/iceiceice999/rock/pull/8)）。
- Noah: 掲載配布元から公開MCP接続を照合し、Noah内の入力・実行・成果保存に対応（[PR #7](https://github.com/iceiceice999/rock/pull/7)）。


- Noahの公開Agent一覧と提携案件の非公開索引に、完全取得・候補照合・公開条件の定期点検と自社MCPの共通一覧接続を追加。本番統合は受入中（task101、[PR #8](https://github.com/iceiceice999/rock/pull/8)）。

- 稼ぎ方の設計図の工程に「何を待つか」を足し、待つ相手が全部終わった工程から同時に進める形にした（task122、Opus / Noelle。本人の評価「（段に並べ直した図は）いいとおもう。でもピン画像にはわかりにくすぎる、遷移先の説明画面ならいい」と「許可して」）。470 件の平均 15.1 工程が 9.0 段に、FX × YouTube は 19 工程が 11 段になり、提携の審査を待つ間に台本・動画・LP を作る。収益化の申し込み（AdSense・YouTube パートナー）は出した後へ、ASP の登録は載せる場を作った後へ移した（どちらも出典で確かめ、`NOAH_ACCOUNTS` の事実に入れた）。段の図は、審査者だけの説明画面 `/noah/review/business` に置き、ピンには使わない。待つ相手の前提は `NOAH_STEP_WAITS` にまとめ、本人の答えで直す（仕様 12 章、[PR #424](https://github.com/k999ln/rock/pull/424)）。
- Noah が Switch（sandbox-quantum/switch）を自分で拾えなかった原因を直した（task 125、Opus / Noelle。本人指示「こういう便利機能を私がツイッターで検索するんじゃなくて Noah にやらせたい」）。GitHub は Agent の道具の話題（ai-agents・multi-agent・agent-orchestration・claude-code・codex）も読み、作られたのが前でも 1 日に 50 以上かつ 2% 以上スターが伸びた repo を拾う。Product Hunt の公開フィードから Agent・AI の道具だけを拾う。Codex の Luna Max が毎日 X を読み、配布元まで読んで日本語で書いた理解を「Noahが読んだ」として載せる口を作った。まとめ役 20 人は `data/noah-scout-curators.json`。配備・X のアカウント・毎日の読み取りは Codex（`codex/tasks/125-noah-scout.md`）。トップの最初の列をパッケージにする指示書も書いた（`codex/tasks/126-noah-packages-first.md`、[PR #421](https://github.com/k999ln/rock/pull/421)）。
- 旧 main の #415 までの履歴と移行先の Gradio 実行・タップ設定を統合し、開発・PR の参照先を iceiceice999/rock に揃えた（[PR #6](https://github.com/iceiceice999/rock/pull/6)）。
- task 103 を今の決まり（使い続けた割合）で作った（Opus / Noelle。本人指示「やるべきこと全部やって」）。Noah の依頼・委任・手元の Agent の記録から、1 か月に 1 回でも頼めば続けた、として eSIM を入れて始めた人と入れずに始めた人を比べ、運営の画面に 95% の幅と判定を出す。Codex の月額の解約率の版（#364）は、月額をやめたので入れない（[PR #415](https://github.com/k999ln/rock/pull/415)）。
- task 101 の項目 1・4（Noah の運営向けの月別の従量と移る引き金・runner が止まった時の復旧試験、Codex の #370）を今の main に入れた（Opus / Noelle。本人指示「やるべきこと全部やって」）。利用の画面は main の形（引数で範囲を受け取る）に、クラウドの従量の欄を足した（[PR #414](https://github.com/k999ln/rock/pull/414)）。
- task 105（自社クラウドの費用上限・見張り・復元練習、Codex の #368）を今の main に入れた（Opus / Noelle。本人指示「やるべきこと全部やって」）。migration を 0058 に付け直し、その表・索引・trigger が migrator で全部入る事の試験を足した（[PR #413](https://github.com/k999ln/rock/pull/413)）。
- task 13（iOS の eSIM 導入と Eve のホーム画面、Codex の #372）を今の main に入れた（Opus / Noelle。本人指示「やるべきこと全部やって」）。migration を 0057 に付け直し、接続画面の見出しは main の新しい文にした。手元の本番ビルドで応答ヘッダを測り直した。iPhone 実機の確かめは未実施（[PR #412](https://github.com/k999ln/rock/pull/412)）。
- task 102（SIM の証明、Codex の #365）を今の main に入れた（Opus / Noelle。本人指示「やるべきこと全部やって」）。migration を 0056 に付け直し、会員登録の廃止の後は、このブラウザの本人に SIM を束ねる形にした（[PR #411](https://github.com/k999ln/rock/pull/411)）。
- Noahの定期便の台帳を作った（task124、Opus / Noelle。本人の決定「配給制にする」「現金で渡す」「本人の分から差し引く」）。Agentが実際に稼いだ現金だけを月ごとに締め、作業料（いつも現金）と全員への等分（今は現金、仕入先とつながったら物）に分ける。有料は、等分が値段以上の月だけ等分から差し引く。締めは途中で止まっても続きから動き、振込の一覧はCSVで出す（振込は本人が押す）。口座番号は持たずHMACだけ。切り替えは閉のままで、本番の動きは変わらない。migration 0055の本番適用は本人の許可の後。棚・300人の試行・公開の審査者の操作が本番で使えなかった（IDだけを見ていた）のも直した（[PR #410](https://github.com/k999ln/rock/pull/410)）。
- Noahの推し活のエージェントを、ネットで調べた困り事に合わせて作り直した（task122、Opus / Noelle。本人の問い「推し活遠征アプリですでにできることじゃない？ペインポイントおさえてる？」と回答「ネットで調べて必要なことは」）。今あるアプリ（FanFun・おしきゅん・チケットカレンダー・推し活支出管理）は予定を手で入れて知らせるまで。主役を、①公式の告知・発売の期間を公開の出典から自動で集める、②当落の日・宿の無料取消の期限・交通の早割の締切を突き合わせ、当落の前に押さえ外れたら期限内に取り消し当たったら安い部屋を拾う、③公式のリセールと詐欺の注意、に絞った。困り事6つを出典付きで `NOAH_OSHI_PAINS` に。仕様11.2。
- eSIM と自社クラウドの設計（PR #360）を、11-22 の本人方針に合わせて main に入れた（Opus / Noelle。本人指示「それでやって」）。月額を取らない・会員登録の廃止・スマホの eSIM はクラウドへの鍵、が 11-21 の決めより優先する所に「11-22 で更新」と印を付けた。離脱率の測り方を、解約率から「続けて使う割合」に変えた（`codex/tasks/103-esim-churn-measure.md`、`lib/churn-cohort.ts` の説明）。03-esim の §1・§2・§7 は、main の新しい文（専用eSIM の導入手順・閉じた後の動作）を土台にした。

- Noahの配給（画面では「定期便」）のお金の決まりを記録。本人の取り分はゆくゆく全部物、仕入先とつながるまでは現金。何割かは未定、残りはAgentを作った人と運営の分。利用者全員への等分は物・寄与の分は作業料として現金。箱はおまかせ。eSIMは最初は必須にしない。渡す前に税理士・弁護士に確認。受け取る人が見る「配給」を「定期便」に変えた（04「Noahの配給」、[PR #404](https://github.com/k999ln/rock/pull/404)）。
- Noahの稼ぎ方の設計図に推し活を足した（task122、Opus / Noelle。本人指示「推し活向けのイベント予約とかグッズかう代行自動ボットもいれて」）。推し活の手伝いはNoahのエージェント1つ（公式の告知を見張る・予定に入れる・知らせる・遠征を探す・家計簿。申込と支払いは本人が押す。値段はNoahの料金に従う）として定義し、会社の稼ぎ方は海外向けの購入代行（後回し。人の速さ・数量制限の内・チケットは扱わない・古物の要否は本人が確かめる）、予定まとめ、遠征の紹介、絵柄なしの用品の物販の37件（合計470件）。抽選・先着への自動申込、転売、買い占め、複数アカウント、待機列の回避、版権グッズは作らない（理由と出典付き）。仕様 `docs/noah/spec-122-business-blueprints.md` の11章、試験1本追加。

- Noahの全掲載を対象に提供元の公式定義解決・MCP入力/Work保存・対応状況点検を追加。TimeとSequential Thinkingの固定CLIを隔離環境で検証し、guessit-jsの実MCP結果保存を確認。本番クラウド未配備・全件受入は継続中（task125、[PR #1](https://github.com/iceiceice999/rock/pull/1)）。

- GitHub新アカウントのプロフィールを整理し、rock全74ブランチの履歴保持を照合。過去PR 28件の復元用ブランチと403件のPR記録を新rockへ保全し、取得し直したバックアップのhashを確認。移行後CIの全履歴検査時間・CodeQL読取権限を調整（[PR #1](https://github.com/iceiceice999/rock/pull/1)、本番受入は未完了）。

- Noahの公式CLI管理クラウド、接続・停止・結果保存と提供元接続の選択を実装。公式2配布物の隔離実行と3幅Chrome試験を確認。本番配備・実モデル受入はWorkers Paid利用先の確定待ち（task125、[新rock PR #1](https://github.com/iceiceice999/rock/pull/1)、旧 #402、Draft）。


- 移行先privateリポジトリのCodeQLにActions読取権限を追加し、全履歴SPIDERの検査時間を有界で延長。固定版スキャナ・既存検知規則・失敗時の拒否は維持（[PR #3](https://github.com/iceiceice999/rock/pull/3)）。

- Noahの通常タップに低遅延のポコ音・振動・押下反応と設定内の試聴を追加し、評価数のないMCP Registry表示をカードから除去。接続成功音・既存ミュート・元サイト評価を保持（task100、[PR #3](https://github.com/iceiceice999/rock/pull/3)）。
- Noahに公開Gradio Agentの入力・実行受付・成果保存を追加。二重実行防止、結果通信維持、6言語、過去成果の再表示を検証し、全体verify成功。公開後・Pixelは受入中（task100、[PR #2](https://github.com/iceiceice999/rock/pull/2)）。

- Noahの登録先429に対する待機時刻表示・本人別の再送防止と、本番100ブラウザの限定検査スクリプトを追加。公開199/mainのUIを保全して全体verify成功、公開とPixelの新規登録一周は受入中（task100、[PR #400](https://github.com/k999ln/rock/pull/400)）。

- 第198版で公開したホーム・検索・Agentの操作画面・Hugging Face再表示の変更をGitHub mainに取り込み、ココナラの入口を保全（[PR #399](https://github.com/k999ln/rock/pull/399)）。

- avoado.siの公開元をGitHub mainに統一し、Macと本番のGitツリーを照合する手順をAGENTS.mdに追加。公開版のAgent共有に関する記録を取り込んだ（[PR #398](https://github.com/k999ln/rock/pull/398)）。

- 公開Agent詳細に個別共有・URLコピー・X投稿リンク、公開条件を確認する個別OG/Twitter情報とPNG生成を追加（Sites公開ソース、専用PRなし）。
- Noahの公開入口 `/`・`/noah` にOpen Graph・X大型画像カードと公開PNGを追加（Sites公開ソース、専用PRなし）。

- Noah公開195・196を保全して接続位置・用途名を統合し、検索先詳細の操作名が縦に崩れるCSS競合を公開197で修正。全体verify・3幅ブラウザ試験・Pixelの検索→接続→新規成果10件→再読み込みを確認（task100、[PR #394](https://github.com/k999ln/rock/pull/394)）。

- Noahの稼ぎ方の設計図の1段目（task122。Opus / Noelle。本人指示「アフィに登録して案件選んで動画作ってSNS運用させてLPつくって…すべての商売の手段として自動化したい」）。分類表から433件（紹介250・受注48・デジタル商品90・広告収益24・物販16・アプリ5）の設計図を作り、登録から入金の確認までの工程を自動・押すだけ・本人・本人が確かめるに分けて理由を付け、確かめたエージェントだけを工程に当てて並べる。アカウントを作る順、Eveが作る能力の一覧、稼いだ分だけの予算、14日・10件で続けるか止めるかの式。`scripts/noah-business-plan.mjs` で公開の一覧172件・集めた紹介1,000件から計画を書き出す（確かめたエージェントは0、Eveが作る能力20）。試験7本（`tests/noah-business.test.mjs`）。仕様 `docs/noah/spec-122-business-blueprints.md`。[PR #391](https://github.com/k999ln/rock/pull/391)。

- Noahにココナラの返信・応募・正式納品を追加。本人のMacで専用Chromeの画面非占有と、タブを閉じた後の納品照合を確認した（[PR #393](https://github.com/k999ln/rock/pull/393)）。

- Noahの収集カード・外部評価を内部詳細へ統一し、確認済み接続と公開Spaceの利用画面をNoah内へ結線。未対応・API専用・埋込拒否は理由付きで取込設定へ案内。初期ロード表示も調整（PR #390）。

- Noahのロード画面をカード型プレースホルダーと小さなロゴに変更し公開191へ反映。スマホの読み込み・動きを減らす設定・外部評価の実数照合をブラウザ試験へ追加（task120、[PR #390](https://github.com/k999ln/rock/pull/390)）。

- Noahで長い一覧の成果（131,072 bytesで切れたJSON）が画面に1件も並ばなかった不具合を修正。最後まで届いた項目だけを一覧で出し、「成果の一部を表示しています」を1回にした。本番のTipline（一覧413件）で接続→頼む→成功を実測し、届いていた326件を取り出せることを確認（spec-87、[PR #395](https://github.com/k999ln/rock/pull/395)）。
- Noah公開192の接続ロゴ・成功音/振動と個別設定を最新mainへ受入。全体verify成功、Pixelで検索→接続→新規成果10件→再表示を実測し、再生音と振動完了を記録（task100、[PR #392](https://github.com/k999ln/rock/pull/392)）。
- NoahのSPIDER履歴検知を、公開の振動設定名と秘密値拒否テストの2組に限定して分類。固定版ポリシー・別値/別パスの検出20試験と全履歴0候補を確認し、公開190のホーム整理・191の読み込み表示とmainのモバイル修正を保持して統合（[PR #377](https://github.com/k999ln/rock/pull/377)）。
- Noahの購入履歴からeSIM設定を再開し、端末利用権の確認後にAgent一覧へ進める案内と、契約ごとの確定使用料・予約額の明細を追加した（task 11・94、[PR #389](https://github.com/k999ln/rock/pull/389)）。
- Noah検索修正後のWeb security実測/input hash不一致を再実測で解消し、全体verify成功（主要4,922成功・4skip、API1,918、CSV385）。追加収集元・並び替え・外部評価を共通カードへ統合（task120、[PR #388](https://github.com/k999ln/rock/pull/388)）。
- Noahを実Chromeのスマホ表示で確認し、収集Agentが見つからないホーム検索と小さいタップ範囲を修正。再実行用ブラウザ試験を追加（task120、[PR #388](https://github.com/k999ln/rock/pull/388)）。
- Noahのカードと掲載Agent詳細から利用人数・王冠・コメント列を外し、元サイト評価へ一本化。公開186・390px/590pxを確認。全体verifyは別の共有機能の既存lintで停止（task100、[PR #386](https://github.com/k999ln/rock/pull/386)）。
- Noahの評価元で付いたGitHubスター/Hugging Faceいいね等をカードに常時表示。元APIの実数と公開184の表示・390pxレイアウトを確認（task100、[PR #386](https://github.com/k999ln/rock/pull/386)）。
- Noahの既存Agentと収集Agentを共通カード・王冠/コメントへ統合し公開182へ反映。390px/590pxの表示、絞り込み間の評価引継ぎと取り消しを確認（task100、[PR #386](https://github.com/k999ln/rock/pull/386)）。
- Noah公開189の最新UI/機能を保持してGitへ統合。GitHub全体verifyは4,931成功・4skip・0失敗、公開側も4,907成功。390/1280pxと主要導線を確認し、SPIDERの履歴検知8件は別残件として記録（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの最新公開188にある共有カード・組み合わせ・法人入口・モバイル表示・出典付き調査候補をGitへ統合。mainの配給/eSIM実装と実機受入記録を保持し、共有部品のlintと画面試験を修正（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noah: Pixel実機で会員登録なしの外部登録→認証付きAgent実行→成果保存/再表示と、本番100ブラウザ・400要求の所有者分離を確認。100人向け配布文を現行導線へ訂正し、eSIM・専用クラウド候補の費用/未送信質問票を記録（task100、docs/noah、docs/esim、PR #377）。

- Pixel 10の画面保持・消灯後30分の自動ロック猶予を設定し、公開Noahを会員登録なしで接続→依頼→成果5件受取→保存から再表示まで実機確認（[PR #377](https://github.com/k999ln/rock/pull/377)）。



- Noahの専用回線に配送先登録を追加。運営Dockで入荷・定期配給・運営負担額を記録し、本人向け通知から受取までを模擬環境で照合した。Dockは台帳の復旧後にエラー表示を解消し、外部Agentの空の成功応答・不正な完了フラグは同じ仕事番号で要確認にする（[PR #387](https://github.com/k999ln/rock/pull/387)）。
- Noahの集める場所を増やした（task121。Opus / Noelle。本人指示「twitterとかredditとか、github repoとか他に考えられる場所探して、常に新しく使いやすいものが上に」）。Hacker News・GitHubのMCPの新着・Hugging FaceのMCP Space・npm・DockerのMCP一覧・awesome一覧・Smithery（鍵がある時）を5分ごとの収集に追加し、CodexがX・Reddit・Blueskyで読んだリンクを受け取る口（`scripts/noah-collector-social.mjs`）を用意。「新しく見つかったAgent」を新しく使いやすい順（学習・乱数なし）に並べ、動かし方（スマホで今すぐ・ブラウザ・Mac・鍵）を表示。握手の済んだ系列を収集機が1日400系列まで一覧へ自動で入れる（署名付き・変わった物だけ）。グリッドのお試しは新しく握手が通った順。試験10本（`tests/noah-collection-sources.test.mjs`）。[PR #385](https://github.com/k999ln/rock/pull/385)。本番の配備はCodex。
- Noahの収集欄をUX操作試験し、全件表示での検索条件引継ぎ・条件クリア・通信失敗時の再試行を修正（task120、[PR #384](https://github.com/k999ln/rock/pull/384)）。
- 農家検索を削除し、運営Dockで指定した配給を本人の模擬専用回線で受領する流れに変更。朝9時までの[英語の開発プロンプト](docs/prompts/noah-esim-free-device-trial-20261122.md)を並行開発と照合し、入荷・在庫割当・定期配給の合格条件を記載。eSIM用クラウド入口、Agent別の実行先選択、画面を閉じた後の結果照会と成果内訳を追加（[PR #382](https://github.com/k999ln/rock/pull/382)）。

- Noah公開トップにAgent収集・外部評価を表示し、公開版177へ反映。Mac常駐を停止し、クラウド2回の継続収集・掲載更新を確認。5分ごとのActions定期実行を有効化（[PR #380](https://github.com/k999ln/rock/pull/380)、task120。Xはキー待ち）。

- Noahの継続Agent収集・出典別カード・外部評価同期を公開版171へ反映し、運営Macの常駐収集から署名付き自動掲載を確認。XはAPIキー待ち（task120、[PR #380](https://github.com/k999ln/rock/pull/380)）。

- Noah法人相談から登録済み媒体の記事への正式紹介を開始。媒体証拠の分離、広告タグの原文保持、対象媒体の成果抽出とChrome実取得を確認（toolkits/noah-affiliate-agents、PR #374）。

- Noahのサービス組み合わせに、候補作成・条件点検・匿名準備票・実成果承認の重複排除と専用Workerを追加。3準備ガイドをNoah版187に公開。紹介条件とASP再認証は未受入（toolkits/noah-affiliate-agents、PR #374）。

- Noah法人si導入準備に、認証済みChromeの成果・承認・支払取得と0件を含む受領票・自動点検、公開記事のサイトマップを追加。実取得・本番保存を確認。紹介経路・ASP継続接続・銀行照合は未完了（toolkits/noah-affiliate-agents、PR #374）。

- Noahの法人si導入準備を会員登録不要の公開Web/MCP、集客計画、ASP承認・支払・銀行照合・費用台帳として実装。継続実行器による自社記事公開を開始し、Noah版175に入口掲載。ASP/銀行自動取得は未接続、紹介は媒体許可と正式リンク確認まで停止（toolkits/noah-affiliate-agents、PR #374）。

- Noah用のWeb・PC相談と紹介案件運営をsource ZIP/MCPキットとして追加。掲載条件検査・非公開情報の分離・下書き・実績集計を実装し、専用11試験とWorker dry-runを確認。本番登録・配備前（task101、[PR #374](https://github.com/k999ln/rock/pull/374)）。
- 配給担当者が地域・品目から全国の生産者を探し、6農園の公式窓口を開いて運営予算での買取を直接相談できるMac用ツールを追加（[PR #381](https://github.com/k999ln/rock/pull/381)）。

- Noahの0円申込・模擬専用回線・食料と日用品の案内をローカルWorkersで接続し、停止、成果受取、0円の使用記録を検証する試験を追加（PR #378）。

- Noah のホームをピンタレスト風にした（task 115。Opus / Noelle。本人指示「Noahもっとピンタレストっぽく。redditとかgithubでUIとアルゴリズム取ってきて」と回答）。今動かせる Agent のグリッド（Gestalt の Masonry の決まりを書き写した・2〜6 列・分野の色の面と頭文字）、ボードへ保存（公開も選べる・フォロー）、「表示しない」、詳細の「これも使われています」、上の帯の検索とメニュー。並びは学習なし・乱数なし（X の For You の作りの形・Reddit の hot・Pinterest の Pixie を決まった値で。票 = 保存した人 + 2 × 成果が返った人 − 5 × 表示しない人）。表 6 つ（migration 0054）、`GET /api/noah/pins`・`GET`/`POST /api/noah/boards`。一般公開までは審査者だけ（一般の人は今のタイムライン）。試験 9 本（`tests/noah-pins.test.mjs`）。[PR #375](https://github.com/k999ln/rock/pull/375)。設計は `docs/noah/spec-115-pin-grid.md`、決定は docs/structure/07 の 2026-11-22。本番の migration・配備はしていない。

- Noahの画面統合後に全体verify成功（4,856 pass・4 skip）、公開導線12項目を確認。旧URLの正規転送とブラウザ保存権限を検査スクリプトへ反映（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noah会員登録不要化を公開179へ反映。178の画面整理を保持し、公開APIで接続→依頼→成果再表示と別所有者404を実測。Pixel一周は端末解除待ち（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- NoahのREADMEから旧eSIM必須の開始説明を更新。収集・法人入口を保った画面分岐テストの部品境界を補い、4件成功を確認（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの登録なし自動開始とブラウザ専用保存権限を実装。既存データと管理権限を分離し、接続→成果再表示をAPI試験。公開・実機一周は検証中（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの会員制廃止を最新仕様へ記録し実装着手。ADBでPixel操作を復旧、公開175の接続/保存修正を統合。新方式の公開・実機一周は未完了（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noah実機検証の復旧状況を更新。操作ツール未提供とPixelのWi-Fi切断を確認し、設定確認・現在の接続先を依頼（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの実機検証を更新：本人のPixel画面オープン報告とWi-Fi/点灯を確認。現在はMac側画面操作ツールの障害で未完了と記録（[PR #377](https://github.com/k999ln/rock/pull/377)）。
- Noahの検索入口を /noah/explore、保存を /noah/saved に統合し、Mac・コミュニティ系11ページを撤去。公開178で旧URL転送9件と390px表示を確認。保存APIとデータ、収集・法人入口は保全（PR #377）。

- NoahのAgent詳細で接続と保存の間隔を16px確保し、保存を白地の補助ボタンに変更。公開175へ反映し320/390/1280pxで重なりなし、全体verify成功（PR #377）。

- Noah一周検査の4件と選択肢翻訳を公開173へ反映。登録済み/画像未受取/検索から成果保持/ホームと投稿一覧を公開ブラウザで確認。全体verify成功（4,844 pass・4 skip、API1,918、CSV385）。実機Androidの独立確認は別途継続（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noah公開172の4件修正を受入ブランチへ統合・pushし、171収集機能の保全と関連31試験/公開9項目を確認。実機一周は画面ロック解除待ちとして記録（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの一周検査4件を修正：登録済み接続の再利用、画像未受取の明示、6言語の操作名、ホーム/タイムライン分離。公開172へ反映、選択肢の訳語追補と最終検証を継続中（PR #377）。

- Noah公開170の透過faviconの独立確認を受領し、一周検査165/166と公開170の確認範囲を分離。ホーム/タイムラインの同一表示は仕様照合待ちとして記録（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noahの透過タブロゴを公開170へ反映。公開169のピン表示と167のeSIM対応を保持し、公開HTML・SVG実体一致・9項目を確認（[PR #377](https://github.com/k999ln/rock/pull/377)、元変更 PR #376）。

- Noah公開167で利用開始を接続確認へ変更し、専用新規登録を撤去。明示されたNoah権限で同じ本人の登録情報・仕事・成果を使うAPIを追加。公開eSIM設定と実機での本人連携は未完了。成果カード・画像保存は公開165へ反映。最終verify 4,829成功・4skip、公開390pxと元成果への復帰を確認（[PR #377](https://github.com/k999ln/rock/pull/377)）。

- Noah公開版163/164でWorkersの外部登録・認証付き実行を修正し、実登録1件→成果保存と本人の実スマホでの成果表示を確認。失敗の再入力/履歴保持、匿名タイムライン、100人の合成分離試験を追加。全体verify 4,811成功・4skip。100人の段階試用手順を記録（[PR #377](https://github.com/k999ln/rock/pull/377)）。
- Noah のホームをピンタレスト風にした（task 115。Opus / Noelle。本人指示「Noahもっとピンタレストっぽく。redditとかgithubでUIとアルゴリズム取ってきて」と回答）。今動かせる Agent のグリッド（Gestalt の Masonry の決まりを書き写した・2〜6 列・分野の色の面と頭文字）、ボードへ保存（公開も選べる・フォロー）、「表示しない」、詳細の「これも使われています」、上の帯の検索とメニュー。並びは学習なし・乱数なし（X の For You の作りの形・Reddit の hot・Pinterest の Pixie を決まった値で。票 = 保存した人 + 2 × 成果が返った人 − 5 × 表示しない人）。表 6 つ（migration 0054）、`GET /api/noah/pins`・`GET`/`POST /api/noah/boards`。一般公開までは審査者だけ（一般の人は今のタイムライン）。試験 9 本（`tests/noah-pins.test.mjs`）。設計は `docs/noah/spec-115-pin-grid.md`、決定は docs/structure/07 の 2026-11-22。本番の migration・配備はしていない。

- NoahにCowAgentのMac準備ガイド（18秒の操作動画・日本語字幕）と公開3ページのサイトマップを追加し、カタログ・README・YouTube投稿用の導線をつないだ。配備・投稿前（task 71、[PR #369](https://github.com/k999ln/rock/pull/369)）。

- Noahのタブアイコンを白背景PNGから元画像を保持した透過ロゴSVGへ統一（app/noah/layout.tsx、PR #376）。

- Noahの成果を要点・一覧カード・画像プレビューへ整理し、受信画像のWork保持と実画像ファイルの保存を追加（lib/noah-result-*・components/noah-result-content、PR #376）。全体verify・画像保存のbyte一致検証に成功。

- Noahの主要12画面を指定の4タブ/2列デザインへ統一し、登録の保存再利用同意、ロゴ読み込み、振動設定、6言語UIとRTLを統合（app/noah・components/noah-*、[PR #376](https://github.com/k999ln/rock/pull/376)）。全体verify成功、公開反映は未実施。

- Noahの公式API登録・本人別の暗号化キー保管・自作の分離ブラウザとスマホ本人確認を公開版161へ反映。全体verify 4,790成功・4skip、クラウドChromiumの合成手順とスマホ確認画面を検証。Dock入口は公開Noahへ修正。実サービスのブラウザ手順と100人向け容量は未受入（[PR #373](https://github.com/k999ln/rock/pull/373)）。

- Noahを新しい投稿/Agentカードと登録情報の暗号化保存・再利用・操作ごとの委任に更新し、公開版159へ反映。保存/停止と公開Agentの実依頼・成果受取を確認、全体verify成功。外部登録executorは未接続（[PR #371](https://github.com/k999ln/rock/pull/371)）。

- Noahの読み込みを花形ロゴに統一し、タップ・選択・接続成功の短い振動、保存されるOFF設定、動きを減らす表示を追加（task100、[PR #371](https://github.com/k999ln/rock/pull/371)へ統合）。

- Noah公開版156でログイン後の選択保持・登録状態の再確認・進捗/成果への導線を反映。本人承認の掲載担当を設定し172件を取り込み、公開環境のスマホ幅で読み取り専用1件の接続→成果受領→切断後の保持を確認。全体verify 4,759成功・4skip（[PR #358](https://github.com/k999ln/rock/pull/358)）。
- iPhone・iPadのeSIM導入リンクとQR、Eveのホーム画面追加、導入宣言と事業者通知の照合を実装。iPhone実機確認は未実施（[PR #372](https://github.com/k999ln/rock/pull/372)、task 13）。
- task 101 の項目 1・4 として Noah の運営向け月別従量と移行の引き金、runner の同一 ID 再配送防止と合成 Cloudflare 復旧試験を追加（[PR #370](https://github.com/k999ln/rock/pull/370)）。

- task 105 のクラウド新規受付に費用上限を追加し、Noah の日別 SLO、通知の振り分け、D1・R2 のローカル復元練習と運用手順を実装（[PR #368](https://github.com/k999ln/rock/pull/368)）。

## 2026-11-21

- タスク 102 で公式資料に基づく Endorse トークンの署名検証、SIM の account への紐付け・解除・照合 API、D1 migration 0056（main への統合の時に 0054 から付け直し）を追加した。[PR #365](https://github.com/k999ln/rock/pull/365)

- 本人の「規定で進めて」（22:54）で、自社クラウドの K1〜K10 と eSIM の 11〜15 を決めた（Opus / Noelle）。07 に 1 行、03-esim 0 章と compute-placement 0 章を決定に、task 10〜13・101 に決めを反映、task 102〜105 を追加。`lib/cloud-cost.ts`（定価での実費と黒殿へ移す引き金）と `lib/churn-cohort.ts`（eSIM つきとカードだけの解約率と 3 か月の継続、Wilson の幅、判定）を実装し、`tests/cloud-cost.test.mjs`・`tests/churn-cohort.test.mjs`（23 本）を足した。README の eSIM の節を更新。

- 本人の回答（22:31）で eSIM と自社クラウドの設計を直した（Opus / Noelle）。`docs/structure/03-esim.md` 0 章にスマホと自社の端末の eSIM の違い・スマホの型 S/M・離脱率の仮説と測り方、`docs/compute-placement.md` 0 章に自社クラウドの案 A〜D・回線の終端 N1〜N3・本人の鍵 K・運用の設計。07 に 1 行。（[PR #360](https://github.com/k999ln/rock/pull/360)）

- eSIM の載せる先と計算の置き場所を設計した（Opus / Noelle。本人指示「早く設計して」）。`docs/structure/03-esim.md` に 0 章（スマホに売らず Hub・専用端末・車の回線と鍵にする、制度、訂正 3 点）、`docs/compute-placement.md`（従量で始め、引き金の後に黒殿の 1 ノードへ）、07 に 1 行、05・noah-own-device に参照、task 101。（[PR #360](https://github.com/k999ln/rock/pull/360)）
- Noah の取り込みの結果を、本番の書き込みを抑えて入れられるようにした（Opus / Noelle。本人指示「全部やって今つかえる状態にして」）。入れる処理は、変わっていない候補・握手の行・系列を書かない（同じファイルや、1 時間後に握手し直しただけのファイルを入れ直しても 0 行）。1 回ごとに書いた行の数（D1 は索引を含む）を返し、運営の画面に合計を出す。手元の書き出しに `--limit`（数を絞る）と `--first`（棚のカードが使う系列を先に）を足した。本番の D1 の日ごとの上限が確かめられていないので、最初は 2,000 系列（約 2.6 万行）から入れる。新しい系列 1 つで約 13 行（索引を含む。以前の「約 3 行」を直した）。試験 1 本を足し、1 本を広げた（`tests/noah-intake-import.test.mjs`）。`docs/noah/spec-97-launch-ops.md` の 12 章。

- Noah の棚の最初のカード 17 枚（下書き）を用意した（Opus / Noelle。本人の回答「選んで用意して」）。`data/noah-shelf-first-cards.json`（稼ぐ・仕事を省く 7・教育 4・暮らし 6。健康は除く）。手元の巡回が一覧に載せた系列から選び、どれも相手のサーバーの道具 1 つで終わり、道具を 1 回ずつ実際に呼んで成果が返る事と、入力欄にできる事を確かめた（仕訳・インボイス番号・広告文の点検・自動化の仕様書・Web 調査・求人・法令・英語の発音・中国語・クイズ・算数ぬりえ・ふるさと納税・年末調整・手取り・紅葉・コインロッカー・保育園）。運営の画面の「カードを置く」へそのまま貼れる。試験 4 本（`tests/noah-shelf-first-cards.test.mjs`）。一覧と、置いてから載るまでの手順は `docs/noah/spec-110-shelf.md` の 18 章。本番へは、まだ置いていない。

- Noah の取り込みと握手を手元で計算し、本番へ結果だけを入れる道を作った（Opus / Noelle。本人の問い「上手くローカルで計算できないの？」。[PR #359](https://github.com/k999ln/rock/pull/359)）。`scripts/noah-local-patrol.mjs`（本番と同じコードと migration の表を手元の SQLite で動かし、台帳を読み、握手し、一覧に載せる系列だけを書き出す）、`lib/noah-intake-import.ts`・`POST /api/noah/intake/import`（審査者だけ。手元の L2 は 1 に落とし、本番の L2・取り下げ・隠した印は残し、載せるかは本番の決まりで計算し直す）、運営の画面の「取り込みの結果を入れる」。本番の巡回（`NOAH_PATROL_ENABLED`）と有料の枠を開けなくても、一覧が使える。試験 4 本（`tests/noah-intake-import.test.mjs`）。手順は `docs/noah/spec-97-launch-ops.md` の 12 章。

- Noahのログインで選んだ仕事・道具を保持し、依頼受付から進捗/成果へ直結。登録Agentは同じ仕事の状態だけを表示中と本人確認から戻った時に再確認し、背景/完了時は停止する（[PR #358](https://github.com/k999ln/rock/pull/358)）。

- Noah独立版154を本人承認後に avoado.si/noah へ公開。追加DB 10本・20表と一覧/依頼受付を反映し、主要画面とAPIの9項目を確認。接続可能一覧0件のため本番通し受入は未完了。本人指示により共通アカウントの最小パスワードを8文字へ変更し、保存版155で公開。全体verify 4,753成功・4skip（[PR #358](https://github.com/k999ln/rock/pull/358)）。

- NoahをOS運用に依存しないサービスへ変更。`/noah`配下のOSランタイムを停止し、専用ログイン・スマホ向けAgent一覧・依頼/成果の主画面と読込失敗時の再試行を実装（[PR #358](https://github.com/k999ln/rock/pull/358)）。旧Mac導線は専用パスに保持。最新mainの棚・試行・評価・接続上限も取り込み済み。独立版をSites保存版154として保存（未配備、source 6b69d009）。全体verify成功（4,745成功/4skip）、最新main統合後と公開用sourceのNoah 737件も成功。本番migration 0044〜0053・配備は未実施。

- Noah の公開先 `https://avoado.si/noah` に向け、公開originの正規化・ローカル設定拒否・画面とAPIの読み取り確認を追加（[PR #358](https://github.com/k999ln/rock/pull/358)、task97）。本番は旧版で新しい画面/APIが404、接続表なし。公開用のSites保存版152を作成し（未配備）、migration 0044〜0049の適用と配備は本人確認待ち。認証付きAgentの接続は継続実装。

- NoahのMacで実行した仕事を個別URLから開いて停止・成果保存できるようにした。配布Runnerで接続・実行・ファイル照合・停止・切断を確認（[PR #366](https://github.com/k999ln/rock/pull/366)）。

- Noahの限定共有・送信履歴・利用状況を登録Agentの画面から開けるようにし、外部Agentの利用報告を所有者確認付きで既存APIに統合（[PR #362](https://github.com/k999ln/rock/pull/362)、task 73）。

- Noah のつなげる数を、料金ごとのカードの数にした（task 113。Opus / Noelle。本人指示「続き最後までやって」。[PR #357](https://github.com/k999ln/rock/pull/357)、#355 の上の積み上げ）。表 `noah_package_connections`（migration 0053）、`lib/noah-plan.ts`、`lib/noah-connect.ts` のつなぐ前の上限（無料 6・有料 50。数えるのはカードで、同じカードの中の 2 本目は増やさない。7 枚目は 409「無料でつなげるのは 6 個までです。使っていないものを切ると、空きができます。」。もうつないである物は切らない）、`/noah/ready` の見出し「6 個のうち 4 個」。**どの利用権を有料と見るかは本人が決めるまで置いていない（`NOAH_PLAN_SOURCE` は null）ので、切り替え `NOAH_PLAN_LIMITS` を開けても、今は全員 50 のまま。** 試験 5 本（`tests/noah-plan-limits.test.mjs`）。変えた所は `docs/noah/spec-110-shelf.md` の 17 章。本番の migration・配備・切り替えは、していない。

- Noah の棚の実績の並びと見せた記録（task 111）を実装した（Opus / Noelle。本人指示「続き最後までやって」。[PR #355](https://github.com/k999ln/rock/pull/355)、#354 の上の積み上げ）。表 `noah_package_evidence`・`noah_shelf_daily`・`noah_shelf_seen`（migration 0052）。学習なしの並び（4 つの率の控えめな見積りの積・5 人未満は使わない・5 枚に 1 枚の試し・同じ領域を 3 枚続けない。`NOAH_SHELF_RANK` が開いている時だけ）、実績の数え直し（直近 90 日・1 日 1 回・巡回の合図の中）、カードの数（成果が返った割合・また使った人・最初の成果まで）、見せた記録（全員の数と、履歴に同意した本人の分だけ。`NOAH_SHELF_SEEN`）、「表示しない」、履歴を消すと見た記録も消える、タイムライン（`/noah`）に「Noah の棚」のカードを流す。試験 7 本（`tests/noah-shelf-rank.test.mjs` 5・タイムライン 2）。変えた所は `docs/noah/spec-110-shelf.md` の 16 章（本人の関心の点はまだ渡さない）。本番の migration・配備・切り替えは、していない。

- Noah の 300 人の試行（task 114）を実装した（Opus / Noelle。本人指示「続き最後までやって」。[PR #354](https://github.com/k999ln/rock/pull/354)、#353 の上の積み上げ）。表 `noah_trial_channels`・`noah_trial_entries`・`noah_trial_reports`（migration 0051）、`lib/noah-trial.ts`・`GET`/`POST /api/noah/trial`、`?via=<札>` の入口（サインインまで tab に持ち、1 回だけ送る）、カードの詳細の下の本人の報告（任意。4 つの数だけ）、`/noah/review` の「試行」の節（段ごとの 4 つの数と割合・足りない条件・経路ごと・カードごとの合計。5 人未満は出さない。札を足す・閉じる）。金額は約束せず、5 人以上の測った合計だけを出す。試験 7 本（`tests/noah-trial.test.mjs`）。変えた所は `docs/noah/trial-300.md` の 10 章。本番の migration・配備・切り替え（`NOAH_TRIAL_OPEN`）と、投稿・動画・人への連絡は、していない。

- Noah の棚とカード（task 110）を実装した（Opus / Noelle。本人指示「続き最後までやって」。[PR #353](https://github.com/k999ln/rock/pull/353)、#343 の上の積み上げ）。表 `noah_packages`・`noah_package_steps`（migration 0050。DDL 案から字を変えずに移した）、`lib/noah-shelf.ts`（型契約を関数ごと移した）・`lib/noah-shelf-store.ts`・`GET`/`POST /api/noah/shelf`、`/noah/ready` の一番上の棚（「稼ぐ・仕事を省く」「教育」「暮らし」。探している間は出さない）、`/noah/review` の「棚」の節。載るのは、審査者が自分で動かして成果を確かめた、今動く相手のサーバーの道具のカードだけ（読むたびに今の事実で判定。相手が止まる・道具が変わると、次の握手の後に外れ、理由が運営の画面に出る）。巡回の合図の中で 10 分に 1 回まで見直し、載せたカードの系列の握手を 24 時間以内へ早める。カードから開いた詳細は、その道具を最初から選ぶ。試験 28 本（`tests/noah-shelf.test.mjs` 17・`tests/noah-shelf-store.test.mjs` 11）。仕様から変えた所は `docs/noah/spec-110-shelf.md` の 15 章。**最初の 12 枚の案はローンチの範囲の外なので、棚はまだ空。** 本番の migration・配備・切り替え（`NOAH_SHELF_PUBLIC`）は、していない。

- スマホでつなぐ Agent（台帳の Agent）の一覧のカードと詳細に、利用人数（「n 人が利用」。接続して頼み、成果が出た人を 1 人 1 回）を出した（Opus / Noelle。本人の回答「スマホの Agent に利用人数を出す」。[PR #356](https://github.com/k999ln/rock/pull/356)、task74）。Codex の利用人数（Mac の Agent）とは別の集まりなので混ぜない。migration なし、D1 への往復は一覧で増やさない。

- Noah の「実行中」と「成果データ」に、スマホから接続した Agent へ頼んだ仕事と成果を出した（Opus / Noelle。本人の回答「#349 にしか無い所は、後から上に小さく足す」。[PR #352](https://github.com/k999ln/rock/pull/352)、task87）。`GET /api/noah/ask` の行に Agent を添え、`components/noah-work-list.tsx` を Agent をまたげる形にし、頁から Codex の画面へ渡す。成果データの書き出し・運営への提供には、まだ載せていない（本人が決める）。

- Noah MVP L1〜L9 の PR を、今の main と合わせて 1 本にまとめた（Opus / Noelle。本人の回答「Claude の L4〜L9 を残す」「緑になったらマージして」。[PR #350](https://github.com/k999ln/rock/pull/350)）。README・CHANGELOG・task 一覧の衝突を、両側を残して解いた（README は main の作り直した構成を土台に、積み上げの 14 段落を字を変えずに写し、食い違う 4 か所だけ直した）。取り下げ・報告の窓口（D8）を、本人の決めた smash@avoado.si にして、`/noah/help#bot` の節と、一覧・詳細からの道を出した（`lib/noah-bot-notice.ts`）。本番の migration・配備・切り替えは、していない。

- READMEで差し替え済みのmiiの帰宅画像とNoahの検索GIFを `docs/assets/readme/` から削除（[PR #348](https://github.com/k999ln/rock/pull/348)、task 99）。

- Noah MVP L9（受入）を実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #347](https://github.com/k999ln/rock/pull/347)、task90。L8 の #346 の上の積み上げ）。スマホだけの一周の自動試験 `tests/noah-phone-loop.test.mjs`（2 本。画面が呼ぶのと同じ入口と、署名の付いた巡回の合図だけを呼ぶ: 取り込む → 見つける → 計画 → つなぐ → 道具 3 つ → 頼む（押すだけ・入力あり・確かめ）→ 同時 → 動いた → 受け取る → 切る。頼んだ後、読み直しを呼ばずに成果が Work に入る。利用者の操作から始めた握手 8 回・相手が受けた握手 9 回・道具の呼び出し 5 回。本人の端末の表は、読みも書きもしない。相手が受けた要求に、本人の ID は無い。切り替えを閉じると、一覧 404・接続と依頼 503）。画面の決まりを、一周の 9 つの段で見る試験（`tests/noah-ready-ui.test.mjs` に 1 本: 画面を覆う部品が無い・提供者の文は字のまま・画面に出さない言葉が無い・台帳との関係を書いていない・画面が裏の間と、終わった後は、読み直さない）。**実機の確かめの表（`docs/noah/spec-90-phone-only-loop.md` の 5 章）を、手元の開発サーバーと幅 390 の Chromium で通して、通らない所を 1 つ見つけて直した:** 「切る」と、Agent の詳細の「仕事」が一覧ごと消え、「切っても、受け取った成果は残ります。」と書いてある成果を、その画面から読めなかった。仕事の一覧を、接続ではなく、その Agent で読むようにした（`GET /api/noah/ask?agent=<系列の ID>`。切った接続の分も含めて、新しい 50 件。D1 への往復は 1。`lib/noah-ask.ts`・`components/noah-work-list.tsx`・`components/noah-ready-detail.tsx`。試験 1 本と、受入の script `scripts/check-noah-ask.mjs` に確かめを足した）。手元の結果は `spec-90` の 9.4（1〜7・10〜12 は通った。5 は「やめる」まで。8・9・13 は手元では行えない）。**本番と、本物のスマホでは、確かめていない（配備・migration の適用・切り替えは、本人の許可の後）。**

- Noah MVP L8（出すための運用）を実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #346](https://github.com/k999ln/rock/pull/346)、task97。L7 の #345 の上の積み上げ）。運営の画面（`/noah/review` の「取り込み」の節）に「見張る数」を足した（`lib/noah-launch-status.ts`。`GET /api/noah/intake?state=1` の `launch`）: 切り替えの状態、台帳の巡回（この 2 時間、成功も読み取りの開始も無ければ「止まっています」）、まだ握手していない数、握手の結果、同じ接続先へ 1 時間に 2 回以上握手した数、混んでいる接続先、直近 24 時間と 7 日の接続・握手の時間・依頼・つないだ人・成果が出た人・頼んだ画面の幅、戻ってきた人、失敗の多い接続先。16 文を 1 回の batch で数え、5 分の間は同じ値を返す。出すのは数だけ（本人の ID・依頼の中身は無い。接続先の名前は、依頼が 5 件以上あり、失敗か結果不明がある物だけ）。画面は、期間ごとの数を、表でなく 1 行ずつの文で出す（スマホの幅で、はみ出さない）。使い方の頁 `/noah/help` に、外の道具・Agent を提供している方への説明の節 `#bot` を足した（文は `lib/noah-bot-notice.ts`。数は、作りの数と同じである事を試験が見る）。**取り下げ・報告の窓口の宛先（D8）が未定のため、節は `hidden` で置き、一覧と詳細の「報告・取り下げの申し出」の道も、まだ出さない**（宛先を入れる所は `NOAH_REPORT_CONTACT` の 1 行）。巡回を起こす専用の Worker の手順書（`services/noah-patrol-wake/README.md`: 鍵・配備・動いているかの見方・止め方・鍵の替え方）。その Worker は、鍵を置く前に配備した時も、何も送らずに、設定が違うと分かる文で失敗する。試験 18 本を足した（`tests/noah-launch-ops.test.mjs` 17: 切り替え 4 群・合図と専用の Worker・窓口の文・上限の上書き・見張る数（手で数えた値と同じ）・戻し方（一覧 404・接続と依頼 503・進んでいる依頼は最後まで・1 つの接続先だけを止める）・合図の記録・本番へ適用する 4 本の migration の形。`tests/noah-ready-ui.test.mjs` 1）。手元の実物（`npx vinext dev`・手元の D1・実在の台帳から載った系列・幅 390 の Chromium）で、運営の画面の数（まだ握手していない 31,846 が、前からある「載せていない理由」の同じ数と一致）、切り替えを閉じた時の見え方（接続は「今は、新しい接続を受け付けていません。」、一覧は「まだ公開していません。」）、宛先を入れた時の節の見え方を確かめた。専用の Worker は `wrangler deploy --dry-run` を通した（1.84 KiB。配備していない）。**本番への配備・migration の適用・切り替えは、行っていない。**

- Noah MVP L7（見回りを保つ）を実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #345](https://github.com/k999ln/rock/pull/345)、task88。L6 の #344 の上の積み上げ）。巡回の合図の終わりに、後始末を行う（`lib/noah-sweep.ts`）: 実行の場が持つ時間（30 秒）を過ぎて 5 秒たった `running` の依頼を終え、60 秒たった `queued` の依頼を「失敗」に、つなぐ途中のまま 30 秒たった接続を切る。それぞれ 50 件まで・10 秒まで。相手へは、何も送らない。道具を呼ぶ直前に、依頼へ「相手へ送る」の印（`tool_calls=1`）を付けるようにし、落ちた依頼を、印があれば「結果不明」、無ければ「失敗（相手のサーバーへは、送っていません。もう一度頼んでください）」に分ける（取り直して呼び直さない）。本人の「止める」は、実行の場が無くなった依頼を、その場で止める。画面は、「止めています…」が 45 秒より長く続いた依頼に「止める」をもう一度出し、後始末が切った接続には、理由と「接続」を出す。つなぐ途中の接続だけを持つ索引を足す migration 0049（`drizzle/`・`drizzle-main/`・型契約 `docs/contracts/noah-v1.sql`。本番 D1 へは適用していない）。運営の画面に「つながると確かめた数」（動いた・握手まで・本人の Mac で動かす物）。試験 11 本を足した（`tests/noah-patrol.test.mjs` 10・`tests/noah-intake-review.test.mjs` 1）。手元の D1（Miniflare）での受入 `scripts/check-noah-patrol.mjs`: 握手が通った 50 件のうち、止めた 1 件が、2 回続けて失敗した所で一覧から消え、戻すと戻った。同じ接続先への握手は、106 回の全部で 1 時間以上あいた。手元の実物（開発サーバーの実行の場を、途中で止めた）で、落ちた依頼と、つなぐ途中で止まった接続が、合図 1 回で片付く事を確かめた。L5 で接続を断った相手は、名乗りの違いによる物ではなかった（どちらの名乗りでも、握手が通った）。実行の D1 への往復は 15〜16 → 14〜15。自動の見本（`probeL2`）は作っていない。配備・切り替えはしていない。記録は `docs/noah/spec-88-mass-probe.md` の 9.5・9.11。

- Noah MVP L6（入力欄で頼む）を実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #344](https://github.com/k999ln/rock/pull/344)、task87。L5 の #342 の上の積み上げ）。依頼の表 `noah_asks` を足す migration 0048（`drizzle/`・`drizzle-main/`。本番 D1 へは適用していない）。つないだ相手の道具を、入力欄から 1 回呼ぶ `POST /api/noah/ask`（202 を返した後に続ける。握手 8 秒・呼び出し 20 秒。失敗しても呼び直さない）、読む `GET /api/noah/ask`・`/api/noah/ask/[id]`、止める `POST /api/noah/ask/[id]`（`lib/noah-ask.ts`・`lib/noah-ask-store.ts`・`lib/noah-remote-work.ts`）。成果の正本は Work（`noah-agent-remote`。確認待ちのまま・費用 0）で、Work と依頼の行は 1 回の書き込みで一緒に入れ、一緒に終える。本人が入力欄を開いた時と定義が同じ道具だけを呼ぶ。読み取りだけと宣言されていない道具は、最初の 1 回、画面で確かめてから。入力欄に無い項目は渡さない。止めた後に届いた成果は採らない。接続を切ると、終わっていない依頼を止める。成功した依頼で、その系列が「動いた」になる。画面は、詳細の中の、道具を選ぶ・入力欄・確かめ・仕事の一覧と成果（`components/noah-ask.tsx`・`noah-work-list.tsx`）。試験 20 本（`tests/noah-ask.test.mjs` 13・`tests/noah-ask-ui.test.mjs` 7）。手元の D1（Miniflare）での受入 `scripts/check-noah-ask.mjs`（合成の相手 17・依頼 63 件。依頼と Work は 1 対 1。止める・切る・上限を D1 の上で通した。D1 への往復は、受け付け 6・実行 15〜16）。手元の実物（幅 390 のブラウザ・手元の D1・実在の相手）で、押すだけの道具と、入力のある道具を頼んで成果が出て（受け付けてから 0.9〜1.1 秒）、頼んだ直後に画面を閉じても Work に成果が残った。**読み取りだけと宣言されていない実在の道具は、呼んでいない**（見つかった 1 個は、相手の事業者へ問い合わせを送る道具だった。送る手前の確かめの画面までを見た）。成果を「成果データ」「実行中」に出す所と、1 文で頼む機能は、まだ。配備・切り替えはしていない。記録は `docs/noah/spec-87-tool-agent.md` の 11.8。

- Noah MVP L5（つなぐ）の画面を実装し、L5 の完了の定義を手元で通した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #342](https://github.com/k999ln/rock/pull/342)、task74・96）。`/noah/ready`（すぐ使える Agent の一覧）と `/noah/ready/agent`（詳細）を足した（`components/noah-ready.tsx`・`noah-ready-detail.tsx`・`noah-card.tsx`・`noah-connect-button.tsx`・`noah-ask.tsx`、`lib/noah-ready-view.ts`）。カードの「接続」を 1 回押すと「頼む」に変わる。詳細は、送り先（入力が送られる接続先）を接続の前に出し、つないだ後は、道具の一覧と「切る」。未サインインの人が押した時は、サインインから戻った画面が、同じ操作 ID で、押し直さずに続ける。入口は、「Agentを探す」の一番上に 1 つ（`components/noah-ready-entry.tsx`。見せてよい時＝切り替えが開いている・審査者にだけ出る。menu と外枠の file は変えていない）。出す場所（別の画面と、探す画面の入口）と、つなぐ時のサインインは、本人の返事を待ちながら、既定で作った（変える時に直す所は、仕様書 11.5）。Codex の #337 の続き（menu が 4 つに・説明を減らす）を取り込み、画面の文も短くした。試験 13 本（`tests/noah-ready-ui.test.mjs`。L5 の合計 45 本）。手元の実物（幅 390 のブラウザ・手元の D1・実在の台帳から載った 39 件）で、実在の系列 5 つの「接続」を 1 回ずつ押し、4 つが 1 回で「頼む」になった（残りの 1 つは、相手が断り、画面は理由と「もう一度」を出した。送ったのは握手だけ。道具は呼んでいない）。未サインインからの続きは、試験の台だけで確かめた。本番への適用・配備・切り替えはしていない。記録は `docs/noah/spec-74-one-click-connect.md` の 11.9。

- Noah MVP L5（つなぐ）の、画面の前までを実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #342](https://github.com/k999ln/rock/pull/342)、task74・96。握手の L4（#335）と、成果データ（#334）・Noah の画面（#337）を合わせた枝の上の積み上げ）。接続の表 `noah_connections` を足す migration 0047（`drizzle/`・`drizzle-main/`。本番 D1 へは適用していない）。計画を読む `GET /api/noah/connect-plan`、1 回の要求で握手まで終えてつなぐ `POST /api/noah/connect`、やり直す・切る `POST /api/noah/connect/[id]`、つないだ相手の道具の一覧 `GET /api/noah/connect/[id]/tools`（`lib/noah-connect.ts`・`lib/noah-connect-source.ts`・`lib/noah-connect-plan-api.ts`・`lib/noah-user-handshake.ts`）。つなげるのは、一覧に載せている系列だけ。送るのは握手だけで、道具は呼ばない。同じ操作の再送は握手をやり直さない。つなぐ前の上限（切っていない接続 50・60 秒に 10・24 時間に 100）と、接続先の枠（全員合わせて 60 秒に 60 回）を越えた時は、相手へ送らない。相手が 401・402 を返したら、その場で一覧から外す。429 は、相手が言った時刻まで待つ。同意した時から接続先が変わった接続は、黙って新しい相手へ送らず、切ってつなぎ直してもらう。見回りは、つないでいる人が居る系列を 24 時間ごとに確かめる。試験 32 本（`tests/noah-connect.test.mjs`・`tests/noah-connect-plan-api.test.mjs`）、手元の D1 での受入（`scripts/check-noah-connect.mjs`。合成 14 件。実在の接続先 6 件のうち載った 3 件は、3 件とも 1 回でつながり、道具の一覧が開いた）。画面とその場のサインインは、置く場所とサインインの扱いを本人に確かめてから作る。配備・切り替えはしていない。記録は `docs/noah/spec-74-one-click-connect.md` の 11.8。

- Noahに「実行中」タブを追加し、依頼入力・接続・実際の処理状態・成果・停止を一画面へ集約し、旧管理画面を転送に変更。接続手順と選択Agentの復帰を整理し、取得失敗の空表示を修正。実コンテナの隔離・実行・保存・停止を再実行可能な検証へ追加。全体verify成功（4,531成功・4 skip）（[PR #337](https://github.com/k999ln/rock/pull/337)、task100）。

- Noahの継続改善パッケージを smash@avoado.si へのメール受付に変更。Web申込フォーム・履歴・運営一覧を撤去し、旧受付APIは保存/開示を停止。既存記録とmigration履歴を保持（[PR #337](https://github.com/k999ln/rock/pull/337)、task100）。

- Noahの個人の感想を中心にしたタイムライン、利用人数・王冠1人1票・コメント/返信を追加。開発者向け継続改善パッケージと個別見積もりの保存/閲覧を実装。関連40試験・全体verify成功（4,524成功・4 skip）。価格・課金・作業自動実行は未設定、本番変更なし（[PR #337](https://github.com/k999ln/rock/pull/337)、task100）。

- Noah MVP L4（握手までの接続試験）を実装した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #335](https://github.com/k999ln/rock/pull/335)、task86。L3 の点検の修正 #339 の上の積み上げ）。相手のサーバーの口（握手・道具の一覧・呼び出し・接続先の検査）と入力欄の関数を、型契約から `lib/noah-mouth-mcp-remote.ts`・`lib/noah-form.ts` へ移した。巡回の合図のたびに、鍵の要らない候補へ握手し（1 回に 8 件・同時に 4 件・同じ接続先へは 1 時間に 1 回・別の接続先への転送には従わない・道具は呼ばない）、結果を握手の表へ書いて、系列へ写す（`lib/noah-probe.ts`・`lib/noah-intake-probe.ts`）。応答しないのが 2 回続いたら一覧から外し、30 日で隠し、握手が通ると戻す。量産の系列・取り下げた系列は握手しない。試験 37 件を足した（取り込み・握手・入力欄で 76 件）。実在の接続先 100 件の受入: 通った 51・401 が 35・応答しない 11・形が合わない 2・つなげない 1（通った物の 98% に、入力欄で使える道具）。手元の D1 の受入 script は `scripts/check-noah-probe.mjs`。本番 migration・配備・切り替えなし。出す前に確かめる事が 1 つ残る（本番の Worker から、内部向けのアドレスへ届かない事。86 の 10.3）。

- Noahに会社の正式花形ロゴと白・チャコール・紫の配色を適用。スマホ下部5項目を1メニューへ統合し、既定の全件表示からAgent絞り込み/解除に変更。ニュース・コミュニティー・機能一覧の導線を廃止。390px/1360pxの表示・操作と全体verify成功（4,506成功・4 skip）を確認（[PR #337](https://github.com/k999ln/rock/pull/337)、task100）。

- Noah の「棚とパッケージ」と「300 人への出し方」を、設計・参照実装・試験・task まで置いた（Fable / Noelle。本人の決定 11-19〜21「最初はパッケージ化」「1 つの仕事を最後までやる組合せ」「今動かせるもの」「どっちもお願い」「全部あなたに任せるから最後までやって」。[PR #343](https://github.com/k999ln/rock/pull/343)、task 110〜114）。① [docs/noah/spec-110-shelf.md](docs/noah/spec-110-shelf.md): 入口の棚（稼ぐ・仕事を省く／教育／暮らし）、カード `noah-package/1`（1 枚 ＝ 1 つの仕事を最後までやる組合せ）、載せる条件（運営が動かして確かめた、今動かせる物だけ。理由 8 つ）、**学習を使わない並び**（つながる率 × 成果が返る率 × 検収に通る率 × また使う率。5 人未満の実績は使わない。5 枚に 1 枚は新しいカードを試す。同じ領域を 3 枚続けない）、見せた記録、札、つなげる数（無料 6 枚・有料 50 枚）、健康の助言の条件、学習を足す条件。② [docs/noah/trial-300.md](docs/noah/trial-300.md): 30 → 100 → 300 の段と次へ進む条件、出し方の決まり（広告の単位はカード 1 枚。金額を約束しない）、稼げる額の式と測り方、守る決まり、先に要る物。③ docs/contracts/noah-shelf-v1.ts・noah-shelf-v1.sql・noah-shelf-queries-v1.sql（新しい表 9 個・問い合わせ 15 文）。④ 検証キットに noah-shelf.test.mjs（17 群）と validate-noah-shelf-v1.py（6 群）。全体で試験 78/78、DDL 10/10 と 6/6。⑤ 最初のカード案 12 枚（[docs/services/noah-shelf.md](docs/services/noah-shelf.md)。全部が下書きで、**動かした結果はまだ無い**。工程の先は今の main の 13 件と Noah の中の道具を指し、試験が照らす）。⑥ codex/tasks 110〜114。⑦ 決定を 07 に 6 行、00-overview の 0 章・04・noah-design の 8・9・10・12.5 章・mvp-launch の 13 章に反映。実装（`lib/`・画面・migration）と、カードを動かして確かめる事は、まだ。本番の migration・切り替え・投稿は行っていない。

- Noahのスマホでの配布元確認とMacの接続準備をHiggsfieldで縦型CMに編集し、READMEとサロン向け投稿文から案内（[PR #341](https://github.com/k999ln/rock/pull/341)、task 99）。

- READMEにmiiのデザイン映像とNoahの公開画面を使った操作デモを掲載し、オンラインサロン向けの18秒動画と投稿文を追加（[PR #340](https://github.com/k999ln/rock/pull/340)、task 99）。

## 2026-11-20

- Noah MVP L3 の点検で見つけた所を直した（Fable / Noelle。本人指示「そのまま開発して実装して」。[PR #339](https://github.com/k999ln/rock/pull/339)、task85。#332 の上の積み上げ）。握手済みの候補の記録が、版や説明だけ更新されても、握手の記録と一覧を保つ（消すのは、接続先に関わる項目が変わった時だけ）。形の違う記録は 1 件ずつ読み飛ばす（1 頁で 10 件を越えたら止める）。台帳を読めなかった合図は、500 と件数の 1 行。名寄せは、隠した系列を 1 回だけ書き、候補が戻った系列を戻す。取り下げは、持っている有効な候補の 9 割以上が見えた時だけ。続けて 6 回の失敗で、同じ印から読み直す。直す前の実装で落ちる試験 11 件を足し、設計書（85 の 5.1・11.8、88、97、名寄せの SQL）も直した。本番 migration・配備・切り替えなし。

- Noahを白地・紫のX型3カラムタイムラインとスマホ下部ナビへ変更し、外部Agentの必要項目入力・同意・登録Agent実行・状態照会を追加。全体verify成功（4,503成功・4 skip）。実登録先は未接続、本番変更なし（[PR #337](https://github.com/k999ln/rock/pull/337)、task100）。

- NoahのWeb保存済みAgent成果を `/noah/data` で検索・出力し、本人が選択・同意した成果を運営へ提供・撤回できるように実装。元Work削除後の撤回と通信断時の再送を保持。全体verifyと最終21群成功。本番migration・配備・切り替えなし（[PR #334](https://github.com/k999ln/rock/pull/334)、task99）。

- Noah MVP L3の公式台帳取り込み・再開可能な巡回・一覧API・運営画面とローカルD1受入コマンドを実装。全体verify、製品23群、実台帳68,964件＋差分1頁・合成65,000件のローカルD1受入が成功。本番migration・配備・切り替えなし（[PR #332](https://github.com/k999ln/rock/pull/332)、task85）。

- Noah MVP L2の接続要件・計画・状態遷移を `lib/noah-connect-requirements.ts`・`lib/noah-connect-plan.ts` へ移設し、設計側を再exportへ集約。製品9群と全体verify成功。API・画面はL5で接続（[PR #330](https://github.com/k999ln/rock/pull/330)、task96）。

- READMEにmii公式の筐体全景とセンサー部の接写を掲載し、Proの紹介・画像・表の記載を外した（[PR #338](https://github.com/k999ln/rock/pull/338)、task 99）。

- ルートREADMEをmii公式サイトに合わせ、帰宅のビジュアルと5本の短編からEve・Noahの実画面、接続構成、実機の検証状況へ進む構成に更新（[PR #336](https://github.com/k999ln/rock/pull/336)、task 99）。

- READMEを更新日・ハイライト・縦目次・機能別記事の順に改め、Noahの検索デモ、Eveの実画面、Macの停止手順とスマホ版の入出力例を追加（[PR #333](https://github.com/k999ln/rock/pull/333)、task 99）。

- READMEを機能別のハイライト・目次・実画面・検証手順で整理し、設計の入口でもNoahのスマホ向け公開版とMacのRunner開発を区別（[PR #331](https://github.com/k999ln/rock/pull/331)、task99）。

- 目的と、一番重く見る 3 つを、設計の正本に書いた（Fable / Noelle。本人指示「ここまでを git に更新してあげて」）。① docs/structure/00-overview.md の 0 章: 大きな目的（みんなが Agent を使って、生活がより豊かになる）、最初の目的（教育と身の回りの生活が、少しでも便利に・効率よくなる）、重点 3 つ（どんな Agent にも 1 クリックでつながる／登録が要っても離れさせない／画面をジャックしない）。② docs/noah-design.md の 12 章: 3 つへの設計の対応と足りない所、全部の Agent につながるまでの型ごとの数と順、今の Noah の現状（動かせるのは 13 件・調査カタログ 79,643 件は接続を確かめた物が 0・並びは点数の足し算で予測なし）、最初の目的に合わせて変える所（提案）。③ docs/noah/mvp-launch.md の 13 章: 入口を「教育」「暮らし」の棚にする案。④ docs/structure/07 に本人の言葉 4 行。**設計の文書だけ。実装（lib/・app/）と本番は変えていない。**

- Noah MVP L1の隔離起動引数の検査を `lib/noah-screenless-audit.mjs` と通常verifyへ追加。18構成・15通りの緩和拒否・画面を閉じた後のWork保存を検証し、全体verify成功。実機観測は後続（[PR #329](https://github.com/k999ln/rock/pull/329)、task84）。

- Noah の設計を、別の機械から始められるようにした（Fable / Noelle。本人指示「main に入れて、別の PC が git にアクセスして開発が進めれるようにして」）。docs/noah/README.md に「別の機械で始める時」（clone → `npm ci` → 検証キット → 読む順 → 最初の PR は L1 と L2）を足した。main を別の場所へ取り出して確かめた: `npm ci` の後は試験 61/61・DDL 10/10。`npm ci` が無いと `noah-screenless.test.mjs` だけが読めない（今の起動スクリプトが `fflate` を使う）ので、検証キットの README の「`npm install` は要らない」を直した。

- Noah の検証キットの試験で、鍵らしい作り物の文字列を、試験の中で組み立てる形へ直した（docs/design-validation/noah/noah-connect.test.mjs。Fable / Noelle）。main へ上げた後、SPIDER / secrets が、試験に直に書いていた作り物の 1 行（commit 5b7cde3 と、それを含む merge の 80b3810）を鍵の候補として検出したため。本物の鍵ではない。今のファイルからは消えるが、履歴には残るので、検査は、例外（policy と control commit の更新。owner review）が入るまで赤のまま。**この変更では、`.github/spider/` と workflow を触っていない。履歴も書き換えていない。** 検証キットは試験 61/61。PR #328。

- miiの商品案内を4本のTower＋別体Hubに統一し、商品サイトの画像11点を原本から生成。追加機能の表示名、重複索引、未使用の旧画面・CSSを整理（[PR #327](https://github.com/k999ln/rock/pull/327)、task98）。

- Noah の「ローンチの最小限（MVP）」の線を引き、線の内側を実装できる所まで詰めた（Fable / Noelle。本人指示「ローンチするのに最小限って意味の mvp」）。① docs/noah/mvp-launch.md: 出す物（スマホだけで、相手のサーバーで動く Agent を、選ぶ・接続・入力欄から頼む・受け取る・切る）、入れる物と後にする物、作る順 L1〜L9、出す前に確かめる事 G1〜G7、本人が決める事 13 個（既定つき）、危ない所、数える物。② 各実装仕様書（84・85・96・86・87・74・88）の最後に「ローンチの範囲」の章、新しい仕様書 2 本（90 手元だけの一周、97 出すための運用）、task 97。③ 参照実装を足した: 入力欄で頼む（docs/contracts/noah-form-v1.ts。道具を選ぶ画面・入力欄・確かめの記録・結果の文・つなぐ前と頼む前の上限）、切り替え（noah-flags-v1.ts）、一覧・上限・接続先ごとの枠の問い合わせ（noah-listing-v1.sql。1 つの接続先へ、利用者の操作から始める握手は、全員合わせて 60 秒に 60 回まで）、公式台帳の「更新された物だけ」の読み方・一覧に載せる条件・巡回を起こす合図（noah-intake-v1.ts）、別の host への転送に従わない使い方と 410 の扱い（noah-mouth-v1.ts）、表の列と索引（noah-v1.sql）。④ 実データ: 参照実装の握手を、標本の 500 接続先に通した（通った 276）。その道具 3,699 個の 95.5% が入力欄で使える。載る見込みは約 18,000 系列。1 時間あけた 2 回目の握手では、道具 3,563 個の定義は 1 つも変わらず、別の host へ転送する相手は 276 のうち 1。検証キットは試験 61/61、DDL 10/10。**本番の migration・配備・切り替え・契約は行っていない。実装（lib/・app/）も変えていない。**

- Noah の設計の中身を詰めた（Fable / Noelle）。① 作業単位ごとの実装仕様書 8 本（docs/noah/。84・85・96・86・87・74・88・89。今あるコードのどのファイル・関数をどう変えるか、規則の全表、画面と文言、処理の順、試験）。② 動く型契約と参照実装 5 本と DDL 案（docs/contracts/noah-*。接続要件と接続計画、取り込み、口と相手の許可と起動の型紙、道具を持つ担当、画面を取らない検査、新しい表 13 個、名寄せの SQL）。③ 検証キット（docs/design-validation/noah/。公式台帳の実記録と実際の握手の写しを使った試験 41 群、DDL を一時 DB へ流す検証 9 群。`npm run typecheck` エラー 0）。公式台帳の有効な 66,608 件を参照実装に全部通し、今の main の隔離環境の起動引数が検査を通ることを確かめた。実データに通して直した所（取り込みを別の表にする、面を 2 段で決める、配布の中身を Noah が固定する、ほか）を 07 に記録した。task 8 枚を、仕様書を指す形に書き直した。コード（app・lib）は変えていない。

- Noah 全体の設計書を置いた（Fable / Noelle）。主商品 mii・最小構成 Noah・最初は本人の Mac（PR #325 の本人確定方針）に順番を合わせ、行き先（みんなが Agent を自分の専用の端末につないで使う。PC の前に座らない）、具体的なスキーム（お金・つなぐ・動かす・集める・載せる／売る・端末・データ）、進捗報告の 11 項目ごとの設計、要る技術と作り方の表、作る順番、7 つの問い（技術・タイミング・独占・人材・販売・持続性・隠れた真実）への答えを 1 冊にした。実装する Agent がそのまま進められる詳細設計書（機能ごとに UX → フロント → バックエンド → 試験、データ定義、状態遷移、開発の進め方、決定待ちの既定値）を別に置いた。接続・実行・取り込み・市場の背景は別の文書へ分けた。外の台帳を読み取りだけで実測（MCP の公式台帳 66,608 件、鍵なしで応答する host は標本の 54.6%、Hugging Face の「agent」は 0.7% しか動いていない）し、残り 72 件を分類。`docs/noah-design.md`、`docs/noah-detailed-design.md`、`docs/noah-agent-market-design.md`、`docs/noah-agent-census-20261120.md`、`docs/services/`（noah-one-click-connect・noah-own-device・noah-screenless・noah-agent-intake・eve-agent-build・noah-mobile-variant・noah-agent-purchase）、`codex/tasks/73`〜`95`、07 に本人指示と提案、02・04 に 1 か所ずつ。設計まで。コード・migration・契約・公開は変えていない。

- Noah/EveのMac API接続・コード取得・型検査・仕事通信を共通化し、構成/事業/READMEを本人MacのNoah→miiへ同期。本人・招待・審査・停止条件と既存機能を保持し、Git読取り失敗時の子処理回収も修正（[PR #326](https://github.com/k999ln/rock/pull/326)、task73）。

- 本人回答に基づき、主商品mii・最小構成Noah・本人Macの先行受入・SIM/eSIMのOS導入役割を正本へ同期。Codex実行の再送試験を、回数固定の待機から実処理の完了待機へ修正（task72）。

- READMEのNoah案内を現在の動作へ同期（task72）。

- Noah公開登録の未ログイン時停止・無効な再確認、ChatGPTログインへの循環、下書きの公開モード消失を修正。登録/運用/Mac承認を既存accountへ接続し、outbox競合試験の誤った勝者固定も解消。全体verify成功、本番の登録→実行→停止は有効セッション確認待ち（[PR #324](https://github.com/k999ln/rock/pull/324)）。

## 2026-11-19

- 最新のNoah/Eve、仕事計画、mii設計研究、AMC・リセール・全社担当を統合候補へ集約。READMEを現在の利用方法と受入範囲へ整理し、進捗生成を現行project.mdへ移動。探索打切りと競合quorumを修正（[PR #321](https://github.com/k999ln/rock/pull/321)）。

- Noah単体ローンチの登録・独立審査・別利用者実行を開発ブランチへ統合し、認証付きMac Runner・配布ZIP・停止確認を追加。12件の失敗・移行整合性・ファイル読取競合を修正し、全体verifyとローカルAPI/実コンテナの接続→実行→停止を確認。公開はリリース工程、別Mac実機は未確認（[PR #322](https://github.com/k999ln/rock/pull/322)）。

## 2026-11-18

- NoahとEveのヘッダーを共通化し、Eveだけに出るコミュニティータブ・タブ位置のずれを修正。avoado.si版149へ公開し、切替と既存認証の保持を確認（[PR #320](https://github.com/k999ln/rock/pull/320)）。

- 旧Noah/Skyの画面をNoah共通シェルと機能一覧に統合。旧URLの条件保持・誤配信404・AMC循環を修正し、ローカル実験の制限を保持。表示名・配色競合も修正し、avoado.si公開版148を107項目で確認（[PR #320](https://github.com/k999ln/rock/pull/320)）。

- 公開assetの正規URLをWorker経由へ修正し、CIの一時ブラウザーでローカル接続権限と実Tool再確認を明示。v144の公開ヘッダー8ルートと検索→Mac版への移動を実測（[PR #319](https://github.com/k999ln/rock/pull/319)）。
- 統合Noahタイムラインをavoado.siの公開入口に接続。ドメイン直下からNoahを開き、既存の共有URLとMac版への導線を保持（公開v143を実URLで確認、[PR #319](https://github.com/k999ln/rock/pull/319)）。

- Noahをニュース・投稿・コミュニティー・Agentの混合タイムラインへ統一。種別ラベルとMac版への案内を追加（本人指示で未公開、PR未作成）。

- avoado.si/noahに公開カタログ・検索・詳細とMac版への導線を追加。私有データ/本番DBは変更しない（Sites用ソース、本人指示で公開せず準備まで、PR未作成）。

## 2026-11-08

- mii全室空間SIの新規研究を28章・研究profileへ追加。光線反例／帯域／電力と段階予算の再現計算、裸眼・工事なし・共通OSを維持。PR未作成。

2026-11-08 — mii空間SIの裸眼・工事なしの実現範囲、KC-310G等の端子・条件付き費用を27章へ追加。部屋全域・実機・見積未成立を保持。PR未作成。

## 2026-11-03 — mii F3 検定・互換性・分岐給電

[26章](docs/mii/design/26-fire-certification-power.md)に現行検定条項・既設機器対応表・24部品行/20接続/7頁PDF・4社8系列比較を追加。A1289 C1/C2とSC1636による20W評価電源へ改版し、Quectel回答でYECN028AAを除外。共通OS不変、完成品電池・機構・OEM検定・実機・物件は未完了。local branchのみ。

## 2026-11-02 — mii後付け消防ハード F2

[25章](docs/mii/design/25-retrofit-fire-hardware.md)に新規配線工事不要の条件、評価用型番・実端子・5頁配線図sourceを追加。住宅連携試作、施設接続制限、一般ビルOEM・全通信電源HOLDを区別。共通OS不変、local branch・PR未作成。

## 2026-11-02 — miiの火災警報機能

[24章](docs/mii/design/24-fire-alarm.md)と要件・設計台帳へ、住宅・施設両方の代替目標、独立警報、固定部と可搬部、検定／設備／実機gateを追加。共通OS不変、実機・認定は未完了。local branch、PR未作成。

## 2026-11-02 — 可搬mii P3.1 調達条件の再確認

[22章](docs/mii/design/22-integrated-radio.md)のWi-Fi時modem電源断前提をSkylo要件に合わせて撤回し、[23章](docs/mii/design/23-japan-procurement.md)へ日本向け認証・代替kit端子・antenna外形・給電の照合と2社への送信前確認文を追加。共通OS不変、調達/実機は未release。local branchのみ、PR未作成。

## 2026-11-02 — 可搬mii P3

[22章](docs/mii/design/22-integrated-radio.md)にLTE/NTN共用kit・GNSS・3S UPS/指定chargerの条件付き配線と国別RF/電力条件を追加。17 BOM行/18接続/11ネット/6頁図面source。OS共通、R01〜04と実機は未完了。local branchのみ、PR未作成。

## 2026-11-02 — 可搬mii P2

LTE/Wi-Fi/衛星と電池を可搬Coreへ選定し、[21章](docs/mii/design/21-portable-connectivity.md)・型番付きBOM/端子netlist・7頁配線図source・hardware profileを追加。共通OSを維持。実機/RF/回線未受入、local branchのみ、PR未作成。

## 2026-11-02

- mii 18章にM4 Macを使うP0bとPi 5＋GS CameraのP1aを追加。型番付きBOM、9系統の端子間接続、3ページの配線図と組立手順を作成。共通OSを維持、組立/通電/購入は未実施。

- mii設計14〜17章に共通OS・試作BOM/接続/電力・受入票・部品提供相談資料を整備。Hub電力と4 Nodeの集約帯域を訂正。実機/製造未受入、PR未作成。

# CHANGELOG — 内側の人向け更新ログ

このファイルは「何日に何を変えたか」を残す場所です。製品の説明はREADME.md、仕組みの説明はdocs/structure/ にあります。Codexは日常作業でこのファイルを読む必要はありません（読むのは「以前どう変えたか」を調べる時だけ）。

書き方: 新しい日付を上に足す。1件1〜3行。PR番号・main SHA・証拠へのリンクはここに残す。

## 2026-11-18 — Sky の収益ループを一つにまとめる（完全自動化の方針）（Fable / Noelle）

- 本人指示で、送信まで自動を初期値に変更（`policy.submission`）。apply lane の snapshot を受けて decisions を返す `decideLanePass` と `scripts/sky-gig-desk.mjs --lane` を追加。上流（Daisuke134/life-manager）の schema と同じ形。
- lib/sky-gig-offers.ts: 受注型 16 と、好きなこと型 4（お絵描き・エッセイ・業界の情報収集・解析）。lib/sky-device-tiers.ts: 携帯・家の計算機・会社・クラウドの置き場所と、一致した結果だけを作業料にする計算。
- 差分の一覧と統合図は [docs/sky-earn-parity.md](docs/sky-earn-parity.md)。Mr. の同期は codex/tasks/36、lane との接続は 37。検証: tests/sky-earn-loop.test.mjs（7件）ほか関連 33 件。[PR #318](https://github.com/k999ln/rock/pull/318)

## 2026-11-18 — Sky の会社の窓口（ココナラ）（Fable / Noelle）

- lib/sky-gig-desk.ts: 本人が渡した募集の文面を読み、応募する・見送るを決め、額と納品日を出し、提案の下書きを作る。受注後の確認を30秒の問いにして参加者へ配り、多数側の答えを作業料の寄与にする。サイトへの接続・送信はしない。
- 実行例 `node --experimental-strip-types scripts/sky-gig-desk.mjs examples/sky/gig-desk/desk.json`。設計 [docs/sky-work-loop.md §7](docs/sky-work-loop.md)、書式 [docs/services/gig-desk.md](docs/services/gig-desk.md)、決定 07（11-18 の 3 行。うち 2 行は本人確認待ちの提案）。画面と保存は codex/tasks/35。検証: tests/sky-gig-desk.test.mjs（10件）。[PR #318](https://github.com/k999ln/rock/pull/318)

## 2026-11-15 — Sky の工程選択と会社受注の計算（Fable / Noelle）

- lib/sky-recipe-planner.ts: 依頼を Tool 1つではなく工程全体として計画し、検収に通る成果1つあたりの期待総額で順位付け。自動化を作るか・本人に何を残すかも同じ式で決める。未接続（接続は codex/tasks/33）。
- lib/sky-company-order.ts: 会社受注の実行先の判定、見積り確認、作業料＋配当の分配計算、配れる月額の逆算。記帳・送金はしない（保存と画面は codex/tasks/34）。
- 設計 [docs/sky-work-loop.md](docs/sky-work-loop.md)、書式 [docs/services/company-order.md](docs/services/company-order.md)、決定 07（11-15 の 5 行。うち 2 行は本人確認待ちの提案）、04 §5。検証: `node --experimental-strip-types --test tests/sky-recipe-planner.test.mjs tests/sky-company-order.test.mjs`（16件）。[PR #318](https://github.com/k999ln/rock/pull/318)
## 2026-11-04 — Goalから役割・実行・検収・再計画へ

- 既存AMC Goalに営業18役・開発21役の逆算計画と有限ローカル実行を追加。成果物の実在・版、別processの検収、差し戻し・上限・停止・不明時の再送禁止、CEOの証拠付き最終受入を保持。
- 入口は `npm run amc:cycle -- demo`。[運用・復旧](docs/amc-goal-orchestrator.md#goalから逆算するローカル実行と再計画)。新しい常駐serviceや外部送信・課金・公開権限は付与しない。main未統合のローカル候補。
## 2026-11-05 — mii V2 設計研究と第 1 形態（Fable / Noelle、PR #313）

- docs/mii/design/v2-study/: 第 2 形態 6 案（00〜20、research 4 本）と第 1 形態（天井 1 枚・火災警報器兼用）5 設計書（30〜37、research 5 本）、および「まだ考えていなかった所」38〜45（ソフト・設置校正・安全寿命・音・法規・製造・検証・事業）。原価 1,000 台: C ¥13,600 / D ¥48,000 / A ¥131,000 / B $662 / E ¥319,000。認証費: 検定 ¥148,100、PSE ¥950,000、技適 ¥240k×2＋60 GHz ¥450k、UL 217 $31k〜45k。
- codex/tasks/23 を追加（V2 反映、本人承認後）。task 22 に ceiling 筐体を追記。

## 2026-11-02 — avoado.si と GitHub main のソース統合（G04 / WEB04）

- 公開v141のEve / Noah導線・会話・本人性runtimeをmainの権限/承認/成果契約と統合。両方のGit履歴を保持し、通常PRで同一sourceの公開へ進める。
- 公開SQLは [固定ハッシュ](data/avoado-published-migration-lineage.json) のまま。旧main SQLは [保全先](drizzle-legacy/github-main-before-avoado-alignment/README.md) へ分離。検証と未完事項は [進捗](project.md)。

## 2026-11-01 — miiの声・指先入力（PR #311）

- MINI01/M1: 同じ仕事の依頼内容を声/2D指先で選択・確認・CAS保存・再読込。料金fixtureの過去日付を修正。検証・未受入範囲は [記録](data/mii-spatial-input-validation.json)。[PR #311](https://github.com/k999ln/rock/pull/311)へ保存。固定sourceは独立検収済み。HEAD CI・main統合後の同一SHA CIは確認中。

## 2026-11-02 — 構造整理（Fable / Noelle）

- docs/mii/design/00〜13: mii 設計書 V1（Tower 4本＋Hub 別体、本数可変 1→4→8、基準部屋 4.5×4.5m、Node 寸法、Gen1 運動視差投影、同期・電源、ソフト構成、校正、受入条件、BOM 構造、試作計画）。

- mainの旧状態をブランチ `archive/pre-restructure-20261102-main-1daf5c3` に保存（復元用）。
- README.md の前半を内側向けの構造地図に書き直し。後半に旧READMEの製品説明（Mini/OS/Eve/Sky/Pro、写真・設計・コードの場所・開発状況）を全文残した。旧README原本は archive/root-snapshot-20261029/README.md。
- AGENTS.md を100行以内に書き直し。旧AGENTSは archive/root-snapshot-20261029/AGENTS.md。
- project.md / PROJECTS.md を archive/root-snapshot-20261029/ へ移動。
- docs/structure/ に正本の設計入口を新設。codex/tasks/ にCodex向け指示書を新設。
- 旧READMEの先頭にあった日付付き更新メモ（下記）をこのファイルへ移動。
- docs/structure/00〜09: 全体像、mii構造（Spatial Core＋表示層、3筐体）、RockstarOS（一つのOS＋hardware profile、account継続）、eSIM再定義（鍵付き回線・GBを売らない）、Eve→Noa→AMC→Jev とサービス書式、収益と1ヶ月/1年計画、名前の正本、議事録決定表、PDF指摘、リポ地図。
- codex/tasks/00〜40: 20件の指示書（archive・verify短縮・名前統一・drizzle統合・bot整理・Sky lib整理・eSIM 4件・mii 3件・account継続・profile・サービス3枚・Jennifer→AMC）。
- ルート `.ignore` を追加（archive/, docs/evidence/, workspaces/ 等を rg/fd の既定検索から外す。gitには残る）。docs/evidence/README.md を追加。
- scripts/check-product-baseline.mjs, check-sky.mjs, project-status.mjs, workspaces.mjs の project.md / PROJECTS.md 参照を archive パスへ。data/archived-paths.json に移動先を記録。
- 名前: Smith→Noa、Jennifer→AMCへ統合、avocadoMini→mii、Zema→Eve/Work（本文はtask 03/04で順次）。

## 2026-10-29 以前 — 旧README先頭の更新メモ（原文のまま、新しい順）

- Local Agent APIの保存済みAgent設定不一致は、既存の拒否を保ち、estimate/textと同じ `AGENT_SETTINGS_CHANGED` と元のstatusで返します。[応答・復旧契約](docs/rockstaros-complete-design.md#smith-local-agent-settings-rejection)。自動再実行や新しい権限は追加しません。
- 開発の全体窓口はRoot、保存・統合はGitへ集約します。次の新規作業はOS（料金・請求、Wallet、Game、eSIMの既存要件を含む）・Eve・Smith・miiを優先し、既存95unitの残件を保持します。着手済みProは検収・保存・統合まで閉じ、OSに含まれる上記要件を一律後回しにせず、専門ownerと共通契約を再利用します。非金融GameはWallet完成待ちにしません。その他の範囲外の独立拡張は後回しです。[現行運用](docs/workstreams/10-git-ci-operations.md#four-lane-priority-20261028)。
- Skyで追加したモデル・データ・アプリは「Eveで使う準備」から出典を確認し、「依頼を入力欄へ読み込む」で編集して送信できます。Eveの回答は「自分の担当を作る」から選び、役割を編集して確認保存します。取込だけでは送信・保存・実行されません。Tool・権限・費用はSmithと既存の実行確認で別に確かめます。
- Proの保存済み仕事は、WorkJob IDを確認して共通の本人画面へ開く[限定再開入口](docs/rockstaros-complete-design.md#pro-existing-job-resume)を用意しています。形式確認は存在・所有・実行同意の確認ではなく、現在の本人一覧外の古い仕事をexact GETで取得する機能は未実装です。
- 共有service accessの開発・検証は[全11lane portfolio](data/development-portfolio.json)と[Git運用](docs/workstreams/10-git-ci-operations.md#portfolio-delivery-20261028)を入口にします。eSIM/Pixelの回線・本人利用権・OS/client状態は独立し、現在のhost検査を実機/本番の合格へ換算しません。
- PR247でmain統合・同SHA CI確認済みの共通テキスト仕事とEve準備仕事では、応答不明時に同じbrowserで開き直して保存済みの同じ仕事・操作IDを確認できます。未保存原稿や同意は復元しません。未確認中は自動再送せず、Web Locksまたは保存機能が使えない環境では新規操作を止めます。[復旧条件](docs/rockstaros-complete-design.md#eve13-pending-recovery)。実認証browser・実機・公開側の受入は別です。
- Pro商品ページから、avoado.siの[既存私有テキスト仕事](https://avoado.si/zema/compose?tool=mr-citations)へ進む限定入口はPR246でmainへ反映済みです。linkはToolだけを選び、notesや私有archiveは送信しません。利用accountを確認して新しいtextを入力し、計画保存と別の素材保存同意を確認します。応答不明は同じ仕事/操作で照合し、手順間で停止しても保存原稿/成果を保持します。この接続済みsource-link処理のbudget0と、service・回線・他AI使用料は別です。[契約・復旧](docs/rockstaros-complete-design.md#pro-private-work-entry)。公開側の修正配備は未実施です。
- [PR245](https://github.com/k999ln/rock/pull/245)のSmith保存参照修正はmain `9cb9d148`へ統合済みで、同SHA全6CI・4workflowが成功しました。[現在の受入証拠](docs/evidence/development-execution/smith-session-main-current.json)を元capture receiptと分けて保存しています。
- Smithの保存会話では、既存UUIDまたはcatalog ToolのAgent参照を同じid/revisionで再保存し、別の会話やhandoffへ持ち越さない限定修正はPR245でmainへ反映済みです。復元だけで実行は再開せず、期限・本人・現在Agent・実行同意は既存の確認を通します。[保存と復旧の契約](docs/rockstaros-complete-design.md#smith-saved-agent-reference)。
- [PR244](https://github.com/k999ln/rock/pull/244)はmain `9f2bf146`へ統合済みで、同SHA全6CI・4workflowが成功しました。検収済み26ファイルとmainの内容一致、Linux全verifyの結果は[別current記録](docs/evidence/development-execution/esim-webops-main-current.json)に保存しています。公開側への配備は未実施です。
- 旧`https://avoado.si/install/`の互換入口は、固定`/connect`の利用開始案内へつなぎます。最終先へquery/fragmentを渡さず、本人確認・利用権・機種適合・費用の既存手順へ進みます。eSIMの初回開始は現在のsetup/利用権を保存時にも照合し、失効/競合時は起算せず同じworkspaceから再開します。[設計・復旧](docs/rockstaros-complete-design.md#esim-runtime-commit-authority)と[今回の限定候補・Git段階](docs/evidence/development-execution/esim-webops-main-adoption.json)を参照してください。公開側の修正配備は未実施です。
- PR242/243はmain `927ac79a`へ統合済みで、同SHA全6CI・4workflowが成功しています。PR242初回main `e7d458f2`の失敗は保持し、[別のcurrent記録](docs/evidence/development-execution/pr242-243-main-current.json)でforward-fix後の状態を確認できます。
- Proの私有原本archiveでは、保存結果が不明な間は新しいfileへ置き換えず「Read back same archive」で同じ保存IDを確認してください。本人確認中にcancelしても照合先だけを保持し、内容は隠します。再開には同じaccountの確認と別の保存同意が必要です。[復旧契約](docs/rockstaros-complete-design.md#pro-archive-unknown-recovery)。[PR242のmain初回verify失敗](docs/evidence/development-execution/billing-eve-os-game-main-current.json)を保持し、[PR243で修正・main統合・同SHA CI成功した現在の記録](docs/evidence/development-execution/pr242-243-main-current.json)を別に保存しています。
- Eveの見積条件を予算0の準備仕事へ渡す限定機能はPR242/243でmain統合・同SHA CI確認済みです。保存済の資料で見積もり、通貨と比較上限、別の準備同意を確認して「この条件で準備仕事を作成」へ進みます。原文は元の仕事へ保持し、新仕事の資料保存は別の保存同意後に行います。期限切れ時は元の仕事で見積もり直します。これは有料生成の承認や予約ではありません。[契約と復旧](docs/rockstaros-complete-design.md#eve-text-handoff)、[4候補の検収・Git段階](docs/evidence/development-execution/billing-eve-os-game-main-adoption.json)を参照してください。
- [PR225](https://github.com/k999ln/rock/pull/225)のzod修正はmain `f4ed492c`へ統合済みです。HEAD `dcf86f99`の全8CI、main統合SHAの全9CI（CodeQLを含む）が成功し、zod警告2件は解消しました。[最終検収・履歴](docs/evidence/development-execution/zod-security-constraint-review.json)をGit保存しています。root・MiniはZod4.6.7、shadcnは上流Zod4対応版4.22.1です。依存・schema互換性試験は `node --test tests/zod-dependency-security.test.mjs`。実機・追加推論・公開の実施は含みません。
- [PR207](https://github.com/k999ln/rock/pull/207)はmain `0d726717`へ通常統合済みで、同一SHAのCI6件成功を確認しました。公開・配備・616件一括公開は保留です。採用済みの[Wallet process復旧fixture](docs/sky-billing.md#wallet-process-recovery-fixture)は `node --experimental-strip-types --test tests/billing-process-recovery.test.mjs` で実行できます。合成local SQLiteの子processを13点で強制終了し、再接続・再送の一意性を検査します。POSIX限定でWindowsはskip。本番金融の受入ではありません。 [PR208](https://github.com/k999ln/rock/pull/208)はmain `2854d069`へ通常統合済みで、同mergeSHAの全6CIとLinux実verify（2911試験・2909pass・0fail・2skip）が成功しました。原本の記録時pendingと現在のGit受入を分けた[統合証拠](docs/evidence/development-execution/wallet-process-recovery-main-merge.json)を保存しています。
- Proの[私有原本archiveへの入口](docs/rockstaros-complete-design.md#pro-original-archive-entry)を限定候補へ追加。Proの「Move private notes safely」でpreview・別のfile export同意・downloadを行い、「Open private archive on avoado.si」から既存`/account/import/pro`へ進みます。sign in後に同fileを手動で選び直し、保存先accountと別の保存同意を確認します。原文は元browserとfileへ保持し、自動転送・仕事化・native移行は行いません。Chromeのlocal1512/390表示とpreview/cancelを限定確認。認証済server保存・公開先実click・配備は別gateです。Wallet DB復旧test-onlyはPR206/mainb1b0で限定統合済み。[11lane/95unit/履歴42成果の引継ぎ要約](docs/evidence/development-execution/all-lanes-main-handoff-summary.json)を参照してください。
- Walletの[DB復旧fixture](docs/sky-billing.md#wallet-legacy-db-recovery-fixture)をtest-only候補へ追加。`node --experimental-strip-types --test tests/billing-worker.test.mjs tests/earning-bridge.test.mjs tests/wallet-deposit-provenance.test.mjs`で、合成receiptのSQL中断/ack喪失後の同file再open・同key再送・上限照合を確認します。実Worker・料金・鍵・888ルール・default ToC holdは変更していません。実収益/認証端末/Cloudflare並行/本番金融は別受入です。Game host fixtureはPR205でmainへ限定統合済みです。
- Game作者向け[host fixture CLI](docs/game-api-contract-draft.md#game-creator-host-fixture)を限定候補へ追加。`node --experimental-strip-types scripts/game-creator-fixture.mjs --help`から、所有するprivate temp directoryで固定粒子sessionのstart/read/resumeを試せます。既存save形式で再開・同一retryを照合し、不明な保存やlockは自動削除しません。合成ownerのhostサンプルで、任意engine・認証owner保存・fullSDK・金融・実機・公開の受入ではありません。Eve見積onlyはPR204でmainへ限定統合済みです。
- 小型画面の[下部ナビ](docs/rockstaros-complete-design.md#smith-mobile-bottom-navigation)を限定候補へ更新。`npm run dev`のHomeや既存WorkspaceShellで、幅700px以下にSmith・Eve・コミュニティーの3入口を表示します。見つける／自分のSkyはHomeの「その他」メニューから開けます。入力中はナビを隠して入力を保ちます。限定local実UIを確認済みですが、実機keyboard・認証後composer・本番公開等は別受入です。Billing service最終claimはPR202でmainへ限定統合済みです。
- Cloud textの[最終service確認](docs/sky-billing.md#billing-required-service-authority)を限定候補へ追加。既存server設定がrequiredの場合は送信直前にも本人の有効な利用権と期限を確認します。previewは既存試験/legacy経路として区別し、結果不明時は予約を保持して自動再送しません。価格・設定値・schemaは変更していません。最終CI/独立採用検収・実Provider/課金/公開は別gateです。eSIM本文開示はPR201でmainへ限定統合済みです。
- Sky Linuxの[保存本文の読取確認](docs/rockstaros-complete-design.md#esim-owner-response-disclosure)を限定候補へ更新。既存の`/sky/linux`で、本人の保存データ読取と新しい実行許可を区別します。保存後に本文を確認できない場合は再実行せず最新状態を読み戻し、APIは既知commitのackと本文なしを区別して返します。独立保存ACL/期限・本番DB/auth・公開の受入は別です。Mini有限cone探索はPR200でmainへ限定統合済みです。
- Miniの[有限cone-aware探索](docs/rockstaros-avocado-mini-complete-design.md#mini02-cone-aware-search)をhost研究候補へ追加。既存の有限joint solverへinside edgeだけを渡し、found・finite impossible・unknown・unavailableを区別します。[研究APIと実行例](docs/avocado-mini-r5/factory-development/mini-02-cone-aware-search.md)からJSON入力で検査できます。物理出力・低眩しさ・眼安全・全域・停止・製造や公開の受入ではありません。Pro原本archiveはPR199でmainへ限定統合済みです。
- Pro原本archive候補はPR199で継続検証中です。既存の本人確認・保存同意・全bytes/SHA読戻し契約を保ち、test登録のlint互換修正を追加しました。新head CIと独立再検収が完了するまでmain採用は保留です。
- Proの[原本私有archive](docs/rockstaros-complete-design.md#pro-account-original-archive)を限定候補へ追加。`npm run dev`のローカルアプリで`/account/import/pro`を開き、Pro exportを選択してpreview・保存先account確認・別の保存同意を行います。保存後は読戻した全bytes/SHAを確認してdownloadします。既存Eve履歴の認証/暗号化keyring準備が必要です。仕事やモデルは実行しません。実account/browser/native・公開の受入は別です。Eve資料準備はPR198でmainへ限定統合済みです。
- Eveの[資料付き依頼保存](docs/rockstaros-complete-design.md#eve-text-preparation)を限定候補へ追加。`npm run dev`で起動したローカルアプリの`/os/eve/remix`から2つの文章を選ぶか入力し、goalを確認して準備・仕事保存・素材保存への同意・保存処理を進めます。同じ仕事から原文と成果を読み戻して確認します。無料の準備jobで、生成した草稿ではありません。未保存入力はtabを閉じると失われます。公開サイト/実browser/モデル生成の受入は別gateです。
- Billingの[最終send claim](docs/sky-billing.md#billing-final-send-claim)はPR196でmainへ限定統合済み。送信直前にcurrent parent/price/owner/held budgetを同じSQLで確認し、不明時は送信せずholdを保持します。既存料金・888c・台帳を変更しません。共通authority/issuer epoch・本番D1/実課金は未受入です。95台帳のGIT08 metadataはPR195でmain反映済み、本番配備/95whole受入とは区別します。
- [95unit再開台帳](data/development-unit-progress.json)と[handoff](data/development-source-handoff.json)をmain向けに同期。fixed9aの分類を保持し、PR194のeSIM限定採用は別overlayです。95全体の完了は0、Root旧80not_startedは現在の未実装数ではありません。次は実装中のBilling finalclaim、eSIM残gate、Eve02 bounded text。runtime/source/testは変更せず、metadata保存と本番公開は区別します。
- eSIM/Linuxの[保存時authority契約](docs/rockstaros-complete-design.md#esim-runtime-commit-authority)を限定採用候補へ更新。依頼の読取後に利用権/setup/reviewが変われば保存を拒否し、同一依頼の重複予約を防ぎます。本人の既存sessionによる保存データ読取と、新しい実行許可を区別します。汎用attachment・独立保存ACL期限・本番D1/実課金は未受入です。PR193はmain9a617fabへ統合済み、最終検証は同83aのLinux CI成功で、追加host全verify待ちではありません。
- Pixel Linuxの[worker診断・親寿命の候補](docs/rockstaros-complete-design.md#pixel-main-worker-diagnostics)と独立r2済み[Mini有限cone検査](docs/rockstaros-avocado-mini-complete-design.md#mini02-finite-cone-inspection)を別scopeで保存。旧jobの512tokens/180秒wall/170秒CPUを維持し、追加期限/token契約を厳密検証。任意私有診断は成功/停止・権限を変えません。新候補のLinux/実機・背景/P02全体/全OS・Mini実光学は別受入です。
- Pixel Linuxの[限定実機証拠要約](docs/evidence/development-execution/pixel-worker-diagnostics-physical-summary.json)を保存。1jobとPC/Pixel exportの一致を確認した範囲で、PC UI reload・背景実行・P02全体・全OSは未受入です。原文/私的state/鍵/モデル/APKは含めません。
- MINI-02の[有限同時光線割当](docs/avocado-mini-r5/factory-development/mini-02-joint-allocation.md)を採用。排他的poseと共有sourceの仮定内で証人/反例を返し、対象33試験と全verifyに合格したhost研究で、実光学・低眩しさ・全域・実viewer・停止・製造の受入ではありません。
- MINI-02の[固定domain光学study](docs/avocado-mini-r5/factory-development/mini-02-candidate-assessment.md)を採用。板膜なし・少ない表示部・上下全範囲・低眩しさを保持した対象20試験と固定候補全verify成功の有限幾何比較で、実光学・人体・同時viewer・PCB/製造は未受入です。
- Miniの場所条件検証、Pro私有ノートpreview/export、保全dialogのkeyboard/focus、保存済みAgent参照、Game静的導入診断の限定subsetを採用しています。対象69+Pro7と固定候補全verifyに合格。実機・実engine・認証server import・一般公開は別gateです。[設計](docs/rockstaros-complete-design.md#reviewed-client-game-subsets)／[main対応の開発引継ぎ](data/development-source-handoff.json)。
- Billing契約snapshot/月次draft binding、service access eligibility、Wallet署名fixture proposalのpure helperを採用しています。対象113試験と固定候補の全verifyに合格。既存画面/APIへは未接続です。新料金・実課金・残高変更・一般公開は有効にしていません。[設計と未受入gate](docs/rockstaros-complete-design.md#reviewed-service-contracts)／[採用証拠](docs/evidence/development-execution/service-contract-adoption.json)。

## 2026-10-29 以前 — 旧READMEの製品節にあった作業メモ（原文のまま。2026-11-02 に README から移動）

### Mini 節の冒頭メモ

Miniの[カメラ手指入力preview](systems/rock-star-os/targets/avocado-mini/gesture/README.md)は端末内追跡から表示の選択・移動・回転・取消だけを提案します。開始は本人操作とbrowserのcamera許可、停止/非表示/期限でtrackとworkerを閉じます。VIEW_ONLYの開発fixtureで、実空間の校正・実行承認・好み推定や実機精度の受入は別です。 model準備は対応するmacOS/LinuxのUID/O_NOFOLLOW/hardlinkを使い、既存対象を上書きしません。Windows等の未対応環境と旧残骸の手動確認条件は技術READMEを参照してください。

Miniの[開発用message service](systems/rock-star-os/targets/avocado-mini/tethering/MESSAGES.md)をPR238でmainへ限定採用。Broker/APの有限local入口・scheduler/停止・保存済み受信の確認を共通adapterへつなぎます。実製品identity、実modem/回線、Job取込み・実機の受入は別gateです。

日米のsi・メッセージ・小ファイル向け[共通message adapter](systems/rock-star-os/targets/avocado-mini/tethering/MESSAGES.md)を追加。有限分割・認証付き再組立・再送・TTL・共通通信量/料金予約をhostで検証する。実transport/常駐scheduler/Job引渡し・実機は未受入。Mini単体、表示4条件と既存料金gateを維持。 最新main同期の製品4/Pixel fixture2は固定検収hash一致、新host全verify3025件失敗0。[採用段階](docs/evidence/development-execution/mini-08-message-main-adoption.json)でheadCI/mainCIを原機能検収と別追跡。 Miniの共通message adapterはPR229/main a58c6ffaへ限定採用し、head全14CI・main全13CI成功。[現行受入](docs/evidence/development-execution/mini-08-message-main-current.json)。

[内蔵衛星modem・電池・回線候補と実機試験準備](docs/avocado-mini-r5/satellite-hardware-trial-plan.md)で比較条件とP0〜P5の記録項目を確認できます。 初期対象は日本・米国のsi／メッセージ／小ファイル通信に確定し、国別に検証します。実機通信・契約・閉箱携帯は未受入です。

衛星回線をWi-Fi共有する[制御prototype](systems/rock-star-os/targets/avocado-mini/tethering/README.md)を追加しました。`python3 -B systems/rock-star-os/targets/avocado-mini/tethering/demo.py` で、架空回線の接続許可・持ち出し・送受信量・料金上限・再起動復旧を試せます。実衛星/APはまだ接続していません。 host制御は[PR211](https://github.com/k999ln/rock/pull/211)でmain統合・同SHA全12CI成功。Linux制御も[PR212](https://github.com/k999ln/rock/pull/212)でmain `41ee45d7`へ統合し、同SHA全13CIの成功を確認しました。

[AP認証・網側上限adapter](systems/rock-star-os/targets/avocado-mini/tethering/ACCESS.md)を追加。 [PR215](https://github.com/k999ln/rock/pull/215)でmain `52b3d1d9`へ統合し、同SHA製品CI全13件成功。端末固有鍵と網側予約の確認後だけ転送を許可し、応答喪失や停止失敗を未確認として残します。事業者・modem未定の共通protocolで、実無線・実衛星・請求には未接続です。

Linux側の[転送制御と試験手順](systems/rock-star-os/targets/avocado-mini/tethering/LINUX.md)を追加。通常hostのcompiler試験と、使い捨てLinux VM上のroot namespace packet試験を分けて実行できます。Linux packet gate候補では、同一grantのIPv4/IPv6・送受信を共有quotaで強制し、停止・離脱・再起動時に旧許可を閉じる。隔離Linuxの実packet20件とcompiler4件に合格し、独立静的/host検収mustFix0。counterは最終確定とせず予約を保持する。実衛星/AP/Broker認証・Provider請求・電池の受入は別途必要。

### OS 節の冒頭メモ

Shellの[local capability観測](docs/rockstaros-complete-design.md#os02-capability-observation-freshness)は未来時刻・期限切れ・30秒超を未評価へ戻す修復をPR237でmainへ限定採用しました。host試験は `OS02_JAVA_HOME=<既存JDK17> python3 -m unittest tests.test_device_capability_freshness -v`。実機・全OSの受入は別gateです。

既存eSIM service setupの[provision再開fixture](docs/evidence/development-execution/esim-provision-recovery-main-adoption.json)は `node --experimental-strip-types --test tests/rockstar-service-setup.test.mjs` で検証します。file SQLiteの制御中断・明示再接続試験であり、実issuer・本番D1・電断・実課金の受入は別gateです。

### Eve 節の冒頭メモ

開発プレビューでは、Eveの「自分の担当を作る」で名前・目的・入力・期待成果を確認して保存し、続いて必要能力・Tool・PC実行先を選びます。Toolの入出力schemaと必須項目を希望と照らして確認します。Toolが追加の必須入力を求める場合は、担当の必要入力に追加してください。同じ担当でTool・実行先・入力・提供者申告の料金を確認してから仕事を作り、その後、別の実行内容の確認と承認を行うと、対応するToolの結果を同じ仕事に保存できます。料金申告は独立検証済みの見積ではなく、作成時の確認は実行許可ではありません。仕事の確認履歴では、作成時と実行直前の条件の違いを確認できます。旧仕事で記録がない場合は未記録と表示します。仕事の「mii連携のソフト試用」で同じ仕事を確認し、合成テキストを入力して「同じ仕事のTool確認へ渡す」を押すと、上のTool確認画面で引数を確認・承認できます。観測期限は30秒で、失効や停止要求時には古い表示を隠します。保存した仕事は残り、再表示には明示的な読直しが必要です。同じ仕事のソフト試用で「委任予算を読み直す」を押すと、既存A2Aの上限・予約・利用量記録を取得時点として確認できます。MCP料金や請求確定額ではなく、観測失効時は非表示になります。保存された応答はEveの仕事とmiiの両方で読み直せます。仕事からのTool実行は、既存`local-preview:` IDを設定した隔離loopback環境に限定され、通常account/eSIM・実mii・有料実行は未受入です。Tool結果は独立未検証として扱います。[契約と試験範囲](docs/service-design/02-system-contracts.md#eve-smith-miiの同じ仕事)。

miiソフト試用の「追加の必要能力」には、例 `{"executor":["model.inference"],"output":["audio.render"]}` のように能力IDを指定できます。空欄なら追加条件なし。観測宣言が不足または未確認なら入力を渡さず、保存済みの仕事は引き続き読めます。宣言は実行承認や実機の証明ではありません。

作者向けSDK 0.1.5の非推論作例は、配布archiveを展開して能力宣言とToolの接続を試せます。通常のpackはdistをbuildし、旧0.1.3・0.1.4 archiveも維持します。[作例と設定手順](toolkits/sky-tool-sdk/README.md#非推論の追加例)。宣言は実行権限ではなく、公開や課金を開始しません。 合成hostではEve・Smithで作成した仕事をmiiで読み戻し、承認済みの別remote委任の停止・使用量を同じ仕事で検証しています。実機・本番の受入は別です。

既存担当に保存された対象物・希望入出力の設定は、Skyの設定画面で名前や役割を編集しても保持されます。これは実機接続や実行許可ではありません。[互換契約](docs/service-design/02-system-contracts.md#eve-smith-miiの同じ仕事)。

Toolの能力確認では、接続先・Tool・申告版と観測日時・期限を確認できます。接続中の観測が期限切れの場合は「選択した実Toolを再確認」してください。接続先の宣言変更が検出された場合は接続画面で明示的に再接続し、内容を再照合・再承認してください。既存の仕事や結果は残ります。Tool申告は安全性や実行権限を保証しません。[照合契約](docs/service-design/02-system-contracts.md#eve-smith-miiの同じ仕事)。

担当の能力確認では、項目名に加えて「期待する入力型」「期待する成果型」をJSON object（例 `{"text":"string"}`）で入力し、「必要な処理能力ID」をJSON配列、「許容permissionとscope」を `[{"permission":"network","scopes":["origin:example"]}]` のように明示します。「使用する接続と操作」で実Toolを選び、Toolと実行先を選択して宣言を照合・保存します。空欄は未指定、`{}` と `[]` は明示した空条件です。対象が必要なpermissionのscopeが空なら未確認になります。旧担当は新条件を本人が設定するまで未確認です。これは提供者の宣言の照合であり、権限・安全性・料金の保証ではありません。実行には別の確認と承認が必要です。[照合契約](docs/service-design/02-system-contracts.md#eve-smith-miiの同じ仕事)。

Eveの資料付き依頼はPR232でmainへ限定採用した2〜4資料対応です。「資料を追加」「資料Nを外す」で準備し、合計8,000文字以内で保存・復元・見積比較します。2資料の既存保存は互換維持。3・4資料は新版形式で、生成・課金は開始しません。[契約と残gate](docs/rockstaros-complete-design.md#eve-multi-material)。

Eveの[保存資料の料金見積](docs/rockstaros-complete-design.md#eve-saved-source-estimate)を限定候補へ追加。`npm run dev`の`/os/eve/remix`で2〜4資料と依頼を無料準備・保存・読戻し後、「保存した資料で料金を見積もる」から必要なmodel/通貨/比較上限を選び、別の資料利用同意後に「見積のみ確認」を押します。比較上限は未承認で、生成・費用承認・課金は行いません。信頼できる単価がなければ利用不可を表示します。実local UIの保存/復元・503確認は既存2資料の履歴です。採用前の3・4資料検証はhost/API/VMのみでした。その後、実Reactと合成API/RAMによる3・4資料の保存・復元、見積表示/自然失効、owner切替を追加観測し、独立documentary検収しました。[現行証拠](docs/evidence/development-execution/eve-multi-material-main-current.json)。実認証・本番保存・Provider利用の受入は別gateです。数値正常/期限はfixtureと区別し、最新mainのSmith navとの復元・表示切替・入力保持も限定確認しました。実Provider単価・本番認証/保存・本番見積/課金・公開は別gateです。初回CIが指摘したテスト表現1箇所を修正し、製品動作は維持しています。Smith navはPR203でmainへ限定統合済みです。

### Mini 節の開発状況

### 現在の開発状況

処理中も、同じ画面内の「メインコンテンツへ」から操作欄へ戻れるよう修復中です。別画面への移動抑止は維持し、仕事や料金状態を変更しません。局所試験と合成ブラウザーfixtureで確認し、source/metadata独立検収とhost全体verifyが成功し、Git保存・最終同SHA CIへ引き継いでいます。[検証範囲と残条件](docs/evidence/development-execution/smith-running-skip-link.json)。

[Mini公開サイト](https://avocadomini.si/)にR5と製品目的を掲載。ブラウザゲームとアイデア・ゲーム投稿の受付があります。製造承認は**保留中**で、R5実機試験の完了実績は0件です。

実機の表示・入力・通話・電源・熱・保存/復旧、地域での実証、建築施工は未受入。R5の価格・発売日は未確定で、予約・決済は停止中です。

公開した版と確認結果は[公開確認の記録](data/mini-pro-purpose-publication.json)に保存しています。

Material Inventionは2D候補比較とSky/Zema接続がある段階で、シミュレーション・実験室接続は未実装です。

### OS 節の開発状況（Game 下書き節を含む）

### 現在の開発状況

PR213はmain `2a9828b2`へ通常統合済みで、採用head全7CIと同mergeSHAの製品CI6件成功を確認しました。[統合証拠](docs/evidence/development-execution/esim-eve-ui-main-merge.json)。 eSIMサービス管理では、保存ackの後に現在の権限・同じ契約/実行を再読込できるまで操作を保留します。null・読込失敗・権限変更時は以前の私有情報や操作を隠し、「状態を再確認」でGETだけを行います。画面復帰時も再確認し、自動で申込・課金・再送しません。[契約と検収範囲](docs/rockstaros-complete-design.md#esim-ack-reconciliation)。

[PR209](https://github.com/k999ln/rock/pull/209)はmain `8f646ff3`へ通常統合済み。同一mergeSHAの製品CI7件成功、Linux実verify2938試験/2936成功/0失敗/2skipと専用Python cache6/update23を確認しました。8f時点のDependabot自動更新1件失敗は履歴として保持し、同8fの全check成功とは扱いません。後続PR216/main d2222dc5でundici制約修正を採用済みで、当時の別の自動更新失敗はzodで、後続PR225/main f4ed492cで制約修正を採用し、同SHAの製品7・自動更新2成功を確認しました。[現在の統合証拠](docs/evidence/development-execution/pixel-cache-main-merge.json)。PR213 UIはmain `2a9828b2`へ通常統合済みです。新c43 guardの限定実機試験と元codeへの復元は独立検収済みで、[PR223](https://github.com/k999ln/rock/pull/223)へ証拠保存済み（head2c0f3dfeの7CI成功）。追加証拠はPR223/main1ec70d62へ通常統合済み（採用head7e21の7CI、merge同SHA6CI成功）。端末は元code7fへ復元済みで、新c43の常設配備とは区別します。P02全体・全OS・実金融・一般公開は未受入、公開・配備・616一括公開は保留です。

PR218は検収済みhead2f737579（8CI成功）をmain7edbb9beへ通常統合し、同mergeSHAの8check成功（製品7/補助collect1）、Linux2993/2991pass/0fail/2skipを確認。PR225/mainf4の製品7・Dependabot2成功とZod修正を別証拠で確認した。root10/Mini2は旧監査snapshotで、後続PR225 receiptではroot7/Mini1（新規監査ではない）。原receiptの失敗・pendingは保持、公開/配備/616保留。 [現在の統合証拠](docs/evidence/development-execution/pixel-esim-prepared-work-main-merge.json)。

cache-only準備は取得済みbytesのversion/capabilitiesだけを確認し、原request/scope/model/hashに束縛した保存・再確認・取消を行います。不一致/不明時に取得・修復・推論へ切り替えず、同FDの限定metadata読込と固定payload更新fenceを使います。旧f3の限定物理測定/元code復旧は新c43の受入へ転用しません。[契約](docs/rockstaros-complete-design.md#pixel-cache-only-main-port)。

Web runtime、Linux/serviceとPixel/Lab adapterのコードをmainへ統合済み。Pixel 10 GL066 / frankelでは純正OS上の試験署名APKで非破壊の実再起動受入23/23が根拠です。

全OS build・正式署名・flash/boot・data/Keystore全損復元は未完了。[Pixelの境界](docs/phone-preview-20260911.md)。QEMU Developer Previewは独立した系列として保持し、最新候補の配布受入は[QEMU担当](docs/workstreams/06-native-qemu-release.md)で管理します。

eSIMは本人用Cloud Sky・Eve・Linuxサービスへの入口です。OS binaryをeSIMへ格納しません。既存OSのclient/browserと、機種ごとに署名・起動・復旧が受け入れられたnative OSを分けます。回線、SIM profile、利用権、client導入、OS導入も別の状態です。

<br>

### Game結果から仕事の下書きを作る

仕事画面で既存host fixtureのGame結果JSONと依頼を入力し、「仕事の下書きに入れる」で申告版・入力hash・目的を確認できます。取り込みだけでは保存せず、本人が「仕事を作成」を押して既存の未実行WorkJobへ保存します。入力/名前/templateの編集、破棄、本人scopeの再読込で古いGame下書きを無効にします。不明な保存結果は同じID/内容を明示確認し、自動再送しません。Game申告は完了・実行・予算承認になりません。[契約と検証範囲](docs/game-api-contract-draft.md#game-work-draft)。

### Eve 節の開発状況

### 現在の開発状況

PR213はmain `2a9828b2`へ通常統合済みで、採用head全7CIと同mergeSHAの製品CI6件成功を確認しました。[統合証拠](docs/evidence/development-execution/esim-eve-ui-main-merge.json)。 保存資料のEve料金見積では、各単価の「100万token当たり」を1回だけ表示します。見積・上限比較・有効期限の扱いは従来どおりで、この画面から有料実行は開始しません。

会話の明示保存・読戻し・削除と、本人の成果をHTMLへ持ち出すコードをmainへ統合済み。

アカウント履歴には本人認証と運営側の `EVE_HISTORY_KEYRING` 設定が必要で、設定不足を保存成功と表示しません。履歴を開いても仕事は再実行しません。

実アカウントの別端末引継ぎは未受入です。

保存・復旧コードの統合範囲は[統合記録](data/runtime-integration-audit.json)を参照してください。

### Sky 節の開発状況

### 現在の開発状況

投稿型Home/Sky、本人別保存、コミュニティーOSの版と鍵を扱うWebコードはmainへ統合済み。[総合・Sky入口](https://avoado.si/)があります。

実X投稿・独自For You・実MCP Providerの接続や、本番の料金・請求受入を一括で完了とは扱いません。[Web担当と公開記録](docs/workstreams/05-web-pwa-sites.md)。

機能の追加、商品の購入、仕事の実行、外部送信、課金は別の操作です。Cloud利用は事前見積・上限承認と明細を必要とし、許可済み予算を超えて実行しません。モデルの出力や作者の署名を権限承認へ昇格させません。mainと旧作業branchの料金案の差は[Git統合監査](docs/workstreams/10-git-ci-operations.md#redesign-thread-git)で別に照合します。

### Pro 節の開発状況

### 現在の開発状況

[Pro公開サイト](https://avocadopro.si/)で構成検討・保存・購入希望受付と事業目的を案内。最初の実機は銀色Lian Li A4-H2Oで試作する候補です。

実機組立・部品適合・供給契約・在庫確保・最終価格・決済・配送は未受入。半導体確保は事業目的であり、確保済みの実績ではありません。有料注文は開始していません。

公開した版と確認結果は[公開確認の記録](data/mini-pro-purpose-publication.json)に保存しています。

### 開発と検証 節

## 開発と検証

[eSIM復旧試験・Mini設計の現行受入](docs/evidence/development-execution/esim-mini-ready-design-main-current.json)はPR240/main c3c4845cへ通常統合済みです。head7/main6CI成功、Linux3075試験失敗0。PDF58頁はGit外、実開通/実課金・光学/PCB・実機/全体受入・公開は別gateです。

[eSIM ready復旧試験](docs/evidence/development-execution/esim-ready-recovery-review.json)は `node --experimental-strip-types --test tests/rockstar-service-setup.test.mjs` で実行します。制御中断後のSQLite再open試験で、実開通・実課金の受入ではありません。

[Mini空間OS設計v0.10](docs/avocado-mini-r5/spatial-computer-use-design.md)は `python3 docs/avocado-mini-r5/render-spatial-design.py output/pdf/avocado-mini-spatial-os-design.pdf` で再生成します。Python/reportlabと埋込可能な日本語TrueType fontを用意し、必要なら `MINI_PDF_JAPANESE_FONT` を指定します。PDFはGit外、旧local研究の参照可用性と採用済み実装は第1.2章で区別します。

準備済みPixel/Miniの[現行受入](docs/evidence/development-execution/prepared-device-mini-main-current.json)はPR238/main440fへ通常統合済みです。最終head14/main13CI、Linux3074試験失敗0・common103/packet26成功を確認。旧231/234は238経由の採用として区別し、元失敗・修復・検収receiptを保持します。Developer Previewの限定範囲で、実機・実回線・実camera精度・全OS・公開は別gateです。

Pixel診断の正常fixtureは、実empty観測からstdout出力を順序付けて時刻・hash・CPU・privacyのassertionを維持します。`python3 -B tests/test_pixel_worker_diagnostics.py` を入口とし、[独立検収と採用段階](docs/evidence/development-execution/pixel-empty-observation-main-adoption.json)でLinuxとhost、初回CI失敗と同SHA retryを分けます。OS237とSmith235の現行Git/CI受入は各current receiptに記録し、実機・全OS・公開は別gateです。

Gameの旧UI反例は固定main `ee9b88010c4ccb20be1db46177e3805380995c4b` を参照します。浅いcloneで検証する場合は `git fetch --no-tags --depth=1 origin ee9b88010c4ccb20be1db46177e3805380995c4b` で準備します。CIもこのcommitだけを取得し、旧WorkbenchのSHA256 `d93e120c16b86f136cada419a500a4b192e71319fafc597024bab701f6b7f6c2` を照合してから反例を実行します。

undiciはrootで修正版7系（`^7.30.1`）、Miniサイトで修正版8系（`^8.12.2`）をoverrideで許容し、各lockfileで実版を固定します。`npm ci` と `npm ci --prefix sites/avocado-mini` 後に `node --test tests/undici-dependency-security.test.mjs tests/undici-tls-options.test.mjs` で依存先とTLS設定の保持を確認できます。[修正・検証記録](docs/evidence/undici-security-constraint.json)。

Node.js 22.13以降とnpmを使用します。Webのローカル起動:

    npm ci
    npx wrangler d1 migrations apply DB --local --config wrangler.local.jsonc
    npm run dev

Mini/ProのWebソースは [sites/avocado-mini](sites/avocado-mini/) に共通で保存します。正式ドメインのrootはWorkerで各製品へ振り分け、旧 `/mini/`・`/pro/` は正式URLへ転送します。

変更の検証:

    npm ci --prefix sites/avocado-mini
    npm run project:update
    npm run design:check
    npm run verify

実装の承認・受入gate、次の作業、検証結果は [project.md](archive/root-snapshot-20261029/project.md)、[進捗JSON](data/project-status.json)、[作業分野](docs/workstreams/README.md)を確認してください。[全タスクの進捗](archive/root-snapshot-20261029/project.md#全taskの作業進捗)も参照できます。作業数は製品の完成率を表しません。GitHub保存、mainへの統合、各サイトの配備は別に記録します。

### 権利と公開 節の開発者向けメモ

Development: the explicit offline D1 alias helper is documented in [Git operations](docs/workstreams/10-git-ci-operations.md#git-04-explicit-local-d1-filename-alias-compatibility). It does not perform remote migrations or complete the Root/main schema union.

The offline alias helper requires SQLite authorizer/serialize/deserialize APIs (tested Node26.12.1), reviewed reference profiles and a second independently reviewed candidate before adoption. It never executes source SQL during planning.

Repository verification (`npm run verify`) uses Node26.12.1, matching the verify workflow and the accepted offline SQLite helper API boundary. `package.json` retains the existing application engine floor; it does not declare older engines capable of the offline helper. Tests are not skipped to emulate missing authorizer/serialization APIs.

Offline apply now requires an owned private0700 parent for both source copy and backup, trusted directory ancestry and a single-link complete rollback-journal SQLite copy with no recovery/WAL sidecars. It does not repair or modify a live database into that state. Backup snapshot bytes are saved, synced and restored through one O_EXCL/no-follow fd, held through the guarded commit; detected namespace replacement/disappearance refuses the operation. Single-operator offline copies are the scope; arbitrary root/same-UID host code is not isolated by this helper.

開発者向け: PR248でmain統合・同SHA CI確認済みのservice attachment検証は、入力から分離したsnapshotを返します。フィールド・署名wire・API引数・TTLは維持し、object identityの同一性を前提にせずfieldを扱います。成功値をdispatch許可にせず、現在factsと既存atomic gateを確認してください。[契約](docs/rockstaros-complete-design.md#esim-attachment-async-binding)。

開発の現在primaryはmiiの成立判断1件です。実行queueと所有・証拠段階は[data/development-model-routing.json](data/development-model-routing.json)のcurrentExecution、運用と残gateは[Git作業入口](docs/workstreams/10-git-ci-operations.md#execution-recovery-20261028)を参照してください。`npm run mission:check`は宣言の矛盾を拒否しますが、実GitHub/物理受入の証明は独立検収で確認します。

## 2026-11-02 — mii本体 HW1の組立設計

4 Tower＋専用Hub＋表示部の選定BOM、12信号/電源ネット、14接続系統、6枚の印刷図を19章へ追加。18章のMac/Pi構成は開発用検証装置と明記。共通OS契約を保持し、既製モジュールとの差分、firmware/adapter、同期・閉箱・光学の未受入を記録。購入・実通電・公開は未実施。

同日の通信参照指示で20章HW1-COM1を追加。専用有線WANの型番とJ33配線を選定し、mii既存LTE/SIM・Wi-Fi・衛星・携帯・費用/復旧を本体設計へ接続。PDFは7枚、radio/provider/携帯は未受入。
