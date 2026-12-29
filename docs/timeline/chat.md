# チャット・音声の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 25

## 2026-12

● 2026-12-19　**同意した家族の話者を端末上で照合する案**　— 判断が曖昧なら本人に確認し、ゲストのときは家族の記憶を使わない。本人確認・許可・支払いには使わない。 --household を付けた時だけ動く。実機の 2 人の試験は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L149)<br>
│<br>
○ 2026-12-08　**相談履歴をブラウザー外へ保存するかは未決**　— それまで別端末で相談を続ける機能は作らない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L364)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-08　**本人が許した4入口から「人の負」を読み、理由付き3つまでおすすめ**　— マイクは呼びかけ時以外読まない。計算は端末の中。合う物が無い負は本人が押した時だけEveへ。 作り出す側は、2026-12-25 の別の点に分けた。　〔コードあり: `lib/noah-need-sources.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1428)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-05　**Nöahのオフラインゲーム調整、ハトに当たると文字を重ねる**　— 中くらいと激ムズの間。月の獲得上限は日次枠の暦月合計の1%。　〔コードあり: `components/noah-tiger-game.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L422)<br>
│<br>
○ 2026-12-05　**Eveの相談は「Eve」から開く。旧相談リンクは引き継ぐ**　— Agent管理にある旧相談リンクでは同じ相談をEveに引き継ぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L458)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-05　**Eveで自分用Agentを作るとき、成果に合わせLLMを自動選択**　— 相談で決めた成果に合わせてLLMを自動で選び、保存した選定を実行に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L452)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-05　**Eveのビルド入口をトラ・音声文章入力・相談例にする**　— 作る・つなぐ・試す・載せるは作成後の導線へ。ビルド用LLMは自動選択が初期値。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L404)　（主な分野: Eve の仕様）<br>
│<br>
○ 2026-12-05　**スマホでEveに相談し、自分用Agentを作って再依頼までつなぐ**　— 成果をNoahで受け取り、同じ版に別の入力で再依頼するまで公開フロントとバックエンドにつなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L491)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-05　**Noah右上の「Eve」から新しい設計相談を開く**　— トラと入力欄のある画面。保存済みの相談は履歴から再開できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L399)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-05　**右上の「Agent管理」を外し、制作・相談はEveへ**　— 本人用の管理は「利用状況・クラウド」の「プロフィール」に。所有者として確認できた人にだけ表示。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L450)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-04　**声の会話の最初の段は端末の中だけ**　— 端末内の聞き取りと読み上げ。Eve は2文以内で返し、話し始めたら止まる。声は実行の承認にしない。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L523)<br>

## 2026-11

● 2026-11-27　**Eveの開発相談はクラウドで計算し履歴は端末のIndexedDBだけ**　— Work・実行器DOに新しい会話本文を蓄積しない。設計案だけをAgent下書きへ保存できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1373)　（主な分野: Eve の仕様）<br>
│<br>
✕ 2026-11-24　**内部は Noa が接続を組み立てる（のちに取消）**　— 公開の相談・接続案内をEveにまとめ、内部ではNoa・AMC・Jev。11-24 13:54 の回答で Noa の部分を取り消し。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L697)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-11-24　**ストアの Eve は設計相談を無料クラウドで受ける**　— モデルが返した担当と受け渡しを本人のWorkに保存。相談はモデル1回、Agent実行・道具使用は0件。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L691)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-11-24　**ストアの入口から Agentエンジニアリング画面へ**　— 同じ作者画面で相談文を入力し、組み合わせの提案を読み、自作・外部接続・試行・掲載を選べる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L697)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-11-24　**Noahストアから Eve に相談し返事を同じ画面で読む**　— 作りたいAgentをEveに相談し、返事を同じ画面で読める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L702)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-11-20　**miiが主でミニマムから始めるのがNoah**　— 最初は本人MacでAgentの選択〜停止。miiは声でEveへ依頼。SIM/eSIMはOS導入用。実機・料金・金融の受入を増やさない。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L828)　（主な分野: mii・RockstarOS）<br>

## 2026-10

◌ 2026-10-27　**ウェイクワードは4文字：「ヘイエヴァ」**　— Hey Siri、Alexaに倣う。「ヘイメン」案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1105)<br>

## 2026-09

