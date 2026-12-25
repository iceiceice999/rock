# 安全・法律・規約の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 45

## 2026-12

◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L25)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◐ 2026-12-25　**e-Stat は検索の頁を開くまま。サーバーを通る形は設計書だけ**　— 仮の決め。本人の確かめが出るまで作らない。　〔設計書だけ: `docs/services/noah-deep-estat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L6)<br>
│<br>
● 2026-12-25　**登録がそろわない手は門で止まる**　— 本人の名義で外へ出す手は、登録エージェントが付いている時だけ。書類は封をした箱にだけ入れる。NOAH\_HANDS は閉じたまま。　〔コードあり: `lib/noah-hand-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L8)<br>
│<br>
● 2026-12-25　**任せ方: 口座・身分証・支払いでも「鳴らさずに記録だけ」を選べる**　— 仮の決め。記録の 1 行は必ず残る。支払いは上限額がある時だけ。NOAH\_TRUST は閉じたまま。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L9)<br>
│<br>
● 2026-12-25　**受け取り箱の文から「奥を見る」**　— 共有の受け口は受け取り箱のまま。渡すのは端末の中だけ。本人の Chrome と本番では未確認。　〔コードあり: `lib/noah-inbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L5)<br>
│<br>
◐ 2026-12-25　**奥の入口の mii の声**　— 設計だけ。　〔設計書だけ: `docs/services/noah-deep-voice.md`〕　[出どころ](../services/noah-deep-voice.md#L1)<br>
│<br>
● 2026-12-25　**奥の入口: 選んだ資料の出どころを付けて書く**　— 写す・共有ができる。画面は 6 つの言語。本人の Chrome と本番では未確認。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../../CHANGELOG.md#L16)<br>
│<br>
● 2026-12-25　**奥の入口に自分の場所を足せる**　— 20 個まで（候補）。https の検索の頁を開くだけ。家の中の番地と .onion は断る。　〔コードあり: `lib/noah-deep-own.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)<br>
│<br>
◐ 2026-12-25　**見守りは設計書だけ。作る時も時刻 1 つだけを置く**　— 詐欺チェックと同じ組で、最後に動きがあった時刻だけ。履歴の表は作らない。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L4)<br>
│<br>
◐ 2026-12-22　**センサーによる見守りの案**　— 通知先は本人が選んだ人。居場所・生体識別・思想の分類・自動通報を対象外とする。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L68)<br>
│<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L81)　（主な分野: mii・RockstarOS）<br>
│<br>
○ 2026-12-19　**最初の仕事は利用者本人の名義で扱う**　— 会社が一括で受ける案は採用しない。4,000〜5,000人は当時の検討上の目安。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L34)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-18　**大切な人の詐欺チェックと連絡**　— 本人が選んだ内容を端末で確認し、同意した組だけに危険の種類と時刻を知らせる。　〔コードあり: `lib/noah-scam-guard.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L90)<br>
│<br>
● 2026-12-17　**声の照合は、登録した 1 人の声に近いかを見るだけ**　— Cardputer ADV で録った声を Mac の中で比べ、「登録者に近い」「別の声に近い」「判定を保留」の 3 つで出す。本人確認・許可・支払いには使わない。通常の Eve とは別の起動ファイルで動く。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_speaker.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L20)　（主な分野: mii・RockstarOS）<br>
│<br>
◐ 2026-12-14 03:56　**同じ日の 2 つの音声メモは、同じ物を 2 つ作らない形にまとめる**　— 03:52 のメモ（Dove と登録エージェント。PR #363）と、この設計書のメモを 1 つにまとめる。取りに行く Agent は Dove、選び方は見方、通知の好みは任せ方（門が読む本人の好み）。作業票は 297〜303。設計書 2 章の K6・K7（設計した人の判断。本人の確かめ待ち）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L133)　（主な分野: そのほか）<br>
│<br>
● 2026-12-14 03:56　**任せ方: 種類ごとに、たずねる・知らせる・任せる**　— 8 つの種類ごとに本人が段を決める。既定は 11-18 の「完全自動化する」に合わせて待たずに進める段に寄せ、たずねるのは支払いと、本人が「たずねる」にした種類だけ。口座・身分証・支払いは「知らせる」より下げない床（設計した人の判断。本人の確かめ待ち）。門が読む本人の好みで、委任状の代わりにはしない。切り替え NOAH\_TRUST（設計書 6 章、作業票 298）。 実装は PR #365（設定は閉じたまま）。 2026-12-25 に、手の門から読む形と、口座・身分証・支払いでも鳴らさずに記録だけ残す段を足した（仮の決め）。設定は閉。0103 の表は本番に未適用。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L126)<br>
│<br>
● 2026-12-14 03:52　**登録エージェントが、パスポートまで預かる（投函口の箱）**　— ブラウザの中で封。開けるのは登録を実行する役だけ。だれにも表示しない。マイナンバーは預からない。作業票 292。 設定は閉。公開鍵は空。　〔コードあり: `lib/noah-identity-seal.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L134)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
◐ 2026-12-14 03:52　**委任状の範囲の中は、初めての相手でも聞かずに進める**　— 1 回だけ同意。渡した時に知らせる。応募 1 日 10・登録 月 5・12 か月（確認待ち）。作業票 293。　〔設計書だけ: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L136)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-11 03:41　**お金を賭ける市場は作らず、予測リーグだけ実装**　— 免許の無い賭けの市場は作らないと Claude が答えた。　〔コードあり: `app/noah/league/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L239)<br>
│<br>
● 2026-12-11 03:30　**SNS の自動送信は「ルール」を承認し、機械の守りを通す**　— 1通ごとの確認は無い。入れてよいリンクだけ・@禁止・1日の上限・全停止ボタン。　〔コードあり: `lib/noah-sns-core.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)<br>
│<br>
● 2026-12-11 02:59　**「ディープウェブとの橋」: 検索に出ない正規の場所への入口を作る**　— 判定せず並べるだけ。言葉はNoahのサーバーを通さず残さない。.onionは巡回しない。spec-260。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1327)<br>
│<br>
● 2026-12-11　**関係者の判定は認証済みaccountか用途限定の印が一致した時だけ**　— credential\_sha256 は端末の印に使わない。欠けた印は未知。titleOpen等は真、marketOpen・careOpen は偽。　〔コードあり: `lib/noah-market-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L216)<br>
│<br>
● 2026-12-04 21:46　**SpiderはHugging FaceのAgentを使う前に版を固定して検査結果と照合**　— 危険・要注意・未確認・上限超過のどれかで、取り込み・再利用・公開Gradioへの依頼を止める。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
│<br>
● 2026-12-04 04:42　**成人向けの分類は語の意味で決める**　— 年齢の意味の「成人」や「18+」(版番号)は根拠にしない。明確な語は成人向けのまま。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L365)<br>
│<br>
○ 2026-12-04　**個人用Spiderは公開元のリリースと調査報告も読む**　— 各AgentのTorでの提供と地下での利用について、出典と前回から判明したことを通知する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L389)<br>
│<br>
● 2026-12-04　**成人向け・無検閲・顔の差し替えは18歳以上だけに出す**　— 「18歳以上です」と答えた人にだけ出す。最初は隠し、設定で切り替える（Q3）。　〔コードあり: `components/noah-adult.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L386)<br>
│<br>
● 2026-12-02　**個人用Spiderが公開Tor情報源と地下活動を調べ知らせる**　— 新しい AI Agent や裏付けの更新を本人へ。取得経路を記録。12月4日に対象を広げた。　〔コードあり: `toolkits/spider-guard/agent-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L419)<br>
│<br>
● 2026-12-01　**成人向け一律除外をやめ、定期収集を正本へ切り替え**　— 11月22日の一律除外を更新。成人向けの公開Agentを収集・掲載し検索にも出す。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L434)<br>

## 2026-11

○ 2026-11-29　**モデル同梱のマルウェアもSpiderの検知対象にする**　— 危険な直列化形式・遠隔コード読込を読み込み前に止める。GGUFは固定hash・容量・構造を検査。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1287)<br>
│<br>
◐ 2026-11-28 17:03　**公式を名乗る別作者のインストーラーを紹介から外す**　— 外すのは名前と説明の決まりだけ。審査者が外す物は本人が決める。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L479)<br>
│<br>
● 2026-11-28　**Agent登録時にSpiderの読み取り検査を接続しリファクタへ渡す**　— 変更前後の検知を保存。秘密/個人情報候補はモデルへ渡さない。　〔コードあり: `scripts/build-spider-inspector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1285)<br>
│<br>
◐ 2026-11-25　**eSIMと本人確認から本人専用の非公開クラウドを使える設計**　— 隔離・暗号化。具体的な犯罪の兆候は人の確認と法的手続きを経て最小限を公的機関へ。自動通報はしない。task132。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L534)<br>
│<br>
◐ 2026-11-25　**データ販売はしない（今は）と、検知を国・警察へ売る案**　— データはキープしたまま売る案もあり、05 の方針と合わせて決める。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1069)<br>
│<br>
◐ 2026-11-25　**SIMの秘密鍵で守りを固め、犯罪を防ぐ案**　— 国・警察へ形で示す。通信の秘密と個人情報保護法の中で作り、利用者に隠さない。　〔設計書だけ: `docs/services/noah-safety-early-warning.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L546)<br>
│<br>
● 2026-11-22　**Noah アカウントを取込・掲載・取り下げ担当にし、権限は所有者scopeに固定**　— ログイン名の文字列ではなく安定した所有者scope。接続確認を依頼完了や利用人数に昇格しない。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L693)<br>
│<br>
● 2026-11-21　**取り下げ・報告の窓口は smash@avoado.si**　— NOAH\_REPORT\_CONTACT。/noah/help#bot の節と一覧・詳細からの道。　〔コードあり: `lib/noah-bot-notice.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L754)<br>
│<br>
● 2026-11-21　**共通アカウントのパスワードは 8 文字以上**　— 15文字から変更。上限128文字、ハッシュ・試行回数制限・所有者照合は維持。　〔コードあり: `components/rockstar-account.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L697)<br>
│<br>
◐ 2026-11-20　**提案：侵入試験Agentは共有の雲で受けない**　— 規約と商標は専門家の確認が要る。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L773)<br>
│<br>
◐ 2026-11-20　**Agent が動く時に画面をジャックしない**　— 他人の Agent は画面と入力装置の無い専用端末でだけ動かす。本人の端末を操作する Agent は受けない。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L766)<br>

## 2026-10

◌ 2026-10-10　**情報は専用鍵クラウドかローカル、サーバーに置かない**　— パスポートは狙われるので危ない。目の生体認証はミニでできる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L961)<br>
│<br>
◌ 2026-10-07　**セキュリティを強みにする：エージェントの情報を抜かれない**　— Private Pixelの延長。設定が面倒なエージェントをヘルスケア用などパッケージ化。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L948)<br>
│<br>
◌ 2026-10-07　**アボカドLLCを2026-09-27にNY州で設立済み**　— 新聞2紙6週間掲載の手続きは必要。米国の電話番号・メールボックスはまだ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L944)<br>

## 2026-09

◌ 2026-09-22　**ブロックチェーン界隈には入らない・売り抜けしない**　— 詐欺しやすい環境のため。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L931)<br>
│<br>
◌ 2026-09-14　**ユーザーデータ収集：キーワードだけ抽出**　— 音声・生活音は技術的には可能だが「いらないのでは」。目的と同意の取り方は未整理。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L883)<br>

## 2026-08

◌ 2026-08-23　**自前のサイバーセキュリティモデルは保留**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L811)<br>
