# mii・RockstarOSの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 98

## 2026-12

● 2026-12-27　**本体で音声送信を確認し処理後は音を残さない**　— 音声の送信と、文字を確かめた後の保存・実行を分ける。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/voice_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L27)<br>
│<br>
● 2026-12-27　**Mac なしでマイコンだけで自分用 Agent を作る**　— 条件と動作を本体で確かめて保存。実行は別操作。音声の外部送信と Noah への同期は行わない。実機は G で作成画面まで確認。保存と実行は模擬試験で確認。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/pocket_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L32)<br>
│<br>
● 2026-12-27　**環境の変化から手持ち端末に仕事の候補を出す**　— 内蔵センサーの傾き、または本人が開始した周囲の動きの計測で手順を提案。実行は本人の Enter で確定する。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_sense.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L25)<br>
│<br>
● 2026-12-27　**手持ち端末で操作を覚えて手順にする**　— キーと登録済みの声で、通信なしで実測した時間や待ちを組み合わせ、確認後に本体で保存する。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L24)<br>
│<br>
● 2026-12-27　**マイコンだけで日本語の声から自分用 Agent を作る**　— オフラインは短い合図と動作を教える。自由な日本語の指示を受ける経路は模擬試験まで。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/voice_book.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L26)<br>
│<br>
● 2026-12-27　**日本語の入力に任意の Bluetooth LE を使えるようにする**　— スマホなしを優先。必要な時だけオフラインで認識した文字を受け、手順への変換、保存、実行を本体で確かめる。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_ble.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L23)<br>
│<br>
● 2026-12-27　**日本語音声は費用なしの試作と模擬試験まで**　— 受け口は未配備。本人用ファームの書き込みと起動確認は許可。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/voice-worker/test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L28)<br>
│<br>
◐ 2026-12-25 17:25　**mii に話した頼みを、近くの Mac の Eve が分担して進める**　— USB でつないだ Mac が受け取る。採用は本体の Enter。外へ送る担当がある計画は、本体から採用しない。　〔設計書だけ: `codex/tasks/383-mii-request-to-mac-team.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)<br>
│<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L38)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)<br>
│<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**月の目標からの試算は、本人の試作機だけに出す**　— ビルドの旗がある本体だけ。既定は出さない。実機は未確認。　〔コードあり: `docs/mii/design/30-cardputer.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L87)<br>
│<br>
◐ 2026-12-25　**小さい端末の売る時の名前は「マイコン」（仮）**　— 部屋の Tower と Hub は mii のまま。商標は未調査。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L112)<br>
│<br>
◐ 2026-12-25　**すれ違いで作品を受け取る（保留）**　— コードは無い。作る時の形だけを設計書に残した。本人が作ると決めるまで始めない。　〔設計書だけ: `docs/mii/design/30-cardputer.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L88)<br>
│<br>
● 2026-12-25　**端末の種類で、同時に動かせる Agent の数を分ける（数は測ってから決める）**　— 仕組みのコードはある。数は未定で、決まるまで待ちにしない。設定は閉。実機は未測定。マイコンを登録する入口はまだ無い。　〔コードあり: `lib/noah-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L113)<br>
│<br>
◐ 2026-12-25　**奥の入口の mii の声**　— 設計だけ。　〔設計書だけ: `docs/services/noah-deep-voice.md`〕　[出どころ](../services/noah-deep-voice.md#L1)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-22 17:05　**iPhoneで声をかけてDJIマイクの録音を始める・終える**　— 選んだ入力で日本語の合図を待ち、録音と認識できた文字をアプリ内に保存する。DJI実機は未確認。　〔コードあり: `toolkits/eve-voice-ios/App/Recorder.swift`〕　[出どころ](../structure/07-decisions-from-minutes.md#L190)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L187)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L195)<br>
│<br>
● 2026-12-21　**案件を探すAgentと月70万円の目標**　— Cardputer ADVとMacで案件探しと下書きを進める。月ごとの必要件数と照合済みの着金を分ける。　〔コードあり: `scripts/eve-revenue-orders.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L192)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L158)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-19　**同意した家族の話者を端末上で照合する案**　— 判断が曖昧なら本人に確認し、ゲストのときは家族の記憶を使わない。本人確認・許可・支払いには使わない。 --household を付けた時だけ動く。実機の 2 人の試験は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L149)　（主な分野: チャット・音声）<br>
│<br>
◐ 2026-12-18　**RockstarOS の端末内実行と復旧を設計する**　— Pixel 10 の一件と Linux 仮想機の障害試験を並行し、再開・権限・更新を同じ基準で確かめる。設計評価と実機合格を分ける。 結果を書く表と検査はある。仮想機の試験は未実施。　〔設計書だけ: `docs/structure/02-rockstaros.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L213)<br>
│<br>
◐ 2026-12-17　**宇宙のコロニーの運用にも、共通の RockstarOS を使う**　— 工程と期間は提案。　〔設計書だけ: `docs/structure/10-colony-roadmap.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L219)<br>
│<br>
◐ 2026-12-16　**RockstarOS は全体を支える一つの OS と明記する**　— Eve と Noah は公開入口、mii は対応端末。権限・料金・実行経路は変えない。　〔設計書だけ: `docs/structure/02-rockstaros.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L221)<br>
│<br>
◐ 2026-12-14 03:56　**身分証の書類は、投函口の箱に寄せる**　— 身分証の書類は Dove の設計書 5 章の投函口の箱（Dove の作業票 292）に寄せる。拡張機能が書類を持つ形は作らない。この設計書では作業票を作らない（設計書 10 章）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L245)<br>
│<br>
● 2026-12-14 03:56　**mii は押したら 1 つできる。通信の行き先は Eve と Noah だけ**　— 箱を開けて最初の成果まで 3 分。端末の回線の行き先は Eve と Noah の受け口だけ。案（設計書 11 章、作業票 302）。 行き先の表のコード（destinations.h）はある（2026-12-25）。実機は未確認。　〔コードあり: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L246)<br>
│<br>
● 2026-12-14 03:56　**端末だけで Agent を作り、端末で許可を出す**　— Cardputer ADV の声から自分用 Agent を作る。任せ方の待ちに、端末の Enter・Del で答える（設計書 8 章、作業票 301）。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L244)<br>
│<br>
● 2026-12-14　**mii 試作機の登録確認の結果を Mac で記録する**　— 許可・却下・時間切れを区別して記録し、次の確認で過去の判断を再利用しない。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/history.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1446)<br>
│<br>
● 2026-12-14　**mii 試作機の Noah 登録の確かめを、許可・却下・時間切れに分けて Mac に残す**　— 登録の確かめの結果を、許可・却下・時間切れに分けて Mac に追記で残す。過去の判断を、次の許可に使い回さない。Eve の音声操作と合わせて mii の設計 30 章に書く。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/history.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1446)<br>
│<br>
◐ 2026-12-12　**miiの内部設計と受入順を再設計する**　— MacとESP32-S3のUSB双方向実測を入口に整理。部品の最終採用と製品受入は実測後に扱う。　〔設計書だけ: `docs/mii/design/29-internal-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L326)<br>
│<br>
○ 2026-12-05　**Pixelの接続管理も丸い会社ロゴで切り替え。表示名は「Nöah」**　— Androidのアプリと自動入力サービスの表示名は添付どおり「Nöah」。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L445)<br>
│<br>
◐ 2026-12-05　**ガチャの相棒の登録情報をSafariの他サイトと他アプリで使う**　— Safariは確認してフォーム入力、他アプリはiOSの自動入力から選んだ一項目を入れる。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L455)<br>
│<br>
○ 2026-12-05　**端末の設定一覧の名前を「Nöah」にそろえる**　— AndroidとiPhoneの自動入力とSafariの拡張を「Nöah」と表示する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L444)<br>
│<br>
◐ 2026-12-05　**iPhoneのNöah接続画面の背景は本人のMacのスクリーンセーバー写真**　— iPhoneのNöah接続画面は、本人のMacで使用中のスクリーンセーバー写真を背景にする。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L442)<br>
│<br>
○ 2026-12-05　**iPhoneのSafari拡張で丸い会社ロゴを押して接続と解除を切り替え**　— Noahを開いたとき、中央の丸い会社ロゴで相棒との接続と解除を切り替える。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L454)<br>
│<br>
◐ 2026-12-05　**どこでも自動入力はNoahの外の入力欄だけ。Noahの画面では出さない**　— Noahの画面の欄は保存情報の再利用・Apple/Googleで続ける・ブラウザの自動入力で埋める。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L463)<br>
│<br>
○ 2026-12-05　**PixelのNöah接続画面もスクリーンセーバー写真を背景にする**　— iPhoneと同じ写真。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L435)<br>
│<br>
○ 2026-12-05　**Pixel 10で相棒の登録情報をAndroid標準の自動入力から使う**　— 外部サイトと他アプリで、相棒に保存した基本の登録情報を自動入力から使えるようにする。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L451)<br>
│<br>
◐ 2026-12-04　**登録Agentを Noah の外でも働かせる（どこでも自動入力）**　— ON の間は、よその入力欄へ登録情報を入れ、よそで入力した情報も覚える。月額800円を目指す。個人番号などは未決。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L505)<br>

## 2026-11

● 2026-11-30　**登録Agentは許可済みの登録先の欄だけ自動入力**　— 本人が再利用を選んだ情報だけ。送信前の同意。未対応の必須欄があれば止めて本人へ。　〔コードあり: `scripts/test-noah-autofill-extension.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L558)<br>
│<br>
◐ 2026-11-25　**miiの先は生成動画の世界に入り込む構想（決定ではない）**　— 動画を集めるゲームも案。　〔設計書だけ: `docs/structure/01-mii.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L665)<br>
│<br>
◐ 2026-11-23　**mii の成人職業研修で、スマホ・壁面投影・頭部追従を比較**　— 匿名票・ローカル集計。まず匿名fixtureで検証。発注・外部連絡・本番変更は含まない。　〔設計書だけ: `docs/mii/training-study.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L915)<br>
│<br>
◐ 2026-11-20　**miiが主でミニマムから始めるのがNoah**　— 最初は本人MacでAgentの選択〜停止。miiは声でEveへ依頼。SIM/eSIMはOS導入用。実機・料金・金融の受入を増やさない。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L828)<br>
│<br>
◌ 2026-11-08　**mii：部屋全体へ表示する全室空間SIの設計・費用**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L916)<br>
│<br>
◌ 2026-11-08　**mii：ジャービス映像を基に空間SIの実現性を調査**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L917)<br>
│<br>
◌ 2026-11-03　**消防側は4社を比較しメーカー別のOEM対応品を設計**　— 能美防災・ホーチキ・ニッタン・パナソニック。既製品の互換証拠を新規miiの適合証拠にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1328)<br>
│<br>
◌ 2026-11-03　**26章F3: 検定条件・ビル互換・全搭載給電を具体化**　— Pi USB直結の電源不足を独立C1/C2＋外部給電hubで評価。YECN028AAを除外。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1326)<br>
│<br>
◌ 2026-11-02　**mii・PC・スマホは共通OS、差はhardware profileに閉じる**　— 仕事/保存/権限/予算/再開は共通OSを維持。筐体構成や4表示条件の撤回は推定しない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1301)<br>
│<br>
◌ 2026-11-02　**mii本体は4 Tower＋専用Hub＋表示部をHW1として具体化**　— OAK-D Pro W PoE・Teensy 4.1・AGX Orin 64GBなどを19章へ選定。製造・購入は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1307)<br>
│<br>
◌ 2026-11-02　**可搬mii P2: 共通runtimeと電池・通信を可搬Coreに集める**　— dockから外しても固定Hub/PC/スマホを必須にしない。Pi 4B・PiSugar 3 Plus・SIM7080G HAT等を選定。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1313)<br>
│<br>
◌ 2026-11-02　**P3: LTE/NTN共用Murata評価キットと独立GNSSへ改版**　— Waveshare UPS Module 3S/P28A×3を指定。同時3送信・日本NTN適合は未確認のまま合格にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1317)<br>
│<br>
◌ 2026-11-02　**M4 MacをP0 host、Pi 5＋SC0715をP1aに選定**　— 型番・端子・配線を具体化。製品筐体/光学条件は置換せず、購入は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1303)<br>
│<br>
◌ 2026-11-02　**Soracom/Quectelへの2件の技術照会を本人が承認**　— Quectelへ1件送信後、会社メール環境へ切り替え。連絡先・本文原稿はGit外。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1322)<br>
│<br>
◌ 2026-11-02　**mii：後付けで取り付ける消防機器の仕様**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L918)<br>
│<br>
◌ 2026-11-02　**P3の「Wi-Fi時modem OFFで排他送信」を撤回し常時給電に訂正**　— Skylo conformanceを優先照合し、RF同居評価へ。日本planNT1は問い合わせ、購入・契約は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1320)<br>
│<br>
◌ 2026-11-02　**mii：火災報知器の代替もする一品に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L919)<br>
│<br>
◌ 2026-11-02　**HW1-COM1にLTE・IoT SIM・Wi-Fi・衛星通信を対応付け**　— J33＋USB31000Sの有線WANを追加。1m Towerと別HubではC-01を満たさないと明記。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1309)<br>
│<br>
◌ 2026-11-01　**mii：声と指差しで対象選択・修正・保存・再開**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L920)<br>

