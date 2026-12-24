# 審議: SNSの拡張（eve-sns-extension）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 16 件（うち先例 11 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/eve-sns-extension.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/10 21:03 | P-20261210-10055d | 問い | 音声 | インスタの予約投稿や、特定の言葉がコメントに書かれた時に一斉に自動返信するボットやプラットフォームと同じ事を、Eve のプロンプトエンジニアリングでできないか、という問い。 | あり |
| 12/10 21:03 | P-20261210-f66cba | 理由 | 音声 | インスタに直接機能を載せるのは難しい。けれど、インスタの中で特定の行動があった時にどう反応するか、という方程式だと思う。 | — |
| 12/10 21:03 | P-20261210-5d639b | 希望 | 音声 | 今ある Agent の中で、SNS の拡張機能として使えるような物を作りたい。 | なし |
| 12/10 21:03 | P-20261210-d753fb | 案 | 音声 | 例: ジムや運動の投稿を集めている人のために、Agent が投稿を探してきたり、自分が見た物のブックマークの代わりに、自分向けのメニューをいい感じに考えてくれたりする。 | なし |
| 12/10 21:03 | P-20261210-9d55b7 | 案 | 音声 | 例: 仕事の系統でも、こういう人からこういう返事が来たらこう反応する、という使い方。 | なし |
| 12/10 21:03 | P-20261210-1425e0 | 希望 | 音声 | SNS を使う上で足りない機能を、アプリの運営側が足すのと同じぐらいの快適さで、自分も使えるようにしたい。 | なし |
| 12/10 21:03 | P-20261210-d0ce07 | 希望 | 音声 | UI はインスタの UI そのものではなく、Canva や Pinterest ぐらいの別サービスの UI を実現する。操作する先のプラットフォームも、同じぐらいの完成度のインスタである、という形。 | なし |
| 12/10 21:03 | P-20261210-0e75f3 | 問い | 音声 | それぐらいの物は、そもそも作れるのか、という問い。 | — |
| 12/11 03:30 | P-20261211-6d53f9 | 問い | 本人が打った | Stan store などには、インスタの特定のキーワードに反応して DM でリンクを渡す機能があるが、そういう物は公式に申請しているのか、という問い。 | — |
| 12/11 03:30 | P-20261211-92c2d3 | 希望 | 本人が打った | （公式に申請している物かどうかに関わらず）どちらにせよやりたい。続けて貼った 1 番の問いの後ろには、直接の答えは書かれていない。 | あり |
| 12/11 03:30 | P-20261211-d15a14 | 却下 | 本人が打った | Noah の公式アカウントは今は関係ない。Noah の機能として、ユーザー個人の SNS からそういう使い方をしてほしい、という事。 | なし |
| 12/11 03:30 | P-20261211-a36eb4 | 指示 | 本人が打った | SNS は（後にすると言われた LINE・TikTok・Threads・YouTube も含めて）全部やっておいてほしい。懇切丁寧に。 | あり |
| 12/11 03:30 | P-20261211-ffe902 | 決定 | 本人が打った | 「最初の 1 通を本人が確かめる」ではなく、全自動にする。 | あり |
| 12/11 03:30 | P-20261211-d6c853 | 事実 | 本人が打った | Noah の公式のインスタのアカウントは、まだ無い。 | — |
| 12/11 03:30 | P-20261211-b167c1 | 却下 | 本人が打った | 「専用アプリは作らず DM で代える」という案には「いや」。うまくやってほしい。Fable を使っているのだから、しっかりしてほしい。 | あり |
| 12/11 03:30 | P-20261211-7e4efb | 決定 | 本人が打った | 仕事の「返事が来たら反応」は、インスタの DM のほかに、メール・LINE・Slack の全部を入れる。 | あり |

## 2. 読み

**(1) 欲しい物は、返信のボットだけではない。足りない機能を、自分で足せる事。**12/10 21:03 の音声は、予約投稿と、言葉に反応する自動返信を例にして、「同じことをイブのプロンプトエンジニアリングでできないかな」と聞く（P-20261210-10055d）。仕組みの考えは「何か特定の行動があった時にどういう反応の仕方をするみたいな方程式」（P-20261210-f66cba）。狙いは、その後ろにある。「アプリのその運営側が足すのと同じぐらいの快適さで自分も使えるように」（P-20261210-1425e0）。だから、返信のルールの数を増やすだけでは足りない。

