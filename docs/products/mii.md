# mii — くわしい記録

[READMEへ戻る](../../README.md#mii) · [製品ごとの詳細の一覧](README.md)

miiの構造、短編、配線図、通信、火災警報、研修の比較試験の説明と、確認の記録を置く場所です。READMEには、入口の説明と画像だけを置きます。

## 新しい記録（上が新しい）

- 2026-12-27　[H で手順を覚える](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md#lessons) 試作を追加。実際の秒数を計る、短い合図を組み合わせる、傾きから係を選ぶ操作は本体だけで使える。既存の M で周囲の変化からも提案。任意の iPhone 入力は端末内で認識した文字を Bluetooth LE で渡す。本人用アプリの更新、更新範囲外の全バイト一致と再起動を確認。手順と無線の試験範囲は [PR #470](https://github.com/iceiceice999/rock/pull/470) に記録。

- 2026-12-27　[本体で声から作る手順](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md#voice-agent) を追加。U で短い声の合図を 3 件まで保存し、オフラインでタイマーや既存の係を呼び出す。自由な日本語の依頼と実行は模擬試験まで。費用の発生し得る受け口は未配備。実機は本人用アプリ更新後の全領域照合と起動を確認（作業票 301、PR #469）。

- 2026-12-27　[Cardputer ADV 本体の Agent](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md#pocket-agent) を G または Mac OFF で Enter 5 秒から作れるようにした。条件と動作を指定し、本体に 8 体まで保存できる。確認画面より先の Enter、家族の長文の省略、停止後に隠れる受信結果、測定中の自動募集検索も修正。本人用アプリを更新し、更新範囲外の全バイトが変わらず、実機で G を押すと「＋ 新しく作る」が出ることを確認。保存・実行は模擬試験まで。Mac なしの自由発話と Noah 登録は未実装（作業票 301・PR #466）。
- 2026-12-27 端末の Eve の小さい直し（PR #461）。「10回で止めました」の文が、次の別の答えの画面に出ないようにした。家族で使う時に、依頼の履歴を書けなくても、答えの読み上げは続け、履歴を残せなかった事を声で伝える。Mac が無い時の道（作業票 301）は、端末に依頼を 1 件残す場所と、同じ番号で聞き直す部品まで作った。まだ本体の画面にはつないでいないので、Mac が無い時に Agent は作れない。模擬の試験だけで、実機は未確認。
- 2026-12-25 Cardputer ADV を Mac につなぎ、話した内容を確かめて Enter を押すと、自分用 Agent が 1 体できる。任せ方の待ちにも、端末の Enter と Del で答えられる（作業票 301・PR #437）。[使い方](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md)。模擬の試験とファームのビルドまで確認。実機未確認。作った Agent は、続けて「短く直して」のように話して直せる。画面には名前を出し、声では「エージェントを作りました。」とだけ知らせる。
- 2026-12-25　端末から頼んだ HTML と Agent を、「直して」「足して」と話して続けて直せる。作る前に合格の条件を画面に出し、足りなければ 10 回（候補）まで自分で直す。Del で止められる。ホームで Enter を 5 回押しても Eve につながる。Agent を作る入口（作業票 301）が入るまで、Agent の直しは端末からは始まらない。実機では未確認（W-eve-on-device-2・8）。
- 2026-12-25　端末の[決まった機能の一覧](../mii/design/30-cardputer.md)（2 行）と、入れていない物（14 行）を作った。募集の一覧が読めない時は、前の一覧と時刻を出す。月の目標からの試算は、本人の試作機だけ。実機は未確認（W-mii-hardware-1・2）。
- 2026-12-25 [箱と最初の 3 分・回線の部品の調べ](../mii/cardputer-box-and-network.md)を追加。箱の中身、人が測る手順、通信の部品 4 つの比べ、人に見せる 3 つの場面（作業票 302・PR #438）。箱の試験・部品の購入・実回線は未実施。

- 2026-12-22 [距離計と慣性センサーの記録をMacで確認する手順](../structure/01-mii.md#usb-lidar)を追加。作業票322。保存データから観測の下書きを作る試験。実機での距離精度は未確認。

- 2026-12-21 [Cardputer ADVの仕事](../../codex/tasks/318-eve-monthly-orders.md)で月70万円の試算とUSB経由の公開案件を実機で確認。本体単独の募集取得はWi-Fi接続待ち。

新しい記録は、この見出しのすぐ下に `- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。

- 2026-12-19 [話した人の見分け](../services/eve-who-spoke.md)を Cardputer と Mac の Eve に追加。登録した家族のうち話した人の保存先・直前の成果・履歴へ振り分け、迷ったら「？」で聞き返す。合成の試験だけで、実機の 2 人の試験は未実施。
- 2026-12-14 [クラウド試験の実行番号復元とUSB表示](../mii/design/30-cardputer.md)を実機で確認。
- 2026-12-14 [miiの電源を切った間の仕事と成果の再取得](../mii/design/30-cardputer.md)を追加。公開サンプル用。
- 2026-12-14 [Noahの実機試験](../mii/design/30-cardputer.md)でEnter許可とB却下をMacの受信履歴まで確認。
- 2026-12-14 [CardputerとMacの設計](../mii/design/30-cardputer.md)を追加。登録確認をMacに蓄積し、許可・却下・時間切れを区別。
- 2026-12-14 [Noahの入力確認とEveの音声通知](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md)を追加。実機で音声の再生完了とビープ音の受付を確認。
- 2026-12-14 [青い海の生成不良と再試験](../../systems/rock-star-os/targets/avocado-mini/noah-lite/troubleshooting.md)を記録。指示変換と画像検査を修正し、Cardputer ADVで描画応答を確認。
- 2026-12-14 [Eveのローカル選択と画像表示](../../systems/rock-star-os/targets/avocado-mini/noah-lite/troubleshooting.md)を追加。合成音声から夕景を生成し、実機で画像表示中の応答を確認。
- 2026-12-14 [Cardputer ADV の表示とEve音声入力](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md)を追加。Enterを5秒長押ししてMacでHTMLを生成・修正する試作。実機の表示寸法と合成音声による生成を確認。
- 2026-12-14 [Noah軽量版の実機障害記録](../../systems/rock-star-os/targets/avocado-mini/noah-lite/troubleshooting.md)を追加。旧版の再起動後の拒否と、専用保存領域への変更後に起きた再登録エラーを記録。2区画への交互保存で実機再起動後の待機と8値を復元。電池運転・元の仕事への同期は未確認。
- 2026-12-13 [Noah軽量版の測定手順](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md)を追加。ESP32-S3向けビルド、仮想USBの切断・再接続と同じ仕事への記録を確認。実機への書き込み・電池運転・再接続は未確認。
- 2026-12-12 [本体の内部設計](../mii/design/29-internal-architecture.md)を改訂。MacとESP32-S3のUSBで108往復が一致。内蔵温度センサーの8件をMacで受信し、Eveの保存からNoahの同じJobの再開と計画取消まで、隔離したローカルD1で確認。

## 2026-12-08 にREADMEから移した記録

以下は、2026年12月8日までREADMEにあった文章です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。

<!-- moved-from-readme:start -->

### READMEの冒頭にあった紹介

miiは、声でEveに頼み、部屋に映った成果を手で操作するために開発している空間コンピューターです。

空間SIの現行研究: [mii・部屋全体を裸眼／工事なしで表示する新規開発設計](../mii/design/28-room-scale-si-rd.md)。共通OSを維持し、出射面の反例計算、研究部品、段階予算を整理。卓上は製品目標にせず、全室の物理成立は未実証。

<a href="https://avocadomini.si/#technology">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../assets/readme/mii-tower-on-dock.webp">
    <img src="../assets/readme/mii-body-motion.webp" alt="円形ドックに載ったmiiの全景から、筐体の内部に寄っていく公式デザイン映像" width="100%">
  </picture>
</a>

*miiの外観と内部構造を描いたコンセプト映像。* [公式サイトで構造を見る](https://avocadomini.si/#technology)

<a name="films"></a>

### 暮らしの中のmii

料理で両手がふさがっているとき、手を止めずに残り時間を確かめる。公式サイトの短編「料理」は、その使い心地を描いています。

[![キッチンで調理を続けながら、手元の横にあるタイマーを確認する5秒間のコンセプト映像](../assets/readme/mii-kitchen.webp)](https://avocadomini.si/#quick-scenes)

*公式サイトの5本の短編。朝の光、集中するときの日よけ、外での制作、料理中のタイマー、夜の足元の灯りを描いたコンセプト映像です。*

[朝](https://d8j0ntlcm91z4.cloudfront.net/user_3ImsN7zDg5XAxCTCNf16qVkxzVQ/hf_20261028_201649_fe60d9fe-0cb2-4101-b833-4afbc7cfe769.mp4)　·　[集中](https://d8j0ntlcm91z4.cloudfront.net/user_3ImsN7zDg5XAxCTCNf16qVkxzVQ/hf_20261028_201649_1efcbbf2-15f6-4650-8089-16a7679b7ce3.mp4)　·　[創作](https://d8j0ntlcm91z4.cloudfront.net/user_3ImsN7zDg5XAxCTCNf16qVkxzVQ/hf_20261028_202029_48890df7-1fdf-49bf-b749-eae800aacdd5.mp4)　·　[料理](https://d8j0ntlcm91z4.cloudfront.net/user_3ImsN7zDg5XAxCTCNf16qVkxzVQ/hf_20261028_201647_7fafb347-3f1d-47e2-97fd-67e407a11d1c.mp4)　·　[夜](https://d8j0ntlcm91z4.cloudfront.net/user_3ImsN7zDg5XAxCTCNf16qVkxzVQ/hf_20261028_201650_242a20a0-0837-4b0a-827b-c90c76088834.mp4)

<a name="mii"></a>

### 声と手を受け取る、4本のTowerとHub

部屋の中で表示を指すと、四方向のTowerが手の位置を捉えます。別体のHub上でRockstarOSが入力をまとめ、表示層に渡す設計です。表示層は使う空間に合わせて差し替えられます。Towerが1本のときは、Eveの機能を限定して使う想定です。

[![miiのセンサー部の接写。黒い帯の中にレンズが並び、上下を銀色の筐体が挟んでいる](../assets/readme/mii-sensor-detail.webp)](https://avocadomini.si/#product-details)

*Tower上部のセンサー帯のデザイン案。* [miiの構造](../structure/01-mii.md) · [R5設計](../avocado-mini-r5/README.md) · [V2の比較研究](../mii/design/v2-study/README.md)

<details>
<summary>空間入力とMaterial Inventionの実装を見る</summary>

空間入力の実装と機種設定から、手の入力がどこで処理されるかを追えます。Material Inventionには再計算用sandboxと設計資料があり、シミュレーション・実験室接続は未実装です。[空間入力のコード](../../lib/mii-spatial-input.ts) · [機種設定](../../systems/rock-star-os/targets/avocado-mini/) · [Material Inventionの設計](../rockstaros-avocado-mini-complete-design.md) · [製品サイトのコード](../../sites/avocado-mini/)

</details>

### READMEの末尾にあった追記

開発用検証装置（本体ではない）の配線図: `python3 docs/mii/design/wiring/render-wiring.py --output output/pdf/mii-prototype-wiring.pdf`（reportlabと日本語fontが必要）。選定品14点、端子間接続9系統。Mac以外の所持と実機受入は未確認。

mii本体HW1の配線図: `python3 docs/mii/design/body-hw1/render.py` → `output/pdf/mii-body-hw1-wiring.pdf`（reportlabと日本語fontが必要）。[19章](../mii/design/19-body-hardware.md)の4 Tower＋専用Hub＋表示部、31 BOM行・12ネット・14接続系統と、[通信20章](../mii/design/20-connectivity.md)のWAN追加2部品/2接続を全7枚にまとめる。静的照合は `python3 docs/mii/design/body-hw1/check.py`。実機通電、firmware/adapter、閉箱と光学は未受入。

可搬miiの通信Coreは[22章 P3](../mii/design/22-integrated-radio.md)でLTE/衛星共用Murata・Wi-Fi・GNSS・電池を一式に選定。P3.1ではアプリ経路とmodem網維持を分離、共通OSは同じ。充電DC5521と任意RJ45を外す。印刷図は `python3 docs/mii/design/portable-p3/render.py` → `output/pdf/mii-portable-p3-wiring.pdf`（6枚、reportlab＋日本語font）、整合確認は `python3 docs/mii/design/portable-p3/check.py`。条件付き図面で、同居RF/日本NTN適合/kit antenna/USB給電契約・実機は未受入。[23章の調達判定・照会状況](../mii/design/23-japan-procurement.md)で日本向け条件を照会する。全部品の一括購入は回答待ち。P2は前案として保持。

miiの追加商品要件は[24章 火災警報機能](../mii/design/24-fire-alarm.md)。住宅・店舗／ビルの両方を対象に、独立した固定警報部と着脱できる共通OS部を設計する。[25章の後付けハード設計](../mii/design/25-retrofit-fire-hardware.md)に部品型番・住宅用接点／絶縁USB配線・検定／設置条件をまとめた。新規建物配線・AC100V直結・天井内工事なしを目標にする。完成品検定・ビルOEM head・全通信同時電力・施工受入は未完了。評価図は `python3 docs/mii/design/fire-f2/render.py`、静的照合は `python3 docs/mii/design/fire-f2/check.py`。

#### mii研修比較キット

miiの用途検証には[成人職業研修の比較試験](../mii/training-study.md)を追加しています。[ローカルキット](../../systems/rock-star-os/experiments/motion-parallax/training-study/README.md)で同難度を狙った3教材・順序割付・匿名記入票・翌日課題・ローカル集計を生成できます。部屋全体・裸眼・工事なし・共通OSは最終目標として維持。模擬検証済みで、実頭追跡・実参加者・全室光学は未受入です。

#### mii消防F3の設計確認

最新の[26章](../mii/design/26-fire-certification-power.md)は、工事不要の目標を維持した検定条件・既設互換性・独立給電の評価設計です。`python3 docs/mii/design/fire-f3/check.py`、reportlab環境で同dir `render.py` により配線整合と7頁PDFを再生成できます。24部品行/20接続、能美防災・ホーチキ・ニッタン・パナソニックの4社8系列を比較、共通OS不変。市販電池は机上評価用であり、完成miiの天井取付・検定・全通信実機受入は未完了です。

<!-- moved-from-readme:end -->