## 2026-10

◌ 2026-10-30　**顔カメラの生体認証で各自のクラウドへ**　— 生体認証は弱いので家族紐付け等のルール。体温・心拍でログインも案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1111)<br>
│<br>
◌ 2026-10-30　**最小限動く形の試作品の部品をブルックリンで**　— 1個の部品では足りない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1112)<br>
│<br>
◌ 2026-10-28　**バイブコーディングの究極形に向け全デバイスを連動**　— すぐ創造したらすぐ作れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1110)<br>
│<br>
◌ 2026-10-28　**ミーの設計書をがっつり作る**　— メタバース・没入型デバイスの現状を調べて反映。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1109)<br>
│<br>
◌ 2026-10-27　**miiはWiiの延長、核はバイブコーディング**　— 拡張デバイスに入出力を送受信。まず投影・手でスクロール、没入は後。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1102)<br>
│<br>
◌ 2026-10-27　**まず1台作る：ブルックリンで部品、建築を学ぶ**　— 識別センサーの装置。カメラでもよい。「家の中住んだらもうそこにあった」にしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1103)<br>
│<br>
◌ 2026-10-16　**OSは専用端末一本、iOSはeSIMでプラグイン**　— プロ＝専用PC。エージェント専用端末で開発が完結。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1093)<br>
│<br>
◌ 2026-10-16　**建築に統合：壁のセンサーで帰宅を判断して鍵が開く**　— 衛星通信を受け取り、取り外して外にWi-Fiを持っていける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1092)<br>
│<br>
◌ 2026-10-10　**OSとeSIMを衛星につなぐ構想**　— 「通信は通信であった方がいい」。飛ばしすぎ制限が出る前に飛ばす。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1086)<br>
│<br>
◌ 2026-10-10　**最初は大学に合わせたものだけ作る・Web版OSを整える**　— RockstarOSのWeb版（Twitter風）はある。整えたらeSIMに入れられる。今のはPixel用。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1082)<br>
│<br>
◌ 2026-10-10　**ミニはミニ、プロは開発用（一緒なら最強）**　— 「ミニはミニ。プロは普通にAI開発として触ってほしい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1079)<br>
│<br>
◌ 2026-10-10　**携帯はリモコン感覚、アプリは作らない**　— メインの動きは違うハードで。携帯は家に置く。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1069)<br>