- P-20261210-5d639b ⇒ P-20261210-10055d［答える］「できないか」という問いを、「今あるエージェントの中で…作りたい」という希望にした。
- P-20261210-1425e0 ⇒ P-20261210-5d639b［広げる］作る事に加えて、公式の機能と同じくらい快適である事を求めた。

**(2) 例は 2 つの向きを持つ。**ジムの例（P-20261210-d753fb）は「探してきて」と「ブックマークの代わりに…自分向けのメニューを考えて」。集めた物を、使える形に変えて自分に返す向き。仕事の例（P-20261210-9d55b7）は「こういう人からこういう返事が来たらこう反応する」。相手に返す向き。今のコードは、相手に返す向きが厚く、自分に返す向きが薄い。

**(3) 画面の手本は、Canva と Pinterest。**P-20261210-d0ce07 は「インスタの UI そのものじゃなくて別サービス」で、「キャンバとかピンタレスト」ぐらいの完成度。インスタの画面をまねる事も、インスタの中へ機能を埋める事も求めていない。

**(4) 12/11 03:30 に、Claude の小さい案が 4 つ退けられた。**
- 入口を Noah の公式アカウントにする案 → 「関係ないよ今。Noahの機能としてユーザ個人のSNSから」（P-20261211-d15a14）。
- SNS をしぼる案 → 「全部やっといて懇切丁寧にね」（P-20261211-a36eb4）。
- 1 通目を本人が確かめる案 → 「いや全自動」（P-20261211-ffe902）。
- iPhone は DM で代える案 → 「いやうまくやって」（P-20261211-b167c1）。

共通の読み: 手間や範囲を、Claude の都合で小さくしない。退けられた案は、二度出さない（決まり 5）。

- P-20261211-d15a14 ⇒ P-20261210-5d639b［狭める］SNS の拡張は、利用者が自分のアカウントで使う機能だと決めた。

**(5) 仕事の返事は、4 つの道の全部。**P-20261211-7e4efb は「全部」。インスタの DM・メール・LINE・Slack を指す。

- P-20261211-7e4efb ⇒ P-20261210-9d55b7［広げる］仕事の返事に反応する場所を、4 つに決めた。

**(6) 審査は、やる向き。**Stan store が公式に申請しているかを聞いた後（P-20261211-6d53f9）、「どちらにせよやりたい」（P-20261211-92c2d3）。ただし、続けて貼った 1 番の問い（Meta への申請を出すか）の後ろには、答えが書かれていない。機能をやる事は決まり。申請を出す操作の「いいよ」までは、読み取らない。準備は全部しておき、出す所は本人が押す。

**(7) 予約投稿は、落ちている。**最初の問いの 1 つ目の例なのに、コードに無い。年表は「予約投稿・コメント自動返信のような方程式」をできた事にしている。本人が 1 番目に言った例なので、作る。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| 「いや全自動」と、外へ送る前の許可の決まり | 本人がルールを動かす時の 1 回を許可にする。1 通ごとの確認は足さない。文の守り・上限・期限・停止を機械で守る（決まり 6） |
| 「全部」と、TikTok の公式の口が使えない事 | 「全部」を取り消さない（決まり 10）。札は残し「準備中」と正直に出す。TikTok は、共有で受け取り箱へ入れる道を使えるようにする。人のふりをする操作はしない |
| 「探してきて」と、X の決まり（言葉で探しただけの相手へ自動で返信しない） | 場面が違う（決まり 7）。探すのは、本人に見せるため。見つけた相手へ自動で返信しない |
| 「今あるエージェントの中で」と、今の独立した画面 | 部屋を増やさない（12/12 P-20261212-7e9311）。今ある画面は残し、Agent と Eve の相談から同じルールを開けるようにする |
| 「どちらにせよやりたい」と、申請の問いに直接の答えが無い事 | やる事は決定、申請の送信は本人の操作（決まり 3・4） |

## 4. 現在の決まり

