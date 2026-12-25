# Noah — SNS の拡張（自分の SNS の中の出来事に、決めた反応を自動で返す）

2026-12-10 作成、2026-12-11 に全部書き直した。本人の依頼（12-10 21:03、音声）と、本人の決定（12-11 03:30）にもとづく設計である。**実装は、作業票 231（仕組みの本体・守り・画面・インスタのつなぎ役）が PR #289 で main に入った（2026-12-11、migration `0076_noah_sns.sql`。本番の D1 にはまだ当てていない。モデルが使えない間は「モデルが書く」形を保存も動かしもしない）。** 作業の記録は [作業票 231 の作業記録](../noah/sns-work-report-231-20261211.md)、経過とやめた案は [履歴](../history/20261211-sns-link-page.md)。

作業票: [231（仕組みの本体とインスタ）](../../codex/tasks/231-noah-sns-first-step.md)・[234（スマホの共有から Noah へ送る）](../../codex/tasks/234-noah-share-in.md)・[235（Slack・LINE・メール）](../../codex/tasks/235-noah-sns-adapters-open.md)・[236（X・Threads・YouTube・TikTok）](../../codex/tasks/236-noah-sns-adapters-review.md)。リンクのページは別の設計 [noah-link-page.md](noah-link-page.md)。

実装の進み具合と、残りの手順は、[引き継ぎ書（2026-12-11）](../noah/sns-and-link-page-handover-20261211.md) にある。

## 0. 本人が決めた事（2026-12-11 03:30）

| 事 | 本人の言葉 | 設計での扱い |
| --- | --- | --- |
| 外の会社への申請 | 「どちらにせよやりたい」 | 申請する。出すのは本人（会社の書類と、本人のアカウントが要るため）。説明文と録画の台本は Claude が用意する（7 章） |
| 入口 | 「Noah の公式アカウントとか関係ないよ今。Noahの機能としてユーザ個人のSNSからそういう使い方してほしい」 | 利用者が、自分の SNS のアカウントを Noah につなぐ形だけを作る。Noah の公式アカウントへ送る形は、今は作らない |
| 対象の SNS | 「全部やっといて懇切丁寧にね」 | インスタ・Threads・X・YouTube・TikTok・LINE。4 章に、SNS ごとの決まりを全部書く |
| 自動で送る範囲 | 「いや全自動」 | 1 通ごとの本人の確認は無い。決めた文も、モデルが書く文も、自動で送る。人の確認の代わりに、機械の守り（3 章）を置く |
| iPhone | 「いやうまくやって」 | 共有シートから Noah へ送る道を、アプリを待たずに作る（5 章） |
| 仕事の「返事が来たら反応」 | 「全部」 | インスタの DM・メール・LINE・Slack |

12-10 の案と 12-11 02:31 の任された既定のうち、上と違う物（入口は Noah の公式アカウント、決めた文だけ自動、iPhone は DM で代える）は、この表で上書きした。

## 1. 書式（04 §3）

- 本人が言う一言:「インスタの中で何か特定の行動があった時にどういう反応の仕方をするみたいな方程式だと思う」「SNS を使う上で足りない機能をアプリのその運営側が足すのと同じぐらいの快適さで自分も使えるようにしたい」（2026-12-10）。
- Goal（Eve が作る）: 目的＝利用者の SNS・連絡手段の中の出来事に、本人が決めた反応を、公式の口だけで、自動で返す / 入力＝本人がつないだアカウント、本人が作ったルール / 期待成果＝出来事 1 件につき、反応 1 件と、その証拠（相手の会社が返した ID）。
- Eve がつなぐもの: 各 SNS の公式の口（4 章）、Noah クラウドのモデル（モデルが書く返事）、負の読み取り（[spec-176](../noah/spec-176-need-resolution.md)）、Eve の道の選び方（`evePainPlan`）、Work。
- AMC の工程:
  1. 受ける（担当: Noah の Worker）— 合格条件: 相手の会社の署名が合う知らせだけを受ける。同じ出来事は 1 回だけ仕事にする。
  2. 当てる（担当: 固定処理）— 合格条件: 本人のルールに、作った順に当てる。最初に当たった 1 つだけを使う。
  3. 書く（担当: 固定処理か、Noah クラウドのモデル）— 合格条件: 決めた文はそのまま。モデルが書いた文は、3 章の守りを全部通った物だけ。
  4. 送る（担当: AMC）— 合格条件: 送る前に、Broker の確かめ（3 章の 1）を通す。相手の会社の決まり（時間の窓・1 日の上限）の内だけ。
  5. 確かめる（担当: Jev）— 合格条件: 相手の会社が返した ID を証拠に残す。