## 2026-09

◌ 2026-09-22　**アボカドのマークを押すと電源が入る（共通）**　— 機械なら共通にしよう。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1033)<br>
│<br>
◌ 2026-09-22　**インテリアとして売る・年1回のコレクション発表**　— グラスなし没入（「ミニマムチームラボ」）。床・スクリーンが最大のネック。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1031)<br>
│<br>
◌ 2026-09-22　**avocadoMini：四隅カメラ＋投影の没入型ゲーム機（16万円）**　— 360度の動きを認識。5〜6台で合わせてパワーアップ。1台で180度・上下2m。「テスラみたいにアップデート」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1030)<br>
│<br>
◌ 2026-09-22　**入口はゲーム、医療向けソフトとIP提携**　— 医者・医学生向け人体3D。スクエニ・サンリオと提携、IPキャラを現実に投影。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1032)<br>
│<br>
◌ 2026-09-22　**ゲーム機自体がサーバー、ココナラもツールの一つ**　— Mac miniのように無線で全部つながる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1044)<br>
│<br>
◌ 2026-09-22　**携帯に代わる端末：指を広げるとスクリーン**　— avocadoMini1台でPCになる。翻訳機は入口候補。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1043)<br>
│<br>
◌ 2026-09-22　**OS根幹を入れるとデータが集まる（1台1万円のバイト）**　— みんな便利に使うが、こちらにはずっとデータが集まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1040)<br>
│<br>
◌ 2026-09-21　**miiのメモ：OS＋LLM・四隅カメラ・没入型・一人称360度**　— 商品画像、インテリア、ハブのサーバー、グラス。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1027)<br>
│<br>
◌ 2026-09-21　**OSは同じでいい（調べる）**　— 「Os おなじでいい しらべる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1028)<br>
│<br>
◌ 2026-09-15　**段階：ハブ→OS→ローカルLLM→収益化→ハード→物理製品**　— だるまのような物にAIを入れる。Alexaより実用的な「スマートAI」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1021)<br>
│<br>
◌ 2026-09-15　**まずPixelで試す（今後2週間はPixel中心）**　— Telegram版アボカドは保留か未決。かいやは「OSで始めたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1026)<br>
│<br>
◌ 2026-09-14　**GrapheneOSをベースに自ブランド名のOSとして売る**　— 起動画面・表示名を変え、複数の名前・用途のOSとして販売。そのまま売るのではなく自分たちのOSとして見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L991)<br>
│<br>
◌ 2026-09-14　**VPN付きとして売る（危険・未確定）**　— 実装されていなくても「VPN付き」として売り、後から追加。ExpressVPN等の組み込みを検討、5台程度なら価格上乗せ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L998)<br>
│<br>
◌ 2026-09-14　**完全受注生産：注文後に最安の中古端末へOSを入れ発送**　— 1万7千〜2万2千円の中古端末を探す。在庫を抱えない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L993)<br>
│<br>
◌ 2026-09-14　**OSごとに名前・特徴を変え、5種類を試作**　— セキュリティ重視、開発者向け、脱獄しやすい、子ども向け、プライバシー重視、ローカルAI搭載。どれが売れるか検証。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L997)<br>
│<br>
◌ 2026-09-14　**子ども向けOS（親が管理、安全なYouTube）**　— 爆発的に売れる可能性。Google公式の子どもモードとの差別化が必要。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1001)<br>
│<br>
◌ 2026-09-12　**中心OSは広い層向け、開発者名も出す**　— iOSのように誰が作ったかわかる。用途別OSは名前を出さなくてよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L970)<br>
│<br>
◌ 2026-09-12　**RockstarOSを誰でも入れられるように（USB起動調査）**　— USB等からブート可能にできるかは調査。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L983)<br>
│<br>
◌ 2026-09-12　**GrapheneOS等をベースに用途別OSを端末に入れて売る**　— GrapheneOSそのものでなく別のベースでもよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L969)<br>
│<br>
◌ 2026-09-12　**Rockstar OS 1.0ができた**　— 「OSもできたかも。1.0だけ」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L979)<br>
│<br>
◌ 2026-09-12　**Apple端末は独自OSの自由度が低い**　— Appleは最もハックしにくい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L986)<br>
│<br>
◌ 2026-09-08　**BlackBerry独自OSを作りたい**　— 今のGitHubリポの機能・ツールを全部入れる。AIに一晩10時間の自律調査・要件定義・PDCAを依頼。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L965)<br>
│<br>
◌ 2026-09-04　**層ごとに機能を変え、無料パッケージにする**　— 層によって機能を変える。無料のパッケージにする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L958)<br>
│<br>
◌ 2026-09-04　**OSは2ヶ月でお金にする**　— 「OSは2ヶ月でお金にする」。機能はベータ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L953)<br>
│<br>
◌ 2026-09-04　**OSのゴール：宇宙に役立つもの・まずマーケットイン**　— 長期は「宇宙行くのに役立つもの」。「蘭丸が使うもの（若者の間でバズる）」。フロントを見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L957)<br>

