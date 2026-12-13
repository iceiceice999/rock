<p align="center"><img src="docs/assets/readme/2026-12/logo-avokado.webp" alt="avokadoのロゴ。6枚の花びらを虹色の線で描いた花" width="72"></p>

# avokado

**すべての人に、一人ひとりのAgentを。**

avokadoは、Agentを見つけて仕事を任せる **Noah**、話すだけで自分のAgentを作る **Eve**、使っていない端末の力を持ち寄る **みんなの計算**、部屋で使う空間コンピューター **mii** を作っています。4つは、1つのアカウントと共通の基盤 RockstarOS でつながります。

**[Noahを開く](https://avoado.si/noah)**　·　[Eveに相談する](https://avoado.si/noah/engineering)　·　[miiを見る](https://avocadomini.si)　·　[今どこまで動くか](#status)

<table>
<tr>
<td width="25%" align="center" valign="top"><a href="#noah"><img src="docs/assets/readme/2026-12/tile-noah.webp" alt="Noahのホームに並ぶAgentの表紙" width="100%"></a><br><b>Noah</b><br>見つけて、頼む<br><img src="docs/assets/readme/2026-12/badge-live.svg" alt="公開中" height="20"></td>
<td width="25%" align="center" valign="top"><a href="#eve"><img src="docs/assets/readme/2026-12/tile-eve.webp" alt="Eveの相談画面。ドット絵のトラと「what do u want？」の見出し" width="100%"></a><br><b>Eve</b><br>話して、作る<br><img src="docs/assets/readme/2026-12/badge-live.svg" alt="公開中" height="20"></td>
<td width="25%" align="center" valign="top"><a href="#compute"><img src="docs/assets/readme/2026-12/tile-compute.webp" alt="スマホ・PC・タブレットから、点線が1つの輪に集まる図" width="100%"></a><br><b>みんなの計算</b><br>力を持ち寄る<br><img src="docs/assets/readme/2026-12/badge-trial.svg" alt="試行中" height="20"></td>
<td width="25%" align="center" valign="top"><a href="#mii"><img src="docs/assets/readme/2026-12/tile-mii.webp" alt="円形のドックに載ったmiiの本体" width="100%"></a><br><b>mii</b><br>部屋で使う<br><img src="docs/assets/readme/2026-12/badge-design.svg" alt="設計中" height="20"></td>
</tr>
</table>

札の意味：<img src="docs/assets/readme/2026-12/badge-live.svg" alt="公開中" height="18"> 誰でも使えます　<img src="docs/assets/readme/2026-12/badge-trial.svg" alt="試行中" height="18"> 試行に参加している人だけが使えます　<img src="docs/assets/readme/2026-12/badge-design.svg" alt="設計中" height="18"> 設計と試作の段階で、まだ使えません

<a name="contents"></a>

[Noah](#noah) · [Eve](#eve) · [エージェントエンジニアリング](#agent-engineering) · [みんなの計算](#compute) · [稼ぎを分け合う](#sharing) · [eSIM](#esim) · [mii](#mii) · [全体のつながり](#architecture) · [今どこまで動くか](#status) · [この1か月](#recent) · [もっと詳しく](#more) · [開発する](#development)

<a name="noah"></a><a name="catalog"></a><a name="noah-public"></a><a name="noah-tools"></a>
## Noah — Agentを見つけて、仕事を任せる <img src="docs/assets/readme/2026-12/badge-live.svg" alt="公開中" height="22">

公開されているAgentを、1つの一覧に集めたストアです。動く表紙を見て選び、送り先と条件を確かめてから仕事を頼みます。スマホでもPCでもブラウザだけで使えて、見るだけなら登録は要りません。

<a href="https://avoado.si/noah"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/readme/2026-12/noah-home-still.webp"><img src="docs/assets/readme/2026-12/noah-home.webp" alt="PCで開いたNoahのホーム。黒い画面に、Agentの動く表紙が5列に並ぶ" width="100%"></picture></a>

*PCで開いたNoahのホーム（2026年12月の実画面）。* [Noahを開く](https://avoado.si/noah) · [使い方ガイド](https://avoado.si/noah/guides/how-to-use-noah) · [くわしい記録](docs/products/noah.md)

### 名前を知らなくても、困りごとから選べる

困っている事を書くか話すと、合う道具と、自分でやるより得かどうかを出します。選んだAgentの画面で、用途・料金・実行する場所を確かめてから頼みます。

<img src="docs/assets/readme/2026-12/noah-phone-3up.webp" alt="スマホ幅のNoahの3画面。左から、カテゴリで絞った一覧、困りごとから選ぶ、Agentの詳細" width="100%">

*スマホ幅の実画面。左から、カテゴリで絞った一覧、困りごとから選ぶ、Agentの詳細。* [困りごとから選ぶ](https://avoado.si/noah/pain) · [本体を確認したAgentの一覧](https://avoado.si/noah/agents/verified)

### 作った人の場所と、使った量

作ったAgentはポートフォリオに並び、1つのリンクで人に見せられます。どのAgentをどのくらい使ったかは、利用状況でいつでも確かめられます。

<table>
<tr>
<td width="50%" valign="top"><img src="docs/assets/readme/2026-12/noah-portfolio.webp" alt="Noahのプロフィール。PORTFOLIOの大きな文字に人物の影が重なる" width="100%"><br><i>プロフィールは、作品を並べるポートフォリオ。</i></td>
<td width="50%" valign="top"><img src="docs/assets/readme/2026-12/noah-usage.webp" alt="Noahの利用状況。今日の無料クラウドの残りと、つなげるAgentの残りを円で示す" width="100%"><br><i>残りの枠を円で示す、利用状況の画面。</i></td>
</tr>
</table>

<a name="eve"></a>
## Eve — 話すだけで、自分のAgentを作る <img src="docs/assets/readme/2026-12/badge-live.svg" alt="公開中" height="22">

作りたい仕事を、話すか書くだけです。Eveが「どのAgentが何を受け取り、次に何を渡すか」を設計し、自分用のAgentにします。できたAgentは、同じ画面からNoahへの掲載を申請できます。

<a href="https://avoado.si/noah/engineering"><img src="docs/assets/readme/2026-12/eve-ask.webp" alt="Eveの相談画面。ドット絵のトラの下に「what do u want？」と入力欄、相談の例が並ぶ" width="100%"></a>

*Eveの相談画面。入力欄の下に、相談の例が並びます。* [Eveに相談する](https://avoado.si/noah/engineering) · [EveでAgentを作るガイド](https://avoado.si/noah/guides/eve-workshop) · [くわしい記録](docs/products/eve.md)

自分用Agentを作るとき、自動選択は用途別の例題に通った最小の対応モデルで手順を生成します。使ったモデルはAgentの詳細に表示されます。

### Agentをつなげて、1つの仕事を最後まで

Eveは、複数のAgentを工程としてつなげます。組み合わせには家系図が付き、どのAgentから能力を受け継いだかを辿れます。

<img src="docs/assets/readme/2026-12/eve-lineage.webp" alt="組み合わせ例の家系図。親にあたる元の組み合わせと部品のAgentが並び、その下に「このAgent」と版の流れ、子、孫が続く" width="100%">

*組み合わせ例の家系図。元にした組み合わせと部品から、能力を受け継ぎます。* [組み合わせ例](https://avoado.si/noah/engineering/combinations) · [系統の決まり](docs/services/agent-engineering-rules.md#9-系統と分け前)

### <a name="agent-engineering"></a>エージェントエンジニアリング — つなぎ目と、証拠までを設計する

Eveが扱う技術に、avokadoは名前を付けています。**エージェントエンジニアリングは、あるAgentの出力を次のAgentの入力につなぎ、最後に「困りごとが消えた証拠」が出る流れを作る技術です。** 賢いAgentを1つ作る事が目的ではありません。Agentが仕事を渡し合う「つなぎ目」と、仕事が本当に終わったと言える「出口」を設計します。出口になる証拠は3種類と決めています。入金や承認のような外の記録、機械による判定、そして本人が「これでいい」と採る事です。だから、お金を生むAgentも、暮らしの手間を消すAgentも、同じ1つの式で書けます。

> **スキーム** ＝ 解く（ 持ち物 → 証拠 ｜ 使える部品、費用の数え方 ）<br>**Agent** ＝ そのスキームを、困りごとが起きる前に、くり返し動かす物

大事なのは、スキーム（仕事の段取り）が、人の出す入力ではなく、計算で出る答えの側にある事です。使う人が言うのは、今持っている物と、欲しい成果だけです。段取りはEveが出します。段取りを組める人は、Eveがまだ見つけていない道を登録できます。その道は次から全員の答えの候補になり、道を見つけた人には分け前が入る設計です。道の良さは「検収に通る成果を1つ得るまでの期待総額」で比べます。自分でやるより安く困りごとを消せた時に、初めて価値があると数えます。この技術は3つの層でできています。Agentを**つなぐ**（組み合わせ）、足りないAgentを**作る**（仕事・入出力・合格条件の設計）、そして選ぶ・測る・分ける・生むの**決まり**です。Agentは入れ替わります。「この困りごとは、この証拠で、この道で消えた」という記録は残り、増え続けます。

*同じ言葉は他社も使いますが、1つのAgentの質を上げる話か、コードを書く作り方の話です。つなぎ目と証拠までを設計する意味で使うのは、avokadoの定義です（2026年11月24日に定め、12月4日に「入金」から「証拠」へ広げました）。* [定義と他社との違い](docs/services/eve-si-design.md#1-言葉の定義と他社の同じ言葉との違い) · [公式と決まり](docs/services/agent-engineering-rules.md) · [Eveの設計](docs/services/eve-si.md)

<a name="compute"></a>
## みんなの計算 — 使っていない端末の力を持ち寄る <img src="docs/assets/readme/2026-12/badge-trial.svg" alt="試行中" height="22">

スマホやPCが使われていない間の計算の力を持ち寄り、Agentの仕事に使う仕組みです。持ち主の違う2台の結果が一致した分だけを合格にし、計算した人に「計算枠」が入ります。使わなかった計算枠は、人に送れます。

<img src="docs/assets/readme/2026-12/figure-compute.webp" alt="みんなの計算の仕組みの図。1 持ち寄る、2 分けて配る、3 確かめる、4 計算枠が入る。計算枠の使い道は、自分の仕事に使う、人に送る、みんなのタンクに入れる" width="100%">

*仕組みの図。今は、試行に参加している人だけに開いています。* [参加の規約](https://avoado.si/noah/terms/compute-sharing) · [設計書](docs/noah/compute-pool-design.md) · [くわしい記録](docs/products/compute.md)

<a name="sharing"></a>
## 稼ぎを分け合う — 作者の取り分と定期便 <img src="docs/assets/readme/2026-12/badge-design.svg" alt="設計中" height="22">

Agentが外の仕事で稼いだお金を、Agentを作った人、計算や確認で支えた人、使う人に分ける設計です。使う人の分は、暮らしに必要な物が届く「定期便」で受け取る形を目指しています。

<img src="docs/assets/readme/2026-12/figure-sharing.webp" alt="稼ぎを分け合う流れの図。1 Agentが外の仕事を受ける、2 月ごとに締める。その先は、作った人へ、支えた人へ、使う人へ（定期便）の3つに分かれる" width="100%">

*お金と物の流れの設計図。金額・割合・始める時期は確定前です。* [報酬と定期便の設計](docs/noah/eve-distribution-and-rewards.md) · [事業の設計](docs/structure/05-business.md)

<a name="esim"></a>
## eSIM — 続けて使うための鍵 <img src="docs/assets/readme/2026-12/badge-design.svg" alt="設計中" height="22">

Noahは、今のWi-FiやSIMのままで使えます。専用のeSIMは、続けて使う人の本人確認と、自分専用のクラウドへの入口にする予定です。月800円を予定していて、今は申し込みを受け付けていません。

<a href="https://avoado.si/noah/esim"><img src="docs/assets/readme/2026-12/esim-plan.webp" alt="公開サイトのeSIMの案内。「継続利用のeSIM 月800円（予定）」と「提供準備中」の表示" width="100%"></a>

*公開サイトの案内（提供準備中）。* [eSIMの利用案内](https://avoado.si/noah/esim) · [eSIMの設計](docs/structure/03-esim.md) · [くわしい記録](docs/products/esim.md)

<a name="mii"></a><a name="films"></a>
## mii — 部屋がコンピューターになる <img src="docs/assets/readme/2026-12/badge-design.svg" alt="設計中" height="22">

部屋そのものをコンピューターにする端末です。四方向のTowerが声と手の動きを受け取り、別体のHubがまとめて、部屋に成果を映します。今はR5を現行設計として試作中で、販売と予約は受け付けていません。

<a href="https://avocadomini.si/#technology"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/readme/mii-tower-on-dock.webp"><img src="docs/assets/readme/mii-body-motion.webp" alt="円形ドックに載ったmiiの全景から、筐体の内部に寄っていく公式デザイン映像" width="100%"></picture></a>

*外観と内部構造を描いたコンセプト映像。* [公式サイト](https://avocadomini.si) · [miiの構造](docs/structure/01-mii.md) · [R5設計](docs/avocado-mini-r5/README.md) · [くわしい記録](docs/products/mii.md)

<table>
<tr>
<td width="50%" valign="top"><a href="https://avocadomini.si/#quick-scenes"><img src="docs/assets/readme/mii-kitchen.webp" alt="キッチンで調理を続けながら、手元の横にあるタイマーを確認するコンセプト映像" width="100%"></a><br><i>料理の手を止めずに、残り時間を確かめる（コンセプト映像）。</i></td>
<td width="50%" valign="top"><a href="https://avocadomini.si/#product-details"><img src="docs/assets/readme/mii-sensor-detail.webp" alt="miiのセンサー部の接写。黒い帯の中にレンズが並び、上下を銀色の筐体が挟んでいる" width="100%"></a><br><i>Tower上部のセンサー帯のデザイン案。</i></td>
</tr>
</table>

<a name="architecture"></a><a name="rockstaros"></a>
## 全体のつながり

1つのアカウントに、権限・予算・仕事・成果が結び付きます。だから、スマホで頼んだ仕事の続きを、PCやmiiで開けます。この共通の基盤が RockstarOS です。

<img src="docs/assets/readme/2026-12/figure-architecture.webp" alt="全体のつながりの図。入口のNoah・Eve・mii（設計中）から、共通の基盤 RockstarOS（本人・権限・予算・成果の保存）を通り、仕事が動く場所のNoahのクラウド・提供元のサービス・みんなの計算（試行中）へつながる" width="100%">

*つながりの図。点線の枠は、設計中・試行中の物です。* [全体の設計](docs/structure/00-overview.md) · [RockstarOSの設計](docs/structure/02-rockstaros.md) · [くわしい記録](docs/products/rockstaros.md)

<a name="status"></a>
## 今どこまで動くか

2026年12月8日に、公開サイトとリポジトリで確かめた状態です。

| 製品 | 今できること | 次に確かめること |
| --- | --- | --- |
| **Noah**<br>公開中 | 検索、Agentの詳細、接続、依頼、成果の保存と再表示。画面は6言語 | 初めての人が、検索から自分の成果までたどり着けるか |
| **Eve**<br>公開中 | 相談から設計案を作り、自分用のAgentとして保存。Noahへの掲載の申請 | 組み合わせを、目的の成果まで実行して検収する |
| **みんなの計算**<br>試行中 | 試行の人が端末を登録し、計算を引き受けて計算枠を受け取る。Androidの参加アプリを試験中 | 実機での受入と、一般向けの開始 |
| **RockstarOS**<br>試行中 | 開発者向けの試作版。Webには、会話・仕事・成果の共通の保存がある | 端末を替えた時の、仕事の再開 |
| **稼ぎの分配・定期便**<br>設計中 | 仕事ごとの収益明細の画面と、分配の計算 | 実際に入金された仕事で、金額と取り分を照合する |
| **eSIM**<br>設計中 | 模擬の回線で、申込から成果の受け取りまでを確認 | 事業者の実回線を発行し、iPhone・Androidで開通から請求まで確かめる |
| **mii**<br>設計中 | R5を現行設計として、ソフトを試作中。R5実機試験の完了実績は0件。製造承認は**保留中**。Material Inventionのシミュレーション・実験室接続は未実装 | 同じR5実機で、光学・熱・電源・停止を確かめる |

miiの販売・予約は受け付けておらず、価格と発売日は未定です。製品ごとの確認の記録は[製品ごとの詳細](docs/products/README.md)、作業の進み具合は[進捗](project.md)にあります。

<a name="recent"></a>
## この1か月で変わったこと

- **12月6日**　プロフィールに「Agentの仕事場」ができました。追加したAgentが円卓を囲み、仕事の状態が見えます。
- **12月5日**　ストアに Community・Blog・Contests とガイドが加わり、「困りごとから選ぶ」入口ができました。
- **12月5日**　Eveの入口が「what do u want？」になり、話すか書くだけで設計を始められます。
- **12月4日**　みんなの計算を作り直し、翌日からAndroidの参加アプリで試しています。
- **11月21日**　Noahを単体のサービスとして公開し、翌日には会員登録なしで使い始められるようにしました。

すべての変更は[変更履歴](CHANGELOG.md)にあります。

<a name="more"></a><a name="noah-mac"></a>
## もっと詳しく

| 知りたいこと | 開くページ |
| --- | --- |
| Noahの画面・機能と、確認の記録 | [Noah](docs/products/noah.md) · [スマホ公開版の検証記録](docs/products/noah-public-launch.md) |
| Eveの相談と、Agentの組み立て | [Eve](docs/products/eve.md) |
| みんなの計算、仕事と配給 | [みんなの計算](docs/products/compute.md) |
| eSIMの導入と料金の案 | [eSIM](docs/products/esim.md) |
| RockstarOSと、全体のつながり | [RockstarOS](docs/products/rockstaros.md) |
| 自分のMacでAgentを動かす | [Macで動かす](docs/products/mac.md) |
| miiの構造・配線・研究 | [mii](docs/products/mii.md) |
| 事業の設計と図解 | [事業の設計](docs/structure/05-business.md) · [図解設計書](docs/noah/illustrated-specifications.md) · [統合設計書（PDF）](docs/assets/avokado-system-design-20261203.pdf) |
| 設計の正本、名前、決定の記録 | [全体像](docs/structure/00-overview.md) · [名前](docs/structure/06-naming.md) · [決定の記録](docs/structure/07-decisions-from-minutes.md) |

<a name="development"></a>
## 開発する

リポジトリのルートで依存を入れて、開発サーバーを起動します。ターミナルに出たURLの `/noah` を開きます。

```sh
npm ci
npm run dev
```

変更したら `npm run verify` で検査します。作業の決まりは[AGENTS.md](AGENTS.md)、くわしい手順は[開発と検証](docs/products/development.md)にあります。

[作業の一覧](codex/tasks/00-index.md) · [文書の地図](docs/README.md) · [製品の要件](docs/product-baseline.md) · [役割とフォルダの表](docs/structure/09-repo-layout.md) · [安全の方針](SECURITY.md)

<details>
<summary>進捗の文書の更新日（自動で書き換わる行）</summary>

<!-- project-overview:start -->
更新日: 2026-11-26。現在の受入範囲と次の作業は[進捗](project.md)、全タスクは[全タスクの進捗](project.md#全taskの作業進捗)を参照してください。
<!-- project-overview:end -->

</details>