- **R-eve-sns-extension-01**［コードあり・本人］SNS の中で決めた出来事が起き、決めた条件に合うと、決めた反応をする。条件には「だれから」と「どんな返事」を入れられる。（根拠: P-20261210-5d639b, P-20261210-9d55b7）〔コード: lib/noah-sns-core.ts, lib/noah-sns-engine.ts, components/noah-sns.tsx〕〔試験: tests/noah-sns-core.test.mjs, tests/noah-sns-engine.test.mjs〕
- **R-eve-sns-extension-02**［一部あり・本人］利用者は、SNS に足りない機能を一言で頼むか型を選び、欄が埋まった下書きを見て、試して、動かせる。設定の説明書を読まなくても、ここまで進める。（根拠: P-20261210-1425e0）〔コード: components/noah-sns.tsx, lib/noah-sns-wish.ts〕〔試験: tests/noah-sns-wish.test.mjs〕
- **R-eve-sns-extension-03**［まだ無い・読み］自分のアカウントの投稿を、決めた時刻に 1 回だけ出せる（予約投稿）。（根拠: P-20261210-10055d, P-20261210-1425e0）
- **R-eve-sns-extension-04**［一部あり・本人］集めた投稿や動画から、自分向けのメニューを作れる。Agent が、公式の口と公開の頁から候補を探してくる事もできる。（根拠: P-20261210-d753fb）〔コード: lib/noah-clip-menu.ts, components/noah-inbox.tsx, lib/noah-x-likes.ts〕〔試験: tests/noah-clip-menu.test.mjs, tests/noah-inbox.test.mjs〕〔票: codex/tasks/262-noah-clip-menu.md〕
- **R-eve-sns-extension-05**［一部あり・本人］画面は、インスタの画面の写しではない別の画面にする。見本は Canva と Pinterest。同じ作業（型を選ぶ・直す・試す）で見比べた記録を残し、劣る所を直す。（根拠: P-20261210-d0ce07）〔コード: components/noah-sns.tsx〕
- **R-eve-sns-extension-06**［コードあり・本人］利用者が、自分の SNS のアカウントを Noah につなぐ。Noah の公式アカウントを経由しない。（根拠: P-20261211-d15a14）〔コード: lib/noah-sns-api.ts, lib/noah-sns-adapters.ts〕〔試験: tests/noah-sns-api.test.mjs〕
- **R-eve-sns-extension-07**［一部あり・本人］インスタ・Threads・X・YouTube・TikTok・LINE の全部を対象にする。使えない物は、理由と代わりの道を出す。（根拠: P-20261211-a36eb4）〔コード: lib/noah-sns-adapters.ts, lib/noah-sns-tiktok.ts〕〔試験: tests/noah-sns-instagram.test.mjs, tests/noah-sns-threads.test.mjs, tests/noah-sns-x.test.mjs, tests/noah-sns-youtube.test.mjs, tests/noah-sns-tiktok.test.mjs, tests/noah-sns-line.test.mjs〕
- **R-eve-sns-extension-08**［コードあり・本人］仕事の返事への反応は、インスタの DM・メール・LINE・Slack の 4 つで使える。（根拠: P-20261211-7e4efb）〔コード: lib/noah-sns-instagram.ts, lib/noah-sns-mail.ts, lib/noah-sns-line.ts, lib/noah-sns-slack.ts〕〔試験: tests/noah-sns-mail.test.mjs, tests/noah-sns-line.test.mjs, tests/noah-sns-slack.test.mjs〕
- **R-eve-sns-extension-09**［コードあり・本人］本人がルールを動かした後は、全自動で返す。1 通ごとの確認を求めない。守りを通らない文は送らない。（根拠: P-20261211-ffe902）〔コード: lib/noah-sns-broker.ts, lib/noah-sns-engine.ts〕〔試験: tests/noah-sns-engine.test.mjs〕
- **R-eve-sns-extension-10**［一部あり・本人］iPhone で見ている投稿を、共有から Noah の受け取り箱へ直接入れられる。DM で自分に送る形を、代わりにしない。（根拠: P-20261211-b167c1）〔コード: app/api/noah/inbox/shortcut/route.ts, toolkits/noah-ios-autofill/project.yml〕〔試験: tests/noah-inbox.test.mjs〕〔票: codex/tasks/234-noah-share-in.md〕
- **R-eve-sns-extension-11**［一部あり・本人］外の会社の審査が要っても、この機能をやる。申請に要る説明・画面の録画の台本・確かめる物をそろえる。申請を出すのは本人。（根拠: P-20261211-92c2d3）〔コード: docs/noah/sns-setup.md, lib/noah-sns-instagram.ts〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。退けられた 4 つの Claude の案（公式アカウントの入口・SNS をしぼる・1 通目の確認・DM で代える）は、2 章の (4) に「二度出さない物」として書いた。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/services/noah-sns-extension.md（0〜7 章）、docs/noah/sns-setup.md（鍵と審査の手順）、docs/services/noah-clip-menu.md（今日の分）、docs/noah/ios-shortcut-noah-share.md
- コード: lib/noah-sns-core.ts（ルールの形・当てる式・守り）／lib/noah-sns-engine.ts（受ける→当てる→送る。tick は 269 行）／lib/noah-sns-broker.ts（送る直前の確かめ）／lib/noah-sns-adapters.ts（8 つのつなぎ役の表）／lib/noah-sns-{instagram,threads,x,youtube,tiktok,line,mail,slack}.ts／lib/noah-sns-api.ts／components/noah-sns.tsx（画面 /noah/sns）／web-worker.ts:38（メールの受け口）／app/api/noah/automation/tick/route.ts:20（毎分の合図から tick）／components/noah-inbox.tsx（受け取り箱）
- 試験: tests/noah-sns-{core,engine,api,instagram,instagram-refresh,threads,x,youtube,tiktok,line,mail,slack,wish,provider-quota}.test.mjs、tests/noah-inbox.test.mjs、tests/noah-clip-menu.test.mjs
- 表・migration: 0076_noah_sns.sql（noah_sns_accounts・rules・events・model_usage）、0077_noah_inbox.sql、0079_noah_sns_provider_controls.sql。作業票の一覧は、本番 D1 に 0076 を「未適用」と書いている（今の状態は未確認）
- 機能の設定: 開け閉めの旗は無い。鍵がそろうまで「準備中」になる: NOAH_SNS_TOKEN_KEY、NOAH_IG_*、NOAH_THREADS_*（+ _REVIEWED）、NOAH_X_SNS_*（+ _REVIEWED・_AI_APPROVED）、NOAH_YOUTUBE_*。本番に入っているかは不明
- 作業票: codex/tasks/231・234・235・236（✅ main）、230（X のいいね。🔶）、262（今日の分）、271（iPhone）