## 2026-08

◌ 2026-08-31　**何かに特化したOS・層で機能を変える**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L937)<br>
● 2026-12-27　**本体で音声送信を確認し処理後は音を残さない**　— 音声の送信と、文字を確かめた後の保存・実行を分ける。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/voice_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L28)<br>
● 2026-12-27　**Mac なしでマイコンだけで自分用 Agent を作る**　— 条件と動作を本体で確かめて保存。実行は別操作。音声の外部送信と Noah への同期は行わない。実機は G で作成画面まで確認。保存と実行は模擬試験で確認。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/pocket_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L33)<br>
● 2026-12-27　**環境の変化から手持ち端末に仕事の候補を出す**　— 内蔵センサーの傾き、または本人が開始した周囲の動きの計測で手順を提案。実行は本人の Enter で確定する。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_sense.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L26)<br>
● 2026-12-27　**手持ち端末で操作を覚えて手順にする**　— キーと登録済みの声で、通信なしで実測した時間や待ちを組み合わせ、確認後に本体で保存する。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_ui.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L25)<br>
● 2026-12-27　**マイコンだけで日本語の声から自分用 Agent を作る**　— オフラインは短い合図と動作を教える。自由な日本語の指示を受ける経路は模擬試験まで。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/voice_book.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L27)<br>
● 2026-12-27　**日本語の入力に任意の Bluetooth LE を使えるようにする**　— スマホなしを優先。必要な時だけオフラインで認識した文字を受け、手順への変換、保存、実行を本体で確かめる。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/lesson_ble.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L24)<br>
● 2026-12-27　**日本語音声は費用なしの試作と模擬試験まで**　— 受け口は未配備。本人用ファームの書き込みと起動確認は許可。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/voice-worker/test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L29)<br>
◐ 2026-12-25 17:25　**mii に話した頼みを、近くの Mac の Eve が分担して進める**　— USB でつないだ Mac が受け取る。採用は本体の Enter。外へ送る担当がある計画は、本体から採用しない。　〔設計書だけ: `codex/tasks/383-mii-request-to-mac-team.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L45)<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)　（主な分野: Eve の仕様）<br>
● 2026-12-25　**月の目標からの試算は、本人の試作機だけに出す**　— ビルドの旗がある本体だけ。既定は出さない。実機は未確認。　〔コードあり: `docs/mii/design/30-cardputer.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L88)<br>
◐ 2026-12-25　**小さい端末の売る時の名前は「マイコン」（仮）**　— 部屋の Tower と Hub は mii のまま。商標は未調査。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L113)<br>
◐ 2026-12-25　**すれ違いで作品を受け取る（保留）**　— コードは無い。作る時の形だけを設計書に残した。本人が作ると決めるまで始めない。　〔設計書だけ: `docs/mii/design/30-cardputer.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L89)<br>
● 2026-12-25　**端末の種類で、同時に動かせる Agent の数を分ける（数は測ってから決める）**　— 仕組みのコードはある。数は未定で、決まるまで待ちにしない。設定は閉。実機は未測定。マイコンを登録する入口はまだ無い。　〔コードあり: `lib/noah-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L114)<br>
● 2026-12-22 17:05　**iPhoneで声をかけてDJIマイクの録音を始める・終える**　— 選んだ入力で日本語の合図を待ち、録音と認識できた文字をアプリ内に保存する。DJI実機は未確認。　〔コードあり: `toolkits/eve-voice-ios/App/Recorder.swift`〕　[出どころ](../structure/07-decisions-from-minutes.md#L191)　（主な分野: Eve の仕様）<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L188)　（主な分野: Eve の仕様）<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L196)<br>
● 2026-12-21　**案件を探すAgentと月70万円の目標**　— Cardputer ADVとMacで案件探しと下書きを進める。月ごとの必要件数と照合済みの着金を分ける。　〔コードあり: `scripts/eve-revenue-orders.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L159)　（主な分野: Eve の仕様）<br>
● 2026-12-19　**同意した家族の話者を端末上で照合する案**　— 判断が曖昧なら本人に確認し、ゲストのときは家族の記憶を使わない。本人確認・許可・支払いには使わない。 --household を付けた時だけ動く。実機の 2 人の試験は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L150)　（主な分野: チャット・音声）<br>
◐ 2026-12-18　**RockstarOS の端末内実行と復旧を設計する**　— Pixel 10 の一件と Linux 仮想機の障害試験を並行し、再開・権限・更新を同じ基準で確かめる。設計評価と実機合格を分ける。 結果を書く表と検査はある。仮想機の試験は未実施。　〔設計書だけ: `docs/structure/02-rockstaros.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L214)<br>
◐ 2026-12-17　**宇宙のコロニーの運用にも、共通の RockstarOS を使う**　— 工程と期間は提案。　〔設計書だけ: `docs/structure/10-colony-roadmap.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L220)<br>
◐ 2026-12-16　**RockstarOS は全体を支える一つの OS と明記する**　— Eve と Noah は公開入口、mii は対応端末。権限・料金・実行経路は変えない。　〔設計書だけ: `docs/structure/02-rockstaros.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L222)<br>
◐ 2026-12-14 03:56　**身分証の書類は、投函口の箱に寄せる**　— 身分証の書類は Dove の設計書 5 章の投函口の箱（Dove の作業票 292）に寄せる。拡張機能が書類を持つ形は作らない。この設計書では作業票を作らない（設計書 10 章）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L246)<br>
● 2026-12-14 03:56　**mii は押したら 1 つできる。通信の行き先は Eve と Noah だけ**　— 箱を開けて最初の成果まで 3 分。端末の回線の行き先は Eve と Noah の受け口だけ。案（設計書 11 章、作業票 302）。 行き先の表のコード（destinations.h）はある（2026-12-25）。実機は未確認。　〔コードあり: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L247)<br>
● 2026-12-14 03:56　**端末だけで Agent を作り、端末で許可を出す**　— Cardputer ADV の声から自分用 Agent を作る。任せ方の待ちに、端末の Enter・Del で答える（設計書 8 章、作業票 301）。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L245)<br>
● 2026-12-14　**mii 試作機の登録確認の結果を Mac で記録する**　— 許可・却下・時間切れを区別して記録し、次の確認で過去の判断を再利用しない。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/history.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1447)<br>
● 2026-12-14　**mii 試作機の Noah 登録の確かめを、許可・却下・時間切れに分けて Mac に残す**　— 登録の確かめの結果を、許可・却下・時間切れに分けて Mac に追記で残す。過去の判断を、次の許可に使い回さない。Eve の音声操作と合わせて mii の設計 30 章に書く。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/history.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1447)<br>
◐ 2026-12-12　**miiの内部設計と受入順を再設計する**　— MacとESP32-S3のUSB双方向実測を入口に整理。部品の最終採用と製品受入は実測後に扱う。　〔設計書だけ: `docs/mii/design/29-internal-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L327)<br>
○ 2026-12-05　**Pixelの接続管理も丸い会社ロゴで切り替え。表示名は「Nöah」**　— Androidのアプリと自動入力サービスの表示名は添付どおり「Nöah」。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L446)<br>
◐ 2026-12-05　**ガチャの相棒の登録情報をSafariの他サイトと他アプリで使う**　— Safariは確認してフォーム入力、他アプリはiOSの自動入力から選んだ一項目を入れる。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L456)<br>
○ 2026-12-05　**端末の設定一覧の名前を「Nöah」にそろえる**　— AndroidとiPhoneの自動入力とSafariの拡張を「Nöah」と表示する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L445)<br>
◐ 2026-12-05　**iPhoneのNöah接続画面の背景は本人のMacのスクリーンセーバー写真**　— iPhoneのNöah接続画面は、本人のMacで使用中のスクリーンセーバー写真を背景にする。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L443)<br>
○ 2026-12-05　**iPhoneのSafari拡張で丸い会社ロゴを押して接続と解除を切り替え**　— Noahを開いたとき、中央の丸い会社ロゴで相棒との接続と解除を切り替える。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L455)<br>
◐ 2026-12-05　**どこでも自動入力はNoahの外の入力欄だけ。Noahの画面では出さない**　— Noahの画面の欄は保存情報の再利用・Apple/Googleで続ける・ブラウザの自動入力で埋める。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L464)<br>
○ 2026-12-05　**PixelのNöah接続画面もスクリーンセーバー写真を背景にする**　— iPhoneと同じ写真。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L436)<br>
○ 2026-12-05　**Pixel 10で相棒の登録情報をAndroid標準の自動入力から使う**　— 外部サイトと他アプリで、相棒に保存した基本の登録情報を自動入力から使えるようにする。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L452)<br>
◐ 2026-12-04　**登録Agentを Noah の外でも働かせる（どこでも自動入力）**　— ON の間は、よその入力欄へ登録情報を入れ、よそで入力した情報も覚える。月額800円を目指す。個人番号などは未決。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L506)<br>
● 2026-11-30　**登録Agentは許可済みの登録先の欄だけ自動入力**　— 本人が再利用を選んだ情報だけ。送信前の同意。未対応の必須欄があれば止めて本人へ。　〔コードあり: `scripts/test-noah-autofill-extension.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L559)<br>
◐ 2026-11-25　**miiの先は生成動画の世界に入り込む構想（決定ではない）**　— 動画を集めるゲームも案。　〔設計書だけ: `docs/structure/01-mii.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L666)<br>
◐ 2026-11-23　**mii の成人職業研修で、スマホ・壁面投影・頭部追従を比較**　— 匿名票・ローカル集計。まず匿名fixtureで検証。発注・外部連絡・本番変更は含まない。　〔設計書だけ: `docs/mii/training-study.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L916)<br>
◐ 2026-11-20　**miiが主でミニマムから始めるのがNoah**　— 最初は本人MacでAgentの選択〜停止。miiは声でEveへ依頼。SIM/eSIMはOS導入用。実機・料金・金融の受入を増やさない。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L829)<br>
◌ 2026-11-08　**mii：部屋全体へ表示する全室空間SIの設計・費用**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L917)<br>
◌ 2026-11-08　**mii：ジャービス映像を基に空間SIの実現性を調査**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L918)<br>
◌ 2026-11-03　**消防側は4社を比較しメーカー別のOEM対応品を設計**　— 能美防災・ホーチキ・ニッタン・パナソニック。既製品の互換証拠を新規miiの適合証拠にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1329)<br>
◌ 2026-11-03　**26章F3: 検定条件・ビル互換・全搭載給電を具体化**　— Pi USB直結の電源不足を独立C1/C2＋外部給電hubで評価。YECN028AAを除外。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1327)<br>
◌ 2026-11-02　**mii・PC・スマホは共通OS、差はhardware profileに閉じる**　— 仕事/保存/権限/予算/再開は共通OSを維持。筐体構成や4表示条件の撤回は推定しない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1302)<br>
◌ 2026-11-02　**mii本体は4 Tower＋専用Hub＋表示部をHW1として具体化**　— OAK-D Pro W PoE・Teensy 4.1・AGX Orin 64GBなどを19章へ選定。製造・購入は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1308)<br>
◌ 2026-11-02　**可搬mii P2: 共通runtimeと電池・通信を可搬Coreに集める**　— dockから外しても固定Hub/PC/スマホを必須にしない。Pi 4B・PiSugar 3 Plus・SIM7080G HAT等を選定。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1314)<br>
◌ 2026-11-02　**P3: LTE/NTN共用Murata評価キットと独立GNSSへ改版**　— Waveshare UPS Module 3S/P28A×3を指定。同時3送信・日本NTN適合は未確認のまま合格にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1318)<br>
◌ 2026-11-02　**M4 MacをP0 host、Pi 5＋SC0715をP1aに選定**　— 型番・端子・配線を具体化。製品筐体/光学条件は置換せず、購入は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1304)<br>
◌ 2026-11-02　**Soracom/Quectelへの2件の技術照会を本人が承認**　— Quectelへ1件送信後、会社メール環境へ切り替え。連絡先・本文原稿はGit外。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1323)<br>
◌ 2026-11-02　**mii：後付けで取り付ける消防機器の仕様**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L919)<br>
◌ 2026-11-02　**P3の「Wi-Fi時modem OFFで排他送信」を撤回し常時給電に訂正**　— Skylo conformanceを優先照合し、RF同居評価へ。日本planNT1は問い合わせ、購入・契約は未実施。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1321)<br>
◌ 2026-11-02　**mii：火災報知器の代替もする一品に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L920)<br>
◌ 2026-11-02　**HW1-COM1にLTE・IoT SIM・Wi-Fi・衛星通信を対応付け**　— J33＋USB31000Sの有線WANを追加。1m Towerと別HubではC-01を満たさないと明記。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1310)<br>
◌ 2026-11-01　**mii：声と指差しで対象選択・修正・保存・再開**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L921)<br>
◌ 2026-10-30　**顔カメラの生体認証で各自のクラウドへ**　— 生体認証は弱いので家族紐付け等のルール。体温・心拍でログインも案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1112)<br>
◌ 2026-10-30　**最小限動く形の試作品の部品をブルックリンで**　— 1個の部品では足りない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1113)<br>
◌ 2026-10-28　**バイブコーディングの究極形に向け全デバイスを連動**　— すぐ創造したらすぐ作れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1111)<br>
◌ 2026-10-28　**ミーの設計書をがっつり作る**　— メタバース・没入型デバイスの現状を調べて反映。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1110)<br>
◌ 2026-10-27　**miiはWiiの延長、核はバイブコーディング**　— 拡張デバイスに入出力を送受信。まず投影・手でスクロール、没入は後。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1103)<br>
◌ 2026-10-27　**まず1台作る：ブルックリンで部品、建築を学ぶ**　— 識別センサーの装置。カメラでもよい。「家の中住んだらもうそこにあった」にしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1104)<br>
◌ 2026-10-16　**OSは専用端末一本、iOSはeSIMでプラグイン**　— プロ＝専用PC。エージェント専用端末で開発が完結。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1094)<br>
◌ 2026-10-16　**建築に統合：壁のセンサーで帰宅を判断して鍵が開く**　— 衛星通信を受け取り、取り外して外にWi-Fiを持っていける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1093)<br>
◌ 2026-10-10　**OSとeSIMを衛星につなぐ構想**　— 「通信は通信であった方がいい」。飛ばしすぎ制限が出る前に飛ばす。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1087)<br>
◌ 2026-10-10　**最初は大学に合わせたものだけ作る・Web版OSを整える**　— RockstarOSのWeb版（Twitter風）はある。整えたらeSIMに入れられる。今のはPixel用。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1083)<br>
◌ 2026-10-10　**ミニはミニ、プロは開発用（一緒なら最強）**　— 「ミニはミニ。プロは普通にAI開発として触ってほしい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1080)<br>
◌ 2026-10-10　**携帯はリモコン感覚、アプリは作らない**　— メインの動きは違うハードで。携帯は家に置く。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1070)<br>
◌ 2026-09-22　**アボカドのマークを押すと電源が入る（共通）**　— 機械なら共通にしよう。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1034)<br>
◌ 2026-09-22　**インテリアとして売る・年1回のコレクション発表**　— グラスなし没入（「ミニマムチームラボ」）。床・スクリーンが最大のネック。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1032)<br>
◌ 2026-09-22　**avocadoMini：四隅カメラ＋投影の没入型ゲーム機（16万円）**　— 360度の動きを認識。5〜6台で合わせてパワーアップ。1台で180度・上下2m。「テスラみたいにアップデート」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1031)<br>
◌ 2026-09-22　**入口はゲーム、医療向けソフトとIP提携**　— 医者・医学生向け人体3D。スクエニ・サンリオと提携、IPキャラを現実に投影。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1033)<br>
◌ 2026-09-22　**ゲーム機自体がサーバー、ココナラもツールの一つ**　— Mac miniのように無線で全部つながる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1045)<br>
◌ 2026-09-22　**携帯に代わる端末：指を広げるとスクリーン**　— avocadoMini1台でPCになる。翻訳機は入口候補。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1044)<br>
◌ 2026-09-22　**OS根幹を入れるとデータが集まる（1台1万円のバイト）**　— みんな便利に使うが、こちらにはずっとデータが集まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1041)<br>
◌ 2026-09-21　**miiのメモ：OS＋LLM・四隅カメラ・没入型・一人称360度**　— 商品画像、インテリア、ハブのサーバー、グラス。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1028)<br>
◌ 2026-09-21　**OSは同じでいい（調べる）**　— 「Os おなじでいい しらべる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1029)<br>
◌ 2026-09-15　**段階：ハブ→OS→ローカルLLM→収益化→ハード→物理製品**　— だるまのような物にAIを入れる。Alexaより実用的な「スマートAI」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1022)<br>
◌ 2026-09-15　**まずPixelで試す（今後2週間はPixel中心）**　— Telegram版アボカドは保留か未決。かいやは「OSで始めたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1027)<br>
◌ 2026-09-14　**GrapheneOSをベースに自ブランド名のOSとして売る**　— 起動画面・表示名を変え、複数の名前・用途のOSとして販売。そのまま売るのではなく自分たちのOSとして見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L992)<br>
◌ 2026-09-14　**VPN付きとして売る（危険・未確定）**　— 実装されていなくても「VPN付き」として売り、後から追加。ExpressVPN等の組み込みを検討、5台程度なら価格上乗せ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L999)<br>
◌ 2026-09-14　**完全受注生産：注文後に最安の中古端末へOSを入れ発送**　— 1万7千〜2万2千円の中古端末を探す。在庫を抱えない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L994)<br>
◌ 2026-09-14　**OSごとに名前・特徴を変え、5種類を試作**　— セキュリティ重視、開発者向け、脱獄しやすい、子ども向け、プライバシー重視、ローカルAI搭載。どれが売れるか検証。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L998)<br>
◌ 2026-09-14　**子ども向けOS（親が管理、安全なYouTube）**　— 爆発的に売れる可能性。Google公式の子どもモードとの差別化が必要。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1002)<br>
◌ 2026-09-12　**中心OSは広い層向け、開発者名も出す**　— iOSのように誰が作ったかわかる。用途別OSは名前を出さなくてよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L971)<br>
◌ 2026-09-12　**RockstarOSを誰でも入れられるように（USB起動調査）**　— USB等からブート可能にできるかは調査。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L984)<br>
◌ 2026-09-12　**GrapheneOS等をベースに用途別OSを端末に入れて売る**　— GrapheneOSそのものでなく別のベースでもよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L970)<br>
◌ 2026-09-12　**Rockstar OS 1.0ができた**　— 「OSもできたかも。1.0だけ」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L980)<br>
◌ 2026-09-12　**Apple端末は独自OSの自由度が低い**　— Appleは最もハックしにくい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L987)<br>
◌ 2026-09-08　**BlackBerry独自OSを作りたい**　— 今のGitHubリポの機能・ツールを全部入れる。AIに一晩10時間の自律調査・要件定義・PDCAを依頼。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L966)<br>
◌ 2026-09-04　**層ごとに機能を変え、無料パッケージにする**　— 層によって機能を変える。無料のパッケージにする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L959)<br>
◌ 2026-09-04　**OSは2ヶ月でお金にする**　— 「OSは2ヶ月でお金にする」。機能はベータ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L954)<br>
◌ 2026-09-04　**OSのゴール：宇宙に役立つもの・まずマーケットイン**　— 長期は「宇宙行くのに役立つもの」。「蘭丸が使うもの（若者の間でバズる）」。フロントを見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L958)<br>
◌ 2026-08-31　**何かに特化したOS・層で機能を変える**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L938)<br>
