# Codex タスク一覧（公開状況の照合 2026-11-26）

1 タスク = 1 ファイル = 1 PR。番号順が推奨順。各ファイルの「やらないこと」は守る。
終わったら CHANGELOG.md 先頭に 1 行、ここに ✅ と PR 番号。

- ✅ [EveのHModeで端末内検査から対処を相談する](../../docs/structure/04-eve-noa-amc-sky.md#eve-hmode)（2027-01-02、[PR #670](https://github.com/iceiceice999/rock/pull/670)）。

- ✅ [Eve 端末の表示を検索し、実行中に使う](../../docs/services/eve-language.md#kit)（2027-01-02、[PR #657](https://github.com/iceiceice999/rock/pull/657)）。

- ✅ [Telegramの端末応答をWebの設定から分離](../../docs/services/eve-telegram.md)（2027-01-02、[実装 3f17d7c0](https://github.com/iceiceice999/rock/commit/3f17d7c0329e90c9321e62879376bc6801a4ef73)）
- ✅ [Eveの仕事メモとゲームの見本を実装](../../docs/products/eve.md)（2027-01-01、[PR #629](https://github.com/iceiceice999/rock/pull/629)、水和時の入力保護は[PR #646](https://github.com/iceiceice999/rock/pull/646)）。見本の表示、依頼文のコピー、通常の入力欄にある下書きの保護。公開版 v481 の `/eve/try` 404 は外側ルーターの未登録が原因と特定し、`avoado.si` と `sky-marketplace.noellesugar1.chatgpt.site` の本番相当ビルドで2つの固定キー、不正キー、未登録パスを確認した。本番再配備前の記録であり、公開反映済みとは扱わない。初期化を遅らせても見本を先に表示し、操作可能になるまで編集・コピー・引き継ぎを止めて入力中のメモを上書きしない保護を対象テストで確認した。本番再検査は未実施。
- ✅ [422 既存Eveでノアに作業を渡すWeb実装](../../toolkits/eve-local-noah/README.md)（2027-01-01、[PR #625](https://github.com/iceiceice999/rock/pull/625)）。B-D実重みと実機の検査は別。
- ✅ [Telegramから本人の端末とみんなの計算を選ぶ](../../docs/services/eve-telegram.md)（2027-01-01、[PR #626](https://github.com/iceiceice999/rock/pull/626)）
- ✅ [Eve ターミナルの宇宙アニメーション](../../docs/services/eve-language.md#space)（2027-01-01、実装 [PR #631](https://github.com/iceiceice999/rock/pull/631)。検証範囲は[作業記録](../../docs/products/recovery/2027-01-01.md#eve-space)）

- [Eveの11エージェント](../../toolkits/eve-eleven/VERIFICATION.md)（2027-01-01、[PR #628](https://github.com/iceiceice999/rock/pull/628)）。実装と個別試験。実機受入は別に記録。
- ✅ [EveのTelegram相談をまとめて送り、枠の確認と回答の再表示を可能にする](../../docs/services/eve-telegram.md)（2027-01-01、[PR #609](https://github.com/iceiceice999/rock/pull/609)）
- [426 Noah と Eve に採用した130件を統合](426-noah-eve-skill-fit.md)（2026-12-31、✅ PR #598）
- ✅ [325 給付検索の案内](325-noah-benefit-finder.md)を本番のルーターに追加（2026-12-31、[PR #597](https://github.com/iceiceice999/rock/pull/597)）
- ✅ [Eve の右上を花1つに統合](421-eve-avocado-navigation.md)、Noah の初期背景検査と[給付検索の案内](325-noah-benefit-finder.md)を修正（2026-12-31、[PR #591](https://github.com/iceiceice999/rock/pull/591)）
- [425 Noah の Agent 案と Eve の si 案を比較](425-noah-eve-placement.md)（2026-12-31、✅ 設計 [PR #589](https://github.com/iceiceice999/rock/pull/589)）
- ✅ [Eve の相談画面を中央の1列に戻し、ヘッダーの花をオレンジ1つに統一](../../docs/structure/04-eve-noa-amc-sky.md#frontend-page-composition)（2026-12-31、[PR #587](https://github.com/iceiceice999/rock/pull/587)）

- [422 いつもの Eve で端末内の相談と設計](422-eve-in-page-local.md)（2026-12-30。✅ Web で試験公開 v455、[PR #581](https://github.com/iceiceice999/rock/pull/581)。iPhone 実機は未確認）
  - 2026-12-31 ✅ 新②と⑤の使い分けと表の実装 1ed32fd8e。配布手順は[作業票422](422-eve-in-page-local.md)に記録。
- [421 Eveのクラウド作業環境と月額比較](421-eve-cloud-work.md)（2026-12-29。月額比較の実装 ✅ [PR #557](https://github.com/iceiceice999/rock/pull/557)。専用ブラウザと隔離Linuxは別配備）
- ✅ [420 Eve の相談を開いた時に指定した PC のモデルに再接続](420-eve-pc.md)（2026-12-31、[PR #595](https://github.com/iceiceice999/rock/pull/595)）
- ✅ [420 エヴァの独立ページ17件を既存画面にまとめる](420-eve-inline-support.md)（2026-12-29。[PR #536](https://github.com/iceiceice999/rock/pull/536)）
- 実装中 [421 Eve の Agent を隔離VMで継続実行し、委任を解除まで有効にする](421-eve-background-approval.md)（2026-12-29。永久委任UI/APIは追加済み。個人Agentから専用VMへの実行配線は未実装・未検証・未配備。先に作業票91）

- 実装中 [424 エヴァを、全部ローカル・全部無検閲・オフラインで使えるようにする](424-eve-offline-unfiltered.md)（2026-12-31。PR #541 の許可範囲を反映。会話の画面・起動・受け入れが残り）
- 実装中 [423 エヴァを、携帯の中だけで動かす（iPhone 8 から）](423-eve-phone-model.md)（2026-12-29。[PR #541](https://github.com/iceiceice999/rock/pull/541)。付録 A〜G を追加、CI待ち。iPhone実機・GPU未確認）
- [419 Eve と Noah の8ページを既存画面にまとめる](419-eve-inline.md)（2026-12-29。[PR #523](https://github.com/iceiceice999/rock/pull/523)）
- 実装中 [421 avoado.si の4ページを廃止し、Eveの相談見出しを戻す](421-avoado-si-page-retirement.md)（2026-12-29。[PR #552](https://github.com/iceiceice999/rock/pull/552)。公開一覧・旧URL・規約本文・設定導線・Pro書き出し案内を整理）
- [421 Eve のアボカドロゴから主要画面を開く](421-eve-avocado-navigation.md)（2026-12-29。[PR #548](https://github.com/iceiceice999/rock/pull/548)）

- ✅ [413 サインインした画面の直し（PR #479）を、本番へ公開する](413-publish-noah-screen-fixes.md)（2026-12-27。Sites v435 を公開し本番検査済み。migration 0 本）
- 設計 [412 稼ぐボタンの残り（同意・始める・止める）と、設定を運営の人だけに開ける形](412-earn-button-start.md)（2026-12-27。束 1・2 は [PR #478](https://github.com/iceiceice999/rock/pull/478)。束 3〜6（紙・始める・止める・画面）は、設計の直しが入るまで止めている。369 の続き。設定は開けない）
- ✅ [414 Eve の相談の進め方を絵の 2 択で選ぶ](414-eve-ask-first-picture-choice.md)（2026-12-27、[PR #480](https://github.com/iceiceice999/rock/pull/480)。Web 版を実装。本番公開は見た目の確認後）
- [413 サインインした画面の直し（PR #479）を、本番へ公開する](413-publish-noah-screen-fixes.md)（2026-12-27。Codex。migration 0 本。[PR #479](https://github.com/iceiceice999/rock/pull/479) が main に入った後に始める）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。ボタンの見直しは[PR #487](https://github.com/iceiceice999/rock/pull/487)、束 4 は未着手。設定は既定で閉）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。設定は既定で閉）
- Codex 待ち [416 最新の main を本番へ出し、できている機能を、運営の本人だけに開ける](416-publish-and-open-for-owner.md)（2026-12-28）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。設定は既定で閉）
- ✅ 実装・全員公開（Sites v436） [418 avoado.si を Eve のチャットから始め、Agent の棚をその下に置く](418-eve-chat-home.md)（2026-12-29。✅ 段 1 の実装 [PR #506](https://github.com/iceiceice999/rock/pull/506)。Eve を主画面、Noah を副画面として往復 [PR #507](https://github.com/iceiceice999/rock/pull/507)。初回の移動とロゴ「Ėṿė」[PR #519](https://github.com/iceiceice999/rock/pull/519)。小文字のロゴ「ėṿė」[PR #527](https://github.com/iceiceice999/rock/pull/527)。総称と起動先を Eve に統一 [PR #522](https://github.com/iceiceice999/rock/pull/522)。本人のスマホ確認と段 3 は別） ✅ 以前の入口からも Eve を先に開く実装 [PR #516](https://github.com/iceiceice999/rock/pull/516)。
- ✅ 実装・全員公開（Sites v436） [418 avoado.si を Eve のチャットから始め、Agent の棚をその下に置く](418-eve-chat-home.md)（2026-12-29。✅ 段 1 の実装 [PR #506](https://github.com/iceiceice999/rock/pull/506)。Eve を主画面、Noah を副画面として往復 [PR #507](https://github.com/iceiceice999/rock/pull/507)。初回の移動とロゴ「Ėṿė」[PR #519](https://github.com/iceiceice999/rock/pull/519)。小文字のロゴ「ėṿė」[PR #527](https://github.com/iceiceice999/rock/pull/527)。総称と起動先を Eve に統一 [PR #522](https://github.com/iceiceice999/rock/pull/522)。ロゴの専用書体 [PR #533](https://github.com/iceiceice999/rock/pull/533)。本人のスマホ確認と段 3 は別）
- Codex 待ち [417 まだ終わっていない物を、全部終わらせる](417-finish-everything-left.md)（2026-12-28。残り全部の順番と、終わりの印）
  - ✅ 415・417の追加分 [番組や記事から商売を考える](../../docs/services/eve-invent.md#media)（[実装 090bd2559](https://github.com/iceiceice999/rock/commit/090bd2559bb4dffa63b79cbf36337f86f5f67c18)。合成の見本と結果まで）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。設定は既定で閉）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。設定は既定で閉）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。設定は既定で閉）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。音声と縦動画は[PR #498](https://github.com/iceiceice999/rock/pull/498)。設定は既定で閉）
- 実装中 [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1 の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。音声と縦動画は[PR #498](https://github.com/iceiceice999/rock/pull/498)。問い合わせ返信は[PR #500](https://github.com/iceiceice999/rock/pull/500)。設定は既定で閉）
- ✅ コード [415 稼ぎ方の設計図を、毎日ひとりでに回す](415-earn-engine-daily-run.md)（束 1〜4 の実装 PR。毎日の運転 [#481](https://github.com/iceiceice999/rock/pull/481)、選択と停止 [#483](https://github.com/iceiceice999/rock/pull/483)、稼ぐボタン [#484](https://github.com/iceiceice999/rock/pull/484)、SNS [#486](https://github.com/iceiceice999/rock/pull/486)、デジタル商品 [#491](https://github.com/iceiceice999/rock/pull/491)、小さな道具 [#493](https://github.com/iceiceice999/rock/pull/493)、応募と納品 [#494](https://github.com/iceiceice999/rock/pull/494)、音声と縦動画 [#498](https://github.com/iceiceice999/rock/pull/498)、問い合わせ返信 [#500](https://github.com/iceiceice999/rock/pull/500)、仕事を作る [#502](https://github.com/iceiceice999/rock/pull/502)。部品がそろった設計図は 273 / 569 通り。未確認の部品は保留。設定は既定で閉。配備・収益なし）
- ✅ [411 最新の main を本番へ公開する](411-publish-main-to-production.md)（2026-12-27、[PR #472](https://github.com/iceiceice999/rock/pull/472)。main `0d917ea9d` を avoado.si の Sites v434 に公開。本番検査と試験用データの後片付けを実施）
- ✅ [410 Noah と Eve の画面の大きさと色を、1 つの決まりにそろえる](410-noah-design-scale.md)（2026-12-27、[PR #471](https://github.com/iceiceice999/rock/pull/471)。同じ日の 15:43 に v434 で公開。夕方に、サインインした画面と本番も測って直した（[PR #479](https://github.com/iceiceice999/rock/pull/479)））
- ✅ [409 Eve の候補の出典、Noah の未受付、年表の利用条件](409-noah-eve-coverage.md)（2026-12-27、[PR #468](https://github.com/iceiceice999/rock/pull/468)。実装と合成試験を提出。継続の定員は維持。本番は未確認）
- ✅ [408 Eve の工程別の担当と承認後の自動取得](408-eve-device-download.md)（2026-12-27、[PR #467](https://github.com/iceiceice999/rock/pull/467)。設計と受入条件まで。実装・実機確認は未着手）。

- ✅ [407 Noah と Eve の受付、型の再利用、継続の検収](407-noah-eve-launch.md)（2026-12-27、[PR #465](https://github.com/iceiceice999/rock/pull/465)。実装・合成試験を提出。全案の実装と本番公開は未了）。

- ✅ [406 Noah と Eve の先例照合、同時接続と継続の復旧](406-noah-eve-precedents.md)（2026-12-26、[PR #457](https://github.com/iceiceice999/rock/pull/457)。実装・合成試験を提出。一般開放は保留）。

- ✅（2026-12-25、PR #441）[386 送りすぎと遅れの守り、Codex が戻った時の書き直し](386-eve-send-guards-and-rewrite.md)。本物の Mac と Codex での確かめは 379。
- 未着手 [385 調べ物で読む場所の第 2 の組（法令・論文・補助金。発案）](385-eve-search-places-second.md)（先に要る物: 381。決まりと口を、本物で確かめてから）
- 未着手 [384 本物の Mac に絵の口を立てて、絵の仕事を一周させる](384-eve-picture-on-mac.md)（先に要る物: 382。Mac の上で動かす。道具と重みを取る）
- 未着手 [383 mii に話した頼みを、近くの Mac の Eve が分担して進める](383-mii-request-to-mac-team.md)（先に要る物: 377。Mac と Cardputer ADV）
- ✅（2026-12-25、PR #441）[382 絵の仕事（指示文は端末のモデル、絵は端末の絵の口）](382-eve-picture-work.md)。偽物の口で試験。本物の絵のモデルでの確かめは 384。
- ✅（2026-12-25、PR #441）[381 調べ物で読む場所を、本人が選べるようにする](381-eve-search-places.md)。同じ運営者の 4 つ。本人の Mac では未確認。
- 一部 [231 SNS の拡張の続き](231-noah-sns-first-step.md)（2026-12-25、枝 `claude/integrate-5b-sns-20261225`）。予約投稿・一斉の返事・札の理由と段・任せ方の 1 つの門のコードと試験。`NOAH_SNS_POSTS` は閉。本番の表（0126）・本物のアカウントでの確かめ・公式の文書での確かめ・審査の申請は、まだ。
- 一部 [234 スマホの共有から Noah へ送る](234-noah-share-in.md)・[271 iPhone の上から呼ぶ](271-noah-in-place-iphone.md)（2026-12-25、枝 `claude/integrate-5-sns-20261225`）。送り直しを 1 件に保つ受け口と、画像と文を渡す拡張のコード（build 未確認）。配る用リンク・実機の確かめ・Xcode の build は、まだ。
- 一部 [262 今日の分](262-noah-clip-menu.md)（2026-12-25、枝 `claude/integrate-5-sns-20261225`）。受け取り箱から自動で入る道と、種類ごとの形を足した。「探してくる」は、外の口を確かめるまで候補を形にする部分だけ。
- 一部 [390 avokado の入口ページ](390-avokado-entrance.md)（2026-12-25、PR #442、枝 `claude/integrate-4-20261225`）。下書きと検査 30 件。手本との照合・README の 33 項目・素材の確かめ・出す事が残る。
- 一部 [201 生まれの記録の台帳](201-noah-genome-ledger.md)（2026-12-25、枝 `claude/integrate-4-20261225`）。台帳・控え・点検と、今いる個体の表の保存まで。設定は閉。姿の画面（200。絵のそろい 204 待ち）・取り込みを通らない入口・本番の写しは未着手。
- 未着手 [405 作者が払う紹介料（層 B。本人の決定待ち。まだ作らない。発案）](405-noah-author-referral-fee.md)（先に要る物: 402・決済の契約・寄港日の払い出し）
- 未着手 [404 インスタ用の縦の絵（フィード 4:5・ストーリーズ 9:16。第 2 段。発案）](404-noah-card-vertical.md)（先に要る物: 400。本人が型を選んだ後）
- 途中 [403 公式の X アカウントで、Agent のカードを知らせる（投稿の型を 1 つ足す。発案）](403-noah-x-agent-card-posts.md)（毎日の下書きは 2026-12-29 に作った。自動の投稿はまだ。先に要る物: 400・363。設定は閉。X のアカウント・鍵・クレジットは本人）
- ✅ コードあり（2026-12-29。設定は閉。公開はまだ） [402 紹介リンク（番号をリンクで運ぶ・登録・数える・PR の表示。発案）](402-noah-referral-link.md)（先に要る物: 400・373。設定は閉）
- ✅ [401 カードの「書いた言葉」](401-noah-card-lines.md)（PR #515。88件に修正案を反映、設定は維持）
- 未着手 [400 Agent のカード（X に貼ると出る絵・タグ・共有の文。発案）](400-noah-agent-card.md)（設定は閉。型は本人が選ぶ。番号は、ほかの PR の 381〜390 と重ならないように 400 から）
- 未着手 [374 名義の代金を「預かってから渡す」に直す](374-akira-title-custody.md)（2026-12-25、PR #435、枝 `claude/integrate-3-20261225`。文書だけ）。第 2 段階を開ける前の作業。決済の会社の契約・だれが預かるかの本人の選択・専門家の答えがそろってから。
- 一部 [376 手放す物: 本人の Mac での受入](376-noah-letting-go-mac-acceptance.md)（2026-12-25、PR #435、枝 `claude/integrate-3-20261225`。番号を 278 から付け直した）。未実施。
- 一部 [375 手放す物を見分けるの完成](375-noah-letting-go-complete.md)（2026-12-25、PR #435、枝 `claude/integrate-3-20261225`。番号を 277 から付け直した）。コードと試験。設定は閉。Mac では未確認。
- 実装中 [371 Agent を作る画面の見た目を、3 つの見本から選んで仕上げる](371-eve-create-screen.md)（2026-12-25、PR #435、枝 `claude/integrate-3-20261225`）。 2026-12-28 に「一点集中」と Eve の絵で作った。残りは作業票の「今」。
- 一部 [373 友だちの紹介のお礼](373-noah-referral-reward.md)（2026-12-25、PR #435、枝 `claude/integrate-split-2`）。コードと試験、migration 0104。設定 `NOAH_REFERRAL` は閉。本番の表は未適用。
- 一部 [372 米国の学生のテスターの募集](372-noah-us-testers.md)（2026-12-25、PR #435、枝 `claude/integrate-split-2`）。文書だけ。求人は出していない。本番で 1 回通す確かめは、まだ。
- 未着手 [379 377 を本物の Mac と Codex で確かめる。利用枠切れの見分けの材料を集める](379-eve-ready-check-on-mac.md)（先に要る物: 377。Mac の上で動かす。確認の窓の 3 回は本人が押す）
- 途中 [378 Mac の Agent モードから、設計書を担当に分けて AMC へ渡す（発案）](378-eve-mac-team.md)（2026-12-28 に実装。残りは、書き直しのボタンと本人の Mac での受入）
- ✅（2026-12-25、PR #436）[377 Eve の決まりのファイル（EVE.md）と、送る前の確かめ](377-eve-rules-and-ready-check.md)。本物の Mac・Codex・確認の窓での確かめは 379。
- ✅（2026-12-25、PR #431）[365 新着モデルの見張り（公式の口だけで候補の表）](365-eve-model-watch.md)。試験 28 件。本物の口で確かめ済み。
- ✅（2026-12-25、PR #433）[370 エンジンの振り分けの実装](370-eve-engine-router.md)。純粋関数と試験 12 件。既存の eve-engine-router.test.mjs も通ったまま。 Web の手順ごとのモデルと理由を一部実装（[PR #451](https://github.com/iceiceice999/rock/pull/451)。棚から選ぶ設定は閉じたまま）。2026-12-29 端末の単発工程でログイン済みの候補を選び、Web の手順づくりで既存の接続を選ぶ（[PR #524](https://github.com/iceiceice999/rock/pull/524)）。
- 一部実装 [369 稼ぐボタン（会話なし・最初の 1 回の同意だけ。発案）](369-eve-earn-button.md)（先に要る物: 293・350・351。紙の確認まで。Dove の保存で停止） 稼ぐ Agent を一部実装（[PR #453](https://github.com/iceiceice999/rock/pull/453)。設定は閉じたまま）。
- 一部実施 [380 本番公開と稼ぐボタン](380-publish-all-and-earn-button-live.md)（文書 PR #440・部分実装 PR #446。束 A は作業票 411（PR #472）で v434 を公開。束 B は手付き Dove の保存と Upwork の公式接続で停止、束 C の 5 設定は未設定）。
- 未着手 [368 携帯で動かす（先に通常版でブラウザを測る。発案）](368-eve-phone-local-model.md)（本人の携帯での実測待ち）
- 未着手 [367 無検閲でも止める物の検査（発案）](367-unfiltered-stop-check.md)（本人の答え待ち）
- 未着手 [366 手元の席（Mac のモデルを席に座らせて比べる。発案）](366-eve-local-seat.md)（先に要る物: 362。本人の Mac と同意待ち）

- 未着手 [364 会社の 18 の役を、役割表の席に対応させる（発案）](364-eve-company-seats.md)（先に要る物: 362 の結果）
- 未着手 [363 広報の手（X の公式の口で、決めた本数だけ投稿する。発案）](363-eve-publicity-x.md)（先に要る物: 231・236。設定は閉。X の鍵とクレジットは本人）
- ✅（2026-12-25、PR #428）[362 設計の席を、役割表どうしで比べる](362-eve-design-seat-trial.md)。試験 15 件。Mac の本物のモデルでの確かめは、まだ。
- ✅（2026-12-25、PR #439）[361 応募の採点を、Dove のサーバーの流れへつなぐ](361-dove-proposal-scoring.md)。試験 25 件。設定は閉。本番の D1・実行器・本物のモデルでの確かめは、まだ。枠が足りない日は応募の前の試作までで止め、次の日に続ける所（W-noah-standing-3 の残り）も、まだ。
- ✅ [360 設計と成果から次の仕事を作る](360-eve-progress.md)（2026-12-25、main直接反映 `071e9291e19`）。Macで提案1件、次の定期実行で新規0件・推論0回を確認。
- ✅ [359 MacのEveでAgentを設計して別のLLMに渡す](359-eve-mac.md)（2026-12-25、main直接反映 `03b3c710236`）。端末で設計・編集・保存を確認。Codexへの送信は模擬検証。
- ✅ [358 仮想素子の未知の応答を測り、記憶と判断を移す](358-material-transfer.md)（2026-12-25、実装 `0a7ab66d2de`）。数値実験と7件のテストを検収。実物への移行は未検証。
- ✅ [357 Sky300の調査台帳とEveの選定Agent](357-sky300.md)（2026-12-25、main直接反映分 `525a412c0a7`）。PC用接続で17操作を確認。クラウドの台帳自動取得は未接続。 操作として呼べない行の守りと試験を追加（2026-12-25、枝 `claude/integrate-3-20261225`）。未確認の 154 件は残り。クラウド側の検索は、まだ無い。
- **2026-12-24 からの順番は [START-HERE](START-HERE-20261223.md) を読む。**
- ✅（2026-12-25、PR #415）[328 分身の土台: 本人の考えを取り込み、新しく保つ（表 7 つ・組・1 日 1 問）](328-noah-bunshin-intake.md)（先に要る物: 345） 取り込みの量と印・モデルの枠を足した（2026-12-25、枝 `claude/integrate-3-20261225`。W-noah-proxy-4・5）。
- ✅（2026-12-25、PR #417）[329 分身に聞く（影の運転。予想だけ書き、答えるのは本人）・「知らない」の試験 40 問](329-noah-bunshin-shadow.md)（先に要る物: 328）
- ✅（2026-12-25、PR #421）[330 分身の画面（操作の設定・実行中・6 つの言葉）](330-noah-bunshin-screen.md)（先に要る物: 329）
- ✅ [331 前に決めた事を、分身が返す・自動で閉じる・鍵を無くした](331-noah-bunshin-decided.md)（[PR #423](https://github.com/iceiceice999/rock/pull/423)）
- ✅ [332 仮の OK と取り消し](332-noah-bunshin-provisional.md)（[PR #426](https://github.com/iceiceice999/rock/pull/426)） 初めから開ける道・取り消しの競り合いの試験を足した（2026-12-25、枝 `claude/integrate-3-20261225`。W-noah-proxy-6・7）。
- ✅（2026-12-24、PR #392）[340 SPIDER / secrets の誤検知（Chrome 拡張の公開鍵）を直す](340-spider-public-extension-key.md)（先に要る物: なし。いちばん先）
- ✅（2026-12-25、最終 PR #375）[341 ぶつからない PR を main に入れる](341-land-clean-prs.md)（先に要る物: 340）
- ✅（2026-12-25、PR #384）[342 PR #384（年表）を入れる](342-land-timeline-384.md)（先に要る物: 341）
- ✅（2026-12-25、PR #370）[343 PR #370（投函口の箱）を入れる](343-land-identity-seal-370.md)（先に要る物: 340）
- ✅（2026-12-25、PR #368）[344 PR #368（Eve の精度の記録）を入れる](344-land-eve-build-record-368.md)（先に要る物: 343）
- ✅（2026-12-25、PR #366）[345 PR #366（速い便）を入れる](345-land-compute-express-366.md)（先に要る物: 344） 足りない時の案内と、eSIM の人だけが押せる形を足した（2026-12-25、枝 `claude/integrate-3-20261225`）。
- ✅（2026-12-25、PR #383）[346 PR #383（話した人を見分ける）を入れる](346-land-who-spoke-383.md)。枝 `claude/integrate-7-20261225` で main に合わせた。実機の 2 人の試験は未確認。
- ✅ [347 PR #353（手放す物。#329 を含む）を入れる](347-land-letting-go-353.md)（[PR #353](https://github.com/iceiceice999/rock/pull/353)。Mac の受入は未実施）
- ✅（2026-12-25、[PR #353](https://github.com/iceiceice999/rock/pull/353)）[348 入れない PR の一覧と理由](348-hold-and-close-list.md)。PR は閉じていない。#343・#357 は本人待ち
- ✅（2026-12-24、PR #395）[350 Dove のサーバー側（決まり・渡す箱・端末の口・Eve の提案）。296 を置き換える](350-noah-dove-server.md)
- ✅（2026-12-24、PR #395）[351 Dove の応募を、本人の Mac が受け取って 1 回だけ送る](351-noah-dove-mac.md)
- ✅（2026-12-25、PR #404）[352 登録した売り場の決まりを読んで印を付ける](352-earn-venue-terms.md)（先に要る物: なし）
- 一部 [353 残りの票 299・301・303・302 の直しと、289 の続き](353-remaining-tickets.md)（先に要る物: 350） 299（PR #418）・303（PR #416）・302（PR #438）は済み。301 は途中の段（PR #449・#461・#466・#469・#470）。289 の続きは確かめていない。
- ✅（2026-12-25、PR #410）[354 録音の控え（発案）](354-voice-minutes.md)（先に要る物: 342）
- ✅ [355 封をした予測（発案）](355-sealed-forecast.md)（[PR #427](https://github.com/iceiceice999/rock/pull/427)。最初の封は本人かClaude）
- ✅（2026-12-25、PR #420）[356 止まっている物の 1 枚（発案）](356-stuck-report.md)（先に要る物: 341）
- ✅ [353 Eveの次の仕事と継続運転](353-eve-next-work.md)（2026-12-25、main直接反映 `9635aef413c`、Sites v432）。Macの自動起動を確認。クラウドの開始には運営本人のサインインが必要。
- ✅ [352 Noahの成果とEveのAgentモード](352-noah-result-timeline.md)（2026-12-25、main 直接反映 `a6b07eef2e5`、Sites v431）。公開後の表示検査に合格。初回表示、電源条件、追加7表の確認状況は作業票に記載。 ホームのランキングと並びを一部実装（[PR #453](https://github.com/iceiceice999/rock/pull/453)。設定は無い。表 0143 は本番に未適用）。
- ✅ [322 Eveの制作室とmii・eSIMの記録照合](322-avokado-adoption.md)（2026-12-22、3e7b78db88e）。端末内で設計、読み上げ、モデル比較と学習を支援。実機は未確認。 「モデル」の表に、上限・期限・カード・確かめた日の列を追加。比較の結果にも同じ列がそろった（2026-12-25、枝 `claude/integrate-split-2`）。
- ✅ [323 12月22日の音声メモの記録](323-noah-memo-20261222-records.md)（PR #390）。決定の記録・年表・索引を更新。
- ✅ [324 Agent 詳細の見本 d「成果」](324-noah-detail-outcome.md)（PR #393）。照合済みの着金を表示。
- ✅ [325 給付の申請もれを探す Agent](325-noah-benefit-finder.md)（PR #401）。9 つの答えを端末内で照合。
- ✅ [326 お年寄り 5 人の試行の道具](326-noah-pilot-seniors.md)（PR #408）。聞き取り・同意・記録と、地域制度の空の表。 紙を、お礼のお金が無い形に直した（2026-12-25、枝 `claude/integrate-3-20261225`）。試しは、まだ。
- ✅ [327 eSIM 実回線の Endorse 実験](327-esim-endorse-live.md)（PR #403）。手順書・道具・空の記録表を用意。実回線は未実施。
- 未着手 [328 Eveの役割表の公開と確認](328-eve-role-table-release.md)。クラウドの実行器とavoado.siの更新、本番とMacで本物のQwenの確認。
- ✅ [321 ChromeのYouTube動画下にMP3ボタンを追加](321-youtube-mp3.md)（2026-12-22、5443b79bf17）。Mac用の補助プログラムを登録。実際のYouTube音声の保存は未確認。
- ✅ [320 iPhone版Eve メモ](320-eve-voice-ios.md)（2026-12-22、2e9c351f924）。声による録音開始・終了を実装。シミュレータ6件と署名なしビルド成功。DJI実機は未確認。
- ✅ [319 実利益をもとにAgentの提案と制作手順を改善](319-eve-profit-feedback.md)（2026-12-21、c1f7f595b3a）。Macの定期検索に反映。実取引の署名元登録待ち。増益は未確認。
- ✅ [318 案件検索とCardputer ADVの月70万円の試算](318-eve-monthly-orders.md)（2026-12-21、b2b5e65039c）。Macの定期検索と実機のUSB受信を確認。単独Wi-Fi、実取引と収益は未確認。 [端末を操作しない運転](318-eve-monthly-orders.md#unattended)を追加（2026-12-25、a10e5e9244f）。署名元と実取引の確認待ち。 [クラウド取引](318-eve-monthly-orders.md#cloud-orders)の照合処理を追加（2026-12-25、afc2f300b94、Sites v433）。売り場と各署名元の本番接続は未確認。
- ✅ [317 Noahの工程再開と検収、Eveの並行処理とiOSの開発用MCP](317-noah-durable-work.md)（2026-12-21、fb0aded4e4c）。受領した成果の再利用まで実装。本番・実機は未確認。 本番の巡回と実機の確かめ（3 つ）は未確認。結果は作業票の「本番での確かめ」に書く（2026-12-25、枝 `claude/integrate-3-20261225`）。
- ✅ [316 Eveの提出直後の中断とNoahへの引き渡し](316-eve-submission-recovery.md)（2026-12-21、2fa83d0fd10）。保存した提出を照合し、担当の再実行と試行の二重計上を防止。端末内で検証。
- ✅ [315 RockstarOSの自社ビルド比較](315-rockstaros-zword.md)（2026-12-21、4e1ad0bf66d）。MacでZwordとSpider・Eveを接続。4組を実測、関連117件成功。全体検証と実機受入は未完了。
- ✅ [314 Agent会社のタイムライン](314-noah-company-timeline.md)（2026-12-21、a4634f62374、3ab6d879ecd、料金設計 fc011d21839）。Agent会社とLLMを七つの目的で探す。活動記録で公開版、本人の依頼、端末から手動で開くEveの成果を確認。
- ✅ [313 AgentエンジニアリングのためのEve言語](313-eve-language.md)（2026-12-19、言語本体 24bea53ded5、設計とAMC接続 53bbb6ebf15）。端末内の実行例と試験結果、残件は作業票を参照。
- ✅ [312 大切な人の詐欺チェック](312-noah-scam-guard.md)（2026-12-18、39f451359dc）。本人同意と通知を含む関連89件を確認。実機Pushは未確認。
- ✅ [311 個人・会社別の事業再投資](311-eve-reinvestment.md)（2026-12-18、021bec64236、0966e86d57d）。署名照合・費用・留保・候補比較と Mac の定期実行を確認。未接続・全体試験の残件は作業票参照。
- ✅ [309 Eve のモデル選定と AMC のクラウド・オフライン巡回](309-amc-cloud.md)（2026-12-18、main 反映 f4c40aa95f3、6b9ec857dc5）。クラウド2回で巡回位置とモデル比較の再利用を確認。
- ✅ [310 高齢の方に渡せる端末内の計算体験](310-noah-compute-trial.md)（2026-12-18、5afa8ad934d）。単体 HTML と配布用 QR を確認。実回線・実機での自動運転・入金は未確認。
- ✅ [275 Mac の登録Agentとオフライン開発](275-eve-agent-builder.md#local-registration)（2026-12-18、2769fffd08a）。一文からの端末内試作と登録待ちを確認。関連84件合格。事業用接続・外部登録は未完了。

- ✅ [308 核融合エネルギー研究部門の設置](308-fusion-energy-research.md)（2026-12-18、a6ec39b6a82）。全社役割台帳・AMCの担当・居住区の計画を照合。材料の優位性は未確認。

- ✅ [307 AMC の担当別常時巡回](307-amc-patrol.md)（2026-12-18、main 反映 23b26c69f3d）。常駐監視の停止・再開と担当交代を確認。最初の埋め込みページは端末担当と独立QAが確認済み。

- ✅ [275 avokado の案件別の運転](275-eve-agent-builder.md#revenue-run)（2026-12-18、b9dc05d0121）。関連 52 件を確認。公開募集 40 件を確認し、実応募・入金なし。模擬取引、定期検索、全体検証の分割再試行は作業票参照。

- 一部 [306 RockstarOS の設計改訂と Pixel 10 の受入条件](306-rockstaros-android-acceptance.md)（2026-12-18、9543904430e）。Noah と Eve の経路、端末の再起動と引継ぎ、外部操作の照合、更新と復旧を明記。設計・試験票のみ。実機12件は未実施。 結果の表と検査を追加（2026-12-25、枝 `claude/integrate-split-2`）。仮想機・実機の試験は未実施。

- ✅ [305 ページとファイル群の担当を AMC が統括](305-amc-owners.md)（2026-12-18、2603e7256fd、main 反映 4fedb241720）。全 511 ルートを照合。主テスト 8,057 件合格、失敗 0、スキップ 6。

- ✅ [275 Mac の Eve で推論のたびにモデルを選択](275-eve-agent-builder.md#operation-model)（2026-12-18、ed846851e6f）。Eve・モデル管理の778件、型検査、lint、設計検査を通過。Qwen 2種で実行し、架空の案件で担当1体・作例2件を確認。Codex・Claude は送信なしの選択と模擬試験、Huihui は模擬試験のみ。全体試験の中断と再検査は作業票参照。

- ✅ Cardputerで行う募集の分類・本人用原稿・作例の常駐処理と保存を実装（2026-12-17、6ef2ca22650）。C++13本、Python読取2件、Eve関連64件、音声ブリッジ・受領の回帰試験を通過。アプリ領域の実機照合まで。USB競合のため書込後の全域照合、本体のみの検索と再起動後の動作は[制作記録](systems/rock-star-os/targets/avocado-mini/noah-lite/build-log.md)を参照。実収益は未確認。

- ✅ Cardputer ADV の質問モードと専用起動ファイルを追加（2026-12-17、cba901c557d）。tests/assistant_bridge.py・voice.py・receipt.py・decision.py と project:check・repository:check に合格。USBのEVE READYとMacのCodex応答は個別確認。Claudeは残高不足。実際の音声入力から本体読み上げまでの通し試験は未実施。

- ✅ [275 公開募集から提供条件を組み立て、本人用の制作担当を生成](275-eve-agent-builder.md#local-service-agents)（2026-12-17、a240ae42f54、94f3fd64fc7）。Macで2体・試作4件と新規依頼を確認。関連64件に合格。npm run verify は8,040件合格、6件省略、1件失敗。既存の noah-compute-pool-runner の HTTP 試験は電池駆動の判定で3端末が参加できず、単独再試験も同様。応募、公開、取引、入金なし。

- ✅ コロニーの7段階の期間と資金計画案を追加（2026-12-17、00486656f9d）。git diff --check、npm run project:check、npm run repository:check、自由資金率0・5・10％の再計算を確認。実際の残高、顧客数、機器見積もり、負担先は未確認。

- ✅ RockstarOS を使うコロニーのロードマップを作成（2026-12-17、2414b65269b）。npm run project:check、npm run repository:check、内部リンク先、git diff --check、C0.1 runtime の python3 run_checks.py（模擬35件）合格。G1のOS統合・実機試験は未実施。

- ✅ avokado の長期目標「宇宙を旅する居住可能なコロニーを作る」を README と設計文書に記録（2026-12-17、75a104ed5d4）。git diff --check 合格。npm run verify は lib/noah-depth-gif-worker.ts の onnxruntime-web/wasm を解決できず型検査で停止。

- ✅ CardputerのUSB接続診断と音声受信表示を実装（2026-12-17、098fe142741）。ビルド、C++ 12本、Python 4本、関連8検査に合格。初版の実機は受信機点灯後もPLUG RXで停止。診断版の実機検証とDJI経由の音声操作は未確認。

- ✅ Cardputer ADVのDJI Mic Mini用USBホスト試作と実機へのアプリ更新（2026-12-17、6c2d12cfe96）。C++ 12本、Python 4本、模擬音声での停止と再開、書き込み前後の領域照合と通常起動を確認。実際の受信機から本体への音声入力と声だけでの操作は未確認。

- ✅ Noahの公開Agent詳細の共有、ACE-Stepの2種類の表紙、縦動画の保存とX・LINEの詳細リンク（2026-12-17、42896d89bbf）。関連検査95件が合格。

- ✅ miiの[制作記録88件](../../systems/rock-star-os/targets/avocado-mini/noah-lite/build-log.md)、[待機と照合の設計](../../docs/mii/design/30-cardputer.md)、MacのEve専用照合モード（2026-12-17、79491928dd9）。tests/test_speaker.py 12件、voice.py、transfer.py、既存受領票でのverify_team.py、avocado:r5・baseline・design・system:composition・mapの各チェック通過。登録3件と再読込を実測。2人分の照合ログ、常時待機、外付けマイクは未確認。

- ✅ NoahのAgent見本帳12件を公開詳細URLへ接続（2026-12-16、75aa684a621）。X用の静止画・再生用MP4・操作例を収録。「学ぶ」から開く。関連28件、390pxと1280px、Web配布検査が合格。npm run verifyのメニュー2件は修正後の再試験に合格。共有計算の通信1件はバッテリー駆動により単独再試験でも未合格。
- ✅ RockstarOS の役割と引き継ぎを設計書 00・02・04 に整理（2026-12-16、6c0b07b3ae7）。baseline・design・system:composition・llm:architecture・map・timeline・android:architecture・device-support の各 :check、追加リンク20件、Mermaid 3図の描画を確認。実機や本番の動作変更なし。

- ✅ Noahの公開リンク別SNSカード（2026-12-16、81a22d2885e）。関連38件・型検査・画像取得が合格。npm run verify のローカル通信タイムアウトは対象を直列再実行し合格。

11月26日17:06の公開は第244版（main `13f2c6dd97`、[PR #81](https://github.com/iceiceice999/rock/pull/81)）。旧タスクの一括照合は2026-11-23 に main `16a9eae6dac5a40ab0f1bfacc4ecad2de9e34617` と GitHub PR/CI を照合した。現在の開発項目と残件は [project.md](../../project.md)。✅ は記載した範囲の確認済みを表し、タスク全体・全Agent・一般公開の合格を意味しない。空欄は未照合であり、未着手と断定しない。

旧PR #342・#344〜#347 は未マージで閉じられているが、そのHEADは現在のmainの祖先に含まれる。旧PRの状態と、コードのmain統合を区別する。過去のCI履歴検出を現在の失敗として扱わず、対象SHAの検証結果を参照する。

◐ mii・Eveの手振り起動とタイマー音声照合（68e7f0bde2c）。pio run、tests/word.cpp、tests/motion.cpp、tests/direct_math.py、test.py合格。初版で声の登録と電波による起動2回、音声一致0回。単発雑音と再接続を修正し実機アプリ更新・保存領域照合済み。修正版はtests/hand_device.pyで本人の発声による停止・再開の確認待ち。
✅ mii・NoahのWi-Fi CSI動作検知（15ff406f7f4）。pio run、tests/motion.cpp、test.py、tests/direct_math.py 合格。実機アプリ更新と保存領域照合済み。USBでCSI STATEを連続観測し、READY後15.5秒は326フレーム・通知0回。歩行試験で40.17秒と45.32秒に検知し、本人が表示・音を確認。停止後はWi-Fi OFF。
✅ mii・NoahのWi-Fi直接接続（049aaf1e18e）。pio run、test.py、tests/direct_math.py（16件・隔離API双方向）、tests/direct_device.py、tests/shared.mjs、receipt・voice・decision合格。実機はUSB開始後に自宅Wi-FiでTLS接続、HTTP 401。観測75秒でA +75、T +75、C +2400。本番依頼と提供は認証待ち。
✅ mii・Noah共有計算のUSB連携と隔離実機試験（a9a3768b9ef）。pio run、test.py、node tests/shared.mjs、shared.py trial 合格。外部192文147組、提供48文の参加試験と6文の依頼が一致。USB再試行2回、A +3、T +3、C +96。実在の参加者との本番検収は認証待ち。
✅ mii・Noahの3Agent並行実行（beac84ae8fb）。pio run、test.py、tests/receipt.py、tests/team_device.py、tests/verify_team.py 合格。実機Wi-Fi OFF、USB通信停止中に測定28件・集中28回・整数896個。再接続で測定5番、team 2番を回収。電池単独時の切断ログは別途照合。
✅ mii・Noah常駐測定と自動受領（ebdf3b080d8、9658b016fde）。pio run、test.py、tests/voice.py、tests/receipt.py 合格。実機でUSB給電を保ち、Wi-Fi OFF・USB通信30秒停止を2回。各28件を通信停止中に測定し、再接続で連番JSONを受領。電池での長期稼働は未検証。
✅ mii・本体集中タイマー（8c4bae785b3）。pio run、test.py、tests/local_device.py 合格。実機5.01秒、音受付あり、Noah・クラウド保存区画一致。電池運転、25分実時間、外付け振動未検証。
✅ mii・Eveの標準を男性声③に変更（40b56018b30）。install_voice.py で重み照合、tests/voice.py と tests/decision.py、実機 VOICE DONE 53637。
✅ mii・Eveの日本語音声の間と抑揚を調整（2a86024237a）。tests/voice.py、tests/decision.py、tests/focus.mjs 合格。実機 VOICE DONE 52900、聞き取り評価は未実施。
✅ mii・ローカルNoahで集中タイマーの同一ID改版とブラウザの操作試験（d2ba2174057）。実機の発話試験は別途。
✅ mii・自宅Wi-Fiの選択機能と実機での一致診断（1d650706f24）。受信の合否は別途確認。
✅ mii・Wi-Fiの接続段階を表示（b08d6edd823）。実機はNO_AP、無線受信は未確認。
✅ mii・クラウド実行番号の強制再起動後の復元、受領票照合、USB描画を確認（b3cd80a56a0）。
✅ mii・外部実行とWi-Fi受信の実装（04a71e30fd1）。本番共有計算の受付はeSIM認証待ち。
✅ mii・実機でEnter許可・B却下とMacの受信履歴を確認（d1415831d83）。架空の確認要求で試験。
✅ mii・設計書30章とMacの確認履歴（8fd23045cf5）。模擬端末で判断別の保存を確認。実機のEnter・Bの受付は未確認。
✅ mii・Noah Chrome登録Agentの端末確認とEveの日本語音声通知（dcc41cc60b1）。実機でのキー操作の合否と通常Chromeでの利用は未確認。

✅ mii・青い海の生成不良を再現し、画像検査とCardputer ADVの描画を確認（18f5e4346ae）。

✅ mii・Eveの依頼別のローカル選択、画像生成と実機の描画応答（94d1f52f070）。合成音声で試験。

✅ mii・Cardputer ADVの状態表示とEve音声入力の実装（37433c53134）。実機の音声操作は未確認。

✅ mii・Noah軽量版の再起動後の保存と[障害記録](../../systems/rock-star-os/targets/avocado-mini/noah-lite/troubleshooting.md)（5358c42d124）。電池運転と元の仕事への同期は保留。

設計だけの票（2027-01-01。中身は提案で、採否は本人が決める）:

- [470 設計の足りない所の地図と、12 枚の票（全体の票）](470-design-gaps-20270101.md)（未着手。設計は仕上げ済み。2027-01-02。設計書は [PR #637](https://github.com/iceiceice999/rock/pull/637)、仕上げは [PR #648](https://github.com/iceiceice999/rock/pull/648)）
- [471 理念の物差し（手間の通帳と、「できた」と言う段）](471-eve-effort-ledger.md)（未着手。設計は仕上げ済み。2027-01-02）
- [472 検算（Jev が元の資料から計算し直す）](472-jev-recompute.md)（未着手。設計は仕上げ済み。2027-01-02）
- [473 保存した手順](473-eve-saved-steps.md)（未着手。設計は仕上げ済み。2027-01-02）
- [474 続きから頼める](474-work-continue.md)（未着手。設計は仕上げ済み。2027-01-02）
- [475 勝手に気づく](475-eve-quiet-notice.md)（未着手。設計は仕上げ済み。2027-01-02）
- [476 最初の 1 円](476-noah-first-yen.md)（未着手。設計は仕上げ済み。2027-01-02）
- [477 端末の中の Eve を 1 本にする](477-eve-on-device-one.md)（未着手。設計は仕上げ済み。2027-01-02）
- [478 学習と試験の台帳](478-eve-training-ledger.md)（未着手。設計は仕上げ済み。2027-01-02）
- [479 失っても戻せる](479-recovery-without-one-mac.md)（未着手。設計は仕上げ済み。2027-01-02）
- [480 初めての 1 回と、次の朝](480-eve-first-morning.md)（未着手。設計は仕上げ済み。2027-01-02）
- [481 みんなのメモリ（仮称）](481-noah-shared-memory.md)（未着手。設計は仕上げ済み。2027-01-02）
- [482 ゲーム制作（その人らしさから作り、心が動いたかを確かめる）](482-eve-game-heart.md)（未着手。設計は仕上げ済み。2027-01-02）
- ✅ [483 Eveのボイスモードと並行作業](483-eve-voice.md)（2027-01-02、[PR #642](https://github.com/iceiceice999/rock/pull/642)で第484版を公開。[PC選択時の対応](https://github.com/iceiceice999/rock/commit/f6c969bf1f1)で音声送信の確認を追加）
- [470 設計の足りない所の地図と、12 枚の票（全体の票）](470-design-gaps-20270101.md)（未着手。設計だけ。2027-01-01。設計書は [PR #637](https://github.com/iceiceice999/rock/pull/637)）
- [471 理念の物差し（手間の通帳と、「できた」と言う段）](471-eve-effort-ledger.md)（未着手。設計だけ。2027-01-01）
- [472 検算（Jev が元の資料から計算し直す）](472-jev-recompute.md)（未着手。設計だけ。2027-01-01）
- [473 保存した手順](473-eve-saved-steps.md)（未着手。設計だけ。2027-01-01）
- [474 続きから頼める](474-work-continue.md)（未着手。設計だけ。2027-01-01）
- [475 勝手に気づく](475-eve-quiet-notice.md)（未着手。設計だけ。2027-01-01）
- [476 最初の 1 円](476-noah-first-yen.md)（未着手。設計だけ。2027-01-01）
- [477 端末の中の Eve を 1 本にする](477-eve-on-device-one.md)（未着手。設計だけ。2027-01-01）
- [478 学習と試験の台帳](478-eve-training-ledger.md)（未着手。設計だけ。2027-01-01）
- [479 失っても戻せる](479-recovery-without-one-mac.md)（未着手。設計だけ。2027-01-01）
- [480 初めての 1 回と、次の朝](480-eve-first-morning.md)（未着手。設計だけ。2027-01-01）
- [481 みんなのメモリ（仮称）](481-noah-shared-memory.md)（未着手。設計だけ。2027-01-01）
- [482 ゲーム制作（その人らしさから作り、心が動いたかを確かめる）](482-eve-game-heart.md)（未着手。設計だけ。2027-01-01）
- ✅ [483 Eveのボイスモードと並行作業](483-eve-voice.md)（作成と変更は [PR #645](https://github.com/iceiceice999/rock/pull/645)）（2027-01-02、[PR #642](https://github.com/iceiceice999/rock/pull/642)で第484版を公開。[PC選択時の対応](https://github.com/iceiceice999/rock/commit/f6c969bf1f1)で音声送信の確認を追加）

## 00 番台: リポの整理（先にやる）

| # | ファイル | 一言 | 状態 |
| --- | --- | --- | --- |
| 01 | [01-archive-evidence-workspaces.md](01-archive-evidence-workspaces.md) | docs/evidence・workspaces を archive へ、check script のパス修正 | |
| 02 | [02-verify-slim.md](02-verify-slim.md) | `verify` を typecheck+lint+product tests に、旧チェーンは `verify:full` | |
| 03 | [03-naming-display-strings.md](03-naming-display-strings.md) | Smith→Noa 等、表示文字列と md | |
| 04 | [04-naming-code-identifiers.md](04-naming-code-identifiers.md) | 識別子・ファイル名の改名 | |
| 05 | [05-readme-agents-maintenance.md](05-readme-agents-maintenance.md) | README/AGENTS/CHANGELOG の維持規則、商標確認 | |
| 06 | [06-drizzle-unify.md](06-drizzle-unify.md) | drizzle 3 ディレクトリを 1 本に | |
| 07 | [07-codex-bots-slim.md](07-codex-bots-slim.md) | .codex/agents の bot を役割に合わせ整理 | 一部（読む範囲を限る指示だけ、task 09 で実装。現行の bot 名は保持し、歴史的な改名候補表は残す。AMC の 1 本化はやらない。理由は 07 の作業票の 2026-12-11 の追記） |
| 08 | [08-sky-lib-foldering.md](08-sky-lib-foldering.md) | lib/sky-*.ts 104 本を lib/sky/ 配下へ | やらない（2026-12-11: 目的は、ファイルを動かさずに地図で達成した。[PR #256](https://github.com/iceiceice999/rock/pull/256)。本人が 04:44 に任せたので、Claude が決めた。本人が後から変えてよい） |
| 09 | [09-agent-reading-map.md](09-agent-reading-map.md) | 担当 Agent の定義（.codex/agents・.cursor/agents）の「正本5ファイルを読む」を、地図（AGENTS.md §1）の読み方に置き換える。地図そのものは [PR #256](https://github.com/iceiceice999/rock/pull/256) | ✅ [PR #259](https://github.com/iceiceice999/rock/pull/259)（93 本の定義と `scripts/project-bots.mjs` を直した） |
| 09 続き | [09-repo-tidy-finish.md](09-repo-tidy-finish.md) | リポジトリ整理の仕上げ（Opus への引き継ぎ書と設計書）。残りの 3 つ: 文書の仕上げ、Noah の Agent の詳細で同じ説明の文が 2 回出るのを 1 回にする、時間切れの試験の扱い | ✅ [PR #293](https://github.com/iceiceice999/rock/pull/293)・[PR #298](https://github.com/iceiceice999/rock/pull/298)。両方とも main に反映。作業 3 は修正条件に当たらなかった。 |

## 10 番台: eSIM（配布できるもの）

| 10 | [10-esim-provider-research.md](10-esim-provider-research.md) | ARF 対応 MVNE 候補比較と RFQ 質問票 | |
| 11 | [11-esim-first-live.md](11-esim-first-live.md) | eSIM発行・導入証明 → 端末利用権 → Eve／Noahへ。回線月額の照合 | ✅ [標準導入・仕事別料金・公開試用](../../docs/structure/03-esim.md#esimから最初の仕事まで)を設計（[PR #35](https://github.com/iceiceice999/rock/pull/35)）。実回線・実機・本番請求の通し受入は未完了。✅ Noahの0円模擬回線・成果受取（PR #378）。運営Dockの指定配給・本人受取（模擬環境）と朝9時の開発指示 ✅ [#382](https://github.com/k999ln/rock/pull/382)。✅ 住所登録・ロット在庫・通知Agent・定期配給を模擬回線で検証（[PR #387](https://github.com/k999ln/rock/pull/387)）。✅ 購入履歴から設定を再開し、利用権を照合して案内（[PR #389](https://github.com/k999ln/rock/pull/389)）。✅ 登録情報再利用の共通同意説明・6言語・現行版同意の実効化（[PR #96](https://github.com/iceiceice999/rock/pull/96)、未公開。実申込・OAuth直接取込みは未受入）  ✅ SORACOM問い合わせ送信記録の復元（[PR #182](https://github.com/iceiceice999/rock/pull/182)、回線発行は未受入） ✅ 同じ模擬利用者でeSIMと参加端末の経路を検証（`2fa5732f5d`）。 |
| 12 | [12-android-carrier-client.md](12-android-carrier-client.md) | carrier privileges を使う Android client と Play 自動導入 | |
| 13 | [13-ios-universal-link.md](13-ios-universal-link.md) | iOS universal link 導入と PWA 起動 | コード [#372](https://github.com/k999ln/rock/pull/372)（main への統合は [PR #412](https://github.com/k999ln/rock/pull/412)。iPhone実機確認は未実施） |

## 20 番台: mii

| 20 | [20-mii-architecture-research.md](20-mii-architecture-research.md) | Tower/Hub/表示層の部品候補・工場・BOM の調査（価格は決めない） | |
| 21 | [21-mii-motion-parallax-prototype.md](21-mii-motion-parallax-prototype.md) | Gen1 試作: 1 プロジェクター＋1 壁＋頭追跡 | 成人研修比較キット・匿名fixture追加。17試験成功、実追跡・実機・参加者未受入。[PR #80](https://github.com/iceiceice999/rock/pull/80) |
| 22 | [22-mii-hardware-profile.md](22-mii-hardware-profile.md) | targets/avocado-mini → targets/mii、4 筐体（column/puck/slot/**ceiling**）の profile 記述 | |
| 23 | [23-mii-v2-into-design.md](23-mii-v2-into-design.md) | V2 研究と第 1 形態（v2-study 20・37〜45）を設計書 V1 に反映。**本人承認後** | |
| 設計追補 | [miiの本体内部設計](../../docs/mii/design/29-internal-architecture.md) | Tower・Hub・表示層、共通OS、1台から4台までの実機受入 | ✅ 設計書を[mainへ直接反映](https://github.com/iceiceice999/rock/commits/main/docs/mii/design/29-internal-architecture.md)。USB実測とセンサー1入力から同じJobの保存・再開・取消まで確認。Tower本体・実Hub・空間表示の受入は未完了。 ✅ [Noah軽量版](https://github.com/iceiceice999/rock/commit/1202ce1e160) のビルドと仮想USB回収。実機書込・抜き差しは未確認。 |

## 30 番台: RockstarOS 共通層

| 30 | [30-account-continuity.md](30-account-continuity.md) | 別端末で同じ Job / 会話を続ける契約とテスト | |
| 31 | [31-hardware-profiles.md](31-hardware-profiles.md) | phone / pro / pixel-native profile と Buildroot・Android 系の対応表 | |
| 32 | [32-service-template-first-three.md](32-service-template-first-three.md) | サービス書式で最初の 3 枚（ヨガ・工場保守・請求書） | |
| 33 | [33-sky-recipe-planner-wiring.md](33-sky-recipe-planner-wiring.md) | Sky recipe planner を Eve の依頼へつなぐ（正規表現の振り分けは受け皿に） | |
| 34 | [34-company-order-first-loop.md](34-company-order-first-loop.md) | 会社受注を 1 件、保存・画面・分配の計算まで通す | |
| 35 | [35-gig-desk-screen.md](35-gig-desk-screen.md) | 参加者の画面: 受取額、確認の問い、答えの集計と保存 | |
| 36 | [36-mr-gig-upstream-sync.md](36-mr-gig-upstream-sync.md) | Mr. の gig を上流の最新へ同期（対象 repo は k999ln/Mr.） | |
| 37 | [37-lane-runner-bridge.md](37-lane-runner-bridge.md) | apply lane の判断を Sky の gig-desk につなぐ | |

## 40 番台: 統合

| 40 | [40-jennifer-into-amc.md](40-jennifer-into-amc.md) | Jennifer のコード・docs・data を AMC へ統合 | |

## 60番台: Noah公開

| 69 | [69-noah-public-timeline.md](69-noah-public-timeline.md) | 統合タイムラインの公開とGit保存 | ✅ 公開v144・ヘッダー検証済み・[PR #319](https://github.com/k999ln/rock/pull/319) |

| 70 | [70-noah-route-unification.md](70-noah-route-unification.md) | 旧画面とNoahの統合・404修正 | ✅ 公開版149・Eveヘッダー確認済み・[PR #320](https://github.com/k999ln/rock/pull/320) |

| 71 | [71-noah-standalone-launch.md](71-noah-standalone-launch.md) | 登録・独立審査・別ユーザーの実行・Mac配布 | 進行中・[PR #322](https://github.com/k999ln/rock/pull/322)公開済み・登録認証導線修正✅ [PR #324](https://github.com/k999ln/rock/pull/324)・OS独立UI/専用認証・公開版156・172件取込・本番読み取り専用1件の成果受領✅ [PR #358](https://github.com/k999ln/rock/pull/358)・本人Macの仕事詳細・配布Runner受入✅ [PR #366](https://github.com/k999ln/rock/pull/366)・CowAgent検索流入ガイドの実装とローカル確認 ✅ [PR #369](https://github.com/k999ln/rock/pull/369)。Pixelの限定登録・成果再表示は [PR #10](https://github.com/iceiceice999/rock/pull/10) で確認済み。別利用者・別Macと任意サービスの登録は未確認 |

| 72 | [72-current-code-and-readme.md](72-current-code-and-readme.md) | 最新コードとREADMEの整理・検証・GitHub統合 | ✅ [PR #321](https://github.com/k999ln/rock/pull/321)・[PR #325](https://github.com/k999ln/rock/pull/325) / ✅ 11-23進捗台帳の更新 [PR #20](https://github.com/iceiceice999/rock/pull/20)（最終CIと統合状態はPR参照） |
| 73 | [73-current-product-consolidation.md](73-current-product-consolidation.md) | 機能を保った重複・類似処理と現行説明の統合 | ✅ [PR #326](https://github.com/k999ln/rock/pull/326)・[PR #362](https://github.com/k999ln/rock/pull/362) |
| 98 | [98-product-cleanup.md](98-product-cleanup.md) | miiの商品案内・画像と旧画面の整理 | ✅ [PR #327](https://github.com/k999ln/rock/pull/327) |
| 99 | [99-readme-entrypoints.md](99-readme-entrypoints.md) | READMEからNoah公開版・Mac・miiの作業先を選ぶ | ✅ [PR #331](https://github.com/k999ln/rock/pull/331)・[PR #333](https://github.com/k999ln/rock/pull/333)・[PR #336](https://github.com/k999ln/rock/pull/336)・[PR #338](https://github.com/k999ln/rock/pull/338)・[PR #340](https://github.com/k999ln/rock/pull/340)・[PR #341](https://github.com/k999ln/rock/pull/341)・[PR #348](https://github.com/k999ln/rock/pull/348) |

## 70〜90番台: Noah — mii へ進む最小構成（2026-11-20）

設計は [docs/noah-design.md](../../docs/noah-design.md)（全体）。**実装は、task 1 枚 → その [実装仕様書](../../docs/noah/README.md) 1 本（84・85・96・86・87・74・88・89・90・97 にある）を見て進める。** 仕様書に、今あるコードのどのファイル・関数をどう変えるか、規則の全表、画面と文言、処理の順、試験がある。通信しない処理は [docs/contracts/](../../docs/contracts/) に動く参照実装があり、書き直さずに `lib/` へ移す。試験は [docs/design-validation/noah/](../../docs/design-validation/noah/README.md) から移す。仕様書がまだ無い task は [docs/noah-detailed-design.md](../../docs/noah-detailed-design.md)（詳細設計書）の章を見る。その 0 章が実装する Agent への指示、17 章が task と章の対応、18 章が本人の決定待ちの既定値。背景と費用の計算は [docs/noah-agent-market-design.md](../../docs/noah-agent-market-design.md)。**番号順ではなく、下の「順」の順に進める。** 段階 0 は main の方針（最初の完成条件は本人の Mac 上の Noah）。段階 1 は Mac の受入と並べて進められる。75・91 は個別の残件で、本人の許可（契約・月の上限）が先。83 は署名と配布、87 はモデルの出どころ、78 は自社アキラ決済の sandbox、80 の 0 クリックと 81 の並び順は本人の確認が先。

**ローンチまでにやるのは、「ローンチ」の列に L1〜L9 がある行の、各 task の「ローンチまで」の範囲だけ。** 線の引き方・作る順・出す前に確かめる事は [docs/noah/mvp-launch.md](../../docs/noah/mvp-launch.md)（本人指示 11-20: ローンチするのに最小限）。L の順に 1 PR ずつ進める（L1 と L2 は並べてよい。L8 は L3 の後ならいつでも）。「—」の行と、各 task の「やらない（出した後）」は、出した後。

| 順 | ローンチ | # | ファイル | 一言 | 状態 |
| --- | --- | --- | --- | --- | --- |
| 0 | （今の Mac の道。受入の残り） | 71 | [71-noah-standalone-launch.md](71-noah-standalone-launch.md) | 最小構成: 本人の Mac で、選ぶ・接続・実行・成果の受け取り・停止 | 進行中（上の表） |
| 0 | L1 | 84 | [84-noah-screenless-rule.md](84-noah-screenless-rule.md) | 画面を取らない決まりと検査、面の見分け | ✅ L1コードを現mainへ統合（旧 [PR #329](https://github.com/k999ln/rock/pull/329)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。依存・実行記録による面の分類を[PR #22](https://github.com/iceiceice999/rock/pull/22)に実装。task89の受付への組み込みとMacの4項目の観測は残り。✅ バックグラウンド実行とオフライン利用の条件を文書化（[PR #176](https://github.com/iceiceice999/rock/pull/176)） |
| 1 | L3 | 85 | [85-noah-intake-ledger.md](85-noah-intake-ledger.md) | 外の台帳の取り込みと名寄せ、接続要件の下書き | ✅ L3と点検修正を現mainへ統合（旧 [PR #332](https://github.com/k999ln/rock/pull/332)・[PR #339](https://github.com/k999ln/rock/pull/339)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。現行収集の運用残件はtask125-scout |
| 1 | L2・L5 | 96 | [96-noah-connect-plan.md](96-noah-connect-plan.md) | 接続要件 `noah-connect/1` と接続計画（純関数）、カードの手数表示 | ✅ L2・L5コードを現mainへ統合（旧 [PR #330](https://github.com/k999ln/rock/pull/330)・[PR #342](https://github.com/k999ln/rock/pull/342)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開MCPの接続・保存は [PR #7](https://github.com/iceiceice999/rock/pull/7) で限定本番受入。全接続先の受入ではない |
| 1 | L4 | 86 | [86-noah-remote-mouth.md](86-noah-remote-mouth.md) | リモートの口（MCP・Space・相手の許可）と L1 の接続試験 | ✅ L4コードを現mainへ統合（旧 [PR #335](https://github.com/k999ln/rock/pull/335)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開MCP/Gradioの対応拡張は [PR #7](https://github.com/iceiceice999/rock/pull/7)。OAuth・全掲載対応は継続 |
| 1 | L6 | 87 | [87-noah-tool-agent.md](87-noah-tool-agent.md) | 道具を持つ担当（入力欄で頼む・1 文で頼む） | ✅ L6と成果表示を現mainへ統合（旧 [PR #344](https://github.com/k999ln/rock/pull/344)・[PR #352](https://github.com/k999ln/rock/pull/352)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開MCPで入力・実処理・保存・再表示を本番確認 [PR #7](https://github.com/iceiceice999/rock/pull/7)。全Agent受入・1文で頼む経路は別 |
| 1 | L5 | 74 | [74-noah-one-click-connect.md](74-noah-one-click-connect.md) | 接続の API、その場のサインイン、Passport、切る | ✅ L5コードを現mainへ統合（旧 [PR #342](https://github.com/k999ln/rock/pull/342)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開MCPの接続一周 [PR #7](https://github.com/iceiceice999/rock/pull/7)、PixelのAgentboard登録・認証付き実行 [PR #10](https://github.com/iceiceice999/rock/pull/10) を確認。任意サービスの登録・OAuthは残り |
| 1 | L7 | 88 | [88-noah-mass-probe.md](88-noah-mass-probe.md) | 大量の接続試験と見回り、つながると確かめた数 | ✅ L7コードを現mainへ統合（旧 [PR #345](https://github.com/k999ln/rock/pull/345)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。中断回収・巡回制限の実装と、全件/継続本番受入は別。収集の復旧記録は [PR #16](https://github.com/iceiceice999/rock/pull/16)（72時間巡回の合格に転用しない） |
| 1 | — | 89 | [89-noah-terminal-mouth.md](89-noah-terminal-mouth.md) | ターミナルの口（ACP・MCP の package）。今ある Mac の隔離環境で | |
| 2 | L9 | 90 | [90-noah-phone-only-loop.md](90-noah-phone-only-loop.md) | 手元だけの一周（PC の前に座らない受入）。出してよいかの判定 | ✅ 自動試験を現mainへ統合（旧 [PR #347](https://github.com/k999ln/rock/pull/347)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開MCPの390px本番一周 [PR #7](https://github.com/iceiceice999/rock/pull/7)・Pixel登録から成果再表示 [PR #10](https://github.com/iceiceice999/rock/pull/10) は確認済み。仕様表1〜13の同一候補での全体受入は未確認 |
| 2 | L8 | 97 | [97-noah-launch-ops.md](97-noah-launch-ops.md) | 出すための運用: 巡回を起こす Worker、切り替え、取り下げの窓口、見張る数、戻し方 | ✅ L8コードは現mainに統合（旧 [PR #346](https://github.com/k999ln/rock/pull/346)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。旧 [PR #358](https://github.com/k999ln/rock/pull/358) に公開/DB適用記録あり。「本番適用なし」は過去時点の記述。G4〜G6全体受入は未確認。収集復旧と24時間観測は [PR #16](https://github.com/iceiceice999/rock/pull/16)・task125-scout |
| 2 | — | 83 | [83-noah-mac-installer.md](83-noah-mac-installer.md) | 専用の端末（家）: 今ある Mac を、座らずに使える端末にする | ✅ Noah内の接続・権限分離・専用Linux VM入力/停止・このMacから公開Noahへ成果返却（[PR #64](https://github.com/iceiceice999/rock/pull/64)）。初期状態の別Macは未受入。 |
| 2 | — | 92 | [92-noah-standing-work.md](92-noah-standing-work.md) | 継続して任せる（予定を account に置く） | |
| 2 | — | 94 | [94-noah-usage-three-views.md](94-noah-usage-three-views.md) | 利用の記録を 1 か所に（利用者・提供者・運営） | ✅ 利用者の専用クラウド契約で確定額と予約額を分けて表示（[PR #389](https://github.com/k999ln/rock/pull/389)）。✅ マイAgentの仕事別利用明細（[PR #46](https://github.com/iceiceice999/rock/pull/46)）。✅ Noahの共通メニューに利用状況の入口を1つ表示し、「残りの枠」へ移動することをローカルの390px・1280pxで確認（`8d4e0deafe`） |
| 3 | — | 81 | [81-noah-connect-patrol.md](81-noah-connect-patrol.md) | 作者の引き取り、取り下げ、並び順 | |
| 3 | — | 76 | [76-eve-build-autofill.md](76-eve-build-autofill.md) | 載せる 1 画面と自動入力（見分ける） | |
| 3 | — | 77 | [77-eve-build-normalize.md](77-eve-build-normalize.md) | 整える・接続試験と接続証明・機械審査 | ✅ 登録時Spider検査・リファクタ接続とモデル取込検査、実装はPR #174でmain統合済み、関連310試験成功（[PR #134](https://github.com/iceiceice999/rock/pull/134)・記録更新、本番有効化未確認）。公開実行器・接続証明・自動掲載は未完了。✅ Hugging Faceの配布元の検査結果との照合（取り込み・Macへの取り寄せと再利用・公開Gradioへの依頼の前。[PR #225](https://github.com/iceiceice999/rock/pull/225)、本番有効化未確認） |
| 3 | — | 78 | [78-noah-agent-purchase.md](78-noah-agent-purchase.md) | 試用、仮売上 → 接続の確認 → 確定、直した版の権利 | 🔶 [アキラ決済の表示変更・300円の模擬購入検証](78-noah-agent-purchase.md)。接続後確定・取消と購入権の受け渡しを追加。Stripe実テストは受取先登録待ち。 |
| 3 | — | 93 | [93-noah-library-lifecycle.md](93-noah-library-lifecycle.md) | 入れ替える（更新・戻す・切る・移す） | |
| 4 | — | 95 | [95-noah-on-mii-contract.md](95-noah-on-mii-contract.md) | mii で使うための契約（Linux の host で同じ受入、声と表示の模擬） | |
| 並行 | — | 75 | [75-noah-own-device-cloud.md](75-noah-own-device-cloud.md) | Noahのクラウド実行。Macを閉じた後の仕事・停止・従量の照合 | 設計整理済み。一般Agentの実行・有料受入は未完了 |
| 並行 | — | 91 | [91-noah-device-browser.md](91-noah-device-browser.md) | 専用VMのブラウザと仮想画面、Eve Agent連携 | ✅ [PR #393](https://github.com/k999ln/rock/pull/393) ココナラの本人Mac経路・合成取引で実機確認。✅ [PR #11](https://github.com/iceiceice999/rock/pull/11) Daisukeの公開案件探索・提案下書き・停止 / ✅ 全体検査・差分統合 [PR #12](https://github.com/iceiceice999/rock/pull/12)。汎用クラウドブラウザとEve個人Agent/Noah Standing接続は未完了。既存VMは network none、eSIM固定パッケージ経路。|
| 並行 | — | 79 | [79-noah-mobile-variant.md](79-noah-mobile-variant.md) | スマホ内版（宣言型への圧縮と実機の確認） | |
| 並行 | — | 80 | [80-eve-to-noah.md](80-eve-to-noah.md) | 担当を載せる、Eve で改良、0 クリック | |
| 並行 | — | 82 | [82-noah-provider-place.md](82-noah-provider-place.md) | 提供者サーバー型（利用権の受け渡し、A2A、許可の再利用） | |

調査した残り 72 件を 1 件ずつ実行器で対応する作業は行わない（分類は [docs/noah-agent-census-20261120.md](../../docs/noah-agent-census-20261120.md)）。13 / 85 などの限定試験を、全体の合格と数えない。

## 本人の追加指示

| 138 | [138-cross-chat-sync.md](138-cross-chat-sync.md) | 別チャット・未マージPR・miiの差分を最新設計/コードへ統合 | ✅ 統合・全体verify成功・VS Code確認 [PR #80](https://github.com/iceiceice999/rock/pull/80)。第243版の公開・スマホとPCでの確認済み。第244版までの[照合 #83](https://github.com/iceiceice999/rock/pull/83)、[共有Word 3冊](../../docs/README.md#共有word-3冊)の収録 [PR #88](https://github.com/iceiceice999/rock/pull/88)。✅ 第258版のREADME・画面設計・実装の照合 [PR #103](https://github.com/iceiceice999/rock/pull/103)。12月4日の保存差分は [PR #174](https://github.com/iceiceice999/rock/pull/174) ✅ [12月3日版の統合設計書・32機能の進捗](../../docs/assets/avokado-system-design-20261203.pdf)（[PR #180](https://github.com/iceiceice999/rock/pull/180)）。  ✅ Spiderの巡回・通知の更新 [PR #183](https://github.com/iceiceice999/rock/pull/183) ✅ 未反映差分を統合 [PR #185](https://github.com/iceiceice999/rock/pull/185)（公開前検証中）。  ✅ 完成PRの追補統合 [PR #188](https://github.com/iceiceice999/rock/pull/188)、検証中。  ✅ 最終運用修正 [PR #193](https://github.com/iceiceice999/rock/pull/193)、検証中。  ✅ 保存差分52件の再照合 [PR #198](https://github.com/iceiceice999/rock/pull/198)。 |
| 133 | [133-workspace-consolidation.md](133-workspace-consolidation.md) | 最新mainとローカル作業をavokdoへ一本化 | ✅ ファイル統合・型・lint・17試験成功。VS Codeはavokado統合版1ウインドウを確認、[PR #80](https://github.com/iceiceice999/rock/pull/80) |
| 134 | [134-noah-revenue-pack.md](134-noah-revenue-pack.md) | 本人用収益Agent・無料クラウド直接接続 | 3担当無料推論・Pixel Wi-Fi起動を受入。クラウド実行器6試験通過。最新版はtask132、統合 [PR #80](https://github.com/iceiceice999/rock/pull/80) |
| 135 | [135-esim-private-cloud-design.md](135-esim-private-cloud-design.md) | eSIMから本人専用クラウド・適法な犯罪予防への協力 | ✅ ローカル設計反映・文書検証・VS Code表示確認。実装／提携は未実施、[PR #80](https://github.com/iceiceice999/rock/pull/80)  ✅ 提供状況の画面・設計表記を整合（[PR #86](https://github.com/iceiceice999/rock/pull/86)、未公開） |
| 99 | [99-noah-result-data.md](99-noah-result-data.md) | 成果の本人用検索・出力と同意付き運営提供・撤回 | ✅ PR #334 |
| 100 | [100-noah-standalone-ui.md](100-noah-standalone-ui.md) | Noahの専用UI・登録Agent・利用人数/王冠/コメント・実行中タブ・接続案内・開発者向けメール相談 | ✅ 現mainにUI・登録・保存・タップ反応を統合（[PR #3](https://github.com/iceiceice999/rock/pull/3)、[PR #6](https://github.com/iceiceice999/rock/pull/6)）。公開203のPixelでAgentboard新規登録→認証付き実行→成果再読込、音・振動を確認（[PR #10](https://github.com/iceiceice999/rock/pull/10)）。公開210のPixelで公開209の保存済み成果を再読込して保持を確認 [PR #19](https://github.com/iceiceice999/rock/pull/19)。過去の公開版別記録はtask100/CHANGELOG。任意サービスのブラウザ登録・100人同時外部実行・実eSIM連携は未受入。[PR #24](https://github.com/iceiceice999/rock/pull/24)で目的別の初回導線を追加。初見利用者の評価は[受入手順](../../docs/noah/first-use-architecture.md)で確認する。✅ オレンジのストアとマイAgent、専用Linuxと利用明細（[PR #37](https://github.com/iceiceice999/rock/pull/37)）。 ✅ Today特集、Agent一覧の共通ピン・商品詳細・登録時の表紙動画生成（[PR #41](https://github.com/iceiceice999/rock/pull/41)）。  ✅ 研修導線とCLI上限後の成果閲覧をローカル回帰で確認（[PR #39](https://github.com/iceiceice999/rock/pull/39)）。点のトラのオフライン表示、中くらいの難易度、魔法の星を実装。 [PR #91](https://github.com/iceiceice999/rock/pull/91)。 ✅ [ロード画面の中央揃えとオフラインのNöah表記をmainへ反映](https://github.com/iceiceice999/rock/commits/main/components/noah-loading.module.css)。 ✅ [虎ゲームと無料クラウドのコイン報酬をmainへ反映](https://github.com/iceiceice999/rock/commits/main/lib/noah-tiger-reward.ts)。 |
| 101 | [101-compute-placement.md](101-compute-placement.md) | 黒殿の 1 ノードを Linux 版 runner の host にし、従量の引き金を測る | 項目 1・4 [#370](https://github.com/k999ln/rock/pull/370)（main への統合は [PR #414](https://github.com/k999ln/rock/pull/414)） |
| 102 | [102-sim-proof-endorse.md](102-sim-proof-endorse.md) | SIM の証明（N1）: Endorse のトークンを確かめ、SIM を account に束ねる | ✅ [PR #365](https://github.com/k999ln/rock/pull/365)（main への統合は [PR #411](https://github.com/k999ln/rock/pull/411)） |
| 103 | [103-esim-churn-measure.md](103-esim-churn-measure.md) | 続けて使う割合を測る: eSIM を入れた人と入れていない人を、同じ機能で比べる（集計の関数は実装済み） | ✅ [PR #415](https://github.com/k999ln/rock/pull/415)（使い続けた割合。月額の版 #364 は入れない） |
| 104 | [104-owner-key-encryption.md](104-owner-key-encryption.md) | 本人の鍵で暗号化（案 K）: Memory と成果のファイルを運営も読めない形に | 一部（2026-12-25、枝 `claude/integrate-3-20261225`。やること 1 と 2 の前半）。残りは 2 の後半・3・4 |
| 105 | [105-cloud-operations.md](105-cloud-operations.md) | 自社クラウドの回し方: 約束・見張り・知らせ・費用の上限・バックアップ | ✅ [#368](https://github.com/k999ln/rock/pull/368)（main への統合は [PR #413](https://github.com/k999ln/rock/pull/413)。本番の migration・通知・cron は本人の許可の後） |
| 101（紹介） | [101-noah-affiliate-agents.md](101-noah-affiliate-agents.md) | Noah向け相談・紹介案件運営のZIPとMCP | ✅ 法人相談と保存範囲を本番受入（[PR #8](https://github.com/iceiceice999/rock/pull/8)・[PR #9](https://github.com/iceiceice999/rock/pull/9)）。WordPress/EC診断2種はSites208で本文・保存・再読込を受入（[PR #14](https://github.com/iceiceice999/rock/pull/14)）。✅ 集客導線・計測 [PR #17](https://github.com/iceiceice999/rock/pull/17) は全7チェック成功・main統合済み。記事/X公開はPR記録。最後の観測で対象2件の注文/承認0、最新取得はログイン切れ。入金・次回6時間運用は未受入 |

## 110 番台: Noah — 棚とパッケージ、300 人の試行（2026-11-21）

本人の決定（11-19〜21。[07](../../docs/structure/07-decisions-from-minutes.md)）: 領域ごとのパッケージ、1 つの仕事を最後までやる組合せ、今動かせる物だけ、入口の棚は「稼ぐ・仕事を省く」「教育」「暮らし」、無料は 6 枚までつなげる、まず 300 人に試してもらう。設計は [docs/noah/spec-110-shelf.md](../../docs/noah/spec-110-shelf.md)（110〜113 が、同じ仕様書の章を分けて使う）と [docs/noah/trial-300.md](../../docs/noah/trial-300.md)（114）。型契約と参照実装は docs/contracts/noah-shelf-v1.ts、試験は docs/design-validation/noah/noah-shelf.test.mjs と validate-noah-shelf-v1.py。

| 1 | L5・L8 に足す | 110 | [110-noah-shelf.md](110-noah-shelf.md) | 棚とカード: カードの形、載せる条件（今動かせる物だけ）、運営が動かして確かめる、`/noah/ready` の棚、運営の画面 |✅ [#353](https://github.com/k999ln/rock/pull/353) |
| 2 | —（出した後） | 111 | [111-noah-shelf-rank.md](111-noah-shelf-rank.md) | 実績の並び（学習なし）、見せた記録、カードをタイムラインへ流す |✅ [#355](https://github.com/k999ln/rock/pull/355) |
| 2 | —（出した後） | 112 | [112-noah-package-chains.md](112-noah-package-chains.md) | 家の端末のカード、工程をつなぐカード、札の候補、工程の計画へのつなぎ | |
| 2 | —（出した後） | 113 | [113-noah-plan-limits.md](113-noah-plan-limits.md) | つなげる数を料金ごとに（無料 6 枚・有料 50 枚。数えるのはカード） |✅ [#357](https://github.com/k999ln/rock/pull/357) |
| 2 | 出した直後 | 114 | [114-noah-trial-300.md](114-noah-trial-300.md) | 300 人の試行: 経路の札、段を終えたかの判定、本人の報告（売れた件数・手取り・掛けた分） | ✅ 試行を記録する仕組み（[旧PR #354](https://github.com/k999ln/rock/pull/354)）。初回売上の招待制実装と模擬検証は [PR #101](https://github.com/iceiceice999/rock/pull/101)。300人の実ユーザー試行、実顧客への納品、銀行着金は未確認。限定読み取り・模擬フローを実受入としない ✅ [一人ひとりのAgentと初成果・再依頼の受入](../../docs/noah/shared-compute-business.md#すべての人に一人ひとりのagentを)を設計に反映（[PR #136](https://github.com/iceiceice999/rock/pull/136)）。 ✅ 成果を経路のカードと試行に入った後に結び付けて数え、300 人の到達を運営が確定する（定期便は確定の次の月から。既定案。[PR #221](https://github.com/iceiceice999/rock/pull/221)。本番の migration 0068 は未適用）。 ✅ [法人研修の5人用匿名観察票とローカル集計](../../docs/noah/training-pilot.md)をmainへ直接反映。実利用者試行は未実施。 |
| 3 | 一般公開の時に出る | 115 | [../../docs/noah/spec-115-pin-grid.md](../../docs/noah/spec-115-pin-grid.md) | ピンタレスト風のホーム: 今動かせる Agent のグリッド、ボードへ保存・公開・フォロー、学習なしの並び（X の作りの形・Reddit hot・Pixie） |✅ [#375](https://github.com/k999ln/rock/pull/375) |

カードを動かして確かめる事（[カード案](../../docs/services/noah-shelf.md) の 12 枚）、投稿・動画・人への連絡、切り替えを開ける事、本番の migration は、task ではなく本人と運営の作業。

## Agent収集

| 120 | [120-noah-agent-collection.md](120-noah-agent-collection.md) | 4出所のAgent継続収集・再開・Noahへの自動掲載 | ✅ 継続収集と公開MCP接続を現mainへ統合。[PR #7](https://github.com/iceiceice999/rock/pull/7) でSites205の接続→実処理→保存→再表示を本番受入。全掲載Agentの実行受入は残り。収集の運用残件はtask125-scout ✅ Harvest Gateの審査済み紹介を既存の収集機へ接続（mainへの直接反映）。 ✅ MCP Sequential Thinkingを公式npmパッケージに付け替え、固定版2.2.0の既存クラウド実行へ接続（mainへの直接反映）。 |
| 121 | [121-noah-collect-more.md](121-noah-collect-more.md) | 集める場所を増やす（HN・GitHub MCP・HF MCP Space・npm・Docker・awesome一覧・Smithery、Codexが読むX/Reddit/Bluesky）・新しく使いやすい順・握手済みの系列を一覧へ自動で入れる | ✅ #385（本番の配備は Codex）。✅ 成人向けAgentの掲載と検索 [PR #156](https://github.com/iceiceice999/rock/pull/156)。✅ 顔の差し替えを含む掲載と用途別検索 [PR #157](https://github.com/iceiceice999/rock/pull/157) |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 58 / 569 通りの部品がそろった。3段目の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。ボタンの見直しは[PR #487](https://github.com/iceiceice999/rock/pull/487)。追加の部品は実機検証待ち。配備・収益なし |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 273 / 569 通りの部品がそろった。3段目の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。配備・収益なし |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 273 / 569 通りの部品がそろった。3段目の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。配備・収益なし |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 273 / 569 通りの部品がそろった。3段目の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。音声と縦動画は[PR #498](https://github.com/iceiceice999/rock/pull/498)。配備・収益なし |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 273 / 569 通りの部品がそろった。3段目の回の保存・実行は [PR #481](https://github.com/iceiceice999/rock/pull/481)。束 2 の選択・入れ替えは[PR #483](https://github.com/iceiceice999/rock/pull/483)。稼ぐボタンは[PR #484](https://github.com/iceiceice999/rock/pull/484)。SNSの投稿準備は[PR #486](https://github.com/iceiceice999/rock/pull/486)。デジタル商品は[PR #491](https://github.com/iceiceice999/rock/pull/491)。小さな道具は[PR #493](https://github.com/iceiceice999/rock/pull/493)。応募と納品は[PR #494](https://github.com/iceiceice999/rock/pull/494)。音声と縦動画は[PR #498](https://github.com/iceiceice999/rock/pull/498)。問い合わせ返信は[PR #500](https://github.com/iceiceice999/rock/pull/500)。配備・収益なし |
| 122 | [122-noah-business-blueprints.md](122-noah-business-blueprints.md) | 稼ぎ方の設計図（分類表から433件・工程の種類と理由・確かめたエージェントだけ当てる・アカウントを作る順・Eveが作る物・稼いだ分だけの予算・続けるか止めるか） | 1段目 #391 ／ ✅ 何を待つか・工程の段・審査者の説明画面 [PR #25](https://github.com/iceiceice999/rock/pull/25)・[旧 PR #424](https://github.com/k999ln/rock/pull/424) ／ 2段目は 273 / 569 通りの部品がそろった。3段目は回の保存・日次の実行 [#481](https://github.com/iceiceice999/rock/pull/481)、選択・停止 [#483](https://github.com/iceiceice999/rock/pull/483)、稼ぐボタン [#484](https://github.com/iceiceice999/rock/pull/484) と「仕事を作る」 [#502](https://github.com/iceiceice999/rock/pull/502) を実装。未確認の部品と条件は [415 の結果表](415-earn-engine-daily-run.md) を参照。設定は既定で閉。配備・収益なし |
| 123 | [123-noah-all-agents-usable.md](123-noah-all-agents-usable.md) | 約7万件のうち使える物を全部使えるようにする（握手済み17,046系列の本番投入・量産の系列・OAuth/鍵・手元の配布のクラウド実行・説明の日本語化・全画面の言語切替・日本語の規約） | 進行中。公開MCPの自動接続・限定本番受入 [PR #7](https://github.com/iceiceice999/rock/pull/7)、CLI6種の実装統合 [PR #12](https://github.com/iceiceice999/rock/pull/12)。全掲載Agentの実行対応、OAuth/鍵、本番CLI全体は未受入。6種の実モデル個別成功はPR #19に記録。無料3種の本番受入はtask125。✅ 11月25日の2,428件再調査・設計反映（[PR #79](https://github.com/iceiceice999/rock/pull/79)） ✅ 公開ストアのヘッダー、料金案内、カテゴリの説明、ガイド、ホーム特集を共通言語へ接続（2026-12-05、mainへ直接反映）。 🔶 §2.7のメニュー・計算資源共有・eSIMなどを6言語へ接続。全画面の文言の翻訳は継続。 |
| 124 | [124-noah-teikibin-ledger.md](124-noah-teikibin-ledger.md) | 定期便の台帳（入金・費用・寄与の記録、月の締め、作業料と等分、有料の差し引き、振込の一覧、物の割当） | 🔶 台帳と画面 [PR #410](https://github.com/k999ln/rock/pull/410)（切り替えは閉。開ける前に要る事は仕様の 12 章）。2026-12-04 開け方（鍵・表）・同意した金額・一覧の頁・締めの送り直しと訂正（migration 0071 は本番未適用。[PR #230](https://github.com/iceiceice999/rock/pull/230)）。「送った」の印を一部実装（[PR #453](https://github.com/iceiceice999/rock/pull/453)。設定は閉じたまま） |
| 125 | [125-noah-cloud-agents.md](125-noah-cloud-agents.md) | CLIの管理クラウド・提供元への直接接続・Noah内で実行 | ✅ 固定6種 [PR #12](https://github.com/iceiceice999/rock/pull/12)、無料Worker/共通成果 [PR #18](https://github.com/iceiceice999/rock/pull/18)。Sites210でMemory/Filesystem/Thinkingの画面全閉鎖後の保存・再表示・download、停止/再送/別owner拒否を受入。[PR #19](https://github.com/iceiceice999/rock/pull/19) のLinux実モデル6種の成功例/失敗例・公開209 Pixel記録も保持。✅ 公式PythonのTime・boss面接準備・Hermes計画は [PR #30](https://github.com/iceiceice999/rock/pull/30) と分離/モデル補正 [PR #32](https://github.com/iceiceice999/rock/pull/32) でSites216の実行・全閉鎖中の保存・downloadを受入。Containersは未契約。受入記録・添付注記補正 [PR #21](https://github.com/iceiceice999/rock/pull/21)  ✅ 接続可能な公式CLIの検索 [PR #23](https://github.com/iceiceice999/rock/pull/23)。✅ トップのMemoryの公式Tool応答と成果保存を修正・回帰検証（[PR #95](https://github.com/iceiceice999/rock/pull/95)）。修正版Workerの配備とスマホ実機は未受入 ✅ Agent別のトークン目安と入力・出力の結果表示（mainへの直接反映）。 ✅ Sequential Thinkingを公式ツールで直接実行し、モデル消費0（mainへの直接反映）。 |
| 125 | [125-noah-scout.md](125-noah-scout.md) | Noah が自分で探す（GitHub の急に伸びた repo・Agent の道具の話題・Product Hunt、Codex の Luna Max が毎日 X を読んで配布元まで理解した「Noahが読んだ」）・Switch を載せる・iceiceice999/rock への移行 | ✅ 自律収集の移植 [PR #13](https://github.com/iceiceice999/rock/pull/13)・停止調査 [PR #15](https://github.com/iceiceice999/rock/pull/15)・本番収集の復旧 [PR #16](https://github.com/iceiceice999/rock/pull/16)・チェックポイントのタイムアウト修正 [PR #26](https://github.com/iceiceice999/rock/pull/26)。✅ 「Noahが読んだ」のファイル掲載と Switch を移植（[正本 PR #34](https://github.com/iceiceice999/rock/pull/34)・[旧PR #426](https://github.com/k999ln/rock/pull/426)）。🔶 全体実行と実掲載の分離・2時間鮮度計測（run #102/#103 を回帰例）はPR提出中。Luna Max の毎時監視へ移行済み。24時間の鮮度維持・新リポジトリへの実行先移行・Xの7日継続掲載は未確認。✅ 定期収集の正本切り替え [PR #156](https://github.com/iceiceice999/rock/pull/156)。✅ 配布元を確認した9件を追加 [PR #157](https://github.com/iceiceice999/rock/pull/157)。✅ 世界の成人向け創作・案件応募・商品出品の多言語巡回と11件の追加 [PR #162](https://github.com/iceiceice999/rock/pull/162)。✅ 12月4日の定期起動と公開を2回確認 [PR #178](https://github.com/iceiceice999/rock/pull/178)。🔶 投稿の収集が11-27〜12-04に毎回0件だった理由の特定と直し（Blueskyの公開の検索をクラウドで読む・XとRedditは自動では読まない・毎日の記録。[PR #222](https://github.com/iceiceice999/rock/pull/222)。7日続けての掲載はmainに入って動いた後に確かめる） |
| 126 | [126-noah-packages-first.md](126-noah-packages-first.md) | ホームでパッケージ（1 つの仕事を最後までやる組合せ）を単発 Agent 一覧の上に置く。Eve が Switch の部屋の形を手本に組む | 指示書を現mainへ統合 [PR #13](https://github.com/iceiceice999/rock/pull/13)。✅ 単一ボタンの開始・月間成果・接続枠案の設計（[PR #79](https://github.com/iceiceice999/rock/pull/79)）。✅ 3.1 Eve の組み方（仕事の型 9 つ・本番の一覧で組んだ下書き 9 枚、うち 2 工程以上 4 枚。最初のカード 17 枚のうち本番にある Agent は 2 枚。[PR #236](https://github.com/iceiceice999/rock/pull/236)）。✅ 3.2 画面（パッケージの列と中身。PC のホームでは Agent 一覧の直前と本人確認済み。ストア特集は「学ぶ」に移す。棚が開いている時に出す。[PR #239](https://github.com/iceiceice999/rock/pull/239)）。✅ 3.3 動かす（役割の順に頼む・受け渡し・人が押す所で止まる・同じ Agent 2 回まで・次の候補。[PR #240](https://github.com/iceiceice999/rock/pull/240)）。3.4 公開は準備まで（開ける前の確かめの台本と手順。切り替えは閉。開けるのは本人の答えの後。[PR #241](https://github.com/iceiceice999/rock/pull/241)）。✅ 3.5 完了条件・記憶した結果の再検証・古い応答の破棄（[PR #554](https://github.com/iceiceice999/rock/pull/554)） |
| 127 | [127-noah-live-agent-families.md](127-noah-live-agent-families.md) | 786系列の接続・本番稼働記録・利用可能一覧の更新 | ✅ 初回本番受入5系列・残り接続継続（PR #28 / #33） |
| 128 | [128-noah-agent-explain.md](128-noah-agent-explain.md) | 全部の Agent の説明画面（押した先に「何を渡すと、何が、どの順で返るか」を段の図で出す・道具に札を付ける・17,046 系列の札付けと確かめ・PR #424 を iceiceice999/rock へ移す） | ✅ 詳細画面と手元の札付け・目視集計を実装 [PR #27](https://github.com/iceiceice999/rock/pull/27)。記事に沿った画面と札用の表は [PR #45](https://github.com/iceiceice999/rock/pull/45)。20件の原因点検と札付けの修正は [PR #47](https://github.com/iceiceice999/rock/pull/47)。0060 がない状態で札なしの段を出す対応は [PR #48](https://github.com/iceiceice999/rock/pull/48)。再採取・実データの札数と割合・本番 D1・一般公開・200 系列の目視は [9 章](128-noah-agent-explain.md#9-graph-engineering-with-claude-の使い方)。CallMCP の用途・依頼例・提供元の料金は [PR #41](https://github.com/iceiceice999/rock/pull/41)。 Claude v2 の道具一覧と公開受入は [PR #52](https://github.com/iceiceice999/rock/pull/52)。道具定義の再取得は [PR #65](https://github.com/iceiceice999/rock/pull/65)。 初回接続・依頼導線の実装は [PR #91](https://github.com/iceiceice999/rock/pull/91)。 見ただけでやる事がわかる詳細（最初から開く・こんな事を頼めます・使い方・安全）と道具の写しの取り直しは [PR #130](https://github.com/iceiceice999/rock/pull/130)（[9.7](128-noah-agent-explain.md#97-見ただけでやる事がわかる詳細2026-11-28)・[9.8](128-noah-agent-explain.md#98-道具の定義の写しを取り直す2026-11-28)）。説明と道具の説明の日本語（掲載 212 系列）は [PR #131](https://github.com/iceiceice999/rock/pull/131)（[9.9](128-noah-agent-explain.md#99-説明の日本語の-1-行2026-11-28)）。 見つかった物（GitHub など）の詳細の日本語は [PR #132](https://github.com/iceiceice999/rock/pull/132)（[9.9](128-noah-agent-explain.md#99-説明の日本語の-1-行2026-11-28)）。 12-04 の追い付き（説明 335 系列・見つかった物 89 件・道具の写し 235 系列）は [PR #186](https://github.com/iceiceice999/rock/pull/186)。Worker の大きさの直し（調べ物の索引を Worker の外へ。9,926 → 7,384 KiB）は [PR #194](https://github.com/iceiceice999/rock/pull/194)。道具が 11 個以上の掲載中の 70 系列の写しは [PR #195](https://github.com/iceiceice999/rock/pull/195)。説明の日本語の 1 行を収集機が書く（毎日の追い付きをやめる。既定は止めてある）のは [PR #196](https://github.com/iceiceice999/rock/pull/196)。 task 146 で入力なしで動いた 255 系列の札付け（札 24 系列・30 道具、図が出る系列 0。決まった規則の確かめ役・台帳・公開前の下見・200 系列の一覧）は [9.10](128-noah-agent-explain.md#910-task-146-で動いた系列に札を付ける2026-12-04)（[PR #223](https://github.com/iceiceice999/rock/pull/223)。入力の表で動いた 52 系列・本番 D1・公開・200 系列の目視は残り）。 |
| 129 | [129-noah-ux-debug.md](129-noah-ux-debug.md) | Noah の全機能を知らない人の目で確かめて直す（全体の上限・公平な枠・設定を返さない・本番の一周・未確認の165件・44px・サインインの行き先・Mac だけの画面・検索の続き・repository-map の正本） | 🔶 調べと 1 回目の直し（Claude、2026-11-22。[ux-audit](../../docs/noah/ux-audit-2026-11-22.md)）。D1・D3・D4・D7・D9・D10・D11 は済み（[PR #43](https://github.com/iceiceice999/rock/pull/43)、2026-11-24 に本番で確かめた）。D12 は済み（2026-11-26）。D2（1 人の分は相手の枠の 3 分の 1）・D7（全部の画面の 44px。390px・1280px）・D8 の残り 2 つと、本番の確かめの道具（`npm run noah:prod:check`）は済み（2026-11-27、[PR #127](https://github.com/iceiceice999/rock/pull/127)）。D6（167 件を本番で 1 件ずつ確かめた。動く 73。[PR #126](https://github.com/iceiceice999/rock/pull/126)）。残りは D2 の Turnstile（本人の判断）・D5 の実機の行・D6 の握手が通らない 9 件の外し（審査者）・D13（本人の許可）。✅ 研修Agent詳細での動画再生、シアタータブ撤去と保存導線（[PR #53](https://github.com/iceiceice999/rock/pull/53)）。✅ EveとAgentエンジニアリング、無料クラウドの相談と回答表示（[PR #56](https://github.com/iceiceice999/rock/pull/56)）。✅ 共通メニューへ統一し重複する横タブを撤去（[PR #85](https://github.com/iceiceice999/rock/pull/85)、公開前検証中）。✅ Agent詳細の共通雛形・Noah全体の表示モード（[PR #90](https://github.com/iceiceice999/rock/pull/90)）。✅ 接続対応Agentの口コミID解決（[PR #94](https://github.com/iceiceice999/rock/pull/94)）。✅ プロフィールのロゴとスマホのAgentカードのスワイプ（[PR #152](https://github.com/iceiceice999/rock/pull/152)）。✅ スマホの1枚表示とカード内の接続（[PR #153](https://github.com/iceiceice999/rock/pull/153)）。✅ スマホの左右スワイプ判定を修正（[PR #163](https://github.com/iceiceice999/rock/pull/163)、WebKitで確認、iPhone実機と本番は未確認） ✅ スマホ版ホームの縦長2列と下部ナビゲーションを実装（2026-12-05、mainへ直接反映）。 ✅ スマホ版はヘッダー直下から表紙、先頭4枚＋全幅の構成に修正。絞り込みと相棒ガチャはヘッダーの操作にまとめた（mainへ直接反映）。 ✅ 残量リングとプロフィールを共通メニューに統合し、言語を共有（[0d51f8f2](https://github.com/iceiceice999/rock/commit/0d51f8f246a40d10fb7954b01c6f4fb4182dee40)）。 ✅ スマホ版ヘッダーと下部3ボタンの寸法を添付画面から反映（mainへ直接反映）。。✅ Agent詳細の自動推薦欄を外し、表紙動画を無音自動ループに変更（`a0bd12d9bb`）。✅ 各Agentの用途図解と掲載情報の順を共通化（`614a4edad0`）。✅ 公開経路と受け取り箱、44px、端末・販売管理の回帰修正（PR #373） |
| 130 | [130-eve-si-agent-engineering.md](130-eve-si-agent-engineering.md) | Eve（eve.si）のエージェントエンジニアリング（組み合わせファイルと検査、つなぎ目の変換、試運転、需要の台帳、探索と発見、採点と作り直し、作者の受け取り） | 🔶 段 1〜6・画面・API・本物の候補の確かめ（通過 0）・Eve の部品 11 個（すべて通過）・需要の台帳 2 件・A8.net の組み合わせ（本番に出せる）・本番の実行役と最初の回は済み（Claude、2026-11-25。PR #49・#61・#62・#66・#78）。最初の回は本人の番（A8.net の登録 → 媒体 → 提携の申請 → 公開 → CSV → 入金）で止まっている  ✅ Eveの相談と組み合わせ提案 [PR #49](https://github.com/iceiceice999/rock/pull/49)、相談結果の保存 [PR #57](https://github.com/iceiceice999/rock/pull/57)、Eveの設計相談 [PR #58](https://github.com/iceiceice999/rock/pull/58)、✅ 成果地点と入金後の作者分 [PR #61](https://github.com/iceiceice999/rock/pull/61)、✅ 仕事別の収益明細 [PR #67](https://github.com/iceiceice999/rock/pull/67)、✅ ブラウザー保存先 [PR #68](https://github.com/iceiceice999/rock/pull/68)。✅ 開発資金・収益予測・定期便の[設計レビュー](../../docs/services/eve-noah-agent-fund.md)（監査補正済み・実装は未着手、[PR #100](https://github.com/iceiceice999/rock/pull/100)） ✅ 端末保存のEveチャットと設計案の下書き保存 [PR #119 / #120](https://github.com/iceiceice999/rock/pull/119)。✅ 参加型計算の月額契約、同意した別アカウントのAndroid／Linux端末での公開英文分類、結果の検収を実装（[PR #121](https://github.com/iceiceice999/rock/pull/121)）。本番課金・実機受入は未実施。 ✅ Eveから別利用者の端末への複数工程の依頼・独立検収と、本人限定の無料試験（[PR #122](https://github.com/iceiceice999/rock/pull/122)）。 ✅ [参加型計算の事業設計](../../docs/noah/shared-compute-business.md)（4枚のメモとeSIM導入の訂正を反映。運営の専用クラウドが管理し、各自の端末で主計算）・[Agentの公式と成立条件](../../docs/services/eve-si.md#agentの公式)・[画面・API・ER図](../../docs/noah/business-er.md)・[端末提供者への還元](../../docs/structure/05-business.md#端末提供者への還元)（設計のみ、[PR #124](https://github.com/iceiceice999/rock/pull/124)） ✅ [工程別モデル選択と7ジャンルのデータ設計](../../docs/noah/agent-models-and-data.md)（[PR #124](https://github.com/iceiceice999/rock/pull/124)） ✅ [プラグインの追加・送信・返却・解除と4つの実行先](../../docs/noah/shared-compute-business.md#プラグインを追加してから解除するまで)（[PR #124](https://github.com/iceiceice999/rock/pull/124)） ✅ 4枚と相談内容の照合・公式と分配条件の事業設計書追補 [PR #124](https://github.com/iceiceice999/rock/pull/124)。 ✅ 個人利益90％／10％と300人の定期便・期限付き最低給付の設計案 [PR #124](https://github.com/iceiceice999/rock/pull/124)。 ✅ 生活必需品の定期便・eSIM月800円とAgentの平均利益・必要件数の[300人比較](../../docs/noah/shared-compute-business.md#生活必需品の定期便とesim月800円)（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。 ✅ 成果の採否と次の独立検収、eSIM両案の試算・比較試験を統合（[PR #124](https://github.com/iceiceice999/rock/pull/124)）。 ✅ Noah掲載テンプレートの設計記録 [PR #151](https://github.com/iceiceice999/rock/pull/151) ✅ Agent別の開発費・配当の[ローカル試算](../../docs/noah/agent-fund-trial.md)（[PR #174](https://github.com/iceiceice999/rock/pull/174)）、事業設計への反映（[PR #179](https://github.com/iceiceice999/rock/pull/179)）。 ✅ Agent Engineeringの設計雛形・実モデル選定・Noah用ZIP生成（[PR #168](https://github.com/iceiceice999/rock/pull/168)、公開前の統合検証中）。 ✅ スマホでEveの設計を保存し、Noahの同じAgentに再依頼する画面・APIを追加（[PR #199](https://github.com/iceiceice999/rock/pull/199)）。 ✅ 個人Agentの文章処理と成果受領（[PR #200](https://github.com/iceiceice999/rock/pull/200)）。 ✅ Agent管理の日本語・英語切替（[5db3ff5](https://github.com/iceiceice999/rock/commit/5db3ff5)）。 ✅ ファンドのお金を動かさない段（PAPER）: Agent ごとの見込みと実績・お金を賭けない予測の記録と答え合わせ・止めても動かない帳簿の値（運営の画面 `/noah/review/fund`、[設計の 2026-12-04 の節](../../docs/services/eve-noah-agent-fund.md)、指示書 4.11、[PR #229](https://github.com/iceiceice999/rock/pull/229)）。実際のお金と本番 D1 の 0070 は許可の後。 ✅ エージェントエンジニアへの支援の記録の段: Agent ごとの利用量（同じ仕事の記録から読む）と計算量あたりの稼ぎ・作者ごとの支援の候補（運営の画面 `/noah/review/support`、[設計の 2026-12-04 の節](../../docs/services/eve-noah-agent-fund.md)、指示書 4.13、[PR #233](https://github.com/iceiceice999/rock/pull/233)）。支援金とみなし取り分の請求は、指示書 7 章の問い 4・5 の後。 ✅ 独立した「Eve」メニューと旧相談URLの引継ぎ（[bbb6444](https://github.com/iceiceice999/rock/commit/bbb6444175afada02b228955e142f281c91748ed)）。 ✅ 相談から作る自分用AgentのクラウドLLM選定・実行・記録（[c3e55a4017](https://github.com/iceiceice999/rock/commit/c3e55a4017)）。 ✅ Eve本体がAgentをビルドする作業のLLM選定と手順生成（[34be8c03e0](https://github.com/iceiceice999/rock/commit/34be8c03e0)、Sites 332）。  ✅ ホームで準備したOllamaモデルをEveのビルドに利用し、相談JSONから設計を再開（[main bb97365362](https://github.com/iceiceice999/rock/commit/bb97365362)）。  ✅ [文章の設計案を読み込んで確認後にビルド](130-eve-si-agent-engineering.md#2026-12-05-文章による設計案の読み込み)（mainへ直接反映）。  ✅ [本人用Agent詳細を公開Agentと共通の構成にする](130-eve-si-agent-engineering.md#2026-12-05-本人用agentの共通詳細)（mainへ直接反映）。。✅ 接続済み・取り込み済み・配布版の共通詳細（mainへ直接反映）。✅ トラと入力欄のビルド入口、作成後の操作（mainへ直接反映） ✅ 右上メニューのEveから新しい設計相談を開く（`6890f702e`）。。✅ Eveヘッダーに開発途中のAgentを集約（mainへ直接反映）  ✅ 2026-12-15 設計から試運転・反応の確認（PR #379） ✅ 作成アシスタント（PR #380） ✅ 試験例（PR #381）  ✅ 相談から端末内で手順を組み、試して再利用。未割当の工程は確認後に試作を依頼（[実装 8c7138a79](https://github.com/iceiceice999/rock/commit/8c7138a7920ae2e93ee0de08beadcde7f637cd0a)、端末内の例題と画面試験） |


| 132 | [132-noah-revenue-pack-phone.md](132-noah-revenue-pack-phone.md) | 本人無料収益3担当・Mac非依存・携帯とPCの共通Noah | ✅ 3周検証と良否記録。品質/UI修正・公開受入は未完了 [PR #76](https://github.com/iceiceice999/rock/pull/76) |
| 136 | [136-noah-registration-ux.md](136-noah-registration-ux.md) | Agent利用中の情報登録・再利用、保存/送信/料金の説明 | ✅ 実装・合成APIで390px/1280px確認・全体検証 [PR #63](https://github.com/iceiceice999/rock/pull/63)。初回UXはPR #80で統合。本番外部登録は未実施  ✅ 保存情報の再入力抑止・Safari/Chrome自動入力 [PR #82](https://github.com/iceiceice999/rock/pull/82)（Chrome実画面・全体verify成功、未公開）。✅ 相棒ガチャ、呼び名の保存・再利用、登録と仕事に合わせた仕草・台詞をChromeの390px・1280pxおよび全体検証で確認（[PR #155](https://github.com/iceiceice999/rock/pull/155)） ✅ `/aries` の連絡先自動入力と保存をChromeの390px・1280pxで確認（`f5bf20a872`）。 ✅ ガチャ後の連絡先自動入力と明示保存をChromeの390px・1280pxで確認（mainへ直接反映）。 |
| 131 | [131-noah-pin-scenes.md](131-noah-pin-scenes.md) | 約1.7万件のピンに日本語の題と資料の図解（バージョン TAKE。図解はしょうへいさんの Motion Prompt の図解パック（MIT）の書き写し。Luna Max が説明から 24 種類の図を選んで札を書く・確かめ・200件の目視で95%・本番 migration は本人の許可後。バージョン 1 の場面の絵は枝 `claude/noah-pins-version-1`） | 保存・生成・審査は main。審査者の一覧と詳細への接続は [PR #109](https://github.com/iceiceice999/rock/pull/109)。実データの審査は 0 / 200 件。本番 D1 と一般公開は未実施。ホームのカードの保存と「…」を、全部のカードで PC は乗せた時だけ・スマホは右下の「…」からにしたのは [PR #132](https://github.com/iceiceice999/rock/pull/132)（[spec-115 の 9 章](../../docs/noah/spec-115-pin-grid.md)）。 |
| 137 | [137-noah-pin-videos.md](137-noah-pin-videos.md) | ピンの動画: 格好いい AI 動画（Higgsfield。本人は許可を取ってあると言った）を集め、5〜8 秒・縦 3:4・音なしのループ（GIF と同じ見た目の mp4）にして、Agent ごとに中身で割り当てる。カードは題名だけ。無作為の 200 件で 95% 以上が合うまで一般には出さない | ✅ 本人提供の17本を手動割当（[PR #159](https://github.com/iceiceice999/rock/pull/159)）。✅ ホーム初期表示の先頭に配置（[PR #160](https://github.com/iceiceice999/rock/pull/160)）。✅ 16:9の動画とAgent名を表示（[PR #161](https://github.com/iceiceice999/rock/pull/161)）。✅ LTX Motion Studioの詳細を720p表紙と用途図解に変更（`1b9f94d570`）。✅ [LTX実行先と追加済みの表示](137-noah-pin-videos.md#2026-12-06-実行先と追加済みの表示)（`a6d72d14db`、公開387）。✅ 動く表紙17本のGIF・WebPを高画質化（`614a4edad0`） |
| 137 | [137-noah-pin-videos.md](137-noah-pin-videos.md) | ピンの動画: 格好いい AI 動画（Higgsfield。本人は許可を取ってあると言った）を集め、5〜8 秒・縦 3:4・音なしのループ（GIF と同じ見た目の mp4）にして、Agent ごとに中身で割り当てる。カードは題名だけ。無作為の 200 件で 95% 以上が合うまで一般には出さない | ホームの先頭に先行13本を表示し、6本を既存詳細へ接続する変更を提出（[PR #158](https://github.com/iceiceice999/rock/pull/158)）。全件の割り当て・審査は未実施。 |

| 139 | [139-main-public-pages.md](139-main-public-pages.md) | 現mainのNoah/Eveに必要な公開ページへ限定・旧URL転送・審査担当認証 | ✅ 第244版で公開。対象40試験・本番30経路を確認。公開記録は [PR #81](https://github.com/iceiceice999/rock/pull/81)。✅ Runner接続承認の404修正 [PR #87](https://github.com/iceiceice999/rock/pull/87)（公開検証中）。✅ [星座URL12件](139-main-public-pages.md#noahの星座名url) を Sites v251 で公開（[PR #89](https://github.com/iceiceice999/rock/pull/89)）。 | ✅ 入口の統合 [PR #137](https://github.com/iceiceice999/rock/pull/137)

| 140 | [140-noah-home-search.md](140-noah-home-search.md) | ホーム・検索・タイムライン・プロフィールの重複入口を統合 | ✅ 実装・対象試験成功。全体検証・公開記録は [PR #84](https://github.com/iceiceice999/rock/pull/84)。✅ 全画面の左ナビ・下タブ撤去と上部メニュー統一 [PR #93](https://github.com/iceiceice999/rock/pull/93)（対象試験・390px/1280px確認済み、公開記録はPR）  一覧重複の撤去・単一グリッド化は [PR #97](https://github.com/iceiceice999/rock/pull/97)（第254版で公開確認）。  ✅ 既存推薦規則への接続・連続スクロール実装/対象試験48件成功、第256版でスマホ・PCの連続表示を確認 [PR #99](https://github.com/iceiceice999/rock/pull/99)。  ✅ 戻る導線をロゴへ統一・詳細表紙とヘッダーを連続表示（[PR #102](https://github.com/iceiceice999/rock/pull/102)、関連42試験・390px/1280px確認済み、公開前）。 ✅ 詳細先行表示・タイガー統一・全件初期表示・不足情報の報告（[PR #104](https://github.com/iceiceice999/rock/pull/104)、関連80試験と390px/1280px確認済み、全体検証中）。 ✅ オフライン専用タイガー・オンライン読込分離・詳細取得軽量化（[PR #105](https://github.com/iceiceice999/rock/pull/105)、関連25試験・390px/1280px確認済み、全体検証/公開記録はPR）。  ✅ 一行タブ・対象詳細読取・動画反転文字（[PR #106](https://github.com/iceiceice999/rock/pull/106)、全体verify成功・390px/1280px確認、公開記録はPR）。 ✅ 購入カタログとタイムラインを統合（[PR #113](https://github.com/iceiceice999/rock/pull/113)、対象試験・390px/1280px確認、全体検証と公開記録はPR）。 ✅ 登録情報の「← タイムライン」撤去（[PR #116](https://github.com/iceiceice999/rock/pull/116)、390px/1280px確認、全体検証・公開記録はPR）。 | ✅ Toolと収益業務パックの入口 [PR #138](https://github.com/iceiceice999/rock/pull/138) ✅ プロフィールの表示と登録編集の整理 [PR #139](https://github.com/iceiceice999/rock/pull/139) ✅ 表示名・画像の編集 [PR #140](https://github.com/iceiceice999/rock/pull/140) ✅ ヘッダーの三点メニュー [PR #141](https://github.com/iceiceice999/rock/pull/141) ✅ 無料クラウドの利用枠リング [PR #142](https://github.com/iceiceice999/rock/pull/142) ✅ プロフィールの残量・リセット時刻 [PR #143](https://github.com/iceiceice999/rock/pull/143) ✅ 読み込みロゴとプロフィールへの入口集約 [PR #144](https://github.com/iceiceice999/rock/pull/144) ✅ 反時計回りの読み込みロゴ [PR #145](https://github.com/iceiceice999/rock/pull/145) ✅ ココナラの共通詳細 [PR #146](https://github.com/iceiceice999/rock/pull/146) ✅ AgentとToolの詳細統一 [PR #147](https://github.com/iceiceice999/rock/pull/147) ✅ 収益Agentの共通詳細とTool配色 [PR #148](https://github.com/iceiceice999/rock/pull/148) ✅ ココナラのEnzo’s準拠の詳細構成 [PR #149](https://github.com/iceiceice999/rock/pull/149) ✅ タイムラインで開く詳細の統一 [PR #150](https://github.com/iceiceice999/rock/pull/150) ✅ 三点メニューとプロフィールの4分類 [PR #165](https://github.com/iceiceice999/rock/pull/165) ✅ 分類ページ内での管理項目の切り替えとプロフィールの重複解消 [PR #166](https://github.com/iceiceice999/rock/pull/166) ✅ 4分類の本番ルート登録 [PR #167](https://github.com/iceiceice999/rock/pull/167) ✅ 「仕事・成果」と「Agent・ストア」を「Agent管理」に統合 [PR #168](https://github.com/iceiceice999/rock/pull/168) ✅ `/aries` の登録情報と操作の設定を外し、保存情報の管理を端末・接続へ移動（`b8cc08bec6`）。 ✅ タイムラインのPC表示を5列に調整（mainへ直接反映）。 ✅ 「実行中のAgent」を「利用状況・クラウド」へ統合（[bbb6444](https://github.com/iceiceice999/rock/commit/bbb6444175afada02b228955e142f281c91748ed)）。 ✅ Ariesの管理機能を統合（mainへ直接反映、検証はtask 140）。 ✅ 右上のメニューと旧URLを本人用プロフィールへ整理（[56d8c57](https://github.com/iceiceice999/rock/commit/56d8c57c6ad2bfa8221d489473f37608ffb9c17b)）。 ✅ 興味タグ・同意後の利用履歴をおすすめ順へ反映（`7ac10a192`、設定 `6dbb2e7de`）。 ✅ 共通検索欄をホームだけに表示（`d858288b62`、Chrome 390px・1280px）。 ✅ 検索カードの幅と余白を共通一覧に揃え、[PR #212](https://github.com/iceiceice999/rock/pull/212) の外部Agent導線をmainへ直接反映。 ✅ 街角アンケートと配布版のダウンロード推移を実装、対象23試験成功（mainへ直接反映）。 ✅ ホームの検索を「なにが ほしい？」に統一（`ffa76f865b`）。 ✅ 端末・接続を操作の設定へ統合（`7f838813b5`）。 ✅ クラウド管理のプロフィールタブとアカウントメニューのホームを撤去（mainへ直接反映）。 ✅ 上部ナビのホームを撤去（mainへ直接反映）。 ✅ 公開ページのアカウントメニューを統一（mainへ直接反映）。 ✅ 右揃えのneuronカードとeSIM・みんなの計算への導線（mainへ直接反映）。 ✅ ホームの街角アンケートと投票受付を撤去（`8e0e8d4a4`）。 ✅ 街角アンケートをホームと「探す」から撤去（mainへ直接反映）。 ✅ PCホームと検索結果のカード列幅・下余白を復元（mainへ直接反映）。 ✅ 日次クラウド残量をneuronカードへ集約し、仕事・配給を計算資源共有へ移動（mainへ直接反映）。 ✅ スマホの2列表示と全画面表示の切り替えを回帰試験で確認（mainへ直接反映）。 |
| 141 | [141-noah-cowagent-guide.md](141-noah-cowagent-guide.md) | YouTubeのCowAgentガイドを現行Mac接続と最初の成果へつなぐ | [PR #111](https://github.com/iceiceice999/rock/pull/111)で実装。対象16試験成功。CI・マージ・公開確認は継続中。 |
| 141 | [141-noah-hardware-maintenance.md](141-noah-hardware-maintenance.md) | 機器を直すAgent（ドローンから全部のハードへ）。模擬JSONの説明器（PR #115）の次の段 | 🔶 完成 1 / 396（2026-12-04、Claude）。印刷キューの復旧を、Linuxの本物のCUPS 2.4.7で診断→承認して再開→読み戻しと試し印刷まで通し、Noahの詳細からSky MCP接続で繋げた（[記録](../../docs/noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json)）。印刷機はCUPSで作った役で、紙の印刷機とMacは未。12種の公開の道具の台帳とDJI Mini 4 Proの下調べ。[PR #220](https://github.com/iceiceice999/rock/pull/220) |

| 143 | [143-noah-work-materials.md](143-noah-work-materials.md) | 資料・固定条件・原文を残す検品・修正版の受け渡し。月額/共同計算とは別担当 | ✅ 今回の受入範囲を実装・検証。[PR #123](https://github.com/iceiceice999/rock/pull/123)。本番未公開。残件はtask本文 |

| 142 | [142-noah-goal-health.md](142-noah-goal-health.md) | 目的型のAgent「体調ノート」（ヘルスケア・無料。毎朝の体調を記録して週ごとに振り返る。記録は端末だけ） | 🔶 作った（Claude、2026-11-27、[PR #126](https://github.com/iceiceice999/rock/pull/126)）。目的・窓口・名前は本人の答えを待つ（既定で作った）。本番の確かめは公開の後。 |

| 144 | [144-noah-continuous-work.md](144-noah-continuous-work.md) | 予定実行・画面外通知・OAuth更新・環境に合う候補選定。task143の残る4機能 | ✅ 実装・追加27試験成功。ビルド/APIを含むverify後半も成功。GitHub全体CIはPR記録。[PR #123](https://github.com/iceiceice999/rock/pull/123)。本番v273で予定・通知有効。OAuth接続先の本番登録は[PR #135](https://github.com/iceiceice999/rock/pull/135) |

| 145 | [145-princeton-noah-eve.md](145-princeton-noah-eve.md) | Princeton 向けの Noah・Eve 英語ガイドとクラブ会議の相談例 | ✅ [PR #154](https://github.com/iceiceice999/rock/pull/154)。390px・1280pxで出典整理、研究検索、相談文の編集を確認。関連する農家紹介・定期便の設計とレビューは [PR #181](https://github.com/iceiceice999/rock/pull/181)（実地試行は未実施） |
| 146 | [146-noah-agents-all-usable.md](146-noah-agents-all-usable.md) | Noah の棚 786 件と道具の一覧を 1 件ずつ実際に動かし、全件の状態を確定して「使える」表示を実際と合わせる | 進行中。道具の一覧は全件に結果が付いた（本番の「動いた」307 件。入力の要る道具は表の 55 件のうち 51 件が動いた）。部品のカード 242 枚（困りごと 140 枚）。棚は Hugging Face の 155 件の状態と、利用可能 3 件（2026-12-04 06 時）まで。GitHub の 534 件は公開の状態だけ読んだ（見つからない 2 件）。動かす検査は未着手。[記録](../../docs/noah/acceptance-146-agents-20261204.md)、[PR #184](https://github.com/iceiceice999/rock/pull/184) |
| 153 | [153-noah-pain-first-entrance.md](153-noah-pain-first-entrance.md) | 困りごとから選ぶ入口、話から道を出す口、部品のカードへの記入、負の台帳の保存 | ✅ 実装（公開前。`/noah/pain`、負の台帳は R2）。Eve の相談の案への負の大きさの記入はまだ。main へ直接 push（2026-12-05、本人の指示。PR なし） |
| 154 | [154-agent-usability-study.md](154-agent-usability-study.md) | 外で広く使われているエージェント 100 個を出典付きで集め、構成する要素を数える | ✅ 調べ済み（[文書](../../docs/noah/agent-usability-study-20261204.md)。公式の直し案 1 つは本人の決定待ち）。main へ直接 push（2026-12-05、本人の指示。PR なし） |
| 155 | [155-eve-voice-device-check.md](155-eve-voice-device-check.md) | Eve の声の会話（端末内、割り込み）を、実機のマイクとスピーカーで確かめる | 🔶 ブラウザー（Chrome 158）で、端末内の日本語の聞き取りのデータを入れる所まで確認。実機は未着手 |
| 147 | [147-local-uncensored-llm.md](147-local-uncensored-llm.md) | 携帯と PC で動く小さい無検閲 LLM を入れる。候補の版・大きさ・SHA-256 を固定し、PC の Noah の一覧と Pixel の設定ファイルへ入れる手順（Opus 向けの指示書） | ✅ 2026-12-04 一部。PC の Noah に入れた（名前で選んだ時だけ・同意の後）。Pixel の Linux は合格の候補なし、OS は下書き。Mac・Pixel の実機は未完了。PR #204 |

| 148 | [148-company-order-intake.md](148-company-order-intake.md) | 会社のサイトに、仕事を受ける入口（会社受注の受付）を作る。第 1 段は、受付・運営の画面・利用者の「届いています」まで。お金は動かさない | 未着手。決めは [docs/noah/decisions-delegated-20261204.md](../../docs/noah/decisions-delegated-20261204.md) |

| 149 | [149-noah-lineage-tree.md](149-noah-lineage-tree.md) | Agent の家系図（第 1 段: 親・子・版をたどる図と、冬眠の印）。特徴の絵は第 2 段 | 一部（2026-12-05）。親・子・版をたどる関数（`lib/noah-lineage.ts`、PR #207）。元にした組み合わせの記録（作った時と、rentracks への書き足し）と、組み合わせと Agent の詳細の下の家系図（`components/noah-agent-lineage.tsx`。指示書 160 の 4.12。[PR #228](https://github.com/iceiceice999/rock/pull/228)）。第 2 段の特徴の絵（分野ごとの種族 11 の顔と、家系図の顔・何代目。[設計](../../docs/noah/agent-species.md)）は [PR #238](https://github.com/iceiceice999/rock/pull/238)（2026-12-05）。冬眠の印は未着手 |

| 150 | [150-noah-profile-card.md](150-noah-profile-card.md) | 人に見せるプロフィールカード（第 1 段: 本人が書く 4 つ・色・代表の Agent）。成果の数字と登録情報は出さない | 公開カードの土台は PR #206。✅ 本人用の作品一覧と公開カタログのローカル表示（`0a0de1d2f6`）。✅ ポートフォリオと公開リンク（`cee6bc92e6`）。✅ ヒーローと案内の囲みを外し、390pxと1280pxで確認（mainへ直接反映）。✅ 本人用プロフィールにクラウド4タブを統合（mainへ直接反映）。✅ 公開Toolの作品追加と自作Agentの表紙表示（mainへ直接反映）。作者紹介文の編集とAgent詳細から作者へのリンクは未実装。 ✅ 作成したAgentの入口をプロフィールへ集約（[bbb6444](https://github.com/iceiceice999/rock/commit/bbb6444175afada02b228955e142f281c91748ed)）。 ✅ プロフィール写真を共通ヘッダーに表示。初期表示は本人の相棒（[0d51f8f2](https://github.com/iceiceice999/rock/commit/0d51f8f246a40d10fb7954b01c6f4fb4182dee40)）。 ✅ 本人用プロフィールで所有者のAgent管理を表示（[56d8c57](https://github.com/iceiceice999/rock/commit/56d8c57c6ad2bfa8221d489473f37608ffb9c17b)）。 ✅ 本人用・公開プロフィールの検索欄を撤去（[c3a206c](https://github.com/iceiceice999/rock/commit/c3a206c67d0fbca12f779f8d9cd7534d231ad02d)）。 ✅ 利用状況・クラウドの画面を統合（`15efe9820f`）。 ✅ クラウド管理のタブ未指定URLを「残りの枠」へ転送（`7f31c89f6c`、公開版340）。 ✅ ポートフォリオの構成を参照画像に合わせ、390pxと1280pxの表示を確認（main へ直接反映）。 ✅ 作品一覧より下を横罫線と縦罫線で区切り、最下段の探索まで再構成（main へ直接反映）。 ✅ SNS・外部サイトのリンク編集と公開プロフィールへの表示（main へ直接反映）。 ✅ [追加したAgentの仕事場](150-noah-profile-card.md#2026-12-06-agentの仕事場)（`298821923b`、円卓 `5db47cc398`、公開393）。 |

| 170 | [170-noah-agent-characters.md](170-noah-agent-characters.md) | Agent ごとのキャラクター（色・かたち）と GIF の自動生成、Mac で動く軽い動画モデルの導入 | 🔶 途中（Claude、2026-12-04）。属性の式・動画モデルの表と選び方・GIF を作る道具・Mac に入れる道具・表紙とカードへのつなぎを実装・試験。本物のモデルでの生成と Mac への導入は本人の許可待ち。[PR #210](https://github.com/iceiceice999/rock/pull/210) ✅ 静止画表紙のDepth Anything V2 Smallによる往復GIF生成を新規登録に接続。Chessで初回7.82秒（mainへ直接反映）。 |

| 151 | [151-small-tools-release.md](151-small-tools-release.md) | 小さな道具を売り始める準備（人: Stripe・販売者の表示・ストアの登録。Codex: 本番の確かめ・売る版・画面の写真・需要の数・Eve の登録簿・次の中身） | ✅ ライセンスAPIの入力検証を修正（main へ直接反映）。販売準備は未着手。作った物は [PR #202](https://github.com/iceiceice999/rock/pull/202) |

| 152 | [152-legal-question-sheet.md](152-legal-question-sheet.md) | 弁護士と税理士への質問を 1 枚にまとめる（名義・会社が売主の形・支援・金融の紹介・特定商取引法） | ✅ 質問 14 個を [docs/noah/legal-questions.md](../../docs/noah/legal-questions.md) に作った（Claude、2026-12-04。ブランチ `claude/noah-legal-questions-20261204`。PR はまだ無い）。聞くのは本人 |

| 157 | [157-noah-autofill-everywhere.md](157-noah-autofill-everywhere.md) | どこでも自動入力（登録Agentの端末側）: 欄の判定・入れる計画・覚える計画・ブラウザの画面の読み書き。端末に入れる部品は本人の回答の後 | 🔶 第 1 段（中核）と PC の Chrome の拡張機能の試作（欄の下の候補）を作った（Claude、2026-12-04、[PR #187](https://github.com/iceiceice999/rock/pull/187)）。単体試験 14 件と本物の Chrome（3 本）で確認。iPhone・Android の部品と重要な項目の保存先は未実装。 ✅ 相棒とPCのChrome拡張をつなぎ、合成フォームへの入力と停止を確認（mainへ直接反映）。 ✅ iPhone用Safari拡張・iOS自動入力拡張を実装しビルドを確認（mainへ直接反映）。 ✅ Safari接続画面の中央ロゴで接続・解除を確認（mainへ直接反映）。 ✅ Pixel 10のVanadium・別アプリへの入力を確認（mainへ直接反映）。 ✅ Pixelのロゴ接続管理とNöahの表示名を更新（mainへ直接反映）。 ✅ iOS設定とSafariでもNöahの表示名を確認（mainへ直接反映）。 ✅ iPhone接続画面の写真背景を確認（mainへ直接反映）。 ✅ Pixel 10のプレビューでiPhoneと同じ接続画面の写真を確認（mainへ直接反映）。 ✅ Chromeの拡張名とロゴをNöahに更新（mainへ直接反映）。 ✅ Chromeのロゴと接続済みAgentの一括停止・再開を検証用ChromeとAPI試験で確認（mainへ直接反映）。 ✅ ココナラの個人出品者情報の初回登録を検証用Chromeで確認（0877fbde699）。実サイトの受理は未確認。 |
| 156 | [156-company-money-basis.md](156-company-money-basis.md) | 紹介の会社・売り場の規約から「会社で受けてよい根拠の文」を集め、稼ぎ方の設計図の印（`NOAH_COMPANY_BASIS`）に足す | ✅ 2026-12-04 一部。A8.net ともしもの 2 社を根拠に足した（会社は紹介料だけ 0 → 170）。残りの売り場 10 社と YouTube はまだ読めていない。PR #205 |
| 160 | [160-codex-chat-backlog.md](160-codex-chat-backlog.md) | Codex のチャット（2026-11-21〜12-04 の 265 件）で頼まれ、まだ main にも本番にも無い機能を全部入れるための指示書（進める順番・開いている PR との関係・節ごとの合格条件・ノエルに聞く事 17 個） | ✅ 指示書は [PR #218](https://github.com/iceiceice999/rock/pull/218)（2026-12-05 マージ）。4.1〜4.5・4.8〜4.14・4.16 の 1 番・5 章の 2 つの、15 の節は、それぞれの PR で main に入った（どの節がどの PR かは、指示書の「PR とマージ」の表）。渡していない節（4.6・4.7・4.15・4.16 の 2 番から後）は残る。 |

| 172 | [172-compute-pool-android.md](172-compute-pool-android.md) | みんなの計算の今の手順に Android のアプリを対応させる。クイック設定のタイルで許可し、画面を消して 3 分で、アプリを開かずに電池でも共有を始める（前面サービス。APK と Play の両方の形） | 消灯・返却をPixelで確認、連続運転等は未検証 |

| 171 | [171-noah-wish-home.md](171-noah-wish-home.md) | Noah の願いの入口（なにがほしい？）・その場で答える小さな Agent・スマホの全画面の並び・係の顔と性格 | ✅ [PR #192](https://github.com/iceiceice999/rock/pull/192)（本番での一周は公開の後。本人が決める事は設計書の 9 章） |

| 173 | [173-compute-pool-iphone.md](173-compute-pool-iphone.md) | iPhone の参加アプリ。コントロールセンターのスイッチ、アプリが前にある間は 3 分さわらなければ電池でも共有、充電中のおさそいの通知、ロックした後の時間の測定（設計は docs/noah/compute-pool-iphone-app-20261205.md） | 未着手 |

| 174 | [174-compute-pool-mac.md](174-compute-pool-mac.md) | Mac の参加アプリ。メニューバーのスイッチ、電源につないで 3 分さわらなければ共有、電源につないでいる間は蓋を閉じても眠らせない（管理者の権限の小さい助手）。自社のサイトで配る形 | 未着手 |

| 175 | [175-noah-store-public-shell.md](175-noah-store-public-shell.md) | Noah公開ストアの共通ヘッダー、正規URL、404／410、操作一周検査 | ✅ ストア実装 [14fcf4ada](https://github.com/iceiceice999/rock/commit/14fcf4ada)。390px／1280pxでの公開確認は[当日の日報](https://www.notion.so/42c237ac1870810c9226c4c73aee06d5)を参照。 ✅ ロゴのホーム復元と「探す」のPC縦型一覧（mainへ直接反映）。 ✅ ロゴ側のみ公開ストアの構成を復元（mainへ直接反映）。 ✅ Noahの共通ヘッダーを「Nöah」「学ぶ」に統一（`8e0e8d4a4`）。 ✅ 検索候補の表紙をサムネイル内に収める（`019e7e060`）。 ✅ コンテストの案内を本人メニューからEveの末尾へ移動（mainへ直接反映）。 |
| 176 | [176-noah-need-signals.md](176-noah-need-signals.md) | Noah が負を細かく読んで道を出し、無ければ Eve が作る。モデルの配り方・端末の保存・15 の入口の読み込み・設定とホームの画面・Eve に頼む API・毎日の作る順をつなぐ | 🔶 計算の部品と試験 47 本は済み（Claude、2026-12-08〜09。`lib/noah-need-*.ts`・`lib/eve-need-*.ts`、[PR #248](https://github.com/iceiceice999/rock/pull/248)）。画面・保存・API・日次計画（実行への接続は未実装）は [PR #312](https://github.com/iceiceice999/rock/pull/312)（source head `42b6a4708`、main merge `2c2961171`）。Eve/Jev の別契約接続は未完了 2026-12-25: 作る番までコードあり（枝 `claude/integrate-3-20261225`。設定は閉じている） |
| 177 | [177-pain-table-and-replay.md](177-pain-table-and-replay.md) | 負の周期表（役割 × 分野の空のマスだけを Eve が作る）と、過去で試す（設計図を本人の過去の負に当てて合わせる）のつなぎ。頼みに足りない役割を足す・毎日の作る順をマスにする・端末で合わせ直す・表の画面 | ✅ 計算の部品と試験 8 本（Claude、2026-12-10。`lib/eve-need-cells.ts`・`lib/eve-need-replay.ts`、[PR #250](https://github.com/iceiceice999/rock/pull/250)）。表・missing・日次計画（実行への接続は未実装）は [PR #312](https://github.com/iceiceice999/rock/pull/312)（source head `42b6a4708`、main merge `2c2961171`）。Eve/Jev の別契約接続は未完了 2026-12-25: 作る順にマスをつないだ（枝 `claude/integrate-3-20261225`。W-eve-need-resolution-8。設定は閉じている） |

| 180 | [180-company-work-to-devices.md](180-company-work-to-devices.md) | 会社の仕事を、みんなの計算の参加端末へ流す（会社の口・発行の上限・利用者を先に配る順・締め切りの種類・仕事の泉）。もらえる物は計算枠だけ | ✅ 検証版 `aed92ed53` の[全体検査](https://github.com/iceiceice999/rock/actions/runs/47540643299)合格。main統合・公開待ち |

| 181 | [181-compute-pool-usage-frame.md](181-compute-pool-usage-frame.md) | 利用状況・クラウドに「みんなの計算」の枠を出す | ✅ 検証版 `dd804bba5` の[全体検査](https://github.com/iceiceice999/rock/actions/runs/47542647708)とローカル2画面の検収が合格。main統合・公開待ち |

| 182 | [182-device-llm-lot.md](182-device-llm-lot.md) | 端末で動く LLM のロットを測り、試作する（一致・検算・速さと電力） | 測る道具・問い 200 本・表の形・試験まで（2026-12-25、枝 `claude/integrate-3-20261225`）。実機とモデルの測定は未実施。測った後、本人が認めるまで仕事の種類を足さない 関係する試しを `toolkits/noah-llm-trial/` に、計算を頼む閉じた芯を `lib/eve-peer-compute.ts` に足した。頼む形を試す前に、この票の測定と、本人が結果を見る事が要る |

| 183 | [183-compute-pool-windows.md](183-compute-pool-windows.md) | みんなの計算に Windows の参加アプリで参加する（蓋を閉じても動く） | 未着手 |

| 184 | [184-own-work-on-device.md](184-own-work-on-device.md) | 自分の仕事を、端末の中のモデルで動かす（Noah の端末モデル）。続きは[作業票303](303-noah-own-device-ring.md) | 場所を選ぶ所と試験あり（2026-12-25、枝 `claude/integrate-3-20261225`。`lib/noah-own-device-first.ts`）。本物の端末へ仕事を渡す道は未着手。174 と、182 の Mac の分が先 |

| 185 | [185-compute-pool-go-live.md](185-compute-pool-go-live.md) | 本番で、みんなの計算を始める（本番の台帳の確かめ・移行の適用・運営 2 人の一周。足すだけの移行は AGENTS.md §6 の 4 条件で当ててよい） | 未着手（2026-12-25 に進められる形へ直した。枝 `claude/integrate-3-20261225`）。次は、審査者だけの口で本番の台帳を読む（手順 2）。公開の版で口が動くかは、作業の時に確かめる |

| 186 | [186-compute-sharing-terms.md](186-compute-sharing-terms.md) | 規約に計算共有を入れる（規約のページ・参加直前の案内・参加者の別の同意チェックを外す・よくある質問・弁護士への質問） | ✅ Fable が検証して main へ直接反映（[検証の記録](../../docs/noah/compute-pool-verification-20261205.md)）。規約の文は弁護士の確認の前 |

| 187 | [187-compute-sharing-embed-and-rules.md](187-compute-sharing-embed-and-rules.md) | 参加アプリ用の埋め込みページ（始める・止める・状態）と、共有の決まりの数のファイル（3 分・電池の下限・通知の回数・最低の版） | ✅ Fable が検証して main へ直接反映（[検証の記録](../../docs/noah/compute-pool-verification-20261205.md)）。埋め込みページが自分で戻る決まりを足した。iPhone の実機は未確認 |

| 188 | [188-compute-pool-watch.md](188-compute-pool-watch.md) | みんなの計算の、運営の見張り（毎日見る数・台帳の監査を読む口）と、止め方の手順書 | ✅ 検証版 `b8324599a` の[全体検査](https://github.com/iceiceice999/rock/actions/runs/47544802395)とローカルD1の審査者・移行履歴の検収が合格。main統合・公開待ち |

| 189 | [189-compute-pool-open-guard.md](189-compute-pool-open-guard.md) | 一般に開く前の守り（会社の仕事から 1 人が 1 日にもらえる上限、端末の証明の設計） | 未着手 |

| 190 | [190-compute-sharing-device-token.md](190-compute-sharing-device-token.md) | 共有を、端末のトークンだけで続ける（端末の状態を読む口・埋め込みページ・読む回数）。パソコンは、スマホで許して登録する | コードと試験あり（2026-12-25、枝 `claude/integrate-3-20261225`）。390px・1280px の画面と Android の実機の確かめが残る |

| 191 | [191-compute-sharing-check-tool.md](191-compute-sharing-check-tool.md) | みんなの計算のブラウザーの確かめ（50 項目）を、リポジトリの道具にする（Codex が自分で検証するため） | 未着手 |

| 192 | [192-compute-pool-android-fixes.md](192-compute-pool-android-fixes.md) | Android の参加アプリの直し（計算する画面を自分で開き直す・電池の設定を守る・再起動の後・JDK だけの試験） | 未着手 |

| 193 | [193-readme-front.md](193-readme-front.md) | README を、初めて読む人と投資家・提携先のための入口に作り直す。画像を公開サイトの今の実画面に替え、検証記録の長い段落を `docs/products/` へ原文のまま移す（撮影・画像選び・移動の手順書を兼ねる） | ✅ [PR #246](https://github.com/iceiceice999/rock/pull/246) |

| 194 | [194-eve-any-device.md](194-eve-any-device.md) | Eve を、どんな端末にもつなげる（2〜5 段目）。端末の自己紹介（`rockstar-device-profile/1`）、Pixel 以外の承認した端末とも仕事を同期、端末の予算の中で例題に通る一番小さい LLM を選ぶ、動かす場所を選ぶ関数。D1 の移行は足さない | ✅ [PR #307](https://github.com/iceiceice999/rock/pull/307) main merge `5a9ee6394`。A〜D、実装・focused tests・typecheck/lint、focused 30、verify `48848193730` と全 gates は成功。署名実機・dispatch UI は §D.15 外で、実機・本番は未受入。✅ 12月13日追補、クラウド・Macの通常ビルドを固定例題による選定へ接続し、提供元・利用状況とモデル管理を選択メニューに表示（本番クラウドの実モデル受入待ち）。✅ 重複一覧の削除とカードでの接続確認（[PR #361](https://github.com/iceiceice999/rock/pull/361)）。✅ LLMタブへの直接移動（[PR #359](https://github.com/iceiceice999/rock/pull/359)）。✅ 相談入力欄の「＋」からタイムラインでビルド用LLMを選択・接続して元の設計案に復帰・Macで準備・Huihuiの試用と手動選択・MCPで手順を生成（[PR #327](https://github.com/iceiceice999/rock/pull/327)） |

| 200 | [200-noah-creature-screens.md](200-noah-creature-screens.md) | 合成獣の姿を、画面につなぐ（カード・家系図・Agent の詳細。分野に「健康・食・運動」を足す。点の絵の種族の顔を置き換える。式と設計は PR #238） | 未着手（式と検査だけ、[PR #238](https://github.com/iceiceice999/rock/pull/238)） |

| 201 | [201-noah-genome-ledger.md](201-noah-genome-ledger.md) | 生まれの記録の台帳（生まれた日・分野・種（たね）を、直せない表に持つ。記録の控え・点検の口・今いる個体の表。本番の D1 は本人の許可の後） | 未着手 |

| 202 | [202-noah-agent-growth.md](202-noah-agent-growth.md) | 成長を画面に出す（確かめた実績 → レベル・能力値・飾り。評価は今ある王冠で数える。入金の数え方は Eve のファンドと同じ関数） | 一部（2026-12-29。絵を使わない所。キャラクターの飾り・順位・組み合わせはまだ） |

| 203 | [203-noah-agent-valuation.md](203-noah-agent-valuation.md) | 試算の評価額と、Agent の売買（段 1: 審査者だけの画面と、式の検算。段 2: 一般の画面と売買。**専門家の答えの後**） | 段 1 は一部（3.1〜3.4・3.6 は [PR #257](https://github.com/iceiceice999/rock/pull/257)。3.5 の migration は本人の許可待ち。「名義に入る額から」は帳簿の保存 task 211 の後）。式は第 2 版（2026-12-11。[Agent の市場の設計書](../../docs/noah/agent-market.md) の 3 章） |

| 204 | [204-noah-creature-art-sets.md](204-noah-creature-art-sets.md) | 合成獣を、絵のセット（十二支の 12 枚の絵）で出す。合体ラボを開く（`npm run noah:lab`）。本人が絵を添付した時の手順（見る・名前を付ける・取り込む・確かめる・聞く・描く）。合体した姿の絵は、画像モデルで描く（**道具と枚数は、本人が決めてから**） | 道具・式・検査・手順書まで ✅ [PR #238](https://github.com/iceiceice999/rock/pull/238)。絵のセット（本人の 12 枚）と、合体した姿の絵は、まだ無い |

| 210 | [210-akira-ledger-core.md](210-akira-ledger-core.md) | アキラ決済: 帳簿の中核（分け方・明細の相殺・入金の分け方・払い出しの額の式。通信も保存もしない）と、設定の読み方。計算の見本 28 個と同じ答え。本人が決めた値（`docs/contracts/noah-akira-v1.rules.json`）をコードの 1 か所に写す | ✅ 実装・検証済み ([df02750b2](https://github.com/iceiceice999/rock/commit/df02750b2bf47c585a3a0cfe5771491187bb30b8))。PR #244・#245 を main へ取り込み済み（2026-12-10） |

| 211 | [211-akira-ledger-store.md](211-akira-ledger-store.md) | アキラ決済: 帳簿の保存・入口（`/api/noah/akira`）・監査。試験用の決済会社で、行 → 明細 → 集金 → 動き → 残高を一周 | ✅ [PR #271](https://github.com/iceiceice999/rock/pull/271)（試験 22 件）。表は下書きのまま（引き継ぎ書の判断 7） |

| 212 | [212-akira-instant-purchase.md](212-akira-instant-purchase.md) | アキラ決済: 今ある 300 円の買い切り（テスト台帳）の確定と返金を、帳簿に書く。分け前レシート | ✅ [PR #272](https://github.com/iceiceice999/rock/pull/272)（試験 9 件）。画面は同じ CSS の静的な組み立てで 390・1280 px を確かめた |

| 213 | [213-akira-stripe-collection.md](213-akira-stripe-collection.md) | アキラ決済: 決済会社（Stripe のテスト環境）の集金。支払い方法の登録・後払い・今すぐ払う・通知・未払い・返金・不審請求 | ✅ [PR #273](https://github.com/iceiceice999/rock/pull/273)（試験 11 件。偽の決済会社）。Stripe のテスト環境での一周は未（鍵が無い。docs/noah/akira-stripe-test-sheet.md） |

| 214 | [214-akira-payout.md](214-akira-payout.md) | アキラ決済: 払い出し（預かり・月 1 回・最低額 3,000 円・外の実費の表示と同意・実費より多い分担を戻す・受取先への送金・運営の振込の記録・突き合わせ）。Noah の払い出しの手数料は 0 円 | 作った（[PR #277](https://github.com/iceiceice999/rock/pull/277)）。偽の決済会社で試験。Stripe のテスト環境での一周と、画面を 390 px・1280 px で開く確かめは、まだ |

| 215 | [215-akira-money-screens.md](215-akira-money-screens.md) | アキラ決済: 管理の中の「お金」の画面、買う前の最後の確かめ、運営の画面（`/noah/review/akira`） | ✅ [PR #274](https://github.com/iceiceice999/rock/pull/274)（試験 6 件）。運営の払い出し・突き合わせの箱は 214 で足す。本番の公開は未 |

| 216 | [216-akira-lines-and-credits.md](216-akira-lines-and-credits.md) | アキラ決済: 月額と使った分の行を受け取る口（月額を 2 回取らない守り・月の上限）。定期便の現金と作った人の分を、受け取り残高へ取り込む | 作った（[PR #278](https://github.com/iceiceice999/rock/pull/278)）。`creditOpen` は偽のまま。月額の申し込みの画面と計量は、作業票のとおり作っていない |

| 217 | [217-akira-title-trade.md](217-akira-title-trade.md) | アキラ決済: 名義の売り買い（名義の記録・2 人の確かめ・仮の名義の間の預かり・仲介の手数料・銀行振込）。代金は預からない | 中核 [PR #275](https://github.com/iceiceice999/rock/pull/275)（221 を当てた形）。銀行振込（手順 11）と画面（手順 13）は [PR #276](https://github.com/iceiceice999/rock/pull/276)。画面を 390 px・1280 px で開く確かめは、まだ |

| 218 | [218-akira-go-live.md](218-akira-go-live.md) | アキラ決済: 本番の前の受入（本人へ渡す紙・本番の準備の確かめ・決めた人だけに開く仕組み）。本物のお金と本番の D1 は、本人の許可の後 | 未着手 |

| 219 | [219-akira-instant-stripe.md](219-akira-instant-stripe.md) | アキラ決済: 買い切りで、受け取り残高を先に使い（相殺）、残りをカードで仮売上 → 接続 → 確定か取消（Stripe のテスト環境） | コードと試験はできた（2026-12-29。設定は `akira_test` のまま。テスト環境待ち） |

| 220 | [220-akira-rate-switch.md](220-akira-rate-switch.md) | アキラ決済: 売り買いの率を「0%＋決済の実費は作者」に切り替える。07 の 2026-12-11（17:59・18:17）の行「利用者が作った Agent の…会社の取り分は 0%」で始めた | ✅ PR #347（範囲 A。アキラ決済の道）・PR #354（範囲 A の残り: 札・受取分・試験・文書）。範囲 B（Stripe の道）は作らない |

| 221 | [221-akira-title-trade-v2.md](221-akira-title-trade-v2.md) | アキラ決済: 名義の売り買いを「16%・売り手が払う・手数料が先」に直す（task 217 に当てる差分。率は段の表で持つ。新しい状態 `fee_paid`。前の見本 B1〜B3 は変えず、B4〜B7 を足す）。設計は [Agent の市場の設計書](../../docs/noah/agent-market.md) の 4 章 | 3.1〜3.5 の中核 [PR #275](https://github.com/iceiceice999/rock/pull/275)。3.4 の 8（画面の文）は未 |

| 222 | [222-noah-title-market.md](222-noah-title-market.md) | 名義の売り場（売りに出せる条件の判定・関係者の入金を外した月ごとの数・重要な事の紙の第 2 版・売り物の一覧・Agent の詳細の「買いたい」・買い手からの申し出）。新しい設定 `marketOpen`（既定は偽） | ✅ 通信しない関数は [PR #257](https://github.com/iceiceice999/rock/pull/257)。帳簿を読む関数・2.3〜2.9 は [PR #280](https://github.com/iceiceice999/rock/pull/280)（`marketOpen` は偽のまま。関係者を見分ける印と本人の確認は、仕組みが無いので使っていない。390 px・1280 px で開く確かめは、まだ） |

| 223 | [223-noah-title-control-and-care.md](223-noah-title-control-and-care.md) | 名義と一緒に運用の権限を渡す。買った人が「自分で手入れ」か「Eve に任せる」を選ぶ。**段 1 は、今の仕組みを読んで設計を文書で返すだけ**（コードは変えない） | ✅ 段 1 は [PR #257](https://github.com/iceiceice999/rock/pull/257)。段 2 は [PR #281](https://github.com/iceiceice999/rock/pull/281)（引き継ぎ書の判断 1〜3 で作った。`careOpen` は偽のまま。本人の確認は、まだ） |

| 224 | [224-noah-forecast-league.md](224-noah-forecast-league.md) | 予測リーグ（お金を賭けない。次の月の「名義に入る額」を当てる。採点は今ある `eveFundScore`。段 1 は通信しない関数と検査。段 2 は新しい表と画面。本番の D1 は本人の許可の後） | 段 1 ✅ [PR #262](https://github.com/iceiceice999/rock/pull/262)（通信しない関数と検査。試験 17 件）。段 2 ✅ [PR #282](https://github.com/iceiceice999/rock/pull/282)（表の下書き・入口・画面・審査者の見込み。`NOAH_FORECAST_LEAGUE` は無い＝閉のまま。称号の名前と 3 段のしきいは候補。390 px・1280 px の確かめは、まだ） |

| 230 | [230-noah-x-likes.md](230-noah-x-likes.md) | X でいいねすると、Agent（いいね係）が投稿とリンク先を読み、取り込む・作業依頼・内容に合わせるの 3 つの道で最後まで進める（X Activity API の `like.create` の通知が主、いいねの一覧は穴埋めだけ） | 🔶 [PR #313](https://github.com/iceiceice999/rock/pull/313) main merge `13852eb07`。0080、署名・明示同意・重複上限、既存下書き handoff、focused 36/36、verify `48849664812` と全 gates は成功。旧候補・未着手の記録はこの最新行へ統合。実 X 購読、L1 ingest、Work/model runner acceptance、X本番接続、D1適用は未接続・未実施 |
| 231 | [231-noah-sns-first-step.md](231-noah-sns-first-step.md) | SNS の拡張の本体と、インスタのつなぎ役（2026-12-11 に書き直した）: 利用者が自分の SNS をつなぎ、「きっかけ × 条件 × する事」のルールで、全自動で返す。決めた文（1〜5 個）とモデルが書く文。送る前に、ルールの承認の確かめと、機械の守り（リンク・@・秘密・長さ・言葉）を必ず通す。画面 `/noah/sns`（つなぐ・型から作る・試す・動かす・止める・記録）。偽の応答で作り、本物の送信はしない。task 230 には頼らない | ✅ [PR #289](https://github.com/iceiceice999/rock/pull/289)（migration 0076。本番の D1 には未適用。[履歴](../../docs/history/README.md) の 8 章） |
| 231 | [231-noah-sns-first-step.md](231-noah-sns-first-step.md) | SNS の拡張の本体と、インスタのつなぎ役（2026-12-11 に書き直した）: 利用者が自分の SNS をつなぎ、「きっかけ × 条件 × する事」のルールで、全自動で返す。決めた文（1〜5 個）とモデルが書く文。送る前に、ルールの承認の確かめと、機械の守り（リンク・@・秘密・長さ・言葉）を必ず通す。画面 `/noah/sns`（つなぐ・型から作る・試す・動かす・止める・記録）。偽の応答で作り、本物の送信はしない。task 230 には頼らない | ✅ [PR #289](https://github.com/iceiceice999/rock/pull/289)（migration 0076。本番の D1 には未適用。[履歴](../../docs/history/README.md) の 8 章）。期限前更新は [PR #315](https://github.com/iceiceice999/rock/pull/315) |
| 232 | [232-noah-work-panels.md](232-noah-work-panels.md) | 作業の 1 コマ: 組み合わせの仕事の画面に、漫画のコマを足す（場面 9 つ、キャラクターの土台 4 つ、コマの言葉は決まった言葉と数だけ）。お金・通信・保存・モデルの呼び出しは足さない | ✅ [PR #299](https://github.com/iceiceice999/rock/pull/299) を main に反映。対象 34 件と Chrome の 390 px・1280 px を確認。 |
| 233 | [233-noah-link-page.md](233-noah-link-page.md) | リンクのページ: SNS のプロフィールに貼る 1 枚（`/u/<名前>`）。短い名前、スマホ向けの 1 列、Agent を先に大きく、ひとこと、開いた数と押された数。今の共有プロフィール（`/noah/u/<英数字>`）は残す。外の会社の審査は要らない | 🔶 手順 1〜8 の実装は枝 `claude/noah-link-page-20261211`（先頭 `697e00a0`、試験 28 件）。main には未反映（PR 無し。[履歴](../../docs/history/20261211-sns-link-page.md)） |
| 234 | [234-noah-share-in.md](234-noah-share-in.md) | スマホの共有から Noah へ送る: 受け取り箱（`/noah/inbox`）、貼って送る、Android の共有の受け取り、iPhone のショートカットの受け口と仕様書。受け取り箱から、合う Agent を探す・まとめて Eve に渡す | ✅ PR #296（本番 D1・iCloud・公開は未実施） |
| 233 | [233-noah-link-page.md](233-noah-link-page.md) | リンクのページ: SNS のプロフィールに貼る 1 枚（`/u/<名前>`）。短い名前、スマホ向けの 1 列、Agent を先に大きく、ひとこと、開いた数と押された数。今の共有プロフィール（`/noah/u/<英数字>`）は残す。外の会社の審査は要らない | ✅ [PR #287](https://github.com/iceiceice999/rock/pull/287)（migration 0075。本番の D1 にあるかは、2026-12-25 の時点の記録では確かめられない。`/u/` の道は、公開の一覧 `services/sky-web/main-page-policy.mjs` に入っている）。2026-12-25 「使われた」の数を足した（枝 `claude/integrate-split-2`、migration 0107。設定 `NOAH_LINK_USE_STATS` は閉） |
| 234 | [234-noah-share-in.md](234-noah-share-in.md) | スマホの共有から Noah へ送る: 受け取り箱（`/noah/inbox`）、貼って送る、Android の共有の受け取り、iPhone のショートカットの受け口と仕様書。受け取り箱から、合う Agent を探す・まとめて Eve に渡す | 未着手 |
| 235 | [235-noah-sns-adapters-open.md](235-noah-sns-adapters-open.md) | SNS の拡張のつなぎ役（Slack・LINE・メール）。メールは、転送で受けて、送り主が本物（DMARC が合格）の時だけ自動で返す。LINE は応答メッセージだけ | ✅ [PR #308](https://github.com/iceiceice999/rock/pull/308) を main に反映。Slack/LINE/メールの署名・本人識別・送信境界、Gmail send-only、DMARC/loop guard、準備画面を実装。H 対象試験 71 件・対象 lint/typecheck・390px/1280px 合成画面確認は成功。実アカウント・DNS・Gmail同意・転送確認・本番送信・本番 D1/Sites は未確認・未実施。 |
| 236 | [236-noah-sns-adapters-review.md](236-noah-sns-adapters-review.md) | SNS の拡張のつなぎ役（X・Threads・YouTube・TikTok）。X は公式の自動化の決まり（相手が求めた時だけ・1 つだけ・言葉の検索だけでは返さない）を仕組みで守る。YouTube は 1 日の枠を守る。TikTok は公式の頁を確かめてから | ✅ [PR #314](https://github.com/iceiceice999/rock/pull/314) を main に反映（審査と設定の手順、0079）。TikTok は利用資格の確認待ち。旧未着手の記録はこの最新行へ統合 |

| 240 | [240-eve-swarm-next.md](240-eve-swarm-next.md) | Eve の専門家の群れの次の段: 似た分野の振り分け・数学の差分の学習を長くした比較・Mac で 4bit の土台＋差分・`EVE_SWARM=1` の時だけのつなぎ込み（既定は閉じたまま） | 今回は未実施。指定の重みに約 4.1 GB が必要で、Mac の空き容量確保後に実測。 |
| 241 | [241-eve-cooling-first-test.md](241-eve-cooling-first-test.md) | 冷える道の最初の試し: 規約を読む部品で、0.5B ＋ 段の差分が、今の部品のモデル（3B）に届くかを、部品自身の確かめで測る（研究用。本番にはつながない） | 一部（2026-12-25、PR は枝 `claude/integrate-split-1`）。道具 `toolkits/eve-cooling` と試験、規約 55 本の一覧、土台 0.5B の途中までの測定（44 個中 14 個）。3B・学習・比較は未実施（3B の重みに約 6.2 GB が必要）。続きは Mac で手順 3 から（規約の文は残していないので、手順 1・2 も流し直す）。 |
| 245 | [245-eve-step-price-shelf.md](245-eve-step-price-shelf.md) | Eve のモデルの棚: 工程 1 件の値段の計算と、掲載の段を入れた選ぶ順（通信も保存もしない計算。設定は全部が既定で閉） | ✅ [PR #263](https://github.com/iceiceice999/rock/pull/263)（試験 19 件）。影の計算のつなぎ込みは task 247 で実装（設定は閉） |
| 246 | [246-eve-learning-gate.md](246-eve-learning-gate.md) | 学習の入口: 使うのは全員、学習に入るのは条件を全部満たした記録だけ（判定の関数・読み取り・表の下書き・試験 T1〜T18） | ✅ [PR #264](https://github.com/iceiceice999/rock/pull/264)（試験 31 件）。同意の画面・保存・学習の実行は未着手 |
| 260 | [260-noah-deep-bridge.md](260-noah-deep-bridge.md) | 奥の入口: 気になった文から、検索に出ない正規の場所（国会の議事録・法令・論文）の元の資料を、本人の端末が直接たずねて並べる。場所の一覧 16、その場で出す接続口 5、拡張の右クリック「Nöah で奥を見る」と「これ不便」。言葉は Noah のサーバーを通らない。判定しない | ✅ PR #258（式・画面・拡張・試験。本番への公開と、本物の Chrome での拡張の確かめは、まだ） |
| 261 | [261-noah-deep-bridge-next.md](261-noah-deep-bridge-next.md) | 奥の入口の次の段: 申請が済んだ場所（国会図書館サーチ・CiNii・J-STAGE・e-Stat）を、その場で出す。Android の共有から入る。6 つの言語。「今きいていそうな物」の道に足す。拡張の一周の確かめ。mii の声。**1 は、本人の申請の後** | 一部（2026-12-25、枝 `claude/integrate-split-2`）。2・3・4・6 は実装または設計済み。1 は本人の申請待ち（e-Stat は設計書だけ）。5 は本人の Chrome と本番での確かめが、まだ |
| 247 | [247-eve-model-shelf-stage2.md](247-eve-model-shelf-stage2.md) | Eve のモデルの棚の次の段: 掲載料が効く幅（基準の 1.1 倍）と、影の計算の記録（請求は 1 円も変えない） | ✅ [PR #268](https://github.com/iceiceice999/rock/pull/268)（migration 0073 に付け替えた。本番の D1 には未適用）。2026-12-25: 影の計算が、仕事の記録の検収の欄を読む。欄を書くのは W-eve-own-llm-data-1（枝 `claude/integrate-3-20261225`）。設定は閉。影の計算の記録は 0 件（本番の DB は見ていない） |
| 248 | [248-eve-learning-gate-stage2.md](248-eve-learning-gate-stage2.md) | 学習の入口の第 2 段: 同意と判定を、保存できる所まで | ✅ [PR #270](https://github.com/iceiceice999/rock/pull/270)（migration 0074 に付け替えた。本番の D1 には未適用） |
| 249 | [249-eve-shelf-wiring.md](249-eve-shelf-wiring.md) | モデルの棚をつなぐ: 棚の台帳（月ごとに 1 ファイル）・例題の組と測る道具・Eve が「つなげる LLM」を棚から選ぶ所と選んだ理由の表示・月の締め（設定は全部が既定で閉。影の計算の記録は task 247 の物を使う。247 が重なったので 249 に付け替えた） | ✅ PR #286。2026-12-25: 掲載の契約を台帳に入れる手順を文書に追加（枝 `claude/integrate-split-2`）。契約 0 件、棚の行は未測定 |

| 250 | [250-noah-first-look.md](250-noah-first-look.md) | Noah の改善 段 1「見た瞬間を直す」: 表紙の日本語の題名を折り返す、購入テストを審査者にだけ出す、収益と FX のカードを最初の画面から外す、人数は 5 人から、0 件の画面から小さな Agent・Eve・困りごとへ、困りごとの見本と国・言葉、最初から暗い背景、呼び名、「使い方」のメニューとカード、ホームの数 2 つ（本番の D1 はさわらない） | ✅ PR #288 |
| 251 | [251-noah-first-result.md](251-noah-first-result.md) | Noah の改善 段 2「最初の成果まで」: その場で答える小さな Agent を一覧と検索に、日本語のホームの先頭を手で選んだ列に、動画の表紙の付け替え、保存先の用意で画面を止めない、詳細を人の言葉に（道具 1,612 個の言葉）（本番の D1 はさわらない） | ✅ PR #290、一覧の初回表示・再試行と計測の修正は PR #596。表示の維持・先頭の再利用とフレーム検査は PR #644。Eveからの移動は[PR #647](https://github.com/iceiceice999/rock/pull/647) |
| 252 | [252-noah-find-and-be-found.md](252-noah-find-and-be-found.md) | Noah の改善 段 3「探す・見つけてもらう」（設計は [spec-252](../../docs/noah/spec-252-find-and-be-found.md)） | ✅ [PR #301](https://github.com/iceiceice999/rock/pull/301) を main に反映。対象 58 件と本番相当の応答 9 経路を確認。 |

| 261 | [261-noah-deep-bridge-next.md](261-noah-deep-bridge-next.md) | 奥の入口の、申請の後の段 | 上の 261 の行を見る |
| 262 | [262-noah-clip-menu.md](262-noah-clip-menu.md) | 今日の分（`/noah/clips`）: 本人が貼った動画の URL を棚に分け、今日やる分に組み、公式の再生枠で続けて流す。動画は保存しない | ✅ [PR #302](https://github.com/iceiceice999/rock/pull/302) を main に反映。対象 14 件と本番相当の応答 9 経路を確認。 |

| 274 | [274-noah-detail-as-market.md](274-noah-detail-as-market.md) | Agent の詳細を、値段の見える形に並べ直す（評価額 300 万円の下限と手数料の最低額を外す・評価額を詳細に出す・チャート → 売り買い → 詳細 → つなげるの順）。設定は既定で閉 | 1.4（並び）は task 276（PR #323）で置き換えた。1.1・1.2 は入っている。1.3 は 2026-12-29 にコードができた（設定 `worthPublic` は閉） |
| 270 | [270-noah-in-place-chrome.md](270-noah-in-place-chrome.md) | Noah を、使っているサイトの上に出す Chrome 拡張（押して話す・サイドパネルで入った道具を見せる・押した時だけそのタブを読む。12-08 に書いた物。番号は 194 から付け替えた） | ✅ [PR #304](https://github.com/iceiceice999/rock/pull/304) を main に反映。Chrome 159 で本人が明示した共有、合成ページ、権限を確認。 |
| 271 | [271-noah-in-place-iphone.md](271-noah-in-place-iphone.md) | Noah を、iPhone の上から呼ぶ（Controlセンターから押して話す・Live Activity で見せる・共有メニューでリンクを受ける。12-08 に書いた物。番号は 195 から付け替えた） | ✅ [PR #303](https://github.com/iceiceice999/rock/pull/303) を main に反映。署名なしの Simulator build を確認。実機受入は保留。旧未着手の記録はこの最新行へ統合。 |
| 273 | [273-noah-make-on-miss.md](273-noah-make-on-miss.md) | Noah の検索で合う Agent が無い時の 4 種類の案内 | 🔶 [PR #306](https://github.com/iceiceice999/rock/pull/306) を main に反映。検索・Inbox・SNS・Chrome の3入口を実際の一言に接続し、無い場所だけ wait、公式の口が無い入力は代替へ。対象試験・Chrome合成受入・最新main統合は成功。Jev の独立証跡と本人の許可した実行契約の接続が残るため一部。旧未着手・検査待ちの記録はこの最新行へ統合。1 回押しで作る流れを一部実装（[PR #451](https://github.com/iceiceice999/rock/pull/451)。設定は閉じたまま） |
| 272 | [272-codex-all-remaining-20261211.md](272-codex-all-remaining-20261211.md) | 12-10〜12-11 の設計書と引き継ぎ書を残らず実装して main へ入れる（Codex への指示書。Sol が指揮、Luna Max が作る） | ✅ [PR #318](https://github.com/iceiceice999/rock/pull/318)。履歴台帳と本報告を記録。Q/R/S/Z は一部、T/U は容量保留 |
| 275 | [275-eve-agent-builder.md](275-eve-agent-builder.md) | Eve の子を作る Codex エージェントを、Noah の遺伝子の式につなぐ。登録スキルで有償募集を探し試作を改善する（Mac・クラウド・Eyeとみんなの計算） | ✅ main への直接反映（f9d8adaa5f3、3b28e85a8ca、88079567d39、eSIM引継ぎはmain直接反映）。✅ [相談からMacで試作](275-eve-agent-builder.md#conversation-trial)（b80b17ad700） |
| 276 | [276-noah-detail-as-prediction-market.md](276-noah-detail-as-prediction-market.md) | 掲載中の Agent の詳細を、予測市場の詳細ページと同じ仕様にする（題名 → 月の札 → チャート → 月の行と売り買いのボタン → ルール → 口コミ・持ち高・売り買いの記録 → 今ある節 → 一番下に「つなげる」。右に売り買いのカード、スマホは下からの板）。設計は [spec-276](../../docs/noah/spec-276-detail-as-prediction-market.md) | ✅ PR #323（公開と本番の確かめはまだ） |
| 277 | [277-noah-letting-go-complete.md](277-noah-letting-go-complete.md) | Noah「手放す物を見分ける」を完成品にする（判定の AI を PC の中の Gemma 4 だけに・1 回のダブルクリックで起動・結果を来た順に・本人が三択で決める・お別れのことば・部屋の物の写真） | ✅ [PR #353](https://github.com/iceiceice999/rock/pull/353)（#329 を含む。Mac の受入は 278 で未実施）。2026-12-25 の決まりに合わせた続きは [375](375-noah-letting-go-complete.md) |
| 278 | [278-noah-letting-go-mac-acceptance.md](278-noah-letting-go-mac-acceptance.md) | 「手放す物を見分ける」を本人の Mac で確かめる（doctor・Gemma 4 を入れる・評価の組・読むだけの見分け・公開） | 未実施（Mac の空き容量不足で (a)-4-2 で停止。同じ所から再開）。2026-12-25 の決まりに合わせた続きは [376](376-noah-letting-go-mac-acceptance.md) |
| 277 | [277-spec-timeline.md](277-spec-timeline.md) | 仕様の年表を作る（決定 1 つを 1 つの点にして、分野ごとに README の一番下と `docs/timeline/` に出す。まだコードになっていない決定の一覧と、点の無い新しい決定を落とす検査）。2026-12-13 本人指示 | 実装中（Sonnet） |
| 278 | [278-money-rules-port-day.md](278-money-rules-port-day.md) | お金の決まり 4 つ（寄港日＝満月の日にだけ出し入れ・決済の実費は取り分 0% なら受け取る側・16% の内訳に遺伝子の作者・最低 5,000 円を外す）。2026-12-13 本人指示。「満月の日」は 2026-12-25 に「秘密の種で決める日」へ置き換わった | ✅ PR #334。専用 Linux の送金を寄港日だけにする所を一部実装（[PR #451](https://github.com/iceiceice999/rock/pull/451)。設定は閉じたまま） |
| 277 | [277-spec-timeline.md](277-spec-timeline.md) | 仕様の年表を作る（決定 1 つを 1 つの点にして、分野ごとに README の一番下と `docs/timeline/` に出す。まだコードになっていない決定の一覧と、点の無い新しい決定を落とす検査）。2026-12-13 本人指示 | ✅ PR #332 |
| 278 | [278-money-rules-port-day.md](278-money-rules-port-day.md) | お金の決まり 4 つ（寄港日＝満月の日にだけ出し入れ・決済の実費は取り分 0% なら受け取る側・16% の内訳に遺伝子の作者・最低 5,000 円を外す）。2026-12-13 本人指示。「満月の日」は 2026-12-25 に「秘密の種で決める日」へ置き換わった | 実装中（Sonnet） |
| 279 | [279-noah-pass.md](279-noah-pass.md) | Pass（つなげると付く番号つきの券）と、接続枠（無料 6・eSIM 無限。有料の読み方に eSIM を足す）。2026-12-13 本人指示 | 実装中（Sonnet） |
| 280 | [280-noah-era-screens.md](280-noah-era-screens.md) | 無料の画面を「昭和のパソコン」に、eSIM の画面を「2027」にする（`?era=` で見比べ。設定は閉じたまま）。2026-12-13 本人指示 | ✅ PR #333 |
| 279 | [279-noah-pass.md](279-noah-pass.md) | Pass（つなげると付く番号つきの券）と、接続枠（無料 6・eSIM 無限。有料の読み方に eSIM を足す）。2026-12-13 本人指示 | ✅ PR #337 |
| 280 | [280-noah-era-screens.md](280-noah-era-screens.md) | 無料の画面を「昭和のパソコン」に、eSIM の画面を「2027」にする（`?era=` で見比べ。設定は閉じたまま）。2026-12-13 本人指示 | 実装中（Sonnet） |
| 281 | [281-noah-egg-and-puzzle.md](281-noah-egg-and-puzzle.md) | キャラクターのたまご（ガチャ）と、毎日のパズル（9 枚でそろう。表を 6 つ足す。設定は閉じたまま）。2026-12-13 本人指示 | ✅ PR #335（サーバー）・PR #339（画面） |
| 282 | [282-byakko-20-styles.md](282-byakko-20-styles.md) | 白虎の絵を 20 の絵柄で作る。Eve の絵を 3 つ作る（Codex）。2026-12-13 本人指示 | Codex へ渡す |
| 282 | [282-byakko-20-styles.md](282-byakko-20-styles.md) | 白虎の絵を 20 の絵柄で作る。Eve の絵を 3 つ作る（Codex）。2026-12-13 本人指示 | ✅ 白虎20枚・Eve 3枚と比較ページ（[PR #338](https://github.com/iceiceice999/rock/pull/338)） |
| 283 | [283-neuron-paid.md](283-neuron-paid.md) | ニューロンの有料の仕組み（eSIM に月 100,000・台帳は計算枠・超えた分は後払いで実費 + 5.5%・呼び名を「ニューロン」に）。2026-12-13 本人指示 | コードと試験はできた（PR #343 を 2026-12-29 に今の main へ合わせた。設定は閉） |
| 284 | [284-noah-support.md](284-noah-support.md) | 応援（額は自由・作った人へ・会社の取り分 0・寄港日にまとめて請求・お礼はニューロン）。2026-12-13 本人指示 | 278 の後 |
| 285 | [285-noah-cabin.md](285-noah-cabin.md) | Cabin（数に限りのある席。ニューロンで売り買い。現金に替えない。分け前なし。1 人 1 つ。30 日は売れない）。2026-12-13 本人指示 | ✅ PR #351 |
| 286 | [286-noah-ark-children.md](286-noah-ark-children.md) | こどもの Ark と年輪（親の eSIM に登録。呼び名と生まれた年月だけ。定期便の人数に入れる）。2026-12-13 本人指示 | 279 の後 |
| 284 | [284-noah-support.md](284-noah-support.md) | 応援（額は自由・作った人へ・会社の取り分 0・寄港日にまとめて請求・お礼はニューロン）。2026-12-13 本人指示 | ✅ PR #347。決済の実費の上乗せを一部実装（[PR #451](https://github.com/iceiceice999/rock/pull/451)。設定は閉じたまま） |
| 285 | [285-noah-cabin.md](285-noah-cabin.md) | Cabin（数に限りのある席。ニューロンで売り買い。現金に替えない。分け前なし。1 人 1 つ。30 日は売れない）。2026-12-13 本人指示 | 283 の後 |
| 287 | [287-noah-forecast-prizes.md](287-noah-forecast-prizes.md) | 予測の賞（無料ポイントのまま。賞はニューロンとたまご券。1 人 16,000 円分まで・合計は eSIM の売上の 2% まで）。2026-12-13 本人指示 | ✅ [PR #349](https://github.com/iceiceice999/rock/pull/349) |
| 286 | [286-noah-ark-children.md](286-noah-ark-children.md) | こどもの Ark と年輪（親の eSIM に登録。呼び名と生まれた年月だけ。定期便の人数に入れる）。2026-12-13 本人指示 | ✅ PR #344 |
| 287 | [287-noah-forecast-prizes.md](287-noah-forecast-prizes.md) | 予測の賞（無料ポイントのまま。賞はニューロンとたまご券。1 人 16,000 円分まで・合計は eSIM の売上の 2% まで）。2026-12-13 本人指示 | 278・281・283 の後 |
| 289 | [289-timeline-open-sweep.md](289-timeline-open-sweep.md) | 年表の「まだ無い」「設計書だけ」の点を、新しい順に 5 つずつ、確かめて、作る（続けて回す）。2026-12-13 本人指示 | 277 の後（Codex へ渡す） |
| 290 | [290-lineage-creators.md](290-lineage-creators.md) | 祖先の作者を引く関数と、足りない記録（名義・Cabin・応援の「遺伝子の作者の分」を帳簿につなぐ土台）。2026-12-13 本人指示（278 の残り） | ✅ PR #346 |
| 290 | [290-noah-standing-agent.md](290-noah-standing-agent.md) | 続けて任せる Agent（出来事の箱・予定・記憶・聞いて待つ・知らせ。表を 5 つ足す。設定は閉じたまま。作業票 92 の続き）。2026-12-13 本人指示 | ✅ PR #340（設定は閉じたまま。本番の D1 は未適用） |
| 291 | [291-noah-eye.md](291-noah-eye.md) | 共通の管理者画面 Eye。人に渡す入口 `/eye` は英語の扉、運営者のメニューは `/eye?for=avokado`、運転は `/eye/operations`、ホームの編集は `/eye/preview`、ほかの頁の編集は `/eye/<普通の住所>`。門（EyeGate）は `app/noah/layout.tsx` にあり、住所だけで決めるので、普通の住所では管理者の部品を何も出さない。全員への公開（段 2）は作業票 304 | ✅ PR #356、4d3c18c3645、運転タブ 297f0c57eda、分離 d962ed54cf8、英語の扉へ直接 343f7424d17。本番は Sites 417 版（PR #374）で画面を公開、419 版（PR #376）で表 0093 を適用（2026-12-14） |
| 292 | [292-noah-identity-seal.md](292-noah-identity-seal.md) | 登録エージェントの「投函口の箱」（本人確認の書類を本人のブラウザの中で封をして預かる。開けるのは登録を実行する役だけ。だれにも表示しない）と、渡した記録。2026-12-14 03:52 本人の音声メモ | ✅ PR #370（設定 `NOAH_IDENTITY_SEAL` は閉。鍵は無い）。PR #435 で、画像を預かる部品を外し、番号だけにした。本物の登録先と Worker では未確認 |
| 293 | [293-noah-hands.md](293-noah-hands.md) | Agent が「手」を持つ（手の台帳・門 8 条件・委任状・手の記録・続けて任せるの `use:`）。2026-12-14 03:52 本人の音声メモ | 実装済み（コード・表・画面・試験）。設定は閉じている。本番 D1 の 0094・0095 は作業票 328 の照合待ち。応募の送り方・委任状の範囲と期限・受注の後の手を一部実装（[PR #454](https://github.com/iceiceice999/rock/pull/454)。設定は閉じたまま） |
| 294 | [294-noah-earn-accounts-touch.md](294-noah-earn-accounts-touch.md) | 売り場の印（道・自動にしてよい根拠・登録に要る段）と、設計図ごとの「本人が触る回数」。2026-12-14 03:52 本人の音声メモ | ✅ PR #364 |
| 295 | [295-eve-build-record.md](295-eve-build-record.md) | Eve の精度の表（毎週 4 つの数・Eve の穴）と、「会社は、まず Eve で作る」決まり。2026-12-14 03:52 本人の音声メモ | ✅ [PR #368](https://github.com/iceiceice999/rock/pull/368)（設定 `EVE_BUILD_RECORD` は閉じている） |
| 296 | [296-noah-dove.md](296-noah-dove.md) | Dove（仕事を取ってくる Agent）を Eve で作り、応募の手を本人の端末の接続プログラムにつなぐ。2026-12-14 03:52 本人の音声メモ | ✅ 350（サーバー）と 351（Mac）に分けて実装した（[Dove](../../docs/services/noah-dove.md)）。設定は閉じたまま |
| 297 | [297-noah-detail-glance.md](297-noah-detail-glance.md) | 掲載中の詳細を片手間に（一番上の見本 3 つ・相場とニュース・売り買いは第 2 段階の門 `NOAH_MARKET_PHASE`・開けられるかの物差し）。2026-12-14 音声メモと本人指示（設計書 3・4 章） | ✅ PR #372（切り替えは閉じたまま。既定の見本は a） |
| 298 | [298-noah-trust.md](298-noah-trust.md) | 任せ方（種類ごとに、たずねる・知らせる・任せる。既定は待たずに進める段に寄せる。口座・身分証・支払いは床あり。門が読む本人の好み。`NOAH_TRUST`。表 2 つ）。2026-12-14 音声メモと本人指示（設計書 6 章） | ✅ [PR #365](https://github.com/iceiceice999/rock/pull/365)（設定 `NOAH_TRUST` は閉じたまま。本番の D1 は未適用） |
| 299 | [299-noah-reward-lens.md](299-noah-reward-lens.md) | Dove の選び方（見方の組み合わせ。公式の種 3 つと本人の組。`noahRewardOrder` を Dove が呼ぶ。外へは何も送らない。`NOAH_REWARD_LENS`。表 1 つ）。2026-12-14 音声メモと本人指示（設計書 7 章） | ✅ PR #418 |
| 300 | [300-noah-compute-express.md](300-noah-compute-express.md) | 速い便（みんなの計算を並列で速くする。払いは速さに付ける。幅 5・30 は候補。`NOAH_COMPUTE_EXPRESS`。列 2 つ）。2026-12-14 音声メモと本人指示（設計書 9 章） | ✅ PR #366 |
| 301 | [301-mii-make-and-approve.md](301-mii-make-and-approve.md) | 端末だけで Agent を作る・端末で許可を出す（Cardputer ADV と Mac の eve.py）。2026-12-14 音声メモと本人指示（設計書 8 章） | 本体のキーでルール型を作成・保存・実行し、確認と復帰の 4 件を修正（2026-12-27、PR #466）。本体の声の合図と日本語音声の試作を追加（PR #469）。Noah 登録は未接続。実機は G の作成画面と音声版への更新・起動を確認。 本体手順・環境からの提案と補助入力の試作を追加（PR #470）。Mac につないだ端末で作り、許可に答える道は PR #449（#437 の仕上げ）、置き場と送る部品は PR #461。**途中の段**（Mac が無い時の道と実機が残る）。Noah 登録とスマホ実機の無線は未検収。 |
| 302 | [302-mii-box-and-agent-only-network.md](302-mii-box-and-agent-only-network.md) | mii の箱の体験・端末の通信は Eve と Noah だけ・広まる仕組み・Cardputer ADV に回線を足す部品の調べ（文書。人と Codex）。2026-12-14 音声メモと本人指示（設計書 11 章） | ✅ PR #438（文書と調べ物。箱の試験・購入・実回線は未実施で、購入と申込みは本人）。2026-12-25: 作業票に、箱の中身の一覧の節を追加（枝 `claude/integrate-3-20261225`） |
| 303 | [303-noah-own-device-ring.md](303-noah-own-device-ring.md) | 自分の端末の輪（本人の眠っているスマホが本人の鍵で本人の仕事を進める。文書だけ。作業票 184 の続き）。2026-12-14 音声メモと本人指示（設計書 9.2） | ✅ PR #416（設計のみ） |
| 304 | [304-noah-eye-pages-and-publish.md](304-noah-eye-pages-and-publish.md) | Eye: 選んだ部分をもう一度押すと開く・帯の「ページ」・扉は 1 タブで 1 回・どの頁の文字も選べる。段 2: 運営者と鍵を持つ人が公開（表 0093・`/api/noah/eye`・Sites 419 で有効）。2026-12-14 14:23・14:32 本人指示 | ✅ PR #374・#375 画面のみ417版を公開。当時は0093を保留。✅ PR #376・#377 で英語表示・変更履歴を419版に公開（本番 68b32285ce9） |
