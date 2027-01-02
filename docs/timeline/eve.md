# Eve の仕様の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 206

## 2027-01

● 2027-01-02 12:41　**Telegramだけを端末で応答する**　— 連携したタブで共通モデルを使う。Web版の回答先はそのまま。設計・抽出用の追加ファイルがなくても答えられる。　〔コードあり（設定で閉じている）: `components/eve-telegram-device.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)<br>
│<br>
◐ 2027-01-02 01:48　**設計書 12 本の問いを、一任で Claude が決めた**　— 残っていた問いを決め、その 1 本だけで作れる所まで仕上げた。決めた事は各設計書の表にある。本人は、いつでも変えられる。　〔設計書だけ: `docs/services/eve-design-gaps-20270101.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L8)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2027-01-02　**Creator Operationsを既存画面に統合する**　— 作品の届け先と除外理由、問い合わせからの依頼案、検収と本人確認の入金メモ、会社事業の還元試算を端末で扱う。外部への投稿・契約・決済は含まない。　〔コードあり（途中）: `components/eve-creator-operations.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L4)<br>
│<br>
● 2027-01-02　**ボイスモードでAgentを作成し、仕事中も話せる**　— 会話と実行を分け、話して設計案を修正。確認後に作成・試運転し、実行中は対象と変更後の文を確認して停止後に引き継ぐ。　〔コードあり: `components/eve-voice-conversation.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L13)<br>
│<br>
● 2027-01-02　**Eve の端末で待ち表示を選んで使う**　— 表示を名前と分類で探して試し、選んだ表示を端末内に保存する。処理中の時間と件数は実際の仕事から取る。　〔コードあり: `scripts/eve-kit.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L6)<br>
│<br>
● 2027-01-02　**会話から端末内の担当を組み合わせる**　— 目的と入力から手順を組み、足りない列変換を作って照合する。本人が採用した手順を別の入力で試せる。中国語調査は検索語とリンクの準備まで。　〔コードあり: `lib/eve-action-agent.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1530)<br>
│<br>
● 2027-01-02　**「端末の中だけ」の間は、受け取り中も外へ送らない**　— 作業票 422 の「準備中はクラウドも利用できる」を置き換える。今の main の作りと同じ。　〔コードあり: `components/eve-in-browser.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L9)<br>
│<br>
● 2027-01-02　**作品と仕事で事業別の収支を比べる**　— 費用を一度だけ引き、収入の構成と事業ごとの残額を示す。eSIMの有料更新と検収1件あたりの実費・本人操作時間は任意入力。　〔コードあり: `components/eve-creator-mix.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L2)<br>
│<br>
◐ 2027-01-02　**相談の履歴は、端末の外へ保存しない**　— 仕事には、本人が確かめた短い依頼の文だけを持たせる。2026-12-08 からの決定待ちを閉じる。　〔設計書だけ: `docs/services/work-continue-20270101.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)<br>
│<br>
● 2027-01-02　**一日で片づく困りごとを目的単位で扱う**　— 打ち合わせや集中時間の候補を一つ選ぶ試作。候補が埋まったら、同じ条件で次の時間を探す。本人が選ぶと、その日のうちは同じタブと会話から再開できる。予約や連絡は行わない。　〔コードあり（途中）: `lib/eve-day-goal.ts, components/eve-day-goal.tsx, tests/eve-chat-ui.test.mjs, tests/eve-day-goal.test.mjs, tests/eve-day-resume.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1531)<br>
│<br>
● 2027-01-02　**一言から漫画と短編動画を作る**　— Eveの台本と作画から作品を出力し、外部投稿の受付は別に確認する。　〔コードあり（設定で閉じている）: `lib/eve-story-director.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L3)<br>
│<br>
◐ 2027-01-02　**無検閲の土台は、注意と同意を記録してから受け取る**　— 注意の 5 行と 18 歳以上の 1 行を見せ、同意の 1 回を端末に記録する。運営へは送らない。　〔設計書だけ: `docs/services/eve-on-device-one-20270101.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2027-01-01 23:53　**Eveで雲が動く青い丸を見ながら会話し、複数のAgentに依頼する**　— 本人が確認した文を担当別に並行実行し、進捗を声で聞く。音声を終了しても仕事は続く。　〔コードあり: `components/eve-voice-conversation.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L15)<br>
│<br>
● 2027-01-01 22:10　**投稿先を選んで漫画と短編動画を作る**　— 同じ原稿から画像と動画を端末に保存。投稿先の変更で原稿を消さず、自動送信はしない。　〔コードあり: `components/eve-story-editor.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L16)<br>
│<br>
● 2027-01-01 18:20　**Telegramで自分の端末とみんなの計算を選ぶ**　— 会話は本人の端末で生成できる。公開資料のCSVと出典の整理は確認してからみんなの計算に渡す。　〔コードあり（設定で閉じている）: `lib/eve-telegram-device.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L18)<br>
│<br>
● 2027-01-01 04:39　**Telegramの相談をまとめ、枠不足や配信失敗から再開する**　— 本人が書き終えてから一度だけ相談する。利用量の確認と保存した返答の読み直しではAIを呼ばない。　〔コードあり（設定で閉じている）: `lib/eve-telegram-dialog.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L22)<br>
│<br>
● 2027-01-01　**ゲームの制作と配信先別の検査を3周で改善**　— 連鎖・ジャンプ・探索を追加。配置の全操作、既存作品の再構成、工程別の選択と自動修正を検証する。　〔コードあり: `components/eve-game.tsx, lib/eve-game-world.ts, tests/eve-game-trials.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L20)<br>
│<br>
● 2027-01-01　**Eve の端末コマンドに宇宙の進行表示を追加**　— 待ち時間と処理件数を区別する。対話中だけ表示し、入力やファイル出力を妨げない。　〔コードあり: `scripts/eve-space.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L19)<br>
│<br>
● 2027-01-01　**Support Studio を一枚の準備シートへ整える**　— Eveで見つけた支援の上限額、立替や手数料、期限を一度に見せる。制度ごとに用意した問い合わせ文は一度でコピーでき、会話の題名も資料名も入らない。 期限の保存、見送りの取り消し、翌日の再表示にも対応。　〔コードあり: `components/eve-support-studio.tsx, components/eve-support-print.tsx, lib/eve-support-actions.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1529)<br>
│<br>
● 2027-01-01　**中国語圏向けの固定題材見本入口**　— 仕事メモと小さなゲームを固定キーで見せ、条件を変えた依頼文をコピーまたは本人確認後に通常のEve入力欄へ渡す。送信・実行・個人入力のURL化はしない。　〔コードあり（既定の画面ではない）: `app/eve/try/page.tsx, components/eve-public-try.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L17)<br>
│<br>
● 2027-01-01　**Eveの11項目を端末内で個別に実行する**　— 実行IDと結果を保存し、未確認と実測を分ける。端末内の試験版。　〔コードあり（設定で閉じている）: `toolkits/eve-eleven/agents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L21)<br>
│<br>
● 2027-01-01　**Support Studio を既存の EVE メニューに統合**　— 許可した記録だけで支援候補を見つけ、候補の変化だけを文言の背後と右上の花の細い外周に弱い多色の光で示す。暗い表示・明るい表示の両方で使い、独立検索、赤、件数の煽り、個人の支払い・状態編集・外部接続は対象外。　〔コードあり（途中）: `components/eve-support-studio.tsx, components/noah-shell.tsx, lib/eve-support.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L24)<br>
│<br>
● 2027-01-01　**Eveで配信先向けにビルドし、修正して再テストする**　— 接続したPCで新規ゲームをビルドし、生成物と動作を検査する。診断に応じて最大2回修正し、再試行の結果と未確認範囲を表示する。　〔コードあり: `scripts/eve-game/core.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L23)<br>

## 2026-12

● 2026-12-31 20:26　**新しい設計と文章の抜き出しを端末内で使い分ける**　— 新②と⑤の一般公開を承認。通常の相談では両方を外し、設計と抜き出しでは各1本だけを使う。　〔コードあり: `lib/eve-in-browser.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L26)<br>
│<br>
● 2026-12-31 15:43　**Eve の通常相談の見出しを「what do u want」に変更**　— 小文字で疑問符を付けない。日本語の案内と、音声入力中・Agent 作成時の見出しは維持する。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L29)<br>
│<br>
● 2026-12-31 14:41　**Eve の右上を花のボタン1つに統合**　— 花から横ナビを開き、アカウントで写真、利用状況、設定と言語を確認する。残量の円は花に重ねる。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
● 2026-12-31 14:22　**Eve に Telegram の個人チャットからも相談する**　— Webの本人が個人DMを確認し、資料2件の比較、条件変更、下書きまで続ける。外部には送らない。　〔コードあり（設定で閉じている）: `lib/eve-telegram.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L30)<br>
│<br>
✕ 2026-12-31 13:20　**Eve のヘッダーの花を元のオレンジの1つに統一**　— 花でメインメニューを開く。アカウントは写真か相棒を保ち、未設定のときは人物の印にする。　〔置き換え済み: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
◐ 2026-12-31　**能力ごとに Noah の Agent 案と Eve の si 案を比較**　— 両案を独立に分析し、同じ成果と合格条件で判断理由を記録する。　〔設計書だけ: `codex/tasks/425-noah-eve-placement.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L33)<br>
│<br>
● 2026-12-31　**Eveのゲーム制作を配信先から始める**　— 配信先6種とゲーム4種に対応。Eveが設計・ルール・テストごとにモデルを選び、生成したブラウザ版でクリアと再開を確かめて開発用ZIPを渡す。　〔コードあり: `components/eve-game.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L25)<br>
│<br>
● 2026-12-31　**Eve の相談画面を中央の1列に戻す**　— 新しい相談や最近の会話を「履歴と設定」にまとめ、音声入力・料金比較・SNS・共有・Agent 作成を保つ。　〔コードあり（使える）: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)<br>
│<br>
● 2026-12-31　**採用した130件を既存の仕事と相談で共用**　— 保留と見送りを除いた65スキルと65の道具の用途を、既存の検索・準備・文章処理・設計で参照する。　〔コードあり（使える）: `lib/eve-skill-fit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L27)<br>
│<br>
● 2026-12-31　**Eve の相談を開いた時に指定したモデルに再接続**　— 登録した本人が有効にしたブラウザでのみ再接続する。送信前に内容を確認し、接続できない時もクラウドへ自動で切り替えない。　〔コードあり: `components/eve-pc.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L28)<br>
│<br>
● 2026-12-31　**許可した版だけを端末内で自動選択**　— 本人が許可した端末内の無検閲モデルだけを仕事ごとに使う。学習には別の同意が必要。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L34)<br>
│<br>
◐ 2026-12-31　**設計用・抜き出し用の新しい部品は検証を継続**　— 採点と端末での動作を確認する。新しい学習済み部品は非公開。　〔設計書だけ: `docs/services/eve-design-rulebook.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L35)<br>
│<br>
◐ 2026-12-29 16:26　**既存の Eve 画面で端末内モデルを準備**　— 端末内の Eve は既存画面のスイッチから裏でモデルを受け取り、同じ入力欄で使う。　〔設計書だけ: `codex/tasks/422-eve-in-page-local.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L41)<br>
│<br>
● 2026-12-29 13:26　**切り替えを、全部ローカルの無検閲モデルで、オフラインでもする**　— 役割表 unfiltered と資料のフォルダのコードあり。会話の画面・Windows の起動・受け入れは作業票 424。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L54)<br>
│<br>
● 2026-12-29 12:37　**エヴァの携帯のモデルは、土台も先生も全部無検閲にする**　— 無検閲で作った成果を学習に入れない決まり（C7）を廃止。役割表で、無検閲のモデルを名前で選べる。　〔コードあり: `lib/eve-learning-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L55)<br>
│<br>
◐ 2026-12-29 10:34　**エヴァを iPhone 8 の中だけで動かす**　— 0.8B のモデルが文ごとに札を付け、設計書はコードが組み立てる。実機は未測定。　〔設計書だけ: `codex/tasks/423-eve-phone-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L56)<br>
│<br>
● 2026-12-29 09:06　**avoado.si の総称は Eve**　— エヴァを開くと相談画面を表示する。Noah は Agent 一覧の副画面として残す。　〔コードあり（使える）: `app/web-app-manifests.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L58)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L64)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
◐ 2026-12-29 03:19　**Eve の読みは「エヴァ」。つづりは Eve のまま**　— 声の合図への追加は作業票 418 の段 2。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L66)<br>
│<br>
◐ 2026-12-29　**iPhone 8 以降の Safari を対応目標に**　— 端末内 Eve の Safari での対応目標は iPhone 8 以降の全機種。　〔設計書だけ: `codex/tasks/422-eve-in-page-local.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)<br>
│<br>
● 2026-12-29　**ブラウザーで許可した候補を通常の相談で自動選択**　— 仕事の種類に合わせて連携済みの相手に今回の文だけを送る。別の相手に自動再送しない。　〔コードあり（設定で閉じている）: `lib/eve-browser-session.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L51)<br>
│<br>
● 2026-12-29　**独立ページ17件を既存画面で使えるようにする**　— ガイド・規約・コミュニティ・設定・集計・管理プレビューを既存画面にまとめ、通信が切れたときの案内はブラウザーで表示する。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L52)<br>
│<br>
● 2026-12-29　**Eve の相談からクラウドで仕事を頼む**　— 公開料金の根拠と前回との差を確認し、結果を本人の Work に保存する。専用ブラウザと Linux は別配備。　〔コードあり（設定で閉じている）: `lib/eve-work-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L40)<br>
│<br>
● 2026-12-29　**以前の入口からも Eve を先に開く**　— 行き先を指定せずに /、/os、/noah を開くと Eve の相談から始まる。上部と棚の「Agent一覧」で Noah を開く。　〔コードあり: `lib/os-entry.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L50)<br>
│<br>
● 2026-12-29　**相談欄から共有とSNSの操作を開く**　— 会話を含まないリンクを共有。SNS用の小窓から自分のAgentと投稿の下書きへ進む。　〔コードあり（使える）: `components/eve-social-actions.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1528)<br>
│<br>
● 2026-12-29　**ログイン済みの LLM を鍵の再登録なしで選ぶ**　— 端末の対話式の単発工程は Codex と Claude のログインを確認する。Web の手順づくりでは接続済みの相手を直接選べる。外部送信の許可は別に確認する。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L61)<br>
│<br>
✕ 2026-12-29　**アボカドロゴから主要画面へ**　— Eve画面右上のアボカドロゴから全画面メニューを開き、主要画面へ移動する。移動後はEveへ戻れる。　〔置き換え済み: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L46)<br>
│<br>
● 2026-12-29　**ホーム画面からEveに話す**　— 通常アイコンとは別の正方形ウィジェットから音声入力する。ダークモードは黒背景。　〔コードあり〕　[出どころ](../structure/07-decisions-from-minutes.md#L48)<br>
│<br>
● 2026-12-29　**エヴァのロゴを全て小文字の「ėṿė」に変更**　— 相談画面の左上と一覧から戻るリンクで、左右の e に上の点、中央の v に下の点を付ける。読みは「エヴァ」。　〔コードあり: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L60)<br>
│<br>
● 2026-12-29　**PR563でLoRAを片方ずつ使いSafari確認を準備**　— 共通土台の2本のLoRAは依頼ごとに片方のみ適用。抜き出し受領前は同じ重みで切り替えとメモリを試す。CodexはGPU・学習・Dドライブの変更を行わず公開とマージは本人指示待ち。　〔コードあり: `codex/tasks/422-eve-in-page-local.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)<br>
│<br>
◐ 2026-12-29　**端末内 Eve のスイッチを全員に表示**　— 端末内 Eve のスイッチは全員に表示する。　〔設計書だけ: `codex/tasks/422-eve-in-page-local.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L42)<br>
│<br>
◐ 2026-12-29　**Eve の設計用 LoRA をサイトに掲載**　— Eve の設計用 LoRA をサイトに掲載してよい。　〔設計書だけ: `codex/tasks/422-eve-in-page-local.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L43)<br>
│<br>
● 2026-12-29　**Eve の音声入力で文脈に合う言葉を選ぶ**　— 6言語の書き取りに対応。端末内の Whisper と、前後の文から修正候補を選ぶ Qwen3 を個別に使える。　〔コードあり: `lib/eve-dictation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L62)<br>
│<br>
● 2026-12-29　**Eve の追加学習を止め、公開モデルを端末内で先に測る**　— 英語・中国語の公開モデルを Eve 本体に組み込み、ホストの候補選択から AMC の文章工程、Jev の検査まで接続する。デスクトップの実ブラウザで設計・生成を実行したが、中国語の条件漏れと同じモデルの誤った合格を観測。モデルの意味の評価が肯定でも要確認とする。iPhone 13 mini を先に実機検証し、iPhone 8 は軽量化の目標。追加学習は停止中。本番・実機合格は未確認。　〔コードあり（途中）: `components/eve-local-workbench.tsx, tests/eve-on-device-integration.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L59)<br>
│<br>
● 2026-12-29　**アボカドロゴから横ナビを出しKに切り替える**　— ポインターを重ねると主要画面の横ナビが滑り出て、ロゴがKに切り替わる。スマホではタップで開く。　〔コードあり（途中）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L47)<br>
│<br>
✕ 2026-12-29　**Eve 通常相談の見出しを What do you want? に戻す**　— 日本語設定でも通常相談の見出しを同じ英語表記にし、Agent 作成モードの見出しは維持する。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L45)<br>
│<br>
✕ 2026-12-29　**エヴァのロゴを「Ėṿė」に決定**　— 相談画面と Noah から戻るリンクでは 3 文字に 1 点ずつ付いた「Ėṿė」を使う。読みは「エヴァ」、名称は Eve。　〔置き換え済み: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L63)<br>
│<br>
● 2026-12-29　**機能ごとにページを増やさず既存画面で使う**　— 指定の8ページを廃止。作成、用例、資料検索、外部Agentの詳細を関連する操作のそばに収める。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L57)<br>
│<br>
● 2026-12-29　**行ごとの成果検査と受領済み条件の再利用**　— 複合条件を同じ出力行で照合し、古い依頼IDの回答と変更済みの再利用元を止める。受領済み条件を次回へ戻し、本人が編集して使う。　〔コードあり: `lib/noah-package-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L49)<br>
│<br>
● 2026-12-28 01:32　**Eve の糸が、たまごになってキャラが出る**　— 待つ・考える・組む で形が変わり、試験に通った時だけ、たまごから Agent の姿が出る。　〔コードあり: `components/eve-thread.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L70)<br>
│<br>
● 2026-12-28 01:32　**Eve の 2 択は「ふつうに相談」と「Agentを作る」**　— 質問や調べ物にはその場で答え、作る方を選んだ時だけ Agent を設計する。　〔コードあり: `components/eve-ask-choice.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L69)<br>
│<br>
● 2026-12-28 01:29　**Mac の Eve は、Agentモードが入なら設計、切なら Codex へ相談**　— 切の時は毎回の確認の窓を出さない。本人の情報・1日の上限・決まりのファイルの時だけ確かめる。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L73)<br>
│<br>
◐ 2026-12-27　**承認したインストーラーを Eve が自動で取得する設計**　— 専用の Tool が取得・照合・保存をまとめて進める。手元に同じ物があれば再取得せず、転送と導入は別に扱う。実行は未接続。　〔設計書だけ: `codex/tasks/408-eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L88)<br>
│<br>
◐ 2026-12-27　**Eve の同じ仕事で、工程ごとにモデルを選ぶ**　— GPT・Claude は本人が接続して選んだ工程に限る。無検閲を含む端末内モデルも本人が事前に指定し、拒否を理由に自動で転送しない。　〔設計書だけ: `docs/services/eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L87)<br>
│<br>
● 2026-12-27　**Sky300 の利用条件を参照し、根拠と再確認が必要な候補を分ける**　— 調査台帳から3件まで。実行は含めない。 本人が自分のクラウド Agent に検索を明示した場合だけ条件を添える。90日を超えた確認に再確認を促す。通常の依頼文で明示した場合も対象。本番配備と実モデルでの回答は未確認。　〔コードあり（途中）: `lib/sky300-find.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L85)　（主な分野: 取り入れた外の仕組み）<br>
│<br>
◐ 2026-12-27　**辞書の未実装案を検討し、1,000 人の同時利用と本番を確認する**　— 受付、再操作、本人の成果と実際の配備を別に測る。　〔設計書だけ: `codex/tasks/407-noah-eve-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L89)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L84)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L90)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-25 17:25　**mii に話した頼みを、近くの Mac の Eve が分担して進める**　— USB でつないだ Mac が受け取る。採用は本体の Enter。外へ送る担当がある計画は、本体から採用しない。　〔設計書だけ: `codex/tasks/383-mii-request-to-mac-team.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L98)　（主な分野: mii・RockstarOS）<br>
│<br>
◐ 2026-12-25 17:25　**登録の決めは変えない**　— 同じ日の 14:53 の決め（登録の役が進める。本人確認の撮影・CAPTCHA・本人だけの売り場は本人）のまま。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L96)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 17:25　**調べ物で読む場所は、同じ運営者の場所から、本人が選んで足す**　— 条件は 5 つ。ウィキメディアの 3 つを、決まりのファイルに書いた時だけ読む。既定は変えない。法令・論文・補助金は確かめてから（作業票 385）。　〔コードあり: `lib/eve-search-places.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L95)<br>
│<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L92)<br>
│<br>
● 2026-12-25 17:25　**Codex へ送る回数と量の上限、返事が無かった後の休み**　— 確認なしは 1 日 20 回、送る量は 1 日 200,000 字、返事が無かった後は 10 分休む。本人の情報らしい文字がある時は窓で確認。値は Claude の決め。　〔コードあり: `scripts/eve-rules.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L93)<br>
│<br>
◐ 2026-12-25 17:25　**設計の席の軽さは、比べる道具の結果で決める**　— 作業票 362 の道具で、同じ目標を役割表ごとに設計させて比べる。　〔設計書だけ: `codex/tasks/362-eve-design-seat-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L99)<br>
│<br>
● 2026-12-25 17:25　**端末の中だけで終わる計画でも、採用を自動にしない**　— 設計と採用を分ける決めのまま。書き直しの計画も、採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L97)<br>
│<br>
● 2026-12-25 17:25　**Codex が戻ったら、端末で続けた担当だけを書き直す**　— 続けた担当と、その後ろの担当だけを、新しい下書きで書き直す。前の成果は変えない。採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L94)<br>
│<br>
● 2026-12-25 15:50　**Mac の画面から、設計書を担当に分けて AMC へ渡す**　— 分ける → 分担の表 → 採用 → 進み具合 → 成果。発案。Codex 向けの作業票。　〔コードあり: `scripts/eve-mac-team.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L179)<br>
│<br>
✕ 2026-12-25 15:50　**絵を作る仕事を任せるモデルは未定**　— 同じ日の 17:25 の答えで置き換わった（2026-12-25-eve-2facd4）。絵の仕事は足した。本物の Mac の絵のモデルは作業票 384。　〔置き換え済み: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L180)<br>
│<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L181)<br>
│<br>
● 2026-12-25 15:50　**Eve は端末の中で設計し、仕事の種類ごとに渡す**　— 設計書に書くのは担当ごとの仕事の種類まで。外のモデルへは文章だけを渡すので、承認の画面は出ない。今ある作りの確かめ。役割表を自動の振り分けより先にするのは Claude の案。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L178)<br>
│<br>
● 2026-12-25 15:50　**外のモデルを使えない時は、送らずに端末で続ける**　— ネットにつながっていない・ログインを確かめられない・本人の確認が無い時。何も送っていない時だけ。断られた工程は回さない。本物の Mac では未確認（作業票 379）。　〔コードあり: `lib/eve-handoff.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L177)<br>
│<br>
● 2026-12-25 15:50　**決まりを 1 つのファイル（EVE.md）に書く**　— 役割表、Mac の「Codexに渡す」の確認の要否と 1 日の上限、止まった時に続けるか。読むのはプログラム。置くのは本人。手の許可は書けない（委任状が持つ）。　〔コードあり: `lib/eve-rules.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L176)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L183)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-25 14:53　**稼ぐ入口を、会話からボタンに変える**　— 最初の 1 回だけ紙に同意し、2 回目からは 1 つ押す形（形は Claude の案）。聞かずに応募まで送れる売り場は、今の表に 0。紙の読み取りは実装。開始・送信と本番公開は未実施。設定は閉じたまま。　〔コードあり（途中）: `lib/eve-earn-button.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L185)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L184)<br>
│<br>
◐ 2026-12-25 14:53　**本人の端末で動くモデルを、役割表の「手元の席」に座らせる**　— つなぐ先は 127.0.0.1 だけ。無検閲の席は、本人の同意が要る。Mac に入れてある物を、通常版と比べる。　〔設計書だけ: `codex/tasks/366-eve-local-seat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L188)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L182)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲でも止める物の既定案は 5 つ**　— 子どもを性的に扱う内容は外せない。検査が動かない時は、無検閲のモデルも動かさない。決めるのは本人。　〔設計書だけ: `codex/tasks/367-unfiltered-stop-check.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L189)　（主な分野: 安全・法律・規約）<br>
│<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L192)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 13:38　**設計の席を無検閲にするかは、比べてから決める**　— 同じ目標を役割表ごとに設計させ、機械の検査と、作者を隠した人の採点で比べる。　〔コードあり: `scripts/eve-design-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L191)<br>
│<br>
◐ 2026-12-25 13:38　**会社の18の役を、席・コード・Jev・本人に分ける**　— モデルに持たせるのは、考える・書く・案を出す事だけ。起きる・数える・売り場の決まり・合否・お金は持たせない。表は Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/eve-company-roles-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L190)<br>
│<br>
◐ 2026-12-25 13:38　**会社の目標の設計を、18の役から選ぶ形にする**　— 役ごとの席は表が決める。設計の席は、モデルに持たせる役の中から選ぶ。作業票 362 の結果の後。　〔設計書だけ: `codex/tasks/364-eve-company-seats.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
● 2026-12-25 06:23　**応募の採点（案を複数作り、作者を隠して選ぶ）**　— Dove のサーバーの流れにつないだ（作業票 361）。採点者の点は仮説で、証拠は返事と採用の数。割れた時は本人が選ぶ。設定は閉じたまま、本物のモデルではまだ動かしていない。　〔コードあり（設定で閉じている）: `lib/noah-proposal-scoring-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L213)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**ほかの人の端末に計算を頼む芯**　— 閉じた芯と偽の相手の試験だけ。設定 EVE\_PEER\_COMPUTE は閉。先に端末の LLM の測定が要る。　〔コードあり（設定で閉じている）: `lib/eve-peer-compute.ts`〕　[出どころ](../../CHANGELOG.md#L226)　（主な分野: みんなの計算・端末の LLM）<br>
│<br>
● 2026-12-25　**携帯やMacを操作しない間も案件の処理を進める**　— 権限と確認がそろった工程だけ自動で進め、ほかの案件を止めない。無人の実取引は接続と検収を待つ。　〔コードあり（途中）: `scripts/eve-revenue-unattended.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L217)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**Macの電源を切った時の応募から入金確認まで**　— 本人が選んだクラウド取引で、売り場の許可、仮払い、独立検収、購入者の受領と銀行の着金を別々に照合する。実取引は専用接続の登録待ち。　〔コードあり（途中）: `codex/tasks/318-eve-monthly-orders.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1525)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**新着がある時だけ次の仕事を作る**　— 進行中・完了・提案済みの仕事を除き、文章の生成が要る時だけLLMを呼ぶ。　〔コードあり: `lib/eve-next-work.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1523)<br>
│<br>
● 2026-12-25　**端末のモデルの取り込みを、続きから再開・照合する**　— 一部。本物のモデルと実機では未測定。本番にはつないでいない。　〔コードあり: `lib/noah-model-fetch.mjs`〕　[出どころ](../../CHANGELOG.md#L226)<br>
│<br>
● 2026-12-25　**Agentモードで設計する**　— 目的から渡す物、手順、成果と合格条件をまとめる。Macでの端末内設計は同意済みのモデルを選ぶ。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L222)<br>
│<br>
● 2026-12-25　**通信が無い間に、外へ送る物をためる箱**　— 一部。芯と画面の 1 行だけ。実際の送信にはつないでいない。　〔コードあり: `lib/eve-offline-outbox.ts`〕　[出どころ](../../CHANGELOG.md#L226)<br>
│<br>
● 2026-12-25　**MacのEveでAgentを設計し、別のLLMに渡す**　— 端末内で設計し、本人が修正した設計書と合格条件をそのまま引き継ぐ。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1526)<br>
│<br>
● 2026-12-25　**次の仕事を作るAgent**　— 新着と前回の成果から、重複しない仕事を提案する設計例をホームから開く。　〔コードあり: `lib/noah-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L221)<br>
│<br>
● 2026-12-25　**Eve の相談で作った文に、渡した資料の出どころを付ける**　— 初めに付けた形を見せ、外してから出せる。仕事の成果の頁には、つないでいない。　〔コードあり: `lib/eve-sourced-draft.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L147)<br>
│<br>
● 2026-12-25　**設計をQwenへ引き継ぐ**　— Macの設計で許可済みのCodex・Claudeが無応答なら端末内に一度引き継ぐ。Webでは本人が設計だけ切り替える。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L220)<br>
│<br>
● 2026-12-25　**Eve が作った Agent の成績を、Jev が判定できた 1 回だけ残す**　— 仮の決め。成績と名義に 1 行ずつ。設定 EVE\_BUILD\_RESULTS は閉。本番の表は未適用。　〔コードあり（設定で閉じている）: `lib/eve-build-results.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L146)<br>
│<br>
◐ 2026-12-25　**「まず Eve で作る」は、急ぎの修理と Eve 自身の直しを除く**　— 仮の決め。　〔設計書だけ: `docs/services/agent-engineering-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L163)<br>
│<br>
● 2026-12-25　**合う Agent が無い負は、Eve が作って届ける**　— コードはある。設定 EVE\_NEED\_BUILDER は閉。本番の表は未適用。確かめた型は 2 人目から使う。本物のクラウドでは未確認。　〔コードあり（設定で閉じている）: `lib/eve-need-builder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L140)<br>
│<br>
● 2026-12-25　**Sky300でサービスの利用条件を比べる**　— 300件の調査台帳から最大3件をEveに渡す。PC用のSky MCP接続で24件のデータや仕様を使う。 確かめられていない行を呼べない守りと試験がある。未確認の 154 件は残る。クラウド側の検索は、まだ無い。 12月27日にクラウド用の照会を追加（2026-12-27-external-9cf352）。本番での照会は未確認。　〔コードあり（途中）: `toolkits/sky-mcp-connector/sky300/tools.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L218)　（主な分野: 取り入れた外の仕組み）<br>
│<br>
● 2026-12-25　**端末の Eve で、続けて仕事を作る Agent を設計して引き継ぐ**　— 設計と成果の不足から次の一件を選ぶ。テスト例が必要な時だけ端末の LLM を使う。　〔コードあり（途中）: `scripts/eve-progress.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1527)<br>
│<br>
● 2026-12-24 15:09　**Dove を先に作る（応募は本人の Mac から 1 件ずつ）**　— 募集を読む → 門 → 暗号の箱 → 本人の Mac が 1 回だけ送る → 結果を Agent へ。設定は閉じたまま。　〔コードあり（設定で閉じている）: `docs/services/noah-dove.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L228)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-24 13:17　**Web版のEveで仕事ごとにモデルを選ぶ**　— 役割表で、設計・手順づくり・実行のモデルを別々に選ぶ。Qwen 3.8 27Bは本人が選んだ時だけ使う。　〔コードあり: `components/eve-role-table.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L225)<br>
│<br>
● 2026-12-24 02:11　**役割表で使うのはQwenとほかのモデル**　— 役割分担の仕組みだけを入れ、Claudeは割り当てない。端末に入れたモデルを仕事の種類ごとに選ぶ。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L239)<br>
│<br>
● 2026-12-23 23:33　**役割表で頭脳を切り替える**　— 設計・コード・文章・検索・雑用を、本人が選ぶ役割表で別々のモデルに任せる。断られた工程は別のモデルへ回さない。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L240)<br>
│<br>
● 2026-12-22 17:05　**iPhoneで声をかけてDJIマイクの録音を始める・終える**　— 選んだ入力で日本語の合図を待ち、録音と認識できた文字をアプリ内に保存する。DJI実機は未確認。　〔コードあり: `toolkits/eve-voice-ios/App/Recorder.swift`〕　[出どころ](../structure/07-decisions-from-minutes.md#L244)<br>
│<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L241)<br>
│<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L251)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L249)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-21　**実利益からAgentの提案と制作手順を選ぶ**　— 同条件の案件で着金と確定直接費、失注を比較し、新規の仕事だけに反映する。根拠の撤回と赤字で標準版に戻す。　〔コードあり: `scripts/eve-revenue-feedback.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L245)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L247)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-19 16:29　**目標から分担を設計し、制作工程ごとにモデルを選ぶ**　— 端末内の候補を調べ、設計・抽出・提案などの工程ごとにモデルと選択理由を計画に残す。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L252)<br>
│<br>
● 2026-12-19 16:23　**Eve言語で子Agentを作って成果を渡す**　— 同じスキームから別の目標を持つ担当を作れるようにする。確認済みの仕事を保って、不足した担当だけに修正を求める。　〔コードあり: `lib/eve-team.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L253)<br>
│<br>
● 2026-12-19 16:10　**Eve言語とAMCを接続する**　— AMCが表の全行を照合し、残りの試行枠で差し戻す。停止後は結果を照合して同じ依頼を再開する。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L254)<br>
│<br>
● 2026-12-19 16:09　**日本語の指示から端末内でAgentを設計する**　— 本人が準備したモデルを設計時と実行時に選び、Eve言語の案を確認してから表を照合する。　〔コードあり: `scripts/eve-language-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L255)<br>
│<br>
● 2026-12-19 15:54　**Agentエンジニアリングに特化したEve言語を作る**　— 必要な項目と担当を宣言し、根拠と異なる回答を除いて上限内で手順を組み直す。構造化した資料で試作する。　〔コードあり: `lib/eve-language.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L256)<br>
│<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L212)<br>
│<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L198)<br>
│<br>
● 2026-12-19　**Eveの相談で決めた設計をMacで試す**　— 最新の設計と例題で回答を比較し、全例の語句条件に合うモデルがあれば本人用ZIPを作る。登録と検収は別に行う。　〔コードあり: `scripts/eve-conversation-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L257)<br>
│<br>
● 2026-12-18　**登録Agentとオフラインでの開発**　— 本人が許可した項目で、この Mac だけで作者登録や外部向けの下書きを準備。開発Agentは状態だけを受け取る。　〔コードあり: `scripts/noah-registration-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L261)<br>
│<br>
● 2026-12-18　**操作ごとに推論先を選ぶ**　— Mac の制作担当が許可、工程、モデルの版と利用可否から推論先を選ぶ。　〔コードあり: `lib/eve-operation-model.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L270)<br>
│<br>
◐ 2026-12-18　**Noah に統合した Sky の範囲を明記する**　— Eve・Noah の入口と、内部の接続・依頼・保存・検査を区別する。画面が一つでも許可は引き継がない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L268)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◐ 2026-12-15　**Eve の作成画面を三つの案で比較する**　— 計器・遺伝子・一点集中の見本 3 つを 1 枚に並べ、本人が 1 つ選ぶ。選ぶまで、製品の型・トラ・見出しは変えない。　〔設計書だけ: `codex/tasks/371-eve-create-screen.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L205)<br>
│<br>
● 2026-12-14 03:52　**仕事を取ってくる Agent を完全自動にする（Dove）**　— 外へ出す操作は手だけ。門 8 条件。自動が初期値。指示書 160 の問い 5 は閉じる。作業票 293・294・296。　〔コードあり（設定で閉じている）: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L303)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14 03:52　**Eve が、手を持つ Agent を作れるようにする**　— 返事の最後の use: を、AMC が門に通して実行。結果は出来事で戻る。作業票 293・296。 コード・表・画面・試験がある。設定は閉じている。本番の表 0094・0095 は、作業票 328 の照合待ち。　〔コードあり（設定で閉じている）: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L305)<br>
│<br>
● 2026-12-14 03:52　**会社は、まず Eve で作る。Eve の精度を 4 つの数で出す**　— 作れなかった時は「Eve の穴」を記録。作業票 295。 精度の表と決まりは main にある（PR #368）。設定 EVE\_BUILD\_RECORD は閉。　〔コードあり（設定で閉じている）: `lib/eve-build-record.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L305)<br>
│<br>
● 2026-12-14　**登録情報 Agent で、仕事の発見・Agent の生成・実行・改善を繰り返す**　— 本人が止めるまで繰り返す。作業票 275 の続き。　〔コードあり: `scripts/eve-revenue-loop.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L289)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L286)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14　**タイムラインのLLMタブへ直接移動**　— すべての右にLLMを追加し、Eveから候補一覧の先頭へ移動する。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L309)<br>
│<br>
● 2026-12-14　**LLMの重複一覧を外す**　— カードで接続を確認し、利用可能なモデルはLLMタブを押して選ぶ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L288)<br>
│<br>
● 2026-12-14　**LLMタイムラインからBuildへ戻る**　— モデルを繋ぐで候補を開き、選んだモデルを元の相談・設計案に引き継ぐ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L312)<br>
│<br>
● 2026-12-13 18:54　**Eve の姿: 朱色の糸であやとりをして Agent を組む人**　— 「あとeveのキャラ考えて」。11-25 の「金と銀の間ぐらいの髪色で、女の子」を土台にした Claude の案。 仮の決めとして使っている。製品の絵はドット絵。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L368)<br>
│<br>
○ 2026-12-13 18:54　**Eve の糸の動き: 工程で糸の形が変わり、できた時にたまごからキャラクターが出る**　— Claude の案。本人が Eve の絵を選んだ時だけ、製品に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L368)<br>
│<br>
● 2026-12-13　**入力欄の「＋」からビルド用LLMを選ぶ**　— 選んだモデルは会話の設計案に引き継ぎ、案ごとに変更できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L378)<br>
│<br>
● 2026-12-13　**自分用Agentのビルドにビルド用LLMの例題選定をつなぐ**　— 「開発して」。自分用Agentの通常ビルドに、12月8日に決めたビルド用LLMの例題による選定をつなぐ。　〔コードあり: `lib/eve-build-example.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L376)<br>
│<br>
● 2026-12-11 17:59　**集めたデータを使うのは Eve の中で、開発のため**　— 作る前に困りごとの表を引き、消えた道があれば先に出す。日常利用は無料。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L133)<br>
│<br>
● 2026-12-11 13:35　**集めたデータは、無料で出す**　— 同意した困りごとの記録を、3 人以上（候補）の行にまとめて、無料で見せる。本番の表は未適用。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L132)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◐ 2026-12-11 04:02　**棚の台帳は月ごと1ファイル。自分用Agentの値段等は検収の仕組みまで動かない**　— 棚の30日の数は検収の結果がある件だけ。task 249（Opus）。　〔設計書だけ: `docs/noah/model-shelf-wiring-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L393)<br>
│<br>
● 2026-12-11 04:02　**モデルの棚を、Agentが依頼のたびに使う「つなげるLLM」へつなぐ**　— 設定 EVE\_SHELF\_SELECT は既定で閉。「例題に通った」は10問全部。掲載の契約は入金の記録の番号が要る。ビルド用LLMは変えない。　〔コードあり（設定で閉じている）: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L393)<br>
│<br>
● 2026-12-11 03:41　**広告枠の優先は設定で外せない。出し方の文は変えない**　— 利用者に「優先を使わない」切替は出さない。選んだ理由の「広告枠」1行は残す。　〔コードあり: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L410)<br>
│<br>
✕ 2026-12-11 03:06　**掲載料を払った提供元をEveの自動選択でも優先（初版）**　— 通り・品質と実費が同じ幅の中だけで効かせ、理由に「広告枠」と出す。　〔置き換え済み: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L408)<br>
│<br>
● 2026-12-11 03:06　**専門家を最初に出す工程は抽出・分類・整形の全部**　— 学習の入口は検収に通った記録だけ。設定は全部既定で閉。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり（設定で閉じている）: `lib/eve-step-price.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L408)<br>
│<br>
● 2026-12-11 03:06　**他社LLMの掲載料は月30万・50万・100万円の3段**　— モデルの棚の設計書 0.1 の答え。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり（設定で閉じている）: `lib/eve-model-shelf.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L408)<br>
│<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L134)　（主な分野: Agent の詳細（ディテール））<br>
│<br>
● 2026-12-10　**足りない「役割×分野」のマス(95)だけをEveが作る**　— 作る順は埋まると道が完成する人の多さ。設計図は端末で過去の負に当てて動く時を決める。spec-177。　〔コードあり: `lib/eve-need-replay.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1492)<br>
│<br>
◐ 2026-12-10　**発明案「冷える道（三態と償還）」は提案であり決定ではない**　— 設計に入れるか、返す量、節約の分け方は本人が決める。　〔設計書だけ: `docs/eve-cooling-proposal-20261210.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1494)<br>
│<br>
◐ 2026-12-09　**分野ごとの小さな専門家(LoRA)をEveが振り分ける群れを研究用に試作**　— 自信が低い問いだけ大きいモデルへ。本番にはつながず EVE\_SWARM は閉じたまま。　〔設計書だけ: `docs/eve-swarm-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1490)<br>
│<br>
◌ 2026-12-08　**Eve は「agent の build.ai」。一番合う LLM をつないでビルド**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L372)<br>
│<br>
✕ 2026-12-08　**相談履歴をブラウザー外へ保存するかは未決**　— それまで別端末で相談を続ける機能は作らない。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L418)<br>
│<br>
◐ 2026-12-08　**Eve がどんな端末にもつながる（task 194）**　— 6つの段。LLMは予算内で例題に通る一番小さいモデル。指定があれば勝つ。　〔設計書だけ: `docs/services/eve-any-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L418)<br>
│<br>
○ 2026-12-05　**Eveの相談は「Eve」から開く。旧相談リンクは引き継ぐ**　— Agent管理にある旧相談リンクでは同じ相談をEveに引き継ぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L512)<br>
│<br>
● 2026-12-05　**Eveで自分用Agentを作るとき、成果に合わせLLMを自動選択**　— 相談で決めた成果に合わせてLLMを自動で選び、保存した選定を実行に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L506)<br>
│<br>
● 2026-12-05　**Eveのビルド入口をトラ・音声文章入力・相談例にする**　— 作る・つなぐ・試す・載せるは作成後の導線へ。ビルド用LLMは自動選択が初期値。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L458)<br>
│<br>
● 2026-12-05　**Eve の「学ぶ」の位置に「開発中のAgent」を置く**　— 設計案と登録下書きを一か所で再開。最初の見出しは「what do u want？」。ヘッダーの共通検索は外す。　〔コードあり: `components/noah-eve-development.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L444)<br>
│<br>
○ 2026-12-05　**スマホでEveに相談し、自分用Agentを作って再依頼までつなぐ**　— 成果をNoahで受け取り、同じ版に別の入力で再依頼するまで公開フロントとバックエンドにつなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L545)<br>
│<br>
◐ 2026-12-05　**Noahホームから接続したLLMをEveのビルドで使う**　— 手始めにMac内Ollama接続で準備済みの文章モデルを選定に加える。　〔設計書だけ: `docs/services/noah-agent-upload.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L487)<br>
│<br>
● 2026-12-05　**Noah右上の「Eve」から新しい設計相談を開く**　— トラと入力欄のある画面。保存済みの相談は履歴から再開できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L453)<br>
│<br>
● 2026-12-05　**Agentの内容で自動選定するLLMはEveのビルド用**　— 作るAgentの内容に応じて自動選定するLLMは、EveがAgentをビルドする作業に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L497)<br>
│<br>
● 2026-12-05　**Eveの「設計を読み込む」は文章の貼り付けにも対応**　— 設計案に整理し、入力・成果・手順・合格条件を表示。作成は別の操作。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L483)<br>
│<br>
● 2026-12-04 06:00　**困りごとの口は、確信が高い時だけ自分で選ぶ**　— 部品カードが言葉の半分以上を受け止め、漢字1字でない時だけ。違えば近い部品と「どれも違う」を並べて聞く。　〔コードあり: `lib/eve-pain-intake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L580)<br>
│<br>
● 2026-12-04　**エージェントエンジニアリングの決まり（8項目）**　— スキームは選択器の出力・証拠3種・MVP・新しさ・作者の分を20/70/10に分ける・Eve は次の候補を作ってよい等。　〔コードあり: `lib/eve-agent-ecosystem.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L574)<br>
│<br>
● 2026-12-03　**Agent Engineering を Eve の機能として決めた**　— Agentごとの仕事・入出力・合格条件を設計し、既存LLMから候補を選んで Noah 用の Agent を生成する。　〔コードあり: `lib/eve-agent-engineering.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L584)<br>
│<br>
● 2026-12-02　**既存AgentのURL・コード・ファイルをEveに渡して掲載申請へ**　— 原本保存・検査・リファクタ・差分確認から申請へ。URLだけで相手のコードは変えない。　〔コードあり: `lib/noah-agent-upload.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L592)<br>

## 2026-11

○ 2026-11-29　**Eveの公開工程で無料・有料を選び、審査後の価格・販売管理も同じ工程から**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1473)<br>
│<br>
◐ 2026-11-28　**Eveの核は「Agent ＝ スキーム × 目標」**　— 二要素の意味と組み合わせの成立条件、設計・実行・検収の判定は eve-si.md に記す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1442)<br>
│<br>
◐ 2026-11-28　**Eveで作るAgentは工程に合うモデルを自動選択し、利用者も指定可**　— Noahは収集元・目的・抽出根拠を記録。agent-models-and-data.md に記す。　〔設計書だけ: `docs/noah/agent-models-and-data.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1446)<br>
│<br>
● 2026-11-27　**Eveの開発相談はクラウドで計算し履歴は端末のIndexedDBだけ**　— Work・実行器DOに新しい会話本文を蓄積しない。設計案だけをAgent下書きへ保存できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1429)<br>
│<br>
◐ 2026-11-26　**eve.siの共通ツール・試験環境の負担者は考え中**　— 原資・料率は未決。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L675)<br>
│<br>
● 2026-11-25 15:11　**Eveの最初の1本はA8.net×ブログ×ロリポップ**　— 部品6つはEveが作る。実行役は本人の番で止まる。台帳は公式の頁だけ。　〔コードあり: `scripts/eve-run.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L722)<br>
│<br>
◐ 2026-11-25　**Eveは稼ぐAgentを作る。目的から仕組みを組む**　— 例は「10kg痩せたい」。姿は金と銀の間の髪色の女の子。ナギとナミの案は未決。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L718)<br>
│<br>
● 2026-11-24 19:23　**Eveの最初の1本は運用中のレントラックス。部品はEveが作る**　— 規約を読む等はEveが部品を作り判定。工程は能力research.termsに分ける。　〔コードあり: `lib/eve-part-terms.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L723)<br>
│<br>
● 2026-11-24 13:54　**エージェントエンジニアリングは目的型と収益型の 2 型**　— 2 つの型は本人の決定。コード識別子（smith・noa）と API は変えない。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L736)<br>
│<br>
◐ 2026-11-24 13:54　**見本の仕事を提供元へ 1 回ずつ送ってよい**　— 能力を確かめる見本の仕事を、候補の提供元へ 1 回ずつ送る。呼び直さない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L736)<br>
│<br>
◐ 2026-11-24 13:54　**つなぐ役は Noa から Eve にまとめる**　— 内部の接続の組み立ても Eve が持つ。AMC と Jev は分けたまま。Eve は自分が作った組み合わせを合格にしない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L736)<br>
│<br>
● 2026-11-24　**どう作っても同じ組み合わせファイル eve-combination/1**　— 手書き・自動探索・Eveに話す、のどれでも同じ検査と試運転を通す。　〔コードあり: `app/api/eve/combinations/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L756)<br>
│<br>
◐ 2026-11-24　**エージェントエンジニアリングは Eve と人の両方がやる**　— Eve（自動）と人（Eveを道具に使う）の両方。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L755)<br>
│<br>
✕ 2026-11-24　**内部は Noa が接続を組み立てる（のちに取消）**　— 公開の相談・接続案内をEveにまとめ、内部ではNoa・AMC・Jev。11-24 13:54 の回答で Noa の部分を取り消し。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L753)<br>
│<br>
◐ 2026-11-24　**エージェントエンジニアリングの定義と最初の 1 本**　— 出力を別エージェントの入力につなぎ外部の入金の記録が出る流れ。最初は「金融以外の紹介×登録済みブログ」。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L756)<br>
│<br>
● 2026-11-24　**ストアの Eve は設計相談を無料クラウドで受ける**　— モデルが返した担当と受け渡しを本人のWorkに保存。相談はモデル1回、Agent実行・道具使用は0件。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L747)<br>
│<br>
● 2026-11-24　**作者向け入口を「Agentエンジニアリング」にまとめる**　— Eveを置き、自作・外部接続・動作確認・掲載申請を同じ作業場所から進める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L760)<br>
│<br>
◐ 2026-11-24　**eve.si は Eve と同じ物。名前は Eve の 1 つ**　— 外から見える名前は Eve だけ。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L756)<br>
│<br>
● 2026-11-24　**ストアの入口から Agentエンジニアリング画面へ**　— 同じ作者画面で相談文を入力し、組み合わせの提案を読み、自作・外部接続・試行・掲載を選べる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L753)<br>
│<br>
● 2026-11-24　**Noahストアから Eve に相談し返事を同じ画面で読む**　— 作りたいAgentをEveに相談し、返事を同じ画面で読める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L758)<br>
│<br>
◐ 2026-11-24　**組み合わせは需要の台帳から逆算し見込み利益で並べる**　— 稼ぎ方の型470通りへの当てはめと型に無い発見。見込みの利益＝売れる見込み×単価−実費−手間。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L755)<br>
│<br>
● 2026-11-24　**目的型は用途で、収益型は成果地点で成立**　— 成果承認と実入金を別に記録。Eveは目的または成果地点と条件・確認方法を組み合わせ案に示す。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L745)<br>
│<br>
◐ 2026-11-24　**つなぐ役を Noa から Eve にまとめる（回答 ⑧）**　— 「中のEve→Noa→AMC→Jevは変えない」を上書き。作った組み合わせの合格は Jev が出す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L755)<br>
│<br>
◌ 2026-11-04　**Eve は日々の依頼、Noah は繰り返す担当Agentの作成・変更**　— miiのヨガは設計例で発売順の決定ではない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L914)<br>
│<br>
◌ 2026-11-04　**作者は Eve にビルドを任せ、Noah から自分の端末に追加する**　— 旧「NoahがAgentを構成する」記録より優先。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L908)<br>
│<br>
◌ 2026-11-04　**Noah で探して追加し、Eve で実行。Agent の自作は Noah の操作**　— 成果編集・選択共有までを設計04の主導線に合わせる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L912)<br>
│<br>
◌ 2026-11-02　**NoahでEveを使うAgentを作り、使用量を見えるようにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L920)<br>

## 2026-10

◌ 2026-10-10　**Instagramでbot10個が別商品を宣伝（実は全部自社）**　— 自我を持たせる（クソリプ担当、成人担当）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1123)<br>
│<br>
◌ 2026-10-10　**ジェニファーが最上位、下に3人**　— データ許可はジェニファー。下：プロジェクト管理・データ管理・データ探索。Grok風の仕組みを真似る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1140)<br>
│<br>
◌ 2026-10-07　**一つの作業に専用ボットを作り続けさせる（AMC）**　— AMC＝アボカドマネジメントシステム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1109)<br>

## 2026-09

◌ 2026-09-12　**17人分のAIエージェントを作った（1案件最大4人）**　— プロジェクトごとに分け、「全ライフマネージャー」と表現。トークンが残る限り動作。リサーチはLuna。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1036)<br>
│<br>
◌ 2026-09-08　**Rockstar周りのIDと「17ことっとくBot」**　— Rockstar周りのID（✓）。「17ことっとくBot」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1018)<br>