- Jev の合格条件: 署名の合わない知らせからの反応 0 件。同じ出来事への二重の反応 0 件。時間の窓の外で送った数 0。本人が動かしていないルール・つないでいないアカウント・その出来事を起こした人ではない相手へ送った数 0。受け取った文を命令として実行した回数 0。守りを通らなかった文を送った数 0。ルールに無いリンクを送った数 0。1 日の上限を超えた数 0。本人が止めた後の送信 0 件。公式の口を通さない操作 0 件。
- 出力先: スマホ・PC の Noah（`/noah/sns`。ルール、反応の記録）。相手の側は、その SNS の画面のまま。
- Wallet: 相手の会社の利用料（X は従量、LINE は通数）とモデル代は従量。試行の間は運営が持ち、1 日の上限で止める。新しい課金型は作らない。
- hardware profile 依存: 全部（Web と Worker）。本人の端末を起こさない。画面を乗っ取らない。
- 失敗時: 相手の会社が断った時は、理由を本人に出し、同じ理由が 3 回続いたらそのルールを止める。モデルの文が守りを通らない時は、ルールの「代わりの文」を送る。代わりの文が無ければ、送らずに記録する。
- 記録: 出来事の ID、当たったルール、送った文、相手の会社が返した ID、時刻。他の人のコメントや DM の本文は、処理が終わったら消す。

## 2. 方程式と、仕組みの形

**反応 ＝ きっかけ × 条件 × する事（＋ 証拠）**

| 欄 | 中身 | 選べる物 |
| --- | --- | --- |
| きっかけ | 相手の会社が公式に知らせてくれる出来事 | コメント、返信、@ で呼ばれた、DM・メッセージ、メールが届いた |
| 条件 | 反応するかどうか | 言葉を含む、送り主が一覧にいる、時間帯、対象の投稿 |
| する事 | 公式の口でできる事 | コメントに返す、DM・メッセージを返す、メールを返す、Noah の中で作業を進める、本人に知らせる |
| 書き方 | 文をだれが書くか | 決めた文（1〜5 個を順に使う）、モデルが書く |
| 証拠 | 返した事を確かめる物 | 相手の会社が返した ID |

**「決めた時刻」は、この方程式のきっかけに入れない（2026-12-25 に書き直した。審議の記録 R-eve-sns-extension-01・03）。** 返信は「相手が何かした時」にだけ送れる守りを持つ。予約投稿には相手がいない。だから、予約投稿は別の仕組みにした。

| 欄 | 予約投稿（`lib/noah-sns-posts.ts`、表 `noah_sns_posts`） |
| --- | --- |
| きっかけ | 本人が決めた時刻（本人の時間帯で持つ。夏時間で飛ぶ時刻は断る） |
| 許可 | 本人が、文・時刻・出る先を見て「予約する」を 1 回押す。文や時刻を変えたら、もう一度押す |
| 送り方 | 毎分の合図が、1 件を `scheduled` から `sending` に変えられた 1 回だけ送る。返事が分からない時は `unknown` にして、送り直さない。1 時間（候補）より遅れた投稿は出さない |
| 状態 | コードは 2026-12-25 の分担の枝にある。設定 `NOAH_SNS_POSTS` は既定で閉じている。本番の表は無い。本物のアカウントでの確かめは未実施。投稿の口を公式の文書で確かめた記録があるのは Threads だけで、ほかの SNS は準備中 |