### 先例ごとの状態
- P-20261210-5d639b［code］証拠: lib/noah-sns-engine.ts:68 createNoahSnsEngine、lib/noah-sns-core.ts:60 NoahSnsRuleSpec（きっかけ・条件・する事）、画面 components/noah-sns.tsx:137。入口は components/noah-account-menu.tsx:163／試験: tests/noah-sns-engine.test.mjs／年表: 2026-12-11-noah-connect-cf5b7d（code）。ただし「今ある Agent の中」の 1 つではなく、Noah の独立した機能である。
- P-20261210-d753fb［partial］ある: 貼った動画を棚に分けて今日の順番を組む（lib/noah-clip-menu.ts:113 noahClipMenu、/noah/clips）。共有した投稿の受け取り箱（components/noah-inbox.tsx）。X のいいねから取り込む係（lib/noah-x-likes.ts）／足りない: Agent が投稿を探してくる事。受け取り箱から「今日の分」への受け渡し（noah-inbox.tsx に clips への道は無く、渡し先は /noah/pain だけ）。インスタの動画は「リンクで開く」だけで、中身からメニューを考えない。components・app の中に /noah/clips へのリンクは見つからなかった。
- P-20261210-9d55b7［code］証拠: 「誰から」と「どんな言葉」を条件にする lib/noah-sns-core.ts:451 matchNoahSnsRule と、condition.from・keywords（同 60 行の型）。欄は components/noah-sns.tsx:571-575。DM・メール・メッセージがきっかけになる（同 core.ts:19）／試験: tests/noah-sns-core.test.mjs
- P-20261210-1425e0［partial］ある: 型を選ぶ・一言から型を探す・試す・動かす（components/noah-sns.tsx:47 からの TEMPLATES、lib/noah-sns-wish.ts:7）／足りない: 元の問い（P-20261210-10055d）にある**予約投稿**。きっかけの種類（core.ts:19 NOAH_SNS_EVENT_KINDS）に時刻が無く、する事（同 21）に投稿が無い。rg で「予約投稿・scheduledPost・publishAt」を lib/noah-sns-*・noah-x-*・noah-hands* に探して 0 件。一言に合う型が無い時は、ルールではなく Eve の相談画面へ移るだけ。
- P-20261210-d0ce07［partial］ある: インスタとは別の画面 /noah/sns と、押すと欄が埋まる型 11 枚／足りない: Canva・Pinterest を手本にした見比べの記録。231 の作業記録・作業票・設計書に、この 2 つの名を合格条件にした所は無い（設計書は本人の言葉の引用だけ）。同じ水準かどうかは、コードからは判断できない。
- P-20261211-92c2d3［partial］ある: インスタの公式の口のつなぎ役（lib/noah-sns-instagram.ts:127）と、審査の出し方（docs/noah/sns-setup.md「Instagram と Threads」）／足りない: Meta へ申請した記録。設計書 7 章は「本人だけができる事」としている。
- P-20261211-d15a14［code］証拠: 利用者が自分のアカウントをつなぐ形だけ（lib/noah-sns-api.ts の connect・callback、本人ごとの表 noah_sns_accounts）。Noah の公式アカウントで受ける道は、adapters の表（lib/noah-sns-adapters.ts:13）に無い／年表: 2026-12-11-noah-connect-cf5b7d（code）
- P-20261211-a36eb4［partial］ある: 8 つの札とつなぎ役（lib/noah-sns-adapters.ts:13-23）。インスタ・Threads・X・YouTube・LINE・メール・Slack は、受けると送るの両方がある／足りない: TikTok は中身が無い（lib/noah-sns-tiktok.ts:7 で triggers・actions が空、ready は常に review-pending）。インスタの @ は受けられない。本物のアカウントでの確かめは、どれも「未実施」と記録されている（00-index の 235 の行、sns-setup.md「確認範囲」）。
- P-20261211-ffe902［code］証拠: 送る前の確かめは「ルールを動かす 1 回」だけで、1 通ごとの確認は無い（lib/noah-sns-broker.ts:21 authorizeNoahSnsSend、engine.ts:208）／試験: tests/noah-sns-engine.test.mjs／年表: 2026-12-11-safety-f6fee5（code）。注意: モデルが書く形は、環境に AI の結び付けがある時だけ選べる（lib/noah-sns-server.ts:28 generator、noah-sns-api.ts:279 は 409 で断る）。.openai/hosting.json に AI の記載は無い。
- P-20261211-b167c1［partial］ある: ショートカットの受け口（app/api/noah/inbox/shortcut/route.ts）、共有の拡張のソース（toolkits/noah-ios-autofill/project.yml:135 NoahShare）、Android の共有（app/web-app-manifests.ts:9）／足りない: 配るためのショートカットのリンク（NOAH_IOS_SHORTCUT_URL。作業票 234 は「iCloud 未実施」）。iPhone のアプリは「署名なしの Simulator build」の確認まで（00-index の 271）。拡張が渡すのは URL と題名だけ。
- P-20261211-7e4efb［code］証拠: メール（lib/noah-sns-mail.ts:184 handleNoahInboundMail・:240 の capabilities）、LINE（noah-sns-line.ts:85）、Slack（noah-sns-slack.ts:124）、インスタの DM（noah-sns-instagram.ts:127）／試験: tests/noah-sns-{mail,line,slack}.test.mjs。鍵・ドメイン・Gmail の同意が無いと「準備中」のまま。