◌ 2026-09-15　**まずPixelで試す（今後2週間はPixel中心）**　— Telegram版アボカドは保留か未決。かいやは「OSで始めたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1026)　（主な分野: mii・RockstarOS）<br>
│<br>
◌ 2026-09-15　**器：最終形態はTelegramにしたくない（未確定）**　— Telegram以外のアプリ／アプリではない形／OS。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1015)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◌ 2026-09-14　**自動化ツールのサブスクは8.88（約200円）**　— 世界中から回収するシステム。Telegramを経由せずアプリ内ボットにする。ノエルのiPhoneアプリ案はかいやが否定、先にOS売りたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1002)　（主な分野: トークン（ニューロン・計算枠））<br>
│<br>
◌ 2026-09-04　**GitHubとTelegramのbot統合（アイアンマン）**　— TelegramからCodexへ指示と結果を受けられるが「いまいちやった」。フロントをアイアンマンにする？　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L959)　（主な分野: 取り入れた外の仕組み）<br>
│<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L954)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L947)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◌ 2026-09-02　**運用は週1確認と朝の進捗確認、指示はTelegram**　— 朝に進捗確認、継続目標7個、次10時。全部Telegramから指示しCodexでリモート。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L942)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-19　**同意した家族の話者を端末上で照合する案**　— 判断が曖昧なら本人に確認し、ゲストのときは家族の記憶を使わない。本人確認・許可・支払いには使わない。 --household を付けた時だけ動く。実機の 2 人の試験は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L150)<br>
○ 2026-12-08　**相談履歴をブラウザー外へ保存するかは未決**　— それまで別端末で相談を続ける機能は作らない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L365)　（主な分野: Eve の仕様）<br>
● 2026-12-08　**本人が許した4入口から「人の負」を読み、理由付き3つまでおすすめ**　— マイクは呼びかけ時以外読まない。計算は端末の中。合う物が無い負は本人が押した時だけEveへ。 作り出す側は、2026-12-25 の別の点に分けた。　〔コードあり: `lib/noah-need-sources.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1429)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-05　**Nöahのオフラインゲーム調整、ハトに当たると文字を重ねる**　— 中くらいと激ムズの間。月の獲得上限は日次枠の暦月合計の1%。　〔コードあり: `components/noah-tiger-game.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L423)<br>
○ 2026-12-05　**Eveの相談は「Eve」から開く。旧相談リンクは引き継ぐ**　— Agent管理にある旧相談リンクでは同じ相談をEveに引き継ぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L459)　（主な分野: Eve の仕様）<br>
● 2026-12-05　**Eveで自分用Agentを作るとき、成果に合わせLLMを自動選択**　— 相談で決めた成果に合わせてLLMを自動で選び、保存した選定を実行に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L453)　（主な分野: Eve の仕様）<br>
● 2026-12-05　**Eveのビルド入口をトラ・音声文章入力・相談例にする**　— 作る・つなぐ・試す・載せるは作成後の導線へ。ビルド用LLMは自動選択が初期値。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L405)　（主な分野: Eve の仕様）<br>
○ 2026-12-05　**スマホでEveに相談し、自分用Agentを作って再依頼までつなぐ**　— 成果をNoahで受け取り、同じ版に別の入力で再依頼するまで公開フロントとバックエンドにつなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L492)　（主な分野: Eve の仕様）<br>
● 2026-12-05　**Noah右上の「Eve」から新しい設計相談を開く**　— トラと入力欄のある画面。保存済みの相談は履歴から再開できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L400)　（主な分野: Eve の仕様）<br>
● 2026-12-05　**右上の「Agent管理」を外し、制作・相談はEveへ**　— 本人用の管理は「利用状況・クラウド」の「プロフィール」に。所有者として確認できた人にだけ表示。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L451)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-04　**声の会話の最初の段は端末の中だけ**　— 端末内の聞き取りと読み上げ。Eve は2文以内で返し、話し始めたら止まる。声は実行の承認にしない。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L524)<br>
● 2026-11-27　**Eveの開発相談はクラウドで計算し履歴は端末のIndexedDBだけ**　— Work・実行器DOに新しい会話本文を蓄積しない。設計案だけをAgent下書きへ保存できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1374)　（主な分野: Eve の仕様）<br>
✕ 2026-11-24　**内部は Noa が接続を組み立てる（のちに取消）**　— 公開の相談・接続案内をEveにまとめ、内部ではNoa・AMC・Jev。11-24 13:54 の回答で Noa の部分を取り消し。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L698)　（主な分野: Eve の仕様）<br>
● 2026-11-24　**ストアの Eve は設計相談を無料クラウドで受ける**　— モデルが返した担当と受け渡しを本人のWorkに保存。相談はモデル1回、Agent実行・道具使用は0件。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L692)　（主な分野: Eve の仕様）<br>
● 2026-11-24　**ストアの入口から Agentエンジニアリング画面へ**　— 同じ作者画面で相談文を入力し、組み合わせの提案を読み、自作・外部接続・試行・掲載を選べる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L698)　（主な分野: Eve の仕様）<br>
● 2026-11-24　**Noahストアから Eve に相談し返事を同じ画面で読む**　— 作りたいAgentをEveに相談し、返事を同じ画面で読める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L703)　（主な分野: Eve の仕様）<br>
◐ 2026-11-20　**miiが主でミニマムから始めるのがNoah**　— 最初は本人MacでAgentの選択〜停止。miiは声でEveへ依頼。SIM/eSIMはOS導入用。実機・料金・金融の受入を増やさない。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L829)　（主な分野: mii・RockstarOS）<br>
◌ 2026-10-27　**ウェイクワードは4文字：「ヘイエヴァ」**　— Hey Siri、Alexaに倣う。「ヘイメン」案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1106)<br>
◌ 2026-09-15　**まずPixelで試す（今後2週間はPixel中心）**　— Telegram版アボカドは保留か未決。かいやは「OSで始めたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1027)　（主な分野: mii・RockstarOS）<br>
◌ 2026-09-15　**器：最終形態はTelegramにしたくない（未確定）**　— Telegram以外のアプリ／アプリではない形／OS。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1016)　（主な分野: つなげる・動かす・クラウド）<br>
◌ 2026-09-14　**自動化ツールのサブスクは8.88（約200円）**　— 世界中から回収するシステム。Telegramを経由せずアプリ内ボットにする。ノエルのiPhoneアプリ案はかいやが否定、先にOS売りたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1003)　（主な分野: トークン（ニューロン・計算枠））<br>
◌ 2026-09-04　**GitHubとTelegramのbot統合（アイアンマン）**　— TelegramからCodexへ指示と結果を受けられるが「いまいちやった」。フロントをアイアンマンにする？　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L960)　（主な分野: 取り入れた外の仕組み）<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L955)　（主な分野: 進め方・リポジトリの決まり）<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L948)　（主な分野: つなげる・動かす・クラウド）<br>
◌ 2026-09-02　**運用は週1確認と朝の進捗確認、指示はTelegram**　— 朝に進捗確認、継続目標7個、次10時。全部Telegramから指示しCodexでリモート。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L943)　（主な分野: 進め方・リポジトリの決まり）<br>