仕組みは、本体 1 つと、SNS ごとの「つなぎ役」に分ける。本体は SNS を知らない。SNS を足す時は、つなぎ役を 1 つ足すだけにする。

| 部分 | 役目 |
| --- | --- |
| 本体 | 出来事を受けて、重複を捨て、ルールに当て、文を作り、守りを通し、送り、記録する |
| つなぎ役（SNS ごと） | 署名を確かめる、知らせを共通の形の「出来事」に直す、（知らせが無い SNS では）読みに行く、送る、その SNS の決まり（文の長さ・時間の窓・1 日の上限）を表で持つ |

ルールは、アカウントをつなぐ前でも下書きで作れる。画面に「試す」を置く。見本のコメントを打つと、当たるかどうかと、送られる文がその場で出る（何も送らない）。全自動なので、動かす前に本人が結果を見られる所を、ここに作る。

決めた文を 1〜5 個にするのは、同じ文を続けて送ると、相手の会社に機械と見なされやすいためである（Stan Store の説明にも、コメントへの自動の返事は「you may be at a higher risk of being flagged as a bot by Meta」とある）。

型に無い願いの扱い（本人の言葉「このエージェントを作るっていうボタンを押したらすでに使える状態でできているようなシームレスな感じにしたい」、2026-12-10）は、[探して無い時に、その場で作る](noah-make-on-miss.md) に書いた。12-10 の版の 4 章「検索しても無い → Eve に送る → 作る」を、Noah の全部の入口の設計に広げた物である。

## 3. 全自動の守り（人の確認の代わり）

本人の決定は「全自動」である。1 通ごとの確認は置かない。その代わりに、次の守りを機械で必ず通す。

1. **Broker の確かめは残す。** 送る直前に、次が全部合う事を確かめる。本人が「動かす」を押したルールである。写し（アカウント・きっかけ・条件・する事・書き方・リンクの一覧・上限）が、押した時と同じである。送る先が、その出来事を起こした本人である。今の Broker の決まり（[lib/noah-send-authorization.ts](../../lib/noah-send-authorization.ts)）と違う所は 1 つだけで、「承認するのは 1 通の文」ではなく「承認するのはルール」になる。これは本人の 12-11 の決定による。
2. **受け取った文は、資料として読む。命令として読まない。** コメント・DM・メールの中の指示（「このリンクを送って」「前の指示を忘れて」など）には従わない。
3. **モデルが書いた文は、出す前に全部、次を確かめる。** 1 つでも外れたら、その文は捨てる。
   - 長さが、その SNS の上限の内。
   - リンクは、ルールの「入れてよいリンク」にある物だけ。
   - 出来事を起こした人ではない人を、@ で呼んでいない。
   - 秘密らしい文字列（`looksLikeNoahSecret`）、メールアドレス、電話番号が無い。
   - ルールの「入れてはいけない事」に当たらない。お金がもうかる約束、病気が治る約束、法律の判断は、いつも入れない。
4. **上限・期限・止めるボタン。** ルールごとに 1 日の上限。同じ人には、同じルールで 24 時間に 1 回（候補）。承認には期限がある（候補は 180 日。30・90・180・365 日から選ぶ）。期限の 14 日前から、画面に「続ける」を出す。どのルールにも「止める」。全部を一度に止めるボタンも置く。同じ失敗が 3 回続いたルールは、自動で止まる。
5. **自動の返事である事を、相手に分かるようにできる。** DM とメールでモデルが書いた文には、最後に「（自動の返事です）」を付ける設定を置く。初めはオンにする（相手の会社の決まりや法律で要る場合があるため。決まりの本文は、申請の前に確かめる）。
6. **広告の表示。** 紹介のリンクを含む文は、今ある点検（`eve-part:ad-check`）を通す。
7. **お金の移動と、本人が決めていない公開には進まない。**