### 食い違い
1. 年表 2026-12-10-earn-a41542 は「予約投稿・コメント自動返信のような方程式」を code としている。予約投稿は、コードに無い。設計書 2 章の表も、きっかけに「決めた時刻」を挙げているが、NOAH_SNS_EVENT_KINDS に無い。
2. 「全部のSNS」に対し、TikTok は札だけである。
3. 「全自動」に対し、モデルが書く返事は AI の結び付けが要る。決めた文だけが確かに動く形である。
4. 設計書の表の「インスタの @」は受けられず、画面の型「@ で呼ばれたら知らせる」はコメントの知らせに置き換わる（components/noah-sns.tsx の mention の型）。
5. 一言から型を探した結果は、いつもインスタの下書きで開く（components/noah-sns.tsx の wishTemplate のボタンが provider: 'instagram' 固定）。
6. noah-clip-menu.md は「main 未反映」と書いているが、コードは main にある。

### 数
code 5・partial 6・docs 0・none 0・n/a 0

## 7. 書くコード

- **W-eve-sns-extension-1**（R-03）: 予約投稿を作る。返信の `NOAH_SNS_EVENT_KINDS` に「時刻」を足さない。返信は「相手が何かした時」だけ送れる守りを持ち、投稿には相手がいないため。`lib/noah-sns-posts.ts` と表 `noah_sns_posts` を新しく作る（次の空き番号の migration。足すだけ）。欄は、本人・SNS・アカウント・文・画像の番号・出す時刻・承認の指紋・状態（`draft`・`scheduled`・`sending`・`posted`・`unknown`・`failed`・`cancelled`）・相手の会社の投稿の番号。
  - 送る口: `lib/noah-sns-adapters.ts` のつなぎ役ごとに、投稿できるか・文の長さ・画像の決まりを足す。公式の文書で確かめた SNS から開ける。確かめる前の SNS は「準備中」。
  - 合図は、今の `app/api/noah/automation/tick/route.ts` の SNS の `tick` から呼ぶ。1 件を `scheduled` から `sending` に変えられた 1 回だけが送る。返事が分からない時は `unknown` にし、送り直さない。1 時間（候補）より遅れた投稿は出さず、本人に知らせる。
  - 画面は、今の `components/noah-sns.tsx` の型の中に「決めた時刻に投稿する」を足す。文・画像・時刻・出る先を見せ、本人が 1 回「予約する」を押す。文を変えたら、もう一度押す。
  - 試験: `tests/noah-sns-posts.test.mjs`（新しく作る）。合図を同時に 2 回送っても投稿 1 件、取り消した後は 0 件、文を変えた後の古い承認で 0 件、夏時間のある地域でも本人の決めた時刻。
- **W-eve-sns-extension-2**（R-02）: 一言から型を探した時に、いつもインスタで開く所を直す（`components/noah-sns.tsx:236`）。`lib/noah-sns-wish.ts` は型の番号だけでなく、SNS の名前も返す。「LINE で」なら LINE の型。SNS の名前が無い時は、つないでいる物が 1 つならそれ、2 つ以上なら選ぶボタンを出す。合う型が無い時は、相談の画面へ渡すだけでなく、Eve が作ったルールの下書きを同じ画面へ戻す。戻った下書きは `lib/noah-sns-core.ts` の検査を通し、動かす前に本人が見る。
  - 試験: `tests/noah-sns-wish.test.mjs` に、LINE・メール・Slack・X・YouTube の一言が、それぞれの下書きになる試験を足す。Eve の返事が、許したリンク以外を入れたら断る。
- **W-eve-sns-extension-3**（R-04）: 受け取り箱から「今日の分」へ渡す道を作る。`components/noah-inbox.tsx:158` の `handoff` は `/noah/pain` にしか渡さない。選んだ物を `/noah/clips` へ渡すボタンを足す。同じリンクは 1 つにまとめる。インスタなど、中身を読めない物は、本人が付けた文と画面の写真から分かった事だけを使い、分からない種目を作らない。
  - 「探してくる」は、公式の検索の口がある SNS と、公開の頁だけ。見つけた理由と元のリンクを付けて、受け取り箱の候補に入れる。1 日の数に上限を置く（候補 20 件）。見つけた相手に、返信・いいね・フォローをしない。
  - 運動のメニューは、体の状態を推測しない。治る・効くと約束しない。時間と回数は本人が変えられる。
  - `/noah/clips` への入口を、受け取り箱と SNS の画面の中に置く。新しいページは足さない。`docs/services/noah-clip-menu.md` の「main 未反映」を直す。
  - 試験: `tests/noah-clip-menu.test.mjs` に、受け取り箱の 3 件からメニューができる、同じ動画 2 件が 1 つになる、読めないリンクは「中身は未確認」になる、を足す。