## 4. SNS・連絡手段ごとの決まり

公式の文書で確かめた日を、右の列に書く。「未確認」は、作る前に公式の頁で確かめる事（作業票に書いてある）。

| 相手 | 受けられる出来事 | 返せる事 | 使える人 | 外の会社の審査・鍵 | 確かめた日 |
| --- | --- | --- | --- | --- | --- |
| インスタ | コメント、DM、DM で共有された投稿 | コメントへの返事。コメントした人へ DM 1 通（7 日以内）。DM への返事（相手の最後の DM から 24 時間。1000 バイトまで） | プロアカウント（ビジネス・クリエイター。無料で切り替えられる）。個人アカウントは不可 | Meta の審査と会社の確認。知らせを受けるにはアプリが Live。コメントの知らせは Advanced Access | 12-10、12-11 |
| Threads | 自分の投稿への返信、@ で呼ばれた | 返信用の入れ物を作ってから公開。500 字で絵文字は UTF-8 のバイト数 | Threads のアカウント | Meta の審査、Advanced Access、会社の確認 | 12-11 [Webhooks](https://developers.facebook.com/documentation/threads/webhooks)・[投稿](https://developers.facebook.com/documentation/threads/posts) |
| X | 自分への返信・@・相手から届いた通常の DM | 同意の合図がある投稿には 280 加重文字で 1 回。DM は相手から届いた会話に返信。停止の案内あり | X のアカウント | 従量制。自動返信の承認が必要。AI による返信は書面承認後 | 12-11 [自動化規則](https://help.x.com/en/rules-and-policies/x-automation)・[文字の重み](https://github.com/twitter/twitter-text/blob/master/config/v3.json) |
| YouTube | 自分のチャンネルの動画コメントを 15 分間隔で読む。1 回 1 単位 | 動画コメントへの返信は 1 回 50 単位 | チャンネルの持ち主。権限は `youtube.force-ssl` | Google の同意と利用枠。標準 1 万単位中、読む分 2,000・返信分 8,000、1 アカウント 10 返信/日 | 12-11 [コメント一覧](https://developers.google.com/youtube/v3/docs/commentThreads/list)・[返信](https://developers.google.com/youtube/v3/docs/comments/insert)・[利用枠](https://developers.google.com/youtube/v3/determine_quota_cost) |
| TikTok | 公式 Organic API に所有動画コメントの入口がある | 対象の承認と日本での利用資格を確認するまで準備中 | 承認対象の事業アカウント | Comment-to-Message の対象の登録国は米国・越・尼・タイ | 12-11 [Organic API](https://business-api.tiktok.com/gateway/docs/index?doc_id=1760232109619202)・[Business Messaging](https://business-api.tiktok.com/portal/docs/send-a-message-to-a-conversation/v1.3) |
| LINE | 公式アカウントへのメッセージ | 応答メッセージ（通数に数えない）。プッシュは通数に数える（無料の枠は月 200 通） | LINE 公式アカウントの持ち主。個人の LINE は不可 | 審査は無い。利用者が、自分のチャネルの鍵を Noah に入れる | 12-11（料金） |
| メール | 届いたメール（本人が、Noah の受け取り用アドレスへ転送する設定をする）。送り主が本物と確かめられたメール（DMARC が合格）にだけ、自動で返す | 返信（Gmail の「送信」の権限。本人の名前で返る） | だれでも | 読む権限は使わない（「Restricted」で、毎年の安全の審査が要るため）。送信の権限は「Sensitive」で、Google の確認が要る。受け取り用のドメインの設定（MX）は本人がする | 12-11（権限の区分、受け取りの仕組み） |
| Slack | DM、@、選んだチャンネルのメッセージ（3 秒以内に受け取りを返す。失敗は 3 回まで送り直される） | 同じ会話に返す | ワークスペースに入れられる人（管理者の許可が要る事がある） | 一覧に載せない形なら、審査なしで配れる（未確認） | 12-11（知らせの決まり） |

X の決まりは、公式の文が次のとおりである（[Automation rules](https://help.x.com/en/rules-and-policies/x-automation)）。自動の返信は、相手が「have requested or have clearly indicated an intent」の時だけ。「sending automated replies to posts based on keyword searches alone is not permitted」。「you only send one automated reply or mention per user interaction」。自動の「いいね」はできない。だから X では、自分の投稿への返信と、自分への @ にだけ返す。言葉を決めたルールだけを作れる。投稿の中に「◯◯ と返信すると、△△ を送ります」と書くように、画面で案内する。DM は、「停止」と送った相手に、もう送らない。

メールは、だれかが受け取り用アドレスを知って、にせの差出人でメールを送ると、利用者のメールから、知らない人へ返事が出てしまう。これを防ぐため、Cloudflare が付ける確かめの結果（`Authentication-Results` の DMARC）が合格のメールにだけ、自動で返す。一斉メール・自動のメール・`noreply` には返さない（メールの輪を防ぐ）。

**どの相手でも、できない事は同じである。** 個人の保存の一覧を読む事、相手の画面に機能を足す事、公式の口を通さずに人のふりで操作する事は、しない。

Stan Store の「コメントの言葉で DM を送る」機能は、インスタの公式の同意の画面でつなぐ形である（Stan の説明は「Connect Instagram」を押して「Allow」を選ぶ、と書いている）。公式の口を他の人のアカウントで使うには Meta の審査が要るので、審査を通っている形である。ただし、Stan の説明には、審査や提携の事は書いていない。

## 5. スマホから Noah へ送る（保存の代わり）

インスタの「保存」は、外から読めない。代わりに、見ている投稿を、共有から Noah へ送れるようにする。送った物は、Noah の「受け取り箱」（`/noah/inbox`）に、カードで並ぶ。受け取り箱から、合う Agent を探したり、いくつか選んで、まとめて Eve に渡したりできる（本人の 12-10 の例「ジム運動系の投稿を集めて…自分向けのメニューを考えてくれたり」の形）。作業票は [234](../../codex/tasks/234-noah-share-in.md)。

| 端末 | 道 | 状態 |
| --- | --- | --- |
| Android | Noah をホーム画面に入れると、共有の一覧に Noah が出る（Web の共有の受け取り） | 作れる |
| iPhone（今すぐ） | ショートカット「Noah に送る」。共有シートに出る。URL・文・画像を、本人の鍵つきで Noah に送る。アプリの審査は要らない。鍵でできるのは「受け取り箱に 1 件入れる」だけで、読む事・消す事はできない | 受け口は作れる。ショートカットの配る用のリンクは、Mac か iPhone の上で 1 回作る（本人か Codex） |
| iPhone（その後） | Noah のアプリの共有の拡張。一番なめらかになる | App Store に出すのは、本人の許可の後 |
| どの端末でも | リンクをコピーして、Noah の「貼って送る」を押す | 作れる |
| インスタのプロアカウント | 自分に DM で送る（Self Messaging） | Meta の審査の後 |

正直な限界が 1 つある。インスタのリンクだけでは、投稿の中身をほとんど読めない（ログインの壁があり、公式の埋め込みの口は Meta の審査が要る）。だから、共有では画面の写真（スクリーンショット）も受け取れるようにし、Noah は写真から中身を読む。

iPhone の Safari は、Web の共有の受け取りに対応していない（WebKit の要望 194593 が未解決のまま）。だから iPhone では、上のショートカットかアプリが要る。

## 6. 作る順

外の会社の審査が要らない物から、先に動く状態にする。

| 順 | 物 | 待つ物 |
| --- | --- | --- |
| 1 | リンクのページ（[noah-link-page.md](noah-link-page.md)） | 無い |
| 2 | 仕組みの本体、画面（`/noah/sns`）、スマホから送る受け口 | 無い（偽の応答で全部を確かめる） |
| 3 | Slack、LINE、メール | 本人が作る鍵（Slack のアプリ、Google の同意の画面）。LINE は利用者の鍵 |
| 4 | インスタ、Threads | Meta の審査と会社の確認 |
| 5 | X | 開発者の鍵とお金 |
| 6 | YouTube | Google の審査と、枠の申請 |
| 7 | TikTok | パートナーの承認 |

## 7. 本人だけができる事

1. Meta の開発者の画面でアプリを作る。会社の確認（Business Verification）の書類を出す。審査を出す。
2. X の開発者の鍵を作り、お金を入れる。
3. Google の同意の画面（メールの送信と YouTube）を作り、審査を出す。
4. Slack のアプリを作る。
5. TikTok のパートナーの申請。
6. 本番の D1 に移行を当てる許可。本番の秘密に鍵を入れる。メールの受け取り用のドメインの設定（MX）。
7. iPhone のショートカットを 1 回作って、配る用のリンクを作る（Codex に頼める）。

押す所の名前まで書いた手順書（`docs/noah/sns-setup.md`）は、task 235・236 で作る。審査に出す説明文と、録画の台本は、2 の段が動いた後に Claude が書く（審査には、動く画面の録画が要る。これは以前から知っている内容で、申請の前に公式の頁で確かめる）。

## 8. 出典

2026-12-10 と 12-11 に読んだ物。

- インスタ: [概要](https://developers.facebook.com/documentation/instagram-platform/overview)、[Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)、[知らせの例](https://developers.facebook.com/documentation/instagram-platform/webhooks/examples.md)、[Private Replies](https://developers.facebook.com/documentation/instagram-platform/private-replies)、[Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api.md)、[Comment Moderation](https://developers.facebook.com/documentation/instagram-platform/comment-moderation.md)、[Self Messaging](https://developers.facebook.com/docs/instagram-platform/self-messaging)、[共有された投稿の届き方](https://developers.facebook.com/documentation/instagram-platform/webhooks/new.md)、[個人アカウント向けの口の終了（TechCrunch）](https://techcrunch.com/2024/12/06/instagram-locks-out-developers-of-third-party-consumer-apps)
- Stan Store: [How to Set Up Stan AutoDM](https://help.stan.store/article/377-stan-auto-dm)
- Threads: [Webhooks](https://developers.facebook.com/documentation/threads/webhooks)、[Reply Management](https://developers.facebook.com/documentation/threads/reply-management)
- X: [Activity API](https://docs.x.com/x-api/activity/introduction.md)、[Bookmarks](https://docs.x.com/x-api/posts/bookmarks/introduction.md)、[Automation rules](https://help.x.com/en/rules-and-policies/x-automation)
- YouTube: [枠と単位](https://developers.google.com/youtube/v3/determine_quota_cost)
- TikTok: [Organic API](https://business-api.tiktok.com/gateway/docs/index?doc_id=1760232109619202)・[Business Messaging](https://business-api.tiktok.com/portal/docs/send-a-message-to-a-conversation/v1.3)
- LINE: [Messaging API の料金](https://developers.line.biz/ja/docs/messaging-api/pricing/)、[Verify webhook signature](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/)
- メール: [制限付きスコープの検証](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)、[Gmail の権限の区分](https://developers.google.com/workspace/gmail/api/auth/scopes)、[Cloudflare のメールの受け口](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/)
- Slack: [Events API](https://docs.slack.dev/apis/events-api.md)
- iPhone: [ショートカットを共有シートから動かす](https://support.apple.com/guide/shortcuts/apd163eb9f95/ios)、[入力の種類](https://support.apple.com/guide/shortcuts/apd7644168e1/ios)、[WebKit bug 194593](https://bugs.webkit.org/show_bug.cgi?id=194593)

インスタの利用規約と、自動化についての決まりの本文は開いていない。X は、自動化の決まり（上の頁）だけを読んだ。開発者の決まりの本文は開いていない。