- **W-eve-sns-extension-4**（R-05）: 見比べを 1 回行い、記録する。幅 390px と 1280px で、Canva・Pinterest・Noah の「見本を選ぶ → 自分用に直す → 試す」を同じ順で並べる。見る物は、押す回数・最初に見本が見える数・直した物がすぐ見えるか・戻れるか。記録は `docs/services/noah-sns-extension.md` に足す。劣る所を 1 つずつ直す。他社の絵・文・配置を写さない。「同じ水準になった」と決めるのは、本人が実物を見た後。
- **W-eve-sns-extension-5**（R-07）: 使えない物を、使えるように見せない。TikTok（`lib/noah-sns-tiktok.ts:7`）は、公式の口の利用資格が確かめられるまで「準備中」。同じ札に「TikTok の共有から受け取り箱へ入れる」を出す。インスタの「@ で呼ばれたら」は受けられないので、コメントの知らせに黙って替えない。型の名前を「コメントが来たら知らせる」に分ける。
- **W-eve-sns-extension-6**（R-08・R-09）: 本物のアカウントでの確かめを、1 つずつ記録する。順は Slack → LINE → メール → インスタ → Threads → X → YouTube。各 SNS で、受ける・1 回返す・同じ知らせが 2 回来ても 1 回・止めた後は 0 回、を見る。確かめる前は「準備中」か「試行」と出す。モデルが書く形は、AI の結び付けが無い時は選べない。その時も、決めた文の全自動は動く。1 通ごとの確認へ戻さない。
- **W-eve-sns-extension-7**（R-10）: 作業票 234 と 271 の残りを終える。`NOAH_IOS_SHORTCUT_URL` の配る用リンクを作り、共有から 2 回押すまでに受け取り箱へ入る事を実機で見る。アプリの共有の拡張は、URL と題名に加えて、本人が選んだ画像と文も渡す。鍵は「入れる」だけできる物のまま。電波が無い時は端末に残し、同じ番号で送り直す。試験: `tests/noah-inbox.test.mjs` に、同じ共有を 2 回送っても 1 件、大きすぎる画像は断る、を足す。
- **W-eve-sns-extension-8**（R-11）: `docs/noah/sns-setup.md` に、申請の束をそろえる。権限ごとの使い道、録画の台本、プライバシーの説明、データの消し方、試し用の手順。今日の公式の文書で確かめた日を付ける。「申請した」「通った」は、本人が出した記録がある時だけ書く。
- **W-eve-sns-extension-9**（R-01・R-03）: 年表の `2026-12-10-earn-a41542` を分ける。コメント自動返信はコードあり、予約投稿はまだ無い。設計書 2 章の「決めた時刻」も、W-1 の別の仕組みとして書き直す。

千人が使っても壊れない条件: 出来事の鍵は SNS ごとに 1 回だけ（今の索引のまま）。1 人・1 ルール・1 相手・1 アカウントの上限を、外の会社の上限より前で止める。会社ごとに待ち行列を分け、1 つが止まってもほかを止めない。混んでいる時は、相手の会社が返した待ち時間を守る。鍵は暗号にし、受けた本文は処理の後に消す。

開け方: 専用の開け閉めの旗は無い。鍵がそろうと使える。鍵（`NOAH_SNS_TOKEN_KEY`・`NOAH_IG_*`・`NOAH_THREADS_*`・`NOAH_X_SNS_*`・`NOAH_YOUTUBE_*`）を入れるのは本人。入れる前に、表 0076・0077・0079 が本番の DB にある事と、W-6 の試験を確かめる。予約投稿は、新しい設定 `NOAH_SNS_POSTS`（既定は閉）で分けて開ける。

本人の許可が要る所: 外の会社への申請、本番の鍵、有料の API、アプリの配布、ルールと予約投稿を本物のアカウントで動かす 1 回目。

## 8. 受入の条件

1. 「だれから」と「どんな返事」の 2 つの条件に合う時だけ、決めた反応が 1 回起きる（R-01）。
2. 「LINE で営業時間を聞かれたら返して」と打つと、LINE の埋まった下書きが開き、試せる（R-02）。
3. 予約した投稿が、決めた時刻に 1 件だけ出る。取り消し・文の変更の後は、古い予約から 0 件（R-03）。
4. 受け取り箱の動画 3 件から、時間を選んで今日のメニューができる。元のリンクが全部残る（R-04）。
5. Canva・Pinterest と同じ作業で見比べた記録があり、劣ると書いた所に直した日が付いている（R-05）。
6. Noah の公式アカウントが無くても、本人のアカウントだけで全部の設定が終わる（R-06）。
7. 6 つの SNS の全部に、「使える・試行・準備中」と理由がある。TikTok の札に、共有の道がある（R-07）。
8. 4 つの道のどれでも、同じ知らせが 2 回来た時に返事が 1 回（R-08）。
9. 動かしたルールで、1 通ごとの確認が 0 回。守りに外れた文の送信が 0 件。止めた後の送信が 0 件（R-09）。
10. iPhone の共有から入れた 1 件が、2 回押すまでに受け取り箱に出る（R-10）。
11. 申請の束の項目が全部埋まり、未申請の物を「申請済み」と書いた所が 0（R-11）。

## 9. 本人に聞く事

無し。申請の束がそろったら、中身を見せて、本人が送信を押す。やるかどうかは、もう聞かない。
